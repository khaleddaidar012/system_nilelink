/**
 * MOB-042 — Team Accounting (4 Modules), Currency Separation, Permissions, Customs Broker
 * Optional Fields/Custom Type, Carrier PDF Attachment, Customs FX Effective-Date Enforcement,
 * 3-Step Month Close (incl. Zero Balance), and English Multi-Page A4 PDF Export (125 entries!)
 * — Real Cloudflare D1 Test (Miniflare).
 */

import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { Miniflare } from "miniflare"
import { readD1MigrationStatements } from "../../scripts/d1/migrations.mjs"
import { createD1WorkflowHandler } from "../../lib/workflows/d1-handlers.ts"
import { createAccessToken } from "../../lib/auth/token-service.ts"

const CUST_1 = "000000000000000000001a42"
const USER_CUSTOMER = "000000000000000000001c42"
const USER_DOCS_STAFF = "000000000000000000002d42"
const USER_ACCOUNTS = "000000000000000000003f42"
const USER_LIMITED_ACC = "000000000000000000004l42"
const USER_DESIGNER = "000000000000000000005r42"
const USER_SUPER_ADMIN = "000000000000000000006s42"

const originalJwtSecret = process.env.JWT_SECRET
let simulator, db, handler
let tokenCustomer, tokenDocs, tokenAccounts, tokenLimited, tokenDesigner, tokenAdmin

const VALID_PDF_BASE64 = Buffer.from(
  "%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF",
  "utf8",
).toString("base64")

function makeReq(path, token, init = {}) {
  return new Request(`https://nilelinklogistics.com${path}`, {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.origin ? { Origin: init.origin } : {}),
      ...(init.idempotencyKey ? { "Idempotency-Key": init.idempotencyKey } : {}),
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
    ...(init.body ? { body: JSON.stringify(init.body) } : {}),
  })
}

