/**
 * MOB-019 — 2-Step New Service Request Core, Validation, Draft Preservation &
 * Idempotent Submission Coordinator.
 *
 * UX Principle:
 * - Step 1 (`Choose services`): clean multi-select service cards ONLY (never repeats shipment inputs).
 * - Step 2 (`Shipment & request details`): ONE single unified shipment details form entered ONCE
 *   (operationType, origin, destination, containerCount/size when relevant, priority, subject, description)
 *   and propagated consistently across all selected services in `POST /api/portal/requests`.
 */

import type { AppLocale } from "../i18n/translations"
import { NileLinkApiError } from "../services/apiContract"

export type NewRequestServiceKey =
  | "sea_freight"
  | "air_freight"
  | "land_freight"
  | "customs_clearance"
  | "warehousing"
  | "inland_transportation"
  | "general_inquiry"

export type NewRequestOperationType = "import" | "export" | "transit" | "none"
export type NewRequestPriority = "low" | "medium" | "high" | "urgent"
export type NewRequestWizardStep = 1 | 2 | "submitted"

export interface UnifiedShipmentDetailsDraft {
  origin: string
  destination: string
  containerCount: string
  containerSize: string
}

export interface NewRequestDraftState {
  selectedServices: NewRequestServiceKey[]
  /** Single unified shipment details entered ONCE for the entire multi-service request */
  shipmentDetails: UnifiedShipmentDetailsDraft
  operationType: NewRequestOperationType
  priority: NewRequestPriority
  subject: string
  description: string
  /** Stable per-draft Idempotency-Key reused across double-tap / reconnect retries */
  draftIdempotencyKey: string
}

export interface NewRequestFieldErrors {
  services?: string
  containerCount?: string
  operationType?: string
  subject?: string
  description?: string
}

export interface CreatedPortalRequestResult {
  id: string
  trackingNumber: string
  status: string
  serviceKeys: string[]
  operationType: NewRequestOperationType
  subject: string
  replayed: boolean
}

export const SHIPPING_OPERATION_REQUIRED_SERVICES: readonly NewRequestServiceKey[] = [
  "sea_freight",
  "air_freight",
  "land_freight",
  "customs_clearance",
]

export const NEW_REQUEST_SERVICE_OPTIONS: ReadonlyArray<{
  key: NewRequestServiceKey
  ar: string
  en: string
  descAr: string
  descEn: string
  supportsContainers: boolean
}> = [
  {
    key: "sea_freight",
    ar: "الشحن البحري",
    en: "Sea Freight",
    descAr: "حاويات كاملة FCL أو شحن مجمّع LCL",
    descEn: "Full container (FCL) or consolidated (LCL)",
    supportsContainers: true,
  },
  {
    key: "customs_clearance",
    ar: "التخليص الجمركي",
    en: "Customs Clearance",
    descAr: "تخليص استيراد وتصدير وتسجيل UCR/ACID",
    descEn: "Import/export clearance & UCR/ACID filing",
    supportsContainers: true,
  },
  {
    key: "air_freight",
    ar: "الشحن الجوي",
    en: "Air Freight",
    descAr: "شحن جوي عاجل للشحنات السريعة والدقيقة",
    descEn: "Express air cargo for time-sensitive goods",
    supportsContainers: false,
  },
  {
    key: "land_freight",
    ar: "الشحن البري",
    en: "Land Freight",
    descAr: "نقل بري دولي ومحلي بين الموانئ والمصانع",
    descEn: "Cross-border & domestic road transport",
    supportsContainers: true,
  },
  {
    key: "warehousing",
    ar: "التخزين",
    en: "Warehousing",
    descAr: "تخزين آمن وتجهيز وتوزيع البضائع",
    descEn: "Secure storage, staging & distribution",
    supportsContainers: false,
  },
  {
    key: "inland_transportation",
    ar: "النقل الداخلي",
    en: "Inland Transport",
    descAr: "نقل الحاويات من الميناء حتى مخزن العميل",
    descEn: "Port-to-warehouse container haulage",
    supportsContainers: true,
  },
  {
    key: "general_inquiry",
    ar: "استفسار لوجستي عام",
    en: "General Inquiry",
    descAr: "استشارة أو طلب لوجستي مخصص",
    descEn: "Custom logistics consultation or request",
    supportsContainers: false,
  },
]

export function generateDraftIdempotencyKey(): string {
  const rand = Math.random().toString(36).slice(2, 10)
  return `nlreq-${Date.now().toString(36)}-${rand}`
}

export function createEmptyShipmentDetails(): UnifiedShipmentDetailsDraft {
  return {
    origin: "",
    destination: "",
    containerCount: "",
    containerSize: "",
  }
}

