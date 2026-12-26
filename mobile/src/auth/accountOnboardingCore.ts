/**
 * MOB-012 — Channel Verification, Setup Checklist, Review & Approval Core
 * (Pure Node-testable Domain Logic matching `lib/accounts/d1-handlers.ts` &
 * `lib/compliance/account-health.ts`).
 *
 * Guarantees:
 * - Email verification and WhatsApp verification are STRICTLY independent:
 *   verifying email never marks WhatsApp verified, and a code for one channel
 *   is never accepted for the other.
 * - Stage resolution (`verify_contact` -> `setup_checklist` -> `under_review` -> `approved`)
 *   is derived strictly from server state (`GET /api/auth/me`, `GET /api/auth/verification-status`,
 *   `GET /api/portal/documents`), so restarting the app resumes the exact stage and a
 *   customer can NEVER bypass staff compliance review locally.
 */

import { normalizeOtpCodeInput } from "./authSessionCore"

export type AccountOnboardingStage =
  | "verify_contact"
  | "setup_checklist"
  | "under_review"
  | "approved"

export type VerificationChannel = "email" | "whatsapp"

export interface VerificationStatusSnapshot {
  email: string
  phone: string
  emailVerified: boolean
  whatsappVerified: boolean
  firstName: string
  lastName: string
}

export type OnboardingDocumentStatus =
  | "missing"
  | "pending_review"
  | "approved"
  | "expiring_soon"
  | "rejected"
  | "expired"

export interface OnboardingDocumentRecord {
  id: string
  category: string
  title?: string
  fileName?: string
  status: Exclude<OnboardingDocumentStatus, "missing">
  rejectionReason?: string | null
  expiryDate?: string | null
}

export interface MandatoryDocumentSpec {
  category: string
  mandatory: boolean
  arTitle: string
  enTitle: string
  arSubtitle: string
  enSubtitle: string
}

export const ONBOARDING_DOCUMENT_SPECS: readonly MandatoryDocumentSpec[] = [
  {
    category: "commercial_register",
    mandatory: true,
    arTitle: "السجل التجاري",
    enTitle: "Commercial Registration (CR)",
    arSubtitle: "مستخرج رسمي حديث ساري الصلاحية",
    enSubtitle: "Valid official company commercial register",
  },
  {
    category: "tax_card",
    mandatory: true,
    arTitle: "البطاقة الضريبية",
    enTitle: "Tax Registration Card",
    arSubtitle: "شهادة التسجيل الضريبي للشركة",
    enSubtitle: "Corporate tax authority registration card",
  },
  {
    category: "import_card",
    mandatory: false,
    arTitle: "بطاقة استيرادية",
    enTitle: "Import Card (GOEIC)",
    arSubtitle: "مطلوبة لعمليات الاستيراد التجاري",
    enSubtitle: "Required for commercial import shipments",
  },
  {
    category: "export_card",
    mandatory: false,
    arTitle: "بطاقة تصديرية",
    enTitle: "Export Card (GOEIC)",
    arSubtitle: "مطلوبة لعمليات التصدير التجاري",
    enSubtitle: "Required for commercial export shipments",
  },
] as const

export interface ChecklistDocumentRow {
  spec: MandatoryDocumentSpec
  status: OnboardingDocumentStatus
  documentId: string | null
  fileName: string | null
  rejectionReason: string | null
  expiryDate: string | null
  actionNeeded: "upload" | "reupload" | "none"
}

export interface ServerOnboardingSnapshot {
  companyName: string
  customerCode?: string | null
  accountStatus: "unverified" | "under_review" | "active" | "warning" | "inactive"
  statusReason?: string | null
  verification: VerificationStatusSnapshot
  documents: readonly OnboardingDocumentRecord[]
}

/**
 * Matches `effectiveAccountDocuments` precedence in `lib/compliance/account-health.ts`:
 * approved/expiring_soon > pending_review > rejected/expired > missing.
 */
function pickEffectiveDocumentForCategory(
  documents: readonly OnboardingDocumentRecord[],
  category: string,
): OnboardingDocumentRecord | null {
  const matching = documents.filter((d) => d.category === category)
  if (!matching.length) return null
  const rank = (status: OnboardingDocumentRecord["status"]) =>
    status === "approved" || status === "expiring_soon"
      ? 3
      : status === "pending_review"
        ? 2
        : 1
  return [...matching].sort((a, b) => rank(b.status) - rank(a.status))[0] ?? null
}

