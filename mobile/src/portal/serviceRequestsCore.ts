/**
 * MOB-017 — Service Requests List, Server-Side Filtering, Draft/Applied Separation,
 * Anti-Stale-Search Guard & Scroll/Filter Preservation Core.
 *
 * Pure TypeScript domain module (zero React Native dependency -> fast deterministic tests):
 * - Separates unapplied `draftFilters` (inside the Filters Sheet) from `appliedFilters`.
 * - Tracks `LatestRequestGuard` monotonic sequence IDs + `AbortController` so an older
 *   slow search response can NEVER overwrite results from a newer search/filter request.
 * - Strictly distinguishes `empty_account` (`accountTotal === 0` with no filters) from
 *   `no_filter_matches` (`filtered === 0` while filters/search are active or account has data).
 * - Preserves filters, search query, items, and `scrollY` across navigating into a request
 *   detail view and returning back, and restores the full list on Reset.
 */

export type RequestStatusFilter =
  | "all"
  | "active"
  | "submitted"
  | "document_required"
  | "document_under_review"
  | "quote_pending"
  | "quote_provided"
  | "quote_accepted"
  | "processing"
  | "completed"
  | "cancelled"

export type RequestOperationFilter = "all" | "import" | "export" | "transit"

export type RequestServiceFilter =
  | "all"
  | "sea_freight"
  | "air_freight"
  | "land_freight"
  | "customs_clearance"
  | "warehousing"
  | "inland_transportation"

export interface ServiceRequestsFilterState {
  status: RequestStatusFilter
  operationType: RequestOperationFilter
  serviceKey: RequestServiceFilter
}

export const DEFAULT_REQUESTS_FILTERS: ServiceRequestsFilterState = {
  status: "all",
  operationType: "all",
  serviceKey: "all",
}

export interface PortalRequestListItem {
  id: string
  trackingNumber: string
  subject: string
  description: string
  status: string
  operationType: string
  priority: string
  origin: string | null
  destination: string | null
  serviceKeys: string[]
  progressPercent: number
  currentStageAr: string | null
  currentStageEn: string | null
  createdAt: string
  updatedAt: string
}

export interface PortalRequestsQueryResult {
  requests: PortalRequestListItem[]
  total: number
  accountTotal: number
  page: number
  limit: number
  pages: number
}

export interface PreservedRequestsViewSnapshot {
  searchQuery: string
  appliedFilters: ServiceRequestsFilterState
  scrollY: number
  selectedRequestId: string | null
}

export const INITIAL_PRESERVED_REQUESTS_SNAPSHOT: PreservedRequestsViewSnapshot = {
  searchQuery: "",
  appliedFilters: { ...DEFAULT_REQUESTS_FILTERS },
  scrollY: 0,
  selectedRequestId: null,
}

export type RequestsEmptyClassification = "has_results" | "empty_account" | "no_filter_matches"

export function countActiveFilters(filters: ServiceRequestsFilterState): number {
  let count = 0
  if (filters.status !== "all") count += 1
  if (filters.operationType !== "all") count += 1
  if (filters.serviceKey !== "all") count += 1
  return count
}

export function hasAnyActiveFilterOrSearch(
  filters: ServiceRequestsFilterState,
  searchQuery: string,
): boolean {
  return countActiveFilters(filters) > 0 || searchQuery.trim().length > 0
}

export function areFiltersEqual(
  a: ServiceRequestsFilterState,
  b: ServiceRequestsFilterState,
): boolean {
  return (
    a.status === b.status &&
    a.operationType === b.operationType &&
    a.serviceKey === b.serviceKey
  )
}

/**
 * Strictly separates empty account (never created any request) from zero matches
 * caused by active search text or filters (MOB-017 acceptance criterion #2).
 */
export function classifyEmptyRequestsState(params: {
  itemsCount: number
  accountTotal: number
  filters: ServiceRequestsFilterState
  searchQuery: string
}): RequestsEmptyClassification {
  if (params.itemsCount > 0) return "has_results"
  if (params.accountTotal === 0 && !hasAnyActiveFilterOrSearch(params.filters, params.searchQuery)) {
    return "empty_account"
  }
  return "no_filter_matches"
}