before(async () => {
  process.env.JWT_SECRET = "mob042-accounting-secret-min-32-characters!!"
  simulator = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    d1Databases: { DB: "mob042-accounting-db" },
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
      JSON.stringify({ _id: CUST_1, companyName: "Delta Export Co", accountStatus: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_CUSTOMER,
      JSON.stringify({ _id: USER_CUSTOMER, email: "cust@mob042.test", firstName: "Client", lastName: "User", role: "customer_admin", customerId: CUST_1, status: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_DOCS_STAFF,
      JSON.stringify({
        _id: USER_DOCS_STAFF, email: "docs@mob042.test", firstName: "Nourhan", lastName: "Docs", role: "staff", status: "active",
        staffPermissions: { staffCategory: "operations", canAccessAccounts: false, canReviewDocuments: true },
        createdAt: now, updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_ACCOUNTS,
      JSON.stringify({
        _id: USER_ACCOUNTS, email: "acc@mob042.test", firstName: "Karim", lastName: "Accounts", role: "staff", status: "active",
        staffPermissions: { staffCategory: "accounts", canAccessAccounts: true, createInvoice: true, editInvoice: true, exportCustomerStatements: true },
        createdAt: now, updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_LIMITED_ACC,
      JSON.stringify({
        _id: USER_LIMITED_ACC, email: "limited@mob042.test", firstName: "Salma", lastName: "Limited", role: "staff", status: "active",
        staffPermissions: {
          staffCategory: "accounts",
          canAccessAccounts: true,
          createInvoice: true,
          editInvoice: false,
          canCloseAccountingMonth: false,
          exportCustomerStatements: true,
          accountingAllowedCategories: ["brokers"],
        },
        createdAt: now, updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_DESIGNER,
      JSON.stringify({
        _id: USER_DESIGNER, email: "design@mob042.test", firstName: "Youssef", lastName: "Designer", role: "staff", status: "active",
        staffPermissions: { staffCategory: "designer", readOnly: true, canAccessAccounts: true, exportCustomerStatements: false },
        createdAt: now, updatedAt: now,
      }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_SUPER_ADMIN,
      JSON.stringify({ _id: USER_SUPER_ADMIN, email: "admin@mob042.test", firstName: "Mohamed", lastName: "Admin", role: "super_admin", status: "active", createdAt: now, updatedAt: now }),
    ),
  ])

  tokenCustomer = await createAccessToken({ userId: USER_CUSTOMER, email: "cust@mob042.test", role: "customer_admin", customerId: CUST_1 })
  tokenDocs = await createAccessToken({ userId: USER_DOCS_STAFF, email: "docs@mob042.test", role: "staff" })
  tokenAccounts = await createAccessToken({ userId: USER_ACCOUNTS, email: "acc@mob042.test", role: "staff" })
  tokenLimited = await createAccessToken({ userId: USER_LIMITED_ACC, email: "limited@mob042.test", role: "staff" })
  tokenDesigner = await createAccessToken({ userId: USER_DESIGNER, email: "design@mob042.test", role: "staff" })
  tokenAdmin = await createAccessToken({ userId: USER_SUPER_ADMIN, email: "admin@mob042.test", role: "super_admin" })
})

after(async () => {
  await simulator?.dispose()
  if (originalJwtSecret === undefined) delete process.env.JWT_SECRET
  else process.env.JWT_SECRET = originalJwtSecret
})

test("MOB-042 D1: strict RBAC, permission scoping, origin protection & read-only designer guards", async () => {
  // 1. Customer & Docs-only staff strictly get 403
  const custRes = await handler({ action: "accounting-overview", request: makeReq("/api/admin/accounting/overview?month=2026-12&currency=EGP", tokenCustomer) })
  assert.equal(custRes.status, 403)

  const docsRes = await handler({ action: "accounting-overview", request: makeReq("/api/admin/accounting/overview?month=2026-12&currency=EGP", tokenDocs) })
  assert.equal(docsRes.status, 403)

  // 2. Read-only designer can READ overview (200) but strictly gets 403 on write!
  const designRead = await handler({ action: "accounting-overview", request: makeReq("/api/admin/accounting/overview?month=2026-12&currency=EGP", tokenDesigner) })
  assert.equal(designRead.status, 200)
  const designWrite = await handler({
    action: "accounting-account-create",
    request: makeReq("/api/admin/accounting/accounts", tokenDesigner, {
      method: "POST",
      body: { category: "suppliers", name: "Unauthorized Co", defaultCurrency: "EGP" },
    }),
  })
  assert.equal(designWrite.status, 403)

  // 3. Cross-origin write rejected (403)
  const evilOrigin = await handler({
    action: "accounting-account-create",
    request: makeReq("/api/admin/accounting/accounts", tokenAdmin, {
      method: "POST",
      origin: "https://evil.example",
      body: { category: "suppliers", name: "Cross Origin Co", defaultCurrency: "EGP" },
    }),
  })
  assert.equal(evilOrigin.status, 403)
})

test("MOB-042 D1: currency separation, broker custom type + optional fields, carrier PDF, customs FX lock, zero close & 125-row multi-page PDF", async () => {
  // 1. Create Supplier (EGP), Broker (EGP), Carrier (USD) accounts
  const createSup = await handler({
    action: "accounting-account-create",
    request: makeReq("/api/admin/accounting/accounts", tokenAdmin, {
      method: "POST",
      body: { category: "suppliers", name: "شركة الأفق", nameEn: "Horizon Logistics", defaultCurrency: "EGP", openingBalances: { EGP: 1250, USD: 150 } },
    }),
  })
  assert.equal(createSup.status, 201)
  const supplierId = (await createSup.json()).account._id

  const createBrk = await handler({
    action: "accounting-account-create",
    request: makeReq("/api/admin/accounting/accounts", tokenAdmin, {
      method: "POST",
      body: { category: "brokers", name: "مكتب الميناء", nameEn: "Port Customs Office", defaultCurrency: "EGP" },
    }),
  })
  assert.equal(createBrk.status, 201)
  const brokerId = (await createBrk.json()).account._id

  const createCar = await handler({
    action: "accounting-account-create",
    request: makeReq("/api/admin/accounting/accounts", tokenAdmin, {
      method: "POST",
      body: { category: "carriers", name: "شركة المسار", nameEn: "Route Marine", defaultCurrency: "USD" },
    }),
  })
  assert.equal(createCar.status, 201)
  const carrierId = (await createCar.json()).account._id

  // 2. Scoped limited staff (allowedCategories: ["brokers"]) sees ONLY broker account & gets 403 on supplier!
  const limList = await handler({ action: "accounting-accounts-list", request: makeReq("/api/admin/accounting/accounts?month=2026-12", tokenLimited) })
  assert.equal(limList.status, 200)
  const limAccounts = (await limList.json()).accounts
  assert.equal(limAccounts.length, 1)
  assert.equal(limAccounts[0]._id, brokerId)

  const limForbidden = await handler({ action: "accounting-account-statement", id: supplierId, request: makeReq(`/api/admin/accounting/accounts/${supplierId}?month=2026-12`, tokenLimited) })
  assert.equal(limForbidden.status, 403)

  // 3. Currency separation on Supplier: post EGP and USD entries (NEVER summed!)
  const e1 = await handler({
    action: "accounting-entry-create",
    id: supplierId,
    request: makeReq(`/api/admin/accounting/accounts/${supplierId}/entries`, tokenAccounts, {
      method: "POST",
      idempotencyKey: "mob042_test_idemp_0001",
      body: { entryKind: "receivable", direction: "due_to_us", amount: 25000, currency: "EGP", entryDate: "2026-12-05", reference: "NL-01" },
    }),
  })
  assert.equal(e1.status, 201)

  // Replay with SAME idempotency key returns 200 replayed: true (no duplicate!)
  const e1Replay = await handler({
    action: "accounting-entry-create",
    id: supplierId,
    request: makeReq(`/api/admin/accounting/accounts/${supplierId}/entries`, tokenAccounts, {
      method: "POST",
      idempotencyKey: "mob042_test_idemp_0001",
      body: { entryKind: "receivable", direction: "due_to_us", amount: 25000, currency: "EGP", entryDate: "2026-12-05", reference: "NL-01" },
    }),
  })
  assert.equal(e1Replay.status, 200)
  assert.equal((await e1Replay.json()).replayed, true)

  const eUsd = await handler({
    action: "accounting-entry-create",
    id: supplierId,
    request: makeReq(`/api/admin/accounting/accounts/${supplierId}/entries`, tokenAccounts, {
      method: "POST",
      body: { entryKind: "receivable", direction: "due_to_us", amount: 2500, currency: "USD", entryDate: "2026-12-06", reference: "NL-USD-01" },
    }),
  })
  assert.equal(eUsd.status, 201)

  const supStmtRes = await handler({
    action: "accounting-account-statement",
    id: supplierId,
    request: makeReq(`/api/admin/accounting/accounts/${supplierId}?month=2026-12&currency=EGP`, tokenAccounts),
  })
  assert.equal(supStmtRes.status, 200)
  const supStmt = await supStmtRes.json()
  assert.equal(supStmt.summary.closingBalance, 26250) // 1250 + 25000 EGP (strictly excludes USD!)
  assert.equal(supStmt.currencyBalances.USD.closingBalance, 2650) // 150 + 2500 USD

  // 4. Broker optional fields + custom type (Task 122)
  const brkCustomRes = await handler({
    action: "accounting-entry-create",
    id: brokerId,
    request: makeReq(`/api/admin/accounting/accounts/${brokerId}/entries`, tokenLimited, {
      method: "POST",
      body: {
        entryKind: "custom",
        customTypeName: "رسوم فحص سلامة الغذاء",
        brokerClass: "expense",
        amount: 4250.5,
        currency: "EGP",
        entryDate: "2026-12-11",
      },
    }),
  })
  assert.equal(brkCustomRes.status, 201)

  // Missing customTypeName rejected 400
  const brkMissingName = await handler({
    action: "accounting-entry-create",
    id: brokerId,
    request: makeReq(`/api/admin/accounting/accounts/${brokerId}/entries`, tokenLimited, {
      method: "POST",
      body: { entryKind: "custom", brokerClass: "expense", amount: 500, currency: "EGP", entryDate: "2026-12-12" },
    }),
  })
  assert.equal(brkMissingName.status, 400)

  // 5. Carrier Invoice PDF attachment + protected download
  const badPdf = await handler({
    action: "accounting-entry-create",
    id: carrierId,
    request: makeReq(`/api/admin/accounting/accounts/${carrierId}/entries`, tokenAccounts, {
      method: "POST",
      body: {
        entryKind: "carrier_invoice",
        amount: 1200,
        currency: "USD",
        entryDate: "2026-12-08",
        carrierPdf: { fileName: "fake.pdf", mimeType: "application/pdf", base64Content: Buffer.from("NOT_A_PDF").toString("base64") },
      },
    }),
  })
  assert.equal(badPdf.status, 400)

  const goodCarEntry = await handler({
    action: "accounting-entry-create",
    id: carrierId,
    request: makeReq(`/api/admin/accounting/accounts/${carrierId}/entries`, tokenAccounts, {
      method: "POST",
      body: {
        entryKind: "carrier_invoice",
        amount: 1850.5,
        currency: "USD",
        entryDate: "2026-12-08",
        reference: "BL-9081",
        carrierPdf: { fileName: "Carrier_BL9081.pdf", mimeType: "application/pdf", base64Content: VALID_PDF_BASE64 },
      },
    }),
  })
  assert.equal(goodCarEntry.status, 201)
  const carEntryId = (await goodCarEntry.json()).entry._id

  const attRes = await handler({
    action: "accounting-entry-attachment",
    id: carEntryId,
    request: makeReq(`/api/admin/accounting/entries/${carEntryId}/attachment`, tokenAccounts),
  })
  assert.equal(attRes.status, 200)
  assert.equal(attRes.headers.get("content-type"), "application/pdf")
  const attBytes = Buffer.from(await attRes.arrayBuffer())
  assert.equal(attBytes.subarray(0, 5).toString("utf8"), "%PDF-")

  // 6. Customs FX Rate gate + immutability (Task 123)
  // Missing official rate -> 422 CUSTOMS_RATE_MISSING!
  const missingFx = await handler({
    action: "accounting-entry-create",
    id: brokerId,
    request: makeReq(`/api/admin/accounting/accounts/${brokerId}/entries`, tokenAccounts, {
      method: "POST",
      body: { entryKind: "expense", amount: 200, currency: "USD", entryDate: "2026-12-10", applyCustomsConversion: true },
    }),
  })
  assert.equal(missingFx.status, 422)
  assert.equal((await missingFx.json()).code, "CUSTOMS_RATE_MISSING")

  // Non-admin cannot add FX rates (403)
  const nonAdminFx = await handler({
    action: "accounting-exchange-rate-create",
    request: makeReq("/api/admin/accounting/exchange-rates", tokenAccounts, {
      method: "POST",
      body: { currency: "USD", rateToEgp: 50, effectiveDate: "2026-12-01", source: "Nafeza" },
    }),
  })
  assert.equal(nonAdminFx.status, 403)

  // Admin records official 50 EGP/USD effective 2026-12-01
  const addFx1 = await handler({
    action: "accounting-exchange-rate-create",
    request: makeReq("/api/admin/accounting/exchange-rates", tokenAdmin, {
      method: "POST",
      body: { currency: "USD", rateToEgp: 50, effectiveDate: "2026-12-01", source: "Nafeza / Egyptian Customs" },
    }),
  })
  assert.equal(addFx1.status, 201)

  // Post USD->EGP converted entry on 2026-12-10 (locks rate 50 -> 10,000 EGP)
  const fxEntryRes = await handler({
    action: "accounting-entry-create",
    id: brokerId,
    request: makeReq(`/api/admin/accounting/accounts/${brokerId}/entries`, tokenAccounts, {
      method: "POST",
      body: { entryKind: "expense", amount: 200, currency: "USD", entryDate: "2026-12-10", applyCustomsConversion: true },
    }),
  })
  assert.equal(fxEntryRes.status, 201)
  const fxEntry = (await fxEntryRes.json()).entry
  assert.equal(fxEntry.currency, "EGP")
  assert.equal(fxEntry.amount, 10000)
  assert.equal(fxEntry.customsConversion.rate, 50)

  // Admin later adds a newer rate 52 EGP/USD -> historical entry MUST remain 10,000 EGP @ 50!
  const addFx2 = await handler({
    action: "accounting-exchange-rate-create",
    request: makeReq("/api/admin/accounting/exchange-rates", tokenAdmin, {
      method: "POST",
      body: { currency: "USD", rateToEgp: 52, effectiveDate: "2026-12-15", source: "Nafeza / Egyptian Customs" },
    }),
  })
  assert.equal(addFx2.status, 201)

  const brkAfterFxUpdate = await (
    await handler({
      action: "accounting-account-statement",
      id: brokerId,
      request: makeReq(`/api/admin/accounting/accounts/${brokerId}?month=2026-12&currency=EGP`, tokenAccounts),
    })
  ).json()
  const lockedRow = brkAfterFxUpdate.entries.find((e) => e._id === fxEntry._id)
  assert.equal(lockedRow.amount, 10000)
  assert.equal(lockedRow.customsConversion.rate, 50)

  // 7. Month close with verified ZERO balance + Pre-close & Post-close Multi-Page PDF (125 entries!)
  // Seed 125 entries into a fresh customer account to test multi-page A4 PDF pagination
  const createMulti = await handler({
    action: "accounting-account-create",
    request: makeReq("/api/admin/accounting/accounts", tokenAdmin, {
      method: "POST",
      body: { category: "customers", name: "شركة الدلتا", nameEn: "Delta Exports Ltd.", defaultCurrency: "EGP" },
    }),
  })
  const multiAccId = (await createMulti.json()).account._id
  const nowIso = new Date().toISOString()
  const bulkInserts = []
  for (let i = 1; i <= 125; i++) {
    const id = `0000000000000000000${String(i).padStart(5, "0")}`
    const day = String(((i - 1) % 28) + 1).padStart(2, "0")
    bulkInserts.push(
      db.prepare("INSERT INTO accounting_entries (id, data) VALUES (?, ?)").bind(
        id,
        JSON.stringify({
          _id: id,
          accountId: multiAccId,
          category: "customers",
          entryDate: `2026-12-${day}`,
          monthKey: "2026-12",
          entryKind: i % 2 === 0 ? "receipt" : "customer_invoice",
          direction: i % 2 === 0 ? "due_by_us" : "due_to_us",
          amount: 1000,
          currency: "EGP",
          reference: `INV-${String(i).padStart(3, "0")}`,
          description: `Multi-page test row #${i}`,
          createdAt: nowIso,
          updatedAt: nowIso,
        }),
      ),
    )
  }
  await db.batch(bulkInserts)

  // Preview PDF BEFORE closing -> 200 application/pdf, multi-page, AND month stays OPEN!
  const preClosePdf = await handler({
    action: "accounting-account-report",
    id: multiAccId,
    request: makeReq(`/api/admin/accounting/accounts/${multiAccId}/report?month=2026-12&currency=EGP&format=pdf&scope=month_close`, tokenAccounts),
  })
  assert.equal(preClosePdf.status, 200)
  assert.equal(preClosePdf.headers.get("content-type"), "application/pdf")
  const pdfBuf = Buffer.from(await preClosePdf.arrayBuffer())
  assert.equal(pdfBuf.subarray(0, 5).toString("utf8"), "%PDF-")
  // Count PDF page objects (`/Type /Page\b`, excluding `/Type /Pages`)
  const pageCount = (pdfBuf.toString("latin1").match(/\/Type\s*\/Page\b/g) || []).length
  assert.ok(pageCount >= 3, `Expected multi-page A4 PDF (>= 3 pages) for 125 entries, got ${pageCount}`)

  // Read-only designer cannot export PDF (403)
  const designPdf = await handler({
    action: "accounting-account-report",
    id: multiAccId,
    request: makeReq(`/api/admin/accounting/accounts/${multiAccId}/report?month=2026-12&currency=EGP&format=pdf`, tokenDesigner),
  })
  assert.equal(designPdf.status, 403)

  // Limited staff without close permission cannot close month (403)
  const limClose = await handler({
    action: "accounting-month-close",
    id: brokerId,
    request: makeReq(`/api/admin/accounting/accounts/${brokerId}/close-month`, tokenLimited, {
      method: "POST",
      body: { monthKey: "2026-12", currency: "EGP", recordedClosingBalance: 0, recordedDirection: "zero", zeroConfirmed: true },
    }),
  })
  assert.equal(limClose.status, 403)

  // Close Carrier EGP (zero balance!) with explicit verified 0
  const zeroCloseRes = await handler({
    action: "accounting-month-close",
    id: carrierId,
    request: makeReq(`/api/admin/accounting/accounts/${carrierId}/close-month`, tokenAccounts, {
      method: "POST",
      body: { monthKey: "2026-12", currency: "EGP", recordedClosingBalance: 0, recordedDirection: "zero", zeroConfirmed: true },
    }),
  })
  assert.equal(zeroCloseRes.status, 201)
  const closedRec = (await zeroCloseRes.json()).closeRecord
  assert.equal(closedRec.status, "closed")
  assert.equal(closedRec.recordedClosingBalance, 0)
  assert.equal(closedRec.difference, 0)
  assert.equal(closedRec.matched, true)

  // Writing into the closed month returns 409 MONTH_CLOSED!
  const blockedWrite = await handler({
    action: "accounting-entry-create",
    id: carrierId,
    request: makeReq(`/api/admin/accounting/accounts/${carrierId}/entries`, tokenAccounts, {
      method: "POST",
      body: { entryKind: "payment", amount: 500, currency: "EGP", entryDate: "2026-12-22" },
    }),
  })
  assert.equal(blockedWrite.status, 409)
  assert.equal((await blockedWrite.json()).code, "MONTH_CLOSED")

  // Post-close report JSON still works and shows closed status + reconciliation!
  const postCloseJson = await handler({
    action: "accounting-account-report",
    id: carrierId,
    request: makeReq(`/api/admin/accounting/accounts/${carrierId}/report?month=2026-12&currency=EGP&format=json&scope=month_close`, tokenAccounts),
  })
  assert.equal(postCloseJson.status, 200)
  const postReport = (await postCloseJson.json()).report
  assert.equal(postReport.monthStatus, "closed")
  assert.equal(postReport.totals.reconciliation.matched, true)
  assert.equal(postReport.totals.reconciliation.recordedClosingBalance, 0)
})
