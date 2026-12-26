/**
 * MOB-002 Backend Contract & Tenant Isolation Test (Real Cloudflare D1 / Miniflare).
 *
 * Verifies acceptance criteria directly against the real NileLink D1 API routes:
 * 1. A record created by Company A (`POST /api/portal/requests`) appears with the exact
 *    same `_id` and `trackingNumber` in `GET /api/portal/requests` and `/tracking`.
 * 2. Company B CANNOT list, read tracking, view quotes, or act on quotes belonging to
 *    Company A even by manually substituting Company A's IDs.
 * 3. Unauthenticated requests return 401 and invalid payloads return 400.
 */

import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { Miniflare } from "miniflare"
import { readD1MigrationStatements } from "../../scripts/d1/migrations.mjs"
import { ACCESS_COOKIE_NAME, createAccessToken } from "../../lib/auth/token-service.ts"
import { GET as getMeRoute } from "../../app/api/auth/me/route.ts"
import { GET as listRequestsRoute, POST as createRequestRoute } from "../../app/api/portal/requests/route.ts"
import { GET as getRequestTrackingRoute } from "../../app/api/portal/requests/[id]/tracking/route.ts"
import { GET as getQuoteRoute } from "../../app/api/portal/quotes/[id]/route.ts"
import { POST as quoteActionRoute } from "../../app/api/portal/quotes/[id]/action/route.ts"

const CUST_A = "0000000000000000000001a1"
const CUST_B = "0000000000000000000001b2"
const USER_A = "0000000000000000000002a1"
const USER_B = "0000000000000000000002b2"
const QUOTE_A = "0000000000000000000003a1"

const envKeys = ["DATABASE_PROVIDER", "D1_MIGRATION_PREVIEW", "JWT_SECRET"]
const originalEnv = Object.fromEntries(envKeys.map((k) => [k, process.env[k]]))
const cfSymbol = Symbol.for("__cloudflare-context__")
const originalCfContext = globalThis[cfSymbol]

let simulator, db, cookieA, cookieB

before(async () => {
  process.env.DATABASE_PROVIDER = "d1"
  process.env.D1_MIGRATION_PREVIEW = "true"
  process.env.JWT_SECRET = "mob002-tenant-isolation-secret-minimum-32-chars!"

  simulator = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    d1Databases: { DB: "mob002-isolation-db" },
  })
  db = await simulator.getD1Database("DB")
  for (const statement of await readD1MigrationStatements()) {
    await db.prepare(statement).run()
  }
  globalThis[cfSymbol] = { env: { DB: db } }

  const now = new Date().toISOString()
  for (const [id, name, email] of [
    [CUST_A, "Company Alpha Freight", "alpha@example.test"],
    [CUST_B, "Company Beta Trading", "beta@example.test"],
  ]) {
    await db
      .prepare("INSERT INTO customers (id, data) VALUES (?, ?)")
      .bind(
        id,
        JSON.stringify({
          _id: id,
          companyName: name,
          contactEmail: email,
          contactPhone: "+201000000000",
          commercialRegisterNumber: `CR-${id.slice(-4)}`,
          taxCardNumber: `TAX-${id.slice(-4)}`,
          accountStatus: "active",
          maxAllowedDocuments: 20,
          createdAt: now,
          updatedAt: now,
        }),
      )
      .run()
  }

  for (const [userId, custId, email] of [
    [USER_A, CUST_A, "alpha@example.test"],
    [USER_B, CUST_B, "beta@example.test"],
  ]) {
    await db
      .prepare("INSERT INTO users (id, data) VALUES (?, ?)")
      .bind(
        userId,
        JSON.stringify({
          _id: userId,
          email,
          firstName: "Owner",
          lastName: userId.slice(-2),
          role: "customer_admin",
          status: "active",
          customerId: custId,
          emailVerified: true,
          whatsappVerified: true,
          createdAt: now,
          updatedAt: now,
        }),
      )
      .run()
  }

  cookieA = `${ACCESS_COOKIE_NAME}=${await createAccessToken({
    userId: USER_A,
    email: "alpha@example.test",
    firstName: "Owner",
    lastName: "A1",
    role: "customer_admin",
    customerId: CUST_A,
  })}`
  cookieB = `${ACCESS_COOKIE_NAME}=${await createAccessToken({
    userId: USER_B,
    email: "beta@example.test",
    firstName: "Owner",
    lastName: "B2",
    role: "customer_admin",
    customerId: CUST_B,
  })}`
})

after(async () => {
  globalThis[cfSymbol] = originalCfContext
  for (const key of envKeys) {
    if (originalEnv[key] === undefined) delete process.env[key]
    else process.env[key] = originalEnv[key]
  }
  if (simulator) await simulator.dispose()
})

