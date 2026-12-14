"use client"

import { useEffect, useId, useRef, useState, type ReactNode } from "react"
import { ArrowLeft, ArrowRight } from "lucide-react"

export function ShipmentTableScroll({ ar, children }: { ar: boolean; children: ReactNode }) {
  const viewport = useRef<HTMLDivElement>(null)
  const tableId = useId()
  const rangeId = useId()
  const [position, setPosition] = useState(0)
  const [overflow, setOverflow] = useState(false)
  const title = ar ? "نتائج الشحنات" : "Shipment results"

  useEffect(() => {
    const element = viewport.current
    if (!element) return
    const sync = () => {
      const max = element.scrollWidth - element.clientWidth
      setOverflow(max > 1)
      const fromLeft = ar ? max + element.scrollLeft : element.scrollLeft
      setPosition(max > 1 ? Math.min(100, Math.max(0, (fromLeft / max) * 100)) : 0)
    }
    const observer = new ResizeObserver(sync)
    observer.observe(element)
    if (element.firstElementChild) observer.observe(element.firstElementChild)
    element.addEventListener("scroll", sync, { passive: true })
    sync()
    return () => {
      observer.disconnect()
      element.removeEventListener("scroll", sync)
    }
  }, [ar])

  const step = (direction: -1 | 1) => {
    const element = viewport.current
    if (!element) return
    element.scrollBy({ left: direction * element.clientWidth * 0.75, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" })
  }

  const controlClass = "inline-grid size-10 shrink-0 place-items-center rounded-lg border border-app-border bg-app-card text-app-text hover:border-[#A4492A] focus-visible:outline-2 focus-visible:outline-[#A4492A] disabled:opacity-40"

  return (
    <>
      {overflow && <div dir="ltr" className="flex items-center gap-3 border-b border-app-border bg-app-subtle px-4 py-2">
        <button type="button" className={controlClass} aria-controls={tableId} aria-label={ar ? "تحريك الجدول لليسار" : "Scroll table left"} disabled={position <= 0.1} onClick={() => step(-1)}><ArrowLeft size={17} aria-hidden="true" /></button>
        <label htmlFor={rangeId} className="sr-only">{ar ? "موضع التمرير الأفقي" : "Horizontal scroll position"}</label>
        <input id={rangeId} type="range" min={0} max={100} step={0.1} value={Math.round(position * 10) / 10} aria-controls={tableId}
          className="min-w-0 flex-1 cursor-pointer accent-[#A4492A]"
          onChange={event => {
            const element = viewport.current
            if (!element) return
            const max = element.scrollWidth - element.clientWidth
            element.scrollLeft = (Number(event.target.value) / 100) * max - (ar ? max : 0)
          }} />
        <button type="button" className={controlClass} aria-controls={tableId} aria-label={ar ? "تحريك الجدول لليمين" : "Scroll table right"} disabled={position >= 99.9} onClick={() => step(1)}><ArrowRight size={17} aria-hidden="true" /></button>
      </div>}
      <div id={tableId} ref={viewport} dir={ar ? "rtl" : "ltr"} className="overflow-x-auto" tabIndex={0} role="region" aria-label={title}>{children}</div>
    </>
  )
}
