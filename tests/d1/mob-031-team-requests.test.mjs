/**
 * MOB-031 Team Requests Queue, Filtering, Multi-Service Ordering, Locked Service
 * Dependencies & Direct Unavailable Stage Server Enforcement — Real Cloudflare D1 Test (Miniflare).
 *
 * Verifies against real D1 SQLite:
 * 1. `GET /api/admin/requests` (`admin-requests-list`) supports status, search (`q`),
 *    customerId, and assignedStaffId (`me` / `unassigned`) filtering and populates
 *    exact customer + assigned staff metadata.
 * 2. `GET /api/admin/requests/{id}` + `GET /api/admin/requests/{id}/tracking` separate
 *    general request status from per-service execution status, order services sequentially
 *    (`inland_transportation` -> `customs_clearance` -> `sea_freight`), and lock dependent
 *    services (`executionLocked: true`, `waitingForService`).
 * 3. Direct `PUT /api/admin/requests/{id}/tracking` on a locked service or out-of-order
 *    stage is strictly rejected by the server with `409`; read-only designers, non-assigned
 *    staff, and customers are rejected with `403`.
 * 4. Valid unlocked next stage update via Bearer auth succeeds (`200`) and persists in D1!
 */

import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { Miniflare } from "miniflare"
import { readD1MigrationStatements } from "../../scripts/d1/migrations.mjs"
import { createD1WorkflowHandler } from "../../lib/workflows/d1-handlers.ts"
import { createAccessToken } from "../../lib/auth/token-service.ts"
import {
  parseAdminRequestManageBundle,
  parseAdminRequestsListResponse,
  validateDirectStageExecutionGuard,
} from "../../mobile/src/staff/teamRequestsCore.ts"
import { resolveStaffCapabilities } from "../../mobile/src/staff/teamOverviewCore.ts"

const CUST_ALPHA = "000000000000000000001a31"
const CUST_BETA = "000000000000000000002b31"
const USER_CUSTOMER = "000000000000000000001c31"
const USER_STAFF_ASSIGNED = "000000000000000000002s31"
const USER_STAFF_OTHER = "000000000000000000003s31"
const USER_DESIGNER = "000000000000000000004d31"
const REQ_MULTI = "000000000000000000001r31"
const REQ_BETA = "000000000000000000002r31"
const SVC_INLAND = "000000000000000000001v31"
const SVC_CUSTOMS = "000000000000000000002v31"
const SVC_SEA = "000000000000000000003v31"
const SVC_BETA_AIR = "000000000000000000004v31"

const originalJwtSecret = process.env.JWT_SECRET
let simulator, db, handler
let tokenCustomer, tokenStaffAssigned, tokenStaffOther, tokenDesigner

function makeReq(path, token, init = {}) {
  return new Request(`https://nilelinklogistics.com${path}`, {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
    ...(init.body ? { body: JSON.stringify(init.body) } : {}),
  })
}

