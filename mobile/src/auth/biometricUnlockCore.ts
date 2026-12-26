/**
 * MOB-006 — Biometric App Unlock (Face ID / Touch ID / Android BiometricPrompt) Core.
 *
 * Pure TypeScript domain engine (runs in React Native, Expo Web, and Node automated tests):
 * - NEVER stores passwords, raw session secrets, or biometric templates on device.
 * - Stores only non-sensitive per-account binding metadata (`boundUserId`, `maskedEmail`,
 *   `hardwareType`) plus per-user `skippedUserIds` so skipping never re-prompts repeatedly.
 * - Strictly gates protected workspace entry on BOTH:
 *     1) OS biometric verification succeeding, AND
 *     2) Server session refresh (`POST /api/auth/refresh`) + current user verification
 *        (`GET /api/auth/me`) confirming the exact same active `boundUserId`.
 * - A successful OS biometric check can NEVER revive a server-revoked session or unlock
 *   a different account's session.
 * - Automatically unlinks biometric binding upon logout or account switch.
 */

import type { KeyValueStoreAdapter } from "../offline/offlineEngineCore"
import type { AuthMeResponse, MobileUserRole } from "../services/apiContract"
import {
  extractSessionFromAuthMe,
  isAccountSuspendedOrBlocked,
  type AuthenticatedSessionRecord,
} from "./authSessionCore"

export type BiometricHardwareType = "face_id" | "touch_id" | "biometric_prompt" | "none"

export interface BiometricCapabilityInfo {
  available: boolean
  enrolled: boolean
  hardwareType: BiometricHardwareType
}

export interface BiometricBindingRecord {
  boundUserId: string
  maskedEmail: string
  role: MobileUserRole
  hardwareType: Exclude<BiometricHardwareType, "none">
  enabledAtIso: string
}

export interface BiometricPersistedState {
  binding: BiometricBindingRecord | null
  skippedUserIds: string[]
}

export type BiometricChallengeResult =
  | { success: true }
  | { success: false; reason: "cancelled" | "failed" | "unavailable" | "lockout" }

export type BiometricUnlockOutcome =
  | { ok: true; session: AuthenticatedSessionRecord }
  | {
      ok: false
      reason:
        | "no_binding"
        | "biometric_cancelled"
        | "biometric_failed"
        | "biometric_unavailable"
        | "server_session_revoked"
        | "account_mismatch"
        | "account_suspended"
    }

const BIOMETRIC_STATE_KEY = "nilelink.mob006.biometric_state.v1"

const FORBIDDEN_PERSISTED_KEYS = /pass|secret|token|cookie|template|fingerprint|faceData/i

export function maskEmailForBiometricSheet(email: string): string {
  const trimmed = email.trim()
  const atIndex = trimmed.indexOf("@")
  if (atIndex <= 1) return trimmed || "***"
  const local = trimmed.slice(0, atIndex)
  const domain = trimmed.slice(atIndex)
  return `${local.slice(0, 2)}***${domain}`
}

export function sanitizeBiometricPersistedState(raw: unknown): BiometricPersistedState {
  if (!raw || typeof raw !== "object") {
    return { binding: null, skippedUserIds: [] }
  }
  const obj = raw as Partial<BiometricPersistedState>
  const skipped = Array.isArray(obj.skippedUserIds)
    ? Array.from(new Set(obj.skippedUserIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0)))
    : []

  let binding: BiometricBindingRecord | null = null
  if (obj.binding && typeof obj.binding === "object") {
    const b = obj.binding as Partial<BiometricBindingRecord>
    if (
      typeof b.boundUserId === "string" &&
      b.boundUserId.trim() &&
      typeof b.maskedEmail === "string" &&
      typeof b.role === "string" &&
      (b.hardwareType === "face_id" || b.hardwareType === "touch_id" || b.hardwareType === "biometric_prompt") &&
      typeof b.enabledAtIso === "string"
    ) {
      binding = {
        boundUserId: b.boundUserId,
        maskedEmail: b.maskedEmail,
        role: b.role as MobileUserRole,
        hardwareType: b.hardwareType,
        enabledAtIso: b.enabledAtIso,
      }
    }
  }
  return { binding, skippedUserIds: skipped }
}

/**
 * Verifies a serialized state string never accidentally stores passwords, tokens,
 * or raw biometric templates.
 */
export function hasForbiddenBiometricSecrets(serializedState: string): boolean {
  try {
    const parsed = JSON.parse(serializedState) as Record<string, unknown>
    const walk = (node: unknown): boolean => {
      if (!node || typeof node !== "object") return false
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        if (FORBIDDEN_PERSISTED_KEYS.test(k)) return true
        if (walk(v)) return true
      }
      return false
    }
    return walk(parsed)
  } catch {
    return false
  }
}

export class BiometricSessionManager {
  private readonly store: KeyValueStoreAdapter
  private readonly nowIso: () => string

  constructor(store: KeyValueStoreAdapter, nowIso: () => string = () => new Date().toISOString()) {
    this.store = store
    this.nowIso = nowIso
  }

  async loadState(): Promise<BiometricPersistedState> {
    try {
      const raw = await this.store.getItem(BIOMETRIC_STATE_KEY)
      if (!raw) return { binding: null, skippedUserIds: [] }
      return sanitizeBiometricPersistedState(JSON.parse(raw))
    } catch {
      return { binding: null, skippedUserIds: [] }
    }
  }

