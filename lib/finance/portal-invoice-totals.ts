import { minorUnits } from "../workflows/finance"

type Totals = {
  totalInvoicesValue: number | null
  totalPaid: number | null
  totalRemaining: number | null
  reconciliationRequired?: boolean
}

type InvoiceSummaryRow = {
  status?: unknown
  currency?: unknown
  totalAmount?: unknown
  paidAmount?: unknown
  remainingAmount?: unknown
}

export function portalInvoiceTotals(invoices: InvoiceSummaryRow[]) {
  const byCurrency: Record<string, Totals> = Object.create(null)
  for (const invoice of invoices) {
    if (invoice.status === "cancelled" || invoice.status === "draft") continue
    const currency = typeof invoice.currency === "string" && /^[A-Z]{3}$/.test(invoice.currency) ? invoice.currency : "UNKNOWN"
    const group = byCurrency[currency] ??= { totalInvoicesValue: 0, totalPaid: 0, totalRemaining: 0 }
    if (group.reconciliationRequired) continue
    try {
      if (currency === "UNKNOWN") throw new RangeError("Invoice currency requires review")
      group.totalInvoicesValue! += minorUnits(invoice.totalAmount)
      group.totalPaid! += minorUnits(invoice.paidAmount)
      group.totalRemaining! += minorUnits(invoice.remainingAmount)
      if (![group.totalInvoicesValue, group.totalPaid, group.totalRemaining].every(Number.isSafeInteger)) throw new RangeError("Invoice totals exceed safe integer range")
    } catch {
      Object.assign(group, { totalInvoicesValue: null, totalPaid: null, totalRemaining: null, reconciliationRequired: true })
    }
  }
  for (const group of Object.values(byCurrency)) {
    for (const key of ["totalInvoicesValue", "totalPaid", "totalRemaining"] as const) {
      if (group[key] !== null) group[key]! /= 100
    }
  }
  const groups = Object.values(byCurrency)
  const empty = groups.length ? null : 0
  return {
    ...(groups.length === 1 ? groups[0] : { totalInvoicesValue: empty, totalPaid: empty, totalRemaining: empty }),
    byCurrency,
  }
}
