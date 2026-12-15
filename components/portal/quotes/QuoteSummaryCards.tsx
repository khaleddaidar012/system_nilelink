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
      color: "text-[#35587a] dark:text-[#93b4d4]",
      bg: "bg-[#35587a]/10 dark:bg-[#93b4d4]/15",
    },
    {
      title: t("portal.quotes.metrics.pending") || "Pending",
      value: data.pending,
      icon: Clock,
      color: "text-[#9a6412] dark:text-[#e3ad55]",
      bg: "bg-amber-500/10 dark:bg-amber-500/15",
    },
    {
      title: t("portal.quotes.metrics.accepted") || "Accepted",
      value: data.accepted,
      icon: CheckCircle2,
      color: "text-[#2f6b45] dark:text-[#7fc79a]",
      bg: "bg-emerald-500/10 dark:bg-emerald-500/15",
    },
  ]

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
      {cards.map((card, i) => (
        <div
          key={i}
          className="nl-card min-w-0 p-5"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[var(--nl-text-muted)]">
                {card.title}
              </p>
              {loading ? (
                <div className="h-8 w-16 animate-pulse rounded bg-[var(--nl-bg-subtle)]" />
              ) : (
                <p className="text-2xl font-bold tabular-nums text-[var(--nl-text)] sm:text-3xl">
                  {card.value}
                </p>
              )}
            </div>
            <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", card.bg, card.color)}>
              <card.icon className="h-5 w-5" />
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}
