/**
 * MOB-021 — Quote Accept (Full/Partial) & Decline Decision Core.
 *
 * Pure TypeScript domain engine (zero React Native dependency -> fast deterministic tests):
 * - Computes live impact preview for full vs partial service acceptance (never replaces
 *   server authority; strictly requires >= 1 offered service).
 * - Builds exact `POST /api/portal/quotes/{id}/action` payloads (`action`, `acceptedServices`, `message`).
 * - Single-flight `QuoteDecisionCoordinator` blocks double-tap duplicate submissions and
 *   NEVER auto-retries financial decisions on network/401 errors (MOB-002 & MOB-021).
 * - Classifies server `409` conflicts (already decided on web OR expired while sheet was open)
 *   so the screen immediately refreshes to the authoritative server state.
 */

import type { AppLocale } from "../i18n/translations"
import type { CustomerQuoteView } from "./quotesCore"
import { NileLinkApiError } from "../services/apiContract"

export interface PartialAcceptanceImpact {
  selectedServices: string[]
  unselectedServices: string[]
  isPartial: boolean
  canSubmit: boolean
  selectedTotal: number
  currency: string
}

export interface QuoteDecisionSuccess {
  action: "accept" | "reject"
  quoteId: string
  quoteStatus: "accepted" | "partially_accepted" | "rejected"
  requestId: string | null
  requestStatus: string
  acceptedServices: string[]
  rejectedServices: string[]
  acceptedAmount: number
}

export type QuoteDecisionOutcome =
  | { status: "success"; result: QuoteDecisionSuccess }
  | { status: "conflict_or_expired"; shouldRefreshQuote: true; messageAr: string; messageEn: string }
  | { status: "validation_error"; messageAr: string; messageEn: string }
  | { status: "uncertain_check_first"; shouldRefreshQuote: true; messageAr: string; messageEn: string }
  | { status: "error"; messageAr: string; messageEn: string }

export const DECLINE_REASON_PRESETS: ReadonlyArray<{
  key: string
  ar: string
  en: string
}> = [
  { key: "price", ar: "السعر أعلى من الميزانية المتاحة", en: "Price exceeds budget" },
  { key: "scope", ar: "تعديل في بنود أو خدمات الشحنة", en: "Shipment scope changed" },
  { key: "schedule", ar: "تأجيل موعد الشحن حاليًا", en: "Shipment schedule postponed" },
  { key: "other", ar: "سبب آخر", en: "Other reason" },
]

export function getOfferedServiceKeys(quote: CustomerQuoteView): string[] {
  const keys: string[] = []
  for (const item of quote.items) {
    if (item.serviceKey && !keys.includes(item.serviceKey)) {
      keys.push(item.serviceKey)
    }
  }
  return keys
}

export function computePartialAcceptanceImpact(
  quote: CustomerQuoteView,
  selectedServiceKeys: readonly string[],
): PartialAcceptanceImpact {
  const offered = getOfferedServiceKeys(quote)
  const uniqueSelected = [...new Set(selectedServiceKeys)].filter((k) =>
    offered.length === 0 ? true : offered.includes(k),
  )
  const unselected = offered.filter((k) => !uniqueSelected.includes(k))
  const isPartial = offered.length > 1 && unselected.length > 0 && uniqueSelected.length > 0

  let selectedTotal = quote.totalAmount
  if (quote.items.length > 0 && isPartial) {
    // Use integer minor units (piastres/cents) to mirror server exactness
    const minorSum = quote.items
      .filter((item) => uniqueSelected.includes(item.serviceKey))
      .reduce((acc, item) => acc + Math.round(item.finalPrice * 100), 0)
    selectedTotal = minorSum / 100
  }

  return {
    selectedServices: uniqueSelected,
    unselectedServices: unselected,
    isPartial,
    canSubmit: quote.canDecide && (offered.length === 0 || uniqueSelected.length >= 1),
    selectedTotal,
    currency: quote.currency,
  }
}

export function buildQuoteAcceptPayload(params: {
  quote: CustomerQuoteView
  selectedServiceKeys: readonly string[]
  message?: string
}): {
  action: "accept"
  acceptedServices?: string[]
  message?: string
} {
  const impact = computePartialAcceptanceImpact(params.quote, params.selectedServiceKeys)
  const trimmedMsg = params.message?.trim()
  return {
    action: "accept",
    ...(impact.selectedServices.length > 0 ? { acceptedServices: impact.selectedServices } : {}),
    ...(trimmedMsg ? { message: trimmedMsg } : {}),
  }
}

export function buildQuoteDeclinePayload(params: {
  reasonPresetKey?: string | null
  customMessage?: string
  locale: AppLocale
}): {
  action: "reject"
  message?: string
} {
  const preset = DECLINE_REASON_PRESETS.find((p) => p.key === params.reasonPresetKey)
  const presetText =
    preset && preset.key !== "other"
      ? params.locale === "ar"
        ? preset.ar
        : preset.en
      : ""
  const custom = params.customMessage?.trim() ?? ""
  const combined =
    presetText && custom
      ? `${presetText} — ${custom}`
      : custom || presetText

  return {
    action: "reject",
    ...(combined ? { message: combined } : {}),
  }
}

