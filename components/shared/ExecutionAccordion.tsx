"use client"

import { useEffect, useId, useState, type ReactNode } from "react"
import { ChevronDown } from "lucide-react"

type Selection = { current: string | null; open: string | null }

export function useExecutionAccordion(scope: string | undefined, ids: string[], current: string | null) {
  const key = scope ? `nilelink:execution-panel:${scope}` : null
  const [choice, setChoice] = useState<{ key: string | null; selection: Selection } | null>(null)
  const saved = choice?.key === key ? choice?.selection : null
  const valid = saved && saved.current === current && (saved.open === null || ids.includes(saved.open))
  const open = valid ? saved.open : current

  useEffect(() => {
    if (!key) return
    try {
      const raw = localStorage.getItem(key)
      if (!raw) return
      const selection = JSON.parse(raw)
      if (selection && (selection.current === null || typeof selection.current === "string") &&
          (selection.open === null || typeof selection.open === "string")) {
        setChoice({ key, selection })
      }
    } catch {
      // Storage may be disabled.
    }
  }, [key])

  useEffect(() => {
    if (!saved || valid) return
    setChoice(null)
    if (key) {
      try { localStorage.removeItem(key) } catch {}
    }
  }, [key, saved, valid])

  function toggle(id: string) {
    const selection = { current, open: open === id ? null : id }
    setChoice({ key, selection })
    if (key) {
      try { localStorage.setItem(key, JSON.stringify(selection)) } catch {}
    }
  }

  return { open, toggle }
}

export function ExecutionPanel({ title, status, open, onToggle, children }: {
  title: string
  status: string
  open: boolean
  onToggle: () => void
  children: ReactNode
}) {
  const id = useId()
  return (
    <>
      <h3>
        <button type="button" id={`${id}-toggle`} aria-expanded={open} aria-controls={`${id}-panel`}
          onClick={onToggle} className="flex w-full items-center justify-between gap-3 rounded-lg text-start focus-visible:outline-2 focus-visible:outline-offset-4">
          <span className="min-w-0">
            <span className="block text-sm font-bold">{title}</span>
            <span className="mt-1 block text-xs font-normal">{status}</span>
          </span>
          <ChevronDown aria-hidden="true" className={`size-4 shrink-0 ${open ? "rotate-180" : ""}`} />
        </button>
      </h3>
      <div id={`${id}-panel`} role="region" aria-labelledby={`${id}-toggle`} hidden={!open}>
        <div className="pt-3">{children}</div>
      </div>
    </>
  )
}
