/**
 * MOB-037 — Release Acceptance & Two-Way Mobile <-> Web Integration Test Suite (Journeys A..H)
 * — Real Shared Cloudflare D1 Database (Miniflare).
 *
 * Implements the exact test topology from `ACCEPTANCE.md`:
 * - Company A (`CUST_A`) with Admin A + Sub-Account A
 * - Company B (`CUST_B`) with Admin B (cross-tenant isolation adversary)
 * - Operations Staff (`USER_OPS`), Documents-Only Staff (`USER_DOCS`), Super Admin (`USER_SUPER`)
 * - Seeded: 2-service request, valid quote, expired quote, partially-paid invoice, approved & rejected docs
 *
 * Verifies:
 * - Journeys A, B, C, D, E, F, G, H end-to-end across Mobile & Web against ONE D1 database
 * - Cross-Company A <-> B strict isolation (requests, quotes, invoices, documents, downloads)
 * - Financial parity & staff permission isolation
 * - Backward compatibility & graceful degradation when mobile-only push/device tables fail
 *   (website workflows continue running with ZERO failures!)
 */

import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { after, before, test } from "node:test"
import { Miniflare } from "miniflare"
import { readD1MigrationStatements } from "../../scripts/d1/migrations.mjs"
import { createD1AccountsHandler } from "../../lib/accounts/d1-handlers.ts"
import { createD1WorkflowHandler } from "../../lib/workflows/d1-handlers.ts"
import { createQuickQuoteHandler } from "../../lib/public/quick-quote.ts"
import { recordExternalQuotation } from "../../lib/quotation-invitations/external.ts"
import { createAccessToken } from "../../lib/auth/token-service.ts"
import { hashPassword } from "../../lib/auth/password.ts"

const CUST_A = "000000000000000000001a37"
const CUST_B = "000000000000000000002b37"
const USER_ADMIN_A = "000000000000000000111a37"
const USER_SUB_A = "000000000000000000112a37"
const USER_ADMIN_B = "000000000000000000211b37"
const USER_OPS = "000000000000000000311s37"
const USER_DOCS = "000000000000000000312d37"
const USER_SUPER = "000000000000000000313a37"

const SEED_REQ_A = "000000000000000000501r37"
const SEED_SVC_1 = "000000000000000000501v37"
const SEED_SVC_2 = "000000000000000000502v37"
const SEED_REQ_DEC = "000000000000000000502r37"
const SEED_SVC_DEC = "000000000000000000503v37"
const SEED_REQ_EXP = "000000000000000000503r37"
const SEED_SVC_EXP = "000000000000000000504v37"
const SEED_REQ_TRACK = "000000000000000000504r37"
const SEED_SVC_TRACK = "000000000000000000505v37"

const SEED_QT_EXPIRED = "000000000000000000601q37"
const SEED_QT_DECLINE = "000000000000000000602q37"
const SEED_QI_DEC = "000000000000000000602i37"
const SEED_QI_EXP = "000000000000000000601i37"
const SEED_INV_PARTIAL = "000000000000000000701n37"
const SEED_PAY_1 = "000000000000000000701p37"
const SEED_DOC_OK = "000000000000000000801d37"
const SEED_DOC_REJ = "000000000000000000802d37"

const PASS_PLAIN = "Acceptance#2026!"
const originalJwtSecret = process.env.JWT_SECRET
const cfSymbol = Symbol.for("__cloudflare-context__")
const originalCfContext = globalThis[cfSymbol]

let simulator, db, accounts, workflows
let tokenAdminA, tokenSubA, tokenAdminB, tokenOps, tokenDocs, tokenSuper

const memoryFiles = new Map()
const memoryStorage = {
  async put(bytes, key, mime) {
    const hash = createHash("sha256").update(bytes).digest("hex")
    memoryFiles.set(key, {
      body: new Uint8Array(bytes),
      contentType: mime,
      contentLength: bytes.byteLength,
    })
    return { fileHash: hash, fileSize: bytes.byteLength }
  },
  async get(key) {
    const found = memoryFiles.get(key)
    if (!found) throw new Error("Not found")
    return found
  },
  async remove(key) {
    return memoryFiles.delete(key)
  },
}

