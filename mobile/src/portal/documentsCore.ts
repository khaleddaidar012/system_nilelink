/**
 * MOB-023 — Documents Vault, Account vs Request Scope Separation,
 * Expiry Calculation, Company Quota & Review Status Core.
 *
 * Pure TypeScript domain module (zero React Native dependency -> fast deterministic tests):
 * - Strictly separates Account Documents (`entityType !== "CustomerRequest"`) from
 *   Request Documents (`entityType === "CustomerRequest"`), grouped per exact `entityId`
 *   so documents from two different requests are NEVER mixed.
 * - Drops archived (`isArchived`) and superseded (`supersededBy`) records so they NEVER
 *   appear as valid active documents (MOB-023 AC #2).
 * - Strips internal staff fields (`reviewNotes`, `storageKey`, `fileHash`, `uploadedBy`)
 *   and preserves ONLY customer-facing `rejectionReason`.
 * - Tracks company document quota (`used / max`) and exact days-until-expiry alerts.
 */

import type { AppLocale } from "../i18n/translations"

export type DocumentEffectiveStatus =
  | "approved"
  | "expiring_soon"
  | "expired"
  | "pending_review"
  | "rejected"

export type DocumentScopeKind = "account" | "request"

export type DocumentsStatusFilter = "all" | "approved" | "pending_review" | "rejected" | "expiring"

export interface CustomerDocumentView {
  id: string
  title: string
  category: string
  fileName: string
  fileSize: number
  mimeType: string
  scope: DocumentScopeKind
  entityType: string
  entityId: string | null
  requestTrackingNumber: string | null
  requestSubject: string | null
  rawStatus: string
  effectiveStatus: DocumentEffectiveStatus
  daysUntilExpiry: number | null
  startDate: string | null
  expiryDate: string | null
  /** Customer-visible rejection reason ONLY (internal `reviewNotes` is strictly omitted). */
  rejectionReason: string | null
  reviewedAt: string | null
  createdAt: string | null
  canReupload: boolean
  downloadPath: string
}

export interface RequestDocumentGroup {
  requestId: string
  trackingNumber: string
  subject: string | null
  documents: CustomerDocumentView[]
}

export interface DocumentsQuotaInfo {
  used: number
  max: number
  remaining: number
  isFull: boolean
}

export interface DocumentsVaultData {
  accountDocuments: CustomerDocumentView[]
  requestDocumentGroups: RequestDocumentGroup[]
  allDocuments: CustomerDocumentView[]
  quota: DocumentsQuotaInfo
  counts: {
    total: number
    accountCount: number
    requestCount: number
    approved: number
    pending: number
    rejected: number
    expiringSoon: number
    expired: number
  }
}

export interface DocumentUploadContext {
  scope: DocumentScopeKind
  entityId: string | null
  category: string
  replaceDocumentId?: string | null
  titleHint?: string | null
  requestTrackingNumber?: string | null
}

function asOptionalString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null
}

function asNumber(value: unknown, fallback = 0): number {
  const n = typeof value === "number" ? value : Number(value)
  return Number.isFinite(n) ? n : fallback
}

const EXPIRING_SOON_DAYS = 10

export function computeDocumentExpiryMetrics(
  rawStatus: string,
  expiryDate: string | null,
  nowMs: number = Date.now(),
): { effectiveStatus: DocumentEffectiveStatus; daysUntilExpiry: number | null } {
  if (rawStatus === "rejected") {
    return { effectiveStatus: "rejected", daysUntilExpiry: null }
  }
  if (rawStatus === "pending_review" || !["approved", "expiring_soon", "expired"].includes(rawStatus)) {
    return { effectiveStatus: "pending_review", daysUntilExpiry: null }
  }
  if (!expiryDate) {
    return {
      effectiveStatus: rawStatus === "expired" ? "pending_review" : "approved",
      daysUntilExpiry: null,
    }
  }
  const expiryTs = Date.parse(expiryDate)
  if (!Number.isFinite(expiryTs)) {
    return { effectiveStatus: "pending_review", daysUntilExpiry: null }
  }
  const diffMs = expiryTs - nowMs
  const daysLeft = Math.ceil(diffMs / 86400000)
  if (diffMs <= 0) {
    return { effectiveStatus: "expired", daysUntilExpiry: Math.min(0, daysLeft) }
  }
  if (diffMs <= EXPIRING_SOON_DAYS * 86400000) {
    return { effectiveStatus: "expiring_soon", daysUntilExpiry: Math.max(1, daysLeft) }
  }
  return { effectiveStatus: "approved", daysUntilExpiry: daysLeft }
}

