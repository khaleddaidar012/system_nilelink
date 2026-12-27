/**
 * MOB-033 — Staff Document Review Queue & Document Verification Core.
 *
 * Pure TypeScript domain module (zero React Native dependency -> fast deterministic tests):
 * - Parses `GET /api/admin/documents/review` queue items with company context, request
 *   context (`Customer` vs `CustomerRequest`), and `revision` token for conflict protection.
 * - Strictly separates customer-visible `rejectionReason` from internal staff-only
 *   `reviewNotes` (which NEVER leak to customer endpoints or notifications).
 * - Validates approval date sequence (`startDate <= expiryDate`), realistic expiry dates,
 *   mandatory expiry for account/company documents, and meaningful rejection reasons.
 * - Enforces authorized preview path (`/api/portal/documents/{id}/download?view=inline`).
 * - Coordinates `POST /api/admin/documents/{id}/verify` with double-submit guard and
 *   explicit `409 Conflict` detection when a colleague already processed the document
 *   (MOB-033 AC #2).
 */

import type { AppLocale } from "../i18n/translations"
import { isStaffRole } from "../navigation/routingCore"
import { NileLinkApiError } from "../services/apiContract"
import type { StaffCapabilities } from "./teamOverviewCore"

export type ReviewDocumentEntityType = "Customer" | "CustomerRequest"
export type ReviewDocumentStatus =
  | "pending_review"
  | "approved"
  | "rejected"
  | "expiring_soon"
  | "expired"

export interface ReviewQueueDocumentItem {
  id: string
  revision: number
  entityType: ReviewDocumentEntityType
  entityId: string
  title: string
  category: string
  fileName: string
  fileUrl: string
  fileSize: number
  mimeType: string
  status: ReviewDocumentStatus
  startDate: string | null
  expiryDate: string | null
  rejectionReason: string | null
  reviewNotes: string | null
  customerId: string
  customerAccountStatus: string | null
  companyName: string
  commercialRegisterNumber: string
  uploadedByName: string
  uploadedByEmail: string
  requestTrackingNumber: string | null
  requestSubject: string | null
  createdAt: string
}

export interface DocumentReviewFilterState {
  q: string
  scope: "all" | "account" | "request"
  category: string
}

export interface DocumentReviewDecisionDraft {
  documentId: string
  revision: number
  decision: "approved" | "rejected"
  title: string
  category: string
  /** YYYY-MM-DD (optional) */
  startDate: string
  /** YYYY-MM-DD (required for company/account approvals) */
  expiryDate: string
  /** Visible to customer when rejected */
  rejectionReason: string
  /** Strictly internal team notes — NEVER sent or visible to customer */
  reviewNotes: string
}

export type DocumentReviewValidationResult =
  | { valid: true }
  | {
      valid: false
      code:
        | "forbidden"
        | "title_required"
        | "expiry_required"
        | "invalid_date"
        | "expiry_before_start"
        | "unrealistic_expiry"
        | "rejection_reason_required"
      messageAr: string
      messageEn: string
    }

export type DocumentVerifyOutcome =
  | {
      status: "verified"
      decision: "approved" | "rejected"
      newRevision: number | null
      customerHealthStatus: string | null
    }
  | { status: "ignored_in_flight" }
  | {
      status: "validation_failed"
      code: string
      messageAr: string
      messageEn: string
    }
  | {
      status: "conflict"
      messageAr: string
      messageEn: string
    }
  | {
      status: "error"
      code: string
      messageAr: string
      messageEn: string
    }

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

const CATEGORY_LABELS: Record<string, readonly [string, string]> = {
  commercial_register: ["السجل التجاري", "Commercial Register"],
  tax_card: ["البطاقة الضريبية", "Tax Card"],
  import_export_card: ["بطاقة استيراد وتصدير", "Import/Export Card"],
  power_of_attorney: ["تفويض / توكيل جمركي", "Power of Attorney"],
  bill_of_lading: ["بوليصة الشحن", "Bill of Lading"],
  commercial_invoice: ["الفاتورة التجارية", "Commercial Invoice"],
  packing_list: ["بيان العبوة", "Packing List"],
  certificate_of_origin: ["شهادة المنشأ", "Certificate of Origin"],
  other: ["مستند آخر", "Other Document"],
}

export function getReviewDocumentCategoryLabel(category: string, locale: AppLocale): string {
  const pair = CATEGORY_LABELS[category]
  if (!pair) return category.replace(/_/g, " ")
  return locale === "ar" ? pair[0] : pair[1]
}

export function formatReviewFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB"
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/**
 * Always builds the server-authorized inline preview endpoint for a document ID
 * (never trusts unvalidated external URLs or raw storage keys).
 */