function readString(v: unknown): string | null {
  return typeof v === "string" && v.trim().length > 0 ? v.trim() : null
}

function computeProgressFromServices(rawServices: unknown[], status: string): {
  progressPercent: number
  currentStageAr: string | null
  currentStageEn: string | null
} {
  if (status === "completed") {
    return { progressPercent: 100, currentStageAr: "مكتمل", currentStageEn: "Completed" }
  }
  if (status === "cancelled") {
    return { progressPercent: 0, currentStageAr: "ملغي", currentStageEn: "Cancelled" }
  }
  let totalStages = 0
  let completedStages = 0
  let activeAr: string | null = null
  let activeEn: string | null = null

  for (const svc of rawServices) {
    if (!svc || typeof svc !== "object") continue
    const stages = Array.isArray((svc as Record<string, unknown>).trackingStages)
      ? ((svc as Record<string, unknown>).trackingStages as Array<Record<string, unknown>>)
      : []
    for (const st of stages) {
      totalStages += 1
      if (st.status === "completed") completedStages += 1
      else if (!activeAr && (st.status === "in_progress" || st.status === "active" || st.status === "pending")) {
        activeAr = readString(st.labelAr)
        activeEn = readString(st.labelEn)
      }
    }
  }

  if (totalStages > 0) {
    return {
      progressPercent: Math.round((completedStages / totalStages) * 100),
      currentStageAr: activeAr,
      currentStageEn: activeEn,
    }
  }

  const fallbackByStatus: Record<string, { pct: number; ar: string; en: string }> = {
    submitted: { pct: 15, ar: "تم استلام الطلب", en: "Request submitted" },
    document_required: { pct: 25, ar: "بانتظار استكمال المستندات", en: "Documents required" },
    document_under_review: { pct: 35, ar: "مراجعة المستندات", en: "Reviewing documents" },
    quote_pending: { pct: 45, ar: "جارٍ إعداد عرض السعر", en: "Preparing quote" },
    quote_provided: { pct: 55, ar: "عرض السعر جاهز لقرارك", en: "Quote ready for decision" },
    quote_accepted: { pct: 65, ar: "تم اعتماد عرض السعر", en: "Quote accepted" },
    processing: { pct: 75, ar: "قيد التنفيذ والتشغيل", en: "In execution" },
  }
  const fb = fallbackByStatus[status] ?? { pct: 20, ar: "قيد المتابعة", en: "In progress" }
  return { progressPercent: fb.pct, currentStageAr: fb.ar, currentStageEn: fb.en }
}

export function normalizePortalRequestItem(raw: Record<string, unknown>): PortalRequestListItem | null {
  const id = readString(raw._id) ?? readString(raw.id)
  if (!id) return null
  const status = readString(raw.status) ?? "submitted"
  const rawServices = Array.isArray(raw.services) ? raw.services : []
  const serviceKeys: string[] = []
  for (const svc of rawServices) {
    if (svc && typeof svc === "object") {
      const key = readString((svc as Record<string, unknown>).serviceKey)
      if (key && !serviceKeys.includes(key)) serviceKeys.push(key)
    } else if (typeof svc === "string" && svc.trim()) {
      if (!serviceKeys.includes(svc.trim())) serviceKeys.push(svc.trim())
    }
  }
  const progress = computeProgressFromServices(rawServices, status)
  const details = (raw.details && typeof raw.details === "object" ? raw.details : {}) as Record<string, unknown>

  return {
    id,
    trackingNumber: readString(raw.trackingNumber) ?? id.slice(-8).toUpperCase(),
    subject: readString(raw.subject) ?? "Service request",
    description: readString(raw.description) ?? "",
    status,
    operationType: readString(raw.operationType) ?? "none",
    priority: readString(raw.priority) ?? "medium",
    origin: readString(raw.origin) ?? readString(details.origin),
    destination: readString(raw.destination) ?? readString(details.destination),
    serviceKeys,
    progressPercent: progress.progressPercent,
    currentStageAr: progress.currentStageAr,
    currentStageEn: progress.currentStageEn,
    createdAt: readString(raw.createdAt) ?? new Date().toISOString(),
    updatedAt: readString(raw.updatedAt) ?? readString(raw.createdAt) ?? new Date().toISOString(),
  }
}

