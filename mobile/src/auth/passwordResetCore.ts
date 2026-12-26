/**
 * MOB-007 — Password Recovery Core (Email & WhatsApp OTP + Phone Normalization).
 *
 * Pure TypeScript domain module matching the NileLink website contract:
 * - Mirrors `lib/phone/country-codes.ts` (`COUNTRY_DIAL_OPTIONS` & `detectDefaultDialCode`).
 * - Accepts Arabic-Indic (`٠-٩`) & Persian (`۰-۹`) digits and international pasted numbers
 *   (`+20...`, `0020...`, `20...`), automatically stripping duplicate country dial prefixes.
 * - Preserves selected channel across resends and respects server `expiresInSeconds`.
 * - Enforces 2-phase confirmation (`verifyOnly: true` before password form, then final confirm
 *   validated again by server) with zero OTP/password logging and zero account enumeration.
 */

import { enforceLatinNumerals } from "../theme/formatting"
import { normalizeOtpCodeInput } from "./authSessionCore"

export type PasswordResetChannel = "email" | "whatsapp"
export type PasswordResetStep = "channel" | "otp" | "password" | "success"

export interface CountryDialOption {
  code: string
  dial: string
  ar: string
  en: string
}

export const COUNTRY_DIAL_OPTIONS: readonly CountryDialOption[] = [
  { code: "EG", dial: "+20", ar: "مصر", en: "Egypt" },
  { code: "SA", dial: "+966", ar: "السعودية", en: "Saudi Arabia" },
  { code: "AE", dial: "+971", ar: "الإمارات", en: "UAE" },
  { code: "KW", dial: "+965", ar: "الكويت", en: "Kuwait" },
  { code: "QA", dial: "+974", ar: "قطر", en: "Qatar" },
  { code: "BH", dial: "+973", ar: "البحرين", en: "Bahrain" },
  { code: "OM", dial: "+968", ar: "عُمان", en: "Oman" },
  { code: "JO", dial: "+962", ar: "الأردن", en: "Jordan" },
  { code: "LB", dial: "+961", ar: "لبنان", en: "Lebanon" },
  { code: "LY", dial: "+218", ar: "ليبيا", en: "Libya" },
  { code: "SD", dial: "+249", ar: "السودان", en: "Sudan" },
  { code: "IQ", dial: "+964", ar: "العراق", en: "Iraq" },
  { code: "MA", dial: "+212", ar: "المغرب", en: "Morocco" },
  { code: "TN", dial: "+216", ar: "تونس", en: "Tunisia" },
  { code: "DZ", dial: "+213", ar: "الجزائر", en: "Algeria" },
  { code: "TR", dial: "+90", ar: "تركيا", en: "Turkey" },
  { code: "CN", dial: "+86", ar: "الصين", en: "China" },
  { code: "IN", dial: "+91", ar: "الهند", en: "India" },
  { code: "GB", dial: "+44", ar: "المملكة المتحدة", en: "United Kingdom" },
  { code: "US", dial: "+1", ar: "الولايات المتحدة", en: "United States" },
  { code: "DE", dial: "+49", ar: "ألمانيا", en: "Germany" },
  { code: "FR", dial: "+33", ar: "فرنسا", en: "France" },
  { code: "IT", dial: "+39", ar: "إيطاليا", en: "Italy" },
  { code: "ES", dial: "+34", ar: "إسبانيا", en: "Spain" },
  { code: "NL", dial: "+31", ar: "هولندا", en: "Netherlands" },
  { code: "GR", dial: "+30", ar: "اليونان", en: "Greece" },
]

const TZ_TO_DIAL: Record<string, string> = {
  "Africa/Cairo": "+20",
  "Asia/Riyadh": "+966",
  "Asia/Dubai": "+971",
  "Asia/Kuwait": "+965",
  "Asia/Qatar": "+974",
  "Asia/Bahrain": "+973",
  "Asia/Muscat": "+968",
  "Asia/Amman": "+962",
  "Asia/Beirut": "+961",
  "Africa/Tripoli": "+218",
  "Africa/Khartoum": "+249",
  "Asia/Baghdad": "+964",
  "Africa/Casablanca": "+212",
  "Africa/Tunis": "+216",
  "Africa/Algiers": "+213",
  "Europe/Istanbul": "+90",
  "Asia/Shanghai": "+86",
  "Asia/Kolkata": "+91",
  "Europe/London": "+44",
  "America/New_York": "+1",
  "America/Chicago": "+1",
  "America/Los_Angeles": "+1",
  "Europe/Berlin": "+49",
  "Europe/Paris": "+33",
  "Europe/Rome": "+39",
  "Europe/Madrid": "+34",
  "Europe/Amsterdam": "+31",
  "Europe/Athens": "+30",
}

