/**
 * MOB-018 Single-Request Cold-Start Tracking, Server Stage Update Order & Date,
 * Absent UCR/Booking/Containers Honesty & Cross-Company Protection —
 * Real Cloudflare D1 Test (Miniflare).
 */

import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { Miniflare } from "miniflare"
import { readD1MigrationStatements } from "../../scripts/d1/migrations.mjs"
import { createD1WorkflowHandler } from "../../lib/workflows/d1-handlers.ts"
import { ACCESS_COOKIE_NAME, createAccessToken } from "../../lib/auth/token-service.ts"
import { loadSingleRequestDetails } from "../../mobile/src/portal/requestDetailsCore.ts"

const CUST_A = "000000000000000000000a18"
const CUST_B = "000000000000000000000b18"
const USER_A = "000000000000000000000c18"
const STAFF_U = "000000000000000000000e18"

const REQ_A1 = "000000000000000000001018"
const REQ_A2 = "000000000000000000001118"
const REQ_B1 = "000000000000000000001918"

const SVC_A1 = "000000000000000000002018"
const QT_A1 = "000000000000000000003018"
const DOC_A1 = "000000000000000000004018"

const originalJwtSecret = process.env.JWT_SECRET
let simulator, db, cookieA, cookieStaff

before(async () => {
  process.env.JWT_SECRET = "mob018-test-secret-key-min-32-chars-0001"
  simulator = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    d1Databases: { DB: "mob018-request-details-db" },
  })
  db = await simulator.getD1Database("DB")
  for (const statement of await readD1MigrationStatements()) {
    await db.prepare(statement).run()
  }

  const now = new Date().toISOString()
  await db.batch([
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_A,
      JSON.stringify({ _id: CUST_A, companyName: "Alpha Freight", accountStatus: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_B,
      JSON.stringify({ _id: CUST_B, companyName: "Beta Private", accountStatus: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_A,
      JSON.stringify({ _id: USER_A, email: "alpha@mob018.test", firstName: "Alpha", lastName: "Client", role: "customer_admin", customerId: CUST_A, status: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      STAFF_U,
      JSON.stringify({ _id: STAFF_U, email: "ops@mob018.test", firstName: "Ops", lastName: "Lead", role: "super_admin", status: "active", createdAt: now, updatedAt: now }),
    ),
    // Request A1: has real UCR, real shipment_records row with Booking & Containers, quote & final document
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      REQ_A1,
      JSON.stringify({
        _id: REQ_A1,
        customerId: CUST_A,
        requestedBy: USER_A,
        trackingNumber: "NL20260018-1",
        subject: "Damietta Sea & Customs",
        description: "Import spares",
        operationType: "import",
        status: "processing",
        ucrStatus: "provided_by_admin",
        ucrValue: "ACID-2026-0018",
        complianceNumber: "ACID-2026-0018",
        services: [SVC_A1],
        timeline: [{ eventId: "tl_init", status: "submitted", title: "Submitted", createdAt: "2026-12-20T09:00:00.000Z" }],
        createdAt: "2026-12-20T09:00:00.000Z",
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO request_services (id, data) VALUES (?, ?)").bind(
      SVC_A1,
      JSON.stringify({ _id: SVC_A1, requestId: REQ_A1, serviceKey: "sea_freight", status: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare(
      `INSERT INTO shipment_records (
        id, revision, shipment_date, booking, number_46, ucr, shipping_line,
        container_count, container_size, export_invoice, broker, shipper,
        port_of_loading, port_of_discharge, item_name, hs_code, updated_by, containers_json
      ) VALUES (?, 1, '2026-12-21', 'MSCUDAM0018', '', 'ACID-2026-0018', 'MSC', 2, '40ft', '', '', 'Alpha Freight', 'Shanghai', 'Damietta', 'Spares', '8409', ?, '["MSCU1110018","MSCU2220018"]')`,
    ).bind("ship_mob018_a1", STAFF_U),
    db.prepare("INSERT INTO quotes (id, data) VALUES (?, ?)").bind(
      QT_A1,
      JSON.stringify({ _id: QT_A1, requestId: REQ_A1, customerId: CUST_A, quoteNumber: "NL-QT-2026-000018", status: "accepted", totalAmount: 55000, currency: "EGP", validUntil: "2027-02-01T00:00:00.000Z", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO documents (id, data) VALUES (?, ?)").bind(
      DOC_A1,
      JSON.stringify({ _id: DOC_A1, customerId: CUST_A, entityType: "CustomerRequest", entityId: REQ_A1, documentPurpose: "final_shipment", title: "Final Release Order", fileName: "release-18.pdf", mimeType: "application/pdf", fileSize: 1024, status: "approved", isArchived: false, createdAt: now, updatedAt: now }),
    ),
    // Request A2: NO UCR, NO shipment_records row, NO booking, NO containers
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      REQ_A2,
      JSON.stringify({ _id: REQ_A2, customerId: CUST_A, requestedBy: USER_A, trackingNumber: "NL20260019-1", subject: "Fresh Inquiry", operationType: "export", status: "document_required", ucrStatus: "requested_from_customer", services: [], timeline: [], createdAt: now, updatedAt: now }),
    ),
    // Request B1: belongs to Company B
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      REQ_B1,
      JSON.stringify({ _id: REQ_B1, customerId: CUST_B, trackingNumber: "NL20269918-1", subject: "Beta Private Cargo", operationType: "import", status: "processing", services: [], createdAt: now, updatedAt: now }),
    ),
  ])

  const tokenA = await createAccessToken({ userId: USER_A, email: "alpha@mob018.test", role: "customer_admin", customerId: CUST_A, firstName: "Alpha", lastName: "Client" })
  const tokenStaff = await createAccessToken({ userId: STAFF_U, email: "ops@mob018.test", role: "super_admin", firstName: "Ops", lastName: "Lead" })
  cookieA = `${ACCESS_COOKIE_NAME}=${tokenA}`
  cookieStaff = `${ACCESS_COOKIE_NAME}=${tokenStaff}`
})

after(async () => {
  process.env.JWT_SECRET = originalJwtSecret
  if (simulator) await simulator.dispose()
})

test("MOB-018 D1: cold-start single request tracking reflects staff stage update order & date, keeps missing UCR/containers null, and blocks Company B", async () => {
  const workflow = createD1WorkflowHandler(db)
  const call = async (action, id, cookie = cookieA) => {
    const res = await workflow({
      action,
      id,
      request: new Request(`https://nilelinklogistics.com/api/portal/requests/${id}`, {
        method: "GET",
        headers: { cookie },
      }),
    })
    if (!res.ok) throw Object.assign(new Error(`HTTP_${res.status}`), { httpStatus: res.status })
    return res.json()
  }

  // 1. Cold-start load of Request A1: exact separated identifiers + linked quote + final doc
  const beforeUpdate = await loadSingleRequestDetails({
    requestId: REQ_A1,
    fetchTracking: (id) => call("request-tracking", id),
    fetchQuotes: (id) => call("request-quotes", id),
    fetchInvoices: async () => ({ invoices: [] }),
    fetchFinalDocuments: (id) => call("request-final-documents", id),
  })
  assert.equal(beforeUpdate.identifiers.requestNumber, "NL20260018-1")
  assert.equal(beforeUpdate.identifiers.ucr, "ACID-2026-0018")
  assert.equal(beforeUpdate.identifiers.bookingNumber, "MSCUDAM0018")
  assert.deepEqual(beforeUpdate.identifiers.containers, ["MSCU1110018", "MSCU2220018"])
  assert.equal(beforeUpdate.quote?.id, QT_A1)
  assert.equal(beforeUpdate.finalDocuments[0]?.id, DOC_A1)
  assert.equal(beforeUpdate.serviceTracking[0].stages[0].status, "not_started")

  // 2. Staff marks Stage 0 completed on server -> customer immediately sees Stage 0 completed with exact server completedAt while Stage 1 stays not_started
  const firstStageKey = beforeUpdate.serviceTracking[0].stages[0].stageKey
  const staffUpdateRes = await workflow({
    action: "admin-request-tracking",
    id: REQ_A1,
    request: new Request(`https://nilelinklogistics.com/api/admin/requests/${REQ_A1}/tracking`, {
      method: "PUT",
      headers: {
        cookie: cookieStaff,
        origin: "https://nilelinklogistics.com",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        serviceId: SVC_A1,
        stageKey: firstStageKey,
        status: "completed",
        revision: 0,
        staffNote: "Confirmed by ops team",
      }),
    }),
  })
  assert.equal(staffUpdateRes.status, 200)

  const afterUpdate = await loadSingleRequestDetails({
    requestId: REQ_A1,
    fetchTracking: (id) => call("request-tracking", id),
    fetchQuotes: (id) => call("request-quotes", id),
    fetchInvoices: async () => ({ invoices: [] }),
    fetchFinalDocuments: (id) => call("request-final-documents", id),
  })
  assert.equal(afterUpdate.serviceTracking[0].stages[0].status, "completed")
  assert.ok(afterUpdate.serviceTracking[0].stages[0].completedAt)
  assert.equal(afterUpdate.serviceTracking[0].stages[1].status, "not_started")
  assert.equal(afterUpdate.serviceTracking[0].stages[1].completedAt, null)

  // 3. Request A2 (no UCR / no shipment) -> strictly null/empty, ZERO fake values!
  const noUcrData = await loadSingleRequestDetails({
    requestId: REQ_A2,
    fetchTracking: (id) => call("request-tracking", id),
    fetchQuotes: (id) => call("request-quotes", id),
    fetchInvoices: async () => ({ invoices: [] }),
    fetchFinalDocuments: (id) => call("request-final-documents", id),
  })
  assert.equal(noUcrData.identifiers.requestNumber, "NL20260019-1")
  assert.equal(noUcrData.identifiers.ucr, null)
  assert.equal(noUcrData.identifiers.bookingNumber, null)
  assert.deepEqual(noUcrData.identifiers.containers, [])

  // 4. Company A attempting to open Company B's Request B1 -> strictly rejected (403/404)
  await assert.rejects(() => call("request-tracking", REQ_B1, cookieA), (err) => err.httpStatus === 403 || err.httpStatus === 404)
})
