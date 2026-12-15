"use client"

import { useTranslations } from "next-intl"
import { cn } from "@/lib/utils"

export function QuoteStatusBadge({ status }: { status: string }) {
  const t = useTranslations()

  let styles = "border-[var(--nl-border)] bg-[var(--nl-bg-surface)] text-[var(--nl-text-muted)]"

  if (status === "sent" || status === "pending" || status === "viewed" || status === "partially_accepted") {
    styles = "border-[#35587a]/30 bg-[#35587a]/10 text-[#35587a] dark:border-[#93b4d4]/30 dark:bg-[#93b4d4]/15 dark:text-[#93b4d4]"
  } else if (status === "accepted") {
    styles = "border-emerald-500/30 bg-emerald-500/10 text-[#2f6b45] dark:text-[#7fc79a]"
  } else if (status === "rejected") {
    styles = "border-rose-500/30 bg-rose-500/10 text-[#9e2b25] dark:text-[#e8877d]"
  } else if (status === "expired") {
    styles = "border-amber-500/30 bg-amber-500/10 text-[#9a6412] dark:text-[#e3ad55]"
  }

  return (
    <span className={cn("nl-chip inline-flex max-w-full items-center border px-2.5 py-0.5 text-[11px] font-bold tracking-wide", styles)}>
      {t(`portal.quotes.status.${status}`) || status}
    </span>
  )
}
