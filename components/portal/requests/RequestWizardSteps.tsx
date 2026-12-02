import { useLocale } from "next-intl"

export function RequestWizardSteps({ current }: { current: "services" | "details" }) {
  const ar = useLocale() === "ar"
  const steps = [
    { key: "services", label: ar ? "اختيار الخدمات" : "Choose services" },
    { key: "details", label: ar ? "تفاصيل الطلب" : "Request details" },
  ]

  return (
    <ol aria-label={ar ? "خطوات إنشاء الطلب" : "Request steps"} className="nl-card flex gap-4 p-4">
      {steps.map(({ key, label }, index) => (
        <li key={key} aria-current={current === key ? "step" : undefined} className="nl-request-step flex flex-1 items-center gap-2 text-sm">
          <span aria-hidden="true" className="nl-request-step-index flex size-6 shrink-0 items-center justify-center rounded-full border">{index + 1}</span>
          {label}
        </li>
      ))}
    </ol>
  )
}
