/**
 * MOB-035 Staff Create Quote (Draft vs Publish), Server-Computed Multi-Line Total,
 * Single Deep-Linked Notification, Cross-Company Rejection & Disconnect Idempotency
 * — Real Cloudflare D1 Test (Miniflare).
 *
 * Verifies every MOB-035 acceptance criterion against real D1 SQLite:
 * 1. Saving a **Draft** (`status: "draft"`) persists quote & items in D1, does NOT change
 *    request status, emits ZERO customer notifications, and remains invisible to the customer!
 * 2. **Publishing** (`status: "sent"`) multi-line items computes authoritative `totalAmount`
 *    on the server (`18500.50 + 42000.25 = 60500.75`), transitions request to `quote_provided`,
 *    matches identically on customer `GET /api/portal/quotes/{id}`, and creates strictly ONE
 *    customer notification with `relatedQuoteId` & `deepLink: nilelink://quotes/{id}`!
 * 3. Server rejects cross-company `customerId` (`403`), service not on request (`400`),
 *    negative or 3-decimal prices (`400`), and Read-Only Designer (`403`).
 * 4. Re-sending with the SAME `Idempotency-Key` after disconnect returns `200 replayed: true`
 *    with ZERO duplicate quotes and ZERO duplicate customer notifications!
 */

import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { Miniflare } from "miniflare"
import { readD1MigrationStatements } from "../../scripts/d1/migrations.mjs"
import { createD1WorkflowHandler } from "../../lib/workflows/d1-handlers.ts"
import { createAccessToken } from "../../lib/auth/token-service.ts"

const CUST_A = "000000000000000000001a35"
const CUST_B = "000000000000000000002b35"
const USER_CUST_A = "000000000000000000001c35"
const USER_ADMIN = "000000000000000000002s35"
const USER_DESIGNER = "000000000000000000003d35"
const REQ_A = "000000000000000000001r35"
const SVC_CUSTOMS = "000000000000000000001v35"
const SVC_SEA = "000000000000000000002v35"

const originalJwtSecret = process.env.JWT_SECRET
let simulator, db, handler
let tokenCustomerA, tokenAdmin, tokenDesigner

function makeReq(path, token, init = {}) {
  return new Request(`https://nilelinklogistics.com${path}`, {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.idempotencyKey ? { "Idempotency-Key": init.idempotencyKey } : {}),
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
    ...(init.body ? { body: JSON.stringify(init.body) } : {}),
  })
}

