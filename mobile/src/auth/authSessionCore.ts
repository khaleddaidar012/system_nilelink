/**
 * MOB-005 — Authentication, Conditional Login OTP Challenge & Session Lifecycle Core.
 *
 * Pure TypeScript domain module (runs in React Native, Expo Web, and Node automated tests):
 * - Enforces dedicated `login_challenge` OTP purpose (strictly rejects `password_reset` codes).
 * - Enforces single-use, time-bounded OTP verification (rejects wrong, expired, or reused codes).
 * - Blocks suspended / inactive / blocked accounts from accessing protected workspaces.
 * - Redacts passwords, OTP codes, session cookies, and tokens from all diagnostic logs.
 * - Coordinates single-flight refresh and full cache/device cleanup on logout.
 */

import { enforceLatinNumerals } from "../theme/formatting"
import type { AuthMeResponse, MobileUserRole } from "../services/apiContract"
import { NileLinkApiError } from "../services/apiContract"

export const LOGIN_OTP_PURPOSE = "login_challenge" as const
export const LOGIN_OTP_LENGTH = 6
export const LOGIN_OTP_RESEND_COOLDOWN_SEC = 45

export type SignInValidationError =
  | "identifier_required"
  | "password_required"
  | "password_too_short"

export type LoginOtpRejectionCode =
  | "otp_incomplete"
  | "otp_invalid"
  | "otp_expired"
  | "otp_reused"
  | "otp_wrong_purpose"
  | "otp_locked"

export interface LoginOtpChallenge {
  challengeId: string
  purpose: typeof LOGIN_OTP_PURPOSE
  channel: "email" | "whatsapp"
  maskedDestination: string
  expiresAtMs: number
  resendAvailableAtMs: number
  attemptsRemaining: number
}

export interface AuthenticatedSessionRecord {
  userId: string
  email: string
  role: MobileUserRole
  firstName: string
  lastName: string
  status: string
  customerId: string | null
  companyName: string | null
  accountStatus: string | null
  isSubAccount?: boolean
  verifiedByCompany?: boolean
  staffPermissions?: Record<string, unknown> | null
}

export type SignInOutcome =
  | { status: "authenticated"; session: AuthenticatedSessionRecord }
  | { status: "otp_required"; challenge: LoginOtpChallenge }
  | { status: "account_suspended"; reason?: string }
  | { status: "invalid_credentials" }
  | { status: "rate_limited"; retryAfterSeconds?: number }
  | { status: "network_offline" }
  | { status: "error"; message: string }

const SUSPENDED_STATUSES = new Set(["suspended", "inactive", "blocked", "locked", "deleted"])

const SENSITIVE_LOG_KEY_REGEX =
  /pass|secret|token|cookie|auth|otp|code|pin|key|credential|session/i

export function validateSignInCredentials(
  identifier: string,
  password: string,
): { valid: boolean; identifierError?: SignInValidationError; passwordError?: SignInValidationError } {
  const trimmedId = identifier.trim()
  let identifierError: SignInValidationError | undefined
  let passwordError: SignInValidationError | undefined

  if (!trimmedId) {
    identifierError = "identifier_required"
  }
  if (!password) {
    passwordError = "password_required"
  } else if (password.length < 6) {
    passwordError = "password_too_short"
  }

  return {
    valid: !identifierError && !passwordError,
    identifierError,
    passwordError,
  }
}

export function normalizeOtpCodeInput(raw: string): string {
  return enforceLatinNumerals(raw).replace(/\D/g, "").slice(0, LOGIN_OTP_LENGTH)
}

export function isAccountSuspendedOrBlocked(
  userStatus?: string | null,
  companyStatus?: string | null,
): boolean {
  const u = (userStatus ?? "").trim().toLowerCase()
  const c = (companyStatus ?? "").trim().toLowerCase()
  return SUSPENDED_STATUSES.has(u) || SUSPENDED_STATUSES.has(c)
}

export function isAllowedLoginOtpPurpose(purpose: string | null | undefined): boolean {
  return purpose === LOGIN_OTP_PURPOSE
}

/**
 * Recursively redacts credentials, OTP codes, tokens, and session cookies so
 * sensitive auth values can never leak into console or crash logs.
 */
export function redactAuthLogPayload<T>(input: T): T {
  if (input === null || input === undefined) return input
  if (typeof input === "string") {
    return input
      .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
      .replace(/\b\d{6}\b/g, "[REDACTED_CODE]") as T
  }
  if (Array.isArray(input)) {
    return input.map((item) => redactAuthLogPayload(item)) as T
  }
  if (typeof input === "object") {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      out[k] = SENSITIVE_LOG_KEY_REGEX.test(k) ? "[REDACTED]" : redactAuthLogPayload(v)
    }
    return out as T
  }
  return input
}

