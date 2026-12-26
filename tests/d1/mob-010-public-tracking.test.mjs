/**
 * MOB-010 Public Limited Shipment Tracking — Real Cloudflare D1 Integration Test.
 *
 * Verifies every MOB-010 acceptance criterion against Miniflare D1 + real workflow handlers:
 * 1. Exact tracking reference + valid proof (last 4 phone digits OR exact customerCode)
 *    returns ONLY safe public milestones and ZERO private data (no customer name, phone,
 *    email, documents, quotes, invoices, prices, UCR value, or internal staff notes/names).
 * 2. When a staff member updates a stage on the website (`admin-request-tracking` PUT),
 *    the very next `POST /api/public/track` immediately reflects the updated public milestone.
 * 3. Non-existent reference, wrong verification code, and cancelled requests ALL return the
 *    EXACT SAME unified `404 { ok: false, code: "TRACKING_NOT_FOUND" }` (anti-enumeration).
 * 4. Broad/wildcard/partial searches (`NL*`, `%`, short strings) return `400 VALIDATION_FAILED`.
 * 5. Excessive lookup attempts trigger `429 RATE_LIMITED` with `Retry-After`.
 */

import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { Miniflare } from "miniflare"
import { readD1MigrationStatements } from "../../scripts/d1/migrations.mjs"
import { createD1WorkflowHandler } from "../../lib/workflows/d1-handlers.ts"
import { createPublicTrackingHandler } from "../../lib/public/public-tracking.ts"
import { resetRateLimit } from "../../lib/auth/rate-limiter.ts"
import { ACCESS_COOKIE_NAME, createAccessToken } from "../../lib/auth/token-service.ts"
import { findForbiddenPrivateFields } from "../../mobile/src/guest/publicTrackingCore.ts"

const STAFF_ID = "000000000000000000000a10"
const CUSTOMER_USER_ID = "000000000000000000000b10"
const CUSTOMER_ID = "000000000000000000000c10"
const REQUEST_ID = "000000000000000000000d10"
const CANCELLED_REQUEST_ID = "000000000000000000000d11"
const SERVICE_ID = "000000000000000000000e10"

const TRACKING_NUMBER = "NL20260042-1"
const CANCELLED_TRACKING_NUMBER = "NL20260042-2"
const CUSTOMER_CODE = "NL20260042"
const CUSTOMER_PHONE = "+201001238549"

const originalJwtSecret = process.env.JWT_SECRET

let simulator, db, staffCookie

