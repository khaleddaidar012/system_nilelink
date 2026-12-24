"use client"

import { useTranslations, useLocale } from "next-intl"
import { InvoiceStatusBadge } from "./InvoiceStatusBadge"
import { Link as LinkIcon, Download, Printer } from "lucide-react"
import { toast } from "sonner"
import { ProfessionalOnePageInvoice, printOnePageInvoiceHtml, type OnePageInvoiceProps } from "@/components/shared/ProfessionalOnePageInvoice"

interface InvoiceLivePreviewProps {
  invoice: any
  payments: any[]
}

export function InvoiceLivePreview({ invoice }: InvoiceLivePreviewProps) {
  const t = useTranslations()
  const locale = useLocale()
  const isAr = locale === "ar"

  if (!invoice) return null

  const percentage =
    invoice.totalAmount > 0
      ? Math.min(100, Math.round(((invoice.paidAmount || 0) / invoice.totalAmount) * 100))
      : 0

  const customer = invoice.customerSnapshot || invoice.customerId || {}
  const shipment = invoice.shipmentSnapshot || invoice.relatedRequestId || {}

  const handleCopyLink = () => {
    if (typeof window !== "undefined" && invoice.token) {
      const publicUrl = `${window.location.origin}/invoice/${invoice.token}`
      navigator.clipboard.writeText(publicUrl)
      toast.success(isAr ? "تم نسخ الرابط المباشر للفاتورة بنجاح" : "Invoice direct link copied to clipboard.")
    }
  }

  const items = Array.isArray(invoice.items)
    ? invoice.items.map((item: any) => ({
        description: item.description || "—",
        amount: item.total ?? item.amount ?? 0,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
      }))
    : []

  const onePageProps: OnePageInvoiceProps = {
    ar: false,
    invoiceNumber: invoice.referenceNumber || invoice.invoiceNumber || "—",
    referenceNumber: invoice.referenceNumber,
    issueDate: invoice.issueDate,
    dueDate: invoice.dueDate,
    status: invoice.status,
    currency: invoice.currency || "EGP",
    customerName: customer.companyName || "—",
    bookingNumber: shipment.trackingNumber || shipment.booking,
    containerCount: shipment.containerCount,
    containerSize: shipment.containerSize,
    certificateNumber: shipment.complianceNumber || shipment.ucr,
    number46: shipment.number46,
    shipmentDate: shipment.shipmentDate || invoice.issueDate,
    shippingLine: shipment.shippingLine,
    items,
    groups: invoice.groups || invoice.publishedGroups || invoice.shipmentAccounting?.publications?.at(-1)?.groups,
    total: invoice.totalAmount ?? 0,
    paidAmount: invoice.paidAmount ?? 0,
    remainingAmount: invoice.remainingAmount ?? 0,
    notes: invoice.notes,
    showPrintButton: false,
  }

  const handlePrint = () => {
    printOnePageInvoiceHtml(onePageProps)
  }

  const handleDownloadPdf = () => {
    const downloadUrl = `/api/portal/invoices/${invoice._id}/pdf?locale=${encodeURIComponent(locale)}`
    window.open(downloadUrl, "_blank", "noopener")
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
      {/* Top Actions & Summary (Hidden during Print) */}
      <div className="nilelink-no-print flex flex-col items-start justify-between rounded-2xl border border-[var(--nl-border)] bg-white p-4 shadow-sm sm:flex-row sm:items-center dark:border-[#2c2825] dark:bg-[#1e1c1a] print:hidden">
        <div className="mb-4 flex items-center gap-4 sm:mb-0">
          <InvoiceStatusBadge status={invoice.status} />
          <div className="text-sm font-bold text-[var(--nl-text)] tabular-nums">
            <bdi dir="ltr">{percentage}%</bdi> {t("portal.financials.metrics.paid") || "Paid"}
          </div>
          <div className="hidden h-2 w-32 overflow-hidden rounded-full bg-[var(--nl-bg-subtle)] sm:block">
            <div
              className={`h-full rounded-full transition-all ${
                percentage === 100 ? "bg-emerald-500" : percentage > 0 ? "bg-[#0284c7]" : "bg-transparent"
              }`}
              style={{ width: `${percentage}%` }}
            />
          </div>
        </div>

        <div className="flex w-full gap-2 sm:w-auto">
          <button
            type="button"
            onClick={handleCopyLink}
            className="nl-control inline-flex flex-1 cursor-pointer items-center justify-center px-3 py-2 text-xs font-semibold hover:bg-[var(--nl-bg-surface)] sm:flex-none"
          >
            <LinkIcon className="h-3.5 w-3.5 text-[var(--nl-text-muted)] sm:mr-1.5 rtl:sm:mr-0 rtl:sm:ml-1.5" />
            <span className="hidden sm:inline">{t("portal.financials.actions.copyLink") || "Copy Link"}</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="nl-control inline-flex flex-1 cursor-pointer items-center justify-center px-3 py-2 text-xs font-semibold hover:bg-[var(--nl-bg-surface)] sm:flex-none"
          >
            <Printer className="h-3.5 w-3.5 text-[var(--nl-text-muted)] sm:mr-1.5 rtl:sm:mr-0 rtl:sm:ml-1.5" />
            <span className="hidden sm:inline">{t("portal.financials.actions.print") || "Print"}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            className="inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-lg bg-[#0284c7] px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#0369a1] sm:flex-none"
          >
            <Download className="h-3.5 w-3.5 sm:mr-1.5 rtl:sm:mr-0 rtl:sm:ml-1.5" />
            <span className="hidden sm:inline">{t("portal.financials.actions.downloadPdf") || "Download PDF"}</span>
          </button>
        </div>
      </div>

      {/* Professional One-Page A4 Invoice Template (Western English Digits + Official Logo + Auto Shipment Data) */}
      <ProfessionalOnePageInvoice {...onePageProps} />
    </div>
  )
}