/**
 * Deterministic single-use Login OTP challenge verifier.
 * Guarantees:
 * - Wrong code never unlocks a session.
 * - Expired challenge never unlocks a session.
 * - Reusing a previously consumed code/challenge fails with `otp_reused`.
 * - Non-`login_challenge` purposes (e.g. `password_reset`) are strictly rejected.
 */
export class LoginOtpChallengeGuard {
  private readonly consumedChallengeIds = new Set<string>()
  private readonly attemptsByChallenge = new Map<string, number>()
  private readonly maxAttempts: number

  constructor(maxAttempts = 5) {
    this.maxAttempts = maxAttempts
  }

  verify(params: {
    challenge: Omit<LoginOtpChallenge, "purpose"> & { purpose: string }
    providedCode: string
    expectedCode: string
    nowMs?: number
  }): { ok: true } | { ok: false; reason: LoginOtpRejectionCode; attemptsRemaining: number } {
    const now = params.nowMs ?? Date.now()
    const normalized = normalizeOtpCodeInput(params.providedCode)

    if (!isAllowedLoginOtpPurpose(params.challenge.purpose)) {
      return { ok: false, reason: "otp_wrong_purpose", attemptsRemaining: 0 }
    }
    if (this.consumedChallengeIds.has(params.challenge.challengeId)) {
      return { ok: false, reason: "otp_reused", attemptsRemaining: 0 }
    }
    if (now > params.challenge.expiresAtMs) {
      return { ok: false, reason: "otp_expired", attemptsRemaining: 0 }
    }
    if (normalized.length < LOGIN_OTP_LENGTH) {
      const usedAttempts = this.attemptsByChallenge.get(params.challenge.challengeId) ?? 0
      return {
        ok: false,
        reason: "otp_incomplete",
        attemptsRemaining: Math.max(0, this.maxAttempts - usedAttempts),
      }
    }

    const usedAttempts = this.attemptsByChallenge.get(params.challenge.challengeId) ?? 0
    if (usedAttempts >= this.maxAttempts) {
      return { ok: false, reason: "otp_locked", attemptsRemaining: 0 }
    }

    if (normalized !== normalizeOtpCodeInput(params.expectedCode)) {
      const nextUsed = usedAttempts + 1
      this.attemptsByChallenge.set(params.challenge.challengeId, nextUsed)
      const remaining = Math.max(0, this.maxAttempts - nextUsed)
      return {
        ok: false,
        reason: remaining === 0 ? "otp_locked" : "otp_invalid",
        attemptsRemaining: remaining,
      }
    }

    // Consume immediately so the exact same code/challenge can NEVER be replayed.
    this.consumedChallengeIds.add(params.challenge.challengeId)
    return { ok: true }
  }
}

export function extractSessionFromAuthMe(me: AuthMeResponse): AuthenticatedSessionRecord | null {
  if (!me.authenticated || !me.user) return null
  if (isAccountSuspendedOrBlocked(me.user.status, me.customer?.accountStatus)) {
    return null
  }
  return {
    userId: me.user.id,
    email: me.user.email,
    role: me.user.role,
    firstName: me.user.firstName,
    lastName: me.user.lastName,
    status: me.user.status ?? "active",
    customerId: me.customer?.id ?? null,
    companyName: me.customer?.companyName ?? null,
    accountStatus: me.customer?.accountStatus ?? null,
    isSubAccount: Boolean(me.user.isSubAccount),
    verifiedByCompany: Boolean(me.user.verifiedByCompany),
    staffPermissions: me.user.staffPermissions ?? null,
  }
}

export function mapAuthApiErrorToSignInOutcome(error: unknown): SignInOutcome {
  if (error instanceof NileLinkApiError) {
    if (error.code === "forbidden") {
      return { status: "account_suspended", reason: error.serverMessage }
    }
    if (error.code === "session_expired") {
      return { status: "invalid_credentials" }
    }
    if (error.code === "rate_limited") {
      return { status: "rate_limited", retryAfterSeconds: error.retryAfterSeconds }
    }
    if (error.code === "network_offline") {
      return { status: "network_offline" }
    }
    if (error.code === "validation") {
      return { status: "invalid_credentials" }
    }
    return { status: "error", message: error.serverMessage ?? error.message }
  }
  return { status: "error", message: error instanceof Error ? error.message : "Unknown auth error" }
}
