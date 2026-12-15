"use client"
import { motion } from "framer-motion"
import { Check, Clock, Ship, Truck, Plane, Package, Circle } from "lucide-react"
import { useLocale } from "next-intl"
import { serviceStages, trackingKind, type ServiceStage } from "@/lib/requests/tracking"
import { serviceLabels } from "@/lib/requests/progress"

function Note({ stage, ar }: { stage: ServiceStage; ar: boolean }) {
  return stage.staffNote ? (
    <blockquote className="mt-2 rounded-lg border border-[var(--nl-border)] bg-[var(--nl-bg-card)] p-2 text-xs text-[var(--nl-text-muted)]">
      <p>{stage.staffNote}</p>
      <footer className="mt-1 text-[10px] text-[var(--nl-text-tertiary)]">
        {stage.staffNoteAt && `· ${new Date(stage.staffNoteAt).toLocaleString(ar ? "ar-EG" : "en-GB")}`}
      </footer>
    </blockquote>
  ) : null
}

function Dot({ stage }: { stage: ServiceStage }) {
  if (stage.status === "completed") {
    return (
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-emerald-600 bg-emerald-500/10 text-[#2f6b45] dark:border-[#7fc79a] dark:text-[#7fc79a]">
        <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
      </span>
    )
  }
  if (stage.status === "in_progress") {
    return (
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--nl-accent)] bg-[var(--nl-accent-soft)] text-[var(--nl-accent)] motion-safe:animate-pulse">
        <Clock className="h-3.5 w-3.5" />
      </span>
    )
  }
  return (
    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--nl-border-strong)] bg-[var(--nl-bg-card)] text-[var(--nl-text-tertiary)]">
      <Circle className="h-2.5 w-2.5" />
    </span>
  )
}

export function ServiceTracker({ service }: { service: { serviceKey: string; status?: string; trackingStages?: ServiceStage[] } }) {
  const ar = useLocale() === "ar"
  const stages = serviceStages(service)
  const kind = trackingKind(service.serviceKey)
  const hasStarted = stages.some(stage => stage.status === "completed" || stage.status === "in_progress")
  const allDone = stages.length > 0 && stages.every(stage => stage.status === "completed")
  const index = stages.findIndex(stage => stage.status !== "completed")
  const progress = stages.length <= 1 ? 100 : (allDone ? 100 : (Math.max(0, index) / (stages.length - 1)) * 100)
  const Icon = kind === "sea" ? Ship : kind === "road" ? Truck : kind === "air" ? Plane : Package
  const useVertical = kind === "customs" || !hasStarted

  return (
    <section className="rounded-xl border border-[var(--nl-border)] bg-[var(--nl-bg-surface)] p-4">
      <h4 className="mb-4 flex items-center gap-2 text-xs font-bold text-[var(--nl-text)]">
        <Icon className="h-4 w-4 text-[var(--nl-text-muted)]" />
        <span>{serviceLabels[service.serviceKey]?.[ar ? 0 : 1] || service.serviceKey}</span>
      </h4>

      {useVertical ? (
        <ol className="space-y-3">
          {stages.map(stage => (
            <li key={stage.stageKey} className="flex items-start gap-2.5">
              <Dot stage={stage} />
              <div className="min-w-0 flex-1 pt-0.5">
                <p className="text-xs font-medium text-[var(--nl-text)]">{ar ? stage.labelAr : stage.labelEn}</p>
                <Note stage={stage} ar={ar} />
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <div className="overflow-x-auto">
          <div className="min-w-[520px] px-2 pt-2" dir="ltr">
            <div className="relative mb-4 h-1.5 rounded-full bg-[var(--nl-border-strong)]">
              <motion.div
                initial={false}
                animate={{ width: `${progress}%` }}
                className="h-full rounded-full bg-[var(--nl-accent)]"
              />
            </div>
            <ol className="flex justify-between gap-3">
              {stages.map(stage => (
                <li key={stage.stageKey} className="flex flex-1 flex-col items-center text-center" dir={ar ? "rtl" : "ltr"}>
                  <Dot stage={stage} />
                  <p className="mt-2 text-xs font-medium text-[var(--nl-text)]">{ar ? stage.labelAr : stage.labelEn}</p>
                  <Note stage={stage} ar={ar} />
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </section>
  )
}