before(async () => {
  process.env.JWT_SECRET = "mob031-team-requests-secret-min-32-chars!"
  simulator = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    d1Databases: { DB: "mob031-requests-db" },
  })
  db = await simulator.getD1Database("DB")
  for (const statement of await readD1MigrationStatements()) {
    await db.prepare(statement).run()
  }

  handler = createD1WorkflowHandler(db)
  const now = new Date().toISOString()

  await db.batch([
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_ALPHA,
      JSON.stringify({
        _id: CUST_ALPHA,
        customerCode: "NL-A-031",
        companyName: "Alpha Maritime Co",
        contactEmail: "ops@alpha31.test",
        contactPhone: "+201001112233",
        accountStatus: "active",
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_BETA,
      JSON.stringify({
        _id: CUST_BETA,
        customerCode: "NL-B-031",
        companyName: "Beta Air Cargo Co",
        contactEmail: "ops@beta31.test",
        contactPhone: "+201004445566",
        accountStatus: "active",
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_CUSTOMER,
      JSON.stringify({
        _id: USER_CUSTOMER,
        email: "client@mob031.test",
        firstName: "Client",
        lastName: "Alpha",
        role: "customer_admin",
        customerId: CUST_ALPHA,
        status: "active",
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_STAFF_ASSIGNED,
      JSON.stringify({
        _id: USER_STAFF_ASSIGNED,
        email: "omar@mob031.test",
        firstName: "Omar",
        lastName: "Ops",
        role: "staff",
        status: "active",
        staffPermissions: {
          staffCategory: "operations",
          readOnly: false,
          canReviewDocuments: true,
          canViewShipmentData: true,
        },
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_STAFF_OTHER,
      JSON.stringify({
        _id: USER_STAFF_OTHER,
        email: "tarek@mob031.test",
        firstName: "Tarek",
        lastName: "Other",
        role: "staff",
        status: "active",
        staffPermissions: {
          staffCategory: "operations",
          readOnly: false,
          canReviewDocuments: true,
          canViewShipmentData: true,
        },
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_DESIGNER,
      JSON.stringify({
        _id: USER_DESIGNER,
        email: "design@mob031.test",
        firstName: "Youssef",
        lastName: "Designer",
        role: "staff",
        status: "active",
        staffPermissions: {
          staffCategory: "designer",
          readOnly: true,
          canReviewDocuments: true,
          canViewShipmentData: true,
        },
        createdAt: now,
        updatedAt: now,
      }),
    ),

    // Multi-service processing request (Alpha Maritime Co, assigned to Omar)
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      REQ_MULTI,
      JSON.stringify({
        _id: REQ_MULTI,
        trackingNumber: "NL20260311-1",
        customerId: CUST_ALPHA,
        requestedBy: USER_CUSTOMER,
        assignedStaffId: USER_STAFF_ASSIGNED,
        subject: "Multi-service export shipment",
        description: "Inland + Customs + Sea Freight container movement",
        operationType: "export",
        priority: "high",
        status: "processing",
        complianceType: "UCR",
        complianceNumber: "UCR-2026-031",
        ucrStatus: "provided_by_admin",
        ucrValue: "UCR-2026-031",
        services: [SVC_SEA, SVC_CUSTOMS, SVC_INLAND], // Intentionally unsorted to verify server execution ordering!
        acceptedServiceIds: [SVC_SEA, SVC_CUSTOMS, SVC_INLAND],
        timeline: [],
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO request_services (id, data) VALUES (?, ?)").bind(
      SVC_INLAND,
      JSON.stringify({
        _id: SVC_INLAND,
        requestId: REQ_MULTI,
        serviceKey: "inland_transportation",
        status: "active",
        trackingStages: [
          { stageKey: "pickup", labelAr: "سحب الحاوية من الميناء", labelEn: "Container pickup from port", status: "completed", completedAt: now },
          { stageKey: "factory_arrival", labelAr: "الوصول إلى المصنع", labelEn: "Arrival at factory", status: "not_started" },
          { stageKey: "factory_departure", labelAr: "مغادرة المصنع", labelEn: "Departure from factory", status: "not_started" },
          { stageKey: "port_return", labelAr: "الرجوع إلى الميناء", labelEn: "Return to port", status: "not_started" },
        ],
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO request_services (id, data) VALUES (?, ?)").bind(
      SVC_CUSTOMS,
      JSON.stringify({
        _id: SVC_CUSTOMS,
        requestId: REQ_MULTI,
        serviceKey: "customs_clearance",
        status: "pending",
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO request_services (id, data) VALUES (?, ?)").bind(
      SVC_SEA,
      JSON.stringify({
        _id: SVC_SEA,
        requestId: REQ_MULTI,
        serviceKey: "sea_freight",
        status: "pending",
        createdAt: now,
        updatedAt: now,
      }),
    ),

    // Second request (Beta Air Cargo Co, quote_pending, unassigned)
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      REQ_BETA,
      JSON.stringify({
        _id: REQ_BETA,
        trackingNumber: "NL20260312-1",
        customerId: CUST_BETA,
        assignedStaffId: null,
        subject: "Urgent air shipment quote",
        description: "Air freight quote pending",
        operationType: "import",
        priority: "urgent",
        status: "quote_pending",
        services: [SVC_BETA_AIR],
        timeline: [],
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO request_services (id, data) VALUES (?, ?)").bind(
      SVC_BETA_AIR,
      JSON.stringify({
        _id: SVC_BETA_AIR,
        requestId: REQ_BETA,
        serviceKey: "air_freight",
        status: "pending",
        createdAt: now,
        updatedAt: now,
      }),
    ),
  ])

  tokenCustomer = await createAccessToken({ userId: USER_CUSTOMER, email: "client@mob031.test", role: "customer_admin", customerId: CUST_ALPHA })
  tokenStaffAssigned = await createAccessToken({ userId: USER_STAFF_ASSIGNED, email: "omar@mob031.test", role: "staff" })
  tokenStaffOther = await createAccessToken({ userId: USER_STAFF_OTHER, email: "tarek@mob031.test", role: "staff" })
  tokenDesigner = await createAccessToken({ userId: USER_DESIGNER, email: "design@mob031.test", role: "staff" })
})

after(async () => {
  await simulator?.dispose()
  if (originalJwtSecret === undefined) delete process.env.JWT_SECRET
  else process.env.JWT_SECRET = originalJwtSecret
})

test("MOB-031 D1 AC #1: filtered admin requests list returns exact customer & assignee and blocks customers with 403", async () => {
  const resCust = await handler({
    action: "admin-requests-list",
    request: makeReq("/api/admin/requests", tokenCustomer),
  })
  assert.equal(resCust.status, 403)

  const resFiltered = await handler({
    action: "admin-requests-list",
    request: makeReq("/api/admin/requests?status=processing&q=Alpha&assignedStaffId=me", tokenStaffAssigned),
  })
  assert.equal(resFiltered.status, 200)
  const parsed = parseAdminRequestsListResponse(await resFiltered.json())

  assert.equal(parsed.total, 1)
  assert.equal(parsed.requests[0].id, REQ_MULTI)
  assert.equal(parsed.requests[0].customer.id, CUST_ALPHA)
  assert.equal(parsed.requests[0].customer.companyName, "Alpha Maritime Co")
  assert.equal(parsed.requests[0].assignedStaff?.name, "Omar Ops")

  // Unassigned filter returns only Beta Co request
  const resUnassigned = await handler({
    action: "admin-requests-list",
    request: makeReq("/api/admin/requests?assignedStaffId=unassigned", tokenStaffAssigned),
  })
  assert.equal(resUnassigned.status, 200)
  const parsedUnassigned = parseAdminRequestsListResponse(await resUnassigned.json())
  assert.equal(parsedUnassigned.total, 1)
  assert.equal(parsedUnassigned.requests[0].id, REQ_BETA)
  assert.equal(parsedUnassigned.requests[0].customer.companyName, "Beta Air Cargo Co")
})

test("MOB-031 D1 AC #2: multi-service request returns ordered services with locked dependents and rejects direct locked / out-of-order / unauthorized stage updates", async () => {
  const [resDetail, resTrack] = await Promise.all([
    handler({
      action: "admin-request-get",
      id: REQ_MULTI,
      request: makeReq(`/api/admin/requests/${REQ_MULTI}`, tokenStaffAssigned),
    }),
    handler({
      action: "admin-request-tracking",
      id: REQ_MULTI,
      request: makeReq(`/api/admin/requests/${REQ_MULTI}/tracking`, tokenStaffAssigned),
    }),
  ])
  assert.equal(resDetail.status, 200)
  assert.equal(resTrack.status, 200)

  const bundle = parseAdminRequestManageBundle(await resDetail.json(), await resTrack.json())
  assert.ok(bundle)
  assert.equal(bundle.request.status, "processing")
  assert.equal(bundle.orderedTrackingServices.length, 3)

  // Exact execution sequence: 1) inland_transportation -> 2) customs_clearance (locked) -> 3) sea_freight (locked)
  const [svc1, svc2, svc3] = bundle.orderedTrackingServices
  assert.equal(svc1.serviceKey, "inland_transportation")
  assert.equal(svc1.executionOrder, 1)
  assert.equal(svc1.executionLocked, false)
  assert.equal(svc1.status, "active")

  assert.equal(svc2.serviceKey, "customs_clearance")
  assert.equal(svc2.executionOrder, 2)
  assert.equal(svc2.executionLocked, true)
  assert.equal(svc2.waitingForService, "inland_transportation")
  assert.equal(svc2.status, "pending")

  assert.equal(svc3.serviceKey, "sea_freight")
  assert.equal(svc3.executionOrder, 3)
  assert.equal(svc3.executionLocked, true)

  // Client guard matches server lock refusal
  const staffCaps = resolveStaffCapabilities({
    role: "staff",
    rawPermissions: { staffCategory: "operations", readOnly: false, canViewShipmentData: true },
  })
  assert.equal(
    validateDirectStageExecutionGuard({
      bundle,
      capabilities: staffCaps,
      serviceId: svc2.id,
      stageKey: "ucr",
      nextStatus: "completed",
    }).allowed,
    false,
  )

  // Direct PUT to LOCKED service #2 MUST fail with 409 on D1 server!
  const resLocked = await handler({
    action: "admin-request-tracking",
    id: REQ_MULTI,
    request: makeReq(`/api/admin/requests/${REQ_MULTI}/tracking`, tokenStaffAssigned, {
      method: "PUT",
      body: {
        serviceId: svc2.id,
        stageKey: "ucr",
        status: "completed",
        revision: svc2.revision,
        staffNote: "direct bypass attempt",
      },
    }),
  })
  assert.equal(resLocked.status, 409)

  // Direct PUT to OUT-OF-ORDER stage on unlocked service #1 MUST fail with 409 on D1 server!
  const resOutOfOrder = await handler({
    action: "admin-request-tracking",
    id: REQ_MULTI,
    request: makeReq(`/api/admin/requests/${REQ_MULTI}/tracking`, tokenStaffAssigned, {
      method: "PUT",
      body: {
        serviceId: svc1.id,
        stageKey: "port_return",
        status: "completed",
        revision: svc1.revision,
        staffNote: "skip stage attempt",
      },
    }),
  })
  assert.equal(resOutOfOrder.status, 409)

  // Read-only Designer MUST get canManage=false & 403 on direct PUT!
  const resDesignerGet = await handler({
    action: "admin-request-tracking",
    id: REQ_MULTI,
    request: makeReq(`/api/admin/requests/${REQ_MULTI}/tracking`, tokenDesigner),
  })
  assert.equal(resDesignerGet.status, 200)
  assert.equal((await resDesignerGet.json()).canManage, false)

  const resDesignerPut = await handler({
    action: "admin-request-tracking",
    id: REQ_MULTI,
    request: makeReq(`/api/admin/requests/${REQ_MULTI}/tracking`, tokenDesigner, {
      method: "PUT",
      body: {
        serviceId: svc1.id,
        stageKey: "factory_arrival",
        status: "completed",
        revision: svc1.revision,
        staffNote: "designer attempt",
      },
    }),
  })
  assert.equal(resDesignerPut.status, 403)

  // Non-assigned staff member MUST get 403 on direct PUT!
  const resOtherStaffPut = await handler({
    action: "admin-request-tracking",
    id: REQ_MULTI,
    request: makeReq(`/api/admin/requests/${REQ_MULTI}/tracking`, tokenStaffOther, {
      method: "PUT",
      body: {
        serviceId: svc1.id,
        stageKey: "factory_arrival",
        status: "completed",
        revision: svc1.revision,
        staffNote: "other staff attempt",
      },
    }),
  })
  assert.equal(resOtherStaffPut.status, 403)

  // Valid unlocked next stage update by assigned staff succeeds (200) & persists in D1!
  const resValid = await handler({
    action: "admin-request-tracking",
    id: REQ_MULTI,
    request: makeReq(`/api/admin/requests/${REQ_MULTI}/tracking`, tokenStaffAssigned, {
      method: "PUT",
      body: {
        serviceId: svc1.id,
        stageKey: "factory_arrival",
        status: "completed",
        revision: svc1.revision,
        staffNote: "Arrived at factory gate",
      },
    }),
  })
  assert.equal(resValid.status, 200)
  const validJson = await resValid.json()
  assert.equal(validJson.success, true)
  assert.equal(validJson.changed, true)

  // Verify persisted stage state in D1
  const resAfter = await handler({
    action: "admin-request-tracking",
    id: REQ_MULTI,
    request: makeReq(`/api/admin/requests/${REQ_MULTI}/tracking`, tokenStaffAssigned),
  })
  const afterData = await resAfter.json()
  const inlandAfter = afterData.serviceTracking.find((s) => s.serviceId === SVC_INLAND)
  const arrivalStage = inlandAfter.stages.find((st) => st.stageKey === "factory_arrival")
  assert.equal(arrivalStage.status, "completed")
  assert.equal(arrivalStage.staffNote, "Arrived at factory gate")
})
