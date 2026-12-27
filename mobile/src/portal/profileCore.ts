/**
 * MOB-027 — Account Profile, Company Info, Legal Read-Only Guard,
 * Minimal Allowed Diff & Resilient Avatar Core.
 *
 * Pure TypeScript domain module (zero React Native dependency -> fast deterministic tests):
 * - Strictly separates Personal User data from Company Legal/Contact data.
 * - NEVER substitutes `customer.contactPhone` as a fallback for an empty `user.phone`
 *   (prevents accidental `whatsappVerified` reset when updating personal name!).
 * - Marks legal/compliance fields (`commercialRegisterNumber`, `taxCardNumber`,
 *   `accountStatus`, `customerCode`, `email`) as read-only and gates company-info edits
 *   strictly to `customer_admin` (non-sub-account).
 * - Computes a minimal allowed PUT patch containing ONLY modified permitted fields.
 * - Validates avatar image uploads (`JPG/PNG/WEBP <= 2 MB`) and guarantees avatar upload
 *   errors NEVER clear unsaved form edits!
 */

import type { AppLocale } from "../i18n/translations"

export const MAX_AVATAR_BYTES = 2 * 1024 * 1024 // 2 MB exact server limit
export const ALLOWED_AVATAR_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const

export type AllowedAvatarMimeType = (typeof ALLOWED_AVATAR_MIME_TYPES)[number]

export interface PortalUserProfile {
  id: string
  username: string
  email: string
  firstName: string
  lastName: string
  /** Strictly the user's own account phone (`""` when empty — NEVER copied from `customer.contactPhone`!). */
  phone: string
  avatarUrl: string | null
  role: string
  isSubAccount: boolean
  emailVerified: boolean
  whatsappVerified: boolean
  createdAt: string | null
}

export interface PortalCompanyProfile {
  id: string
  customerCode: string | null
  companyName: string
  /** Legal read-only field */
  commercialRegisterNumber: string
  /** Legal read-only field */
  taxCardNumber: string
  /** Compliance read-only field */
  accountStatus: string
  statusReason: string | null
  /** Official company contact phone (NEVER substituted into `user.phone`!) */
  contactPhone: string
  contactEmail: string
  industry: string
  country: string
  city: string
  address: string
  maxAllowedDocuments: number
}

export interface PortalOperationsSummary {
  totalShipments: number
  activeShipments: number
  deliveredShipments: number
}

export interface PortalProfileBundle {
  user: PortalUserProfile
  customer: PortalCompanyProfile | null
  operations: PortalOperationsSummary
}

export interface UserProfileEditDraft {
  firstName: string
  lastName: string
  username: string
  phone: string
}

export interface CompanyProfileEditDraft {
  companyName: string
  industry: string
  country: string
  city: string
  address: string
}

export interface ProfileEditPermissions {
  canEditPersonalFields: boolean
  canEditCompanyFields: boolean
  readOnlyLegalFields: readonly string[]
}

export interface ProfileFieldErrors {
  firstName?: string
  lastName?: string
  username?: string
  phone?: string
  companyName?: string
  industry?: string
  country?: string
  city?: string
  address?: string
}

export interface ProfileFormStateSnapshot {
  userDraft: UserProfileEditDraft
  companyDraft: CompanyProfileEditDraft
  avatarUrl: string | null
  avatarError: string | null
}

const USERNAME_REGEX = /^[a-zA-Z0-9_.-]+$/

export const READ_ONLY_LEGAL_FIELDS = [
  "commercialRegisterNumber",
  "taxCardNumber",
  "customerCode",
  "accountStatus",
  "email",
  "contactEmail",
  "contactPhone",
] as const

function asString(val: unknown, fallback = ""): string {
  return typeof val === "string" ? val : fallback
}

function asOptionalString(val: unknown): string | null {
  return typeof val === "string" && val.trim().length > 0 ? val.trim() : null
}

function asNumber(val: unknown, fallback = 0): number {
  const n = typeof val === "number" ? val : Number(val)
  return Number.isFinite(n) ? n : fallback
}

/**
 * Parses `GET /api/portal/profile` strictly separating `user` from `customer`.
 * CRITICAL: `user.phone` stays `""` when empty — NEVER populated from `customer.contactPhone`!
 */
