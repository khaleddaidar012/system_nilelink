"use client"
import { useCallback, useEffect, useState } from "react"
import { useLocale } from "next-intl"
import { Check, Circle, Clock } from "lucide-react"
import { usePortalLiveRefresh } from "@/hooks/useLiveUpdates"
import { serviceLabels } from "@/lib/requests/progress"
import { executionServices } from "@/lib/requests/execution"
import { serviceStages } from "@/lib/requests/tracking"
import { ServiceProgress } from "./ServiceProgress"
import { usePortal } from "@/components/portal/PortalContext"

export function RequestTracking({ requestId, compactGrid = false }: { requestId: string; compactGrid?: boolean }) {
  return <TrackingContent key={requestId} requestId={requestId} compactGrid={compactGrid} />
}

function TrackingContent({ requestId, compactGrid }: { requestId: string; compactGrid: boolean }) {
  const ar = useLocale() === "ar"
  const { user } = usePortal()
  const [rows, setRows] = useState<any[] | null>(null)
  const [error, setError] = useState(false)

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/portal/requests/${requestId}/tracking`, { cache: "no-store" })
      if (!response.ok) throw new Error()
      setRows((await response.json()).serviceTracking || [])
      setError(false)
    } catch {
      setError(true)
    }
  }, [requestId])

  useEffect(() => { void load() }, [load])
  usePortalLiveRefresh(() => { void load() }, ["request_updated"])

  if (error) {
    return (
      <button onClick={() => void load()} className="text-sm text-[#9a6412] dark:text-[#e3ad55]">
        {ar ? "تعذّر تحميل المراحل، اضغط لإعادة المحاولة" : "Unable to load stages. Retry"}
      </button>
    )
  }

  if (!rows) return <p role="status" className="text-sm">{ar ? "جاري تحميل مراحل التنفيذ" : "Loading execution stages"}</p>

  const mappedServices = rows.map(row => ({
    _id: row.serviceId,
    serviceKey: row.serviceKey,
    status: row.isCompleted ? "completed" : row.stages?.some((stage: any) => stage.status === "in_progress") ? "active" : "pending",
    trackingStages: row.stages,
  }))

  if (compactGrid) {
    const ordered = executionServices(mappedServices)
    return (
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {ordered.map(service => {
          const stages = serviceStages(service)
          const completed = stages.filter(stage => stage.status === "completed").length
          const label = serviceLabels[service.serviceKey]?.[ar ? 0 : 1] || service.serviceKey
          const badgeText = service.executionCompleted
            ? `${ar ? "مكتملة" : "Completed"} · ${completed}/${stages.length}`
            : service.executionLocked
              ? `${ar ? "قيد الانتظار" : "Awaiting"} · ${completed}/${stages.length}`
              : stages.some(s => s.status === "in_progress")
                ? `${ar ? "قيد التنفيذ" : "In progress"} · ${completed}/${stages.length}`
                : `${ar ? "جاهز للبدء" : "Ready to start"} · ${completed}/${stages.length}`
          const badgeTone = service.executionCompleted
            ? "bg-emerald-500/10 text-[#2f6b45] dark:text-[#7fc79a]"
            : "bg-[#35587a]/10 text-[#35587a] dark:bg-[#93b4d4]/15 dark:text-[#93b4d4]"

          return (
            <div key={service._id} className="rounded-xl border border-[var(--nl-border)] bg-[var(--nl-bg-surface)] p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-[var(--nl-text)]">{service.executionOrder}. {label}</h3>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${badgeTone}`}>{badgeText}</span>
              </div>
              <ul className="space-y-1.5">
                {stages.map(stage => (
                  <li key={stage.stageKey} className="flex items-center gap-2 text-xs text-[var(--nl-text-muted)]">
                    {stage.status === "completed" ? (
                      <Check className="h-3.5 w-3.5 shrink-0 text-[#2f6b45] dark:text-[#7fc79a]" />
                    ) : stage.status === "in_progress" ? (
                      <Clock className="h-3.5 w-3.5 shrink-0 text-[var(--nl-accent)]" />
                    ) : (
                      <Circle className="h-3 w-3 shrink-0 text-[var(--nl-text-tertiary)]" />
                    )}
                    <span className={stage.status === "completed" ? "text-[var(--nl-text)]" : ""}>
                      {ar ? stage.labelAr : stage.labelEn}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
      </div>
    )
  }

  return <div className="space-y-3"><ServiceProgress services={mappedServices} requestId={requestId} viewerId={user?.id} /></div>
}
