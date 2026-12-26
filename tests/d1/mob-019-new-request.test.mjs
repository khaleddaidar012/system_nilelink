/**
 * MOB-019 2-Step Multi-Service Request Creation, Admin Parity, Validation Rejection,
 * Concurrent Double-Tap & Reconnect Idempotency, and Server-ID Tracking Open —
 * Real Cloudflare D1 Test (Miniflare).
 */

import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { Miniflare } from "miniflare"
import { readD1MigrationStatements } from "../../scripts/d1/migrations.mjs"
import { createD1WorkflowHandler } from "../../lib/workflows/d1-handlers.ts"
import { ACCESS_COOKIE_NAME, createAccessToken } from "../../lib/auth/token-service.ts"
import {
  buildCreatePortalRequestPayload,
  createEmptyNewRequestDraft,
  parseCreatedRequestResponse,
} from "../../mobile/src/portal/newRequestCore.ts"

const CUST_A = "000000000000000000000a19"
const USER_A = "000000000000000000000c19"
const STAFF_U = "000000000000000000000e19"

const originalJwtSecret = process.env.JWT_SECRET
let simulator, db, cookieA, cookieStaff

before(async () => {
  process.env.JWT_SECRET = "mob019-test-secret-key-min-32-chars-0001"
  simulator = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    d1Databases: { DB: "mob019-new-request-db" },
  })
  db = await simulator.getD1Database("DB")
  for (const statement of await readD1MigrationStatements()) {
    await db.prepare(statement).run()
  }

  const now = new Date().toISOString()
  await db.batch([
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_A,
      JSON.stringify({ _id: CUST_A, companyName: "Alpha Exports", customerCode: "NL20260019", accountStatus: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_A,
      JSON.stringify({ _id: USER_A, email: "alpha@mob019.test", firstName: "Alpha", lastName: "Admin", role: "customer_admin", customerId: CUST_A, status: "active", emailVerified: true, createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      STAFF_U,
      JSON.stringify({ _id: STAFF_U, email: "staff@mob019.test", firstName: "Ops", lastName: "Staff", role: "super_admin", status: "active", createdAt: now, updatedAt: now }),
    ),
  ])

  const tokenA = await createAccessToken({ userId: USER_A, email: "alpha@mob019.test", role: "customer_admin", customerId: CUST_A, firstName: "Alpha", lastName: "Admin" })
  const tokenStaff = await createAccessToken({ userId: STAFF_U, email: "staff@mob019.test", role: "super_admin", firstName: "Ops", lastName: "Staff" })
  cookieA = `${ACCESS_COOKIE_NAME}=${tokenA}`
  cookieStaff = `${ACCESS_COOKIE_NAME}=${tokenStaff}`
})

after(async () => {
  process.env.JWT_SECRET = originalJwtSecret
  if (simulator) await simulator.dispose()
})

test("MOB-019 D1: multi-service create reaches admin as 1 request with 2 services, double-tap/retry creates ONLY 1 row, and returned ID opens tracking", async () => {
  const workflow = createD1WorkflowHandler(db)

  const postCreate = (body, idemKey) =>
    workflow({
      action: "request-create",
      request: new Request("https://nilelinklogistics.com/api/portal/requests", {
        method: "POST",
        headers: {
          cookie: cookieA,
          "content-type": "application/json",
          ...(idemKey ? { "idempotency-key": idemKey } : {}),
        },
        body: JSON.stringify(body),
      }),
    })

  // 1. Server validation rejects subject < 3, description < 5, and shipping without import/export/transit
  const badSubject = await postCreate({
    services: [{ serviceKey: "sea_freight" }],
    operationType: "import",
    subject: "ab",
    description: "Valid description here",
  })
  assert.equal(badSubject.status, 400)

  const badOp = await postCreate({
    services: [{ serviceKey: "sea_freight" }],
    operationType: "none",
    subject: "Valid Subject",
    description: "Valid description here",
  })
  assert.equal(badOp.status, 400)

  // 2. Valid 2-service draft submitted concurrently (double-tap) + sequential reconnect retry with SAME Idempotency-Key
  const draft = {
    ...createEmptyNewRequestDraft(),
    selectedServices: ["sea_freight", "customs_clearance"],
    shipmentDetails: { origin: "Shanghai", destination: "Damietta", containerCount: "2", containerSize: "40ft" },
    operationType: "import",
    priority: "high",
    subject: "Damietta Sea & Customs Spares",
    description: "Two 40ft containers arriving at Damietta Port",
    draftIdempotencyKey: "mob019-idem-double-tap-key-0001",
  }
  const payload = buildCreatePortalRequestPayload(draft)

  const [res1, res2] = await Promise.all([
    postCreate(payload, draft.draftIdempotencyKey),
    postCreate(payload, draft.draftIdempotencyKey),
  ])
  const res3 = await postCreate(payload, draft.draftIdempotencyKey)

  assert.ok([200, 201].includes(res1.status))
  assert.ok([200, 201].includes(res2.status))
  assert.equal(res3.status, 200)

  const created1 = parseCreatedRequestResponse(await res1.json(), draft)
  const created2 = parseCreatedRequestResponse(await res2.json(), draft)
  const created3 = parseCreatedRequestResponse(await res3.json(), draft)
  assert.ok(created1 && created2 && created3)
  assert.equal(created1.id, created2.id)
  assert.equal(created1.id, created3.id)
  assert.equal(created1.trackingNumber, created3.trackingNumber)

  // 3. Admin sees EXACTLY ONE request with the exact same ID and 2 services!
  const adminListRes = await workflow({
    action: "admin-requests-list",
    request: new Request("https://nilelinklogistics.com/api/admin/requests", {
      method: "GET",
      headers: { cookie: cookieStaff },
    }),
  })
  assert.equal(adminListRes.status, 200)
  const adminJson = await adminListRes.json()
  assert.equal(adminJson.total, 1)
  assert.equal(adminJson.requests[0]._id, created1.id)
  assert.equal(adminJson.requests[0].services.length, 2)
  assert.deepEqual(
    adminJson.requests[0].services.map((s) => s.serviceKey).sort(),
    ["customs_clearance", "sea_freight"],
  )

  // 4. "Track request" using the exact server-returned ID opens live tracking immediately!
  const trackingRes = await workflow({
    action: "request-tracking",
    id: created1.id,
    request: new Request(`https://nilelinklogistics.com/api/portal/requests/${created1.id}/tracking`, {
      method: "GET",
      headers: { cookie: cookieA },
    }),
  })
  assert.equal(trackingRes.status, 200)
  const trackingJson = await trackingRes.json()
  assert.equal(trackingJson.request.id, created1.id)
  assert.equal(trackingJson.request.trackingNumber, created1.trackingNumber)
  assert.equal(trackingJson.serviceTracking.length, 2)
})