export function createEmptyNewRequestDraft(): NewRequestDraftState {
  return {
    selectedServices: [],
    shipmentDetails: createEmptyShipmentDetails(),
    operationType: "none",
    priority: "medium",
    subject: "",
    description: "",
    draftIdempotencyKey: generateDraftIdempotencyKey(),
  }
}

export function requiresShippingOperationType(services: readonly NewRequestServiceKey[]): boolean {
  return services.some((key) => SHIPPING_OPERATION_REQUIRED_SERVICES.includes(key))
}

export function supportsContainersForSelection(services: readonly NewRequestServiceKey[]): boolean {
  return services.some((key) =>
    Boolean(NEW_REQUEST_SERVICE_OPTIONS.find((opt) => opt.key === key)?.supportsContainers),
  )
}

/**
 * Exact client mirror of `lib/requests/operation-type.ts` `validShippingOperation`.
 */
export function validShippingOperationMobile(
  services: readonly { serviceKey: string }[],
  operationType: string,
): boolean {
  const needsOp = services.some((s) =>
    (SHIPPING_OPERATION_REQUIRED_SERVICES as readonly string[]).includes(s.serviceKey),
  )
  return !needsOp || ["import", "export", "transit"].includes(operationType)
}

/**
 * Exact client mirror of `lib/requests/container-count.ts` `normaliseContainerCount`.
 */
export function normalizeContainerCountInput(raw: string | undefined): {
  ok: boolean
  value?: number
} {
  if (!raw || !raw.trim()) return { ok: true, value: undefined }
  const normalized = raw
    .trim()
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776))
  if (!/^\d+$/.test(normalized)) return { ok: false }
  const num = Number(normalized)
  if (!Number.isSafeInteger(num) || num < 1) return { ok: false }
  return { ok: true, value: num }
}

export function validateNewRequestStep1(
  draft: NewRequestDraftState,
  locale: AppLocale,
): NewRequestFieldErrors {
  const ar = locale === "ar"
  if (draft.selectedServices.length === 0) {
    return {
      services: ar
        ? "اختر خدمة واحدة على الأقل للمتابعة."
        : "Select at least one service to continue.",
    }
  }
  return {}
}

export function validateNewRequestStep2(
  draft: NewRequestDraftState,
  locale: AppLocale,
): NewRequestFieldErrors {
  const ar = locale === "ar"
  const errors: NewRequestFieldErrors = { ...validateNewRequestStep1(draft, locale) }

  if (supportsContainersForSelection(draft.selectedServices) && draft.shipmentDetails.containerCount.trim()) {
    const parsed = normalizeContainerCountInput(draft.shipmentDetails.containerCount)
    if (!parsed.ok) {
      errors.containerCount = ar
        ? "عدد الحاويات يجب أن يكون رقمًا صحيحًا أكبر من صفر."
        : "Container count must be a positive whole number."
    }
  }

  const serviceObjs = draft.selectedServices.map((serviceKey) => ({ serviceKey }))
  if (!validShippingOperationMobile(serviceObjs, draft.operationType)) {
    errors.operationType = ar
      ? "اختر نوع العملية (استيراد أو تصدير أو ترانزيت) لخدمات الشحن والتخليص."
      : "Choose import, export, or transit for shipping and customs services."
  }

  if (draft.subject.trim().length < 3) {
    errors.subject = ar
      ? "عنوان الطلب يجب أن يكون 3 أحرف على الأقل."
      : "Subject must be at least 3 characters."
  }

  if (draft.description.trim().length < 5) {
    errors.description = ar
      ? "وصف الطلب يجب أن يكون 5 أحرف على الأقل."
      : "Description must be at least 5 characters."
  }

  return errors
}

export function buildCreatePortalRequestPayload(draft: NewRequestDraftState): {
  services: Array<{ serviceKey: NewRequestServiceKey; details: Record<string, unknown> }>
  operationType: NewRequestOperationType
  subject: string
  description: string
  priority: NewRequestPriority
} {
  const det = draft.shipmentDetails
  const parsedCount = normalizeContainerCountInput(det.containerCount)
  const sharedDetails: Record<string, unknown> = {}
  if (det.origin.trim()) sharedDetails.origin = det.origin.trim()
  if (det.destination.trim()) sharedDetails.destination = det.destination.trim()
  if (
    supportsContainersForSelection(draft.selectedServices) &&
    parsedCount.ok &&
    parsedCount.value !== undefined
  ) {
    sharedDetails.containerCount = parsedCount.value
  }
  if (supportsContainersForSelection(draft.selectedServices) && det.containerSize.trim()) {
    sharedDetails.containerSize = det.containerSize.trim()
  }

  return {
    services: draft.selectedServices.map((serviceKey) => ({
      serviceKey,
      details: { ...sharedDetails },
    })),
    operationType: draft.operationType,
    subject: draft.subject.trim(),
    description: draft.description.trim(),
    priority: draft.priority,
  }
}

