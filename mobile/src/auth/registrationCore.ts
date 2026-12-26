/**
 * MOB-011 — 3-Step Company & Administrator Registration Core (Pure Node-testable Logic).
 *
 * Strictly mirrors `app/api/auth/register/route.ts`, `lib/accounts/d1-handlers.ts`, and
 * `lib/auth/password.ts`:
 * - Step 1 (`company`): Company name, Commercial Register #, Tax Card #, Industry, Country, City.
 * - Step 2 (`administrator`): First name, Last name, Email, normalized single international E.164
 *   phone/WhatsApp (Arabic-Indic digits + international paste deduplication), optional Username.
 * - Step 3 (`password`): Password & Confirm matching 5-rule server complexity + Terms acceptance.
 * - Security guarantee: `serializeSafeRegistrationDraft` NEVER stores `password` or
 *   `confirmPassword` in draft persistence; returning to earlier steps preserves regular fields.
 * - Field-level server conflict mapper routes duplicate `email`, `phone`, `username`,
 *   `commercialRegisterNumber`, and `taxCardNumber` directly to the exact step & field.
 */

import {
  detectDefaultDialCode,
  evaluateResetPasswordStrength,
  normalizeResetPhoneInput,
  type ResetPasswordStrength,
} from "./passwordResetCore"
import type { GuestRegistrationPrefill } from "../guest/quickQuoteCore"

export type RegistrationStep = 1 | 2 | 3

export type RegistrationFieldName =
  | "companyName"
  | "commercialRegisterNumber"
  | "taxCardNumber"
  | "industry"
  | "country"
  | "city"
  | "firstName"
  | "lastName"
  | "email"
  | "phone"
  | "username"
  | "password"
  | "confirmPassword"
  | "acceptedTerms"

export interface RegistrationDraftFields {
  companyName: string
  commercialRegisterNumber: string
  taxCardNumber: string
  industry: string
  country: string
  city: string
  firstName: string
  lastName: string
  email: string
  dialCode: string
  localPhone: string
  username: string
}

export interface RegistrationFormState extends RegistrationDraftFields {
  password: string
  confirmPassword: string
  acceptedTerms: boolean
}

export interface RegisterCompanyApiPayload {
  firstName: string
  lastName: string
  username?: string
  email: string
  password: string
  confirmPassword: string
  phone: string
  companyName: string
  commercialRegisterNumber: string
  taxCardNumber: string
  industry: string
  country: string
  city: string
}

export interface RegisterCompanyApiResponse {
  success: boolean
  message?: string
  verificationEmailSent?: boolean
  user?: {
    id: string
    email: string
    username?: string
    role: "customer_admin" | "customer"
    firstName: string
    lastName: string
    phone?: string
    customerId: string | null
    companyName?: string
    accountStatus?: string
    emailVerified?: boolean
    whatsappVerified?: boolean
  }
}

export const REGISTRATION_INDUSTRIES = [
  { value: "Logistics & Trade", ar: "التجارة والخدمات اللوجستية", en: "Logistics & Trade" },
  { value: "Food & Agriculture", ar: "الأغذية والحاصلات الزراعية", en: "Food & Agriculture" },
  { value: "Manufacturing & Industrial", ar: "التصنيع والمعدات الصناعية", en: "Manufacturing & Industrial" },
  { value: "Furniture & Wood", ar: "الأثاث والأخشاب", en: "Furniture & Wood" },
  { value: "Textiles & Apparel", ar: "المنسوجات والملابس", en: "Textiles & Apparel" },
  { value: "Chemicals & Plastics", ar: "الكيماويات والبلاستيك", en: "Chemicals & Plastics" },
  { value: "Building Materials", ar: "مواد البناء والرخام", en: "Building Materials" },
  { value: "Electronics & Machinery", ar: "الإلكترونيات والآلات", en: "Electronics & Machinery" },
] as const

export const REGISTRATION_COUNTRIES = [
  { value: "Egypt", ar: "مصر", en: "Egypt" },
  { value: "Saudi Arabia", ar: "السعودية", en: "Saudi Arabia" },
  { value: "United Arab Emirates", ar: "الإمارات", en: "United Arab Emirates" },
  { value: "Kuwait", ar: "الكويت", en: "Kuwait" },
  { value: "Qatar", ar: "قطر", en: "Qatar" },
  { value: "Jordan", ar: "الأردن", en: "Jordan" },
  { value: "Turkey", ar: "تركيا", en: "Turkey" },
  { value: "Other", ar: "دولة أخرى", en: "Other" },
] as const