export function normalizeCustomerDocument(
  raw: unknown,
  nowMs: number = Date.now(),
): CustomerDocumentView | null {
  if (!raw || typeof raw !== "object") return null
  const r = raw as Record<string, unknown>

  // Strictly drop archived, superseded, or final_shipment records so they NEVER appear as active valid docs!
  if (r.isArchived === true || r.isArchived === 1 || r.supersededBy || r.documentPurpose === "final_shipment") {
    return null
  }

  const id = asOptionalString(r.id) ?? asOptionalString(r._id)
  if (!id) return null

  const entityType = asOptionalString(r.entityType) ?? "Customer"
  const scope: DocumentScopeKind = entityType === "CustomerRequest" ? "request" : "account"
  const entityId = asOptionalString(r.entityId)
  const rawStatus = asOptionalString(r.status) ?? "pending_review"
  const expiryDate = asOptionalString(r.expiryDate)
  const { effectiveStatus, daysUntilExpiry } = computeDocumentExpiryMetrics(rawStatus, expiryDate, nowMs)

  const canReupload =
    effectiveStatus === "rejected" ||
    effectiveStatus === "expired" ||
    effectiveStatus === "expiring_soon"

  return {
    id,
    title: asOptionalString(r.title) ?? asOptionalString(r.fileName) ?? id,
    category: asOptionalString(r.category) ?? "other",
    fileName: asOptionalString(r.fileName) ?? `${id}.pdf`,
    fileSize: asNumber(r.fileSize, 0),
    mimeType: asOptionalString(r.mimeType) ?? "application/pdf",
    scope,
    entityType,
    entityId,
    requestTrackingNumber: asOptionalString(r.requestTrackingNumber),
    requestSubject: asOptionalString(r.requestSubject),
    rawStatus,
    effectiveStatus,
    daysUntilExpiry,
    startDate: asOptionalString(r.startDate),
    expiryDate,
    // Strictly customer-facing rejection reason ONLY (NEVER `reviewNotes`!)
    rejectionReason: effectiveStatus === "rejected" ? asOptionalString(r.rejectionReason) : null,
    reviewedAt: asOptionalString(r.reviewedAt),
    createdAt: asOptionalString(r.createdAt),
    canReupload,
    downloadPath: `/api/portal/documents/${encodeURIComponent(id)}/download`,
  }
}

