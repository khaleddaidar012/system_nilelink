"use client"

import { useTranslations, useLocale } from "next-intl"
import { FileText, Wallet, CreditCard } from "lucide-react"
import { cn } from "@/lib/utils"

interface FinancialsSummaryCardsProps {
  data: {
    totalInvoicesValue: number | null
    totalPaid: number | null
    totalRemaining: number | null
    byCurrency?: Record<string, { totalInvoicesValue: number | null; totalPaid: number | null; totalRemaining: number | null }>
  }
  count: number
  loading: boolean
}

export function FinancialsSummaryCards({ data, count, loading }: FinancialsSummaryCardsProps) {
  const t = useTranslations()
  const isAr = useLocale() === "ar"

  const formatCurrency = (key: "totalInvoicesValue" | "totalPaid" | "totalRemaining") => {
    const groups = Object.entries(data.byCurrency ?? {})
    const numberFormat = new Intl.NumberFormat(isAr ? "ar-EG" : "en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    const review = isAr ? "يتطلب مراجعة" : "Review required"
    if (!groups.length) return data[key] === null ? review : numberFormat.format(data[key])

    return groups.map(([currency, group]) => (
      <span key={currency} className="block">
        {group[key] === null ? review : <bdi>{numberFormat.format(group[key])}</bdi>}
        {" "}<bdi>{currency === "UNKNOWN" ? (isAr ? "عملة غير محددة" : "Unspecified currency") : currency}</bdi>
      </span>
    ))
  }

  const cards = [
    {
      title: t("portal.financials.metrics.totalValue") || "Total Invoices Value",
      value: formatCurrency("totalInvoicesValue"),
      subtitle: `${count} ${t("portal.financials.metrics.invoices") || "invoices"}`,
      icon: FileText,
      color: "text-blue-600 dark:text-blue-400",
      bg: "bg-blue-100 dark:bg-blue-900/40",
      border: "border-blue-200/50 dark:border-blue-800/30"
    },
    {
      title: t("portal.financials.metrics.totalPaid") || "Total Paid",
      value: formatCurrency("totalPaid"),
      subtitle: t("portal.financials.metrics.received") || "Payments received",
      icon: Wallet,
      color: "text-emerald-600 dark:text-emerald-400",
      bg: "bg-emerald-100 dark:bg-emerald-900/40",
      border: "border-emerald-200/50 dark:border-emerald-800/30"
    },
    {
      title: t("portal.financials.metrics.totalRemaining") || "Total Remaining",
      value: formatCurrency("totalRemaining"),
      subtitle: t("portal.financials.metrics.outstanding") || "Outstanding balance",
      icon: CreditCard,
      color: "text-rose-600 dark:text-rose-400",
      bg: "bg-rose-100 dark:bg-rose-900/40",
      border: "border-rose-200/50 dark:border-rose-800/30"
    },
  ]

  return (
    <div className="grid grid-cols-1 gap-4 sm:gap-6 md:grid-cols-3">
      {cards.map((card, i) => (
        <div 
          key={i} 
          className={cn(
            "nl-card min-w-0 p-5 sm:p-6",
            card.border
          )}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-bold text-secondary-500 dark:text-app-text-secondary uppercase tracking-wider mb-2">
                {card.title}
              </p>
              {loading ? (
                <div className="h-8 w-32 animate-pulse rounded bg-secondary-200 dark:bg-app-muted mb-1" />
              ) : (
                <div className="mb-1 text-lg font-semibold tabular-nums sm:text-xl">
                  {card.value}
                </div>
              )}
              <p className="text-sm font-medium text-secondary-500 dark:text-app-text-secondary">
                {card.subtitle}
              </p>
            </div>
            <div className={cn("flex h-12 w-12 shrink-0 items-center justify-center rounded-xl", card.bg, card.color)}>
              <card.icon className="h-6 w-6" />
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}
