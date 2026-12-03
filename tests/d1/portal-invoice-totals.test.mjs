import assert from "node:assert/strict"
import { test } from "node:test"
import { portalInvoiceTotals } from "../../lib/finance/portal-invoice-totals.ts"
import { matchesPortalInvoice } from "../../lib/finance/portal-invoice-filters.ts"

const invoice = (currency, amount, paid = 0, status = "sent") => ({
  currency, totalAmount: amount, paidAmount: paid, remainingAmount: amount - paid, status,
})

test("portal invoice totals keep exact amounts and currencies separate", () => {
  const result = portalInvoiceTotals([
    invoice("EGP", 0.1), invoice("EGP", 0.2), invoice("USD", 120, 25),
    invoice("EGP", 100, 0, "cancelled"), invoice("USD", 100, 0, "draft"),
  ])
  assert.equal(result.totalInvoicesValue, null)
  assert.deepEqual(result.byCurrency.EGP, { totalInvoicesValue: 0.3, totalPaid: 0, totalRemaining: 0.3 })
  assert.deepEqual(result.byCurrency.USD, { totalInvoicesValue: 120, totalPaid: 25, totalRemaining: 95 })
})

test("unreconciled amounts and missing currencies are flagged instead of displaying zero", () => {
  const result = portalInvoiceTotals([invoice("EUR", 0.001), invoice(undefined, 10)])
  assert.equal(result.byCurrency.EUR.totalInvoicesValue, null)
  assert.equal(result.byCurrency.UNKNOWN.reconciliationRequired, true)
  assert.equal(portalInvoiceTotals([]).totalRemaining, 0)
})

test("active invoice filter preserves history and supports shipment references", () => {
  const row = { status: "partially_paid", invoiceNumber: "INV-57", shipmentSnapshot: { trackingNumber: "SHIP-57" } }
  assert.equal(matchesPortalInvoice(row, " ship-57 ", "active"), true)
  assert.equal(matchesPortalInvoice(row, "unknown", "active"), false)
  for (const status of ["draft", "paid", "cancelled"]) {
    assert.equal(matchesPortalInvoice({ ...row, status }, "", "active"), false)
  }
  assert.equal(matchesPortalInvoice({ ...row, status: "paid" }, "inv-57", "paid"), true)
})
