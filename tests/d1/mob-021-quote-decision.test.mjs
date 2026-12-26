/**
 * MOB-021 Quote Accept (Full & Partial), Decline, Web Execution Parity,
 * 409 Concurrent Web-Decided-First Guard & Mid-Sheet Expiration Guard —
 * Real Cloudflare D1 Test (Miniflare).
 */

import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { Miniflare } from "miniflare"
import { readD1MigrationStatements } from "../../scripts/d1/migrations.mjs"
import { createD1WorkflowHandler } from "../../lib/workflows/d1-handlers.ts"
import { ACCESS_COOKIE_NAME, createAccessToken } from "../../lib/auth/token-service.ts"
import { parseQuoteDetailResponse, parseQuotesListResponse } from "../../mobile/src/portal/quotesCore.ts"
import {
  buildQuoteAcceptPayload,
  buildQuoteDeclinePayload,
  parseQuoteDecisionResponse,
} from "../../mobile/src/portal/quoteDecisionCore.ts"

const CUST_A = "000000000000000000000a21"
const USER_A = "000000000000000000000c21"

// Scenario 1: Partial Acceptance (2 of 3 services accepted -> only 2 shown on web & mobile request!)
const REQ_PARTIAL = "000000000000000000001021"
const SVC_SEA = "000000000000000000001121"
const SVC_CUST = "000000000000000000001221"
const SVC_INLAND = "000000000000000000001321"
const QT_PARTIAL = "000000000000000000002021"
const QI_SEA = "000000000000000000003021"
const QI_CUST = "000000000000000000003121"
const QI_INLAND = "000000000000000000003221"

// Scenario 2: Decline quote -> request returns to quote_pending, quote shows rejected
const REQ_DECLINE = "000000000000000000001421"
const SVC_DEC_AIR = "000000000000000000001521"
const QT_DECLINE = "000000000000000000002121"
const QI_DEC_AIR = "000000000000000000003321"

// Scenario 3: Quote expires while customer has the decision sheet open -> 409!
const REQ_EXPIRING = "000000000000000000001621"
const SVC_EXP_SEA = "000000000000000000001721"
const QT_EXPIRING = "000000000000000000002221"
const QI_EXP_SEA = "000000000000000000003421"

const originalJwtSecret = process.env.JWT_SECRET
let simulator, db, cookieA