export function buildOnboardingDocumentChecklist(
  documents: readonly OnboardingDocumentRecord[],
): ChecklistDocumentRow[] {
  return ONBOARDING_DOCUMENT_SPECS.map((spec) => {
    const effective = pickEffectiveDocumentForCategory(documents, spec.category)
    if (!effective) {
      return {
        spec,
        status: "missing",
        documentId: null,
        fileName: null,
        rejectionReason: null,
        expiryDate: null,
        actionNeeded: "upload",
      }
    }
    const needsReupload = effective.status === "rejected" || effective.status === "expired"
    return {
      spec,
      status: effective.status,
      documentId: effective.id,
      fileName: effective.fileName ?? null,
      rejectionReason: effective.rejectionReason ?? null,
      expiryDate: effective.expiryDate ?? null,
      actionNeeded: needsReupload ? "reupload" : "none",
    }
  })
}

/**
 * Deterministic server-authoritative stage resolver (`MOB-012` Acceptance Rule #2):
 * - A customer can NEVER enter `"approved"` unless the server reports
 *   `accountStatus === "active"` or `"warning"` (and email is verified).
 * - If channels are not both verified yet and the account is not yet active,
 *   resumes `"verify_contact"` (preserving whichever channel is already verified!).
 * - If any mandatory document is missing, rejected, or expired while unverified/inactive,
 *   resumes `"setup_checklist"` so the user sees the exact rejection reason & re-upload path.
 * - If mandatory docs are submitted and server says `accountStatus === "under_review"`,
 *   resumes `"under_review"` until staff approves on the server.
 */
export function resolveAccountOnboardingStage(
  snapshot: ServerOnboardingSnapshot,
): AccountOnboardingStage {
  const { accountStatus, verification, documents } = snapshot
  const checklist = buildOnboardingDocumentChecklist(documents)
  const mandatoryRows = checklist.filter((row) => row.spec.mandatory)
  const hasRejectedOrExpiredMandatory = mandatoryRows.some(
    (row) => row.status === "rejected" || row.status === "expired",
  )
  const hasMissingMandatory = mandatoryRows.some((row) => row.status === "missing")

  if ((accountStatus === "active" || accountStatus === "warning") && verification.emailVerified) {
    return "approved"
  }

  if (!verification.emailVerified || !verification.whatsappVerified) {
    return "verify_contact"
  }

  if (hasRejectedOrExpiredMandatory) {
    return "setup_checklist"
  }

  if (accountStatus === "under_review") {
    return "under_review"
  }

  if (accountStatus === "inactive") {
    return hasMissingMandatory ? "setup_checklist" : "under_review"
  }

  // `unverified` with both channels done -> guide through mandatory document checklist
  if (hasMissingMandatory) {
    return "setup_checklist"
  }

  return "under_review"
}

export function computeOnboardingProgress(snapshot: ServerOnboardingSnapshot): {
  completedSteps: number
  totalSteps: number
  percent: number
} {
  const checklist = buildOnboardingDocumentChecklist(snapshot.documents).filter(
    (row) => row.spec.mandatory,
  )
  const totalSteps = 2 + checklist.length
  let completedSteps = 0
  if (snapshot.verification.emailVerified) completedSteps += 1
  if (snapshot.verification.whatsappVerified) completedSteps += 1
  for (const row of checklist) {
    if (
      row.status === "approved" ||
      row.status === "expiring_soon" ||
      row.status === "pending_review"
    ) {
      completedSteps += 1
    }
  }
  return {
    completedSteps,
    totalSteps,
    percent: totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 0,
  }
}

/**
 * Isolated channel verification state machine for unit tests & web preview.
 * Strictly enforces independent channel state and cross-channel code isolation.
 */
export class IndependentChannelVerificationGuard {
  private emailCode: string
  private whatsappCode: string
  emailVerified: boolean
  whatsappVerified: boolean

  constructor(params: {
    emailCode: string
    whatsappCode: string
    emailVerified?: boolean
    whatsappVerified?: boolean
  }) {
    this.emailCode = normalizeOtpCodeInput(params.emailCode)
    this.whatsappCode = normalizeOtpCodeInput(params.whatsappCode)
    this.emailVerified = Boolean(params.emailVerified)
    this.whatsappVerified = Boolean(params.whatsappVerified)
  }

