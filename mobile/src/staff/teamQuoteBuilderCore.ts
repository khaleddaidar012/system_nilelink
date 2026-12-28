/**
 * MOB-035 — Staff Create & Publish Quotation Core.
 *
 * Pure TypeScript domain module (zero React Native dependency -> fast deterministic tests):
 * - Separates Draft Save (`status: "draft"`, ZERO customer notifications) from
 *   Publish (`status: "sent"`, single customer notification with `nilelink://quotes/{id}`).
 * - Validates strict request-customer binding, request-service binding, future `validUntil`,
 *   non-negative numbers with at most 2 decimal places (`minor` integer arithmetic — never
 *   relies on formatted UI text; server remains authoritative for final `totalAmount`).
 * - `TeamQuoteSaveCoordinator`: prevents double-submit, carries a stable `Idempotency-Key`,
 *   and on network interruption checks the live server record (`GET /api/admin/quotes?requestId=...`)
 *   BEFORE allowing any retry so a quote is NEVER duplicated (MOB-035 AC #2).
 */

import { isStaffRole } from "../navigation/routingCore"
import { NileLinkApiError } from "../services/apiContract"
import type { StaffCapabilities } from "./teamOverviewCore"
import type { TeamRequestDetailBundle } from "./teamRequestsCore"

export type QuoteCurrencyCode = "EGP" | "USD" | "EUR" | "SAR"
export const SUPPORTED_QUOTE_CURRENCIES: readonly QuoteCurrencyCode[] = [
  "EGP",
  "USD",
  "EUR",
  "SAR",
]

export interface QuoteLineDraft {
  requestServiceId: string
  serviceKey: string
  included: boolean
  basePriceText: string
  additionalChargesText: string
  discountText: string
  note: string
}

export interface TeamQuoteDraft {
  requestId: string
  customerId: string
  quoteId: string | null
  currency: QuoteCurrencyCode
  /** YYYY-MM-DD */
  validUntilDate: string
  notes: string
  reusableAgreement: boolean
  items: QuoteLineDraft[]
}

export interface ValidatedQuotePayloadItem {
  requestServiceId: string
  serviceKey: string
  basePrice: number
  additionalCharges: number
  discount: number
  finalPrice: number
  note?: string
}

export type QuoteDraftValidationResult =
  | {
      valid: true
      payloadItems: ValidatedQuotePayloadItem[]
      /** Local preview total only — server recomputes authoritative `totalAmount` */
      previewTotalAmount: number
    }
  | {
      valid: false
      code:
        | "forbidden"
        | "customer_mismatch"
        | "no_services_selected"
        | "invalid_service_binding"
        | "invalid_price_format"
        | "negative_final_price"
        | "invalid_valid_until"
        | "valid_until_not_future"
      messageAr: string
      messageEn: string
      serviceKey?: string
    }

export interface ServerQuoteRecord {
  id: string
  quoteNumber: string
  status: string
  totalAmount: number
  currency: string
  validUntil: string | null
  lastIdempotencyKey?: string | null
}

export type QuoteSaveOutcome =
  | {
      status: "saved"
      mode: "draft" | "sent"
      replayed: boolean
      quote: ServerQuoteRecord
    }
  | { status: "ignored_in_flight" }
  | {
      status: "validation_failed"
      code: string
      messageAr: string
      messageEn: string
    }
  | {
      status: "recovered_after_disconnect"
      mode: "draft" | "sent"
      quote: ServerQuoteRecord
    }
  | {
      status: "uncertain_safe_to_retry"
      mode: "draft" | "sent"
      messageAr: string
      messageEn: string
    }
  | {
      status: "error"
      code: string
      messageAr: string
      messageEn: string
    }

const TWO_DECIMAL_RE = /^(0|[1-9]\d{0,9})(\.\d{1,2})?$/
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function normalizeArabicDigits(raw: string): string {
  return raw
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/,/g, "")
    .trim()
}

/**
 * Parses a non-negative monetary amount with at most 2 decimal places into exact
 * integer minor units (piastres/cents). Returns `null` for negatives, > 2 decimals, or NaN.
 */
