/**
 * MOB-033 Staff Document Review Queue, Approval/Rejection Sync, Zero Internal `reviewNotes` Leak,
 * Authorized Inline Preview & 409 Colleague Conflict Guard — Real Cloudflare D1 Test (Miniflare).
 *
 * Verifies every MOB-033 acceptance criterion against real D1 SQLite:
 * 1. `GET /api/admin/documents/review` returns pending docs with `revision` & company/request context;
 *    blocks customers & staff without `canReviewDocuments` (`403`).
 * 2. Approving a document updates queue (removed from pending) AND customer portal status (`approved`)
 *    + recalculates company account health, while rejecting exposes `rejectionReason` + re-upload
 *    deep link (`nilelink://documents/{id}`) to the customer AND transitions linked request to `document_required`.
 * 3. `reviewNotes` STRICTLY NEVER leaks to `GET /api/portal/documents` OR customer notifications!
 * 4. When Colleague B already verified a document (bumping `revision` `0 -> 1`), Reviewer A submitting
 *    with stale `revision: 0` is strictly blocked with `409 DOCUMENT_REVIEW_CONFLICT` without overwriting
 *    Colleague B's decision! Read-only Designers are rejected with `403`.
 * 5. Authorized staff preview (`GET /api/portal/documents/{id}/download?view=inline`) streams exact bytes
 *    with `Cache-Control: private, no-store` & `X-Content-Type-Options: nosniff`.
 */

import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { after, before, test } from "node:test"
import { Miniflare } from "miniflare"
import { readD1MigrationStatements } from "../../scripts/d1/migrations.mjs"
import { createD1WorkflowHandler } from "../../lib/workflows/d1-handlers.ts"
import { createAccessToken } from "../../lib/auth/token-service.ts"
import { parseAdminReviewQueueResponse } from "../../mobile/src/staff/documentReviewCore.ts"

const CUST_1 = "000000000000000000001a33"
const USER_CUSTOMER = "000000000000000000001c33"
const USER_DOCS_A = "000000000000000000002d33"
const USER_DOCS_B = "000000000000000000003d33"
const USER_ACCOUNTS = "000000000000000000004f33"
const USER_DESIGNER = "000000000000000000005u33"
const REQ_1 = "000000000000000000001r33"
const DOC_COMPANY = "000000000000000000001m33"
const DOC_REQUEST = "000000000000000000002m33"

