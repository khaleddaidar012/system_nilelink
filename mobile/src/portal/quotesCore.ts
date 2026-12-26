/**
 * MOB-020 — Quotes List, Itemized Breakdown, Validity & Live Price-Change Guard Core.
 *
 * Pure TypeScript domain module (zero React Native dependency -> fast deterministic tests):
 * - Relies strictly on server-provided prices, totals, and currencies (never recalculates
 *   from display strings and NEVER sums incompatible currencies together).
 * - Allowlists ONLY customer-safe fields so internal cost/margin/audit fields never render.
 * - Computes live decision eligibility (`canDecide`): expired, accepted, rejected, or
 *   superseded quotes NEVER expose unavailable decision actions.
 * - Detects live price, currency, item, status, or revision updates while viewing a quote
 *   so the customer ALWAYS sees the latest version before making a decision.
 */

export type QuoteEffectiveStatus =
  | "sent"
  | "accepted"
  | "partially_accepted"
  | "rejected"
  | "expired"
  | "superseded"
  | "draft"

export type QuotesFilterTab = "all" | "pending" | "accepted" | "closed"

export interface CustomerQuoteItemView {
  id: string
  serviceKey: string
  basePrice: number | null
  additionalCharges: number
  discount: number
  finalPrice: number
  currency: string
  breakdown: Array<{ label: string; amount: number }>
  note: string | null
  isTiered: boolean
  tiersCount: number
}

export interface LinkedQuoteRequestSummary {
  id: string
  trackingNumber: string
  subject: string
  operationType: string | null
  origin: string | null
  destination: string | null
  status: string | null
}

export interface CustomerQuoteView {
  id: string
  revision: number | null
  quoteNumber: string
  rawStatus: string
  effectiveStatus: QuoteEffectiveStatus
  totalAmount: number
  currency: string
  validUntil: string | null
  notes: string | null
  createdAt: string
  updatedAt: string
  acceptedServices: string[]
  reusableAgreement: boolean
  request: LinkedQuoteRequestSummary | null
  items: CustomerQuoteItemView[]
  canDecide: boolean
  isExpired: boolean
}

export interface CurrencyPendingSummary {
  currency: string
  pendingCount: number
  pendingTotal: number
  totalQuotesCount: number
}

export interface QuoteVersionDriftResult {
  changed: boolean
  previousTotal: number
  nextTotal: number
  previousCurrency: string
  nextCurrency: string
  previousStatus: QuoteEffectiveStatus
  nextStatus: QuoteEffectiveStatus
  priceChanged: boolean
  statusChanged: boolean
}

function readStr(v: unknown): string | null {
  return typeof v === "string" && v.trim().length > 0 ? v.trim() : null
}

function readNum(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null
}

/**
 * Computes exact live decision eligibility for a quote at `nowMs`.
 * Expired, accepted, rejected, superseded, or closed-request quotes NEVER allow decisions!
 */
export function computeQuoteDecisionEligibility(params: {
  rawStatus: string
  validUntil: string | null
  requestStatus?: string | null
  nowMs?: number
}): {
  effectiveStatus: QuoteEffectiveStatus
  isExpired: boolean
  canDecide: boolean
} {
  const nowMs = params.nowMs ?? Date.now()
  const raw = params.rawStatus.toLowerCase().trim()
  const validTs = params.validUntil ? Date.parse(params.validUntil) : Number.NaN
  const pastExpiry = Boolean(params.validUntil && Number.isFinite(validTs) && validTs <= nowMs)
  const requestClosed =
    params.requestStatus === "completed" || params.requestStatus === "cancelled"

  if (raw === "accepted") {
    return { effectiveStatus: "accepted", isExpired: false, canDecide: false }
  }
  if (raw === "partially_accepted") {
    return { effectiveStatus: "partially_accepted", isExpired: false, canDecide: false }
  }
  if (raw === "rejected") {
    return { effectiveStatus: "rejected", isExpired: false, canDecide: false }
  }
  if (raw === "superseded") {
    return { effectiveStatus: "superseded", isExpired: false, canDecide: false }
  }
  if (raw === "expired" || (raw === "sent" && pastExpiry)) {
    return { effectiveStatus: "expired", isExpired: true, canDecide: false }
  }
  if (raw === "sent") {
    return {
      effectiveStatus: "sent",
      isExpired: false,
      canDecide: !requestClosed && !pastExpiry,
    }
  }
  return { effectiveStatus: "draft", isExpired: pastExpiry, canDecide: false }
}

