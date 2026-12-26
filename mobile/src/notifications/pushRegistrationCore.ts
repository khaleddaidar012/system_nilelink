/**
 * MOB-015 — Notifications Permission Primer & Push Device Registration Core.
 *
 * Pure TypeScript lifecycle engine (zero React Native dependency -> fast deterministic tests):
 * - Enforces showing our branded primer BEFORE requesting the real OS notification prompt.
 * - Never fakes or mimics the native OS alert; respects user choice (`not_now` / `denied`).
 * - Denying permission NEVER blocks sign-in or reading in-app notifications.
 * - Registers an approved device EXACTLY ONCE per identical fingerprint (idempotent).
 * - Rotates FCM/APNs push token cleanly in-place when OS issues a new token.
 * - Immediately revokes device subscription on logout OR when switching Account A -> B.
 * - Masks push tokens in every diagnostic record so zero secrets leak to logs.
 */

import type { AppLocale } from "../i18n/translations"
import type { SoundChoice } from "./soundConfig"

export type PushPermissionState = "granted" | "denied" | "undetermined"
export type PushPlatform = "android" | "ios"

export interface PushRegistrationSyncContext {
  userId: string
  platform: PushPlatform
  appVersion?: string
  channelVersion: number
  soundEnabled: boolean
  soundChoice: SoundChoice
  locale: AppLocale
}

export interface PersistedPushRegistrationState {
  activeUserId: string | null
  deviceId: string | null
  lastRegisteredFingerprint: string | null
  lastRegisteredTokenMask: string | null
  lastRegisteredAtIso: string | null
  dismissedUserIds: string[]
}

export const EMPTY_PUSH_REGISTRATION_STATE: PersistedPushRegistrationState = {
  activeUserId: null,
  deviceId: null,
  lastRegisteredFingerprint: null,
  lastRegisteredTokenMask: null,
  lastRegisteredAtIso: null,
  dismissedUserIds: [],
}

export interface PushKeyValueStore {
  getItem(key: string): Promise<string | null>
  setItem(key: string, value: string): Promise<void>
  removeItem(key: string): Promise<void>
}

export interface PushDeviceApiAdapter {
  registerDevice(payload: {
    deviceId: string
    platform: PushPlatform
    pushToken: string
    appVersion?: string
    channelVersion: number
    notificationsEnabled: boolean
    soundEnabled: boolean
    soundPreference: SoundChoice
    locale: AppLocale
  }): Promise<{ success: boolean }>
  revokeDevice(payload: { deviceId?: string; pushToken?: string }): Promise<{ success: boolean }>
}

export interface PushRuntimeAdapter {
  getOrCreateDeviceId(): Promise<string>
  readPermission(): Promise<PushPermissionState>
  requestPermission(): Promise<PushPermissionState>
  getNativePushToken(): Promise<string | null>
}

export interface RedactedRegistrationEvent {
  action: "registered" | "rotated" | "skipped_idempotent" | "revoked" | "permission_denied" | "deferred" | "token_unavailable"
  userId: string | null
  deviceId: string | null
  tokenMask: string | null
  permission: PushPermissionState
  atIso: string
}

export function maskPushToken(token: string | null | undefined): string | null {
  if (!token) return null
  const trimmed = token.trim()
  if (trimmed.length <= 6) return "***"
  return `***${trimmed.slice(-4)}`
}

export function buildPushRegistrationFingerprint(params: {
  userId: string
  deviceId: string
  platform: PushPlatform
  pushToken: string
  channelVersion: number
  soundEnabled: boolean
  soundChoice: SoundChoice
  locale: AppLocale
}): string {
  const effectiveSoundPref: SoundChoice = params.soundEnabled ? params.soundChoice : "silent"
  return [
    params.userId,
    params.deviceId,
    params.platform,
    params.pushToken,
    String(params.channelVersion),
    params.soundEnabled ? "1" : "0",
    effectiveSoundPref,
    params.locale,
  ].join("|")
}

/**
 * Determines whether the in-app Notifications Permission Primer should automatically
 * appear after user authentication.
 *
 * Rules:
 * - Only for authenticated users (`userId` present).
 * - Never auto-shown if OS permission is already `granted` (silently sync device instead).
 * - Never auto-shown if OS permission is `denied` (respect device choice; user can open
 *   primer/settings anytime to jump to OS settings).
 * - Never auto-shown twice for the same user after tapping "Later / لاحقًا".
 */
export function shouldShowNotificationPrimer(params: {
  userId: string | null | undefined
  osPermission: PushPermissionState
  state: PersistedPushRegistrationState
}): boolean {
  if (!params.userId) return false
  if (params.osPermission !== "undetermined") return false
  if (params.state.dismissedUserIds.includes(params.userId)) return false
  return true
}

const STATE_STORAGE_KEY = "nilelink.push.registration.v1"