export function buildAuthorizedDocumentPreviewPath(documentId: string): string {
  return `/api/portal/documents/${encodeURIComponent(documentId.trim())}/download?view=inline`
}

function asStr(val: unknown, fallback = ""): string {
  return typeof val === "string" ? val : fallback
}

function asNum(val: unknown, fallback = 0): number {
  const n = typeof val === "number" ? val : Number(val)
  return Number.isFinite(n) ? n : fallback
}

function parseIsoCalendarDate(dateStr: string): number | null {
  const trimmed = dateStr.trim()
  if (!ISO_DATE_RE.test(trimmed)) return null
  const [y, m, d] = trimmed.split("-").map(Number)
  const utc = Date.UTC(y, m - 1, d)
  const check = new Date(utc)
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== m - 1 ||
    check.getUTCDate() !== d
  ) {
    return null
  }
  return utc
}

export function parseAdminReviewQueueResponse(raw: Record<string, unknown>): {
  documents: ReviewQueueDocumentItem[]
  total: number
} {
  const list = Array.isArray(raw.documents) ? raw.documents : []
  const documents: ReviewQueueDocumentItem[] = list
    .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === "object"))
    .map((d) => {
      const id = asStr(d.id, asStr(d._id))
      const entityType: ReviewDocumentEntityType =
        d.entityType === "CustomerRequest" ? "CustomerRequest" : "Customer"
      const rawStatus = asStr(d.status, "pending_review")
      const status: ReviewDocumentStatus =
        rawStatus === "approved" ||
        rawStatus === "rejected" ||
        rawStatus === "expiring_soon" ||
        rawStatus === "expired"
          ? rawStatus
          : "pending_review"
      return {
        id,
        revision: asNum(d.revision, 0),
        entityType,
        entityId: asStr(d.entityId),
        title: asStr(d.title, asStr(d.fileName, "Document")),
        category: asStr(d.category, "other"),
        fileName: asStr(d.fileName, "document.pdf"),
        fileUrl: buildAuthorizedDocumentPreviewPath(id),
        fileSize: asNum(d.fileSize, 0),
        mimeType: asStr(d.mimeType, "application/pdf"),
        status,
        startDate: typeof d.startDate === "string" ? d.startDate : null,
        expiryDate: typeof d.expiryDate === "string" ? d.expiryDate : null,
        rejectionReason: typeof d.rejectionReason === "string" ? d.rejectionReason : null,
        reviewNotes: typeof d.reviewNotes === "string" ? d.reviewNotes : null,
        customerId: asStr(d.customerId),
        customerAccountStatus:
          typeof d.customerAccountStatus === "string" ? d.customerAccountStatus : null,
        companyName: asStr(d.companyName, "—"),
        commercialRegisterNumber: asStr(d.commercialRegisterNumber, "—"),
        uploadedByName: asStr(d.uploadedByName, "Customer"),
        uploadedByEmail: asStr(d.uploadedByEmail, ""),
        requestTrackingNumber:
          typeof d.requestTrackingNumber === "string" ? d.requestTrackingNumber : null,
        requestSubject: typeof d.requestSubject === "string" ? d.requestSubject : null,
        createdAt: asStr(d.createdAt, new Date().toISOString()),
      }
    })

  return {
    documents,
    total: asNum(raw.total, documents.length),
  }
}

