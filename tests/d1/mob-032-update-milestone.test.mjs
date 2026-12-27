/**
 * MOB-032 Update Milestone, Separated Customer vs Internal Note, Deep-Link Notification,
 * App-Resume Deduplication & Stale Revision 409 Conflict — Real Cloudflare D1 Test (Miniflare).
 *
 * Verifies every MOB-032 acceptance criterion end-to-end against real D1 SQLite:
 * 1. Saving a milestone with both `customerNote` and `internalNote`:
 *    - Updates tracking visible on web + customer mobile (`GET /api/portal/requests/{id}/tracking`)
 *      with ONLY `customerNote` — ZERO trace of `internalNote` leaked to customer!
 *    - Staff view (`GET /api/admin/requests/{id}/tracking`) preserves BOTH `customerNote` & `internalNote`.
 *    - Creates strictly ONE customer notification linking directly to the exact request & stage
 *      (`nilelink://requests/{id}?serviceId=...&stageKey=...`) with ZERO internal note leak.
 *    - Retrying the same request on app resume with the SAME `Idempotency-Key` returns
 *      `200 { replayed: true }` and leaves strictly ONE notification & ONE timeline event!
 * 2. Concurrent colleague edit bumps `revision` from `1 -> 2`; stale `revision: 1` returns
 *    `409 { code: "REVISION_CONFLICT", currentRevision: 2 }`, preserves colleague's edit untouched,
 *    and creates ZERO success notifications on failed save!
 */

import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { Miniflare } from "miniflare"
import { readD1MigrationStatements } from "../../scripts/d1/migrations.mjs"
import { createD1WorkflowHandler } from "../../lib/workflows/d1-handlers.ts"
import { createAccessToken } from "../../lib/auth/token-service.ts"

const CUST_1 = "000000000000000000001a32"
const USER_CUSTOMER = "000000000000000000001c32"
const USER_STAFF_A = "000000000000000000002s32"
const USER_STAFF_B = "000000000000000000003s32"
const REQ_1 = "000000000000000000001r32"
const SVC_INLAND = "000000000000000000001v32"