/**
 * Allowlists ONLY customer-safe quote item fields — strictly excludes any internal
 * cost, supplier cost, margin, profit, or internal audit fields!
 */
export function normalizeCustomerQuoteItem(
  raw: Record<string, unknown>,
  fallbackCurrency: string,
  index: number,
): CustomerQuoteItemView {
  const rawBreakdown = Array.isArray(raw.breakdown) ? raw.breakdown : []
  const breakdown: Array<{ label: string; amount: number }> = []
  for (const row of rawBreakdown) {
    if (row && typeof row === "object") {
      const obj = row as Record<string, unknown>
      const label = readStr(obj.label) ?? readStr(obj.name) ?? readStr(obj.title)
      const amount = readNum(obj.amount) ?? readNum(obj.price)
      if (label && amount !== null) {
        breakdown.push({ label, amount })
      }
    }
  }

  return {
    id: readStr(raw._id) ?? readStr(raw.id) ?? `qi_${index}`,
    serviceKey: readStr(raw.serviceKey) ?? "general_inquiry",
    basePrice: readNum(raw.basePrice),
    additionalCharges: readNum(raw.additionalCharges) ?? 0,
    discount: readNum(raw.discount) ?? 0,
    finalPrice: readNum(raw.finalPrice) ?? readNum(raw.basePrice) ?? 0,
    currency: readStr(raw.currency) ?? fallbackCurrency,
    breakdown,
    note: readStr(raw.note),
    isTiered: Boolean(raw.isTiered),
    tiersCount: Array.isArray(raw.tiers) ? raw.tiers.length : 0,
  }
}

export function normalizeCustomerQuote(
  rawQuote: Record<string, unknown>,
  explicitItems?: unknown[],
  nowMs = Date.now(),
): CustomerQuoteView | null {
  const id = readStr(rawQuote._id) ?? readStr(rawQuote.id)
  if (!id) return null

  const currency = readStr(rawQuote.currency) ?? "EGP"
  const rawStatus = readStr(rawQuote.status) ?? "draft"
  const validUntil = readStr(rawQuote.validUntil)

  let request: LinkedQuoteRequestSummary | null = null
  if (rawQuote.requestId && typeof rawQuote.requestId === "object") {
    const reqObj = rawQuote.requestId as Record<string, unknown>
    const reqId = readStr(reqObj._id) ?? readStr(reqObj.id)
    if (reqId) {
      request = {
        id: reqId,
        trackingNumber: readStr(reqObj.trackingNumber) ?? readStr(rawQuote.requestNumber) ?? reqId,
        subject: readStr(reqObj.subject) ?? readStr(reqObj.trackingNumber) ?? "",
        operationType: readStr(reqObj.operationType),
        origin: readStr(reqObj.origin),
        destination: readStr(reqObj.destination),
        status: readStr(reqObj.status),
      }
    }
  } else if (typeof rawQuote.requestId === "string" && rawQuote.requestId.trim()) {
    request = {
      id: rawQuote.requestId.trim(),
      trackingNumber: readStr(rawQuote.requestNumber) ?? rawQuote.requestId.trim(),
      subject: "",
      operationType: null,
      origin: null,
      destination: null,
      status: null,
    }
  }

  const rawItems = Array.isArray(explicitItems)
    ? explicitItems
    : Array.isArray(rawQuote.items)
      ? rawQuote.items
      : []

  const items = rawItems
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item, idx) => normalizeCustomerQuoteItem(item, currency, idx))

  const eligibility = computeQuoteDecisionEligibility({
    rawStatus,
    validUntil,
    requestStatus: request?.status,
    nowMs,
  })

  return {
    id,
    revision: readNum(rawQuote.revision),
    quoteNumber: readStr(rawQuote.quoteNumber) ?? id.slice(-8).toUpperCase(),
    rawStatus,
    effectiveStatus: eligibility.effectiveStatus,
    // Always trust the exact server totalAmount — never recompute from formatted text!
    totalAmount: readNum(rawQuote.totalAmount) ?? 0,
    currency,
    validUntil,
    notes: readStr(rawQuote.notes),
    createdAt: readStr(rawQuote.createdAt) ?? new Date(nowMs).toISOString(),
    updatedAt: readStr(rawQuote.updatedAt) ?? readStr(rawQuote.createdAt) ?? new Date(nowMs).toISOString(),
    acceptedServices: Array.isArray(rawQuote.acceptedServices)
      ? rawQuote.acceptedServices.filter((s): s is string => typeof s === "string")
      : [],
    reusableAgreement: Boolean(rawQuote.reusableAgreement),
    request,
    items,
    canDecide: eligibility.canDecide,
    isExpired: eligibility.isExpired,
  }
}