export function parsePortalDocumentsResponse(
  raw: Record<string, unknown>,
  nowMs: number = Date.now(),
): DocumentsVaultData {
  const allDocuments = Array.isArray(raw.documents)
    ? raw.documents
        .map((doc) => normalizeCustomerDocument(doc, nowMs))
        .filter((doc): doc is CustomerDocumentView => doc !== null)
    : []

  const accountDocuments = allDocuments.filter((d) => d.scope === "account")
  const requestDocuments = allDocuments.filter((d) => d.scope === "request")

  // Strictly group request documents by exact `entityId` (zero mixing between two requests!)
  const groupMap = new Map<string, RequestDocumentGroup>()
  for (const doc of requestDocuments) {
    const reqId = doc.entityId ?? "unlinked_request"
    let grp = groupMap.get(reqId)
    if (!grp) {
      grp = {
        requestId: reqId,
        trackingNumber: doc.requestTrackingNumber ?? reqId,
        subject: doc.requestSubject,
        documents: [],
      }
      groupMap.set(reqId, grp)
    }
    grp.documents.push(doc)
  }

  const quotaObj =
    raw.quota && typeof raw.quota === "object" ? (raw.quota as Record<string, unknown>) : null
  const max = Math.max(1, asNumber(quotaObj?.max, 20))
  const used = Math.max(0, asNumber(quotaObj?.used, accountDocuments.length))
  const remaining = Math.max(0, max - used)

  const counts = {
    total: allDocuments.length,
    accountCount: accountDocuments.length,
    requestCount: requestDocuments.length,
    approved: allDocuments.filter((d) => d.effectiveStatus === "approved").length,
    pending: allDocuments.filter((d) => d.effectiveStatus === "pending_review").length,
    rejected: allDocuments.filter((d) => d.effectiveStatus === "rejected").length,
    expiringSoon: allDocuments.filter((d) => d.effectiveStatus === "expiring_soon").length,
    expired: allDocuments.filter((d) => d.effectiveStatus === "expired").length,
  }

  return {
    accountDocuments,
    requestDocumentGroups: [...groupMap.values()],
    allDocuments,
    quota: { used, max, remaining, isFull: remaining === 0 },
    counts,
  }
}

export function filterDocumentsByStatus(
  docs: readonly CustomerDocumentView[],
  filter: DocumentsStatusFilter,
): CustomerDocumentView[] {
  switch (filter) {
    case "approved":
      return docs.filter((d) => d.effectiveStatus === "approved")
    case "pending_review":
      return docs.filter((d) => d.effectiveStatus === "pending_review")
    case "rejected":
      return docs.filter((d) => d.effectiveStatus === "rejected")
    case "expiring":
      return docs.filter(
        (d) => d.effectiveStatus === "expiring_soon" || d.effectiveStatus === "expired",
      )
    default:
      return [...docs]
  }
}

