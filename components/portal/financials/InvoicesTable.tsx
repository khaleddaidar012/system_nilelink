"use client"

import { useLocale, useTranslations } from "next-intl"
import { formatInvoiceMoney } from "@/lib/shipments/money-display"
import { InvoiceStatusBadge } from "./InvoiceStatusBadge"
import { ChevronRight, FileText, Calendar, Inbox, Download, Printer } from "lucide-react"
import { format } from "date-fns"
import { ar, enGB } from "date-fns/locale"
import { cn } from "@/lib/utils"

interface InvoicesTableProps {
  invoices: any[]
  loading: boolean
  onViewDetails: (invoice: any) => void
}

export function InvoicesTable({ invoices, loading, onViewDetails }: InvoicesTableProps) {
  const t = useTranslations()
  const dateLocale = useLocale() === "ar" ? ar : enGB
  const locale=useLocale()==="ar"?"ar-EG":"en-GB"

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-20" role="status">
        <div className="h-8 w-8 motion-safe:animate-spin rounded-full border-4 border-[var(--nl-accent-soft)] border-t-[var(--nl-accent)]"></div>
        <p className="mt-4 text-sm font-medium text-secondary-500">{t("portal.financials.loading") || "Loading invoices..."}</p>
      </div>
    )
  }

  if (invoices.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center px-4">
        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-secondary-100/50 text-secondary-400 dark:bg-app-subtle/50 dark:text-app-text-secondary">
          <Inbox className="h-8 w-8" />
        </div>
        <h3 className="text-lg font-bold text-secondary-900 dark:text-app-text">
          {t("portal.financials.empty.title") || "No Invoices Found"}
        </h3>
        <p className="mt-1 text-sm text-secondary-500 max-w-sm">
          {t("portal.financials.empty.description") || "You do not have any invoices matching your criteria."}
        </p>
      </div>
    )
  }

  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={t("portal.sidebar.financials")}>
      <table role="table" className="nl-portal-records w-full min-w-[640px] text-start text-sm">
        <thead role="rowgroup" className="nl-table-head text-[11px] font-bold uppercase tracking-wider">
          <tr role="row">
            <th role="columnheader" scope="col" className="px-5 py-4">{t("portal.financials.table.invoiceNumber") || "Invoice #"}</th>
            <th role="columnheader" scope="col" className="px-4 py-4">{t("portal.financials.table.date") || "Issue Date"}</th>
            <th role="columnheader" scope="col" className="px-4 py-4">{t("portal.financials.table.dueDate") || "Due Date"}</th>
            <th role="columnheader" scope="col" className="px-4 py-4">{t("portal.financials.table.total") || "Total"}</th>
            <th role="columnheader" scope="col" className="px-4 py-4 w-48">{t("portal.financials.table.payment") || "Payment"}</th>
            <th role="columnheader" scope="col" className="px-4 py-4">{t("portal.financials.table.status") || "Status"}</th>
            <th role="columnheader" scope="col" className="px-5 py-4 text-right rtl:text-left">{t("portal.financials.table.actions") || "Actions"}</th>
          </tr>
        </thead>
        <tbody role="rowgroup" className="divide-y divide-secondary-100 dark:divide-secondary-800/60">
          {invoices.map((inv) => {
            const total = inv.totalAmount
            const paid = Number(inv.paidAmount)
            const percentage = Number(total) > 0 && Number.isFinite(paid)
              ? Math.max(0, Math.min(100, Math.round(paid / Number(total) * 100)))
              : 0

            return (
              <tr role="row"
                key={inv._id}
                className="group cursor-pointer transition-colors hover:bg-secondary-50/60 dark:hover:bg-app-subtle/40"
                onClick={() => onViewDetails(inv)}
              >
                <td role="cell" className="px-5 py-4">
                  <span aria-hidden="true" className="nl-portal-record-label">{t("portal.financials.table.invoiceNumber")}</span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <FileText className="h-4 w-4 text-secondary-400" />
                      <span className="font-mono font-bold text-[var(--nl-accent)]">
                        <bdi dir="ltr">{inv.referenceNumber || inv.invoiceNumber}</bdi>
                      </span>
                    </div>
                    {inv.shipmentRecordId && <p className="mt-1 text-xs text-secondary-500"><bdi>{inv.shipmentSnapshot?.trackingNumber} · v{inv.publishedVersion}</bdi></p>}
                  </div>
                </td>
                <td role="cell" className="px-4 py-4 text-secondary-600 dark:text-app-text-secondary">
                  <span aria-hidden="true" className="nl-portal-record-label">{t("portal.financials.table.date")}</span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs">
                      <Calendar className="h-3.5 w-3.5" />
                      {inv.issueDate ? format(new Date(inv.issueDate), "PP", { locale: dateLocale }) : "-"}
                    </div>
                  </div>
                </td>
                <td role="cell" className="px-4 py-4 text-secondary-600 dark:text-app-text-secondary">
                  <span aria-hidden="true" className="nl-portal-record-label">{t("portal.financials.table.dueDate")}</span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs">
                      <Calendar className="h-3.5 w-3.5" />
                      {inv.dueDate ? format(new Date(inv.dueDate), "PP", { locale: dateLocale }) : "-"}
                    </div>
                  </div>
                </td>
                <td role="cell" className="px-4 py-4">
                  <span aria-hidden="true" className="nl-portal-record-label">{t("portal.financials.table.total")}</span>
                  <div className="min-w-0">
                    <span className="font-bold text-secondary-900 dark:text-app-text">
                      <bdi>{total == null ? "—" : formatInvoiceMoney(total,inv.currency,locale)}</bdi>
                    </span>
                  </div>
                </td>
                <td role="cell" className="px-4 py-4">
                  <span aria-hidden="true" className="nl-portal-record-label">{t("portal.financials.table.payment")}</span>
                  <div className="min-w-0">
                    <div className="flex flex-col gap-1.5">
                      <div className="flex flex-wrap justify-between gap-x-2 text-[10px] font-bold">
                        <span className="text-secondary-500"><bdi>{percentage}%</bdi> {t("portal.financials.metrics.paid") || "Paid"}</span>
                        <span className="text-secondary-700 dark:text-app-text-secondary">
                          <bdi>{inv.remainingAmount == null ? "—" : formatInvoiceMoney(inv.remainingAmount,inv.currency,locale)}</bdi> {t("portal.financials.metrics.remaining") || "Remaining"}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary-100 dark:bg-app-subtle">
                        <div
                          className={cn("h-full rounded-full transition-all", percentage === 100 ? "bg-emerald-500" : percentage > 0 ? "bg-blue-500" : "bg-transparent")}
                          style={{ width: `${percentage}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </td>
                <td role="cell" className="px-4 py-4">
                  <span aria-hidden="true" className="nl-portal-record-label">{t("portal.financials.table.status")}</span>
                  <div className="min-w-0">
                    <InvoiceStatusBadge status={inv.status} />
                  </div>
                </td>
                <td role="cell" className="px-5 py-4 text-right rtl:text-left">
                  <span aria-hidden="true" className="nl-portal-record-label">{t("portal.financials.table.actions")}</span>
                  <div className="min-w-0">
                    {inv.token && <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onViewDetails(inv)
                      }}
                      className="nl-control inline-flex items-center justify-center gap-1 px-3 text-xs font-semibold"
                    >
                      <span>{t("portal.financials.table.view") || "View"}</span>
                      <ChevronRight className="ml-1 h-3.5 w-3.5 rtl:mr-1 rtl:ml-0 rtl:rotate-180" />
                    </button>}
                    {inv._id && <a href={`/api/portal/invoices/${encodeURIComponent(inv._id)}/pdf`} target="_blank" rel="noopener"
                      onClick={event => event.stopPropagation()} className="nl-control ms-2 inline-flex items-center gap-1 px-3 text-xs font-semibold">
                      <Download aria-hidden="true" className="h-3.5 w-3.5" />
                      {t("portal.financials.actions.downloadPdf")}
                    </a>}
                    {inv._id && <button type="button" onClick={event => { event.stopPropagation(); window.open(`/api/portal/invoices/${encodeURIComponent(inv._id)}/pdf`, "_blank", "noopener,noreferrer") }} className="nl-control ms-2 inline-flex items-center gap-1 px-2.5 text-xs font-semibold" aria-label={locale === "ar-EG" ? "طباعة الفاتورة" : "Print invoice"} title={locale === "ar-EG" ? "طباعة الفاتورة" : "Print invoice"}><Printer className="h-3.5 w-3.5" /></button>}
                  </div>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
