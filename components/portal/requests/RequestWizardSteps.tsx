import { useLocale } from "next-intl"
import { Check } from "lucide-react"

export function RequestWizardSteps({ current }: { current: "services" | "details" }) {
  const ar = useLocale() === "ar"
  const steps = [
    { key: "services", label: ar ? "اختيار الخدمات" : "Choose services" },
    { key: "details", label: ar ? "تفاصيل الطلب" : "Request details" },
  ] as const

  return (
    <ol aria-label={ar ? "خطوات إنشاء الطلب" : "Request steps"} className="nl-card flex flex-wrap gap-4 p-4">
      {steps.map(({ key, label }, index) => {
        const isCompleted = current === "details" && key === "services"
        const isActive = current === key
        return (
          <li key={key} aria-current={isActive ? "step" : undefined} className="nl-request-step flex flex-1 items-center gap-2.5 text-sm">
            <span
              aria-hidden="true"
              className={
                isCompleted
                  ? "flex size-6 shrink-0 items-center justify-center rounded-full border border-emerald-600 bg-emerald-600 text-white"
                  : isActive
                    ? "nl-request-step-index flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold"
                    : "flex size-6 shrink-0 items-center justify-center rounded-full border border-[var(--nl-border-strong)] bg-[var(--nl-bg-surface)] text-xs font-semibold text-[var(--nl-text-muted)]"
              }
            >
              {isCompleted ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : index + 1}
            </span>
            <span className={isActive ? "font-semibold text-[var(--nl-text)]" : isCompleted ? "font-semibold text-[#2f6b45] dark:text-[#7fc79a]" : "text-[var(--nl-text-muted)]"}>
              {label}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
