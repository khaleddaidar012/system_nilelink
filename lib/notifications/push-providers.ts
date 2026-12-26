/**
 * MOB-041 & MOB-015 — Server-Side Push Notification Dispatchers (FCM HTTP v1 & APNs).
 *
 * Credentials stay strictly server-side in environment bindings/secrets and are NEVER
 * logged or shipped to mobile bundles.
 *
 * Uses `jose` (already in package.json) for RS256 (Google OAuth2 / FCM v1) and
 * ES256 (Apple APNs token-based authentication), keeping dependencies minimal and
 * fully compatible with Cloudflare Workers / Edge runtimes.
 */

import { importPKCS8, SignJWT } from "jose"
import {
  buildApnsPayload,
  buildFcmPayload,
  type NotificationDeliveryEnvelope,
  type ResolvedSoundDecision,
} from "./sound-policy"

export interface PushProviderConfig {
  fcm?: {
    projectId: string
    clientEmail: string
    privateKey: string
  }
  apns?: {
    teamId: string
    keyId: string
    bundleId: string
    privateKey: string
    useSandbox?: boolean
  }
  fetchImpl?: typeof fetch
}

export interface PushDispatchResult {
  delivered: boolean
  provider: "fcm" | "apns"
  status: "sent" | "unconfigured" | "failed" | "invalid_token"
  providerMessageId?: string
  errorCode?: string
}

const TOKEN_CACHE: {
  fcmToken?: { value: string; expiresAtMs: number }
  apnsJwt?: { value: string; expiresAtMs: number }
} = {}

export function readPushProviderConfigFromEnv(env: Record<string, string | undefined> = process.env): PushProviderConfig {
  const config: PushProviderConfig = {}
  if (env.FCM_PROJECT_ID && env.FCM_CLIENT_EMAIL && env.FCM_PRIVATE_KEY) {
    config.fcm = {
      projectId: env.FCM_PROJECT_ID.trim(),
      clientEmail: env.FCM_CLIENT_EMAIL.trim(),
      privateKey: env.FCM_PRIVATE_KEY.replace(/\\n/g, "\n"),
    }
  }
  if (env.APNS_TEAM_ID && env.APNS_KEY_ID && env.APNS_BUNDLE_ID && env.APNS_PRIVATE_KEY) {
    config.apns = {
      teamId: env.APNS_TEAM_ID.trim(),
      keyId: env.APNS_KEY_ID.trim(),
      bundleId: env.APNS_BUNDLE_ID.trim(),
      privateKey: env.APNS_PRIVATE_KEY.replace(/\\n/g, "\n"),
      useSandbox: env.APNS_USE_SANDBOX === "true" || env.APNS_USE_SANDBOX === "1",
    }
  }
  return config
}

async function getFcmAccessToken(
  fcm: NonNullable<PushProviderConfig["fcm"]>,
  fetchImpl: typeof fetch,
): Promise<string> {
  const nowMs = Date.now()
  if (TOKEN_CACHE.fcmToken && TOKEN_CACHE.fcmToken.expiresAtMs > nowMs + 60_000) {
    return TOKEN_CACHE.fcmToken.value
  }
  const key = await importPKCS8(fcm.privateKey, "RS256")
  const assertion = await new SignJWT({ scope: "https://www.googleapis.com/auth/firebase.messaging" })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(fcm.clientEmail)
    .setSubject(fcm.clientEmail)
    .setAudience("https://oauth2.googleapis.com/token")
    .setIssuedAt()
    .setExpirationTime("55m")
    .sign(key)

  const response = await fetchImpl("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  })
  if (!response.ok) {
    throw new Error(`FCM_OAUTH_FAILED_${response.status}`)
  }
  const json = (await response.json()) as { access_token?: string; expires_in?: number }
  if (!json.access_token) throw new Error("FCM_OAUTH_MISSING_TOKEN")
  TOKEN_CACHE.fcmToken = {
    value: json.access_token,
    expiresAtMs: nowMs + (json.expires_in ?? 3500) * 1000,
  }
  return json.access_token
}

async function getApnsJwt(apns: NonNullable<PushProviderConfig["apns"]>): Promise<string> {
  const nowMs = Date.now()
  if (TOKEN_CACHE.apnsJwt && TOKEN_CACHE.apnsJwt.expiresAtMs > nowMs + 60_000) {
    return TOKEN_CACHE.apnsJwt.value
  }
  const key = await importPKCS8(apns.privateKey, "ES256")
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: "ES256", kid: apns.keyId })
    .setIssuer(apns.teamId)
    .setIssuedAt()
    .sign(key)

  // APNs tokens are valid for up to 60 minutes; rotate at 50 minutes.
  TOKEN_CACHE.apnsJwt = {
    value: token,
    expiresAtMs: nowMs + 50 * 60_000,
  }
  return token
}