before(async () => {
  process.env.JWT_SECRET = "mob010-test-secret-key-min-32-chars-0001"
  simulator = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    d1Databases: { DB: "mob010-public-tracking-db" },
  })
  db = await simulator.getD1Database("DB")
  for (const statement of await readD1MigrationStatements()) {
    await db.prepare(statement).run()
  }

  const now = new Date().toISOString()

  await db
    .prepare("INSERT INTO customers (id, data) VALUES (?, ?)")
    .bind(
      CUSTOMER_ID,
      JSON.stringify({
        _id: CUSTOMER_ID,
        companyName: "Confidential Nile Trading Co.",
        customerCode: CUSTOMER_CODE,
        contactEmail: "private@confidential-nile.test",
        contactPhone: CUSTOMER_PHONE,
        accountStatus: "active",
        createdAt: now,
        updatedAt: now,
      }),
    )
    .run()

  await db
    .prepare("INSERT INTO users (id, data) VALUES (?, ?)")
    .bind(
      STAFF_ID,
      JSON.stringify({
        _id: STAFF_ID,
        email: "ops.staff@nilelink.test",
        firstName: "Tariq",
        lastName: "Operations",
        role: "super_admin",
        status: "active",
        createdAt: now,
        updatedAt: now,
      }),
    )
    .run()

  await db
    .prepare("INSERT INTO users (id, data) VALUES (?, ?)")
    .bind(
      CUSTOMER_USER_ID,
      JSON.stringify({
        _id: CUSTOMER_USER_ID,
        email: "owner@confidential-nile.test",
        firstName: "Nour",
        lastName: "Client",
        role: "customer_admin",
        customerId: CUSTOMER_ID,
        status: "active",
        phone: CUSTOMER_PHONE,
        createdAt: now,
        updatedAt: now,
      }),
    )
    .run()

  await db
    .prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)")
    .bind(
      REQUEST_ID,
      JSON.stringify({
        _id: REQUEST_ID,
        customerId: CUSTOMER_ID,
        requestedBy: CUSTOMER_USER_ID,
        assignedStaffId: STAFF_ID,
        trackingNumber: TRACKING_NUMBER,
        customerCode: CUSTOMER_CODE,
        requestSequence: 1,
        operationType: "export",
        subject: "Private commercial contract #991 — $42,000",
        description: "Confidential invoice details",
        status: "processing",
        complianceType: "UCR",
        complianceNumber: "UCR-2026-998877",
        services: [SERVICE_ID],
        acceptedServiceIds: [SERVICE_ID],
        details: {
          origin: "Damietta Port",
          destination: "Jeddah Islamic Port",
          quote: { price: 42000, currency: "USD" },
        },
        timeline: [],
        createdAt: now,
        updatedAt: now,
      }),
    )
    .run()

  await db
    .prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)")
    .bind(
      CANCELLED_REQUEST_ID,
      JSON.stringify({
        _id: CANCELLED_REQUEST_ID,
        customerId: CUSTOMER_ID,
        requestedBy: CUSTOMER_USER_ID,
        trackingNumber: CANCELLED_TRACKING_NUMBER,
        operationType: "import",
        subject: "Cancelled order",
        status: "cancelled",
        services: [],
        createdAt: now,
        updatedAt: now,
      }),
    )
    .run()

  await db
    .prepare("INSERT INTO request_services (id, data) VALUES (?, ?)")
    .bind(
      SERVICE_ID,
      JSON.stringify({
        _id: SERVICE_ID,
        requestId: REQUEST_ID,
        serviceKey: "sea_freight",
        status: "active",
        details: { origin: "Damietta Port", destination: "Jeddah Islamic Port" },
        trackingStages: [
          {
            stageKey: "received",
            labelAr: "استلام البضاعة في الميناء",
            labelEn: "Cargo received at origin port",
            status: "completed",
            completedAt: now,
            staffNote: "SECRET INTERNAL NOTE: margin 18%",
            staffName: "Tariq Operations",
            updatedBy: STAFF_ID,
          },
        ],
        timeline: [],
        createdAt: now,
        updatedAt: now,
      }),
    )
    .run()

  const token = await createAccessToken({
    userId: STAFF_ID,
    role: "super_admin",
    email: "ops.staff@nilelink.test",
    firstName: "Tariq",
    lastName: "Operations",
  })
  staffCookie = `${ACCESS_COOKIE_NAME}=${token}`
})

after(async () => {
  process.env.JWT_SECRET = originalJwtSecret
  if (simulator) await simulator.dispose()
})

