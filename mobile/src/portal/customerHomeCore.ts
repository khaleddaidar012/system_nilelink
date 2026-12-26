/**
 * MOB-014 — Customer Home Dashboard & Independent Section Loader Core
 * (Pure Node-testable Domain Logic).
 *
 * Mirrors the exact NileLink portal endpoints:
 * - `GET /api/portal/requests` -> approved `total`, active requests count, & featured active request.
 * - `GET /api/portal/quotes` -> total & pending-decision (`sent`) quotes count.
 * - `GET /api/portal/financials` -> multi-currency `metrics.byCurrency` from `portalInvoiceTotals`.
 * - `GET /api/portal/notifications` -> approved unread count & latest alert.
 *
 * Fault-isolation guarantee (`MOB-014` Acceptance Rule #2):
 * - All 4 sections settle independently (`Promise.allSettled`).
 * - When `financials` fails, tracking/requests/quotes/notifications stay 100% live and usable,
 *   and `financials` enters `status: "error"` with explicit Retry — NEVER rendering a misleading `0`!
 */

export type CustomerPortalSectionTarget =
  | "customer_home"
  | "portal_documents"
  | "portal_requests"
  | "portal_request_detail"
  | "portal_new_request"
  | "portal_quotes"
  | "portal_invoices"
  | "portal_messages"
  | "portal_notifications"
  | "portal_account"

export type DashboardSectionState<T> =
  | { status: "loading" }
  | { status: "ready"; data: T }
  | { status: "error"; message: string; retryable: boolean }

export interface FeaturedRequestSummary {
  id: string
  trackingNumber: string
  subject: string
  status: string
  origin: string | null
  destination: string | null
  activeStageAr: string | null
  activeStageEn: string | null
  completedStages: number
  totalStages: number
  progressPercent: number
  updatedAt: string
}

export interface RequestsSummaryData {
  totalRequests: number
  activeRequestsCount: number
  completedRequestsCount: number
  featuredRequest: FeaturedRequestSummary | null
  recentRequests: FeaturedRequestSummary[]
}

export interface QuotesSummaryData {
  totalQuotes: number
  pendingDecisionCount: number
  latestPendingQuoteId: string | null
  latestPendingQuoteNumber: string | null
  latestPendingAmount: number | null
  latestPendingCurrency: string | null
}

export interface CurrencyBalanceSummary {
  currency: string
  totalInvoiced: number | null
  totalPaid: number | null
  totalRemaining: number | null
  reconciliationRequired: boolean
}

export interface FinancialsSummaryData {
  invoiceCount: number
  unpaidInvoiceCount: number
  balances: CurrencyBalanceSummary[]
}

export interface NotificationsSummaryData {
  totalCount: number
  unreadCount: number
  latestTitle: string | null
  latestActionUrl: string | null
}

export interface CustomerHomeDashboardState {
  requests: DashboardSectionState<RequestsSummaryData>
  quotes: DashboardSectionState<QuotesSummaryData>
  financials: DashboardSectionState<FinancialsSummaryData>
  notifications: DashboardSectionState<NotificationsSummaryData>
  lastSyncedAtIso: string | null
}

export interface CustomerDashboardPermissions {
  canCreateRequest: boolean
  canViewFinancials: boolean
  canManageQuotes: boolean
  canUploadDocuments: boolean
}

export function getCustomerDashboardPermissions(params: {
  role: string | null | undefined
  accountStatus: string | null | undefined
}): CustomerDashboardPermissions {
  const isCustomer = params.role === "customer" || params.role === "customer_admin"
  const isActive = params.accountStatus === "active" || params.accountStatus === "warning"
  return {
    canCreateRequest: isCustomer && isActive,
    canViewFinancials: isCustomer,
    canManageQuotes: isCustomer && isActive,
    canUploadDocuments: isCustomer && params.accountStatus !== "inactive",
  }
}

export function extractCompanyInitials(companyName: string | null | undefined): string {
  const clean = (companyName ?? "").trim()
  if (!clean) return "NL"
  const words = clean.split(/\s+/).filter(Boolean)
  if (words.length >= 2) {
    return `${words[0]![0] ?? ""}${words[1]![0] ?? ""}`.toUpperCase()
  }
  return clean.slice(0, 2).toUpperCase()
}