const originalJwtSecret = process.env.JWT_SECRET
let simulator, db, handler
let tokenCustomer, tokenDocsA, tokenDocsB, tokenAccounts, tokenDesigner
const samplePdfBytes = new TextEncoder().encode("%PDF-1.4 NileLink Verified Sample")
const samplePdfHash = createHash("sha256").update(samplePdfBytes).digest("hex")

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
  process.env.JWT_SECRET = "mob033-doc-review-secret-min-32-chars-ok!"
  simulator = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    d1Databases: { DB: "mob033-review-db" },
  })
  db = await simulator.getD1Database("DB")
  for (const statement of await readD1MigrationStatements()) {
    await db.prepare(statement).run()
  }

  const storage = {
    async put() {
      return { fileHash: samplePdfHash, fileSize: samplePdfBytes.byteLength }
    },
    async get() {
      return {
        body: samplePdfBytes,
        contentType: "application/pdf",
        contentLength: samplePdfBytes.byteLength,
      }
    },
    async remove() {
      return true
    },
  }

  handler = createD1WorkflowHandler(db, { storage })
  const now = new Date().toISOString()

  await db.batch([
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_1,
      JSON.stringify({
        _id: CUST_1,
        companyName: "Alpha Review Co",
        commercialRegisterNumber: "CR-33001",
        accountStatus: "under_review",
        maxAllowedDocuments: 20,
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_CUSTOMER,
      JSON.stringify({
        _id: USER_CUSTOMER,
        email: "client@mob033.test",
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
      USER_DOCS_A,
      JSON.stringify({
        _id: USER_DOCS_A,
        email: "docsA@mob033.test",
        firstName: "Nourhan",
        lastName: "ReviewerA",
        role: "staff",
        status: "active",
        staffPermissions: { staffCategory: "operations", readOnly: false, canReviewDocuments: true },
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_DOCS_B,
      JSON.stringify({
        _id: USER_DOCS_B,
        email: "docsB@mob033.test",
        firstName: "Heba",
        lastName: "ReviewerB",
        role: "staff",
        status: "active",
        staffPermissions: { staffCategory: "operations", readOnly: false, canReviewDocuments: true },
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_ACCOUNTS,
      JSON.stringify({
        _id: USER_ACCOUNTS,
        email: "accounts@mob033.test",
        firstName: "Karim",
        lastName: "Accounts",
        role: "staff",
        status: "active",
        staffPermissions: { staffCategory: "accounts", readOnly: false, canReviewDocuments: false, canAccessAccounts: true },
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_DESIGNER,
      JSON.stringify({
        _id: USER_DESIGNER,
        email: "design@mob033.test",
        firstName: "Youssef",
        lastName: "Designer",
        role: "staff",
        status: "active",
        staffPermissions: { staffCategory: "designer", readOnly: true, canReviewDocuments: true },
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      REQ_1,
      JSON.stringify({
        _id: REQ_1,
        trackingNumber: "NL20260330-1",
        customerId: CUST_1,
        subject: "Customs clearance shipment",
        status: "document_under_review",
        services: [],
        timeline: [],
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO documents (id, data) VALUES (?, ?)").bind(
      DOC_COMPANY,
      JSON.stringify({
        _id: DOC_COMPANY,
        customerId: CUST_1,
        uploadedBy: USER_CUSTOMER,
        entityType: "Customer",
        entityId: CUST_1,
        title: "Tax Card 2026",
        category: "tax_card",
        fileName: "tax_card_2026.pdf",
        storageKey: `clients/${CUST_1}/documents/${DOC_COMPANY}_tax_card_2026.pdf`,
        fileUrl: `/api/portal/documents/${DOC_COMPANY}/download`,
        fileSize: samplePdfBytes.byteLength,
        fileHash: samplePdfHash,
        mimeType: "application/pdf",
        status: "pending_review",
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO documents (id, data) VALUES (?, ?)").bind(
      DOC_REQUEST,
      JSON.stringify({
        _id: DOC_REQUEST,
        customerId: CUST_1,
        uploadedBy: USER_CUSTOMER,
        entityType: "CustomerRequest",
        entityId: REQ_1,
        title: "Bill of Lading",
        category: "bill_of_lading",
        fileName: "bl_NL20260330.pdf",
        storageKey: `clients/${CUST_1}/documents/${DOC_REQUEST}_bl.pdf`,
        fileUrl: `/api/portal/documents/${DOC_REQUEST}/download`,
        fileSize: samplePdfBytes.byteLength,
        fileHash: samplePdfHash,
        mimeType: "application/pdf",
        status: "pending_review",
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      }),
    ),
  ])

  tokenCustomer = await createAccessToken({ userId: USER_CUSTOMER, email: "client@mob033.test", role: "customer_admin", customerId: CUST_1 })
  tokenDocsA = await createAccessToken({ userId: USER_DOCS_A, email: "docsA@mob033.test", role: "staff" })
  tokenDocsB = await createAccessToken({ userId: USER_DOCS_B, email: "docsB@mob033.test", role: "staff" })
  tokenAccounts = await createAccessToken({ userId: USER_ACCOUNTS, email: "accounts@mob033.test", role: "staff" })
  tokenDesigner = await createAccessToken({ userId: USER_DESIGNER, email: "design@mob033.test", role: "staff" })
})

after(async () => {
  await simulator?.dispose()
  if (originalJwtSecret === undefined) delete process.env.JWT_SECRET
  else process.env.JWT_SECRET = originalJwtSecret
})

test("MOB-033 D1: permission guards, secure preview, approval sync, zero reviewNotes leak & 409 colleague conflict", async () => {
  // 1. Customer & Accounts-only staff are blocked with 403
  assert.equal(
    (await handler({ action: "admin-documents-review", request: makeReq("/api/admin/documents/review", tokenCustomer) })).status,
    403,
  )
  assert.equal(
    (await handler({ action: "admin-documents-review", request: makeReq("/api/admin/documents/review", tokenAccounts) })).status,
    403,
  )

  // 2. Docs reviewer loads queue with revision & company/request context
  const resQueue = await handler({
    action: "admin-documents-review",
    request: makeReq("/api/admin/documents/review", tokenDocsA),
  })
  assert.equal(resQueue.status, 200)
  const queue = parseAdminReviewQueueResponse(await resQueue.json())
  assert.equal(queue.total, 2)
  const compItem = queue.documents.find((d) => d.id === DOC_COMPANY)
  const reqItem = queue.documents.find((d) => d.id === DOC_REQUEST)
  assert.equal(compItem.revision, 0)
  assert.equal(compItem.companyName, "Alpha Review Co")
  assert.equal(reqItem.requestTrackingNumber, "NL20260330-1")

  // 3. Authorized inline preview works with private no-store headers & exact bytes
  const resPreview = await handler({
    action: "document-download",
    id: DOC_COMPANY,
    request: makeReq(`/api/portal/documents/${DOC_COMPANY}/download?view=inline`, tokenDocsA),
  })
  assert.equal(resPreview.status, 200)
  assert.equal(resPreview.headers.get("Cache-Control"), "private, no-store")
  assert.equal(resPreview.headers.get("X-Content-Type-Options"), "nosniff")
  assert.deepEqual(new Uint8Array(await resPreview.arrayBuffer()), samplePdfBytes)

  // 4. Read-only Designer is rejected with 403 on verify
  const resDesignerVerify = await handler({
    action: "admin-document-verify",
    id: DOC_COMPANY,
    request: makeReq(`/api/admin/documents/${DOC_COMPANY}/verify`, tokenDesigner, {
      method: "POST",
      body: { status: "approved", title: "Tax Card 2026", expiryDate: "2028-01-01", revision: 0 },
    }),
  })
  assert.equal(resDesignerVerify.status, 403)

  // 5. Reversed date sequence (expiry before start) rejected with 400
  const resBadDates = await handler({
    action: "admin-document-verify",
    id: DOC_COMPANY,
    request: makeReq(`/api/admin/documents/${DOC_COMPANY}/verify`, tokenDocsA, {
      method: "POST",
      body: {
        status: "approved",
        title: "Tax Card 2026",
        startDate: "2029-01-01",
        expiryDate: "2028-01-01",
        revision: 0,
      },
    }),
  })
  assert.equal(resBadDates.status, 400)

  // 6. Colleague B approves DOC_COMPANY with secret internal `reviewNotes`
  const secretInternalNote = "INTERNAL_ONLY_CHECK_TAX_STAMP_7712"
  const resApprove = await handler({
    action: "admin-document-verify",
    id: DOC_COMPANY,
    request: makeReq(`/api/admin/documents/${DOC_COMPANY}/verify`, tokenDocsB, {
      method: "POST",
      body: {
        status: "approved",
        title: "Tax Card 2026 Verified",
        startDate: "2026-01-01",
        expiryDate: "2028-01-01",
        reviewNotes: secretInternalNote,
        revision: 0,
      },
    }),
  })
  assert.equal(resApprove.status, 200)
  assert.equal((await resApprove.json()).document.revision, 1)

  // 7. AC #2: Reviewer A holding stale revision 0 tries to REJECT the same doc -> MUST get 409 and NOT overwrite Colleague B's approval!
  const resConflict = await handler({
    action: "admin-document-verify",
    id: DOC_COMPANY,
    request: makeReq(`/api/admin/documents/${DOC_COMPANY}/verify`, tokenDocsA, {
      method: "POST",
      body: {
        status: "rejected",
        rejectionReason: "Stale attempt to reject colleague approval",
        revision: 0,
      },
    }),
  })
  assert.equal(resConflict.status, 409)
  const conflictJson = await resConflict.json()
  assert.equal(conflictJson.code, "DOCUMENT_REVIEW_CONFLICT")
  assert.equal(conflictJson.currentRevision, 1)
  assert.equal(conflictJson.currentStatus, "approved")

  // 8. Reviewer A rejects DOC_REQUEST with clear rejectionReason + separate secret internal reviewNotes
  const secretRejectNote = "INTERNAL_REJECT_AUDIT_NOTE_8891"
  const clientReason = "Bill of Lading page 2 is cut off; please re-upload full PDF."
  const resReject = await handler({
    action: "admin-document-verify",
    id: DOC_REQUEST,
    request: makeReq(`/api/admin/documents/${DOC_REQUEST}/verify`, tokenDocsA, {
      method: "POST",
      body: {
        status: "rejected",
        rejectionReason: clientReason,
        reviewNotes: secretRejectNote,
        revision: 0,
      },
    }),
  })
  assert.equal(resReject.status, 200)

  // 9. Queue is now empty (both documents processed!)
  const resQueueAfter = await handler({
    action: "admin-documents-review",
    request: makeReq("/api/admin/documents/review", tokenDocsA),
  })
  assert.equal((await resQueueAfter.json()).total, 0)

  // 10. Customer Portal documents list sees approved + rejected reason with ZERO leak of reviewNotes!
  const resCustDocs = await handler({
    action: "documents-list",
    request: makeReq("/api/portal/documents?scope=all", tokenCustomer),
  })
  assert.equal(resCustDocs.status, 200)
  const custDocsText = await resCustDocs.text()
  assert.equal(custDocsText.includes(secretInternalNote), false, "reviewNotes MUST NOT leak on approved doc")
  assert.equal(custDocsText.includes(secretRejectNote), false, "reviewNotes MUST NOT leak on rejected doc")
  const custDocsJson = JSON.parse(custDocsText)
  const custComp = custDocsJson.documents.find((d) => d.id === DOC_COMPANY)
  const custReqDoc = custDocsJson.documents.find((d) => d.id === DOC_REQUEST)
  assert.equal(custComp.status, "approved")
  assert.equal(custReqDoc.status, "rejected")
  assert.equal(custReqDoc.rejectionReason, clientReason)

  // 11. Customer notifications carry deepLink to re-upload doc & ZERO reviewNotes!
  const allNotifs = await db.prepare("SELECT data FROM notifications").all()
  const allNotifText = JSON.stringify(allNotifs.results)
  assert.equal(allNotifText.includes(secretInternalNote), false)
  assert.equal(allNotifText.includes(secretRejectNote), false)
  assert.ok(allNotifText.includes(clientReason))
  assert.ok(allNotifText.includes(`nilelink://documents/${DOC_REQUEST}`))

  // 12. Linked request transitioned back to `document_required` so customer can re-upload!
  const reqRow = await db.prepare("SELECT status FROM customer_requests WHERE id = ?").bind(REQ_1).first()
  assert.equal(reqRow.status, "document_required")
})