test("MOB-010 D1: reflects website stage updates immediately, hides all private data, prevents enumeration, blocks wildcards, and rate-limits", async () => {
  const trackHandler = createPublicTrackingHandler(async () => db, {
    ipMaxAttempts: 50,
    refMaxAttempts: 30,
  })
  const workflow = createD1WorkflowHandler(db)

  const postTrack = (body, ip = "198.51.100.10") =>
    trackHandler(
      new Request("https://nilelinklogistics.com/api/public/track", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "cf-connecting-ip": ip,
        },
        body: JSON.stringify(body),
      }),
    )

  // 1. Valid lookup using last 4 digits of registered phone (with Arabic-Indic digits)
  const initialRes = await postTrack({ reference: TRACKING_NUMBER, verification: "٨٥٤٩" })
  assert.equal(initialRes.status, 200)
  assert.equal(initialRes.headers.get("cache-control"), "no-store")
  const initialBody = await initialRes.json()
  assert.equal(initialBody.ok, true)
  assert.equal(initialBody.tracking.trackingNumber, TRACKING_NUMBER)
  assert.equal(initialBody.tracking.origin, "Damietta Port")
  assert.equal(initialBody.tracking.destination, "Jeddah Islamic Port")
  assert.equal(initialBody.tracking.completedStagesCount, 1)
  assert.equal(initialBody.tracking.totalStagesCount, 6)
  assert.equal(initialBody.tracking.currentStage.stageKey, "loaded")

  // Strict privacy verification: ZERO forbidden fields or sensitive strings anywhere in serialized JSON
  assert.deepEqual(findForbiddenPrivateFields(initialBody.tracking), [])
  const rawJson = JSON.stringify(initialBody)
  for (const secret of [
    "Confidential Nile Trading",
    "private@confidential-nile.test",
    "+201001238549",
    "42000",
    "SECRET INTERNAL NOTE",
    "Tariq Operations",
    "UCR-2026-998877",
    CUSTOMER_ID,
  ]) {
    assert.equal(rawJson.includes(secret), false, `Public tracking leaked secret: ${secret}`)
  }

  // Also works with exact customer code as proof of ownership
  const codeProofRes = await postTrack({ reference: TRACKING_NUMBER, verification: CUSTOMER_CODE })
  assert.equal(codeProofRes.status, 200)

  // 2. Acceptance criterion #1: Staff updates "loaded" stage on the website -> immediately visible publicly!
  const staffUpdateRes = await workflow({
    action: "admin-request-tracking",
    id: REQUEST_ID,
    request: new Request(`https://nilelinklogistics.com/api/admin/requests/${REQUEST_ID}/tracking`, {
      method: "PUT",
      headers: {
        "content-type": "application/json",
        origin: "https://nilelinklogistics.com",
        cookie: staffCookie,
      },
      body: JSON.stringify({
        serviceId: SERVICE_ID,
        stageKey: "loaded",
        status: "completed",
        revision: 0,
        staffNote: "Confidential vessel manifest #778",
      }),
    }),
  })
  assert.equal(staffUpdateRes.status, 200)

  const refreshedRes = await postTrack({ reference: TRACKING_NUMBER, verification: "8549" })
  assert.equal(refreshedRes.status, 200)
  const refreshedBody = await refreshedRes.json()
  assert.equal(refreshedBody.tracking.completedStagesCount, 2)
  assert.equal(refreshedBody.tracking.currentStage.stageKey, "departed")
  assert.equal(JSON.stringify(refreshedBody).includes("Confidential vessel manifest"), false)

  // 3. Acceptance criterion #2: Anti-enumeration — non-existent, wrong proof, and cancelled return IDENTICAL 404
  const missingRes = await postTrack({ reference: "NL20999999-9", verification: "8549" })
  const wrongProofRes = await postTrack({ reference: TRACKING_NUMBER, verification: "0000" })
  const cancelledRes = await postTrack({ reference: CANCELLED_TRACKING_NUMBER, verification: "8549" })

  assert.equal(missingRes.status, 404)
  assert.equal(wrongProofRes.status, 404)
  assert.equal(cancelledRes.status, 404)

  const missingJson = await missingRes.json()
  const wrongProofJson = await wrongProofRes.json()
  const cancelledJson = await cancelledRes.json()
  assert.deepEqual(missingJson, { ok: false, code: "TRACKING_NOT_FOUND" })
  assert.deepEqual(wrongProofJson, missingJson)
  assert.deepEqual(cancelledJson, missingJson)

  // 4. Broad / wildcard / partial searches are rejected with 400
  for (const badRef of ["*", "%", "NL2026%", "NL202", "NL20260042*"]) {
    const res = await postTrack({ reference: badRef, verification: "8549" })
    assert.equal(res.status, 400)
  }

  // 5. Rate limiting blocks repeated guessing with 429 + Retry-After
  const tightHandler = createPublicTrackingHandler(async () => db, {
    ipMaxAttempts: 2,
    refMaxAttempts: 10,
  })
  resetRateLimit("public-track:ip:203.0.113.55")
  const r1 = await tightHandler(
    new Request("https://nilelinklogistics.com/api/public/track", {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.55" },
      body: JSON.stringify({ reference: "NL20999999-1", verification: "1111" }),
    }),
  )
  const r2 = await tightHandler(
    new Request("https://nilelinklogistics.com/api/public/track", {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.55" },
      body: JSON.stringify({ reference: "NL20999999-2", verification: "2222" }),
    }),
  )
  const r3 = await tightHandler(
    new Request("https://nilelinklogistics.com/api/public/track", {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.55" },
      body: JSON.stringify({ reference: "NL20999999-3", verification: "3333" }),
    }),
  )
  assert.equal(r1.status, 404)
  assert.equal(r2.status, 404)
  assert.equal(r3.status, 429)
  assert.ok(Number(r3.headers.get("retry-after")) > 0)
})
