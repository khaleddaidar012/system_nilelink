/**
 * MOB-014 Customer Home Dashboard — Real Cloudflare D1 Tenant Parity Test.
 *
 * Verifies against Miniflare D1 + real `createD1WorkflowHandler`:
 * - Counts & financial balances returned to `loadCustomerHomeDashboard` match Company A's
 *   exact portal records (`requests`, `quotes`, `financials`, `notifications`) and strictly
 *   exclude Company B's requests, quotes, invoices, and notifications.
 */

import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { Miniflare } from "miniflare"
import { readD1MigrationStatements } from "../../scripts/d1/migrations.mjs"
import { createD1WorkflowHandler } from "../../lib/workflows/d1-handlers.ts"
import { ACCESS_COOKIE_NAME, createAccessToken } from "../../lib/auth/token-service.ts"
import { loadCustomerHomeDashboard } from "../../mobile/src/portal/customerHomeCore.ts"

const CUST_A = "000000000000000000000a14"
const CUST_B = "000000000000000000000b14"
const USER_A = "000000000000000000000c14"
const REQ_A = "000000000000000000000d14"
const REQ_B = "000000000000000000000d15"
const SVC_A = "000000000000000000000e14"
const QT_A = "000000000000000000000f14"
const QT_B = "000000000000000000000f15"
const INV_A = "000000000000000000001014"
const INV_B = "000000000000000000001015"
const NOTIF_A = "000000000000000000001114"
const NOTIF_B = "000000000000000000001115"

const originalJwtSecret = process.env.JWT_SECRET
let simulator, db, cookieA

