/**
 * MOB-020 Quotes List & Detail Parity, Internal Cost Stripping, Expired Quote Guard,
 * Live Price Update Detection & Cross-Company Protection —
 * Real Cloudflare D1 Test (Miniflare).
 */

import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { Miniflare } from "miniflare"
import { readD1MigrationStatements } from "../../scripts/d1/migrations.mjs"
import { createD1WorkflowHandler } from "../../lib/workflows/d1-handlers.ts"
import { ACCESS_COOKIE_NAME, createAccessToken } from "../../lib/auth/token-service.ts"
import {
  detectQuoteVersionDrift,
  parseQuoteDetailResponse,
  parseQuotesListResponse,
  summarizeQuotesByCurrency,
} from "../../mobile/src/portal/quotesCore.ts"

const CUST_A = "000000000000000000000a20"
const CUST_B = "000000000000000000000b20"
const USER_A = "000000000000000000000c20"

const REQ_A1 = "000000000000000000001020"
const REQ_A2 = "000000000000000000001120"
const REQ_B1 = "000000000000000000001920"

const QT_A_EGP = "000000000000000000002020"
const QT_A_USD = "000000000000000000002120"
const QT_A_EXP = "000000000000000000002220"
const QT_B_SEC = "000000000000000000002920"

const QI_1 = "000000000000000000003020"
const QI_2 = "000000000000000000003120"
const QI_USD = "000000000000000000003220"

const originalJwtSecret = process.env.JWT_SECRET
let simulator, db, cookieA