export class PushDeviceRegistrationManager {
  private readonly store: PushKeyValueStore
  private readonly api: PushDeviceApiAdapter
  private readonly runtime: PushRuntimeAdapter
  private readonly onEvent?: (event: RedactedRegistrationEvent) => void
  private lastKnownToken: string | null = null
  private inFlightSync: Promise<void> = Promise.resolve()

  constructor(options: {
    store: PushKeyValueStore
    api: PushDeviceApiAdapter
    runtime: PushRuntimeAdapter
    onEvent?: (event: RedactedRegistrationEvent) => void
  }) {
    this.store = options.store
    this.api = options.api
    this.runtime = options.runtime
    this.onEvent = options.onEvent
  }

  private emit(event: Omit<RedactedRegistrationEvent, "atIso">): void {
    this.onEvent?.({ ...event, atIso: new Date().toISOString() })
  }

  async loadState(): Promise<PersistedPushRegistrationState> {
    try {
      const raw = await this.store.getItem(STATE_STORAGE_KEY)
      if (!raw) return { ...EMPTY_PUSH_REGISTRATION_STATE, dismissedUserIds: [] }
      const parsed = JSON.parse(raw) as Partial<PersistedPushRegistrationState>
      return {
        activeUserId: typeof parsed.activeUserId === "string" ? parsed.activeUserId : null,
        deviceId: typeof parsed.deviceId === "string" ? parsed.deviceId : null,
        lastRegisteredFingerprint:
          typeof parsed.lastRegisteredFingerprint === "string" ? parsed.lastRegisteredFingerprint : null,
        lastRegisteredTokenMask:
          typeof parsed.lastRegisteredTokenMask === "string" ? parsed.lastRegisteredTokenMask : null,
        lastRegisteredAtIso:
          typeof parsed.lastRegisteredAtIso === "string" ? parsed.lastRegisteredAtIso : null,
        dismissedUserIds: Array.isArray(parsed.dismissedUserIds)
          ? parsed.dismissedUserIds.filter((v): v is string => typeof v === "string")
          : [],
      }
    } catch {
      return { ...EMPTY_PUSH_REGISTRATION_STATE, dismissedUserIds: [] }
    }
  }

  private async saveState(next: PersistedPushRegistrationState): Promise<void> {
    await this.store.setItem(STATE_STORAGE_KEY, JSON.stringify(next))
  }

  async shouldPromptAfterAuth(userId: string): Promise<{
    shouldShowPrimer: boolean
    permission: PushPermissionState
  }> {
    const [permission, state] = await Promise.all([
      this.runtime.readPermission(),
      this.loadState(),
    ])
    return {
      shouldShowPrimer: shouldShowNotificationPrimer({
        userId,
        osPermission: permission,
        state,
      }),
      permission,
    }
  }

  /**
   * User tapped "Later / لاحقًا" on the Notifications Primer.
   * Respects choice immediately and lets user continue using the app & in-app inbox.
   */
  async deferPrimer(userId: string): Promise<void> {
    const state = await this.loadState()
    const dismissed = state.dismissedUserIds.includes(userId)
      ? state.dismissedUserIds
      : [...state.dismissedUserIds, userId]
    await this.saveState({ ...state, dismissedUserIds: dismissed })
    const permission = await this.runtime.readPermission()
    this.emit({
      action: "deferred",
      userId,
      deviceId: state.deviceId,
      tokenMask: state.lastRegisteredTokenMask,
      permission,
    })
  }

  /**
   * User tapped "Enable notifications" on the Primer -> invokes REAL OS dialog.
   * - If granted: registers the device ONCE on the backend.
   * - If denied: records dismissal cleanly without blocking app entry or in-app inbox.
   */
  async requestPermissionAndRegister(
    context: PushRegistrationSyncContext,
  ): Promise<{
    permission: PushPermissionState
    registered: boolean
    canContinueInApp: true
  }> {
    const permission = await this.runtime.requestPermission()
    if (permission !== "granted") {
      await this.deferPrimer(context.userId)
      const state = await this.loadState()
      this.emit({
        action: "permission_denied",
        userId: context.userId,
        deviceId: state.deviceId,
        tokenMask: null,
        permission,
      })
      return { permission, registered: false, canContinueInApp: true }
    }

    const res = await this.ensureRegisteredOnce(context)
    return { permission, registered: res.registered, canContinueInApp: true }
  }