export function parsePortalProfileResponse(raw: Record<string, unknown>): PortalProfileBundle | null {
  const u = raw.user && typeof raw.user === "object" ? (raw.user as Record<string, unknown>) : null
  if (!u) return null
  const id = asOptionalString(u.id) ?? asOptionalString(u._id)
  if (!id) return null

  const user: PortalUserProfile = {
    id,
    username: asString(u.username),
    email: asString(u.email),
    firstName: asString(u.firstName),
    lastName: asString(u.lastName),
    // Strictly user's own phone only — NEVER fall back to customer.contactPhone!
    phone: asString(u.phone),
    avatarUrl: asOptionalString(u.avatarUrl),
    role: asString(u.role, "customer"),
    isSubAccount: u.isSubAccount === true || asString(u.role) === "customer",
    emailVerified: u.emailVerified === true,
    whatsappVerified: u.whatsappVerified === true,
    createdAt: asOptionalString(u.createdAt),
  }

  const c =
    raw.customer && typeof raw.customer === "object"
      ? (raw.customer as Record<string, unknown>)
      : null

  const customer: PortalCompanyProfile | null = c
    ? {
        id: asOptionalString(c.id) ?? asOptionalString(c._id) ?? "",
        customerCode: asOptionalString(c.customerCode),
        companyName: asString(c.companyName),
        commercialRegisterNumber: asString(c.commercialRegisterNumber),
        taxCardNumber: asString(c.taxCardNumber),
        accountStatus: asString(c.accountStatus, "unverified"),
        statusReason: asOptionalString(c.statusReason),
        contactPhone: asString(c.contactPhone),
        contactEmail: asString(c.contactEmail),
        industry: asString(c.industry),
        country: asString(c.country),
        city: asString(c.city),
        address: asString(c.address),
        maxAllowedDocuments: Math.max(1, asNumber(c.maxAllowedDocuments, 20)),
      }
    : null

  const ops =
    raw.operations && typeof raw.operations === "object"
      ? (raw.operations as Record<string, unknown>)
      : null

  return {
    user,
    customer: customer && customer.id ? customer : null,
    operations: {
      totalShipments: Math.max(0, asNumber(ops?.totalShipments, 0)),
      activeShipments: Math.max(0, asNumber(ops?.activeShipments, 0)),
      deliveredShipments: Math.max(0, asNumber(ops?.deliveredShipments, 0)),
    },
  }
}

export function getProfileEditPermissions(user: Pick<PortalUserProfile, "role" | "isSubAccount">): ProfileEditPermissions {
  const canEditCompanyFields = user.role === "customer_admin" && !user.isSubAccount
  return {
    canEditPersonalFields: true,
    canEditCompanyFields,
    readOnlyLegalFields: READ_ONLY_LEGAL_FIELDS,
  }
}

export function createUserDraftFromProfile(user: PortalUserProfile): UserProfileEditDraft {
  return {
    firstName: user.firstName,
    lastName: user.lastName,
    username: user.username,
    // Strictly preserves empty `""` if user has no personal phone!
    phone: user.phone,
  }
}

export function createCompanyDraftFromProfile(
  customer: PortalCompanyProfile | null,
): CompanyProfileEditDraft {
  return {
    companyName: customer?.companyName ?? "",
    industry: customer?.industry ?? "",
    country: customer?.country ?? "",
    city: customer?.city ?? "",
    address: customer?.address ?? "",
  }
}

/**
 * Builds the minimal allowed `PUT /api/portal/profile` payload containing ONLY
 * genuinely modified permitted fields:
 * - Editing `firstName`/`lastName` omits `phone` -> preserves `whatsappVerified`!
 * - Sub-accounts never emit company fields.
 * - Legal read-only fields are NEVER emitted.
 */
export function buildAllowedPersonalProfilePatch(
  baseline: PortalUserProfile,
  draft: UserProfileEditDraft,
): Record<string, string> {
  const patch: Record<string, string> = {}

  const nextFirst = draft.firstName.trim()
  if (nextFirst !== baseline.firstName.trim()) {
    patch.firstName = nextFirst
  }

  const nextLast = draft.lastName.trim()
  if (nextLast !== baseline.lastName.trim()) {
    patch.lastName = nextLast
  }

  const nextUsername = draft.username.trim().toLowerCase()
  const baseUsername = baseline.username.trim().toLowerCase()
  if (nextUsername && nextUsername !== baseUsername) {
    patch.username = nextUsername
  }

  // Strictly include `phone` ONLY when the user actively entered a different non-empty value!
  const nextPhone = draft.phone.trim()
  const basePhone = baseline.phone.trim()
  if (nextPhone && nextPhone !== basePhone) {
    patch.phone = nextPhone
  }

  return patch
}

export function buildAllowedCompanyProfilePatch(
  user: Pick<PortalUserProfile, "role" | "isSubAccount">,
  baseline: PortalCompanyProfile | null,
  draft: CompanyProfileEditDraft,
): Record<string, string> {
  if (!baseline || !getProfileEditPermissions(user).canEditCompanyFields) {
    return {}
  }

  const patch: Record<string, string> = {}
  const fields: Array<keyof CompanyProfileEditDraft> = [
    "companyName",
    "industry",
    "country",
    "city",
    "address",
  ]
  for (const field of fields) {
    const nextVal = draft[field].trim()
    const baseVal = baseline[field].trim()
    if (nextVal !== baseVal) {
      patch[field] = nextVal
    }
  }
  return patch
}