export function formatFileSizeLabel(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "—"
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function getDocumentCategoryLabel(category: string, locale: AppLocale): string {
  const ar = locale === "ar"
  const map: Record<string, { ar: string; en: string }> = {
    commercial_register: { ar: "السجل التجاري", en: "Commercial Register" },
    tax_card: { ar: "البطاقة الضريبية", en: "Tax Card" },
    vat_certificate: { ar: "شهادة القيمة المضافة", en: "VAT Certificate" },
    import_export_license: { ar: "بطاقة الاستيراد والتصدير", en: "Import/Export License" },
    power_of_attorney: { ar: "التوكيل الرسمي", en: "Power of Attorney" },
    bill_of_lading: { ar: "بوليصة الشحن (B/L)", en: "Bill of Lading (B/L)" },
    commercial_invoice: { ar: "الفاتورة التجارية", en: "Commercial Invoice" },
    packing_list: { ar: "قائمة التعبئة", en: "Packing List" },
    certificate_of_origin: { ar: "شهادة المنشأ", en: "Certificate of Origin" },
    acid_ucr: { ar: "مستند UCR / ACID", en: "UCR / ACID Document" },
    other: { ar: "مستند آخر", en: "Other Document" },
  }
  return map[category] ? (ar ? map[category]!.ar : map[category]!.en) : category
}

export function createIsolatedWebPreviewDocuments(
  locale: AppLocale,
  nowMs: number = Date.now(),
): DocumentsVaultData {
  const ar = locale === "ar"
  const inSixDays = new Date(nowMs + 6 * 86400000).toISOString()
  const inNineMonths = new Date(nowMs + 270 * 86400000).toISOString()
  const raw = {
    quota: { used: 4, max: 20 },
    documents: [
      {
        id: "doc_prev_cr",
        entityType: "Customer",
        entityId: "cust_prev_a",
        title: ar ? "السجل التجاري — شركة الزناتي" : "Commercial Register — Zanaty Co.",
        category: "commercial_register",
        fileName: "commercial_register_2026.pdf",
        fileSize: 1248000,
        mimeType: "application/pdf",
        status: "approved",
        expiryDate: inNineMonths,
        createdAt: "2026-10-01T09:00:00.000Z",
      },
      {
        id: "doc_prev_tax",
        entityType: "Customer",
        entityId: "cust_prev_a",
        title: ar ? "البطاقة الضريبية السارية" : "Valid Tax Card",
        category: "tax_card",
        fileName: "tax_card_zanaty.pdf",
        fileSize: 842000,
        mimeType: "application/pdf",
        status: "approved",
        expiryDate: inSixDays,
        createdAt: "2026-06-15T10:00:00.000Z",
      },
      {
        id: "doc_prev_imp",
        entityType: "Customer",
        entityId: "cust_prev_a",
        title: ar ? "بطاقة الاستيراد والتصدير" : "Import / Export License",
        category: "import_export_license",
        fileName: "import_license_scan.jpg",
        fileSize: 615000,
        mimeType: "image/jpeg",
        status: "rejected",
        rejectionReason: ar
          ? "الصورة مقطوعة من الحافة السفلية ولا يظهر تاريخ السريان بوضوح — يرجى إعادة رفع نسخة كاملة."
          : "Bottom edge is cropped and validity date is not legible — please re-upload a full copy.",
        createdAt: "2026-12-20T11:20:00.000Z",
      },
      {
        id: "doc_prev_vat",
        entityType: "Customer",
        entityId: "cust_prev_a",
        title: ar ? "شهادة تسجيل القيمة المضافة" : "VAT Registration Certificate",
        category: "vat_certificate",
        fileName: "vat_certificate.pdf",
        fileSize: 492000,
        mimeType: "application/pdf",
        status: "pending_review",
        createdAt: "2026-12-25T15:00:00.000Z",
      },
      // Request 1 documents (strictly isolated to req_prev_0041)
      {
        id: "doc_prev_bl_41",
        entityType: "CustomerRequest",
        entityId: "req_prev_0041",
        requestTrackingNumber: "NL20260041-1",
        requestSubject: ar ? "شحن بحري وتخليص — شنغهاي → دمياط" : "Sea Freight & Customs — Shanghai → Damietta",
        title: ar ? "بوليصة الشحن البحري (B/L)" : "Master Bill of Lading (B/L)",
        category: "bill_of_lading",
        fileName: "mbl_shanghai_damietta_41.pdf",
        fileSize: 1580000,
        mimeType: "application/pdf",
        status: "approved",
        createdAt: "2026-12-19T08:40:00.000Z",
      },
      {
        id: "doc_prev_pl_41",
        entityType: "CustomerRequest",
        entityId: "req_prev_0041",
        requestTrackingNumber: "NL20260041-1",
        requestSubject: ar ? "شحن بحري وتخليص — شنغهاي → دمياط" : "Sea Freight & Customs — Shanghai → Damietta",
        title: ar ? "قائمة التعبئة (Packing List)" : "Packing List",
        category: "packing_list",
        fileName: "packing_list_41.pdf",
        fileSize: 430000,
        mimeType: "application/pdf",
        status: "rejected",
        rejectionReason: ar
          ? "الوزن القائم غير مطابق للفاتورة التجارية — يرجى رفع النسخة المعدلة للطلب."
          : "Gross weight does not match commercial invoice — please upload revised copy for this request.",
        createdAt: "2026-12-21T13:10:00.000Z",
      },
      // Request 2 documents (strictly isolated to req_prev_0039)
      {
        id: "doc_prev_awb_39",
        entityType: "CustomerRequest",
        entityId: "req_prev_0039",
        requestTrackingNumber: "NL20260039-1",
        requestSubject: ar ? "شحن جوي عاجل — ميلانو → القاهرة" : "Express Air Freight — Milan → Cairo",
        title: ar ? "بوليصة الشحن الجوي (AWB)" : "Air Waybill (AWB)",
        category: "bill_of_lading",
        fileName: "awb_milan_cairo_39.pdf",
        fileSize: 385000,
        mimeType: "application/pdf",
        status: "pending_review",
        createdAt: "2026-12-24T17:00:00.000Z",
      },
    ],
  }
  return parsePortalDocumentsResponse(raw, nowMs)
}
