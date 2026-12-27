/**
 * MOB-028 — Security (Change Password) & Communication Channels
 * (Email / WhatsApp Normalization, Independent Verification & Uniqueness Guard) Core.
 *
 * Pure TypeScript domain module (zero React Native dependency -> fast deterministic tests):
 * - Normalizes Egypt (+20), Saudi Arabia (+966), UAE (+971), Arabic-Indic digits (`٠-٩`),
 *   and international pasted numbers (`+...`, `00...`) to a single canonical E.164 value
 *   without ever duplicating country dial prefixes.
 * - Enforces password complexity matching server `validatePasswordComplexity` and strictly
 *   requires `currentPassword` (zero logging of passwords or OTPs).
 * - Guarantees independent channel state transitions:
 *   - Rejecting a duplicate phone (409) NEVER modifies the previous phone or verification flags.
 *   - Updating WhatsApp invalidates ONLY `whatsappVerified` (NEVER clears `emailVerified`!).
 *   - Updating Email invalidates ONLY `emailVerified` (NEVER clears `whatsappVerified`!).
 */

import type { AppLocale } from "../i18n/translations"
import {
  COUNTRY_DIAL_OPTIONS,
  detectDefaultDialCode,
  normalizeResetPhoneInput,
  type CountryDialOption,
} from "../auth/passwordResetCore"

export { COUNTRY_DIAL_OPTIONS, detectDefaultDialCode, type CountryDialOption }

export interface SecurityChannelStatus {
  email: string
  phone: string
  emailVerified: boolean
  whatsappVerified: boolean
  firstName: string
  lastName: string
}

export interface ChangePasswordDraft {
  currentPassword: string
  newPassword: string
  confirmPassword: string
}

export interface ChangePasswordValidation {
  valid: boolean
  checks: {
    minLength: boolean
    hasUpper: boolean
    hasLower: boolean
    hasDigit: boolean
    matchesConfirm: boolean
    differentFromCurrent: boolean
  }
  fieldErrors: {
    currentPassword?: string
    newPassword?: string
    confirmPassword?: string
  }
}

export interface NormalizedChannelPhone {
  dialCode: string
  localNumber: string
  e164: string
  isValid: boolean
}

const DIAL_BY_LENGTH = [...COUNTRY_DIAL_OPTIONS].sort((a, b) => b.dial.length - a.dial.length)
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Splits a stored E.164 phone (e.g. `+201001234567`, `+966551234567`) into
 * country `dialCode` + `localNumber` so the country code selector sits beside the local field.
 */
export function splitPhoneIntoDialAndLocal(rawPhone: string): {
  dialCode: string
  localNumber: string
} {
  const clean = rawPhone.trim()
  if (!clean) {
    return { dialCode: detectDefaultDialCode(), localNumber: "" }
  }
  const normalized = normalizeResetPhoneInput({
    dialCode: detectDefaultDialCode(),
    rawPhone: clean,
  })
  if (normalized.e164) {
    const matched = DIAL_BY_LENGTH.find((opt) => normalized.e164.startsWith(opt.dial))
    if (matched) {
      return {
        dialCode: matched.dial,
        localNumber: normalized.e164.slice(matched.dial.length),
      }
    }
  }
  return { dialCode: normalized.dialCode, localNumber: normalized.localNumber }
}

/**
 * Normalizes local or pasted international WhatsApp number (Egypt, Saudi, UAE, Arabic digits,
 * `00...` or `+...` paste) into a single canonical E.164 number without duplicating prefixes.
 */
export function normalizeChannelPhoneInput(params: {
  dialCode: string
  rawLocalOrPasted: string
}): NormalizedChannelPhone {
  return normalizeResetPhoneInput({
    dialCode: params.dialCode,
    rawPhone: params.rawLocalOrPasted,
  })
}

/**
 * Validates the Change Password form matching `POST /api/auth/change-password` server rules.
 */
