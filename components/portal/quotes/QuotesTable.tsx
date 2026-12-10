"use client"

import { useLocale, useTranslations } from "next-intl"
import { QuoteStatusBadge } from "./QuoteStatusBadge"
import { ChevronRight, FileText, Calendar, Inbox } from "lucide-react"
import { format } from "date-fns"
import { ar, enGB } from "date-fns/locale"
import { Link } from "@/navigation"

interface QuotesTableProps {
  quotes: any[]
  loading: boolean
  onViewDetails: (quote: any) => void
}

export function QuotesTable({ quotes, loading, onViewDetails }: QuotesTableProps) {
  const t = useTranslations()
  const dateLocale = useLocale() === "ar" ? ar : enGB

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-20" role="status">
        <div className="h-8 w-8 motion-safe:animate-spin rounded-full border-4 border-primary-200 border-t-primary-600"></div>
        <p className="mt-4 text-sm font-medium text-secondary-500">{t("portal.quotes.loading") || "Loading quotes..."}</p>
      </div>
    )
  }

  if (quotes.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center px-4">
        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-secondary-100/50 text-secondary-400 dark:bg-app-subtle/50 dark:text-app-text-secondary">
          <Inbox className="h-8 w-8" />
        </div>
        <h3 className="text-lg font-bold text-secondary-900 dark:text-app-text">
          {t("portal.quotes.empty.title") || "No Quotes Found"}
        </h3>
        <p className="mt-1 text-sm text-secondary-500 max-w-sm">
          {t("portal.quotes.empty.description") || "You don't have any shipping quotes matching your criteria at the moment."}
        </p>
      </div>
    )
  }

  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={t("portal.sidebar.quotes")}>
      <table role="table" className="nl-portal-records w-full min-w-[640px] text-start text-sm">
        <thead role="rowgroup" className="nl-table-head text-[11px] font-bold uppercase tracking-wider">
          <tr role="row">
            <th role="columnheader" scope="col" className="px-5 py-4">{t("portal.quotes.table.quoteNumber") || "Quote #"}</th>
            <th role="columnheader" scope="col" className="px-4 py-4">{t("portal.quotes.table.requestNumber") || "Request #"}</th>
            <th role="columnheader" scope="col" className="px-4 py-4">{t("portal.quotes.table.date") || "Created Date"}</th>
            <th role="columnheader" scope="col" className="px-4 py-4">{t("portal.quotes.table.validUntil") || "Valid Until"}</th>
            <th role="columnheader" scope="col" className="px-4 py-4">{t("portal.quotes.table.status") || "Status"}</th>
            <th role="columnheader" scope="col" className="px-5 py-4 text-right rtl:text-left">{t("portal.quotes.table.actions") || "Actions"}</th>
          </tr>
        </thead>
        <tbody role="rowgroup" className="divide-y divide-secondary-100 dark:divide-secondary-800/60">
          {quotes.map((quote) => (
            <tr role="row"
              key={quote._id}
              className="group cursor-pointer transition-colors hover:bg-secondary-50/60 dark:hover:bg-app-subtle/40"
              onClick={() => onViewDetails(quote)}
            >
              <td role="cell" className="px-5 py-4">
                <span aria-hidden="true" className="nl-portal-record-label">{t("portal.quotes.table.quoteNumber")}</span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-secondary-400" />
                    <Link href={`/portal/quotes/${quote._id}`} onClick={event => event.stopPropagation()} className="font-mono font-bold text-[var(--nl-accent)] hover:underline">
                      <bdi dir="ltr">{quote.quoteNumber}</bdi>
                    </Link>
                  </div>
                </div>
              </td>
              <td role="cell" className="px-4 py-4 font-mono text-xs text-secondary-500">
                <span aria-hidden="true" className="nl-portal-record-label">{t("portal.quotes.table.requestNumber")}</span>
                <div className="min-w-0">
                  <bdi dir="ltr">{quote.requestNumber || quote.requestId?.trackingNumber || "-"}</bdi>
                </div>
              </td>

              <td role="cell" className="px-4 py-4 text-secondary-600 dark:text-app-text-secondary">
                <span aria-hidden="true" className="nl-portal-record-label">{t("portal.quotes.table.date")}</span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs">
                    <Calendar className="h-3.5 w-3.5" />
                    {quote.createdAt ? format(new Date(quote.createdAt), "PP", { locale: dateLocale }) : "-"}
                  </div>
                </div>
              </td>
              <td role="cell" className="px-4 py-4 text-secondary-600 dark:text-app-text-secondary">
                <span aria-hidden="true" className="nl-portal-record-label">{t("portal.quotes.table.validUntil")}</span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs">
                    <Calendar className="h-3.5 w-3.5" />
                    {quote.validUntil ? format(new Date(quote.validUntil), "PP", { locale: dateLocale }) : "-"}
                  </div>
                </div>
              </td>
              <td role="cell" className="px-4 py-4">
                <span aria-hidden="true" className="nl-portal-record-label">{t("portal.quotes.table.status")}</span>
                <div className="min-w-0">
                  <QuoteStatusBadge status={quote.status} />
                </div>
              </td>
              <td role="cell" className="px-5 py-4 text-right rtl:text-left">
                <span aria-hidden="true" className="nl-portal-record-label">{t("portal.quotes.table.actions")}</span>
                <div className="min-w-0">
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      onViewDetails(quote)
                    }}
                    className="nl-control inline-flex items-center justify-center gap-1 px-3 text-xs font-semibold"
                  >
                    <span>{t("portal.quotes.table.view") || "View"}</span>
                    <ChevronRight className="ml-1 h-3.5 w-3.5 rtl:mr-1 rtl:ml-0 rtl:rotate-180" />
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