test("MOB-002 D1 Contract: Company A records share identical IDs across web/mobile and are strictly isolated from Company B", async () => {
  // 1. Unauthenticated GET /api/auth/me => 401
  const unauthRes = await getMeRoute(new Request("https://nilelinklogistics.com/api/auth/me"))
  assert.equal(unauthRes.status, 401)

  // 2. Company A GET /api/auth/me resolves exact tenant customerId from server session
  const meA = await getMeRoute(
    new Request("https://nilelinklogistics.com/api/auth/me", { headers: { cookie: cookieA } }),
  )
  assert.equal(meA.status, 200)
  const meAData = await meA.json()
  assert.equal(meAData.authenticated, true)
  assert.equal(meAData.customer.id, CUST_A)

  // 3. Invalid request payload returns validation 400
  const invalidReq = await createRequestRoute(
    new Request("https://nilelinklogistics.com/api/portal/requests", {
      method: "POST",
      headers: { cookie: cookieA, "content-type": "application/json" },
      body: JSON.stringify({ services: [], subject: "a", description: "b" }),
    }),
  )
  assert.equal(invalidReq.status, 400)

  // 4. Company A creates a valid service request
  const createRes = await createRequestRoute(
    new Request("https://nilelinklogistics.com/api/portal/requests", {
      method: "POST",
      headers: {
        cookie: cookieA,
        "content-type": "application/json",
        "idempotency-key": "nl_mob002_test_create_1",
      },
      body: JSON.stringify({
        services: [{ serviceKey: "customs_clearance", details: { port: "Alexandria" } }],
        operationType: "import",
        subject: "MOB-002 Isolation Clearance Test",
        description: "Import shipment for tenant isolation contract verification",
        priority: "medium",
      }),
    }),
  )
  assert.equal(createRes.status, 201)
  const createdBody = await createRes.json()
  const requestId = createdBody.request?._id ?? createdBody.request?.id
  const trackingNumber = createdBody.request?.trackingNumber
  assert.ok(requestId, "Created request must include canonical _id")
  assert.ok(trackingNumber, "Created request must include trackingNumber")

  // 5. Company A sees the exact same request ID in list & tracking endpoints
  const listA = await (
    await listRequestsRoute(
      new Request("https://nilelinklogistics.com/api/portal/requests", { headers: { cookie: cookieA } }),
    )
  ).json()
  assert.equal(listA.requests.some((r) => (r._id ?? r.id) === requestId), true)

  const trackA = await getRequestTrackingRoute(
    new Request(`https://nilelinklogistics.com/api/portal/requests/${requestId}/tracking`, {
      headers: { cookie: cookieA },
    }),
    { params: Promise.resolve({ id: requestId }) },
  )
  assert.equal(trackA.status, 200)

  // 6. Seed a Quote owned by Company A on that request
  const now = new Date().toISOString()
  await db
    .prepare("INSERT INTO quotes (id, data) VALUES (?, ?)")
    .bind(
      QUOTE_A,
      JSON.stringify({
        _id: QUOTE_A,
        quoteNumber: "NL-QT-2026-0001",
        requestId,
        customerId: CUST_A,
        status: "sent",
        currency: "EGP",
        subtotal: 14500,
        totalAmount: 14500,
        validUntil: "2035-01-01T00:00:00.000Z",
        createdAt: now,
        updatedAt: now,
      }),
    )
    .run()

  // 7. Company B CANNOT list, read tracking, view quote, or accept/reject Company A's records
  const listB = await (
    await listRequestsRoute(
      new Request("https://nilelinklogistics.com/api/portal/requests", { headers: { cookie: cookieB } }),
    )
  ).json()
  assert.equal(listB.requests.some((r) => (r._id ?? r.id) === requestId), false)

  const trackB = await getRequestTrackingRoute(
    new Request(`https://nilelinklogistics.com/api/portal/requests/${requestId}/tracking`, {
      headers: { cookie: cookieB },
    }),
    { params: Promise.resolve({ id: requestId }) },
  )
  assert.ok([403, 404].includes(trackB.status), `Expected 403/404 for Company B tracking, got ${trackB.status}`)

  const quoteB = await getQuoteRoute(
    new Request(`https://nilelinklogistics.com/api/portal/quotes/${QUOTE_A}`, {
      headers: { cookie: cookieB },
    }),
    { params: Promise.resolve({ id: QUOTE_A }) },
  )
  assert.ok([403, 404].includes(quoteB.status), `Expected 403/404 for Company B quote, got ${quoteB.status}`)

  const actionB = await quoteActionRoute(
    new Request(`https://nilelinklogistics.com/api/portal/quotes/${QUOTE_A}/action`, {
      method: "POST",
      headers: { cookie: cookieB, "content-type": "application/json" },
      body: JSON.stringify({ action: "accept" }),
    }),
    { params: Promise.resolve({ id: QUOTE_A }) },
  )
  assert.ok([403, 404].includes(actionB.status), `Expected 403/404 for Company B quote action, got ${actionB.status}`)

  // Confirm Company A's quote status remained untouched ("sent")
  const storedQuote = await db.prepare("SELECT data FROM quotes WHERE id = ?").bind(QUOTE_A).first()
  assert.equal(JSON.parse(storedQuote.data).status, "sent")
})