const originalJwtSecret = process.env.JWT_SECRET
let simulator, db, handler
let tokenCustomer, tokenStaffA, tokenStaffB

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
  process.env.JWT_SECRET = "mob032-update-milestone-secret-min-32-ch!"
  simulator = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    d1Databases: { DB: "mob032-milestone-db" },
  })
  db = await simulator.getD1Database("DB")
  for (const statement of await readD1MigrationStatements()) {
    await db.prepare(statement).run()
  }

  handler = createD1WorkflowHandler(db)
  const now = new Date().toISOString()

  await db.batch([
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_1,
      JSON.stringify({
        _id: CUST_1,
        companyName: "Alpha Milestone Co",
        accountStatus: "active",
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_CUSTOMER,
      JSON.stringify({
        _id: USER_CUSTOMER,
        email: "client@mob032.test",
        firstName: "Moaz",
        lastName: "Client",
        role: "customer_admin",
        customerId: CUST_1,
        status: "active",
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_STAFF_A,
      JSON.stringify({
        _id: USER_STAFF_A,
        email: "omar@mob032.test",
        firstName: "Omar",
        lastName: "Ops",
        role: "staff",
        status: "active",
        staffPermissions: { staffCategory: "operations", readOnly: false },
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_STAFF_B,
      JSON.stringify({
        _id: USER_STAFF_B,
        email: "salma@mob032.test",
        firstName: "Salma",
        lastName: "Colleague",
        role: "super_admin",
        status: "active",
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      REQ_1,
      JSON.stringify({
        _id: REQ_1,
        trackingNumber: "NL20260320-1",
        customerId: CUST_1,
        requestedBy: USER_CUSTOMER,
        assignedStaffId: null, // unassigned -> both staff A and super_admin B can operate
        subject: "Inland container transport",
        description: "Port pickup and factory delivery",
        operationType: "import",
        priority: "high",
        status: "processing",
        services: [SVC_INLAND],
        acceptedServiceIds: [SVC_INLAND],
        timeline: [],
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO request_services (id, data) VALUES (?, ?)").bind(
      SVC_INLAND,
      JSON.stringify({
        _id: SVC_INLAND,
        requestId: REQ_1,
        serviceKey: "inland_transportation",
        status: "active",
        timeline: [],
        createdAt: now,
        updatedAt: now,
      }),
    ),
  ])

  tokenCustomer = await createAccessToken({ userId: USER_CUSTOMER, email: "client@mob032.test", role: "customer_admin", customerId: CUST_1 })
  tokenStaffA = await createAccessToken({ userId: USER_STAFF_A, email: "omar@mob032.test", role: "staff" })
  tokenStaffB = await createAccessToken({ userId: USER_STAFF_B, email: "salma@mob032.test", role: "super_admin" })
})

after(async () => {
  await simulator?.dispose()
  if (originalJwtSecret === undefined) delete process.env.JWT_SECRET
  else process.env.JWT_SECRET = originalJwtSecret
})

test("MOB-032 D1 AC #1: milestone update separates customer vs internal note, notifies customer with exact deep link, and deduplicates on app resume", async () => {
  const secretInternal = "SECRET_INTERNAL_DRIVER_REF_9981"
  const clientMsg = "Container picked up from Damietta terminal"
  const idemKey = "mob32_resume_key_00001"

  const resSave = await handler({
    action: "admin-request-tracking",
    id: REQ_1,
    request: makeReq(`/api/admin/requests/${REQ_1}/tracking`, tokenStaffA, {
      method: "PUT",
      idempotencyKey: idemKey,
      body: {
        serviceId: SVC_INLAND,
        stageKey: "pickup",
        status: "completed",
        revision: 0,
        customerNote: clientMsg,
        internalNote: secretInternal,
      },
    }),
  })
  assert.equal(resSave.status, 200)
  const saveJson = await resSave.json()
  assert.equal(saveJson.success, true)
  assert.equal(saveJson.changed, true)
  assert.equal(saveJson.replayed, false)
  assert.equal(saveJson.revision, 1)
  assert.ok(saveJson.eventId)

  // 1. Customer tracking sees updated stage + customerNote, with ZERO leak of internalNote!
  const resCustTrack = await handler({
    action: "request-tracking",
    id: REQ_1,
    request: makeReq(`/api/portal/requests/${REQ_1}/tracking`, tokenCustomer),
  })
  assert.equal(resCustTrack.status, 200)
  const custTrackRaw = await resCustTrack.text()
  assert.equal(
    custTrackRaw.includes(secretInternal),
    false,
    "Internal team note MUST NEVER leak into customer portal tracking!",
  )
  const custTrack = JSON.parse(custTrackRaw)
  const custPickup = custTrack.serviceTracking[0].stages.find((s) => s.stageKey === "pickup")
  assert.equal(custPickup.status, "completed")
  assert.equal(custPickup.staffNote, clientMsg)

  // 2. Staff tracking sees BOTH customerNote AND internalNote!
  const resStaffTrack = await handler({
    action: "admin-request-tracking",
    id: REQ_1,
    request: makeReq(`/api/admin/requests/${REQ_1}/tracking`, tokenStaffA),
  })
  const staffTrack = await resStaffTrack.json()
  const staffPickup = staffTrack.serviceTracking[0].stages.find((s) => s.stageKey === "pickup")
  assert.equal(staffPickup.customerNote, clientMsg)
  assert.equal(staffPickup.internalNote, secretInternal)

  // 3. Customer notification exists ONCE, links to exact request/stage, and has ZERO internalNote!
  const notifsAfterFirst = await db.prepare("SELECT id, data FROM notifications").all()
  assert.equal(notifsAfterFirst.results.length, 1)
  const notifData = JSON.parse(notifsAfterFirst.results[0].data)
  assert.equal(notifData.relatedRequestId, REQ_1)
  assert.equal(notifData.serviceId, SVC_INLAND)
  assert.equal(notifData.stageKey, "pickup")
  assert.equal(notifData.deepLink, `nilelink://requests/${REQ_1}?serviceId=${SVC_INLAND}&stageKey=pickup`)
  assert.ok(notifData.message.includes(clientMsg))
  assert.equal(notifData.message.includes(secretInternal), false)

  // 4. App resume retries the exact same request with original revision=0 & same Idempotency-Key -> replayed: true, ZERO duplicate notifications!
  const resResume = await handler({
    action: "admin-request-tracking",
    id: REQ_1,
    request: makeReq(`/api/admin/requests/${REQ_1}/tracking`, tokenStaffA, {
      method: "PUT",
      idempotencyKey: idemKey,
      body: {
        serviceId: SVC_INLAND,
        stageKey: "pickup",
        status: "completed",
        revision: 0,
        customerNote: clientMsg,
        internalNote: secretInternal,
      },
    }),
  })
  assert.equal(resResume.status, 200)
  const resumeJson = await resResume.json()
  assert.equal(resumeJson.replayed, true)
  assert.equal(resumeJson.changed, false)
  assert.equal(resumeJson.eventId, saveJson.eventId)

  const notifsAfterResume = await db.prepare("SELECT count(*) AS n FROM notifications").first()
  assert.equal(notifsAfterResume.n, 1, "App resume replay MUST NOT duplicate customer notification!")
})

test("MOB-032 D1 AC #2: stale revision returns 409 Conflict without overwriting colleague edit and creates ZERO notifications on failure", async () => {
  // Colleague (Staff B) updates stage 2 using current revision 1 -> succeeds & bumps revision to 2
  const resColleague = await handler({
    action: "admin-request-tracking",
    id: REQ_1,
    request: makeReq(`/api/admin/requests/${REQ_1}/tracking`, tokenStaffB, {
      method: "PUT",
      idempotencyKey: "mob32_colleague_key_002",
      body: {
        serviceId: SVC_INLAND,
        stageKey: "factory_arrival",
        status: "completed",
        revision: 1,
        customerNote: "Colleague Salma confirmed factory gate arrival",
        internalNote: "Gate pass #55",
      },
    }),
  })
  assert.equal(resColleague.status, 200)
  assert.equal((await resColleague.json()).revision, 2)

  const notifsBeforeConflict = (await db.prepare("SELECT count(*) AS n FROM notifications").first()).n
  assert.equal(notifsBeforeConflict, 2)

  // Staff A tries to save with STALE revision 1 and a new Idempotency-Key -> MUST return 409!
  const resStale = await handler({
    action: "admin-request-tracking",
    id: REQ_1,
    request: makeReq(`/api/admin/requests/${REQ_1}/tracking`, tokenStaffA, {
      method: "PUT",
      idempotencyKey: "mob32_stale_attempt_003",
      body: {
        serviceId: SVC_INLAND,
        stageKey: "factory_arrival",
        status: "in_progress",
        revision: 1,
        customerNote: "STALE OVERWRITE ATTEMPT",
        internalNote: "",
      },
    }),
  })
  assert.equal(resStale.status, 409)
  const staleJson = await resStale.json()
  assert.equal(staleJson.code, "REVISION_CONFLICT")
  assert.equal(staleJson.currentRevision, 2)

  // Colleague Salma's edit is 100% preserved untouched in D1!
  const resAfter = await handler({
    action: "admin-request-tracking",
    id: REQ_1,
    request: makeReq(`/api/admin/requests/${REQ_1}/tracking`, tokenStaffA),
  })
  const afterData = await resAfter.json()
  const arrivalStage = afterData.serviceTracking[0].stages.find((s) => s.stageKey === "factory_arrival")
  assert.equal(arrivalStage.status, "completed")
  assert.equal(arrivalStage.customerNote, "Colleague Salma confirmed factory gate arrival")

  // Failed 409 save created ZERO notifications!
  const notifsAfterConflict = (await db.prepare("SELECT count(*) AS n FROM notifications").first()).n
  assert.equal(notifsAfterConflict, notifsBeforeConflict)
})