const DIAL_OPTIONS_BY_LENGTH = [...COUNTRY_DIAL_OPTIONS].sort(
  (a, b) => b.dial.length - a.dial.length,
)

export function detectDefaultDialCode(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
    if (tz && TZ_TO_DIAL[tz]) return TZ_TO_DIAL[tz]
  } catch {
    // Ignore Intl errors
  }
  return "+20"
}

export interface NormalizedResetPhone {
  dialCode: string
  localNumber: string
  e164: string
  isValid: boolean
}

/**
 * Normalizes a local or pasted international phone input matching the website's
 * registration-phone rules:
 * - Converts Arabic-Indic (`٠-٩`) and Persian (`۰-۹`) digits into Latin `0-9`.
 * - Strips spaces, dashes, parentheses, and LTR/RTL Unicode markers.
 * - Recognizes pasted `+...` or `00...` international numbers, updates the matched
 *   country `dialCode` if supported, and removes any duplicated country prefix
 *   (e.g. `+20+2010...`, `+20 010...`, or `201012345678` when `+20` is selected).
 */
export function normalizeResetPhoneInput(params: {
  dialCode: string
  rawPhone: string
}): NormalizedResetPhone {
  let activeDial = params.dialCode.startsWith("+") ? params.dialCode : `+${params.dialCode.replace(/\D/g, "") || "20"}`
  const latin = enforceLatinNumerals(params.rawPhone)
    .replace(/[\u200e\u200f\u202a-\u202e\s\-().]/g, "")
    .trim()

  if (!latin) {
    return { dialCode: activeDial, localNumber: "", e164: "", isValid: false }
  }

  // Handle pasted international format (`+...` or `00...`)
  let hasExplicitInternationalPrefix = false
  let digits = ""

  if (latin.startsWith("+")) {
    hasExplicitInternationalPrefix = true
    digits = latin.replace(/\D/g, "")
  } else if (latin.startsWith("00")) {
    hasExplicitInternationalPrefix = true
    digits = latin.slice(2).replace(/\D/g, "")
  } else {
    digits = latin.replace(/\D/g, "")
  }

  let localNumber = digits

  if (hasExplicitInternationalPrefix) {
    const matchedOption = DIAL_OPTIONS_BY_LENGTH.find((opt) =>
      digits.startsWith(opt.dial.slice(1)),
    )
    if (matchedOption) {
      activeDial = matchedOption.dial
      const dialDigits = matchedOption.dial.slice(1)
      localNumber = digits.slice(dialDigits.length)
      // Also strip accidental duplicate country code (e.g. +20201012345678)
      if (localNumber.startsWith(dialDigits) && localNumber.length >= dialDigits.length + 7) {
        localNumber = localNumber.slice(dialDigits.length)
      }
      localNumber = localNumber.replace(/^0+/, "")
      const e164 = localNumber ? `${activeDial}${localNumber}` : ""
      const totalDigits = (activeDial.slice(1) + localNumber).length
      return {
        dialCode: activeDial,
        localNumber,
        e164,
        isValid: localNumber.length >= 6 && totalDigits >= 8 && totalDigits <= 15,
      }
    }
    // Unsupported country code pasted with explicit `+` / `00` — preserve exact E.164
    const e164 = digits ? `+${digits}` : ""
    return {
      dialCode: activeDial,
      localNumber: digits,
      e164,
      isValid: digits.length >= 8 && digits.length <= 15,
    }
  }

  // Local input without `+` / `00`: deduplicate if user pasted `201012345678` while `+20` is selected
  const activeDialDigits = activeDial.replace(/\D/g, "")
  if (
    digits.startsWith(activeDialDigits) &&
    digits.length >= activeDialDigits.length + 7
  ) {
    localNumber = digits.slice(activeDialDigits.length)
    // Guard double-pasted prefix `202010...`
    if (
      localNumber.startsWith(activeDialDigits) &&
      localNumber.length >= activeDialDigits.length + 7
    ) {
      localNumber = localNumber.slice(activeDialDigits.length)
    }
  }

  localNumber = localNumber.replace(/^0+/, "")
  const e164 = localNumber ? `${activeDial}${localNumber}` : ""
  const totalDigits = (activeDialDigits + localNumber).length

  return {
    dialCode: activeDial,
    localNumber,
    e164,
    isValid: localNumber.length >= 6 && totalDigits >= 8 && totalDigits <= 15,
  }
}