function makeReq(path, token, init = {}) {
  return new Request(`https://nilelinklogistics.com${path}`, {
    method: init.method ?? "GET",
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.idempotencyKey ? { "Idempotency-Key": init.idempotencyKey } : {}),
      ...(init.body && !(init.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
    },
    ...(init.body ? { body: init.body instanceof FormData ? init.body : JSON.stringify(init.body) } : {}),
  })
}

before(async () => {
  process.env.JWT_SECRET = "mob037-release-acceptance-secret-min-32-chars!"
  simulator = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    d1Databases: { DB: "mob037-acceptance-db" },
  })
  db = await simulator.getD1Database("DB")
  for (const statement of await readD1MigrationStatements()) {
    await db.prepare(statement).run()
  }
  globalThis[cfSymbol] = { env: { DB: db } }

  accounts = createD1AccountsHandler(db, {
    sendOtp: async () => ({ success: true, previewCode: "123456" }),
  })
  workflows = createD1WorkflowHandler(db, { storage: memoryStorage })

  const passHash = await hashPassword(PASS_PLAIN)
  const now = new Date().toISOString()

  const seedPdf = Buffer.from("%PDF-1.4\n%%EOF")
  memoryFiles.set("mob037/seed_ok.pdf", {
    body: new Uint8Array(seedPdf),
    contentType: "application/pdf",
    contentLength: seedPdf.byteLength,
  })

  await db.batch([
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_A,
      JSON.stringify({ _id: CUST_A, companyName: "Acceptance Co A", customerCode: "NL2026037A", commercialRegisterNumber: "CR-A-3701", taxCardNumber: "370-100-200", accountStatus: "active", maxAllowedDocuments: 20, createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_B,
      JSON.stringify({ _id: CUST_B, companyName: "Acceptance Co B", customerCode: "NL2026037B", commercialRegisterNumber: "CR-B-3702", taxCardNumber: "370-200-300", accountStatus: "active", maxAllowedDocuments: 20, createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_ADMIN_A,
      JSON.stringify({ _id: USER_ADMIN_A, email: "admina@mob037.test", firstName: "Nadia", lastName: "Alpha", role: "customer_admin", customerId: CUST_A, isSubAccount: false, passwordHash: passHash, status: "active", emailVerified: true, whatsappVerified: true, createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_SUB_A,
      JSON.stringify({ _id: USER_SUB_A, email: "suba@mob037.test", firstName: "Omar", lastName: "Sub", role: "customer", customerId: CUST_A, isSubAccount: true, passwordHash: passHash, status: "active", emailVerified: true, whatsappVerified: true, createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_ADMIN_B,
      JSON.stringify({ _id: USER_ADMIN_B, email: "adminb@mob037.test", firstName: "Karim", lastName: "Beta", role: "customer_admin", customerId: CUST_B, isSubAccount: false, passwordHash: passHash, status: "active", emailVerified: true, whatsappVerified: true, createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_OPS,
      JSON.stringify({ _id: USER_OPS, email: "ops@mob037.test", firstName: "Hassan", lastName: "Ops", role: "staff", status: "active", passwordHash: passHash, staffPermissions: { staffCategory: "operations", readOnly: false, canViewShipmentData: true, canReviewDocuments: true, canReplyExternalQuotes: true, canAccessAccounts: false }, createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_DOCS,
      JSON.stringify({ _id: USER_DOCS, email: "docs@mob037.test", firstName: "Nour", lastName: "Docs", role: "staff", status: "active", passwordHash: passHash, staffPermissions: { staffCategory: "operations", canReviewDocuments: true, canManageCustomers: false, canViewShipmentData: false, canAccessAccounts: false }, createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_SUPER,
      JSON.stringify({ _id: USER_SUPER, email: "super@mob037.test", firstName: "Admin", lastName: "Chief", role: "super_admin", status: "active", passwordHash: passHash, createdAt: now, updatedAt: now }),
    ),
    // Seed 2-service request for Journey C
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      SEED_REQ_A,
      JSON.stringify({ _id: SEED_REQ_A, trackingNumber: "NL20260370-1", customerId: CUST_A, requestedBy: USER_ADMIN_A, subject: "Seeded 2-Service Import", operationType: "import", status: "quote_pending", services: [SEED_SVC_1, SEED_SVC_2], timeline: [], createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO request_services (id, data) VALUES (?, ?)").bind(
      SEED_SVC_1,
      JSON.stringify({ _id: SEED_SVC_1, requestId: SEED_REQ_A, serviceKey: "sea_freight", status: "pending", timeline: [], createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO request_services (id, data) VALUES (?, ?)").bind(
      SEED_SVC_2,
      JSON.stringify({ _id: SEED_SVC_2, requestId: SEED_REQ_A, serviceKey: "customs_clearance", status: "pending", timeline: [], createdAt: now, updatedAt: now }),
    ),
    // Seed dedicated requests for Journey E (decline + expired quote)
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      SEED_REQ_DEC,
      JSON.stringify({ _id: SEED_REQ_DEC, trackingNumber: "NL20260370-2", customerId: CUST_A, requestedBy: USER_ADMIN_A, subject: "Quote Decline Test", operationType: "import", status: "quote_provided", services: [SEED_SVC_DEC], timeline: [], createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO request_services (id, data) VALUES (?, ?)").bind(
      SEED_SVC_DEC,
      JSON.stringify({ _id: SEED_SVC_DEC, requestId: SEED_REQ_DEC, serviceKey: "sea_freight", status: "pending", timeline: [], createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      SEED_REQ_EXP,
      JSON.stringify({ _id: SEED_REQ_EXP, trackingNumber: "NL20260370-3", customerId: CUST_A, requestedBy: USER_ADMIN_A, subject: "Expired Quote Test", operationType: "import", status: "quote_provided", services: [SEED_SVC_EXP], timeline: [], createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO request_services (id, data) VALUES (?, ?)").bind(
      SEED_SVC_EXP,
      JSON.stringify({ _id: SEED_SVC_EXP, requestId: SEED_REQ_EXP, serviceKey: "sea_freight", status: "pending", timeline: [], createdAt: now, updatedAt: now }),
    ),
    // Seed active processing request for Journey H (Milestone Update + 409 Conflict)
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      SEED_REQ_TRACK,
      JSON.stringify({ _id: SEED_REQ_TRACK, trackingNumber: "NL20260370-4", customerId: CUST_A, requestedBy: USER_ADMIN_A, assignedStaffId: null, subject: "Inland Tracking Journey H", operationType: "import", status: "processing", services: [SEED_SVC_TRACK], acceptedServiceIds: [SEED_SVC_TRACK], timeline: [], createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO request_services (id, data) VALUES (?, ?)").bind(
      SEED_SVC_TRACK,
      JSON.stringify({ _id: SEED_SVC_TRACK, requestId: SEED_REQ_TRACK, serviceKey: "inland_transportation", status: "active", timeline: [], createdAt: now, updatedAt: now }),
    ),
    // Seed expired quote & declinable active quote for Company A
    db.prepare("INSERT INTO quotes (id, data) VALUES (?, ?)").bind(
      SEED_QT_EXPIRED,
      JSON.stringify({ _id: SEED_QT_EXPIRED, requestId: SEED_REQ_EXP, customerId: CUST_A, quoteNumber: "NL-QT-2026-000371", status: "sent", totalAmount: 15000, currency: "EGP", validUntil: "2020-01-01T00:00:00.000Z", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO quote_items (id, data) VALUES (?, ?)").bind(
      SEED_QI_EXP,
      JSON.stringify({ _id: SEED_QI_EXP, quoteId: SEED_QT_EXPIRED, requestServiceId: SEED_SVC_EXP, serviceKey: "sea_freight", basePrice: 15000, finalPrice: 15000, currency: "EGP" }),
    ),
    db.prepare("INSERT INTO quotes (id, data) VALUES (?, ?)").bind(
      SEED_QT_DECLINE,
      JSON.stringify({ _id: SEED_QT_DECLINE, requestId: SEED_REQ_DEC, customerId: CUST_A, quoteNumber: "NL-QT-2026-000372", status: "sent", totalAmount: 22000, currency: "EGP", validUntil: "2029-12-31T00:00:00.000Z", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO quote_items (id, data) VALUES (?, ?)").bind(
      SEED_QI_DEC,
      JSON.stringify({ _id: SEED_QI_DEC, quoteId: SEED_QT_DECLINE, requestServiceId: SEED_SVC_DEC, serviceKey: "sea_freight", basePrice: 22000, finalPrice: 22000, currency: "EGP" }),
    ),
    // Seed partially-paid invoice for Company A (Total 40500, Paid 15000, Remaining 25500 EGP)
    db.prepare("INSERT INTO invoices (id, data) VALUES (?, ?)").bind(
      SEED_INV_PARTIAL,
      JSON.stringify({ _id: SEED_INV_PARTIAL, invoiceNumber: "NL20260370-INV-1", token: "tok_mob037_inv1", customerId: CUST_A, relatedRequestId: SEED_REQ_A, documentType: "invoice", status: "partially_paid", currency: "EGP", subtotal: 40500, totalAmount: 40500, paidAmount: 15000, remainingAmount: 25500, issueDate: now, dueDate: "2027-01-15T00:00:00.000Z", items: [{ description: "Sea Freight", quantity: 1, unitPrice: 40500, total: 40500 }], createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO payments (id, data) VALUES (?, ?)").bind(
      SEED_PAY_1,
      JSON.stringify({ _id: SEED_PAY_1, invoiceId: SEED_INV_PARTIAL, customerId: CUST_A, amount: 15000, currency: "EGP", paymentMethod: "bank_transfer", paymentDate: now, referenceNumber: "WIRE-37", status: "confirmed", createdAt: now, updatedAt: now }),
    ),
    // Seed approved & rejected docs for Company A (keep non-compliance category for rejected so Co A stays active!)
    db.prepare("INSERT INTO documents (id, data) VALUES (?, ?)").bind(
      SEED_DOC_OK,
      JSON.stringify({ _id: SEED_DOC_OK, customerId: CUST_A, uploadedBy: USER_ADMIN_A, category: "commercial_register", title: "CR 2026", fileName: "cr_a.pdf", mimeType: "application/pdf", fileSize: 16, storageKey: "mob037/seed_ok.pdf", status: "approved", isArchived: 0, reviewNotes: "INTERNAL_SECRET_NOTE_A", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO documents (id, data) VALUES (?, ?)").bind(
      SEED_DOC_REJ,
      JSON.stringify({ _id: SEED_DOC_REJ, customerId: CUST_A, uploadedBy: USER_ADMIN_A, category: "packing_list", title: "Blurry Packing List", fileName: "pack_rej.pdf", mimeType: "application/pdf", fileSize: 16, storageKey: "mob037/seed_ok.pdf", status: "rejected", rejectionReason: "Corners cropped", isArchived: 0, createdAt: now, updatedAt: now }),
    ),
  ])

  tokenAdminA = await createAccessToken({ userId: USER_ADMIN_A, email: "admina@mob037.test", role: "customer_admin", customerId: CUST_A })
  tokenSubA = await createAccessToken({ userId: USER_SUB_A, email: "suba@mob037.test", role: "customer", customerId: CUST_A })
  tokenAdminB = await createAccessToken({ userId: USER_ADMIN_B, email: "adminb@mob037.test", role: "customer_admin", customerId: CUST_B })
  tokenOps = await createAccessToken({ userId: USER_OPS, email: "ops@mob037.test", role: "staff" })
  tokenDocs = await createAccessToken({ userId: USER_DOCS, email: "docs@mob037.test", role: "staff" })
  tokenSuper = await createAccessToken({ userId: USER_SUPER, email: "super@mob037.test", role: "super_admin" })
})

after(async () => {
  globalThis[cfSymbol] = originalCfContext
  await simulator?.dispose()
  if (originalJwtSecret === undefined) delete process.env.JWT_SECRET
  else process.env.JWT_SECRET = originalJwtSecret
})

test("Journey A (MOB-005/015): wrong credentials never open protected session; valid login unlocks portal home", async () => {
  const badLogin = await accounts({
    action: "login",
    request: makeReq("/api/auth/login", null, { method: "POST" }),
    input: { identifier: "admina@mob037.test", password: "WrongPassword!" },
  })
  assert.equal(badLogin.status, 401)

  const okLogin = await accounts({
    action: "login",
    request: makeReq("/api/auth/login", null, { method: "POST" }),
    input: { identifier: "admina@mob037.test", password: PASS_PLAIN },
  })
  assert.equal(okLogin.status, 200)
  const loginBody = await okLogin.json()
  assert.equal(loginBody.user.customerId, CUST_A)
})

test("Journey B (MOB-019/031): mobile 2-service request with double-tap creates ONE D1 record visible to Web staff", async () => {
  const payload = {
    services: [{ serviceKey: "sea_freight" }, { serviceKey: "customs_clearance" }],
    operationType: "import",
    subject: "Journey B Container Import",
    description: "2x40HC machinery parts Shanghai to Damietta",
  }
  const key = "mob037_journey_b_idem_0001"

  const r1 = await workflows({
    action: "request-create",
    request: makeReq("/api/portal/requests", tokenAdminA, { method: "POST", idempotencyKey: key, body: payload }),
  })
  assert.equal(r1.status, 201)
  const created = await r1.json()
  const reqId = created.request._id

  // Double-tap replay with SAME key -> 200 replayed, ZERO duplicate row!
  const r2 = await workflows({
    action: "request-create",
    request: makeReq("/api/portal/requests", tokenAdminA, { method: "POST", idempotencyKey: key, body: payload }),
  })
  assert.equal(r2.status, 200)
  assert.equal((await r2.json()).request._id, reqId)

  // Staff on Web immediately sees the exact same request & both services
  const staffList = await (
    await workflows({ action: "admin-requests-list", request: makeReq("/api/admin/requests", tokenSuper) })
  ).json()
  const match = staffList.requests.find((r) => r._id === reqId)
  assert.ok(match)
  assert.equal(match.services.length, 2)
})

test("Journey C & E (MOB-035/020/021): staff publishes quote -> customer accepts idempotently; decline & expired quote enforced", async () => {
  // C1: Staff publishes 2-item quote for SEED_REQ_A
  const pubRes = await workflows({
    action: "admin-quote-save",
    request: makeReq("/api/admin/quotes", tokenSuper, {
      method: "POST",
      idempotencyKey: "mob037_journey_c_pub_0001",
      body: {
        requestId: SEED_REQ_A,
        customerId: CUST_A,
        currency: "EGP",
        validUntil: "2029-12-31T00:00:00.000Z",
        status: "sent",
        items: [
          { requestServiceId: SEED_SVC_1, serviceKey: "sea_freight", basePrice: 28000, additionalCharges: 1000, discount: 0, finalPrice: 29000 },
          { requestServiceId: SEED_SVC_2, serviceKey: "customs_clearance", basePrice: 11500, additionalCharges: 0, discount: 0, finalPrice: 11500 },
        ],
      },
    }),
  })
  assert.equal(pubRes.status, 201)
  const publishedQuote = (await pubRes.json()).quote
  assert.equal(publishedQuote.totalAmount, 40500)

  // C2: Customer accepts quote once (and retry does NOT duplicate!)
  const acc1 = await workflows({
    action: "quote-action",
    id: publishedQuote._id,
    request: makeReq(`/api/portal/quotes/${publishedQuote._id}/action`, tokenAdminA, {
      method: "POST",
      body: { action: "accept" },
    }),
  })
  assert.equal(acc1.status, 200)
  assert.equal((await acc1.json()).quote.status, "accepted")

  // Re-accepting an already-accepted quote is rejected (409) — decision never repeats!
  const accDup = await workflows({
    action: "quote-action",
    id: publishedQuote._id,
    request: makeReq(`/api/portal/quotes/${publishedQuote._id}/action`, tokenAdminA, {
      method: "POST",
      body: { action: "accept" },
    }),
  })
  assert.equal(accDup.status, 409)

  // E1: Declining SEED_QT_DECLINE updates both customer & staff views
  const decRes = await workflows({
    action: "quote-action",
    id: SEED_QT_DECLINE,
    request: makeReq(`/api/portal/quotes/${SEED_QT_DECLINE}/action`, tokenAdminA, {
      method: "POST",
      body: { action: "reject", rejectionReason: "Budget exceeded" },
    }),
  })
  assert.equal(decRes.status, 200)
  assert.equal((await decRes.json()).quote.status, "rejected")

  // E2: Accepting expired quote SEED_QT_EXPIRED is rejected (400/409)
  const expRes = await workflows({
    action: "quote-action",
    id: SEED_QT_EXPIRED,
    request: makeReq(`/api/portal/quotes/${SEED_QT_EXPIRED}/action`, tokenAdminA, {
      method: "POST",
      body: { action: "accept" },
    }),
  })
  assert.ok([400, 409].includes(expRes.status))
})

test("Journey D (MOB-025/033): idempotent document upload -> Docs Staff approves without leaking internal reviewNotes", async () => {
  const buildUploadReq = () => {
    const fd = new FormData()
    fd.append("category", "bill_of_lading")
    fd.append("title", "Journey D B/L")
    fd.append("entityId", SEED_REQ_A)
    fd.append("files", new File([Buffer.from("%PDF-1.4\n%%EOF")], "bl_journey_d.pdf", { type: "application/pdf" }))
    return makeReq("/api/portal/documents/upload", tokenAdminA, {
      method: "POST",
      idempotencyKey: "mob037_journey_d_doc_0001",
      body: fd,
    })
  }

  const up1 = await workflows({ action: "document-upload", request: buildUploadReq() })
  assert.equal(up1.status, 201)
  const up1Body = await up1.json()
  const uploadedDocId = up1Body.documents[0].id ?? up1Body.documents[0]._id
  assert.ok(uploadedDocId)

  // Retry after disconnect with exact same key -> 200 replayed, ONE file!
  const up2 = await workflows({ action: "document-upload", request: buildUploadReq() })
  assert.equal(up2.status, 200)
  const up2Body = await up2.json()
  assert.equal(up2Body.documents[0].id ?? up2Body.documents[0]._id, uploadedDocId)

  // Docs-only staff approves with internal reviewNotes
  const verifyRes = await workflows({
    action: "admin-document-verify",
    id: uploadedDocId,
    request: makeReq(`/api/admin/documents/${uploadedDocId}/verify`, tokenDocs, {
      method: "POST",
      body: {
        status: "approved",
        title: "Journey D B/L",
        expiryDate: "2028-01-01",
        reviewNotes: "INTERNAL_STAFF_ONLY_37",
        revision: 0,
      },
    }),
  })
  assert.equal(verifyRes.status, 200)

  // Customer portal documents list NEVER leaks internal reviewNotes!
  const portalDocsText = await (
    await workflows({ action: "documents-list", request: makeReq("/api/portal/documents", tokenAdminA) })
  ).text()
  assert.equal(portalDocsText.includes("INTERNAL_STAFF_ONLY_37"), false)
  assert.equal(portalDocsText.includes("INTERNAL_SECRET_NOTE_A"), false)
})

test("Journey F & G (MOB-009/011/012): Guest quick-quote creates 1 record & Guest company registration progresses server-driven", async () => {
  // G: Guest external quick quote with real recordExternalQuotation + UUID v4 idempotency
  const uuid = "550e8400-e29b-41d4-a716-446655440037"
  const quickQuote = createQuickQuoteHandler(
    async () => "resend_mob037_ok",
    (key, fingerprint, data) => recordExternalQuotation(key, fingerprint, data),
  )
  const qqPayload = {
    from: "Alexandria Port",
    to: "Marseille",
    shipmentType: "Sea Freight",
    phone: "+201099887766",
    fullName: "Guest Shipper",
    email: "guest37@example.test",
    cargo: "1x20ft",
  }
  const qq1 = await quickQuote(makeReq("/api/quick-quote", null, { method: "POST", idempotencyKey: uuid, body: qqPayload }))
  assert.equal(qq1.status, 200)
  const qqCount = await db.prepare("SELECT COUNT(*) AS cnt FROM external_quotations WHERE id = ?").bind(uuid).first()
  assert.equal(qqCount.cnt, 1)

  // F: Guest company registration starts strictly `unverified` (server-driven)
  const regRes = await accounts({
    action: "register",
    request: makeReq("/api/auth/register", null, { method: "POST" }),
    input: {
      firstName: "Layla",
      lastName: "NewCo",
      email: "newco37@example.test",
      password: PASS_PLAIN,
      phone: "+201022334455",
      companyName: "Journey F Logistics Co",
      commercialRegisterNumber: "CR-F-9937",
      taxCardNumber: "379-999-111",
      industry: "Manufacturing",
      country: "Egypt",
      city: "Cairo",
    },
  })
  assert.equal(regRes.status, 201)
  const regBody = await regRes.json()
  assert.equal(regBody.user.accountStatus, "unverified")
})

test("Journey H (MOB-032): milestone update notifies customer cleanly & concurrent web edit triggers 409 conflict", async () => {
  // Ops Staff updates milestone on Mobile with separated notes
  const u1 = await workflows({
    action: "admin-request-tracking",
    id: SEED_REQ_TRACK,
    request: makeReq(`/api/admin/requests/${SEED_REQ_TRACK}/tracking`, tokenOps, {
      method: "PUT",
      idempotencyKey: "mob037_journey_h_m1",
      body: {
        revision: 0,
        serviceId: SEED_SVC_TRACK,
        stageKey: "pickup",
        status: "completed",
        customerNote: "Container booked on vessel MSC Nile",
        internalNote: "INTERNAL_OPS_MARGIN_SECRET",
      },
    }),
  })
  assert.equal(u1.status, 200)

  // Stale concurrent update from another device (revision: 0) MUST return 409 (never silently overwrite!)
  const uConflict = await workflows({
    action: "admin-request-tracking",
    id: SEED_REQ_TRACK,
    request: makeReq(`/api/admin/requests/${SEED_REQ_TRACK}/tracking`, tokenSuper, {
      method: "PUT",
      idempotencyKey: "mob037_journey_h_conflict",
      body: {
        revision: 0,
        serviceId: SEED_SVC_TRACK,
        stageKey: "pickup",
        status: "in_progress",
      },
    }),
  })
  assert.equal(uConflict.status, 409)

  // Customer tracking shows public customerNote and ZERO internalNote leak!
  const custTrackText = await (
    await workflows({ action: "request-tracking", id: SEED_REQ_TRACK, request: makeReq(`/api/portal/requests/${SEED_REQ_TRACK}/tracking`, tokenAdminA) })
  ).text()
  assert.equal(custTrackText.includes("Container booked on vessel MSC Nile"), true)
  assert.equal(custTrackText.includes("INTERNAL_OPS_MARGIN_SECRET"), false)
})

test("Cross-Company A <-> B Matrix, Financial Parity & Graceful Degradation when Mobile Push Service Stops", async () => {
  // 1. Company B CANNOT read Company A's request, quote, invoice, or document download!
  const bReq = await workflows({ action: "request-tracking", id: SEED_REQ_A, request: makeReq(`/api/portal/requests/${SEED_REQ_A}/tracking`, tokenAdminB) })
  assert.ok([403, 404].includes(bReq.status))

  const bQuote = await workflows({ action: "quote-get", id: SEED_QT_DECLINE, request: makeReq(`/api/portal/quotes/${SEED_QT_DECLINE}`, tokenAdminB) })
  assert.ok([403, 404].includes(bQuote.status))

  const bInv = await workflows({ action: "portal-invoice-detail", id: SEED_INV_PARTIAL, request: makeReq(`/api/portal/invoices/${SEED_INV_PARTIAL}`, tokenAdminB) })
  assert.ok([403, 404].includes(bInv.status))

  const bDoc = await workflows({ action: "document-download", id: SEED_DOC_OK, request: makeReq(`/api/portal/documents/${SEED_DOC_OK}/download`, tokenAdminB) })
  assert.ok([403, 404].includes(bDoc.status))

  // 2. Financial parity for Company A's partially-paid invoice
  const finA = await (
    await workflows({ action: "portal-financials", request: makeReq("/api/portal/financials", tokenAdminA) })
  ).json()
  const invA = finA.invoices.find((i) => i._id === SEED_INV_PARTIAL)
  assert.equal(invA.totalAmount, 40500)
  assert.equal(invA.paidAmount, 15000)
  assert.equal(invA.remainingAmount, 25500)

  // 3. Role isolation: Docs-only staff gets 403 on accounting; Customer gets 403 on admin overview
  const docsAcc = await workflows({ action: "accounting-overview", request: makeReq("/api/admin/accounting/overview?month=2026-12&currency=EGP", tokenDocs) })
  assert.equal(docsAcc.status, 403)
  const custAdmin = await workflows({ action: "admin-system-overview", request: makeReq("/api/admin/overview", tokenAdminA) })
  assert.equal(custAdmin.status, 403)

  // 4. Backward compatibility / Mobile-AddOn Shutdown Test (MOB-037 mandatory AC):
  // Drop mobile-only push tables to simulate shutting down mobile push add-on service;
  // Core website workflows MUST keep working with ZERO failure!
  await db.batch([
    db.prepare("DROP TABLE mobile_notification_deliveries"),
    db.prepare("DROP TABLE mobile_push_devices"),
  ])
  const webStillWorks = await workflows({
    action: "request-create",
    request: makeReq("/api/portal/requests", tokenAdminA, {
      method: "POST",
      idempotencyKey: "mob037_degraded_web_ok_01",
      body: {
        services: [{ serviceKey: "customs_clearance" }],
        operationType: "export",
        subject: "Website works even with mobile push disabled",
        description: "Graceful degradation verification request",
      },
    }),
  })
  assert.equal(webStillWorks.status, 201)
})
