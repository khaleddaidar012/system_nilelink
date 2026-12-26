import assert from "node:assert/strict"
import { test } from "node:test"
import {
  formatUnreadBadge,
  getCustomerDashboardPermissions,
  loadCustomerHomeDashboard,
  parseFinancialsSection,
  parseRequestsSection,
} from "../src/portal/customerHomeCore.ts"

test("MOB-014: uses approved server totals (not page-1 length) and respects role/status permissions", async () => {
  // Server says total=27 even though page 1 returned only 2 rows!
  const reqSummary = parseRequestsSection({
    total: 27,
    requests: [
      { _id: "r1", trackingNumber: "NL-1", status: "processing", subject: "Sea", services: [] },
      { _id: "r2", trackingNumber: "NL-2", status: "completed", subject: "Air", services: [] },
    ],
  })
  assert.equal(reqSummary.totalRequests, 27)
  assert.equal(reqSummary.featuredRequest?.id, "r1")

  // Multi-currency balances stay separated by currency (never summed across currencies)
  const fin = parseFinancialsSection({
    invoices: [
      { _id: "i1", status: "sent", remainingAmount: 5000, currency: "EGP" },
      { _id: "i2", status: "sent", remainingAmount: 1200, currency: "USD" },
    ],
    metrics: {
      byCurrency: {
        EGP: { totalInvoicesValue: 10000, totalPaid: 5000, totalRemaining: 5000 },
        USD: { totalInvoicesValue: 1200, totalPaid: 0, totalRemaining: 1200 },
      },
    },
  })
  assert.equal(fin.balances.length, 2)
  assert.equal(fin.unpaidInvoiceCount, 2)

  // Permissions respect accountStatus
  assert.equal(
    getCustomerDashboardPermissions({ role: "customer_admin", accountStatus: "active" }).canCreateRequest,
    true,
  )
  assert.equal(
    getCustomerDashboardPermissions({ role: "customer_admin", accountStatus: "inactive" }).canCreateRequest,
    false,
  )
  assert.equal(formatUnreadBadge(0), null)
  assert.equal(formatUnreadBadge(7), "7")
  assert.equal(formatUnreadBadge(14), "9+")
})

test("MOB-014: when Financials fails, Tracking/Requests, Quotes, and Notifications remain live and Financials shows error instead of misleading 0", async () => {
  const state = await loadCustomerHomeDashboard({
    fetchRequests: async () => ({
      total: 5,
      requests: [
        {
          _id: "req_live_1",
          trackingNumber: "NL20260001-1",
          status: "processing",
          subject: "Export container",
          services: [
            {
              serviceKey: "sea_freight",
              trackingStages: [
                { stageKey: "received", labelAr: "استلام", labelEn: "Received", status: "completed" },
                { stageKey: "loaded", labelAr: "تحميل", labelEn: "Loaded", status: "in_progress" },
              ],
            },
          ],
        },
      ],
    }),
    fetchQuotes: async () => ({
      quotes: [{ _id: "qt_1", status: "sent", quoteNumber: "NL-QT-2026-000001", totalAmount: 25000, currency: "EGP" }],
    }),
    fetchFinancials: async () => {
      throw new Error("503 Financials upstream timeout")
    },
    fetchNotifications: async () => ({
      total: 12,
      unreadCount: 3,
      notifications: [{ _id: "n1", title: "Quote ready", isRead: false }],
    }),
  })

  // Financials is explicitly `error` with retryable=true (NEVER `ready` with 0!)
  assert.equal(state.financials.status, "error")
  assert.equal(state.financials.retryable, true)

  // Tracking / Requests, Quotes, and Notifications remain 100% live and accurate!
  assert.equal(state.requests.status, "ready")
  assert.equal(state.requests.data.totalRequests, 5)
  assert.equal(state.requests.data.featuredRequest?.trackingNumber, "NL20260001-1")
  assert.equal(state.requests.data.featuredRequest?.progressPercent, 50)

  assert.equal(state.quotes.status, "ready")
  assert.equal(state.quotes.data.pendingDecisionCount, 1)

  assert.equal(state.notifications.status, "ready")
  assert.equal(state.notifications.data.unreadCount, 3)
  assert.equal(state.notifications.data.totalCount, 12)
})