export function validatePersonalProfilePatch(
  patch: Record<string, string>,
  locale: AppLocale = "ar",
): ProfileFieldErrors {
  const ar = locale === "ar"
  const errors: ProfileFieldErrors = {}

  if (Object.hasOwn(patch, "firstName")) {
    if (patch.firstName!.length < 2 || patch.firstName!.length > 80) {
      errors.firstName = ar
        ? "الاسم الأول يجب أن يكون بين حرفين و80 حرفًا."
        : "First name must be between 2 and 80 characters."
    }
  }
  if (Object.hasOwn(patch, "lastName")) {
    if (patch.lastName!.length < 2 || patch.lastName!.length > 80) {
      errors.lastName = ar
        ? "اسم العائلة يجب أن يكون بين حرفين و80 حرفًا."
        : "Last name must be between 2 and 80 characters."
    }
  }
  if (Object.hasOwn(patch, "username")) {
    if (
      patch.username!.length < 3 ||
      patch.username!.length > 30 ||
      !USERNAME_REGEX.test(patch.username!)
    ) {
      errors.username = ar
        ? "اسم المستخدم بين 3 و30 حرفًا (أحرف إنجليزية وأرقام و _ . - فقط)."
        : "Username must be 3–30 chars (letters, numbers, _, ., - only)."
    }
  }
  if (Object.hasOwn(patch, "phone")) {
    if (patch.phone!.length < 8 || patch.phone!.length > 20) {
      errors.phone = ar
        ? "رقم الهاتف يجب أن يكون بين 8 و20 رمزًا متضمنًا كود الدولة."
        : "Phone number must be 8–20 characters including country code."
    }
  }

  return errors
}

export function validateCompanyProfilePatch(
  patch: Record<string, string>,
  locale: AppLocale = "ar",
): ProfileFieldErrors {
  const ar = locale === "ar"
  const errors: ProfileFieldErrors = {}

  if (Object.hasOwn(patch, "companyName") && patch.companyName!.length < 2) {
    errors.companyName = ar
      ? "اسم الشركة يجب أن يكون حرفين على الأقل."
      : "Company name must be at least 2 characters."
  }
  return errors
}

export function validateAvatarFile(file: {
  mimeType: string
  sizeBytes: number
}): { valid: true } | { valid: false; reason: "empty" | "too_large" | "unsupported_type" } {
  if (!Number.isFinite(file.sizeBytes) || file.sizeBytes <= 0) {
    return { valid: false, reason: "empty" }
  }
  if (file.sizeBytes > MAX_AVATAR_BYTES) {
    return { valid: false, reason: "too_large" }
  }
  const normalized = file.mimeType.toLowerCase().trim()
  if (!ALLOWED_AVATAR_MIME_TYPES.includes(normalized as AllowedAvatarMimeType)) {
    return { valid: false, reason: "unsupported_type" }
  }
  return { valid: true }
}

/**
 * Applies an avatar upload outcome WITHOUT ever clearing or mutating unsaved form drafts!
 */
export function applyAvatarUploadOutcome(
  current: ProfileFormStateSnapshot,
  outcome: { ok: true; avatarUrl: string } | { ok: false; errorMessage: string },
): ProfileFormStateSnapshot {
  if (outcome.ok) {
    return {
      ...current,
      avatarUrl: outcome.avatarUrl,
      avatarError: null,
    }
  }
  return {
    ...current,
    avatarError: outcome.errorMessage,
  }
}

export function createIsolatedWebPreviewProfile(
  locale: AppLocale,
  opts: { emptyPersonalPhone?: boolean; subAccount?: boolean } = {},
): PortalProfileBundle {
  const ar = locale === "ar"
  return {
    user: {
      id: opts.subAccount ? "usr_prev_sub_1" : "usr_prev_admin_1",
      username: opts.subAccount ? "sara.ops" : "moaz.zanaty",
      email: opts.subAccount ? "sara@zanatytrading.eg" : "moaz@zanatytrading.eg",
      firstName: opts.subAccount ? (ar ? "سارة" : "Sara") : ar ? "معاذ" : "Moaz",
      lastName: opts.subAccount ? (ar ? "المهدي" : "El-Mahdy") : ar ? "الزناتي" : "El-Zanaty",
      phone: opts.emptyPersonalPhone ? "" : "+201001234567",
      avatarUrl: null,
      role: opts.subAccount ? "customer" : "customer_admin",
      isSubAccount: Boolean(opts.subAccount),
      emailVerified: true,
      whatsappVerified: !opts.emptyPersonalPhone,
      createdAt: "2026-03-14T09:00:00.000Z",
    },
    customer: {
      id: "cust_prev_a",
      customerCode: "NL-CO-2041",
      companyName: ar ? "شركة الزناتي للاستيراد والتصدير" : "Zanaty Import & Export Co.",
      commercialRegisterNumber: "CR-984120-EG",
      taxCardNumber: "412-889-021",
      accountStatus: "active",
      statusReason: null,
      contactPhone: "+201229998877",
      contactEmail: "info@zanatytrading.eg",
      industry: ar ? "تجارة واستيراد مواد صناعية" : "Industrial Equipment & Trading",
      country: ar ? "مصر" : "Egypt",
      city: ar ? "الإسكندرية" : "Alexandria",
      address: ar ? "برج العرب الصناعية، المنطقة الرابعة" : "Borg El-Arab Industrial Zone 4",
      maxAllowedDocuments: 20,
    },
    operations: {
      totalShipments: 18,
      activeShipments: 4,
      deliveredShipments: 14,
    },
  }
}