function summarizeRequestRow(row: Record<string, unknown>): FeaturedRequestSummary {
  const services = Array.isArray(row.services) ? (row.services as Record<string, unknown>[]) : []
  let completedStages = 0
  let totalStages = 0
  let activeStageAr: string | null = null
  let activeStageEn: string | null = null

  for (const svc of services) {
    const stages = Array.isArray(svc.trackingStages)
      ? (svc.trackingStages as Record<string, unknown>[])
      : []
    for (const st of stages) {
      totalStages += 1
      if (st.status === "completed") {
        completedStages += 1
      } else if (!activeStageAr) {
        activeStageAr = typeof st.labelAr === "string" ? st.labelAr : null
        activeStageEn = typeof st.labelEn === "string" ? st.labelEn : null
      }
    }
  }

  const details =
    row.details && typeof row.details === "object"
      ? (row.details as Record<string, unknown>)
      : {}
  const firstSvcDetails =
    services[0]?.details && typeof services[0].details === "object"
      ? (services[0].details as Record<string, unknown>)
      : {}

  const origin =
    (typeof row.origin === "string" && row.origin.trim()) ||
    (typeof details.origin === "string" && details.origin.trim()) ||
    (typeof firstSvcDetails.origin === "string" && firstSvcDetails.origin.trim()) ||
    null

  const destination =
    (typeof row.destination === "string" && row.destination.trim()) ||
    (typeof details.destination === "string" && details.destination.trim()) ||
    (typeof firstSvcDetails.destination === "string" && firstSvcDetails.destination.trim()) ||
    null

  const status = String(row.status ?? "submitted")
  const progressPercent =
    totalStages > 0
      ? Math.round((completedStages / totalStages) * 100)
      : status === "completed"
        ? 100
        : status === "processing"
          ? 35
          : 15

  return {
    id: String(row._id ?? row.id ?? ""),
    trackingNumber: String(row.trackingNumber ?? "—"),
    subject: String(row.subject ?? ""),
    status,
    origin,
    destination,
    activeStageAr,
    activeStageEn,
    completedStages,
    totalStages,
    progressPercent,
    updatedAt: String(row.updatedAt ?? row.createdAt ?? new Date().toISOString()),
  }
}

export function parseRequestsSection(raw: Record<string, unknown>): RequestsSummaryData {
  const rows = Array.isArray(raw.requests)
    ? (raw.requests as Record<string, unknown>[])
    : []
  const summarized = rows.map(summarizeRequestRow).filter((r) => Boolean(r.id))
  // Always prefer server-provided `total` rather than page-1 slice length!
  const totalRequests =
    typeof raw.total === "number" && Number.isFinite(raw.total)
      ? Math.max(raw.total, summarized.length)
      : summarized.length

  const closedStatuses = new Set(["completed", "cancelled"])
  const activeList = summarized.filter((r) => !closedStatuses.has(r.status))
  const completedRequestsCount = summarized.filter((r) => r.status === "completed").length

  const featuredRequest =
    activeList.find((r) => r.status === "processing") ??
    activeList[0] ??
    summarized[0] ??
    null

  return {
    totalRequests,
    activeRequestsCount:
      typeof raw.activeTotal === "number" && Number.isFinite(raw.activeTotal)
        ? raw.activeTotal
        : activeList.length,
    completedRequestsCount,
    featuredRequest,
    recentRequests: summarized.slice(0, 4),
  }
}

export function parseQuotesSection(raw: Record<string, unknown>): QuotesSummaryData {
  const rows = Array.isArray(raw.quotes) ? (raw.quotes as Record<string, unknown>[]) : []
  const totalQuotes =
    typeof raw.total === "number" && Number.isFinite(raw.total)
      ? Math.max(raw.total, rows.length)
      : rows.length
  const pending = rows.filter((q) => q.status === "sent")
  const latestPending = pending[0] ?? null
  return {
    totalQuotes,
    pendingDecisionCount: pending.length,
    latestPendingQuoteId: latestPending ? String(latestPending._id ?? latestPending.id ?? "") : null,
    latestPendingQuoteNumber:
      latestPending && typeof latestPending.quoteNumber === "string"
        ? latestPending.quoteNumber
        : null,
    latestPendingAmount:
      latestPending && typeof latestPending.totalAmount === "number"
        ? latestPending.totalAmount
        : null,
    latestPendingCurrency:
      latestPending && typeof latestPending.currency === "string"
        ? latestPending.currency
        : null,
  }
}