before(async () => {
  process.env.JWT_SECRET = "mob014-test-secret-key-min-32-chars-0001"
  simulator = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    d1Databases: { DB: "mob014-customer-home-db" },
  })
  db = await simulator.getD1Database("DB")
  for (const statement of await readD1MigrationStatements()) {
    await db.prepare(statement).run()
  }

  const now = new Date().toISOString()
  await db.batch([
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_A,
      JSON.stringify({ _id: CUST_A, companyName: "Company Alpha", accountStatus: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_B,
      JSON.stringify({ _id: CUST_B, companyName: "Company Beta", accountStatus: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_A,
      JSON.stringify({
        _id: USER_A,
        email: "alpha@mob014.test",
        firstName: "Moaz",
        lastName: "Alpha",
        role: "customer_admin",
        customerId: CUST_A,
        status: "active",
        emailVerified: true,
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      REQ_A,
      JSON.stringify({
        _id: REQ_A,
        customerId: CUST_A,
        requestedBy: USER_A,
        trackingNumber: "NL20260014-1",
        subject: "Alpha Export",
        status: "processing",
        services: [SVC_A],
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      REQ_B,
      JSON.stringify({
        _id: REQ_B,
        customerId: CUST_B,
        trackingNumber: "NL20260099-1",
        subject: "Beta Secret Shipment",
        status: "processing",
        services: [],
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO request_services (id, data) VALUES (?, ?)").bind(
      SVC_A,
      JSON.stringify({
        _id: SVC_A,
        requestId: REQ_A,
        serviceKey: "sea_freight",
        status: "active",
        trackingStages: [{ stageKey: "received", labelAr: "استلام", labelEn: "Received", status: "completed" }],
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO quotes (id, data) VALUES (?, ?)").bind(
      QT_A,
      JSON.stringify({
        _id: QT_A,
        requestId: REQ_A,
        customerId: CUST_A,
        quoteNumber: "NL-QT-2026-000014",
        status: "sent",
        totalAmount: 46000,
        currency: "EGP",
        validUntil: "2027-01-01T00:00:00.000Z",
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO quotes (id, data) VALUES (?, ?)").bind(
      QT_B,
      JSON.stringify({
        _id: QT_B,
        requestId: REQ_B,
        customerId: CUST_B,
        quoteNumber: "NL-QT-2026-000099",
        status: "sent",
        totalAmount: 999999,
        currency: "USD",
        validUntil: "2027-01-01T00:00:00.000Z",
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO invoices (id, data) VALUES (?, ?)").bind(
      INV_A,
      JSON.stringify({
        _id: INV_A,
        customerId: CUST_A,
        invoiceNumber: "INV-2026-014",
        token: "tok-inv-mob014-alpha",
        status: "sent",
        currency: "EGP",
        totalAmount: 50000,
        paidAmount: 20000,
        remainingAmount: 30000,
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO invoices (id, data) VALUES (?, ?)").bind(
      INV_B,
      JSON.stringify({
        _id: INV_B,
        customerId: CUST_B,
        invoiceNumber: "INV-2026-099",
        token: "tok-inv-mob014-beta",
        status: "sent",
        currency: "USD",
        totalAmount: 80000,
        paidAmount: 0,
        remainingAmount: 80000,
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO notifications (id, data) VALUES (?, ?)").bind(
      NOTIF_A,
      JSON.stringify({
        _id: NOTIF_A,
        recipientCustomerId: CUST_A,
        recipientUserId: USER_A,
        targetAudience: "customer",
        title: "Alpha Quote Ready",
        message: "Review NL-QT-2026-000014",
        isRead: false,
        readBy: [],
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO notifications (id, data) VALUES (?, ?)").bind(
      NOTIF_B,
      JSON.stringify({
        _id: NOTIF_B,
        recipientCustomerId: CUST_B,
        targetAudience: "customer",
        title: "Beta Private Alert",
        message: "Secret Beta alert",
        isRead: false,
        readBy: [],
        createdAt: now,
        updatedAt: now,
      }),
    ),
  ])

  const token = await createAccessToken({
    userId: USER_A,
    email: "alpha@mob014.test",
    role: "customer_admin",
    customerId: CUST_A,
    firstName: "Moaz",
    lastName: "Alpha",
  })
  cookieA = `${ACCESS_COOKIE_NAME}=${token}`
})

after(async () => {
  process.env.JWT_SECRET = originalJwtSecret
  if (simulator) await simulator.dispose()
})

test("MOB-014 D1: Customer Home loads exact company-scoped totals across requests, quotes, financials, and notifications", async () => {
  const workflow = createD1WorkflowHandler(db)
  const callPortal = async (action, path) => {
    const res = await workflow({
      action,
      request: new Request(`https://nilelinklogistics.com${path}`, {
        method: "GET",
        headers: { cookie: cookieA },
      }),
    })
    assert.equal(res.status, 200)
    return res.json()
  }

  const state = await loadCustomerHomeDashboard({
    fetchRequests: () => callPortal("requests-list", "/api/portal/requests"),
    fetchQuotes: () => callPortal("quotes-list", "/api/portal/quotes"),
    fetchFinancials: () => callPortal("portal-financials", "/api/portal/financials"),
    fetchNotifications: () => callPortal("notifications-list", "/api/portal/notifications"),
  })

  // Exact Company A parity — ZERO Company B data!
  assert.equal(state.requests.status, "ready")
  assert.equal(state.requests.data.totalRequests, 1)
  assert.equal(state.requests.data.featuredRequest?.trackingNumber, "NL20260014-1")

  assert.equal(state.quotes.status, "ready")
  assert.equal(state.quotes.data.totalQuotes, 1)
  assert.equal(state.quotes.data.pendingDecisionCount, 1)
  assert.equal(state.quotes.data.latestPendingQuoteNumber, "NL-QT-2026-000014")

  assert.equal(state.financials.status, "ready")
  assert.equal(state.financials.data.invoiceCount, 1)
  assert.equal(state.financials.data.balances.length, 1)
  assert.equal(state.financials.data.balances[0].currency, "EGP")
  assert.equal(state.financials.data.balances[0].totalRemaining, 30000)

  assert.equal(state.notifications.status, "ready")
  assert.equal(state.notifications.data.unreadCount, 1)
  assert.equal(state.notifications.data.latestTitle, "Alpha Quote Ready")
})