export function parseQuotesListResponse(
  raw: Record<string, unknown>,
  nowMs = Date.now(),
): CustomerQuoteView[] {
  const arr = Array.isArray(raw.quotes) ? raw.quotes : []
  const list: CustomerQuoteView[] = []
  for (const row of arr) {
    if (row && typeof row === "object") {
      const q = normalizeCustomerQuote(row as Record<string, unknown>, undefined, nowMs)
      if (q) list.push(q)
    }
  }
  return list
}

export function parseQuoteDetailResponse(
  raw: Record<string, unknown>,
  nowMs = Date.now(),
): CustomerQuoteView | null {
  const qObj =
    raw.quote && typeof raw.quote === "object"
      ? (raw.quote as Record<string, unknown>)
      : null
  if (!qObj) return null
  const enriched: Record<string, unknown> =
    typeof raw.revision === "number" && qObj.revision === undefined
      ? { ...qObj, revision: raw.revision }
      : qObj
  const items = Array.isArray(raw.items) ? raw.items : undefined
  return normalizeCustomerQuote(enriched, items, nowMs)
}

/**
 * Groups quote summary totals STRICTLY by currency — NEVER adds EGP + USD together!
 */
export function summarizeQuotesByCurrency(
  quotes: readonly CustomerQuoteView[],
): CurrencyPendingSummary[] {
  const map = new Map<string, CurrencyPendingSummary>()
  for (const q of quotes) {
    const cur = q.currency || "EGP"
    const entry = map.get(cur) ?? {
      currency: cur,
      pendingCount: 0,
      pendingTotal: 0,
      totalQuotesCount: 0,
    }
    entry.totalQuotesCount += 1
    if (q.canDecide) {
      entry.pendingCount += 1
      entry.pendingTotal += q.totalAmount
    }
    map.set(cur, entry)
  }
  return [...map.values()]
}

export function filterQuotesByTab(
  quotes: readonly CustomerQuoteView[],
  tab: QuotesFilterTab,
): CustomerQuoteView[] {
  switch (tab) {
    case "pending":
      return quotes.filter((q) => q.canDecide)
    case "accepted":
      return quotes.filter(
        (q) => q.effectiveStatus === "accepted" || q.effectiveStatus === "partially_accepted",
      )
    case "closed":
      return quotes.filter(
        (q) =>
          q.effectiveStatus === "expired" ||
          q.effectiveStatus === "rejected" ||
          q.effectiveStatus === "superseded",
      )
    default:
      return [...quotes]
  }
}