before(async () => {
  process.env.JWT_SECRET = "mob020-test-secret-key-min-32-chars-0001"
  simulator = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    d1Databases: { DB: "mob020-quotes-db" },
  })
  db = await simulator.getD1Database("DB")
  for (const statement of await readD1MigrationStatements()) {
    await db.prepare(statement).run()
  }

  const now = new Date().toISOString()
  await db.batch([
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_A,
      JSON.stringify({ _id: CUST_A, companyName: "Alpha Quotes Co", accountStatus: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_B,
      JSON.stringify({ _id: CUST_B, companyName: "Beta Private Co", accountStatus: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_A,
      JSON.stringify({ _id: USER_A, email: "alpha@mob020.test", firstName: "Alpha", lastName: "Admin", role: "customer_admin", customerId: CUST_A, status: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      REQ_A1,
      JSON.stringify({ _id: REQ_A1, customerId: CUST_A, trackingNumber: "NL20260020-1", subject: "Multi-item Import", operationType: "import", status: "quote_provided", services: [], createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      REQ_A2,
      JSON.stringify({ _id: REQ_A2, customerId: CUST_A, trackingNumber: "NL20260021-1", subject: "Air USD Import", operationType: "import", status: "quote_provided", services: [], createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      REQ_B1,
      JSON.stringify({ _id: REQ_B1, customerId: CUST_B, trackingNumber: "NL20269920-1", subject: "Beta Secret", operationType: "export", status: "quote_provided", services: [], createdAt: now, updatedAt: now }),
    ),
    // Multi-item EGP quote WITH internal cost fields on D1 row that MUST be stripped by customerQuote/customerQuoteItem!
    db.prepare("INSERT INTO quotes (id, data) VALUES (?, ?)").bind(
      QT_A_EGP,
      JSON.stringify({
        _id: QT_A_EGP,
        requestId: REQ_A1,
        customerId: CUST_A,
        quoteNumber: "NL-QT-2026-000020",
        status: "sent",
        totalAmount: 46000,
        currency: "EGP",
        validUntil: "2029-01-01T00:00:00.000Z",
        internalCost: 25000,
        createdBy: "secret_staff_01",
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO quote_items (id, data) VALUES (?, ?)").bind(
      QI_1,
      JSON.stringify({ _id: QI_1, quoteId: QT_A_EGP, serviceKey: "sea_freight", basePrice: 30000, additionalCharges: 0, discount: 0, finalPrice: 30000, currency: "EGP", supplierCost: 19000, auditTrail: ["internal"] }),
    ),
    db.prepare("INSERT INTO quote_items (id, data) VALUES (?, ?)").bind(
      QI_2,
      JSON.stringify({ _id: QI_2, quoteId: QT_A_EGP, serviceKey: "customs_clearance", basePrice: 16000, additionalCharges: 0, discount: 0, finalPrice: 16000, currency: "EGP", internalMargin: 9999 }),
    ),
    // Separate USD quote
    db.prepare("INSERT INTO quotes (id, data) VALUES (?, ?)").bind(
      QT_A_USD,
      JSON.stringify({ _id: QT_A_USD, requestId: REQ_A2, customerId: CUST_A, quoteNumber: "NL-QT-2026-000021", status: "sent", totalAmount: 2450, currency: "USD", validUntil: "2029-01-01T00:00:00.000Z", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO quote_items (id, data) VALUES (?, ?)").bind(
      QI_USD,
      JSON.stringify({ _id: QI_USD, quoteId: QT_A_USD, serviceKey: "air_freight", basePrice: 2450, finalPrice: 2450, currency: "USD" }),
    ),
    // Expired quote
    db.prepare("INSERT INTO quotes (id, data) VALUES (?, ?)").bind(
      QT_A_EXP,
      JSON.stringify({ _id: QT_A_EXP, requestId: REQ_A1, customerId: CUST_A, quoteNumber: "NL-QT-2026-000015", status: "sent", totalAmount: 19000, currency: "EGP", validUntil: "2022-01-01T00:00:00.000Z", createdAt: now, updatedAt: now }),
    ),
    // Company B's private quote
    db.prepare("INSERT INTO quotes (id, data) VALUES (?, ?)").bind(
      QT_B_SEC,
      JSON.stringify({ _id: QT_B_SEC, requestId: REQ_B1, customerId: CUST_B, quoteNumber: "NL-QT-2026-000099", status: "sent", totalAmount: 777000, currency: "USD", validUntil: "2029-01-01T00:00:00.000Z", createdAt: now, updatedAt: now }),
    ),
  ])

  const tokenA = await createAccessToken({ userId: USER_A, email: "alpha@mob020.test", role: "customer_admin", customerId: CUST_A, firstName: "Alpha", lastName: "Admin" })
  cookieA = `${ACCESS_COOKIE_NAME}=${tokenA}`
})

after(async () => {
  process.env.JWT_SECRET = originalJwtSecret
  if (simulator) await simulator.dispose()
})

test("MOB-020 D1: exact multi-item total & currency parity, zero internal cost leaks, expired guard, live price update detection, and Company B blocked (403)", async () => {
  const workflow = createD1WorkflowHandler(db)

  // 1. Quotes List returns ONLY Company A's quotes, separates EGP & USD, and marks expired quote non-decidable
  const listRes = await workflow({
    action: "quotes-list",
    request: new Request("https://nilelinklogistics.com/api/portal/quotes", {
      method: "GET",
      headers: { cookie: cookieA },
    }),
  })
  assert.equal(listRes.status, 200)
  const listJson = await listRes.json()
  assert.equal(JSON.stringify(listJson).includes("supplierCost"), false)
  assert.equal(JSON.stringify(listJson).includes("internalCost"), false)
  assert.equal(JSON.stringify(listJson).includes("secret_staff_01"), false)

  const quotes = parseQuotesListResponse(listJson)
  assert.equal(quotes.length, 3)
  assert.equal(quotes.some((q) => q.id === QT_B_SEC), false)

  const expired = quotes.find((q) => q.id === QT_A_EXP)
  assert.equal(expired?.effectiveStatus, "expired")
  assert.equal(expired?.canDecide, false)

  const byCur = summarizeQuotesByCurrency(quotes)
  assert.equal(byCur.find((c) => c.currency === "EGP")?.pendingTotal, 46000)
  assert.equal(byCur.find((c) => c.currency === "USD")?.pendingTotal, 2450)

  // 2. Quote Details by ID matches exact multi-item total & currency
  const getQuote = async (id) => {
    const res = await workflow({
      action: "quote-get",
      id,
      request: new Request(`https://nilelinklogistics.com/api/portal/quotes/${id}`, {
        method: "GET",
        headers: { cookie: cookieA },
      }),
    })
    return res
  }

  const detailRes1 = await getQuote(QT_A_EGP)
  assert.equal(detailRes1.status, 200)
  const detailRaw1 = await detailRes1.json()
  assert.equal(JSON.stringify(detailRaw1).includes("supplierCost"), false)
  assert.equal(JSON.stringify(detailRaw1).includes("internalMargin"), false)

  const beforeView = parseQuoteDetailResponse(detailRaw1)
  assert.ok(beforeView)
  assert.equal(beforeView.totalAmount, 46000)
  assert.equal(beforeView.currency, "EGP")
  assert.equal(beforeView.items.length, 2)
  assert.equal(beforeView.request?.trackingNumber, "NL20260020-1")

  // 3. Price changes on D1 while customer is viewing -> re-fetch detects drift BEFORE decision!
  await db
    .prepare("UPDATE quotes SET data = json_set(data, '$.totalAmount', 49500, '$.updatedAt', ?), revision = revision + 1 WHERE id = ?")
    .bind("2026-12-26T20:15:00.000Z", QT_A_EGP)
    .run()

  const detailRes2 = await getQuote(QT_A_EGP)
  assert.equal(detailRes2.status, 200)
  const afterView = parseQuoteDetailResponse(await detailRes2.json())
  assert.ok(afterView)
  assert.equal(afterView.totalAmount, 49500)

  const drift = detectQuoteVersionDrift(beforeView, afterView)
  assert.equal(drift.changed, true)
  assert.equal(drift.priceChanged, true)
  assert.equal(drift.previousTotal, 46000)
  assert.equal(drift.nextTotal, 49500)

  // 4. Company A trying to open Company B's quote -> strictly blocked (403/404 anti-enumeration)!
  const foreignRes = await getQuote(QT_B_SEC)
  assert.ok(foreignRes.status === 403 || foreignRes.status === 404)
})