export function parseCreatedRequestResponse(
  raw: Record<string, unknown>,
  fallbackDraft: NewRequestDraftState,
): CreatedPortalRequestResult | null {
  const reqObj =
    raw.request && typeof raw.request === "object"
      ? (raw.request as Record<string, unknown>)
      : null
  if (!reqObj) return null
  const id =
    typeof reqObj._id === "string" && reqObj._id.trim()
      ? reqObj._id.trim()
      : typeof reqObj.id === "string" && reqObj.id.trim()
        ? reqObj.id.trim()
        : null
  if (!id) return null
  const trackingNumber =
    typeof reqObj.trackingNumber === "string" && reqObj.trackingNumber.trim()
      ? reqObj.trackingNumber.trim()
      : id
  const rawServices = Array.isArray(reqObj.services) ? reqObj.services : []
  const serviceKeys = rawServices
    .map((s) =>
      s && typeof s === "object" && typeof (s as Record<string, unknown>).serviceKey === "string"
        ? String((s as Record<string, unknown>).serviceKey)
        : null,
    )
    .filter((v): v is string => v !== null)

  return {
    id,
    trackingNumber,
    status: typeof reqObj.status === "string" ? reqObj.status : "submitted",
    serviceKeys: serviceKeys.length > 0 ? serviceKeys : [...fallbackDraft.selectedServices],
    operationType:
      reqObj.operationType === "import" ||
      reqObj.operationType === "export" ||
      reqObj.operationType === "transit" ||
      reqObj.operationType === "none"
        ? reqObj.operationType
        : fallbackDraft.operationType,
    subject: typeof reqObj.subject === "string" ? reqObj.subject : fallbackDraft.subject.trim(),
    replayed: Boolean(raw.replayed),
  }
}

export type NewRequestSubmitOutcome =
  | { status: "validation_error"; errors: NewRequestFieldErrors }
  | { status: "submitted"; result: CreatedPortalRequestResult }
  | { status: "uncertain_retryable"; messageAr: string; messageEn: string }
  | { status: "rejected"; messageAr: string; messageEn: string }

/**
 * Single-flight submission coordinator:
 * - Blocks double-tap duplicate calls while an attempt is in flight.
 * - Reuses the draft's fixed `draftIdempotencyKey` on uncertain/network retry so the
 *   server NEVER creates a second request.
 */
export class NewRequestSubmitCoordinator {
  private inFlight: Promise<NewRequestSubmitOutcome> | null = null

  async submit(params: {
    draft: NewRequestDraftState
    locale: AppLocale
    sendCreate: (
      payload: ReturnType<typeof buildCreatePortalRequestPayload>,
      idempotencyKey: string,
    ) => Promise<Record<string, unknown>>
  }): Promise<NewRequestSubmitOutcome> {
    if (this.inFlight) {
      return this.inFlight
    }

    const errors = validateNewRequestStep2(params.draft, params.locale)
    if (Object.keys(errors).length > 0) {
      return { status: "validation_error", errors }
    }

    const payload = buildCreatePortalRequestPayload(params.draft)
    const idemKey = params.draft.draftIdempotencyKey

    const run = (async (): Promise<NewRequestSubmitOutcome> => {
      try {
        const raw = await params.sendCreate(payload, idemKey)
        const parsed = parseCreatedRequestResponse(raw, params.draft)
        if (!parsed) {
          return {
            status: "uncertain_retryable",
            messageAr: "لم يصل تأكيد واضح من الخادم. يمكنك إعادة المحاولة بأمان دون تكرار الطلب.",
            messageEn: "No clear confirmation arrived from the server. You can retry safely without creating a duplicate.",
          }
        }
        return { status: "submitted", result: parsed }
      } catch (err) {
        if (err instanceof NileLinkApiError) {
          if (err.code === "network_offline" || err.code === "server_error" || err.code === "rate_limited") {
            return {
              status: "uncertain_retryable",
              messageAr: "انقطع الاتصال قبل تأكيد الحفظ. اضغط إعادة المحاولة بأمان بنفس مفتاح الإرسال دون إنشاء طلب مكرر.",
              messageEn: "Connection dropped before confirmation. Retry safely with the same idempotency key — no duplicate will be created.",
            }
          }
          return {
            status: "rejected",
            messageAr: err.message || "تعذر إرسال الطلب. راجع البيانات المدخلة وحاول مرة أخرى.",
            messageEn: err.message || "Could not submit request. Review your inputs and try again.",
          }
        }
        return {
          status: "uncertain_retryable",
          messageAr: "حالة الإرسال غير مؤكدة بسبب الاتصال. أعد المحاولة بأمان دون تكرار الطلب.",
          messageEn: "Submission outcome is uncertain due to network conditions. Retry safely without duplicates.",
        }
      } finally {
        this.inFlight = null
      }
    })()

    this.inFlight = run
    return run
  }
}
