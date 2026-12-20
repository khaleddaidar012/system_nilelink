"use client"

import { useLocale } from "next-intl"
import { Search, RefreshCw } from "lucide-react"

interface AdminInvoicesToolbarProps {
  searchQuery: string
  onSearchChange: (q: string) => void
  statusFilter: string
  onStatusChange: (status: string) => void
  documentTypeFilter?: string
  onDocumentTypeChange?: (type: string) => void
  onRefresh: () => void
  loading?: boolean
}

export function AdminInvoicesToolbar({
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusChange,
  documentTypeFilter = "all",
  onDocumentTypeChange,
  onRefresh,
  loading = false,
}: AdminInvoicesToolbarProps) {
  const locale = useLocale()
  const isAr = locale === "ar"

  const statusOptions = [
    { value: "all", labelEn: "All Statuses", labelAr: "جميع الحالات" },
    { value: "draft", labelEn: "Drafts", labelAr: "المسودات" },
    { value: "confirmed", labelEn: "Confirmed", labelAr: "المعتمدة" },
    { value: "sent", labelEn: "Sent", labelAr: "المرسلة" },
    { value: "partially_paid", labelEn: "Partially Paid", labelAr: "مدفوعة جزئياً" },
    { value: "paid", labelEn: "Paid", labelAr: "المدفوعة" },
    { value: "overdue", labelEn: "Overdue", labelAr: "المتأخرة" },
    { value: "cancelled", labelEn: "Cancelled", labelAr: "الملغاة" },
  ]

  const documentTypeOptions = [
    { value: "all", labelEn: "All Doc Types", labelAr: "جميع أنواع المستندات" },
    { value: "statement", labelEn: "Statement (كشف حساب)", labelAr: "كشف حساب" },
    { value: "invoice", labelEn: "Invoice (فاتورة)", labelAr: "فاتورة" },
    { value: "tax_invoice", labelEn: "Tax Invoice (فاتورة ضريبية)", labelAr: "فاتورة ضريبية" },
  ]

  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4 dark:border-app-border-strong">
      {/* Search Input */}
      <div className="relative min-w-0 flex-[1_1_18rem]">
        <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          aria-label={isAr ? "بحث في الفواتير" : "Search invoices"}
          placeholder={isAr ? "بحث برقم الفاتورة، اسم العميل، رقم الشحنة..." : "Search by invoice #, customer name, tracking #..."}
          className="nl-control w-full py-2 ps-9 pe-4 text-sm"
        />
      </div>

      {/* Filter Tabs & Refresh */}
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {onDocumentTypeChange && (
          <select
            value={documentTypeFilter}
            onChange={(e) => onDocumentTypeChange(e.target.value)}
            aria-label={isAr ? "نوع المستند" : "Document type"}
            className="nl-control max-w-full px-3 py-2 text-xs font-semibold"
          >
            {documentTypeOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {isAr ? opt.labelAr : opt.labelEn}
              </option>
            ))}
          </select>
        )}

        <select
          value={statusFilter}
          onChange={(e) => onStatusChange(e.target.value)}
          aria-label={isAr ? "حالة الفاتورة" : "Invoice status"}
          className="nl-control max-w-full px-3 py-2 text-xs font-semibold"
        >
          {statusOptions.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {isAr ? opt.labelAr : opt.labelEn}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="p-2 text-slate-500 hover:text-slate-700 dark:text-app-text-secondary dark:hover:text-app-text-secondary rounded-xl hover:bg-slate-100 dark:hover:bg-app-subtle transition-colors disabled:opacity-50"
          title={isAr ? "تحديث" : "Refresh"}
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin text-primary-500" : ""}`} />
        </button>
      </div>
    </div>
  )
}