export function parseFinancialsSection(raw: Record<string, unknown>): FinancialsSummaryData {
  const invoices = Array.isArray(raw.invoices)
    ? (raw.invoices as Record<string, unknown>[])
    : []
  const invoiceCount =
    typeof raw.total === "number" && Number.isFinite(raw.total)
      ? Math.max(raw.total, invoices.length)
      : invoices.length

  const unpaidInvoiceCount = invoices.filter((inv) => {
    const status = String(inv.status ?? "")
    const rem = Number(inv.remainingAmount ?? 0)
    return status !== "cancelled" && status !== "draft" && status !== "paid" && rem > 0
  }).length

  const metrics =
    raw.metrics && typeof raw.metrics === "object"
      ? (raw.metrics as Record<string, unknown>)
      : {}
  const byCurrency =
    metrics.byCurrency && typeof metrics.byCurrency === "object"
      ? (metrics.byCurrency as Record<string, Record<string, unknown>>)
      : null

  const balances: CurrencyBalanceSummary[] = []
  if (byCurrency && Object.keys(byCurrency).length > 0) {
    for (const [currency, group] of Object.entries(byCurrency)) {
      balances.push({
        currency,
        totalInvoiced:
          typeof group.totalInvoicesValue === "number" ? group.totalInvoicesValue : null,
        totalPaid: typeof group.totalPaid === "number" ? group.totalPaid : null,
        totalRemaining: typeof group.totalRemaining === "number" ? group.totalRemaining : null,
        reconciliationRequired: Boolean(group.reconciliationRequired),
      })
    }
  } else if (typeof metrics.totalRemaining === "number") {
    balances.push({
      currency: "EGP",
      totalInvoiced:
        typeof metrics.totalInvoicesValue === "number" ? metrics.totalInvoicesValue : 0,
      totalPaid: typeof metrics.totalPaid === "number" ? metrics.totalPaid : 0,
      totalRemaining: metrics.totalRemaining,
      reconciliationRequired: false,
    })
  }

  return {
    invoiceCount,
    unpaidInvoiceCount,
    balances,
  }
}

export function parseNotificationsSection(raw: Record<string, unknown>): NotificationsSummaryData {
  const list = Array.isArray(raw.notifications)
    ? (raw.notifications as Record<string, unknown>[])
    : []
  const totalCount =
    typeof raw.total === "number" && Number.isFinite(raw.total)
      ? Math.max(raw.total, list.length)
      : list.length
  const unreadFromServer =
    typeof raw.unreadCount === "number" && Number.isFinite(raw.unreadCount)
      ? raw.unreadCount
      : list.filter((n) => n.isRead !== true).length

  const firstUnread = list.find((n) => n.isRead !== true) ?? list[0] ?? null
  return {
    totalCount,
    unreadCount: unreadFromServer,
    latestTitle: firstUnread && typeof firstUnread.title === "string" ? firstUnread.title : null,
    latestActionUrl:
      firstUnread && typeof firstUnread.actionUrl === "string" ? firstUnread.actionUrl : null,
  }
}

export interface CustomerHomeDataFetchers {
  fetchRequests: () => Promise<Record<string, unknown>>
  fetchQuotes: () => Promise<Record<string, unknown>>
  fetchFinancials: () => Promise<Record<string, unknown>>
  fetchNotifications: () => Promise<Record<string, unknown>>
}

/**
 * Fetches all 4 Customer Home sections independently so a failure in any single endpoint
 * (such as Financials returning 500 or timing out) NEVER breaks Tracking/Requests, Quotes,
 * or Notifications, and NEVER fabricates a misleading `0` balance!
 */