export async function dispatchToPushProvider(
  envelope: NotificationDeliveryEnvelope,
  decision: ResolvedSoundDecision,
  config: PushProviderConfig = readPushProviderConfigFromEnv(),
): Promise<PushDispatchResult> {
  const fetchImpl = config.fetchImpl ?? fetch

  if (envelope.platform === "android") {
    if (!config.fcm) {
      return {
        delivered: false,
        provider: "fcm",
        status: "unconfigured",
        errorCode: "FCM_CREDENTIALS_MISSING",
      }
    }
    const payload = buildFcmPayload(envelope, decision)
    try {
      const accessToken = await getFcmAccessToken(config.fcm, fetchImpl)
      const url = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(config.fcm.projectId)}/messages:send`
      const response = await fetchImpl(url, {
        method: "POST",
        headers: {
          authorization: `Bearer ${accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify(payload),
      })
      const data = (await response.json().catch(() => ({}))) as {
        name?: string
        error?: { status?: string; details?: Array<{ errorCode?: string }> }
      }
      if (response.ok) {
        return {
          delivered: true,
          provider: "fcm",
          status: "sent",
          providerMessageId: data.name,
        }
      }
      const fcmCode = data.error?.details?.[0]?.errorCode ?? data.error?.status ?? `HTTP_${response.status}`
      const invalidToken = fcmCode === "UNREGISTERED" || fcmCode === "INVALID_ARGUMENT" || response.status === 404
      return {
        delivered: false,
        provider: "fcm",
        status: invalidToken ? "invalid_token" : "failed",
        errorCode: fcmCode,
      }
    } catch (error) {
      return {
        delivered: false,
        provider: "fcm",
        status: "failed",
        errorCode: error instanceof Error ? error.message : "FCM_DISPATCH_ERROR",
      }
    }
  }

  if (!config.apns) {
    return {
      delivered: false,
      provider: "apns",
      status: "unconfigured",
      errorCode: "APNS_CREDENTIALS_MISSING",
    }
  }

  const apnsPayload = buildApnsPayload(envelope, decision, config.apns.bundleId)
  try {
    const jwt = await getApnsJwt(config.apns)
    const host = config.apns.useSandbox ? "https://api.sandbox.push.apple.com" : "https://api.push.apple.com"
    const url = `${host}/3/device/${encodeURIComponent(envelope.pushToken)}`
    const response = await fetchImpl(url, {
      method: "POST",
      headers: {
        authorization: `bearer ${jwt}`,
        "content-type": "application/json",
        ...apnsPayload.headers,
      },
      body: JSON.stringify(apnsPayload.body),
    })
    if (response.ok) {
      return {
        delivered: true,
        provider: "apns",
        status: "sent",
        providerMessageId: response.headers.get("apns-id") ?? undefined,
      }
    }
    const data = (await response.json().catch(() => ({}))) as { reason?: string }
    const reason = data.reason ?? `HTTP_${response.status}`
    const invalidToken = response.status === 410 || reason === "BadDeviceToken" || reason === "Unregistered"
    return {
      delivered: false,
      provider: "apns",
      status: invalidToken ? "invalid_token" : "failed",
      errorCode: reason,
    }
  } catch (error) {
    return {
      delivered: false,
      provider: "apns",
      status: "failed",
      errorCode: error instanceof Error ? error.message : "APNS_DISPATCH_ERROR",
    }
  }
}