const ARABIC_DIGIT_MAP: Record<string, string> = {
  "٠": "0",
  "١": "1",
  "٢": "2",
  "٣": "3",
  "٤": "4",
  "٥": "5",
  "٦": "6",
  "٧": "7",
  "٨": "8",
  "٩": "9",
  "۰": "0",
  "۱": "1",
  "۲": "2",
  "۳": "3",
  "۴": "4",
  "۵": "5",
  "۶": "6",
  "۷": "7",
  "۸": "8",
  "۹": "9",
}

export function normalizeLatinDigits(raw: string): string {
  return raw.replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_DIGIT_MAP[ch] ?? ch)
}

export function createInitialRegistrationState(
  prefill?: GuestRegistrationPrefill | null,
): RegistrationFormState {
  const base: RegistrationFormState = {
    companyName: "",
    commercialRegisterNumber: "",
    taxCardNumber: "",
    industry: "Logistics & Trade",
    country: "Egypt",
    city: "Cairo",
    firstName: "",
    lastName: "",
    email: "",
    dialCode: detectDefaultDialCode(),
    localPhone: "",
    username: "",
    password: "",
    confirmPassword: "",
    acceptedTerms: false,
  }
  return prefill ? applyGuestQuotePrefillToState(base, prefill) : base
}

/**
 * Safely merges allowed prefill fields from MOB-009 Quick Quote into registration state.
 * Never attaches quote IDs, tokens, or passwords.
 */
export function applyGuestQuotePrefillToState(
  state: RegistrationFormState,
  prefill: GuestRegistrationPrefill | null | undefined,
): RegistrationFormState {
  if (!prefill) return state
  const next = { ...state }
  if (!next.firstName && prefill.firstName) next.firstName = prefill.firstName
  if (!next.lastName && prefill.lastName) next.lastName = prefill.lastName
  if (!next.email && prefill.email) next.email = prefill.email
  if (!next.localPhone && prefill.e164Phone) {
    const parsed = normalizeResetPhoneInput({
      dialCode: next.dialCode,
      rawPhone: prefill.e164Phone,
    })
    next.dialCode = parsed.dialCode
    next.localPhone = parsed.localNumber
  }
  return next
}

/**
 * MOB-011 Security Rule:
 * NEVER persist `password` or `confirmPassword` in registration drafts!
 * Only normal company & administrator metadata fields are serialized.
 */
export function serializeSafeRegistrationDraft(state: RegistrationFormState): string {
  const safe: RegistrationDraftFields = {
    companyName: state.companyName,
    commercialRegisterNumber: state.commercialRegisterNumber,
    taxCardNumber: state.taxCardNumber,
    industry: state.industry,
    country: state.country,
    city: state.city,
    firstName: state.firstName,
    lastName: state.lastName,
    email: state.email,
    dialCode: state.dialCode,
    localPhone: state.localPhone,
    username: state.username,
  }
  return JSON.stringify(safe)
}

export function deserializeSafeRegistrationDraft(raw: string | null | undefined): RegistrationFormState {
  const base = createInitialRegistrationState()
  if (!raw) return base
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    if (!parsed || typeof parsed !== "object") return base
    return {
      ...base,
      companyName: typeof parsed.companyName === "string" ? parsed.companyName : base.companyName,
      commercialRegisterNumber:
        typeof parsed.commercialRegisterNumber === "string"
          ? parsed.commercialRegisterNumber
          : base.commercialRegisterNumber,
      taxCardNumber:
        typeof parsed.taxCardNumber === "string" ? parsed.taxCardNumber : base.taxCardNumber,
      industry: typeof parsed.industry === "string" && parsed.industry ? parsed.industry : base.industry,
      country: typeof parsed.country === "string" && parsed.country ? parsed.country : base.country,
      city: typeof parsed.city === "string" && parsed.city ? parsed.city : base.city,
      firstName: typeof parsed.firstName === "string" ? parsed.firstName : base.firstName,
      lastName: typeof parsed.lastName === "string" ? parsed.lastName : base.lastName,
      email: typeof parsed.email === "string" ? parsed.email : base.email,
      dialCode: typeof parsed.dialCode === "string" && parsed.dialCode ? parsed.dialCode : base.dialCode,
      localPhone: typeof parsed.localPhone === "string" ? parsed.localPhone : base.localPhone,
      username: typeof parsed.username === "string" ? parsed.username : base.username,
      // Explicitly ALWAYS blank even if someone tampered with stored JSON
      password: "",
      confirmPassword: "",
      acceptedTerms: false,
    }
  } catch {
    return base
  }
}

export type RegistrationValidationErrorCode =
  | "company_name_min"
  | "cr_number_min"
  | "tax_number_min"
  | "first_name_min"
  | "last_name_min"
  | "email_invalid"
  | "phone_invalid"
  | "username_invalid"
  | "password_weak"
  | "password_mismatch"
  | "terms_required"

export function evaluateRegistrationPassword(password: string): ResetPasswordStrength {
  return evaluateResetPasswordStrength(password)
}