export async function loadCustomerHomeDashboard(
  fetchers: CustomerHomeDataFetchers,
): Promise<CustomerHomeDashboardState> {
  const [reqRes, quoteRes, finRes, notifRes] = await Promise.allSettled([
    fetchers.fetchRequests(),
    fetchers.fetchQuotes(),
    fetchers.fetchFinancials(),
    fetchers.fetchNotifications(),
  ])

  const toError = (reason: unknown): { status: "error"; message: string; retryable: boolean } => ({
    status: "error",
    message: reason instanceof Error ? reason.message : "Section unavailable",
    retryable: true,
  })

  return {
    requests:
      reqRes.status === "fulfilled"
        ? { status: "ready", data: parseRequestsSection(reqRes.value) }
        : toError(reqRes.reason),
    quotes:
      quoteRes.status === "fulfilled"
        ? { status: "ready", data: parseQuotesSection(quoteRes.value) }
        : toError(quoteRes.reason),
    financials:
      finRes.status === "fulfilled"
        ? { status: "ready", data: parseFinancialsSection(finRes.value) }
        : toError(finRes.reason),
    notifications:
      notifRes.status === "fulfilled"
        ? { status: "ready", data: parseNotificationsSection(notifRes.value) }
        : toError(notifRes.reason),
    lastSyncedAtIso: new Date().toISOString(),
  }
}

export function formatUnreadBadge(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return null
  return count > 9 ? "9+" : String(count)
}

/** Isolated local browser preview fixture matching Figma `Home` (`Zanaty Company`). */
export function createIsolatedWebPreviewCustomerHome(options: {
  simulateFinancialsError?: boolean
} = {}): CustomerHomeDashboardState {
  return {
    requests: {
      status: "ready",
      data: {
        totalRequests: 14,
        activeRequestsCount: 4,
        completedRequestsCount: 10,
        featuredRequest: {
          id: "req_preview_0246",
          trackingNumber: "NL-20261107-0246",
          subject: "2x40HC Food & Agriculture Export",
          status: "processing",
          origin: "Damietta Port",
          destination: "Rotterdam Port",
          activeStageAr: "تحميل على السفينة",
          activeStageEn: "Loaded onto vessel",
          completedStages: 4,
          totalStages: 6,
          progressPercent: 67,
          updatedAt: "2026-12-26T14:15:00.000Z",
        },
        recentRequests: [
          {
            id: "req_preview_0246",
            trackingNumber: "NL-20261107-0246",
            subject: "2x40HC Food & Agriculture Export",
            status: "processing",
            origin: "Damietta Port",
            destination: "Rotterdam Port",
            activeStageAr: "تحميل على السفينة",
            activeStageEn: "Loaded onto vessel",
            completedStages: 4,
            totalStages: 6,
            progressPercent: 67,
            updatedAt: "2026-12-26T14:15:00.000Z",
          },
          {
            id: "req_preview_0241",
            trackingNumber: "NL-20261104-0241",
            subject: "Air Express Spare Parts",
            status: "quote_provided",
            origin: "Cairo Airport",
            destination: "Riyadh",
            activeStageAr: "بانتظار مراجعة عرض السعر",
            activeStageEn: "Awaiting quote decision",
            completedStages: 1,
            totalStages: 4,
            progressPercent: 25,
            updatedAt: "2026-12-25T11:30:00.000Z",
          },
        ],
      },
    },
    quotes: {
      status: "ready",
      data: {
        totalQuotes: 6,
        pendingDecisionCount: 2,
        latestPendingQuoteId: "qt_preview_010",
        latestPendingQuoteNumber: "NL-QT-2026-000010",
        latestPendingAmount: 46000,
        latestPendingCurrency: "EGP",
      },
    },
    financials: options.simulateFinancialsError
      ? {
          status: "error",
          message: "Financial service temporarily unavailable",
          retryable: true,
        }
      : {
          status: "ready",
          data: {
            invoiceCount: 8,
            unpaidInvoiceCount: 2,
            balances: [
              {
                currency: "EGP",
                totalInvoiced: 184000,
                totalPaid: 138000,
                totalRemaining: 46000,
                reconciliationRequired: false,
              },
            ],
          },
        },
    notifications: {
      status: "ready",
      data: {
        totalCount: 19,
        unreadCount: 11,
        latestTitle: "عرض سعر جديد جاهز للمراجعة · NL-QT-2026-000010",
        latestActionUrl: "/portal/quotes",
      },
    },
    lastSyncedAtIso: "2026-12-26T14:20:00.000Z",
  }
}
