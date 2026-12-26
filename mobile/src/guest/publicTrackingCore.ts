/**
 * MOB-010 — Public Guest Shipment Tracking Core (Pure Node-testable Domain Logic).
 *
 * Mirrors `lib/public/public-tracking.ts`:
 * - Normalizes Arabic-Indic digits (`٠-٩`, `۰-۹`) to Latin `0-9`.
 * - Strictly rejects wildcards and broad/partial search queries (`*`, `%`, `?`, < 6 chars).
 * - Requires proof of right-to-view (last 4 digits of registered phone OR exact company code).
 * - Applies defensive public-only sanitization so documents, prices, customer names,
 *   phones, emails, and internal staff notes can NEVER surface in Guest UI state.
 */

export type PublicStageStatus = "not_started" | "in_progress" | "completed"

export interface PublicTrackedStage {
  stageKey: string
  labelAr: string
  labelEn: string
  status: PublicStageStatus
  completedAt: string | null
}

export interface PublicTrackedService {
  serviceKey: string
  status: "pending" | "active" | "completed"
  executionOrder: number
  completedStages: number
  totalStages: number
  isCompleted: boolean
  stages: PublicTrackedStage[]
}

export interface PublicTrackedShipment {
  trackingNumber: string
  operationType: "import" | "export" | "transit" | "none"
  requestStatus:
    | "submitted"
    | "document_required"
    | "document_under_review"
    | "quote_pending"
    | "quote_provided"
    | "quote_accepted"
    | "processing"
    | "completed"
  origin: string | null
  destination: string | null
  updatedAt: string
  completedStagesCount: number
  totalStagesCount: number
  progressPercent: number
  currentStage: {
    serviceKey: string
    stageKey: string
    labelAr: string
    labelEn: string
    status: PublicStageStatus
  } | null
  services: PublicTrackedService[]
}

export type PublicTrackingFieldError =
  | "reference_required"
  | "reference_invalid"
  | "verification_required"
  | "verification_invalid"

export interface PublicTrackingValidationResult {
  valid: boolean
  payload?: { reference: string; verification: string }
  errors: Partial<Record<"reference" | "verification", PublicTrackingFieldError>>
}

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

const FORBIDDEN_PRIVATE_KEYS = new Set([
  "companyName",
  "shipper",
  "customerId",
  "customerName",
  "contactPhone",
  "contactEmail",
  "phone",
  "email",
  "whatsappNumber",
  "price",
  "totalAmount",
  "finalPrice",
  "basePrice",
  "balance",
  "quote",
  "quotes",
  "quoteId",
  "invoice",
  "invoices",
  "invoiceId",
  "publishedInvoice",
  "documents",
  "attachments",
  "staffNote",
  "staffName",
  "updatedBy",
  "assignedStaffId",
  "complianceNumber",
  "ucrValue",
])

export function convertTrackingDigitsToLatin(raw: string): string {
  return raw.replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_DIGIT_MAP[ch] ?? ch)
}

export function normalizeTrackingReference(raw: string): string {
  return convertTrackingDigitsToLatin(raw).trim().toUpperCase()
}

export function normalizeTrackingVerification(raw: string): string {
  return convertTrackingDigitsToLatin(raw).trim().replace(/[\s-]+/g, "").toUpperCase()
}

export function validatePublicTrackingInput(input: {
  reference: string
  verification: string
}): PublicTrackingValidationResult {
  const errors: Partial<Record<"reference" | "verification", PublicTrackingFieldError>> = {}
  const reference = normalizeTrackingReference(input.reference)
  const verification = normalizeTrackingVerification(input.verification)

  if (!reference) {
    errors.reference = "reference_required"
  } else if (
    reference.length < 6 ||
    reference.length > 64 ||
    !/^[A-Z0-9/_-]+$/.test(reference)
  ) {
    errors.reference = "reference_invalid"
  }

  if (!verification) {
    errors.verification = "verification_required"
  } else if (
    verification.length < 4 ||
    verification.length > 32 ||
    !/^[A-Z0-9]+$/.test(verification)
  ) {
    errors.verification = "verification_invalid"
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors }
  }

  return {
    valid: true,
    payload: { reference, verification },
    errors: {},
  }
}

/**
 * Defensive double-whitelist sanitizer so even an unexpected upstream field can never
 * leak documents, prices, customer names, or staff notes into Guest state.
 */
