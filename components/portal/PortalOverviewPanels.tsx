"use client"

import { useLocale } from "next-intl"
import { FileText, Plus, CheckCircle2, Clock, AlertTriangle } from "lucide-react"
import { Link } from "@/navigation"
import { usePortal } from "./PortalContext"

export function PortalOverviewActions() {
  const ar = useLocale() === "ar"
  const { customer, loading, user } = usePortal()
  const canRequest = customer?.accountStatus === "active" || customer?.accountStatus === "warning"
  if (loading || !user?.emailVerified || !canRequest) return null

  return (
    <section className="flex flex-col justify-between gap-4 rounded-[var(--nl-radius-md)] bg-[#161616] p-5 text-[#f2eee6] sm:flex-row sm:items-center dark:border dark:border-[#2c2825] dark:bg-[#1e1c1a]">
      <div className="min-w-0">
        <h2 className="text-base font-semibold">{ar ? "عمليات الشحن" : "Shipping operations"}</h2>
        <p className="mt-1 text-sm text-[#c7bfb3]">{ar ? "تابع طلباتك الحالية أو ابدأ طلب خدمة جديد." : "Review your current requests or start a new service request."}</p>
      </div>
      <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap">
        <Link className="inline-flex min-h-11 w-full items-center justify-center rounded-[var(--nl-radius-sm)] bg-[#f2eee6] px-4 text-sm font-semibold text-[#161616] transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nl-ember)] sm:w-auto" href="/portal/requests">
          {ar ? "عرض الطلبات" : "View requests"}
        </Link>
        <Link className="nl-action inline-flex w-full items-center justify-center gap-1.5 px-4 text-sm font-semibold sm:w-auto" href="/portal/requests/new">
          <Plus aria-hidden="true" className="h-4 w-4" />
          {ar ? "طلب خدمة جديد" : "New service request"}
        </Link>
      </div>
    </section>
  )
}

export function PortalCompanyFile() {
  const ar = useLocale() === "ar"
  const { documentStats, loading } = usePortal()
  const summary = documentStats && [
    {
      label: ar ? "مستندات معتمدة" : "Approved",
      value: documentStats.approvedDocs,
      Icon: CheckCircle2,
      rowClass: "border-emerald-600/20 bg-emerald-500/10 text-[#2f6b45] dark:text-[#7fc79a]",
      badgeClass: "bg-emerald-500/15 text-[#2f6b45] dark:text-[#7fc79a]",
    },
    {
      label: ar ? "قيد المراجعة" : "Pending review",
      value: documentStats.pendingDocs,
      Icon: Clock,
      rowClass: "border-amber-600/20 bg-amber-500/10 text-[#9a6412] dark:text-[#e3ad55]",
      badgeClass: "bg-amber-500/15 text-[#9a6412] dark:text-[#e3ad55]",
    },
    {
      label: ar ? "تحتاج تجديدًا" : "Need renewal",
      value: documentStats.expiringDocs + documentStats.expiredDocs,
      Icon: AlertTriangle,
      rowClass: "border-rose-600/20 bg-rose-500/10 text-[#9e2b25] dark:text-[#e8877d]",
      badgeClass: "bg-rose-500/15 text-[#9e2b25] dark:text-[#e8877d]",
    },
  ]

  return (
    <section className="nl-card flex h-full flex-col p-5">
      <h2 className="flex items-center gap-2 text-sm font-bold text-[var(--nl-text)]">
        <FileText aria-hidden="true" className="h-4 w-4 text-[var(--nl-accent)]" />
        {ar ? "ملف الشركة" : "Company file"}
      </h2>
      {loading ? (
        <p role="status" className="nl-state mt-4 text-sm">{ar ? "جارٍ التحميل…" : "Loading…"}</p>
      ) : summary ? (
        <div className="mt-4 space-y-2.5 text-sm">
          {summary.map(({ label, value, Icon, rowClass, badgeClass }) => (
            <div key={label} className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 ${rowClass}`}>
              <span className="flex items-center gap-2 text-xs font-semibold">
                <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
                {label}
              </span>
              <span className={`inline-flex min-w-7 items-center justify-center rounded-md px-2 py-0.5 text-xs font-bold tabular-nums ${badgeClass}`}>
                {value}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="nl-state mt-4 text-sm">{ar ? "الملخص غير متاح حاليًا." : "The summary is currently unavailable."}</p>
      )}
      <Link href="/portal/documents" className="nl-control mt-4 flex w-full items-center justify-center gap-2 px-4 text-xs font-semibold hover:bg-[var(--nl-bg-surface)]">
        <FileText aria-hidden="true" className="h-3.5 w-3.5" />
        {ar ? "عرض المستندات" : "View documents"}
      </Link>
    </section>
  )
}
