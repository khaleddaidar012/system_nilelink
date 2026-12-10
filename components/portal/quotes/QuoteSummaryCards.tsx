"use client"

import { useTranslations } from "next-intl"
import { FileText, CheckCircle2, Clock } from "lucide-react"
import { cn } from "@/lib/utils"

interface QuoteSummaryCardsProps {
  data: {
    total: number
    accepted: number
    pending: number
  }
  loading: boolean
}

export function QuoteSummaryCards({ data, loading }: QuoteSummaryCardsProps) {
  const t = useTranslations()

  const cards = [
    {
      title: t("portal.quotes.metrics.total") || "Total Quotes",
      value: data.total,
      icon: FileText,
      color: "text-secondary-600 dark:text-app-text-secondary",
      bg: "bg-secondary-100 dark:bg-app-subtle",
    },
    {
      title: t("portal.quotes.metrics.pending") || "Pending",
      value: data.pending,
      icon: Clock,
      color: "text-amber-600 dark:text-amber-400",
      bg: "bg-amber-100 dark:bg-amber-900/40",
    },
    {
      title: t("portal.quotes.metrics.accepted") || "Accepted",
      value: data.accepted,
      icon: CheckCircle2,
      color: "text-emerald-600 dark:text-emerald-400",
      bg: "bg-emerald-100 dark:bg-emerald-900/40",
    },

  ]

  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3">
      {cards.map((card, i) => (
        <div 
          key={i} 
          className="nl-card min-w-0 p-4 sm:p-5"
        >
          <div className="flex items-center gap-3 sm:gap-4">
            <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl sm:h-12 sm:w-12", card.bg, card.color)}>
              <card.icon className="h-5 w-5 sm:h-6 sm:w-6" />
            </div>
            <div>
              <p className="text-xs font-bold text-secondary-500 dark:text-app-text-secondary uppercase tracking-wider mb-1">
                {card.title}
              </p>
              {loading ? (
                <div className="h-7 w-16 animate-pulse rounded bg-secondary-200 dark:bg-app-muted" />
              ) : (
                <p className="text-xl font-bold text-secondary-900 dark:text-app-text sm:text-2xl">
                  {card.value}
                </p>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}
