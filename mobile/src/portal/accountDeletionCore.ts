/**
 * MOB-040 — Shared Privacy & Account Deletion Pure TypeScript Core (Mobile).
 *
 * - Validates owner re-verification (`currentPassword`), impact acknowledgement,
 *   same-company admin handoff (`transferAdminToUserId`), and sole-admin closure confirmation.
 * - Generates stable per-attempt `Idempotency-Key` values so interrupted mobile requests
 *   can resume cleanly without duplicating server side effects.
 * - Coordinates complete local device wipe on deletion confirmation (session metadata,
 *   encrypted offline cache, pending upload queue, biometric binding, chat drafts, and
 *   push device registration) so ZERO files, tokens, or notifications linger on the device.
 */

export type DeletionAccountKind = "sub_account" | "company_admin" | "sole_admin" | "staff"

export interface DeletionSuccessorOption {
  id: string
  displayName: string
  role: string
}

export interface DeletionRetentionRule {
  category: string
  action: "erased_immediately" | "revoked_immediately" | "retained_anonymized_statutory"
  retentionPeriodDays: number
  legalBasisAr: string
  legalBasisEn: string
}

export interface AccountDeletionPreflight {
  role: string
  companyName: string | null
  accountKind: DeletionAccountKind
  isSubAccount: boolean
  isSoleCompanyAdmin: boolean
  eligibleSuccessors: DeletionSuccessorOption[]
  activePushDevicesCount: number
  appliesToWebAndMobile: boolean
  companyRecordsPreserved: boolean
  expectedCompletionDays: number
  privacyPolicyUrl: string
  publicDeletionUrl: string
  retentionSummary: DeletionRetentionRule[]
}

export interface AccountDeletionDraft {
  currentPassword: string
  impactAcknowledged: boolean
  transferAdminToUserId: string
  soleAdminClosureConfirmed: boolean
  nominatedSuccessorEmail: string
}

export interface AccountDeletionValidation {
  valid: boolean
  errorCode:
    | "NONE"
    | "PASSWORD_REQUIRED"
    | "IMPACT_REQUIRED"
    | "ADMIN_TRANSFER_REQUIRED"
    | "SOLE_ADMIN_CONFIRM_REQUIRED"
    | "INVALID_SUCCESSOR_EMAIL"
  errorAr: string | null
  errorEn: string | null
}

export interface AccountDeletionReceipt {
  trackingReference: string
  status: string
  sourceChannel: "ios" | "android" | "web"
  accountKind: DeletionAccountKind
  transferredAdmin: boolean
  expectedCompletionDays: number
  requestedAt: string
  completedAt: string | null
  replayed: boolean
}

export type DeleteAccountPreviewSim =
  | "sub_account"
  | "company_admin_transfer"
  | "sole_admin"
  | "completed"

export const PUBLIC_PRIVACY_PATHS = {
  ar: "/ar/privacy",
  en: "/en/privacy",
} as const

export const PUBLIC_DELETION_PATHS = {
  ar: "/ar/delete-account",
  en: "/en/delete-account",
} as const

export function validateAccountDeletionDraft(
  draft: AccountDeletionDraft,
  preflight: AccountDeletionPreflight,
): AccountDeletionValidation {
  if (draft.currentPassword.trim().length < 4) {
    return {
      valid: false,
      errorCode: "PASSWORD_REQUIRED",
      errorAr: "أدخل كلمة المرور الحالية لإعادة التحقق من ملكية الحساب.",
      errorEn: "Enter your current password to re-verify account ownership.",
    }
  }
  if (!draft.impactAcknowledged) {
    return {
      valid: false,
      errorCode: "IMPACT_REQUIRED",
      errorAr: "يرجى تأكيد فهمك بأن الحذف نهائي ويسري على الموقع والتطبيق معًا.",
      errorEn: "Please confirm you understand deletion permanently affects both web and mobile.",
    }
  }
  if (preflight.isSoleCompanyAdmin) {
    if (preflight.eligibleSuccessors.length > 0) {
      const validChoice = preflight.eligibleSuccessors.some(
        (s) => s.id === draft.transferAdminToUserId,
      )
      if (!validChoice) {
        return {
          valid: false,
          errorCode: "ADMIN_TRANSFER_REQUIRED",
          errorAr: "اختر عضوًا من نفس الشركة لنقل صلاحية المسؤول إليه قبل الحذف.",
          errorEn: "Select a member from your company to transfer administration to before deleting.",
        }
      }
    } else {
      if (
        draft.nominatedSuccessorEmail.trim().length > 0 &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.nominatedSuccessorEmail.trim())
      ) {
        return {
          valid: false,
          errorCode: "INVALID_SUCCESSOR_EMAIL",
          errorAr: "أدخل بريدًا إلكترونيًا صحيحًا للبديل المقترح أو اتركه فارغًا.",
          errorEn: "Enter a valid successor email address or leave it blank.",
        }
      }
      if (!draft.soleAdminClosureConfirmed && draft.nominatedSuccessorEmail.trim().length === 0) {
        return {
          valid: false,
          errorCode: "SOLE_ADMIN_CONFIRM_REQUIRED",
          errorAr: "أكّد خيار حذف حساب المسؤول الوحيد للمتابعة دون تعطيل طلبك.",
          errorEn: "Confirm sole-administrator account closure to proceed.",
        }
      }
    }
  }
  return { valid: true, errorCode: "NONE", errorAr: null, errorEn: null }
}