before(async () => {
  process.env.JWT_SECRET = "mob021-test-secret-key-min-32-chars-0001"
  simulator = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    d1Databases: { DB: "mob021-quote-decision-db" },
  })
  db = await simulator.getD1Database("DB")
  for (const statement of await readD1MigrationStatements()) {
    await db.prepare(statement).run()
  }

  const now = new Date().toISOString()
  await db.batch([
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_A,
      JSON.stringify({ _id: CUST_A, companyName: "Alpha Decision Co", accountStatus: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_A,
      JSON.stringify({ _id: USER_A, email: "alpha@mob021.test", firstName: "Alpha", lastName: "Admin", role: "customer_admin", customerId: CUST_A, status: "active", createdAt: now, updatedAt: now }),
    ),

    // Scenario 1 records (3 services)
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      REQ_PARTIAL,
      JSON.stringify({
        _id: REQ_PARTIAL,
        customerId: CUST_A,
        trackingNumber: "NL20260021-1",
        subject: "Partial Accept Shipment",
        operationType: "import",
        status: "quote_provided",
        services: [SVC_SEA, SVC_CUST, SVC_INLAND],
        timeline: [],
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO request_services (id, data) VALUES (?, ?)").bind(
      SVC_SEA,
      JSON.stringify({ _id: SVC_SEA, requestId: REQ_PARTIAL, serviceKey: "sea_freight", status: "pending", timeline: [] }),
    ),
    db.prepare("INSERT INTO request_services (id, data) VALUES (?, ?)").bind(
      SVC_CUST,
      JSON.stringify({ _id: SVC_CUST, requestId: REQ_PARTIAL, serviceKey: "customs_clearance", status: "pending", timeline: [] }),
    ),
    db.prepare("INSERT INTO request_services (id, data) VALUES (?, ?)").bind(
      SVC_INLAND,
      JSON.stringify({ _id: SVC_INLAND, requestId: REQ_PARTIAL, serviceKey: "inland_transportation", status: "pending", timeline: [] }),
    ),
    db.prepare("INSERT INTO quotes (id, data) VALUES (?, ?)").bind(
      QT_PARTIAL,
      JSON.stringify({
        _id: QT_PARTIAL,
        requestId: REQ_PARTIAL,
        customerId: CUST_A,
        quoteNumber: "NL-QT-2026-000101",
        status: "sent",
        totalAmount: 46000,
        currency: "EGP",
        validUntil: "2029-01-01T00:00:00.000Z",
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO quote_items (id, data) VALUES (?, ?)").bind(
      QI_SEA,
      JSON.stringify({ _id: QI_SEA, quoteId: QT_PARTIAL, requestServiceId: SVC_SEA, serviceKey: "sea_freight", basePrice: 29000, finalPrice: 29000, currency: "EGP" }),
    ),
    db.prepare("INSERT INTO quote_items (id, data) VALUES (?, ?)").bind(
      QI_CUST,
      JSON.stringify({ _id: QI_CUST, quoteId: QT_PARTIAL, requestServiceId: SVC_CUST, serviceKey: "customs_clearance", basePrice: 11500, finalPrice: 11500, currency: "EGP" }),
    ),
    db.prepare("INSERT INTO quote_items (id, data) VALUES (?, ?)").bind(
      QI_INLAND,
      JSON.stringify({ _id: QI_INLAND, quoteId: QT_PARTIAL, requestServiceId: SVC_INLAND, serviceKey: "inland_transportation", basePrice: 5500, finalPrice: 5500, currency: "EGP" }),
    ),

    // Scenario 2 records (Decline)
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      REQ_DECLINE,
      JSON.stringify({
        _id: REQ_DECLINE,
        customerId: CUST_A,
        trackingNumber: "NL20260021-2",
        subject: "Air Freight Quote to Decline",
        operationType: "import",
        status: "quote_provided",
        services: [SVC_DEC_AIR],
        timeline: [],
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO request_services (id, data) VALUES (?, ?)").bind(
      SVC_DEC_AIR,
      JSON.stringify({ _id: SVC_DEC_AIR, requestId: REQ_DECLINE, serviceKey: "air_freight", status: "pending", timeline: [] }),
    ),
    db.prepare("INSERT INTO quotes (id, data) VALUES (?, ?)").bind(
      QT_DECLINE,
      JSON.stringify({
        _id: QT_DECLINE,
        requestId: REQ_DECLINE,
        customerId: CUST_A,
        quoteNumber: "NL-QT-2026-000102",
        status: "sent",
        totalAmount: 2450,
        currency: "USD",
        validUntil: "2029-01-01T00:00:00.000Z",
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO quote_items (id, data) VALUES (?, ?)").bind(
      QI_DEC_AIR,
      JSON.stringify({ _id: QI_DEC_AIR, quoteId: QT_DECLINE, requestServiceId: SVC_DEC_AIR, serviceKey: "air_freight", basePrice: 2450, finalPrice: 2450, currency: "USD" }),
    ),

    // Scenario 3 records (Expiring mid-sheet)
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      REQ_EXPIRING,
      JSON.stringify({
        _id: REQ_EXPIRING,
        customerId: CUST_A,
        trackingNumber: "NL20260021-3",
        subject: "Quote Expiring Mid-Sheet",
        operationType: "import",
        status: "quote_provided",
        services: [SVC_EXP_SEA],
        timeline: [],
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO request_services (id, data) VALUES (?, ?)").bind(
      SVC_EXP_SEA,
      JSON.stringify({ _id: SVC_EXP_SEA, requestId: REQ_EXPIRING, serviceKey: "sea_freight", status: "pending", timeline: [] }),
    ),
    db.prepare("INSERT INTO quotes (id, data) VALUES (?, ?)").bind(
      QT_EXPIRING,
      JSON.stringify({
        _id: QT_EXPIRING,
        requestId: REQ_EXPIRING,
        customerId: CUST_A,
        quoteNumber: "NL-QT-2026-000103",
        status: "sent",
        totalAmount: 18000,
        currency: "EGP",
        validUntil: "2029-01-01T00:00:00.000Z",
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO quote_items (id, data) VALUES (?, ?)").bind(
      QI_EXP_SEA,
      JSON.stringify({ _id: QI_EXP_SEA, quoteId: QT_EXPIRING, requestServiceId: SVC_EXP_SEA, serviceKey: "sea_freight", basePrice: 18000, finalPrice: 18000, currency: "EGP" }),
    ),
  ])

  const tokenA = await createAccessToken({
    userId: USER_A,
    email: "alpha@mob021.test",
    role: "customer_admin",
    customerId: CUST_A,
    firstName: "Alpha",
    lastName: "Admin",
  })
  cookieA = `${ACCESS_COOKIE_NAME}=${tokenA}`
})

after(async () => {
  process.env.JWT_SECRET = originalJwtSecret
  if (simulator) await simulator.dispose()
})

test("MOB-021 D1: partial acceptance activates ONLY accepted services on web/mobile, decline updates quote list, web-decided-first returns 409, and mid-sheet expiration returns 409", async () => {
  const workflow = createD1WorkflowHandler(db)

  const postAction = (quoteId, payload) =>
    workflow({
      action: "quote-action",
      id: quoteId,
      request: new Request(`https://nilelinklogistics.com/api/portal/quotes/${quoteId}/action`, {
        method: "POST",
        headers: {
          cookie: cookieA,
          "content-type": "application/json",
        },
        body: JSON.stringify(payload),
      }),
    })

  // 1. Load Quote 1 via quote-get, then submit PARTIAL acceptance (sea_freight + customs_clearance ONLY)
  const get1 = await workflow({
    action: "quote-get",
    id: QT_PARTIAL,
    request: new Request(`https://nilelinklogistics.com/api/portal/quotes/${QT_PARTIAL}`, {
      method: "GET",
      headers: { cookie: cookieA },
    }),
  })
  assert.equal(get1.status, 200)
  const quote1 = parseQuoteDetailResponse(await get1.json())
  assert.ok(quote1)
  assert.equal(quote1.canDecide, true)

  const partialPayload = buildQuoteAcceptPayload({
    quote: quote1,
    selectedServiceKeys: ["sea_freight", "customs_clearance"],
    message: "Proceed with sea freight and customs only",
  })
  const acceptRes = await postAction(QT_PARTIAL, partialPayload)
  assert.equal(acceptRes.status, 200)
  const acceptJson = await acceptRes.json()
  const parsedAccept = parseQuoteDecisionResponse(acceptJson, quote1, "accept")
  assert.ok(parsedAccept)
  assert.equal(parsedAccept.quoteStatus, "partially_accepted")
  assert.equal(parsedAccept.acceptedAmount, 40500)
  assert.deepEqual(parsedAccept.acceptedServices.sort(), ["customs_clearance", "sea_freight"])
  assert.deepEqual(parsedAccept.rejectedServices, ["inland_transportation"])
  assert.equal(parsedAccept.requestId, REQ_PARTIAL)

  // Verify web & mobile request view shows ONLY the 2 accepted services (unselected inland_transportation is cancelled!)
  const reqListRes = await workflow({
    action: "requests-list",
    request: new Request("https://nilelinklogistics.com/api/portal/requests", {
      method: "GET",
      headers: { cookie: cookieA },
    }),
  })
  assert.equal(reqListRes.status, 200)
  const reqListJson = await reqListRes.json()
  const acceptedReq = reqListJson.requests.find((r) => r._id === REQ_PARTIAL)
  assert.ok(acceptedReq)
  assert.equal(acceptedReq.status, "quote_accepted")
  assert.deepEqual(
    acceptedReq.services.map((s) => s.serviceKey).sort(),
    ["customs_clearance", "sea_freight"],
  )
  assert.equal(
    acceptedReq.services.some((s) => s.serviceKey === "inland_transportation"),
    false,
  )

  // 2. Concurrent Web-Decided-First Guard: a second decision on QT_PARTIAL MUST return 409!
  const secondDecisionRes = await postAction(QT_PARTIAL, { action: "reject", message: "Too late" })
  assert.equal(secondDecisionRes.status, 409)

  // 3. Decline Quote 2 with reason message -> quote becomes rejected, request returns to quote_pending, list reflects it!
  const declinePayload = buildQuoteDeclinePayload({
    reasonPresetKey: "price",
    customMessage: "Target budget is 2,100 USD",
    locale: "en",
  })
  const declineRes = await postAction(QT_DECLINE, declinePayload)
  assert.equal(declineRes.status, 200)
  const declineJson = await declineRes.json()
  assert.equal(declineJson.quote.status, "rejected")
  assert.equal(declineJson.requestStatus, "quote_pending")

  const quotesListRes = await workflow({
    action: "quotes-list",
    request: new Request("https://nilelinklogistics.com/api/portal/quotes", {
      method: "GET",
      headers: { cookie: cookieA },
    }),
  })
  assert.equal(quotesListRes.status, 200)
  const parsedQuotes = parseQuotesListResponse(await quotesListRes.json())
  const declinedInList = parsedQuotes.find((q) => q.id === QT_DECLINE)
  assert.equal(declinedInList?.effectiveStatus, "rejected")
  assert.equal(declinedInList?.canDecide, false)

  // 4. Mid-Sheet Expiration Guard: Quote 3 is open & valid, then validUntil expires on server right before user taps Confirm -> 409!
  await db
    .prepare("UPDATE quotes SET data = json_set(data, '$.validUntil', '2022-01-01T00:00:00.000Z') WHERE id = ?")
    .bind(QT_EXPIRING)
    .run()

  const expiredSubmitRes = await postAction(QT_EXPIRING, {
    action: "accept",
    acceptedServices: ["sea_freight"],
  })
  assert.equal(expiredSubmitRes.status, 409)

  // Confirm Quote 3 & its request were NOT mutated after 409
  const verifyExpQuote = await workflow({
    action: "quote-get",
    id: QT_EXPIRING,
    request: new Request(`https://nilelinklogistics.com/api/portal/quotes/${QT_EXPIRING}`, {
      method: "GET",
      headers: { cookie: cookieA },
    }),
  })
  assert.equal(verifyExpQuote.status, 200)
  const parsedExpQuote = parseQuoteDetailResponse(await verifyExpQuote.json())
  assert.equal(parsedExpQuote?.effectiveStatus, "expired")
  assert.equal(parsedExpQuote?.canDecide, false)
})
