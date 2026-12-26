/**
 * MOB-022 — Invoices List, Multi-Currency Isolation, Partial Payment Parity,
 * Internal Notes Stripping, Authorized PDF Client & Cached Snapshot Timestamp Tests.
 */

import assert from "node:assert/strict"
import test from "node:test"
import {
  createIsolatedWebPreviewFinancials,
  filterInvoicesByTab,
  formatCachedSnapshotTimestamp,
  parsePortalFinancialsResponse,
  parsePortalInvoiceDetailResponse,
} from "../src/portal/invoicesCore.ts"
import {
  InMemoryKeyValueStore,
  ScopedOfflineCache,
} from "../src/offline/offlineEngineCore.ts"
import { NileLinkHttpClient } from "../src/services/apiClientCore.ts"

test("MOB-022: separates EGP and USD balances, preserves exact partial payment remaining, and strips internalNotes and drafts", () => {
  const raw = {
    invoices: [
      {
        _id: "inv_egp_1",
        invoiceNumber: "INV-2026-000101",
        referenceNumber: "NL20260041-INV-1",
        documentType: "tax_invoice",
        status: "partially_paid",
        currency: "EGP",
        issueDate: "2026-12-10T00:00:00.000Z",
        dueDate: "2027-01-10T00:00:00.000Z",
        subtotal: 40500,
        tax: 0,
        discount: 0,
        totalAmount: 40500,
        paidAmount: 15000,
        remainingAmount: 25500,
        notes: "Customer visible note",
        internalNotes: "SECRET_INTERNAL_STAFF_COMMENT_DO_NOT_LEAK",
        createdBy: "secret_staff_99",
        shipmentAccounting: { margin: 12000 },
        items: [{ description: "Sea Freight", quantity: 1, unitPrice: 40500, total: 40500 }],
      },
      {
        _id: "inv_usd_1",
        invoiceNumber: "INV-2026-000102",
        documentType: "invoice",
        status: "overdue",
        currency: "USD",
        issueDate: "2026-11-01T00:00:00.000Z",
        dueDate: "2026-11-15T00:00:00.000Z",
        totalAmount: 2450,
        paidAmount: 0,
        remainingAmount: 2450,
        items: [{ description: "Air Freight", quantity: 1, unitPrice: 2450, total: 2450 }],
      },
      {
        _id: "inv_draft_hidden",
        invoiceNumber: "INV-DRAFT",
        status: "draft",
        currency: "EGP",
        totalAmount: 99999,
        paidAmount: 0,
        remainingAmount: 99999,
      },
    ],
    payments: [
      {
        _id: "pay_1",
        invoiceId: "inv_egp_1",
        invoiceNumber: "NL20260041-INV-1",
        amount: 15000,
        currency: "EGP",
        paymentMethod: "bank_transfer",
        paymentDate: "2026-12-20T10:00:00.000Z",
        referenceNumber: "CIB-123",
      },
    ],
  }

  const parsed = parsePortalFinancialsResponse(raw)
  assert.equal(parsed.invoices.length, 2) // draft strictly filtered out
  assert.equal(parsed.invoices.some((i) => i.id === "inv_draft_hidden"), false)

  // ZERO internal staff notes or internal accounting fields leak
  const serialized = JSON.stringify(parsed)
  assert.equal(serialized.includes("SECRET_INTERNAL_STAFF_COMMENT"), false)
  assert.equal(serialized.includes("secret_staff_99"), false)
  assert.equal(serialized.includes("shipmentAccounting"), false)

  // Strict per-currency separation
  const egp = parsed.byCurrency.find((c) => c.currency === "EGP")
  const usd = parsed.byCurrency.find((c) => c.currency === "USD")
  assert.ok(egp && usd)
  assert.equal(egp.totalInvoicesValue, 40500)
  assert.equal(egp.totalPaid, 15000)
  assert.equal(egp.totalRemaining, 25500)
  assert.equal(usd.totalRemaining, 2450)

  // Partial payment attached to its exact invoice
  const partialInv = parsed.invoices.find((i) => i.id === "inv_egp_1")
  assert.equal(partialInv?.payments.length, 1)
  assert.equal(partialInv?.payments[0]?.amount, 15000)

  assert.equal(filterInvoicesByTab(parsed.invoices, "partially_paid").length, 1)
  assert.equal(filterInvoicesByTab(parsed.invoices, "overdue").length, 1)
})