export function buildDeletionIdempotencyKey(
  userScopeId: string,
  platform: "ios" | "android" | "web",
  attemptNonce: string,
): string {
  const cleanUser = userScopeId.replace(/[^a-zA-Z0-9_-]/g, "").slice(-16) || "user"
  const cleanNonce = attemptNonce.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 16) || "01"
  return `mob040_${platform}_${cleanUser}_${cleanNonce}`
}

export interface LocalDeviceWipeAdapters {
  clearSession: () => Promise<void>
  clearOfflineCache: () => Promise<void>
  clearUploadQueue: () => Promise<void>
  clearBiometrics: () => Promise<void>
  clearChatDrafts: () => Promise<void>
  clearPushSubscriptionLocal: () => Promise<void>
}

export async function wipeAllLocalAccountData(
  adapters: LocalDeviceWipeAdapters,
): Promise<{ wipedCount: number; errors: string[] }> {
  const steps: Array<[string, () => Promise<void>]> = [
    ["session", adapters.clearSession],
    ["offline_cache", adapters.clearOfflineCache],
    ["upload_queue", adapters.clearUploadQueue],
    ["biometrics", adapters.clearBiometrics],
    ["chat_drafts", adapters.clearChatDrafts],
    ["push_subscription", adapters.clearPushSubscriptionLocal],
  ]
  let wipedCount = 0
  const errors: string[] = []
  for (const [name, fn] of steps) {
    try {
      await fn()
      wipedCount++
    } catch (err) {
      errors.push(`${name}: ${err instanceof Error ? err.message : "wipe_failed"}`)
    }
  }
  return { wipedCount, errors }
}

export function createIsolatedDeletionPreflight(
  sim: DeleteAccountPreviewSim,
  locale: "ar" | "en",
): AccountDeletionPreflight {
  const ar = locale === "ar"
  const retentionSummary: DeletionRetentionRule[] = [
    {
      category: "personal_profile_credentials",
      action: "erased_immediately",
      retentionPeriodDays: 0,
      legalBasisAr: "محو فوري للاسم والبريد والهاتف وكلمة المرور والصورة الشخصية.",
      legalBasisEn: "Immediate erasure of name, email, phone, password hash, and avatar.",
    },
    {
      category: "sessions_and_push_devices",
      action: "revoked_immediately",
      retentionPeriodDays: 0,
      legalBasisAr: "إبطال فوري للجلسات وإشعارات FCM/APNs على جميع الأجهزة.",
      legalBasisEn: "Immediate revocation of web/mobile sessions and FCM/APNs devices.",
    },
    {
      category: "financial_invoices_and_tax_records",
      action: "retained_anonymized_statutory",
      retentionPeriodDays: 1825,
      legalBasisAr: "الاحتفاظ بسجلات الفواتير والضرائب مجهولة الهوية لمدة 5 سنوات وفق القانون المصري.",
      legalBasisEn: "Statutory retention of anonymized invoices & tax records for 5 years per Egyptian law.",
    },
  ]

  if (sim === "sub_account") {
    return {
      role: "customer",
      companyName: ar ? "شركة الدلتا للتجارة" : "Delta Trade Exports",
      accountKind: "sub_account",
      isSubAccount: true,
      isSoleCompanyAdmin: false,
      eligibleSuccessors: [],
      activePushDevicesCount: 1,
      appliesToWebAndMobile: true,
      companyRecordsPreserved: true,
      expectedCompletionDays: 0,
      privacyPolicyUrl: PUBLIC_PRIVACY_PATHS[locale],
      publicDeletionUrl: PUBLIC_DELETION_PATHS[locale],
      retentionSummary,
    }
  }

  if (sim === "company_admin_transfer") {
    return {
      role: "customer_admin",
      companyName: ar ? "شركة الدلتا للتجارة" : "Delta Trade Exports",
      accountKind: "sole_admin",
      isSubAccount: false,
      isSoleCompanyAdmin: true,
      eligibleSuccessors: [
        { id: "usr_peer_1", displayName: ar ? "سارة المهدي" : "Sara El-Mahdy", role: "customer" },
        { id: "usr_peer_2", displayName: ar ? "طارق منصور" : "Tarek Mansour", role: "customer" },
      ],
      activePushDevicesCount: 2,
      appliesToWebAndMobile: true,
      companyRecordsPreserved: true,
      expectedCompletionDays: 0,
      privacyPolicyUrl: PUBLIC_PRIVACY_PATHS[locale],
      publicDeletionUrl: PUBLIC_DELETION_PATHS[locale],
      retentionSummary,
    }
  }

  return {
    role: "customer_admin",
    companyName: ar ? "شركة الدلتا للتجارة" : "Delta Trade Exports",
    accountKind: "sole_admin",
    isSubAccount: false,
    isSoleCompanyAdmin: true,
    eligibleSuccessors: [],
    activePushDevicesCount: 1,
    appliesToWebAndMobile: true,
    companyRecordsPreserved: false,
    expectedCompletionDays: 0,
    privacyPolicyUrl: PUBLIC_PRIVACY_PATHS[locale],
    publicDeletionUrl: PUBLIC_DELETION_PATHS[locale],
    retentionSummary,
  }
}
