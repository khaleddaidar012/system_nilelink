"use client"

import { useLocale } from "next-intl"
import { FileText, Plus } from "lucide-react"
import { Link } from "@/navigation"
import { usePortal } from "./PortalContext"

export function PortalOverviewActions() {
  const ar = useLocale() === "ar"
  const { customer, loading, user } = usePortal()
  const canRequest = customer?.accountStatus === "active" || customer?.accountStatus === "warning"
  if (loading || !user?.emailVerified || !canRequest) return null

  return (
    <section className="flex flex-wrap items-center justify-between gap-4 rounded-[var(--nl-radius-md)] bg-[var(--nl-steel)] p-5 text-[var(--nl-chalk)]">
      <div className="min-w-0">
        <h2 className="text-base font-semibold">{ar ? "عمليات الشحن" : "Shipping operations"}</h2>
        <p className="mt-1 text-sm">{ar ? "تابع طلباتك الحالية أو ابدأ طلب خدمة جديد." : "Review your current requests or start a new service request."}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link className="inline-flex min-h-11 items-center rounded-[var(--nl-radius-sm)] bg-[var(--nl-chalk)] px-3 text-sm font-semibold text-[var(--nl-steel)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--nl-ember)]" href="/portal/requests">
          {ar ? "عرض الطلبات" : "View requests"}
        </Link>
        <Link className="nl-action inline-flex items-center gap-1.5 px-3 text-sm font-semibold" href="/portal/requests/new">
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
    { label: ar ? "مستندات معتمدة" : "Approved", value: documentStats.approvedDocs },
    { label: ar ? "قيد المراجعة" : "Pending review", value: documentStats.pendingDocs },
    { label: ar ? "تحتاج تجديدًا" : "Need renewal", value: documentStats.expiringDocs + documentStats.expiredDocs },
  ]

  return (
    <section className="nl-card p-5">
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <FileText aria-hidden="true" className="h-4 w-4" />
        {ar ? "ملف الشركة" : "Company file"}
      </h2>
      {loading ? (
        <p role="status" className="nl-state mt-4 text-sm">{ar ? "جارٍ التحميل…" : "Loading…"}</p>
      ) : summary ? (
        <dl className="mt-4 space-y-2 text-sm">
          {summary.map(({ label, value }) => (
            <div key={label} className="flex justify-between gap-2">
              <dt>{label}</dt>
              <dd className="font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="nl-state mt-4 text-sm">{ar ? "الملخص غير متاح حاليًا." : "The summary is currently unavailable."}</p>
      )}
      <Link href="/portal/documents" className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold text-[var(--nl-accent)] underline underline-offset-4">
        {ar ? "عرض المستندات" : "View documents"}
      </Link>
    </section>
  )
}
