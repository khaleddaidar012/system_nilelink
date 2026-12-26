/**
 * MOB-022 Invoices List, Direct Invoice Detail, Partial Payment Web->Mobile Parity,
 * Internal Notes Stripping, Authorized PDF Verification & Cross-Company IDOR Block —
 * Real Cloudflare D1 Test (Miniflare).
 */

import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { Miniflare } from "miniflare"
import { readD1MigrationStatements } from "../../scripts/d1/migrations.mjs"
import { createD1WorkflowHandler } from "../../lib/workflows/d1-handlers.ts"
import { financialRenderers } from "../../lib/workflows/financial-views.ts"
import { ACCESS_COOKIE_NAME, createAccessToken } from "../../lib/auth/token-service.ts"
import {
  parsePortalFinancialsResponse,
  parsePortalInvoiceDetailResponse,
} from "../../mobile/src/portal/invoicesCore.ts"

const CUST_A = "000000000000000000000a22"
const CUST_B = "000000000000000000000b22"
const USER_A = "000000000000000000000c22"
const STAFF_1 = "000000000000000000000d22"

const REQ_A = "000000000000000000001022"
const INV_A_MAIN = "000000000000000000002022"
const INV_A_USD = "000000000000000000002122"
const INV_A_DRAFT = "000000000000000000002222"
const INV_B_OTHER = "000000000000000000002922"

const originalJwtSecret = process.env.JWT_SECRET
const originalInvoiceRenderer = financialRenderers.invoice
let simulator, db, cookieA, cookieStaff