  private async saveState(state: BiometricPersistedState): Promise<void> {
    const clean = sanitizeBiometricPersistedState(state)
    await this.store.setItem(BIOMETRIC_STATE_KEY, JSON.stringify(clean))
  }

  /**
   * Returns true ONLY when:
   * - Hardware biometric capability is available and enrolled, AND
   * - This user has neither enabled biometric unlock nor explicitly skipped it earlier.
   */
  async shouldShowEnrollmentPrompt(
    userId: string,
    capability: BiometricCapabilityInfo,
  ): Promise<boolean> {
    if (!userId.trim()) return false
    if (!capability.available || !capability.enrolled || capability.hardwareType === "none") {
      return false
    }
    const state = await this.loadState()
    if (state.binding?.boundUserId === userId) return false
    if (state.skippedUserIds.includes(userId)) return false
    return true
  }

  /**
   * Enrolls biometric session unlock for the verified account ONLY after an active
   * OS biometric check succeeds. Automatically replaces any previous account binding.
   */
  async enrollForUser(params: {
    session: AuthenticatedSessionRecord
    hardwareType: Exclude<BiometricHardwareType, "none">
    authenticate: () => Promise<BiometricChallengeResult>
  }): Promise<{ ok: true; binding: BiometricBindingRecord } | { ok: false; reason: "cancelled" | "failed" | "unavailable" | "lockout" }> {
    const auth = await params.authenticate()
    if (!auth.success) {
      return { ok: false, reason: auth.reason }
    }

    const state = await this.loadState()
    const binding: BiometricBindingRecord = {
      boundUserId: params.session.userId,
      maskedEmail: maskEmailForBiometricSheet(params.session.email),
      role: params.session.role,
      hardwareType: params.hardwareType,
      enabledAtIso: this.nowIso(),
    }

    await this.saveState({
      binding,
      skippedUserIds: state.skippedUserIds.filter((id) => id !== params.session.userId),
    })

    return { ok: true, binding }
  }

  /**
   * Skips enrollment for this user so the prompt is NOT shown again on future sign-ins.
   */
  async skipForUser(userId: string): Promise<void> {
    if (!userId.trim()) return
    const state = await this.loadState()
    const nextSkipped = Array.from(new Set([...state.skippedUserIds, userId]))
    await this.saveState({
      binding: state.binding?.boundUserId === userId ? null : state.binding,
      skippedUserIds: nextSkipped,
    })
  }

  /**
   * Called whenever a different account logs in via password/OTP:
   * strictly prevents Account B from inheriting Account A's biometric binding.
   */
  async enforceAccountSwitchIsolation(activeUserId: string): Promise<boolean> {
    const state = await this.loadState()
    if (state.binding && state.binding.boundUserId !== activeUserId) {
      await this.saveState({
        binding: null,
        skippedUserIds: state.skippedUserIds,
      })
      return true
    }
    return false
  }

  /**
   * Unlinks biometric binding completely on logout or manual disable in Settings.
   */
  async revokeBinding(): Promise<void> {
    const state = await this.loadState()
    await this.saveState({
      binding: null,
      skippedUserIds: state.skippedUserIds,
    })
  }

  /**
   * Full MOB-006 biometric session resume flow:
   * 1) Require valid local binding (never password/biometric template).
   * 2) Perform OS Face ID / Touch ID / BiometricPrompt challenge.
   * 3) ALWAYS resume via server refresh (`POST /api/auth/refresh`) + `GET /api/auth/me`.
   * 4) Reject & revoke binding if server session was revoked, suspended, or belongs to another account.
   */
  async unlockSession(params: {
    authenticate: () => Promise<BiometricChallengeResult>
    refreshSession: () => Promise<boolean>
    fetchAuthMe: () => Promise<AuthMeResponse>
  }): Promise<BiometricUnlockOutcome> {
    const state = await this.loadState()
    const binding = state.binding
    if (!binding) {
      return { ok: false, reason: "no_binding" }
    }

    const challenge = await params.authenticate()
    if (!challenge.success) {
      if (challenge.reason === "cancelled") return { ok: false, reason: "biometric_cancelled" }
      if (challenge.reason === "unavailable") return { ok: false, reason: "biometric_unavailable" }
      return { ok: false, reason: "biometric_failed" }
    }

    // Even after OS biometric succeeds, server refresh MUST approve the session.
    const refreshed = await params.refreshSession()
    if (!refreshed) {
      await this.revokeBinding()
      return { ok: false, reason: "server_session_revoked" }
    }

    let me: AuthMeResponse
    try {
      me = await params.fetchAuthMe()
    } catch {
      await this.revokeBinding()
      return { ok: false, reason: "server_session_revoked" }
    }

    if (!me.authenticated || !me.user) {
      await this.revokeBinding()
      return { ok: false, reason: "server_session_revoked" }
    }

    if (isAccountSuspendedOrBlocked(me.user.status, me.customer?.accountStatus)) {
      await this.revokeBinding()
      return { ok: false, reason: "account_suspended" }
    }

    // Account-switch protection: NEVER let Account A's binding unlock Account B's session.
    if (me.user.id !== binding.boundUserId) {
      await this.revokeBinding()
      return { ok: false, reason: "account_mismatch" }
    }

    const session = extractSessionFromAuthMe(me)
    if (!session) {
      await this.revokeBinding()
      return { ok: false, reason: "server_session_revoked" }
    }

    return { ok: true, session }
  }
}