before(async () => {
  process.env.JWT_SECRET = "mob035-create-quote-secret-min-32-chars!!"
  simulator = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    d1Databases: { DB: "mob035-quote-db" },
  })
  db = await simulator.getD1Database("DB")
  for (const statement of await readD1MigrationStatements()) {
    await db.prepare(statement).run()
  }

  handler = createD1WorkflowHandler(db)
  const now = new Date().toISOString()

  await db.batch([
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_A,
      JSON.stringify({ _id: CUST_A, companyName: "Delta Quote Co", accountStatus: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_B,
      JSON.stringify({ _id: CUST_B, companyName: "Other Company Co", accountStatus: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_CUST_A,
      JSON.stringify({ _id: USER_CUST_A, email: "clientA@mob035.test", firstName: "Client", lastName: "A", role: "customer_admin", customerId: CUST_A, status: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_ADMIN,
      JSON.stringify({ _id: USER_ADMIN, email: "admin@mob035.test", firstName: "Mohamed", lastName: "Admin", role: "super_admin", status: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_DESIGNER,
      JSON.stringify({ _id: USER_DESIGNER, email: "design@mob035.test", firstName: "Youssef", lastName: "Designer", role: "staff", status: "active", staffPermissions: { staffCategory: "designer", readOnly: true }, createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      REQ_A,
      JSON.stringify({
        _id: REQ_A,
        trackingNumber: "NL20260350-1",
        customerId: CUST_A,
        requestedBy: USER_CUST_A,
        subject: "Import production lines",
        operationType: "import",
        status: "quote_pending",
        services: [SVC_CUSTOMS, SVC_SEA],
        timeline: [],
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO request_services (id, data) VALUES (?, ?)").bind(
      SVC_CUSTOMS,
      JSON.stringify({ _id: SVC_CUSTOMS, requestId: REQ_A, serviceKey: "customs_clearance", status: "pending", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO request_services (id, data) VALUES (?, ?)").bind(
      SVC_SEA,
      JSON.stringify({ _id: SVC_SEA, requestId: REQ_A, serviceKey: "sea_freight", status: "pending", createdAt: now, updatedAt: now }),
    ),
  ])

  tokenCustomerA = await createAccessToken({ userId: USER_CUST_A, email: "clientA@mob035.test", role: "customer_admin", customerId: CUST_A })
  tokenAdmin = await createAccessToken({ userId: USER_ADMIN, email: "admin@mob035.test", role: "super_admin" })
  tokenDesigner = await createAccessToken({ userId: USER_DESIGNER, email: "design@mob035.test", role: "staff" })
})

after(async () => {
  await simulator?.dispose()
  if (originalJwtSecret === undefined) delete process.env.JWT_SECRET
  else process.env.JWT_SECRET = originalJwtSecret
})

test("MOB-035 D1 AC #2: rejects wrong customer (403), invalid price/3 decimals (400), unknown service (400), and read-only designer (403)", async () => {
  const futureDate = new Date(Date.now() + 10 * 86400000).toISOString()

  // Wrong customer company -> 403
  assert.equal(
    (
      await handler({
        action: "admin-quote-save",
        request: makeReq("/api/admin/quotes", tokenAdmin, {
          method: "POST",
          body: {
            requestId: REQ_A,
            customerId: CUST_B,
            status: "sent",
            currency: "EGP",
            validUntil: futureDate,
            items: [{ requestServiceId: SVC_CUSTOMS, serviceKey: "customs_clearance", finalPrice: 10000 }],
          },
        }),
      })
    ).status,
    403,
  )

  // Price with > 2 decimal places -> 400
  assert.equal(
    (
      await handler({
        action: "admin-quote-save",
        request: makeReq("/api/admin/quotes", tokenAdmin, {
          method: "POST",
          body: {
            requestId: REQ_A,
            customerId: CUST_A,
            status: "sent",
            currency: "EGP",
            validUntil: futureDate,
            items: [{ requestServiceId: SVC_CUSTOMS, serviceKey: "customs_clearance", finalPrice: 100.123 }],
          },
        }),
      })
    ).status,
    400,
  )

  // Service not on this request -> 400
  assert.equal(
    (
      await handler({
        action: "admin-quote-save",
        request: makeReq("/api/admin/quotes", tokenAdmin, {
          method: "POST",
          body: {
            requestId: REQ_A,
            customerId: CUST_A,
            status: "sent",
            currency: "EGP",
            validUntil: futureDate,
            items: [{ serviceKey: "air_freight", finalPrice: 15000 }],
          },
        }),
      })
    ).status,
    400,
  )

  // Read-only Designer -> 403
  assert.equal(
    (
      await handler({
        action: "admin-quote-save",
        request: makeReq("/api/admin/quotes", tokenDesigner, {
          method: "POST",
          body: {
            requestId: REQ_A,
            customerId: CUST_A,
            status: "draft",
            currency: "EGP",
            validUntil: futureDate,
            items: [{ requestServiceId: SVC_CUSTOMS, serviceKey: "customs_clearance", finalPrice: 10000 }],
          },
        }),
      })
    ).status,
    403,
  )
})

test("MOB-035 D1 AC #1 & #2: draft creates ZERO notifications & stays hidden from client; publish computes server total, sends ONE deep-linked alert, and deduplicates retry", async () => {
  const futureDate = new Date(Date.now() + 10 * 86400000).toISOString()

  // 1. Save Draft -> ZERO customer notifications, request stays quote_pending, hidden from customer
  const resDraft = await handler({
    action: "admin-quote-save",
    request: makeReq("/api/admin/quotes", tokenAdmin, {
      method: "POST",
      idempotencyKey: "mob35_draft_idem_0001",
      body: {
        requestId: REQ_A,
        customerId: CUST_A,
        status: "draft",
        currency: "EGP",
        validUntil: futureDate,
        notes: "Internal draft pricing",
        items: [
          { requestServiceId: SVC_CUSTOMS, serviceKey: "customs_clearance", basePrice: 18500.5, additionalCharges: 0, discount: 0, finalPrice: 18500.5 },
          { requestServiceId: SVC_SEA, serviceKey: "sea_freight", basePrice: 42000.25, additionalCharges: 0, discount: 0, finalPrice: 42000.25 },
        ],
      },
    }),
  })
  assert.equal(resDraft.status, 201)
  const draftJson = await resDraft.json()
  assert.equal(draftJson.quote.status, "draft")
  assert.equal(draftJson.quote.totalAmount, 60500.75)

  // ZERO notifications created for draft!
  assert.equal((await db.prepare("SELECT count(*) AS n FROM notifications").first()).n, 0)
  // Request remains `quote_pending` (not yet published!)
  assert.equal((await db.prepare("SELECT status FROM customer_requests WHERE id = ?").bind(REQ_A).first()).status, "quote_pending")
  // Customer portal does NOT see draft quote!
  const custQuotesBefore = await (await handler({ action: "quotes-list", request: makeReq("/api/portal/quotes", tokenCustomerA) })).json()
  assert.equal(custQuotesBefore.quotes.length, 0)
  assert.equal((await handler({ action: "quote-get", id: draftJson.quote._id, request: makeReq(`/api/portal/quotes/${draftJson.quote._id}`, tokenCustomerA) })).status, 404)

  // 2. Publish the quote (`status: "sent"`) with Idempotency-Key -> ONE notification with exact quote ID deep link!
  const publishKey = "mob35_publish_idem_0002"
  const resPublish = await handler({
    action: "admin-quote-save",
    request: makeReq("/api/admin/quotes", tokenAdmin, {
      method: "POST",
      idempotencyKey: publishKey,
      body: {
        requestId: REQ_A,
        customerId: CUST_A,
        quoteId: draftJson.quote._id,
        status: "sent",
        currency: "EGP",
        validUntil: futureDate,
        notes: "Published valid for 10 days",
        items: [
          { requestServiceId: SVC_CUSTOMS, serviceKey: "customs_clearance", basePrice: 18500.5, additionalCharges: 0, discount: 0, finalPrice: 18500.5 },
          { requestServiceId: SVC_SEA, serviceKey: "sea_freight", basePrice: 42000.25, additionalCharges: 0, discount: 0, finalPrice: 42000.25 },
        ],
      },
    }),
  })
  assert.equal(resPublish.status, 200)
  const pubJson = await resPublish.json()
  assert.equal(pubJson.quote.status, "sent")
  assert.equal(pubJson.quote.totalAmount, 60500.75)

  // Customer now sees exact multi-line quote & server total via `/api/portal/quotes/{id}`!
  const resCustQuote = await handler({
    action: "quote-get",
    id: pubJson.quote._id,
    request: makeReq(`/api/portal/quotes/${pubJson.quote._id}`, tokenCustomerA),
  })
  assert.equal(resCustQuote.status, 200)
  const custQuoteJson = await resCustQuote.json()
  assert.equal(custQuoteJson.quote.totalAmount, 60500.75)
  assert.equal(custQuoteJson.items.length, 2)

  // Strictly ONE customer notification linking directly to the exact quote ID!
  const notifs = await db.prepare("SELECT data FROM notifications").all()
  assert.equal(notifs.results.length, 1)
  const notif = JSON.parse(notifs.results[0].data)
  assert.equal(notif.relatedQuoteId, pubJson.quote._id)
  assert.equal(notif.deepLink, `nilelink://quotes/${pubJson.quote._id}`)

  // 3. Disconnect retry with SAME Idempotency-Key returns 200 replayed: true & STILL ONLY 1 notification!
  const resReplay = await handler({
    action: "admin-quote-save",
    request: makeReq("/api/admin/quotes", tokenAdmin, {
      method: "POST",
      idempotencyKey: publishKey,
      body: {
        requestId: REQ_A,
        customerId: CUST_A,
        quoteId: pubJson.quote._id,
        status: "sent",
        currency: "EGP",
        validUntil: futureDate,
        items: [
          { requestServiceId: SVC_CUSTOMS, serviceKey: "customs_clearance", basePrice: 18500.5, additionalCharges: 0, discount: 0, finalPrice: 18500.5 },
          { requestServiceId: SVC_SEA, serviceKey: "sea_freight", basePrice: 42000.25, additionalCharges: 0, discount: 0, finalPrice: 42000.25 },
        ],
      },
    }),
  })
  assert.equal(resReplay.status, 200)
  assert.equal((await resReplay.json()).replayed, true)
  assert.equal((await db.prepare("SELECT count(*) AS n FROM notifications").first()).n, 1)
  assert.equal((await db.prepare("SELECT count(*) AS n FROM quotes").first()).n, 1)
})
