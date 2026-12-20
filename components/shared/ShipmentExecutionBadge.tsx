import type { ShipmentExecutionStatus } from "@/lib/shipments/request-shipment"

const badges = {
  processing: ["قيد التنفيذ", "In progress", "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200"],
  completed: ["مكتملة", "Completed", "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"],
  cancelled: ["ملغاة", "Cancelled", "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200"],
}

export function ShipmentExecutionBadge({ status, ar }: { status?: ShipmentExecutionStatus | null; ar: boolean }) {
  if (!status) return <span>—</span>
  const [arabic, english, colors] = badges[status]
  return <span className={`inline-block whitespace-nowrap rounded-md px-2 py-1 text-xs font-semibold ${colors}`}>{ar ? arabic : english}</span>
}
