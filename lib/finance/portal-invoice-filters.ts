type InvoiceFilterRow = {
  status?: string
  invoiceNumber?: string
  referenceNumber?: string
  shipmentSnapshot?: { trackingNumber?: string }
}

export function matchesPortalInvoice(invoice: InvoiceFilterRow, search: string, status: string) {
  if (status === "active") {
    if (!invoice.status || ["draft", "paid", "cancelled"].includes(invoice.status)) return false
  } else if (status !== "all" && invoice.status !== status) {
    return false
  }
  const term = search.trim().toLowerCase()
  return !term || [invoice.invoiceNumber, invoice.referenceNumber, invoice.shipmentSnapshot?.trackingNumber]
    .some(value => typeof value === "string" && value.toLowerCase().includes(term))
}