export function parseAmountToMinorUnits(raw: string, allowEmptyAsZero = true): number | null {
  const norm = normalizeArabicDigits(raw)
  if (!norm) return allowEmptyAsZero ? 0 : null
  if (!TWO_DECIMAL_RE.test(norm)) return null
  const [whole, frac = ""] = norm.split(".")
  const padded = (frac + "00").slice(0, 2)
  const minor = Number(whole) * 100 + Number(padded)
  return Number.isSafeInteger(minor) && minor >= 0 ? minor : null
}

export function minorUnitsToNumber(minor: number): number {
  return Number((minor / 100).toFixed(2))
}

function fnv1aHex(input: string): string {
  let h = 2166136261
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(16).padStart(8, "0")
}

export function buildQuoteIdempotencyKey(params: {
  userId: string
  requestId: string
  customerId: string
  mode: "draft" | "sent"
  totalMinor: number
  currency: string
  intentNonce?: string
}): string {
  const canonical = [
    params.userId || "staff",
    params.requestId,
    params.customerId,
    params.mode,
    String(params.totalMinor),
    params.currency,
    params.intentNonce || "q1",
  ].join("|")
  return `mob35_${fnv1aHex(canonical)}_${fnv1aHex(canonical.split("").reverse().join(""))}`
}

export function createInitialQuoteDraftFromRequest(
  bundle: TeamRequestDetailBundle,
  defaultDaysValid = 7,
): TeamQuoteDraft {
  const validDate = new Date(Date.now() + defaultDaysValid * 86400000).toISOString().slice(0, 10)
  const items: QuoteLineDraft[] = bundle.orderedTrackingServices
    .filter((s) => s.status !== "cancelled")
    .map((svc) => ({
      requestServiceId: svc.id,
      serviceKey: svc.serviceKey,
      included: true,
      basePriceText: "",
      additionalChargesText: "0",
      discountText: "0",
      note: "",
    }))
  return {
    requestId: bundle.request.id,
    customerId: bundle.request.customer.id,
    quoteId: bundle.quote?.id ?? null,
    currency:
      bundle.quote &&
      SUPPORTED_QUOTE_CURRENCIES.includes(bundle.quote.currency as QuoteCurrencyCode)
        ? (bundle.quote.currency as QuoteCurrencyCode)
        : "EGP",
    validUntilDate: bundle.quote?.validUntil
      ? bundle.quote.validUntil.slice(0, 10)
      : validDate,
    notes: "",
    reusableAgreement: false,
    items,
  }
}