export function validateResetIdentifier(params: {
  channel: PasswordResetChannel
  email: string
  dialCode: string
  rawPhone: string
}): { valid: boolean; identifier: string; error?: "email_invalid" | "phone_invalid" } {
  if (params.channel === "email") {
    const trimmed = params.email.trim().toLowerCase()
    const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)
    return valid
      ? { valid: true, identifier: trimmed }
      : { valid: false, identifier: trimmed, error: "email_invalid" }
  }
  const normalized = normalizeResetPhoneInput({
    dialCode: params.dialCode,
    rawPhone: params.rawPhone,
  })
  return normalized.isValid
    ? { valid: true, identifier: normalized.e164 }
    : { valid: false, identifier: normalized.e164, error: "phone_invalid" }
}

export interface ResetPasswordStrength {
  minLength: boolean
  hasUpper: boolean
  hasLower: boolean
  hasNumber: boolean
  hasSpecial: boolean
  isValid: boolean
  score: number
}

/** Exact mirror of `lib/auth/password.ts` complexity criteria on the backend. */
export function evaluateResetPasswordStrength(password: string): ResetPasswordStrength {
  const p = password || ""
  const minLength = p.length >= 8
  const hasUpper = /[A-Z]/.test(p)
  const hasLower = /[a-z]/.test(p)
  const hasNumber = /[0-9]/.test(p)
  const hasSpecial = /[^A-Za-z0-9]/.test(p)

  let score = 0
  if (minLength) score += 20
  if (p.length >= 12) score += 10
  if (hasUpper) score += 20
  if (hasLower) score += 20
  if (hasNumber) score += 15
  if (hasSpecial) score += 15

  return {
    minLength,
    hasUpper,
    hasLower,
    hasNumber,
    hasSpecial,
    isValid: minLength && hasUpper && hasLower && hasNumber && hasSpecial,
    score: Math.min(100, score),
  }
}

export interface ResetSessionState {
  channel: PasswordResetChannel
  identifier: string
  expiresAtMs: number
  resendAvailableAtMs: number
  expiresInSeconds: number
}

/**
 * Deterministic local/preview password-reset guard mirroring the exact server contract:
 * - Preserves selected channel across resends.
 * - Never discloses whether an account exists on `request`.
 * - Rejects wrong/expired/wrong-channel OTP on `verifyOnly` BEFORE showing password form.
 * - Rejects invalid/reused OTP on final `confirm` and consumes the code on success.
 */
export class PasswordResetFlowGuard {
  private readonly expectedCode: string
  private readonly validChannel: PasswordResetChannel
  private readonly validIdentifier: string
  private readonly expiresAtMs: number
  private consumed = false

  constructor(options: {
    expectedCode: string
    validChannel: PasswordResetChannel
    validIdentifier: string
    expiresAtMs: number
  }) {
    this.expectedCode = normalizeOtpCodeInput(options.expectedCode)
    this.validChannel = options.validChannel
    this.validIdentifier = options.validIdentifier.trim().toLowerCase()
    this.expiresAtMs = options.expiresAtMs
  }

  verifyCode(params: {
    channel: PasswordResetChannel
    identifier: string
    code: string
    nowMs?: number
  }): { ok: true } | { ok: false; reason: "invalid_or_expired" } {
    const now = params.nowMs ?? Date.now()
    const normalizedCode = normalizeOtpCodeInput(params.code)
    if (this.consumed) return { ok: false, reason: "invalid_or_expired" }
    if (now > this.expiresAtMs) return { ok: false, reason: "invalid_or_expired" }
    if (params.channel !== this.validChannel) return { ok: false, reason: "invalid_or_expired" }
    if (params.identifier.trim().toLowerCase() !== this.validIdentifier) {
      return { ok: false, reason: "invalid_or_expired" }
    }
    if (normalizedCode.length !== 6 || normalizedCode !== this.expectedCode) {
      return { ok: false, reason: "invalid_or_expired" }
    }
    return { ok: true }
  }

  confirmReset(params: {
    channel: PasswordResetChannel
    identifier: string
    code: string
    newPassword: string
    nowMs?: number
  }): { ok: true } | { ok: false; reason: "invalid_or_expired" | "weak_password" } {
    const check = this.verifyCode(params)
    if (!check.ok) return { ok: false, reason: "invalid_or_expired" }
    if (!evaluateResetPasswordStrength(params.newPassword).isValid) {
      return { ok: false, reason: "weak_password" }
    }
    this.consumed = true
    return { ok: true }
  }
}