before(async () => {
  process.env.JWT_SECRET = "mob022-test-secret-key-min-32-chars-0001"
  simulator = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    d1Databases: { DB: "mob022-invoices-db" },
  })
  db = await simulator.getD1Database("DB")
  for (const statement of await readD1MigrationStatements()) {
    await db.prepare(statement).run()
  }

  const now = new Date().toISOString()
  await db.batch([
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_A,
      JSON.stringify({ _id: CUST_A, companyName: "Alpha Finance Co", accountStatus: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO customers (id, data) VALUES (?, ?)").bind(
      CUST_B,
      JSON.stringify({ _id: CUST_B, companyName: "Beta Private Co", accountStatus: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      USER_A,
      JSON.stringify({ _id: USER_A, email: "alpha@mob022.test", firstName: "Alpha", lastName: "Admin", role: "customer_admin", customerId: CUST_A, status: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO users (id, data) VALUES (?, ?)").bind(
      STAFF_1,
      JSON.stringify({ _id: STAFF_1, email: "accounts@mob022.test", firstName: "Accounts", lastName: "Admin", role: "super_admin", status: "active", createdAt: now, updatedAt: now }),
    ),
    db.prepare("INSERT INTO customer_requests (id, data) VALUES (?, ?)").bind(
      REQ_A,
      JSON.stringify({ _id: REQ_A, customerId: CUST_A, trackingNumber: "NL20260022-1", subject: "Invoiced Shipment", operationType: "import", status: "processing", services: [], createdAt: now, updatedAt: now }),
    ),
    // Company A issued EGP invoice WITH confidential internalNotes that MUST NEVER leak
    db.prepare("INSERT INTO invoices (id, data) VALUES (?, ?)").bind(
      INV_A_MAIN,
      JSON.stringify({
        _id: INV_A_MAIN,
        token: "tok-mob022-a-main",
        invoiceNumber: "INV-2026-000221",
        referenceNumber: "NL20260022-INV-1",
        customerId: CUST_A,
        relatedRequestId: REQ_A,
        documentType: "tax_invoice",
        status: "confirmed",
        currency: "EGP",
        issueDate: "2026-12-10T00:00:00.000Z",
        dueDate: "2027-01-15T00:00:00.000Z",
        subtotal: 40500,
        taxRate: 0,
        tax: 0,
        discount: 0,
        additionalCharges: 0,
        totalAmount: 40500,
        paidAmount: 0,
        remainingAmount: 40500,
        notes: "Customer-facing billing instructions",
        internalNotes: "INTERNAL_PROFIT_MARGIN_SECRET_22",
        createdBy: STAFF_1,
        items: [
          { description: "Sea Freight 40ft HC", quantity: 1, unitPrice: 29000, total: 29000 },
          { description: "Customs Clearance", quantity: 1, unitPrice: 11500, total: 11500 },
        ],
        shipmentSnapshot: { requestId: REQ_A, trackingNumber: "NL20260022-1", origin: "Shanghai", destination: "Damietta" },
        createdAt: now,
        updatedAt: now,
      }),
    ),
    // Separate USD invoice to verify multi-currency separation
    db.prepare("INSERT INTO invoices (id, data) VALUES (?, ?)").bind(
      INV_A_USD,
      JSON.stringify({
        _id: INV_A_USD,
        token: "tok-mob022-a-usd",
        invoiceNumber: "INV-2026-000222",
        customerId: CUST_A,
        documentType: "statement",
        status: "confirmed",
        currency: "USD",
        issueDate: "2026-12-12T00:00:00.000Z",
        dueDate: "2027-01-20T00:00:00.000Z",
        subtotal: 2450,
        taxRate: 0,
        tax: 0,
        discount: 0,
        additionalCharges: 0,
        totalAmount: 2450,
        paidAmount: 0,
        remainingAmount: 2450,
        items: [{ description: "Air Freight", quantity: 1, unitPrice: 2450, total: 2450 }],
        createdAt: now,
        updatedAt: now,
      }),
    ),
    // Draft invoice MUST remain hidden from customer
    db.prepare("INSERT INTO invoices (id, data) VALUES (?, ?)").bind(
      INV_A_DRAFT,
      JSON.stringify({
        _id: INV_A_DRAFT,
        token: "tok-mob022-a-draft",
        invoiceNumber: "INV-2026-DRAFT-22",
        customerId: CUST_A,
        documentType: "invoice",
        status: "draft",
        currency: "EGP",
        totalAmount: 99999,
        paidAmount: 0,
        remainingAmount: 99999,
        createdAt: now,
        updatedAt: now,
      }),
    ),
    // Company B's invoice MUST be strictly blocked for Company A (both detail and PDF!)
    db.prepare("INSERT INTO invoices (id, data) VALUES (?, ?)").bind(
      INV_B_OTHER,
      JSON.stringify({
        _id: INV_B_OTHER,
        token: "tok-mob022-b-other",
        invoiceNumber: "INV-2026-000999",
        customerId: CUST_B,
        documentType: "invoice",
        status: "confirmed",
        currency: "USD",
        totalAmount: 88000,
        paidAmount: 0,
        remainingAmount: 88000,
        createdAt: now,
        updatedAt: now,
      }),
    ),
  ])

  const tokenA = await createAccessToken({ userId: USER_A, email: "alpha@mob022.test", role: "customer_admin", customerId: CUST_A, firstName: "Alpha", lastName: "Admin" })
  const tokenStaff = await createAccessToken({ userId: STAFF_1, email: "accounts@mob022.test", role: "super_admin", firstName: "Accounts", lastName: "Admin" })
  cookieA = `${ACCESS_COOKIE_NAME}=${tokenA}`
  cookieStaff = `${ACCESS_COOKIE_NAME}=${tokenStaff}`

  // Deterministic lightweight PDF stub verifying that financialRenderers receives ONLY clientInvoice (zero internalNotes!)
  financialRenderers.invoice = async (data, type) => {
    assert.equal(Object.prototype.hasOwnProperty.call(data, "internalNotes"), false)
    assert.equal(Object.prototype.hasOwnProperty.call(data, "createdBy"), false)
    return new TextEncoder().encode(`%PDF-1.4\n%TYPE=${type}\n%INVOICE=${data.invoiceNumber}\n%REMAINING=${data.remainingAmount}\n`)
  }
})

after(async () => {
  financialRenderers.invoice = originalInvoiceRenderer
  process.env.JWT_SECRET = originalJwtSecret
  if (simulator) await simulator.dispose()
})

test("MOB-022 D1: partial payment recorded on web appears with exact remaining on mobile, PDF matches selected invoice, internalNotes stripped, and Company B blocked (404)", async () => {
  const workflow = createD1WorkflowHandler(db)

  // 1. Record a partial payment of 15,000 EGP via the real web Accounts workflow (`payment-record`)
  const payRes = await workflow({
    action: "payment-record",
    request: new Request("https://nilelinklogistics.com/api/admin/payments", {
      method: "POST",
      headers: {
        cookie: cookieStaff,
        "content-type": "application/json",
        "Idempotency-Key": "mob022_partial_payment_key_0001",
      },
      body: JSON.stringify({
        customerId: CUST_A,
        invoiceId: INV_A_MAIN,
        amount: 15000,
        currency: "EGP",
        paymentMethod: "bank_transfer",
        paymentDate: "2026-12-22T12:00:00.000Z",
        referenceNumber: "CIB-PARTIAL-022",
      }),
    }),
  })
  assert.equal(payRes.status, 201)

  // 2. Refresh portal-financials as Company A -> exact partial remaining (25,500 EGP), EGP & USD separated, ZERO internalNotes, ZERO drafts, ZERO Company B!
  const finRes = await workflow({
    action: "portal-financials",
    request: new Request("https://nilelinklogistics.com/api/portal/financials", {
      method: "GET",
      headers: { cookie: cookieA },
    }),
  })
  assert.equal(finRes.status, 200)
  const finRaw = await finRes.json()
  assert.equal(JSON.stringify(finRaw).includes("INTERNAL_PROFIT_MARGIN_SECRET_22"), false)
  assert.equal(JSON.stringify(finRaw).includes("INV-2026-DRAFT-22"), false)
  assert.equal(JSON.stringify(finRaw).includes("INV-2026-000999"), false)

  const parsedFin = parsePortalFinancialsResponse(finRaw)
  assert.equal(parsedFin.invoices.length, 2)
  const mainInv = parsedFin.invoices.find((i) => i.id === INV_A_MAIN)
  assert.ok(mainInv)
  assert.equal(mainInv.status, "partially_paid")
  assert.equal(mainInv.totalAmount, 40500)
  assert.equal(mainInv.paidAmount, 15000)
  assert.equal(mainInv.remainingAmount, 25500)
  assert.equal(mainInv.payments.length, 1)
  assert.equal(mainInv.payments[0]?.referenceNumber, "CIB-PARTIAL-022")

  assert.equal(parsedFin.byCurrency.find((c) => c.currency === "EGP")?.totalRemaining, 25500)
  assert.equal(parsedFin.byCurrency.find((c) => c.currency === "USD")?.totalRemaining, 2450)

  // 3. Direct single-invoice detail (`portal-invoice-detail`) returns exact same partial payment & strips internalNotes
  const detailRes = await workflow({
    action: "portal-invoice-detail",
    id: INV_A_MAIN,
    request: new Request(`https://nilelinklogistics.com/api/portal/invoices/${INV_A_MAIN}`, {
      method: "GET",
      headers: { cookie: cookieA },
    }),
  })
  assert.equal(detailRes.status, 200)
  const detailRaw = await detailRes.json()
  assert.equal(JSON.stringify(detailRaw).includes("INTERNAL_PROFIT_MARGIN_SECRET_22"), false)
  const detailView = parsePortalInvoiceDetailResponse(detailRaw)
  assert.ok(detailView)
  assert.equal(detailView.remainingAmount, 25500)
  assert.equal(detailView.paidAmount, 15000)
  assert.equal(detailView.payments.length, 1)

  // 4. Authorized PDF (`portal-invoice-pdf`) belongs strictly to the selected invoice with exact remaining balance
  const pdfRes = await workflow({
    action: "portal-invoice-pdf",
    id: INV_A_MAIN,
    request: new Request(`https://nilelinklogistics.com/api/portal/invoices/${INV_A_MAIN}/pdf`, {
      method: "GET",
      headers: { cookie: cookieA },
    }),
  })
  assert.equal(pdfRes.status, 200)
  assert.equal(pdfRes.headers.get("content-type"), "application/pdf")
  assert.ok((pdfRes.headers.get("content-disposition") || "").includes("INV-2026-000221.pdf"))
  const pdfText = new TextDecoder().decode(await pdfRes.arrayBuffer())
  assert.ok(pdfText.startsWith("%PDF-1.4"))
  assert.ok(pdfText.includes("%INVOICE=INV-2026-000221"))
  assert.ok(pdfText.includes("%REMAINING=25500"))

  // 5. Cross-company IDOR & draft barriers: Company A CANNOT open Company B's detail/PDF OR a draft invoice!
  const foreignDetail = await workflow({
    action: "portal-invoice-detail",
    id: INV_B_OTHER,
    request: new Request(`https://nilelinklogistics.com/api/portal/invoices/${INV_B_OTHER}`, {
      method: "GET",
      headers: { cookie: cookieA },
    }),
  })
  assert.equal(foreignDetail.status, 404)

  const foreignPdf = await workflow({
    action: "portal-invoice-pdf",
    id: INV_B_OTHER,
    request: new Request(`https://nilelinklogistics.com/api/portal/invoices/${INV_B_OTHER}/pdf`, {
      method: "GET",
      headers: { cookie: cookieA },
    }),
  })
  assert.equal(foreignPdf.status, 404)

  const draftDetail = await workflow({
    action: "portal-invoice-detail",
    id: INV_A_DRAFT,
    request: new Request(`https://nilelinklogistics.com/api/portal/invoices/${INV_A_DRAFT}`, {
      method: "GET",
      headers: { cookie: cookieA },
    }),
  })
  assert.equal(draftDetail.status, 404)
})