export function parseQuoteDecisionResponse(
  raw: Record<string, unknown>,
  quote: CustomerQuoteView,
  action: "accept" | "reject",
): QuoteDecisionSuccess | null {
  if (raw.success !== true) return null
  const qObj =
    raw.quote && typeof raw.quote === "object"
      ? (raw.quote as Record<string, unknown>)
      : {}
  const rawStatus = typeof qObj.status === "string" ? qObj.status : action === "accept" ? "accepted" : "rejected"
  const quoteStatus: QuoteDecisionSuccess["quoteStatus"] =
    rawStatus === "partially_accepted"
      ? "partially_accepted"
      : rawStatus === "rejected"
        ? "rejected"
        : "accepted"

  const acceptedServices = Array.isArray(qObj.acceptedServices)
    ? qObj.acceptedServices.filter((s): s is string => typeof s === "string")
    : []
  const rejectedServices = Array.isArray(qObj.rejectedServices)
    ? qObj.rejectedServices.filter((s): s is string => typeof s === "string")
    : []
  const acceptedAmount =
    typeof qObj.acceptedAmount === "number" ? qObj.acceptedAmount : action === "accept" ? quote.totalAmount : 0
  const requestStatus =
    typeof raw.requestStatus === "string"
      ? raw.requestStatus
      : action === "accept"
        ? "quote_accepted"
        : "quote_pending"

  return {
    action,
    quoteId: quote.id,
    quoteStatus,
    requestId: quote.request?.id ?? (typeof qObj.requestId === "string" ? qObj.requestId : null),
    requestStatus,
    acceptedServices,
    rejectedServices,
    acceptedAmount,
  }
}

export class QuoteDecisionCoordinator {
  private inFlight: Promise<QuoteDecisionOutcome> | null = null

  async submitDecision(params: {
    quote: CustomerQuoteView
    payload: { action: "accept" | "reject"; acceptedServices?: string[]; message?: string }
    sendDecision: (
      quoteId: string,
      payload: { action: "accept" | "reject"; acceptedServices?: string[]; message?: string },
    ) => Promise<Record<string, unknown>>
  }): Promise<QuoteDecisionOutcome> {
    if (this.inFlight) return this.inFlight

    if (!params.quote.canDecide) {
      return {
        status: "conflict_or_expired",
        shouldRefreshQuote: true,
        messageAr: "هذا العرض منتهي الصلاحية أو تم حسمه بالفعل ولا يقبل قرارًا جديدًا.",
        messageEn: "This quote is expired or already settled and cannot accept another decision.",
      }
    }

    if (
      params.payload.action === "accept" &&
      Array.isArray(params.payload.acceptedServices) &&
      params.payload.acceptedServices.length === 0
    ) {
      return {
        status: "validation_error",
        messageAr: "اختر خدمة واحدة على الأقل لتأكيد قبول العرض.",
        messageEn: "Select at least one service to accept the quote.",
      }
    }

    const run = (async (): Promise<QuoteDecisionOutcome> => {
      try {
        const raw = await params.sendDecision(params.quote.id, params.payload)
        const parsed = parseQuoteDecisionResponse(raw, params.quote, params.payload.action)
        if (!parsed) {
          return {
            status: "uncertain_check_first",
            shouldRefreshQuote: true,
            messageAr: "لم يصل تأكيد واضح للقرار المالي — جارٍ إعادة فحص حالة العرض من الخادم أولًا.",
            messageEn: "No clear confirmation for this financial decision — refreshing server quote state first.",
          }
        }
        return { status: "success", result: parsed }
      } catch (err) {
        const httpStatus =
          err instanceof NileLinkApiError
            ? err.httpStatus
            : (err as { httpStatus?: number; status?: number } | null)?.httpStatus ??
              (err as { status?: number } | null)?.status
        const code = err instanceof NileLinkApiError ? err.code : undefined

        // 409 Conflict: web portal decided first, OR quote expired while sheet was open!
        if (httpStatus === 409 || code === "conflict") {
          return {
            status: "conflict_or_expired",
            shouldRefreshQuote: true,
            messageAr:
              "تعذر تثبيت القرار لأن العرض انتهت صلاحيته أو تم حسمه بالفعل (مثلاً من الموقع). تم تحديث الشاشة بأحدث حالة.",
            messageEn:
              "Decision blocked: this quote expired or was already decided (e.g., on the web portal). Refreshing to latest server state.",
          }
        }

        if (httpStatus === 400 || code === "validation") {
          return {
            status: "validation_error",
            messageAr: err instanceof Error ? err.message : "بيانات القرار غير صالحة.",
            messageEn: err instanceof Error ? err.message : "Invalid decision payload.",
          }
        }

        // Financial decision NEVER auto-retries on offline/5xx — ask user to verify server state!
        if (code === "network_offline" || code === "server_error" || code === "session_expired") {
          return {
            status: "uncertain_check_first",
            shouldRefreshQuote: true,
            messageAr:
              "انقطع الاتصال أثناء إرسال القرار المالي. لم يتم إعادة الإرسال تلقائيًا — حدّث الشاشة للتحقق من الحالة الحالية أولًا.",
            messageEn:
              "Connection lost during financial decision. Not auto-retried — refresh first to check the authoritative quote status.",
          }
        }

        return {
          status: "error",
          messageAr: err instanceof Error ? err.message : "تعذر تنفيذ القرار حاليًا.",
          messageEn: err instanceof Error ? err.message : "Could not complete decision right now.",
        }
      } finally {
        this.inFlight = null
      }
    })()

    this.inFlight = run
    return run
  }
}
