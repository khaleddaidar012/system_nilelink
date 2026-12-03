"use client"

import { useLocale, useTranslations } from "next-intl"
import { Search, Filter } from "lucide-react"

interface FinancialsToolbarProps {
  searchQuery: string
  setSearchQuery: (val: string) => void
  statusFilter: string
  setStatusFilter: (val: string) => void
}

export function FinancialsToolbar({
  searchQuery,
  setSearchQuery,
  statusFilter,
  setStatusFilter,
}: FinancialsToolbarProps) {
  const t = useTranslations()
  const ar = useLocale() === "ar"

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
      
      <div className="relative w-full sm:max-w-xs">
        <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 rtl:left-auto rtl:right-0 rtl:pr-3">
          <Search className="h-4 w-4 text-secondary-400" />
        </div>
        <input
          type="search"
          aria-label={ar ? "بحث" : "Search"}
          placeholder={t("portal.financials.searchPlaceholder") || "Search invoice #..."}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="nl-control w-full py-2 ps-9 pe-4 text-sm"
        />
      </div>

      <div className="flex items-center gap-3">
        <div className="relative flex items-center">
          <Filter className="absolute left-3 h-4 w-4 text-secondary-400 rtl:left-auto rtl:right-3" />
          <select
            aria-label={ar ? "الحالة" : "Status"}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="nl-filter ps-9 pe-4 text-sm"
          >
            <option value="all">{t("portal.financials.filters.all") || "All Statuses"}</option>
            <option value="active">{ar ? "الفواتير النشطة" : "Active invoices"}</option>
            <option value="sent">{t("portal.financials.status.sent") || "Sent"}</option>
            <option value="partially_paid">{t("portal.financials.status.partially_paid") || "Partially Paid"}</option>
            <option value="paid">{t("portal.financials.status.paid") || "Paid"}</option>
            <option value="overdue">{t("portal.financials.status.overdue") || "Overdue"}</option>
          </select>
        </div>
        
      </div>

    </div>
  )
}
