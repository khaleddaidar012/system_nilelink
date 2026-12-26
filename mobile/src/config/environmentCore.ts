/**
 * MOB-001 — Pure Mobile Environment Validation & Connectivity Probe Core.
 *
 * Runtime-agnostic (runs in React Native, Expo Web, and Node automated tests).
 * Never stores or exposes Cloudflare D1, R2, Firebase Admin, APNs, or JWT secrets.
 */

export type MobileAppEnv = "staging" | "production"

export const DEFAULT_ALLOWED_API_HOSTS: readonly string[] = [
  "nilelinklogistics.com",
  "staging.nilelinklogistics.com",
] as const

export const HEALTH_PROBE_ENDPOINT = "/api/settings/document-categories"

export interface MobileRuntimeEnvironment {
  appName: string
  appEnv: MobileAppEnv
  appVersion: string
  androidPackage: string
  androidVersionCode: number
  iosBundleIdentifier: string
  iosBuildNumber: string
  expoOwner: string
  expoSlug: string
  expoProjectId: string
  apiBaseUrl: string
  apiHost: string
  isHttpsEnforced: boolean
  isHostAllowed: boolean
  allowedApiHosts: string[]
  platform: string
  isWebPreview: boolean
  approvedSoundFilename: string
  approvedSoundSha256: string
}

export interface EnvironmentCheckResult {
  status: "success" | "preview_isolated" | "offline" | "error"
  endpoint: string
  httpStatus?: number
  latencyMs: number
  checkedAtIso: string
  detailCode: string
  categoriesCount?: number
}

export interface RawExpoConfigLike {
  name?: string
  version?: string
  owner?: string
  slug?: string
  ios?: {
    bundleIdentifier?: string
    buildNumber?: string
  }
  android?: {
    package?: string
    versionCode?: number
  }
  extra?: {
    appEnv?: string
    apiBaseUrl?: string
    allowedApiHosts?: string[]
    eas?: { projectId?: string }
    notificationSound?: {
      iosFilename?: string
      sha256?: string
    }
  }
}

export function validateApprovedApiBaseUrl(
  rawBaseUrl: string,
  allowedHosts: readonly string[] = DEFAULT_ALLOWED_API_HOSTS,
): { baseUrl: string; host: string; isHttps: boolean; isLocalDev: boolean } {
  const normalized = rawBaseUrl.trim().replace(/\/+$/, "")
  let parsed: URL
  try {
    parsed = new URL(normalized)
  } catch {
    throw new Error(`MOB-001: Invalid mobile API base URL: ${rawBaseUrl}`)
  }

  const isLocalDev = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1"
  const isHttps = parsed.protocol === "https:"

  if (!isHttps && !isLocalDev) {
    throw new Error("MOB-001: Mobile API base URL must use HTTPS.")
  }
  if (!isLocalDev && !allowedHosts.includes(parsed.hostname)) {
    throw new Error(`MOB-001: Unapproved mobile API host: ${parsed.hostname}`)
  }

  return {
    baseUrl: normalized,
    host: parsed.hostname,
    isHttps,
    isLocalDev,
  }
}

export function buildRuntimeEnvironmentSnapshot(
  cfg: RawExpoConfigLike | null | undefined,
  platform: string,
): MobileRuntimeEnvironment {
  const extra = cfg?.extra ?? {}
  const isWebPreview = platform === "web"

  const appEnv: MobileAppEnv = extra.appEnv === "staging" ? "staging" : "production"
  const allowedApiHosts =
    Array.isArray(extra.allowedApiHosts) && extra.allowedApiHosts.length > 0
      ? [...extra.allowedApiHosts]
      : [...DEFAULT_ALLOWED_API_HOSTS]

  const fallbackUrl =
    appEnv === "staging" ? "https://staging.nilelinklogistics.com" : "https://nilelinklogistics.com"
  const rawBaseUrl = (extra.apiBaseUrl || fallbackUrl).replace(/\/+$/, "")

  let apiHost = ""
  let isHttpsEnforced = false
  let isHostAllowed = false
  let apiBaseUrl = rawBaseUrl

  try {
    const validated = validateApprovedApiBaseUrl(rawBaseUrl, allowedApiHosts)
    apiBaseUrl = validated.baseUrl
    apiHost = validated.host
    isHttpsEnforced = validated.isHttps
    isHostAllowed = validated.isLocalDev || allowedApiHosts.includes(validated.host)
  } catch {
    try {
      const parsed = new URL(rawBaseUrl)
      apiHost = parsed.hostname
      isHttpsEnforced = parsed.protocol === "https:"
    } catch {
      apiHost = "invalid"
    }
    isHostAllowed = false
  }

  const defaultBundleId =
    appEnv === "staging" ? "com.nilelink.logistics.staging" : "com.nilelink.logistics"

  return {
    appName: cfg?.name ?? "NileLink Logistics",
    appEnv,
    appVersion: cfg?.version ?? "1.0.0",
    androidPackage: cfg?.android?.package ?? defaultBundleId,
    androidVersionCode:
      typeof cfg?.android?.versionCode === "number" ? cfg.android.versionCode : 1,
    iosBundleIdentifier: cfg?.ios?.bundleIdentifier ?? defaultBundleId,
    iosBuildNumber: cfg?.ios?.buildNumber ?? "1",
    expoOwner: cfg?.owner ?? "nilelink-logistics",
    expoSlug: cfg?.slug ?? "nilelink-logisticsapp",
    expoProjectId: extra.eas?.projectId ?? "42564baa-baba-4d72-aa96-365c97bcc542",
    apiBaseUrl,
    apiHost,
    isHttpsEnforced,
    isHostAllowed,
    allowedApiHosts,
    platform,
    isWebPreview,
    approvedSoundFilename: extra.notificationSound?.iosFilename ?? "Stamp-362622.wav",
    approvedSoundSha256:
      extra.notificationSound?.sha256 ??
      "d8838d1409cabab660e834f782db50652f0f0c16acf8852039ccab3467f70330",
  }
}