export function validateRegistrationStep(
  step: RegistrationStep,
  state: RegistrationFormState,
): { valid: boolean; errors: Partial<Record<RegistrationFieldName, RegistrationValidationErrorCode>> } {
  const errors: Partial<Record<RegistrationFieldName, RegistrationValidationErrorCode>> = {}

  if (step === 1) {
    if (state.companyName.trim().length < 2) errors.companyName = "company_name_min"
    const cr = normalizeLatinDigits(state.commercialRegisterNumber).trim()
    if (cr.length < 3) errors.commercialRegisterNumber = "cr_number_min"
    const tax = normalizeLatinDigits(state.taxCardNumber).trim()
    if (tax.replace(/[ -]/g, "").length < 3) errors.taxCardNumber = "tax_number_min"
  }

  if (step === 2) {
    if (state.firstName.trim().length < 2) errors.firstName = "first_name_min"
    if (state.lastName.trim().length < 2) errors.lastName = "last_name_min"
    const email = state.email.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = "email_invalid"
    const phone = normalizeResetPhoneInput({
      dialCode: state.dialCode,
      rawPhone: state.localPhone,
    })
    if (!phone.isValid) errors.phone = "phone_invalid"
    const username = state.username.trim()
    if (username && (username.length < 3 || username.length > 30 || !/^[a-zA-Z0-9_]+$/.test(username))) {
      errors.username = "username_invalid"
    }
  }

  if (step === 3) {
    const strength = evaluateRegistrationPassword(state.password)
    if (!strength.isValid) errors.password = "password_weak"
    if (!state.confirmPassword || state.confirmPassword !== state.password) {
      errors.confirmPassword = "password_mismatch"
    }
    if (!state.acceptedTerms) errors.acceptedTerms = "terms_required"
  }

  return { valid: Object.keys(errors).length === 0, errors }
}

export function buildRegisterApiPayload(
  state: RegistrationFormState,
): {
  valid: boolean
  firstInvalidStep?: RegistrationStep
  errors: Partial<Record<RegistrationFieldName, RegistrationValidationErrorCode>>
  payload?: RegisterCompanyApiPayload
} {
  for (const step of [1, 2, 3] as const) {
    const check = validateRegistrationStep(step, state)
    if (!check.valid) {
      return { valid: false, firstInvalidStep: step, errors: check.errors }
    }
  }

  const normalizedPhone = normalizeResetPhoneInput({
    dialCode: state.dialCode,
    rawPhone: state.localPhone,
  })
  const cleanUsername = state.username.trim().toLowerCase()

  return {
    valid: true,
    errors: {},
    payload: {
      companyName: state.companyName.trim(),
      commercialRegisterNumber: normalizeLatinDigits(state.commercialRegisterNumber).trim(),
      taxCardNumber: normalizeLatinDigits(state.taxCardNumber).trim(),
      industry: state.industry.trim() || "Logistics & Trade",
      country: state.country.trim() || "Egypt",
      city: state.city.trim() || "Cairo",
      firstName: state.firstName.trim(),
      lastName: state.lastName.trim(),
      email: state.email.trim().toLowerCase(),
      phone: normalizedPhone.e164,
      ...(cleanUsername ? { username: cleanUsername } : {}),
      password: state.password,
      confirmPassword: state.confirmPassword,
    },
  }
}

export interface MappedRegistrationServerError {
  step: RegistrationStep
  field?: RegistrationFieldName
  code:
    | "duplicate_email"
    | "duplicate_phone"
    | "duplicate_username"
    | "duplicate_cr"
    | "duplicate_tax"
    | "password_policy"
    | "generic"
}

export function mapRegistrationServerError(params: {
  serverField?: string
  serverMessage?: string
}): MappedRegistrationServerError {
  const f = (params.serverField ?? "").trim()
  const msg = (params.serverMessage ?? "").toLowerCase()

  if (f === "email" || msg.includes("email")) {
    return { step: 2, field: "email", code: "duplicate_email" }
  }
  if (f === "phone" || msg.includes("phone") || msg.includes("whatsapp")) {
    return { step: 2, field: "phone", code: "duplicate_phone" }
  }
  if (f === "username" || msg.includes("username")) {
    return { step: 2, field: "username", code: "duplicate_username" }
  }
  if (f === "commercialRegisterNumber" || msg.includes("commercial registration")) {
    return { step: 1, field: "commercialRegisterNumber", code: "duplicate_cr" }
  }
  if (f === "taxCardNumber" || msg.includes("tax")) {
    return { step: 1, field: "taxCardNumber", code: "duplicate_tax" }
  }
  if (f === "password" || msg.includes("password")) {
    return { step: 3, field: "password", code: "password_policy" }
  }
  return { step: 3, code: "generic" }
}