export function validateChangePasswordDraft(
  draft: ChangePasswordDraft,
  locale: AppLocale = "ar",
): ChangePasswordValidation {
  const ar = locale === "ar"
  const fieldErrors: ChangePasswordValidation["fieldErrors"] = {}

  const minLength = draft.newPassword.length >= 8
  const hasUpper = /[A-Z]/.test(draft.newPassword)
  const hasLower = /[a-z]/.test(draft.newPassword)
  const hasDigit = /\d/.test(draft.newPassword)
  const matchesConfirm =
    draft.confirmPassword.length > 0 && draft.newPassword === draft.confirmPassword
  const differentFromCurrent =
    draft.currentPassword.length === 0 || draft.newPassword !== draft.currentPassword

  if (!draft.currentPassword) {
    fieldErrors.currentPassword = ar
      ? "أدخل كلمة المرور الحالية للمتابعة."
      : "Enter your current password to continue."
  }

  if (!minLength || !hasUpper || !hasLower || !hasDigit) {
    fieldErrors.newPassword = ar
      ? "كلمة المرور الجديدة يجب أن لا تقل عن 8 أحرف وتشمل حرفًا كبيرًا وحرفًا صغيرًا ورقمًا."
      : "New password must be 8+ chars with uppercase, lowercase, and a number."
  } else if (!differentFromCurrent) {
    fieldErrors.newPassword = ar
      ? "كلمة المرور الجديدة يجب أن تختلف عن الحالية."
      : "New password must be different from your current password."
  }

  if (!matchesConfirm) {
    fieldErrors.confirmPassword = ar
      ? "تأكيد كلمة المرور غير مطابق."
      : "Password confirmation does not match."
  }

  return {
    valid: Object.keys(fieldErrors).length === 0,
    checks: {
      minLength,
      hasUpper,
      hasLower,
      hasDigit,
      matchesConfirm,
      differentFromCurrent,
    },
    fieldErrors,
  }
}

export function validateEmailChannelUpdate(
  rawEmail: string,
  currentEmail: string,
  locale: AppLocale = "ar",
): { valid: true; normalizedEmail: string } | { valid: false; error: string } {
  const ar = locale === "ar"
  const normalized = rawEmail.trim().toLowerCase()
  if (!EMAIL_REGEX.test(normalized)) {
    return {
      valid: false,
      error: ar ? "أدخل بريدًا إلكترونيًا صالحًا." : "Enter a valid email address.",
    }
  }
  if (normalized === currentEmail.trim().toLowerCase()) {
    return {
      valid: false,
      error: ar ? "هذا هو نفس بريدك المسجل حاليًا." : "This is already your current email address.",
    }
  }
  return { valid: true, normalizedEmail: normalized }
}

export function validateWhatsappChannelUpdate(params: {
  dialCode: string
  rawInput: string
  currentPhone: string
  locale?: AppLocale
}): { valid: true; canonicalE164: string; dialCode: string; localNumber: string } | { valid: false; error: string } {
  const ar = (params.locale ?? "ar") === "ar"
  const norm = normalizeChannelPhoneInput({
    dialCode: params.dialCode,
    rawLocalOrPasted: params.rawInput,
  })
  if (!norm.isValid || !norm.e164) {
    return {
      valid: false,
      error: ar
        ? "أدخل رقم واتساب دولي صحيحًا مع كود الدولة."
        : "Enter a valid international WhatsApp number with country code.",
    }
  }
  const currentNorm = normalizeChannelPhoneInput({
    dialCode: params.dialCode,
    rawLocalOrPasted: params.currentPhone,
  })
  if (currentNorm.isValid && currentNorm.e164 === norm.e164) {
    return {
      valid: false,
      error: ar ? "هذا هو نفس رقم الواتساب المسجل حاليًا." : "This is already your registered WhatsApp number.",
    }
  }
  return {
    valid: true,
    canonicalE164: norm.e164,
    dialCode: norm.dialCode,
    localNumber: norm.localNumber,
  }
}

/**
 * Pure channel state reducer enforcing MOB-028 independence rules:
 * - Rejected update (e.g. 409 duplicate number) returns `prev` untouched!
 * - Accepted WhatsApp update sets `whatsappVerified: false` ONLY (preserves `emailVerified`).
 * - Accepted Email update sets `emailVerified: false` ONLY (preserves `whatsappVerified`).
 */
export function applyContactChannelUpdateResult(
  prev: SecurityChannelStatus,
  result:
    | { ok: true; channel: "email"; newValue: string }
    | { ok: true; channel: "whatsapp"; newValue: string }
    | { ok: false; error: string },
): SecurityChannelStatus {
  if (!result.ok) {
    return prev
  }
  if (result.channel === "whatsapp") {
    return {
      ...prev,
      phone: result.newValue,
      whatsappVerified: false,
      // Strictly preserves `emailVerified`!
      emailVerified: prev.emailVerified,
    }
  }
  return {
    ...prev,
    email: result.newValue,
    emailVerified: false,
    // Strictly preserves `whatsappVerified`!
    whatsappVerified: prev.whatsappVerified,
  }
}

export function createIsolatedWebPreviewChannels(locale: AppLocale): SecurityChannelStatus {
  const ar = locale === "ar"
  return {
    email: "moaz@zanatytrading.eg",
    phone: "+201001234567",
    emailVerified: true,
    whatsappVerified: true,
    firstName: ar ? "معاذ" : "Moaz",
    lastName: ar ? "الزناتي" : "El-Zanaty",
  }
}