/**
 * Detects whether a quote changed on the server (price, currency, items, status, or revision)
 * while the customer was reviewing it — ensures the updated version is ALWAYS displayed
 * before accepting or rejecting (MOB-020 AC #2).
 */
export function detectQuoteVersionDrift(
  previous: CustomerQuoteView,
  next: CustomerQuoteView,
): QuoteVersionDriftResult {
  const prevItemsSig = previous.items.map((i) => `${i.id}:${i.serviceKey}:${i.finalPrice}:${i.currency}`).join("|")
  const nextItemsSig = next.items.map((i) => `${i.id}:${i.serviceKey}:${i.finalPrice}:${i.currency}`).join("|")

  const priceChanged =
    previous.totalAmount !== next.totalAmount ||
    previous.currency !== next.currency ||
    prevItemsSig !== nextItemsSig
  const statusChanged = previous.effectiveStatus !== next.effectiveStatus
  const revisionChanged =
    previous.revision !== null && next.revision !== null && previous.revision !== next.revision
  const updatedChanged = previous.updatedAt !== next.updatedAt

  return {
    changed: priceChanged || statusChanged || revisionChanged || updatedChanged,
    previousTotal: previous.totalAmount,
    nextTotal: next.totalAmount,
    previousCurrency: previous.currency,
    nextCurrency: next.currency,
    previousStatus: previous.effectiveStatus,
    nextStatus: next.effectiveStatus,
    priceChanged,
    statusChanged,
  }
}

/**
 * Isolated web preview fixture with multi-item EGP quote, separate USD quote,
 * expired quote, and already-accepted quote (zero production writes!).
 */
