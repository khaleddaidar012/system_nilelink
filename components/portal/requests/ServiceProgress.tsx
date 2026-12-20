"use client"
import { executionServices } from "@/lib/requests/execution"
import { Check, Clock, LockKeyhole } from "lucide-react"
import { serviceStages } from "@/lib/requests/tracking"
import { useLocale } from "next-intl"
import { serviceLabels } from "@/lib/requests/progress"
import { ServiceTracker } from "./ServiceTracker"
import type { ServiceStage } from "@/lib/requests/tracking"
import { Link } from "@/navigation"
import { ExecutionPanel, useExecutionAccordion } from "@/components/shared/ExecutionAccordion"

export function PublishedInvoiceLink({ invoice }: { invoice?: { token: string; invoiceNumber: string; referenceNumber?: string } | null }) {
  const ar = useLocale() === "ar"
  if (!invoice) return null
  return (
    <Link
      href={`/invoice/${invoice.token}`}
      className="inline-flex rounded-xl border border-[var(--nl-accent)]/30 bg-[var(--nl-accent-soft)] px-3 py-2 text-xs font-bold text-[var(--nl-accent)] hover:underline"
    >
      {ar ? "معاينة الفاتورة" : "Preview invoice"} · <bdi dir="ltr">{invoice.referenceNumber || invoice.invoiceNumber}</bdi>
    </Link>
  )
}

export function ServiceProgress({ services, compact = false, requestId, viewerId }: {
  services: { _id: string; serviceKey: string; status: string; trackingStages?: ServiceStage[] }[]
  compact?: boolean
  requestId?: string
  viewerId?: string
}) {
  const ar = useLocale() === "ar"
  const lang = ar ? 0 : 1
  const ordered = executionServices(services)
  const current = ordered.find(service => !service.executionLocked && !service.executionCompleted)?._id ?? null
  const { open, toggle } = useExecutionAccordion(
    requestId && viewerId ? `customer:${viewerId}:${requestId}` : undefined,
    ordered.map(service => service._id),
    current,
  )

  const rows = ordered.map(service => {
    const stages = serviceStages(service)
    const completed = stages.filter(stage => stage.status === "completed").length
    const label = serviceLabels[service.serviceKey]?.[lang] || service.serviceKey
    const status = service.executionLocked
      ? (ar ? "في انتظار اكتمال " : "Awaiting ") + (serviceLabels[service.waitingForService!]?.[lang] || service.waitingForService)
      : service.executionCompleted
        ? (ar ? "مكتملة" : "Completed")
        : stages.some(stage => stage.status === "in_progress")
          ? (ar ? "قيد التنفيذ" : "In progress")
          : (ar ? "جاهزة للبدء" : "Ready to start")
    const Icon = service.executionCompleted ? Check : service.executionLocked ? LockKeyhole : Clock
    const toneClass = service.executionCompleted
      ? "border-emerald-500/30 bg-emerald-500/10 text-[#2f6b45] dark:text-[#7fc79a]"
      : stages.some(stage => stage.status === "in_progress")
        ? "border-[#35587a]/30 bg-[#35587a]/10 text-[#35587a] dark:border-[#93b4d4]/30 dark:bg-[#93b4d4]/15 dark:text-[#93b4d4]"
        : "border-[var(--nl-border)] bg-[var(--nl-bg-surface)] text-[var(--nl-text-muted)]"
    return { service, stages, completed, label, status, Icon, toneClass }
  })

  if (compact) {
    return (
      <ul className="flex flex-col items-start gap-1.5" aria-label={ar ? "الخدمات ومراحل التنفيذ" : "Services and progress"}>
        {rows.map(({ service, stages, completed, label, status, Icon, toneClass }) => (
          <li
            key={service._id}
            className={`inline-flex max-w-full items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium ${toneClass}`}
            title={status}
          >
            <Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{service.executionOrder}. {label}</span>
            <span className="shrink-0 border-s border-current/20 ps-1.5 tabular-nums" aria-label={`${status}: ${completed}/${stages.length}`}>
              {completed}/{stages.length}
            </span>
          </li>
        ))}
      </ul>
    )
  }

  return (
    <section className="space-y-4">
      {ordered.length > 0 && ordered.every(service => service.executionCompleted) && (
        <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm font-bold text-[#2f6b45] dark:text-[#7fc79a]">
          {ar ? "تم الانتهاء من الطلب" : "Request completed"}
        </p>
      )}
      {rows.map(({ service, stages, completed, label, status }) => (
        <div key={service._id} className="nl-card p-5">
          <ExecutionPanel title={`${service.executionOrder}. ${label}`} status={`${status} · ${completed}/${stages.length}`}
            open={open === service._id} onToggle={() => toggle(service._id)}>
            <ServiceTracker service={service} />
          </ExecutionPanel>
        </div>
      ))}
    </section>
  )
}