test("MOB-022: downloadPortalInvoicePdf verifies application/pdf content-type, filename, and surfaces retryable error on failure", async () => {
  const pdfMagic = new TextEncoder().encode("%PDF-1.4\n%NileLink Invoice INV-2026-000041\n")
  let callCount = 0
  const client = new NileLinkHttpClient({
    baseUrl: "https://nilelinklogistics.com",
    fetchImpl: async (url) => {
      callCount += 1
      assert.ok(String(url).includes("/api/portal/invoices/inv_41/pdf"))
      if (callCount === 1) {
        return new Response(JSON.stringify({ error: "Temporary outage" }), {
          status: 503,
          headers: { "content-type": "application/json" },
        })
      }
      return new Response(pdfMagic, {
        status: 200,
        headers: {
          "content-type": "application/pdf",
          "content-disposition": 'attachment; filename="tax_invoice_INV-2026-000041.pdf"',
        },
      })
    },
  })

  // First attempt fails with retryable error (enabling UI Retry CTA)
  await assert.rejects(
    () => client.downloadPortalInvoicePdf("inv_41", "ar"),
    (err) => err?.code === "server_error" && err?.retryable === true,
  )

  // Retry succeeds with exact PDF bytes & filename
  const ok = await client.downloadPortalInvoicePdf("inv_41", "ar")
  assert.equal(ok.filename, "tax_invoice_INV-2026-000041.pdf")
  assert.equal(ok.bytes.byteLength, pdfMagic.byteLength)
  assert.ok(new TextDecoder().decode(ok.bytes).startsWith("%PDF-1.4"))
})

test("MOB-022: cached offline invoice snapshot preserves last-updated timestamp and blocks cross-account reads", async () => {
  const store = new InMemoryKeyValueStore()
  const cache = new ScopedOfflineCache(store, () => "2026-12-26T18:15:00.000Z")
  const dataset = createIsolatedWebPreviewFinancials("ar")

  await cache.write({
    userId: "user_company_a",
    resource: "invoices",
    data: dataset,
    containsFinancialBalances: true,
  })

  const readA = await cache.read("user_company_a", "invoices")
  assert.equal(readA.source, "cache")
  assert.equal(readA.isLiveData, false)
  assert.equal(readA.snapshot?.cachedAtIso, "2026-12-26T18:15:00.000Z")

  const labelAr = formatCachedSnapshotTimestamp(readA.snapshot.cachedAtIso, "ar")
  const labelEn = formatCachedSnapshotTimestamp(readA.snapshot.cachedAtIso, "en")
  assert.ok(labelAr.includes("26/12/2026"))
  assert.ok(labelEn.includes("26/12/2026"))

  // Company B gets ZERO cached data from Company A
  const readB = await cache.read("user_company_b", "invoices")
  assert.equal(readB.source, "none")
  assert.equal(readB.snapshot, null)

  // Single-invoice detail parser strips internalNotes
  const single = parsePortalInvoiceDetailResponse({
    invoice: {
      _id: "inv_single",
      invoiceNumber: "INV-2026-000500",
      status: "confirmed",
      currency: "EGP",
      totalAmount: 5000,
      paidAmount: 0,
      remainingAmount: 5000,
      internalNotes: "TOP_SECRET",
    },
    payments: [],
  })
  assert.ok(single)
  assert.equal(JSON.stringify(single).includes("TOP_SECRET"), false)
})