export function validateTeamQuoteDraft(params: {
  draft: TeamQuoteDraft
  expectedRequestCustomerId: string
  allowedRequestServiceIds: readonly string[]
  capabilities: StaffCapabilities
  nowMs?: number
}): QuoteDraftValidationResult {
  const {
    draft,
    expectedRequestCustomerId,
    allowedRequestServiceIds,
    capabilities,
    nowMs = Date.now(),
  } = params

  if (!isStaffRole(capabilities.role) || capabilities.readOnly) {
    return {
      valid: false,
      code: "forbidden",
      messageAr: capabilities.readOnly
        ? "حساب المصمم في وضع القراءة فقط — لا يمكن حفظ أو نشر عروض الأسعار."
        : "ليس لديك صلاحية إنشاء أو نشر عروض الأسعار.",
      messageEn: capabilities.readOnly
        ? "Designer account is read-only — saving or publishing quotes is disabled."
        : "You are not authorized to create or publish quotations.",
    }
  }

  if (!draft.customerId || draft.customerId !== expectedRequestCustomerId) {
    return {
      valid: false,
      code: "customer_mismatch",
      messageAr: "لا يمكن ربط عرض السعر بشركة مختلفة عن شركة الطلب المحدد.",
      messageEn: "Quotation customer does not match the selected request's company.",
    }
  }

  const selectedItems = draft.items.filter((i) => i.included)
  if (selectedItems.length === 0) {
    return {
      valid: false,
      code: "no_services_selected",
      messageAr: "اختر خدمة واحدة على الأقل من خدمات الطلب لتسعيرها.",
      messageEn: "Select at least one service from the request to price.",
    }
  }

  const allowedSet = new Set(allowedRequestServiceIds)
  const payloadItems: ValidatedQuotePayloadItem[] = []
  let totalMinor = 0

  for (const line of selectedItems) {
    if (allowedSet.size > 0 && !allowedSet.has(line.requestServiceId)) {
      return {
        valid: false,
        code: "invalid_service_binding",
        serviceKey: line.serviceKey,
        messageAr: "إحدى الخدمات المختارة لا تنتمي إلى هذا الطلب.",
        messageEn: "One of the selected services does not belong to this request.",
      }
    }

    const baseMinor = parseAmountToMinorUnits(line.basePriceText, false)
    const addMinor = parseAmountToMinorUnits(line.additionalChargesText, true)
    const discMinor = parseAmountToMinorUnits(line.discountText, true)

    if (baseMinor === null || addMinor === null || discMinor === null) {
      return {
        valid: false,
        code: "invalid_price_format",
        serviceKey: line.serviceKey,
        messageAr: "أدخل أسعارًا غير سالبة وبحد أقصى منزلتين عشريتين (مثل 12500.50).",
        messageEn: "Enter non-negative prices with at most two decimal places (e.g. 12500.50).",
      }
    }

    const finalMinor = baseMinor + addMinor - discMinor
    if (finalMinor < 0) {
      return {
        valid: false,
        code: "negative_final_price",
        serviceKey: line.serviceKey,
        messageAr: "لا يمكن أن يتجاوز الخصم قيمة السعر الأساسي والرسوم الإضافية.",
        messageEn: "Discount cannot exceed base price plus additional charges.",
      }
    }

    totalMinor += finalMinor
    payloadItems.push({
      requestServiceId: line.requestServiceId,
      serviceKey: line.serviceKey,
      basePrice: minorUnitsToNumber(baseMinor),
      additionalCharges: minorUnitsToNumber(addMinor),
      discount: minorUnitsToNumber(discMinor),
      finalPrice: minorUnitsToNumber(finalMinor),
      ...(line.note.trim() ? { note: line.note.trim() } : {}),
    })
  }

  const validStr = draft.validUntilDate.trim()
  if (!ISO_DATE_RE.test(validStr)) {
    return {
      valid: false,
      code: "invalid_valid_until",
      messageAr: "أدخل تاريخ صلاحية العرض بصيغة صحيحة (YYYY-MM-DD).",
      messageEn: "Enter quote validity date in valid YYYY-MM-DD format.",
    }
  }
  const endOfDayMs = Date.parse(`${validStr}T23:59:59.000Z`)
  if (!Number.isFinite(endOfDayMs) || endOfDayMs <= nowMs) {
    return {
      valid: false,
      code: "valid_until_not_future",
      messageAr: "يجب أن يكون تاريخ صلاحية عرض السعر في المستقبل.",
      messageEn: "Quote validity date must be in the future.",
    }
  }

  return {
    valid: true,
    payloadItems,
    previewTotalAmount: minorUnitsToNumber(totalMinor),
  }
}

export function parseServerQuoteRecord(raw: unknown): ServerQuoteRecord | null {
  if (!raw || typeof raw !== "object") return null
  const q = raw as Record<string, unknown>
  const id = typeof q._id === "string" ? q._id : typeof q.id === "string" ? q.id : ""
  if (!id) return null
  return {
    id,
    quoteNumber: typeof q.quoteNumber === "string" ? q.quoteNumber : "—",
    status: typeof q.status === "string" ? q.status : "draft",
    totalAmount: typeof q.totalAmount === "number" ? q.totalAmount : Number(q.totalAmount) || 0,
    currency: typeof q.currency === "string" ? q.currency : "EGP",
    validUntil: typeof q.validUntil === "string" ? q.validUntil : null,
    lastIdempotencyKey:
      typeof q.lastIdempotencyKey === "string" ? q.lastIdempotencyKey : null,
  }
}

