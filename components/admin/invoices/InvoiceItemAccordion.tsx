import { ChevronDown, ChevronUp } from "lucide-react"
import type { ReactNode } from "react"

export function InvoiceItemAccordion({ expanded, onToggle, title, summary, children, itemId, keepMounted = false }: {
  expanded: boolean
  onToggle: () => void
  title: string
  summary: ReactNode
  children: ReactNode
  itemId?: string
  keepMounted?: boolean
}) {
  return <div data-cost-id={itemId} className="rounded-xl border border-slate-200 bg-white transition dark:border-app-border-strong dark:bg-app-card">
    <button type="button" aria-expanded={expanded} onClick={onToggle} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-start hover:bg-slate-50 dark:hover:bg-app-subtle/60">
      <span className="flex min-w-0 items-center gap-2.5">
        {expanded ? <ChevronUp className="h-4 w-4 shrink-0 text-primary-600" aria-hidden="true" /> : <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />}
        <span className="truncate text-sm font-bold text-slate-900 dark:text-app-text">{title}</span>
      </span>
      <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold tabular-nums text-slate-700 dark:bg-app-subtle dark:text-app-text-secondary">{summary}</span>
    </button>
    {(expanded || keepMounted) && <div hidden={!expanded} className="border-t border-slate-100 p-4 dark:border-app-border-strong">{children}</div>}
  </div>
}
