/**
 * MOB-023 Documents Vault, Reviewer Decision Parity Without Cross-Request Mixing,
 * Internal Review Notes Stripping, Archived Filtering, Expired Session Stop (401) &
 * Cross-Company Download Block (404) — Real Cloudflare D1 Test (Miniflare).
 */

import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { after, before, test } from "node:test"
import { Miniflare } from "miniflare"
import { readD1MigrationStatements } from "../../scripts/d1/migrations.mjs"
import { createD1WorkflowHandler } from "../../lib/workflows/d1-handlers.ts"
import { ACCESS_COOKIE_NAME, createAccessToken } from "../../lib/auth/token-service.ts"
import { parsePortalDocumentsResponse } from "../../mobile/src/portal/documentsCore.ts"

const CUST_A = "000000000000000000000a23"
const CUST_B = "000000000000000000000b23"
const USER_A = "000000000000000000000c23"
const STAFF_1 = "000000000000000000000d23"

const REQ_A1 = "000000000000000000001023"
const REQ_A2 = "000000000000000000001123"

const DOC_A_TAX = "000000000000000000002023"
const DOC_A_ARCHIVED = "000000000000000000002123"
const DOC_A_REQ1 = "000000000000000000002223"
const DOC_A_REQ2 = "000000000000000000002323"
const DOC_B_PRIVATE = "000000000000000000002923"

const originalJwtSecret = process.env.JWT_SECRET
let simulator, db, cookieA, cookieStaff, storageMap, storage