/**
 * Safe read-only environment verification check (MOB-001):
 * - In local browser preview (`platform === "web"`), stays strictly isolated from live
 *   production network calls and validates the resolved HTTPS config, allowlist, and bundle hygiene.
 * - On native iOS/Android builds, sends a non-destructive read-only GET to the public
 *   document-categories endpoint without sending user credentials or modifying state.
 */
export async function probeEnvironmentConnectivity(
  env: MobileRuntimeEnvironment,
  options: {
    fetchImpl?: typeof fetch
    timeoutMs?: number
    nowMs?: () => number
  } = {},
): Promise<EnvironmentCheckResult> {
  const now = options.nowMs ?? (() => Date.now())
  const startedAt = now()
  const endpoint = `${env.apiBaseUrl}${HEALTH_PROBE_ENDPOINT}`

  if (!env.isHostAllowed || (!env.isHttpsEnforced && env.apiHost !== "localhost" && env.apiHost !== "127.0.0.1")) {
    return {
      status: "error",
      endpoint,
      latencyMs: Math.max(0, now() - startedAt),
      checkedAtIso: new Date(now()).toISOString(),
      detailCode: "UNAPPROVED_HOST_OR_INSECURE_PROTOCOL",
    }
  }

  if (env.isWebPreview) {
    return {
      status: "preview_isolated",
      endpoint,
      latencyMs: Math.max(1, now() - startedAt),
      checkedAtIso: new Date(now()).toISOString(),
      detailCode: "LOCAL_WEB_PREVIEW_CONFIG_VERIFIED",
    }
  }

  const fetchImpl = options.fetchImpl ?? fetch
  const controller = typeof AbortController !== "undefined" ? new AbortController() : undefined
  const timeoutMs = options.timeoutMs ?? 10_000
  const timer =
    controller !== undefined
      ? setTimeout(() => {
          controller.abort()
        }, timeoutMs)
      : undefined

  try {
    const response = await fetchImpl(endpoint, {
      method: "GET",
      headers: {
        accept: "application/json",
      },
      ...(controller ? { signal: controller.signal } : {}),
    })
    const latencyMs = Math.max(0, now() - startedAt)
    if (!response.ok) {
      return {
        status: "error",
        endpoint,
        httpStatus: response.status,
        latencyMs,
        checkedAtIso: new Date(now()).toISOString(),
        detailCode: `HTTP_${response.status}`,
      }
    }

    let categoriesCount: number | undefined
    try {
      const payload = (await response.json()) as { categories?: unknown[] }
      if (Array.isArray(payload.categories)) {
        categoriesCount = payload.categories.length
      }
    } catch {
      return {
        status: "error",
        endpoint,
        httpStatus: response.status,
        latencyMs,
        checkedAtIso: new Date(now()).toISOString(),
        detailCode: "INVALID_JSON_RESPONSE",
      }
    }

    return {
      status: "success",
      endpoint,
      httpStatus: response.status,
      latencyMs,
      checkedAtIso: new Date(now()).toISOString(),
      detailCode: "OK",
      categoriesCount,
    }
  } catch (error) {
    const latencyMs = Math.max(0, now() - startedAt)
    const message = error instanceof Error ? error.message : String(error)
    const isOfflineOrTimeout =
      /abort|timeout|network|fetch|offline|ECONN|ENOTFOUND|Failed to fetch/i.test(message)
    return {
      status: isOfflineOrTimeout ? "offline" : "error",
      endpoint,
      latencyMs,
      checkedAtIso: new Date(now()).toISOString(),
      detailCode: isOfflineOrTimeout ? "NETWORK_UNREACHABLE" : "PROBE_FAILED",
    }
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}