  /**
   * Ensures the device is registered ONCE for `context.userId` when OS permission is `granted`.
   * - Serialized via `inFlightSync` to avoid duplicate concurrent POST calls.
   * - Deduplicates identical fingerprints (idempotent across renders / app launches).
   * - If `overridePushToken` is supplied (OS token rotation), rotates token cleanly in place.
   * - If `activeUserId` changed (User A -> User B), clears A's fingerprint so B registers fresh
   *   and atomically revokes A's binding on D1.
   */
  async ensureRegisteredOnce(
    context: PushRegistrationSyncContext,
    overridePushToken?: string,
  ): Promise<{ registered: boolean; rotated: boolean; skipped: boolean }> {
    let outcome = { registered: false, rotated: false, skipped: false }

    this.inFlightSync = this.inFlightSync
      .catch(() => undefined)
      .then(async () => {
        const permission = await this.runtime.readPermission()
        if (permission !== "granted") {
          outcome = { registered: false, rotated: false, skipped: true }
          return
        }

        const pushToken = (overridePushToken ?? (await this.runtime.getNativePushToken()))?.trim() ?? ""
        if (!pushToken) {
          this.emit({
            action: "token_unavailable",
            userId: context.userId,
            deviceId: null,
            tokenMask: null,
            permission,
          })
          outcome = { registered: false, rotated: false, skipped: true }
          return
        }

        const deviceId = await this.runtime.getOrCreateDeviceId()
        const state = await this.loadState()
        const switchedUser = Boolean(state.activeUserId && state.activeUserId !== context.userId)
        const nextFingerprint = buildPushRegistrationFingerprint({
          userId: context.userId,
          deviceId,
          platform: context.platform,
          pushToken,
          channelVersion: context.channelVersion,
          soundEnabled: context.soundEnabled,
          soundChoice: context.soundChoice,
          locale: context.locale,
        })

        if (!switchedUser && state.lastRegisteredFingerprint === nextFingerprint) {
          this.lastKnownToken = pushToken
          this.emit({
            action: "skipped_idempotent",
            userId: context.userId,
            deviceId,
            tokenMask: maskPushToken(pushToken),
            permission,
          })
          outcome = { registered: true, rotated: false, skipped: true }
          return
        }

        const isRotation = Boolean(
          !switchedUser &&
            state.activeUserId === context.userId &&
            state.lastRegisteredTokenMask &&
            state.lastRegisteredTokenMask !== maskPushToken(pushToken),
        )

        const effectiveSoundPref: SoundChoice = context.soundEnabled ? context.soundChoice : "silent"
        await this.api.registerDevice({
          deviceId,
          platform: context.platform,
          pushToken,
          appVersion: context.appVersion,
          channelVersion: context.channelVersion,
          notificationsEnabled: true,
          soundEnabled: context.soundEnabled,
          soundPreference: effectiveSoundPref,
          locale: context.locale,
        })

        this.lastKnownToken = pushToken
        await this.saveState({
          activeUserId: context.userId,
          deviceId,
          lastRegisteredFingerprint: nextFingerprint,
          lastRegisteredTokenMask: maskPushToken(pushToken),
          lastRegisteredAtIso: new Date().toISOString(),
          dismissedUserIds: state.dismissedUserIds,
        })

        this.emit({
          action: isRotation ? "rotated" : "registered",
          userId: context.userId,
          deviceId,
          tokenMask: maskPushToken(pushToken),
          permission,
        })
        outcome = { registered: true, rotated: isRotation, skipped: false }
      })

    await this.inFlightSync
    return outcome
  }

  /**
   * Handles OS-pushed FCM/APNs token rotation while user is signed in.
   */
  async handleTokenRotation(
    context: PushRegistrationSyncContext,
    newPushToken: string,
  ): Promise<{ registered: boolean; rotated: boolean; skipped: boolean }> {
    return this.ensureRegisteredOnce(context, newPushToken)
  }

  /**
   * Revokes this device's active push subscription on the server immediately on logout
   * or OS permission revocation so expired/old-account alerts never arrive on this device.
   */
  async revokeCurrentDevice(userId?: string | null): Promise<{ revoked: boolean }> {
    let revoked = false
    this.inFlightSync = this.inFlightSync
      .catch(() => undefined)
      .then(async () => {
        const state = await this.loadState()
        const deviceId = state.deviceId ?? (await this.runtime.getOrCreateDeviceId().catch(() => null))
        const targetUser = userId ?? state.activeUserId
        if (deviceId || this.lastKnownToken) {
          try {
            await this.api.revokeDevice({
              ...(deviceId ? { deviceId } : {}),
              ...(this.lastKnownToken ? { pushToken: this.lastKnownToken } : {}),
            })
            revoked = true
          } catch {
            // Best-effort revocation; server also revokes on re-bind or invalid token.
          }
        }
        this.lastKnownToken = null
        await this.saveState({
          activeUserId: null,
          deviceId,
          lastRegisteredFingerprint: null,
          lastRegisteredTokenMask: null,
          lastRegisteredAtIso: null,
          dismissedUserIds: state.dismissedUserIds.filter((id) => id !== targetUser),
        })
        this.emit({
          action: "revoked",
          userId: targetUser,
          deviceId,
          tokenMask: null,
          permission: await this.runtime.readPermission().catch(() => "undetermined"),
        })
      })

    await this.inFlightSync
    return { revoked }
  }
}