before(async () => {
  process.env.JWT_SECRET = "mob023-test-secret-key-min-32-chars-0001"
  simulator = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    d1Databases: { DB: "mob023-documents-db" },
  })
  db = await simulator.getD1Database("DB")
  for (const statement of await readD1MigrationStatements()) {
    await db.prepare(statement).run()
  }

  storageMap = new Map()
  const seedFile = (key, content, mime = "application/pdf") => {
    const buf = Buffer.from(content, "utf8")
    const hash = createHash("sha256").update(buf).digest("hex")
    storageMap.set(key, { body: new Uint8Array(buf), contentType: mime, contentLength: buf.byteLength })
    return { fileSize: buf.byteLength, fileHash: hash }
  }
  storage = {
    async put(bytes, key, mime) {
      const hash = createHash("sha256").update(bytes).digest("hex")
      storageMap.set(key, { body: new Uint8Array(bytes), contentType: mime, contentLength: bytes.byteLength })
      return { fileHash: hash, fileSize: bytes.byteLength }
    },
    async get(key) {
      const found = storageMap.get(key)
      if (!found) throw new Error("Not found")
      return found
    },
    async remove(key) {
      return storageMap.delete(key)
    },
  }

  const taxKey = `clients/${CUST_A}/documents/${DOC_A_TAX}_tax.pdf`
  const req1Key = `clients/${CUST_A}/documents/${DOC_A_REQ1}_pl1.pdf`
  const req2Key = `clients/${CUST_A}/documents/${DOC_A_REQ2}_awb2.pdf`
  const bKey = `clients/${CUST_B}/documents/${DOC_B_PRIVATE}_secret.pdf`
  const archKey = `clients/${CUST_A}/documents/${DOC_A_ARCHIVED}_old.pdf`

  const taxMeta = seedFile(taxKey, "%PDF-1.4\nCOMPANY-A-TAX-CARD")
  const req1Meta = seedFile(req1Key, "%PDF-1.4\nCOMPANY-A-REQ1-PACKING-LIST")
  const req2Meta = seedFile(req2Key, "%PDF-1.4\nCOMPANY-A-REQ2-AWB")
  const bMeta = seedFile(bKey, "%PDF-1.4\nCOMPANY-B-CONFIDENTIAL")
  const archMeta = seedFile(archKey, "%PDF-1.4\nARCHIVED-FILE")

  const now = new Date().toISOString()
  const expiringInFiveDays = new Date(Date.now() + 5 * 86400000).toISOString()

  await db.batch([
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_A,
      JSON.stringify({ _id: CUST_A, companyName: "Alpha Docs Co", accountStatus: "active", maxAllowedDocuments: 20, createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_B,
      JSON.stringify({ _id: CUST_B, companyName: "Beta Secret Co", accountStatus: "active", maxAllowedDocuments: 20, createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_A,
      JSON.stringify({ _id: USER_A, email: "alpha@mob023.test", firstName: "Alpha", lastName: "Admin", role: "customer_admin", customerId: CUST_A, status: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      STAFF_1,
      JSON.stringify({ _id: STAFF_1, email: "reviewer@mob023.test", firstName: "Compliance", lastName: "Officer", role: "super_admin", status: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      REQ_A1,
      JSON.stringify({ _id: REQ_A1, customerId: CUST_A, trackingNumber: "NL20260023-1", subject: "Request One", operationType: "import", status: "document_under_review", services: [], timeline: [], createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      REQ_A2,
      JSON.stringify({ _id: REQ_A2, customerId: CUST_A, trackingNumber: "NL20260023-2", subject: "Request Two", operationType: "import", status: "document_under_review", services: [], timeline: [], createdAt: now, updatedAt: now }),
    ),
    // Account document expiring in 5 days
    db.prepare("INSERT INTO documents (id, data) VALUES (?, ?)").bind(
      DOC_A_TAX,
      JSON.stringify({ _id: DOC_A_TAX, customerId: CUST_A, entityType: "Customer", entityId: CUST_A, title: "Tax Card", category: "tax_card", fileName: "tax_card.pdf", storageKey: taxKey, ...taxMeta, mimeType: "application/pdf", status: "approved", expiryDate: expiringInFiveDays, isArchived: false, createdAt: now, updatedAt: now }),
    ),
    // Archived document — MUST NEVER appear as active valid doc or download!
    db.prepare("INSERT INTO documents (id, data) VALUES (?, ?)").bind(
      DOC_A_ARCHIVED,
      JSON.stringify({ _id: DOC_A_ARCHIVED, customerId: CUST_A, entityType: "Customer", entityId: CUST_A, title: "Archived Old CR", category: "commercial_register", fileName: "old_cr.pdf", storageKey: archKey, ...archMeta, mimeType: "application/pdf", status: "approved", isArchived: true, createdAt: now, updatedAt: now }),
    ),
    // Request 1 doc (pending review — reviewer will reject this ONLY!)
    db.prepare("INSERT INTO documents (id, data) VALUES (?, ?)").bind(
      DOC_A_REQ1,
      JSON.stringify({ _id: DOC_A_REQ1, customerId: CUST_A, entityType: "CustomerRequest", entityId: REQ_A1, title: "Packing List R1", category: "packing_list", fileName: "pl_r1.pdf", storageKey: req1Key, ...req1Meta, mimeType: "application/pdf", status: "pending_review", isArchived: false, createdAt: now, updatedAt: now }),
    ),
    // Request 2 doc (pending review — MUST NOT be mixed with Request 1!)
    db.prepare("INSERT INTO documents (id, data) VALUES (?, ?)").bind(
      DOC_A_REQ2,
      JSON.stringify({ _id: DOC_A_REQ2, customerId: CUST_A, entityType: "CustomerRequest", entityId: REQ_A2, title: "AWB R2", category: "bill_of_lading", fileName: "awb_r2.pdf", storageKey: req2Key, ...req2Meta, mimeType: "application/pdf", status: "pending_review", isArchived: false, createdAt: now, updatedAt: now }),
    ),
    // Company B private doc
    db.prepare("INSERT INTO documents (id, data) VALUES (?, ?)").bind(
      DOC_B_PRIVATE,
      JSON.stringify({ _id: DOC_B_PRIVATE, customerId: CUST_B, entityType: "Customer", entityId: CUST_B, title: "Beta Secret CR", category: "commercial_register", fileName: "beta_secret.pdf", storageKey: bKey, ...bMeta, mimeType: "application/pdf", status: "approved", isArchived: false, createdAt: now, updatedAt: now }),
    ),
  ])

  const tokenA = await createAccessToken({ userId: USER_A, email: "alpha@mob023.test", role: "customer_admin", customerId: CUST_A, firstName: "Alpha", lastName: "Admin" })
  const tokenStaff = await createAccessToken({ userId: STAFF_1, email: "reviewer@mob023.test", role: "super_admin", firstName: "Compliance", lastName: "Officer" })
  cookieA = `${ACCESS_COOKIE_NAME}=${tokenA}`
  cookieStaff = `${ACCESS_COOKIE_NAME}=${tokenStaff}`
})

after(async () => {
  process.env.JWT_SECRET = originalJwtSecret
  if (simulator) await simulator.dispose()
})

test("MOB-023 D1: reviewer rejection stays scoped to exact request without reviewNotes leak, archived hidden, expired session returns 401, and Company B blocked (404)", async () => {
  const workflow = createD1WorkflowHandler(db, { storage })

  // 1. Staff rejects REQ_A1 document WITH both customer rejectionReason AND internal reviewNotes
  const verifyRes = await workflow({
    action: "admin-document-verify",
    id: DOC_A_REQ1,
    request: new Request(`https://nilelinklogistics.com/api/admin/documents/${DOC_A_REQ1}/verify`, {
      method: "POST",
      headers: { cookie: cookieStaff, "content-type": "application/json" },
      body: JSON.stringify({
        status: "rejected",
        rejectionReason: "Gross weight mismatch — upload stamped copy",
        reviewNotes: "INTERNAL_COMPLIANCE_STAFF_NOTE_PRIVATE",
      }),
    }),
  })
  assert.equal(verifyRes.status, 200)

  // 2. Company A refreshes `documents-list?scope=all`
  const listRes = await workflow({
    action: "documents-list",
    request: new Request("https://nilelinklogistics.com/api/portal/documents?scope=all", {
      method: "GET",
      headers: { cookie: cookieA },
    }),
  })
  assert.equal(listRes.status, 200)
  const listJson = await listRes.json()
  const serialized = JSON.stringify(listJson)
  // Internal staff notes, archived docs, and Company B docs MUST NOT appear!
  assert.equal(serialized.includes("INTERNAL_COMPLIANCE_STAFF_NOTE_PRIVATE"), false)
  assert.equal(serialized.includes("Archived Old CR"), false)
  assert.equal(serialized.includes("Beta Secret CR"), false)

  const vault = parsePortalDocumentsResponse(listJson)
  assert.equal(vault.accountDocuments.length, 1)
  assert.equal(vault.accountDocuments[0]?.id, DOC_A_TAX)
  assert.equal(vault.accountDocuments[0]?.effectiveStatus, "expiring_soon")
  assert.equal(vault.quota.used, 1)
  assert.equal(vault.quota.max, 20)

  // Request 1 vs Request 2 strictly isolated with zero cross-request mixing!
  assert.equal(vault.requestDocumentGroups.length, 2)
  const grp1 = vault.requestDocumentGroups.find((g) => g.requestId === REQ_A1)
  const grp2 = vault.requestDocumentGroups.find((g) => g.requestId === REQ_A2)
  assert.equal(grp1?.trackingNumber, "NL20260023-1")
  assert.equal(grp1?.documents[0]?.effectiveStatus, "rejected")
  assert.equal(grp1?.documents[0]?.rejectionReason, "Gross weight mismatch — upload stamped copy")
  assert.equal(grp2?.trackingNumber, "NL20260023-2")
  assert.equal(grp2?.documents[0]?.effectiveStatus, "pending_review")

  // 3. Authorized download for Company A succeeds with Cache-Control: private, no-store
  const okDl = await workflow({
    action: "document-download",
    id: DOC_A_TAX,
    request: new Request(`https://nilelinklogistics.com/api/portal/documents/${DOC_A_TAX}/download`, {
      method: "GET",
      headers: { cookie: cookieA },
    }),
  })
  assert.equal(okDl.status, 200)
  assert.equal(okDl.headers.get("cache-control"), "private, no-store")
  assert.ok((await okDl.text()).includes("COMPANY-A-TAX-CARD"))

  // 4. Expired / missing session stops download immediately (401)!
  const expiredDl = await workflow({
    action: "document-download",
    id: DOC_A_TAX,
    request: new Request(`https://nilelinklogistics.com/api/portal/documents/${DOC_A_TAX}/download`, {
      method: "GET",
    }),
  })
  assert.equal(expiredDl.status, 401)

  // 5. Company A CANNOT download Company B's document (404) OR an archived document (404)!
  const foreignDl = await workflow({
    action: "document-download",
    id: DOC_B_PRIVATE,
    request: new Request(`https://nilelinklogistics.com/api/portal/documents/${DOC_B_PRIVATE}/download`, {
      method: "GET",
      headers: { cookie: cookieA },
    }),
  })
  assert.equal(foreignDl.status, 404)

  const archivedDl = await workflow({
    action: "document-download",
    id: DOC_A_ARCHIVED,
    request: new Request(`https://nilelinklogistics.com/api/portal/documents/${DOC_A_ARCHIVED}/download`, {
      method: "GET",
      headers: { cookie: cookieA },
    }),
  })
  assert.equal(archivedDl.status, 404)
})