export function sanitizePublicTrackingPayload(raw: unknown): PublicTrackedShipment | null {
  if (!raw || typeof raw !== "object") return null
  const data = raw as Record<string, unknown>
  if (typeof data.trackingNumber !== "string" || !data.trackingNumber.trim()) return null

  const servicesInput = Array.isArray(data.services) ? data.services : []
  const services: PublicTrackedService[] = servicesInput
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((svc, idx) => {
      const rawStages = Array.isArray(svc.stages) ? svc.stages : []
      const stages: PublicTrackedStage[] = rawStages
        .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === "object"))
        .map((st) => ({
          stageKey: String(st.stageKey || ""),
          labelAr: String(st.labelAr || ""),
          labelEn: String(st.labelEn || ""),
          status:
            st.status === "completed" || st.status === "in_progress"
              ? st.status
              : "not_started",
          completedAt: typeof st.completedAt === "string" ? st.completedAt : null,
        }))

      const completedStages = stages.filter((s) => s.status === "completed").length
      const status: "pending" | "active" | "completed" =
        svc.status === "completed"
          ? "completed"
          : svc.status === "active"
            ? "active"
            : "pending"

      return {
        serviceKey: String(svc.serviceKey || "general_inquiry"),
        status,
        executionOrder:
          typeof svc.executionOrder === "number" && Number.isFinite(svc.executionOrder)
            ? svc.executionOrder
            : idx + 1,
        completedStages,
        totalStages: stages.length,
        isCompleted: Boolean(svc.isCompleted),
        stages,
      }
    })

  const totalStagesCount = services.reduce((acc, s) => acc + s.totalStages, 0)
  const completedStagesCount = services.reduce((acc, s) => acc + s.completedStages, 0)
  const progressPercent =
    typeof data.progressPercent === "number" && Number.isFinite(data.progressPercent)
      ? Math.max(0, Math.min(100, Math.round(data.progressPercent)))
      : totalStagesCount > 0
        ? Math.round((completedStagesCount / totalStagesCount) * 100)
        : 0

  const cs =
    data.currentStage && typeof data.currentStage === "object"
      ? (data.currentStage as Record<string, unknown>)
      : null

  const operationType =
    data.operationType === "import" ||
    data.operationType === "export" ||
    data.operationType === "transit"
      ? data.operationType
      : "none"

  const allowedStatuses = new Set([
    "submitted",
    "document_required",
    "document_under_review",
    "quote_pending",
    "quote_provided",
    "quote_accepted",
    "processing",
    "completed",
  ])
  const requestStatus = allowedStatuses.has(String(data.requestStatus || ""))
    ? (String(data.requestStatus) as PublicTrackedShipment["requestStatus"])
    : "processing"

  return {
    trackingNumber: data.trackingNumber.trim(),
    operationType,
    requestStatus,
    origin: typeof data.origin === "string" && data.origin.trim() ? data.origin.trim() : null,
    destination:
      typeof data.destination === "string" && data.destination.trim()
        ? data.destination.trim()
        : null,
    updatedAt:
      typeof data.updatedAt === "string" && data.updatedAt.trim()
        ? data.updatedAt
        : new Date().toISOString(),
    completedStagesCount,
    totalStagesCount,
    progressPercent,
    currentStage: cs
      ? {
          serviceKey: String(cs.serviceKey || ""),
          stageKey: String(cs.stageKey || ""),
          labelAr: String(cs.labelAr || ""),
          labelEn: String(cs.labelEn || ""),
          status:
            cs.status === "completed" || cs.status === "in_progress"
              ? cs.status
              : "not_started",
        }
      : null,
    services,
  }
}

/** Recursively checks an object graph for any forbidden private/financial/customer fields. */
export function findForbiddenPrivateFields(value: unknown, path = ""): string[] {
  if (!value || typeof value !== "object") return []
  if (Array.isArray(value)) {
    return value.flatMap((item, idx) => findForbiddenPrivateFields(item, `${path}[${idx}]`))
  }
  const hits: string[] = []
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    const nextPath = path ? `${path}.${key}` : key
    if (FORBIDDEN_PRIVATE_KEYS.has(key)) {
      hits.push(nextPath)
    }
    hits.push(...findForbiddenPrivateFields(val, nextPath))
  }
  return hits
}

export function getPublicRequestStatusLabel(
  status: PublicTrackedShipment["requestStatus"],
  locale: "ar" | "en",
): string {
  const labels: Record<PublicTrackedShipment["requestStatus"], { ar: string; en: string }> = {
    submitted: { ar: "تم استلام الطلب", en: "Request received" },
    document_required: { ar: "استكمال المستندات", en: "Documents pending" },
    document_under_review: { ar: "مراجعة المستندات", en: "Documents under review" },
    quote_pending: { ar: "جاري تجهيز العرض", en: "Preparing quote" },
    quote_provided: { ar: "تم إرسال العرض", en: "Quote provided" },
    quote_accepted: { ar: "تجهيز التنفيذ", en: "Preparing execution" },
    processing: { ar: "قيد التنفيذ والشحن", en: "In transit & processing" },
    completed: { ar: "تم التسليم", en: "Delivered & completed" },
  }
  return labels[status]?.[locale] ?? status
}