export function filterReviewQueueItems(
  items: readonly ReviewQueueDocumentItem[],
  filters: DocumentReviewFilterState,
): ReviewQueueDocumentItem[] {
  const q = filters.q.trim().toLowerCase()
  return items.filter((doc) => {
    if (filters.scope === "account" && doc.entityType !== "Customer") return false
    if (filters.scope === "request" && doc.entityType !== "CustomerRequest") return false
    if (filters.category && filters.category !== "all" && doc.category !== filters.category) {
      return false
    }
    if (q) {
      const hay = [
        doc.title,
        doc.fileName,
        doc.companyName,
        doc.commercialRegisterNumber,
        doc.uploadedByName,
        doc.requestTrackingNumber,
        doc.requestSubject,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })
}

export function validateDocumentReviewDecision(params: {
  document: ReviewQueueDocumentItem
  capabilities: StaffCapabilities
  draft: DocumentReviewDecisionDraft
  currentYear?: number
}): DocumentReviewValidationResult {
  const { document, capabilities, draft, currentYear = new Date().getUTCFullYear() } = params

  if (!isStaffRole(capabilities.role) || !capabilities.canReviewDocuments || capabilities.readOnly) {
    return {
      valid: false,
      code: "forbidden",
      messageAr: capabilities.readOnly
        ? "حساب المصمم في وضع القراءة فقط — لا يمكن اعتماد أو رفض المستندات."
        : "ليس لديك صلاحية مراجعة واعتماد المستندات.",
      messageEn: capabilities.readOnly
        ? "Designer account is read-only — approving or rejecting documents is disabled."
        : "You lack the canReviewDocuments permission.",
    }
  }

  if (draft.decision === "rejected") {
    const reason = draft.rejectionReason.trim()
    if (reason.length < 5) {
      return {
        valid: false,
        code: "rejection_reason_required",
        messageAr: "يرجى كتابة سبب رفض واضح ومفهوم للعميل (5 أحرف على الأقل).",
        messageEn: "Enter a clear rejection reason for the customer (at least 5 characters).",
      }
    }
    return { valid: true }
  }

  // Approval validation
  if (!draft.title.trim()) {
    return {
      valid: false,
      code: "title_required",
      messageAr: "عنوان المستند مطلوب قبل الاعتماد.",
      messageEn: "Document title is required before approving.",
    }
  }

  const isCompanyDoc = document.entityType !== "CustomerRequest"
  const startRaw = draft.startDate.trim()
  const expiryRaw = draft.expiryDate.trim()

  let startMs: number | null = null
  if (startRaw) {
    startMs = parseIsoCalendarDate(startRaw)
    if (startMs === null) {
      return {
        valid: false,
        code: "invalid_date",
        messageAr: "صيغة تاريخ الإصدار غير صحيحة (استخدم YYYY-MM-DD).",
        messageEn: "Invalid issue/start date format (use YYYY-MM-DD).",
      }
    }
  }

  let expiryMs: number | null = null
  if (isCompanyDoc) {
    if (!expiryRaw) {
      return {
        valid: false,
        code: "expiry_required",
        messageAr: "تاريخ انتهاء الصلاحية مطلوب لاعتماد مستندات الشركة.",
        messageEn: "Expiry date is required to approve company documents.",
      }
    }
    expiryMs = parseIsoCalendarDate(expiryRaw)
    if (expiryMs === null) {
      return {
        valid: false,
        code: "invalid_date",
        messageAr: "صيغة تاريخ الانتهاء غير صحيحة (استخدم YYYY-MM-DD).",
        messageEn: "Invalid expiry date format (use YYYY-MM-DD).",
      }
    }
    const expiryYear = new Date(expiryMs).getUTCFullYear()
    if (expiryYear > currentYear + 100) {
      return {
        valid: false,
        code: "unrealistic_expiry",
        messageAr: "يرجى إدخال تاريخ انتهاء صلاحية واقعي.",
        messageEn: "Please enter a realistic expiry date.",
      }
    }
  } else if (expiryRaw) {
    expiryMs = parseIsoCalendarDate(expiryRaw)
    if (expiryMs === null) {
      return {
        valid: false,
        code: "invalid_date",
        messageAr: "صيغة تاريخ الانتهاء غير صحيحة (استخدم YYYY-MM-DD).",
        messageEn: "Invalid expiry date format (use YYYY-MM-DD).",
      }
    }
  }

  if (startMs !== null && expiryMs !== null && startMs > expiryMs) {
    return {
      valid: false,
      code: "expiry_before_start",
      messageAr: "لا يجوز أن يسبق تاريخ انتهاء الصلاحية تاريخ الإصدار.",
      messageEn: "Expiry date must not precede start/issue date.",
    }
  }

  return { valid: true }
}

export class DocumentReviewCoordinator {
  private inFlight = false

  isInFlight(): boolean {
    return this.inFlight
  }

  async submitDecision(params: {
    document: ReviewQueueDocumentItem
    capabilities: StaffCapabilities
    draft: DocumentReviewDecisionDraft
    verifyOnServer: (draft: DocumentReviewDecisionDraft) => Promise<{
      success?: boolean
      document?: { revision?: number }
      customerHealth?: { status?: string } | null
    }>
  }): Promise<DocumentVerifyOutcome> {
    if (this.inFlight) return { status: "ignored_in_flight" }

    const validation = validateDocumentReviewDecision({
      document: params.document,
      capabilities: params.capabilities,
      draft: params.draft,
    })
    if (!validation.valid) {
      return {
        status: "validation_failed",
        code: validation.code,
        messageAr: validation.messageAr,
        messageEn: validation.messageEn,
      }
    }

    this.inFlight = true
    try {
      const res = await params.verifyOnServer(params.draft)
      if (!res || res.success === false) {
        return {
          status: "error",
          code: "verify_failed",
          messageAr: "تعذر تسجيل قرار المراجعة على الخادم.",
          messageEn: "Could not save review decision on server.",
        }
      }
      return {
        status: "verified",
        decision: params.draft.decision,
        newRevision:
          typeof res.document?.revision === "number" ? res.document.revision : null,
        customerHealthStatus:
          typeof res.customerHealth?.status === "string" ? res.customerHealth.status : null,
      }
    } catch (err) {
      if (err instanceof NileLinkApiError) {
        if (err.code === "conflict" || err.httpStatus === 409) {
          return {
            status: "conflict",
            messageAr:
              "قام زميل آخر بمراجعة هذه الوثيقة بالفعل (409). تم منع استبدال قراره — اضغط «إعادة تحميل الطابور».",
            messageEn:
              "A colleague already reviewed this document (409). Silent overwrite was prevented — tap Reload Queue.",
          }
        }
        return {
          status: "error",
          code: err.code,
          messageAr: err.serverMessage || "رفض الخادم تسجيل القرار.",
          messageEn: err.serverMessage || "Server rejected the review decision.",
        }
      }
      return {
        status: "error",
        code: "network_error",
        messageAr: "تعذر الاتصال بالخادم. تحقق من الاتصال وأعد المحاولة.",
        messageEn: "Network error. Check connection and try again.",
      }
    } finally {
      this.inFlight = false
    }
  }
}

export function createIsolatedWebPreviewReviewQueue(locale: AppLocale): ReviewQueueDocumentItem[] {
  const ar = locale === "ar"
  return [
    {
      id: "doc_rev_001",
      revision: 0,
      entityType: "Customer",
      entityId: "cust_zanaty",
      title: ar ? "البطاقة الضريبية المحدّثة 2026" : "Updated Tax Card 2026",
      category: "tax_card",
      fileName: "tax_card_zanaty_2026.pdf",
      fileUrl: buildAuthorizedDocumentPreviewPath("doc_rev_001"),
      fileSize: 1_240_000,
      mimeType: "application/pdf",
      status: "pending_review",
      startDate: null,
      expiryDate: null,
      rejectionReason: null,
      reviewNotes: null,
      customerId: "cust_zanaty",
      customerAccountStatus: "under_review",
      companyName: ar ? "شركة الزناتي للاستيراد والتصدير" : "Zanaty Import & Export Co.",
      commercialRegisterNumber: "CR-882410",
      uploadedByName: ar ? "معاذ الزناتي" : "Moaz El-Zanaty",
      uploadedByEmail: "ops@zanaty.example",
      requestTrackingNumber: null,
      requestSubject: null,
      createdAt: "2026-12-27T08:15:00Z",
    },
    {
      id: "doc_rev_002",
      revision: 1,
      entityType: "CustomerRequest",
      entityId: "req_team_0051",
      title: ar ? "بوليصة الشحن البحري — شنغهاي / الإسكندرية" : "Bill of Lading — Shanghai / Alexandria",
      category: "bill_of_lading",
      fileName: "bl_NL20260051_shanghai.pdf",
      fileUrl: buildAuthorizedDocumentPreviewPath("doc_rev_002"),
      fileSize: 845_000,
      mimeType: "application/pdf",
      status: "pending_review",
      startDate: null,
      expiryDate: null,
      rejectionReason: null,
      reviewNotes: null,
      customerId: "cust_delta",
      customerAccountStatus: "active",
      companyName: ar ? "شركة الدلتا للصناعات الهندسية" : "Delta Engineering Industries",
      commercialRegisterNumber: "CR-441920",
      uploadedByName: ar ? "كريم السيد" : "Karim El-Sayed",
      uploadedByEmail: "supply@delta-eng.example",
      requestTrackingNumber: "NL20260051-1",
      requestSubject: ar ? "شحن بحري وتخليص — استيراد خطوط إنتاج" : "Sea Freight & Customs — Production Lines",
      createdAt: "2026-12-27T09:40:00Z",
    },
    {
      id: "doc_rev_003",
      revision: 0,
      entityType: "Customer",
      entityId: "cust_redsea",
      title: ar ? "مستخرج السجل التجاري الحديث" : "Recent Commercial Register Extract",
      category: "commercial_register",
      fileName: "cr_extract_redsea.jpg",
      fileUrl: buildAuthorizedDocumentPreviewPath("doc_rev_003"),
      fileSize: 618_000,
      mimeType: "image/jpeg",
      status: "pending_review",
      startDate: null,
      expiryDate: null,
      rejectionReason: null,
      reviewNotes: null,
      customerId: "cust_redsea",
      customerAccountStatus: "warning",
      companyName: ar ? "شركة البحر الأحمر للتوريدات" : "Red Sea Medical Supplies",
      commercialRegisterNumber: "CR-910234",
      uploadedByName: ar ? "ندى حسن" : "Nada Hassan",
      uploadedByEmail: "logistics@redsea.example",
      requestTrackingNumber: null,
      requestSubject: null,
      createdAt: "2026-12-27T10:05:00Z",
    },
  ]
}
