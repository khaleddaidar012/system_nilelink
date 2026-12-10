"use client"

import { useLocale, useTranslations } from "next-intl"
import { cn } from "@/lib/utils"

export function InvoiceStatusBadge({ status }: { status: string }) {
  const t = useTranslations()
  const ar=useLocale()==="ar"
  const labels:Record<string,[string,string]>={draft:["مسودة","Draft"],confirmed:["منشورة","Published"],sent:["مرسلة","Sent"],partially_paid:["مسددة جزئيًا","Partially paid"],paid:["مسددة","Paid"],overdue:["متأخرة","Overdue"],cancelled:["ملغاة","Cancelled"]}
  
  let styles = "bg-secondary-100 text-secondary-700 dark:bg-app-subtle dark:text-app-text-secondary"
  
  if (status === "draft") {
    styles = "bg-secondary-100 text-secondary-700 border-secondary-200 dark:bg-app-subtle dark:text-app-text-secondary"
  } else if (status === "sent" || status === "confirmed") {
    styles = "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-400 dark:border-blue-800/50"
  } else if (status === "partially_paid") {
    styles = "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-900/30 dark:text-indigo-400 dark:border-indigo-800/50"
  } else if (status === "paid") {
    styles = "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-400 dark:border-emerald-800/50"
  } else if (status === "overdue") {
    styles = "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-900/30 dark:text-rose-400 dark:border-rose-800/50"
  } else if (status === "cancelled") {
    styles = "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/30 dark:text-amber-400 dark:border-amber-800/50"
  }

  return (
    <span className={cn("inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide", styles)}>
      {t.has(`portal.financials.status.${status}`)?t(`portal.financials.status.${status}`):labels[status]?.[ar?0:1]??(ar?"حالة غير معروفة":"Unknown status")}
    </span>
  )
}