export function parsePortalRequestsResponse(raw: Record<string, unknown>): PortalRequestsQueryResult {
  const list = Array.isArray(raw.requests) ? raw.requests : []
  const normalized: PortalRequestListItem[] = []
  for (const row of list) {
    if (row && typeof row === "object") {
      const item = normalizePortalRequestItem(row as Record<string, unknown>)
      if (item) normalized.push(item)
    }
  }
  const total = typeof raw.total === "number" ? raw.total : normalized.length
  const accountTotal = typeof raw.accountTotal === "number" ? raw.accountTotal : total
  const page = typeof raw.page === "number" ? raw.page : 1
  const limit = typeof raw.limit === "number" ? raw.limit : 20
  const pages = typeof raw.pages === "number" ? raw.pages : Math.max(1, Math.ceil(total / Math.max(1, limit)))
  return { requests: normalized, total, accountTotal, page, limit, pages }
}

/**
 * MOB-017 Anti-Stale-Search Guard:
 * Assigns a monotonic token to each outgoing query and aborts the previous in-flight
 * controller. Even if an older network promise resolves out-of-order, `isLatest(seq)`
 * returns `false` so stale results NEVER overwrite the newest query!
 */
export class LatestRequestGuard {
  private seq = 0
  private activeController: AbortController | null = null

  begin(): { seq: number; signal: AbortSignal } {
    this.activeController?.abort()
    this.seq += 1
    this.activeController = new AbortController()
    return { seq: this.seq, signal: this.activeController.signal }
  }

  isLatest(seq: number): boolean {
    return seq === this.seq
  }

  abortAll(): void {
    this.seq += 1
    this.activeController?.abort()
    this.activeController = null
  }
}

/**
 * Applies the exact same filter rules locally ONLY for isolated web preview fixtures.
 * Native/production builds always pass these exact parameters to `GET /api/portal/requests`!
 */