export function getOperationTypeLabel(
  op: PublicTrackedShipment["operationType"],
  locale: "ar" | "en",
): string | null {
  if (op === "none") return null
  const labels = {
    import: { ar: "استيراد", en: "Import" },
    export: { ar: "تصدير", en: "Export" },
    transit: { ar: "ترانزيت", en: "Transit" },
  }
  return labels[op][locale]
}

/**
 * Isolated local browser preview fixtures (NEVER used on native production builds).
 * Uses the exact reference shown in the official Figma Guest Home & Onboarding mockups
 * (`NL-20261107-0246` + verification `8549`), strictly containing public-safe fields only.
 */
export const PREVIEW_TRACKING_SAMPLE = {
  reference: "NL-20261107-0246",
  verification: "8549",
} as const

export function getIsolatedWebPreviewTracking(input: {
  reference: string
  verification: string
}): PublicTrackedShipment | null {
  const ref = normalizeTrackingReference(input.reference)
  const ver = normalizeTrackingVerification(input.verification)
  if (ref !== PREVIEW_TRACKING_SAMPLE.reference || ver !== PREVIEW_TRACKING_SAMPLE.verification) {
    return null
  }
  return {
    trackingNumber: PREVIEW_TRACKING_SAMPLE.reference,
    operationType: "export",
    requestStatus: "processing",
    origin: "Damietta Port, EG",
    destination: "Jeddah Islamic Port, SA",
    updatedAt: "2026-12-26T14:20:00.000Z",
    completedStagesCount: 5,
    totalStagesCount: 10,
    progressPercent: 50,
    currentStage: {
      serviceKey: "sea_freight",
      stageKey: "loaded",
      labelAr: "تحميل على السفينة",
      labelEn: "Loaded onto vessel",
      status: "in_progress",
    },
    services: [
      {
        serviceKey: "inland_transportation",
        status: "completed",
        executionOrder: 1,
        completedStages: 4,
        totalStages: 4,
        isCompleted: true,
        stages: [
          {
            stageKey: "pickup",
            labelAr: "سحب الحاوية من الميناء",
            labelEn: "Container pickup from port",
            status: "completed",
            completedAt: "2026-12-22T09:15:00.000Z",
          },
          {
            stageKey: "factory_arrival",
            labelAr: "الوصول إلى المصنع",
            labelEn: "Arrival at factory",
            status: "completed",
            completedAt: "2026-12-22T13:40:00.000Z",
          },
          {
            stageKey: "factory_departure",
            labelAr: "مغادرة المصنع",
            labelEn: "Departure from factory",
            status: "completed",
            completedAt: "2026-12-23T11:05:00.000Z",
          },
          {
            stageKey: "port_return",
            labelAr: "الرجوع إلى الميناء",
            labelEn: "Return to port",
            status: "completed",
            completedAt: "2026-12-23T16:30:00.000Z",
          },
        ],
      },
      {
        serviceKey: "sea_freight",
        status: "active",
        executionOrder: 2,
        completedStages: 1,
        totalStages: 6,
        isCompleted: false,
        stages: [
          {
            stageKey: "received",
            labelAr: "استلام البضاعة في الميناء",
            labelEn: "Cargo received at origin port",
            status: "completed",
            completedAt: "2026-12-24T10:00:00.000Z",
          },
          {
            stageKey: "loaded",
            labelAr: "تحميل على السفينة",
            labelEn: "Loaded onto vessel",
            status: "in_progress",
            completedAt: null,
          },
          {
            stageKey: "departed",
            labelAr: "مغادرة ميناء الشحن",
            labelEn: "Vessel departed",
            status: "not_started",
            completedAt: null,
          },
          {
            stageKey: "transit",
            labelAr: "في عرض البحر",
            labelEn: "In transit at sea",
            status: "not_started",
            completedAt: null,
          },
          {
            stageKey: "arrived",
            labelAr: "الوصول إلى ميناء الوجهة",
            labelEn: "Arrived at destination port",
            status: "not_started",
            completedAt: null,
          },
          {
            stageKey: "delivered",
            labelAr: "تسليم الشحنة",
            labelEn: "Cargo delivered",
            status: "not_started",
            completedAt: null,
          },
        ],
      },
    ],
  }
}