export function createIsolatedWebPreviewQuotes(locale: "ar" | "en"): CustomerQuoteView[] {
  const ar = locale === "ar"
  const future14d = new Date(Date.now() + 14 * 86_400_000).toISOString()
  const future5d = new Date(Date.now() + 5 * 86_400_000).toISOString()
  const past4d = new Date(Date.now() - 4 * 86_400_000).toISOString()

  const rawList: Record<string, unknown>[] = [
    {
      _id: "qt_prev_0019",
      revision: 2,
      quoteNumber: "NL-QT-2026-000019",
      status: "sent",
      totalAmount: 46000,
      currency: "EGP",
      validUntil: future14d,
      notes: ar
        ? "يشمل الشحن البحري والتخليص الجمركي بميناء دمياط والنقل الداخلي حتى مخزن العميل."
        : "Includes sea freight, Damietta customs clearance, and inland haulage to warehouse.",
      createdAt: "2026-12-24T10:00:00.000Z",
      updatedAt: "2026-12-25T15:30:00.000Z",
      requestId: {
        _id: "req_prev_0041",
        trackingNumber: "NL20260041-1",
        subject: ar ? "شحن بحري وتخليص — حاوية 40 قدم قطع غيار" : "Sea freight & customs — 40ft spare parts",
        operationType: "import",
        origin: ar ? "شنغهاي" : "Shanghai",
        destination: ar ? "ميناء دمياط" : "Damietta Port",
        status: "quote_provided",
      },
      items: [
        {
          _id: "qi_1",
          serviceKey: "sea_freight",
          basePrice: 28000,
          additionalCharges: 2000,
          discount: 1000,
          finalPrice: 29000,
          currency: "EGP",
          breakdown: [
            { label: ar ? "نولون بحري 40ft HC" : "Ocean freight 40ft HC", amount: 28000 },
            { label: ar ? "رسوم بوليصة ومناولة" : "BL & handling fees", amount: 2000 },
          ],
          note: ar ? "شامل 7 أيام سماح أرضيات." : "Includes 7 free detention days.",
        },
        {
          _id: "qi_2",
          serviceKey: "customs_clearance",
          basePrice: 11500,
          additionalCharges: 0,
          discount: 0,
          finalPrice: 11500,
          currency: "EGP",
        },
        {
          _id: "qi_3",
          serviceKey: "inland_transportation",
          basePrice: 5500,
          additionalCharges: 0,
          discount: 0,
          finalPrice: 5500,
          currency: "EGP",
        },
      ],
    },
    {
      _id: "qt_prev_0020",
      revision: 1,
      quoteNumber: "NL-QT-2026-000020",
      status: "sent",
      totalAmount: 2450,
      currency: "USD",
      validUntil: future5d,
      notes: ar
        ? "عرض شحن جوي دولي بالدولار الأمريكي (عملة منفصلة لا تُجمع مع الجنيه)."
        : "International air freight quoted in USD (kept separate from EGP totals).",
      createdAt: "2026-12-25T09:00:00.000Z",
      updatedAt: "2026-12-25T09:00:00.000Z",
      requestId: {
        _id: "req_prev_0039",
        trackingNumber: "NL20260039-1",
        subject: ar ? "شحن جوي عاجل — معدات طبية" : "Express air freight — medical equipment",
        operationType: "import",
        origin: ar ? "فرانكفورت" : "Frankfurt",
        destination: ar ? "مطار القاهرة" : "Cairo Airport",
        status: "quote_provided",
      },
      items: [
        {
          _id: "qi_20_1",
          serviceKey: "air_freight",
          basePrice: 2200,
          additionalCharges: 250,
          discount: 0,
          finalPrice: 2450,
          currency: "USD",
        },
      ],
    },
    {
      _id: "qt_prev_0015",
      revision: 1,
      quoteNumber: "NL-QT-2026-000015",
      status: "sent",
      totalAmount: 19800,
      currency: "EGP",
      validUntil: past4d,
      notes: ar ? "انتهت صلاحية هذا العرض ولا يتيح القبول." : "This quote has expired and cannot be accepted.",
      createdAt: "2026-12-02T09:00:00.000Z",
      updatedAt: "2026-12-02T09:00:00.000Z",
      requestId: {
        _id: "req_prev_0031",
        trackingNumber: "NL20260031-1",
        subject: ar ? "تصدير رخام — روتردام" : "Marble export — Rotterdam",
        operationType: "export",
        origin: ar ? "السخنة" : "Sokhna",
        destination: ar ? "روتردام" : "Rotterdam",
        status: "quote_provided",
      },
      items: [
        {
          _id: "qi_15_1",
          serviceKey: "sea_freight",
          basePrice: 19800,
          additionalCharges: 0,
          discount: 0,
          finalPrice: 19800,
          currency: "EGP",
        },
      ],
    },
    {
      _id: "qt_prev_0012",
      revision: 3,
      quoteNumber: "NL-QT-2026-000012",
      status: "accepted",
      totalAmount: 34200,
      currency: "EGP",
      validUntil: future14d,
      notes: ar ? "تم اعتماد العرض وبدأ التنفيذ." : "Quote accepted and execution started.",
      createdAt: "2026-12-10T12:00:00.000Z",
      updatedAt: "2026-12-11T14:20:00.000Z",
      acceptedServices: ["land_freight", "warehousing"],
      requestId: {
        _id: "req_prev_0036",
        trackingNumber: "NL20260036-1",
        subject: ar ? "شحن بري وتخزين — العاشر من رمضان" : "Land freight & warehousing — 10th of Ramadan",
        operationType: "transit",
        origin: ar ? "دمياط" : "Damietta",
        destination: ar ? "العاشر من رمضان" : "10th of Ramadan",
        status: "completed",
      },
      items: [
        {
          _id: "qi_12_1",
          serviceKey: "land_freight",
          basePrice: 22000,
          additionalCharges: 0,
          discount: 0,
          finalPrice: 22000,
          currency: "EGP",
        },
        {
          _id: "qi_12_2",
          serviceKey: "warehousing",
          basePrice: 12200,
          additionalCharges: 0,
          discount: 0,
          finalPrice: 12200,
          currency: "EGP",
        },
      ],
    },
  ]

  return parseQuotesListResponse({ quotes: rawList })
}