export function filterRequestsPreviewLocally(
  allItems: readonly PortalRequestListItem[],
  filters: ServiceRequestsFilterState,
  searchQuery: string,
): PortalRequestsQueryResult {
  const q = searchQuery.trim().toLowerCase()
  const filtered = allItems.filter((item) => {
    if (filters.status !== "all") {
      if (filters.status === "active") {
        if (item.status === "completed" || item.status === "cancelled") return false
      } else if (item.status !== filters.status) {
        return false
      }
    }
    if (filters.operationType !== "all" && item.operationType !== filters.operationType) {
      return false
    }
    if (filters.serviceKey !== "all" && !item.serviceKeys.includes(filters.serviceKey)) {
      return false
    }
    if (q) {
      const hay = `${item.trackingNumber} ${item.subject} ${item.description} ${item.origin ?? ""} ${item.destination ?? ""}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })

  return {
    requests: filtered,
    total: filtered.length,
    accountTotal: allItems.length,
    page: 1,
    limit: 20,
    pages: 1,
  }
}

export function createIsolatedWebPreviewRequests(
  locale: "ar" | "en",
  emptyAccount = false,
): PortalRequestListItem[] {
  if (emptyAccount) return []
  const ar = locale === "ar"
  return [
    {
      id: "req_prev_0041",
      trackingNumber: "NL20260041-1",
      subject: ar ? "شحن بحري وتخليص جمركي — حاوية 40 قدم قطع غيار" : "Sea freight & customs — 40ft spare parts container",
      description: ar ? "استيراد عبر ميناء دمياط مع النقل الداخلي للقاهرة." : "Import via Damietta port with inland haulage to Cairo.",
      status: "processing",
      operationType: "import",
      priority: "high",
      origin: ar ? "شنغهاي" : "Shanghai",
      destination: ar ? "ميناء دمياط" : "Damietta Port",
      serviceKeys: ["sea_freight", "customs_clearance", "inland_transportation"],
      progressPercent: 78,
      currentStageAr: "اكتمل التخليص الجمركي — جارٍ التسليم",
      currentStageEn: "Customs cleared — delivery in progress",
      createdAt: "2026-12-22T09:30:00.000Z",
      updatedAt: "2026-12-26T14:00:00.000Z",
    },
    {
      id: "req_prev_0040",
      trackingNumber: "NL20260040-1",
      subject: ar ? "تصدير شحنة مواد غذائية مبرّدة — جدة" : "Chilled food export shipment — Jeddah",
      description: ar ? "عرض السعر جاهز للاعتماد قبل حجز الفراغ البحري." : "Quote ready for approval ahead of vessel booking.",
      status: "quote_provided",
      operationType: "export",
      priority: "urgent",
      origin: ar ? "الإسكندرية" : "Alexandria",
      destination: ar ? "ميناء جدة" : "Jeddah Port",
      serviceKeys: ["sea_freight", "customs_clearance"],
      progressPercent: 55,
      currentStageAr: "عرض السعر جاهز لقرارك",
      currentStageEn: "Quote ready for your decision",
      createdAt: "2026-12-20T11:15:00.000Z",
      updatedAt: "2026-12-25T16:40:00.000Z",
    },
    {
      id: "req_prev_0039",
      trackingNumber: "NL20260039-1",
      subject: ar ? "شحن جوي عاجل — معدات طبية دقيقة" : "Express air freight — precision medical equipment",
      description: ar ? "مطلوب إرفاق رقم التسجيل المسبق UCR والفاتورة التجارية." : "UCR registration number and commercial invoice required.",
      status: "document_required",
      operationType: "import",
      priority: "urgent",
      origin: ar ? "فرانكفورت" : "Frankfurt",
      destination: ar ? "مطار القاهرة" : "Cairo Airport",
      serviceKeys: ["air_freight", "customs_clearance"],
      progressPercent: 25,
      currentStageAr: "بانتظار استكمال المستندات (UCR)",
      currentStageEn: "Awaiting required documents (UCR)",
      createdAt: "2026-12-18T08:00:00.000Z",
      updatedAt: "2026-12-24T10:12:00.000Z",
    },
    {
      id: "req_prev_0036",
      trackingNumber: "NL20260036-1",
      subject: ar ? "شحن بري وتخزين — شحنة مستلزمات تعبئة" : "Land freight & warehousing — packaging supplies",
      description: ar ? "تم التسليم والإغلاق النهائي بنجاح." : "Delivered and closed successfully.",
      status: "completed",
      operationType: "transit",
      priority: "medium",
      origin: ar ? "دمياط" : "Damietta",
      destination: ar ? "العاشر من رمضان" : "10th of Ramadan",
      serviceKeys: ["land_freight", "warehousing"],
      progressPercent: 100,
      currentStageAr: "مكتمل وتم التسليم",
      currentStageEn: "Completed & delivered",
      createdAt: "2026-12-05T13:20:00.000Z",
      updatedAt: "2026-12-14T17:00:00.000Z",
    },
    {
      id: "req_prev_0031",
      trackingNumber: "NL20260031-1",
      subject: ar ? "استفسار تسعير تصدير رخام — روتردام" : "Marble export quotation — Rotterdam",
      description: ar ? "تم الإلغاء بناءً على طلب العميل." : "Cancelled per customer request.",
      status: "cancelled",
      operationType: "export",
      priority: "low",
      origin: ar ? "السخنة" : "Sokhna Port",
      destination: ar ? "روتردام" : "Rotterdam",
      serviceKeys: ["sea_freight"],
      progressPercent: 0,
      currentStageAr: "ملغي",
      currentStageEn: "Cancelled",
      createdAt: "2026-11-28T10:00:00.000Z",
      updatedAt: "2026-12-01T09:10:00.000Z",
    },
  ]
}