  verify(
    channel: VerificationChannel,
    rawCode: string,
  ): {
    ok: boolean
    reason?: "invalid_format" | "wrong_code" | "cross_channel_code"
    emailVerified: boolean
    whatsappVerified: boolean
  } {
    const clean = normalizeOtpCodeInput(rawCode)
    if (clean.length !== 6) {
      return {
        ok: false,
        reason: "invalid_format",
        emailVerified: this.emailVerified,
        whatsappVerified: this.whatsappVerified,
      }
    }

    if (channel === "email") {
      if (clean === this.whatsappCode && clean !== this.emailCode) {
        return {
          ok: false,
          reason: "cross_channel_code",
          emailVerified: this.emailVerified,
          whatsappVerified: this.whatsappVerified,
        }
      }
      if (clean !== this.emailCode) {
        return {
          ok: false,
          reason: "wrong_code",
          emailVerified: this.emailVerified,
          whatsappVerified: this.whatsappVerified,
        }
      }
      // Strictly updates ONLY emailVerified — NEVER touches whatsappVerified!
      this.emailVerified = true
      return {
        ok: true,
        emailVerified: this.emailVerified,
        whatsappVerified: this.whatsappVerified,
      }
    }

    // channel === "whatsapp"
    if (clean === this.emailCode && clean !== this.whatsappCode) {
      return {
        ok: false,
        reason: "cross_channel_code",
        emailVerified: this.emailVerified,
        whatsappVerified: this.whatsappVerified,
      }
    }
    if (clean !== this.whatsappCode) {
      return {
        ok: false,
        reason: "wrong_code",
        emailVerified: this.emailVerified,
        whatsappVerified: this.whatsappVerified,
      }
    }
    // Strictly updates ONLY whatsappVerified — NEVER touches emailVerified!
    this.whatsappVerified = true
    return {
      ok: true,
      emailVerified: this.emailVerified,
      whatsappVerified: this.whatsappVerified,
    }
  }
}

/** Isolated local browser preview snapshots for inspecting all 4 MOB-012 Figma screens. */
export const PREVIEW_EMAIL_OTP_CODE = "614928"
export const PREVIEW_WHATSAPP_OTP_CODE = "358005"

export function buildIsolatedWebPreviewOnboardingSnapshot(
  stage: AccountOnboardingStage,
): ServerOnboardingSnapshot {
  const baseVerification: VerificationStatusSnapshot = {
    email: "moaz@zanaty-co.com",
    phone: "+201001234549",
    emailVerified: stage !== "verify_contact",
    whatsappVerified: stage !== "verify_contact",
    firstName: "معاذ",
    lastName: "الزناتي",
  }

  if (stage === "verify_contact") {
    return {
      companyName: "Zanaty Trading Co.",
      customerCode: null,
      accountStatus: "unverified",
      statusReason: null,
      verification: {
        ...baseVerification,
        emailVerified: false,
        whatsappVerified: false,
      },
      documents: [],
    }
  }

  if (stage === "setup_checklist") {
    return {
      companyName: "Zanaty Trading Co.",
      customerCode: null,
      accountStatus: "unverified",
      statusReason:
        "تم رفض نسخة البطاقة الضريبية لعدم وضوح تاريخ الانتهاء — يرجى إعادة الرفع بصورة واضحة.",
      verification: baseVerification,
      documents: [
        {
          id: "doc_preview_cr",
          category: "commercial_register",
          title: "السجل التجاري",
          fileName: "Commercial_Register_2026.pdf",
          status: "pending_review",
        },
        {
          id: "doc_preview_tax",
          category: "tax_card",
          title: "البطاقة الضريبية",
          fileName: "Tax_Card_Scan.jpg",
          status: "rejected",
          rejectionReason: "الصورة غير واضحة — يرجى رفع نسخة واضحة تظهر الرقم الضريبي وتاريخ الانتهاء.",
        },
      ],
    }
  }

  if (stage === "under_review") {
    return {
      companyName: "Zanaty Trading Co.",
      customerCode: "NL20260018",
      accountStatus: "under_review",
      statusReason: "المستندات قيد المراجعة من فريق الامتثال في نايل لينك.",
      verification: baseVerification,
      documents: [
        {
          id: "doc_preview_cr",
          category: "commercial_register",
          title: "السجل التجاري",
          fileName: "Commercial_Register_2026.pdf",
          status: "pending_review",
        },
        {
          id: "doc_preview_tax",
          category: "tax_card",
          title: "البطاقة الضريبية",
          fileName: "Tax_Card_Clear_2026.pdf",
          status: "pending_review",
        },
      ],
    }
  }

  return {
    companyName: "Zanaty Trading Co.",
    customerCode: "NL20260018",
    accountStatus: "active",
    statusReason: "All company documents are verified and up to date.",
    verification: baseVerification,
    documents: [
      {
        id: "doc_preview_cr",
        category: "commercial_register",
        title: "السجل التجاري",
        fileName: "Commercial_Register_2026.pdf",
        status: "approved",
        expiryDate: "2027-12-31",
      },
      {
        id: "doc_preview_tax",
        category: "tax_card",
        title: "البطاقة الضريبية",
        fileName: "Tax_Card_Clear_2026.pdf",
        status: "approved",
        expiryDate: "2030-06-30",
      },
    ],
  }
}