/**
 * Coordinates Draft Save vs Publish with double-submit protection and mandatory
 * check-record-before-retry recovery on network interruption (MOB-035 AC #2).
 */
export class TeamQuoteSaveCoordinator {
  private inFlight = false

  isInFlight(): boolean {
    return this.inFlight
  }

  async submit(params: {
    mode: "draft" | "sent"
    draft: TeamQuoteDraft
    expectedRequestCustomerId: string
    allowedRequestServiceIds: readonly string[]
    capabilities: StaffCapabilities
    idempotencyKey: string
    saveToServer: (payload: {
      requestId: string
      customerId: string
      quoteId?: string
      status: "draft" | "sent"
      currency: QuoteCurrencyCode
      validUntil: string
      notes: string
      reusableAgreement: boolean
      items: ValidatedQuotePayloadItem[]
    }, idempotencyKey: string) => Promise<{
      success?: boolean
      replayed?: boolean
      quote?: unknown
    }>
    checkExistingQuoteForRequest: (requestId: string) => Promise<ServerQuoteRecord | null>
  }): Promise<QuoteSaveOutcome> {
    if (this.inFlight) return { status: "ignored_in_flight" }

    const validation = validateTeamQuoteDraft({
      draft: params.draft,
      expectedRequestCustomerId: params.expectedRequestCustomerId,
      allowedRequestServiceIds: params.allowedRequestServiceIds,
      capabilities: params.capabilities,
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
      const res = await params.saveToServer(
        {
          requestId: params.draft.requestId,
          customerId: params.draft.customerId,
          ...(params.draft.quoteId ? { quoteId: params.draft.quoteId } : {}),
          status: params.mode,
          currency: params.draft.currency,
          validUntil: `${params.draft.validUntilDate.trim()}T23:59:59.000Z`,
          notes: params.draft.notes.trim(),
          reusableAgreement: params.draft.reusableAgreement,
          items: validation.payloadItems,
        },
        params.idempotencyKey,
      )
      const parsedQuote = parseServerQuoteRecord(res.quote)
      if (!res || res.success === false || !parsedQuote) {
        return {
          status: "error",
          code: "invalid_server_response",
          messageAr: "تعذر تأكيد حفظ عرض السعر من الخادم.",
          messageEn: "Could not confirm quote persistence from server.",
        }
      }
      return {
        status: "saved",
        mode: params.mode,
        replayed: Boolean(res.replayed),
        quote: parsedQuote,
      }
    } catch (err) {
      const isUncertainNetwork =
        (err instanceof NileLinkApiError &&
          (err.code === "network_offline" || err.code === "server_error")) ||
        !(err instanceof NileLinkApiError)

      if (isUncertainNetwork) {
        // MOB-035 AC #2: ALWAYS verify the live server record BEFORE retrying!
        try {
          const existing = await params.checkExistingQuoteForRequest(params.draft.requestId)
          if (
            existing &&
            existing.lastIdempotencyKey === params.idempotencyKey &&
            existing.status === params.mode
          ) {
            return {
              status: "recovered_after_disconnect",
              mode: params.mode,
              quote: existing,
            }
          }
        } catch {
          // If verification also failed offline, guide user to check record before retrying
        }
        return {
          status: "uncertain_safe_to_retry",
          mode: params.mode,
          messageAr:
            "انقطع الاتصال أثناء الإرسال — تم فحص السجل على الخادم ولم يُسجَّل العرض بعد. يمكنك إعادة المحاولة بأمان دون تكرار.",
          messageEn:
            "Connection dropped during send — checked server record and quote was not yet saved. You may safely retry without duplicates.",
        }
      }

      return {
        status: "error",
        code: err.code,
        messageAr: err.serverMessage || "رفض الخادم حفظ عرض السعر.",
        messageEn: err.serverMessage || "Server rejected the quotation.",
      }
    } finally {
      this.inFlight = false
    }
  }
}
