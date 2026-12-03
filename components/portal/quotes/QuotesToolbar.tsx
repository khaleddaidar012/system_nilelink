"use client"

import { useLocale, useTranslations } from "next-intl"
import { Search, Filter } from "lucide-react"

interface QuotesToolbarProps {
  searchQuery: string
  setSearchQuery: (val: string) => void
  statusFilter: string
  setStatusFilter: (val: string) => void
}

export function QuotesToolbar({
  searchQuery,
  setSearchQuery,
  statusFilter,
  setStatusFilter,
}: QuotesToolbarProps) {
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
          placeholder={t("portal.quotes.searchPlaceholder") || "Search quote # or request..."}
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
            <option value="all">{t("portal.quotes.filters.all") || "All Statuses"}</option>
            <option value="pending">{t("portal.quotes.status.pending") || "Pending"}</option>
            <option value="sent">{t("portal.quotes.status.sent") || "Sent"}</option>
            <option value="accepted">{t("portal.quotes.status.accepted") || "Accepted"}</option>
            <option value="partially_accepted">{t("portal.quotes.status.partially_accepted")}</option>
            <option value="rejected">{t("portal.quotes.status.rejected") || "Rejected"}</option>
          </select>
        </div>
        
      </div>

    </div>
  )
}
