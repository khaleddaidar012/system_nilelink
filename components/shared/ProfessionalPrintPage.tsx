"use client"

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { useLocale } from "next-intl"
import { ArrowLeft, ArrowRight, FileDown, Printer } from "lucide-react"
import { QRCodeSVG } from "qrcode.react"
import { PRINT_BRAND_LOGO_PATH, PRINT_BRAND_NAME } from "@/lib/print/brand"

const PRESERVED_ACRONYMS = new Set([
  "UCR", "FCL", "LCL", "CIF", "FOB", "CFR", "EXW", "DDP",
  "EGP", "USD", "EUR", "GBP", "SAR", "AED", "PDF", "QR",
  "HC", "AWB", "B/L", "VAT", "S.A.E", "ID", "NO.",
])

export function toTitleCaseEn(input: string): string {
  return String(input || "")
    .replace(/_/g, " ")
    .split(/(\s+)/)
    .map((part) => {
      if (!part || /^\s+$/.test(part)) return part
      const upper = part.toUpperCase()
      if (PRESERVED_ACRONYMS.has(upper)) return upper
      return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase()
    })
    .join("")
}

export interface ProfessionalPrintPageProps {
  title: string
  subtitle?: string
  customerName?: string
  recordNumber?: string
  dateRange?: string
  filters?: string[]
  orientation?: "portrait" | "landscape"
  footerNote?: string
  whatsappQrUrl?: string
  whatsappQrLabel?: string
  onBack: () => void
  children: ReactNode
}

export function ProfessionalPrintPage({
  title,
  subtitle,
  customerName,
  recordNumber,
  dateRange,
  filters = [],
  orientation = "portrait",
  footerNote,
  whatsappQrUrl,
  whatsappQrLabel,
  onBack,
  children,
}: ProfessionalPrintPageProps) {
  const currentLocale = useLocale()
  const locale = currentLocale === "ar" ? "ar" : "en"
  const ar = locale === "ar"
  const BackIcon = ar ? ArrowRight : ArrowLeft
  const toolbar = useRef<HTMLDivElement>(null)
  const [generatedAt, setGeneratedAt] = useState<string | null>(null)

  useEffect(() => {
    setGeneratedAt(new Date().toISOString())
    toolbar.current?.focus({ preventScroll: true })
    toolbar.current?.scrollIntoView({ block: "start" })
  }, [])

  const generatedLabel = useMemo(() => generatedAt
    ? new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(generatedAt))
    : "", [generatedAt, locale])

  const print = (saveAsPdf = false) => {
    const previousTitle = document.title
    const safeTitle = title.trim().replace(/[\\/:*?"<>|]+/g, "-").slice(0, 100)
    if (saveAsPdf && safeTitle) document.title = safeTitle
    const restoreTitle = () => { document.title = previousTitle }
    window.addEventListener("afterprint", restoreTitle, { once: true })
    window.print()
    window.setTimeout(restoreTitle, 60_000)
  }

  return (
    <main className={`nl-print-page nl-print-${orientation}`} dir={ar ? "rtl" : "ltr"} lang={locale}>
      <div ref={toolbar} tabIndex={-1} className="nl-print-actions outline-none" dir={ar ? "rtl" : "ltr"}>
        <button type="button" className="nl-print-action-secondary nl-print-action-back" onClick={onBack}>
          <BackIcon aria-hidden="true" size={17} /> {ar ? "رجوع" : "Back"}
        </button>
        <button type="button" className="nl-print-action-primary" onClick={() => print()}>
          <Printer aria-hidden="true" size={17} /> {ar ? "طباعة" : "Print"}
        </button>
        <button type="button" className="nl-print-action-secondary" onClick={() => print(true)}>
          <FileDown aria-hidden="true" size={17} /> {ar ? "حفظ كـ PDF" : "Save as PDF"}
        </button>
      </div>

      <article className="nl-print-sheet select-text" style={{ userSelect: "text", WebkitUserSelect: "text" }}>
        <header className="nl-print-header">
          <div className="nl-print-brand">
            <img src={PRINT_BRAND_LOGO_PATH} width="196" height="48" alt={PRINT_BRAND_NAME} />
          </div>
          <div className="nl-print-document-heading">
            <h1>{title}</h1>
            {subtitle && <p>{subtitle}</p>}
          </div>
        </header>

        {(customerName || recordNumber || dateRange || filters.length > 0) && (
          <section className="nl-print-context" aria-label={ar ? "بيانات التقرير" : "Report context"}>
            {customerName && <div><span>{ar ? "العميل" : "Customer"}</span><strong>{customerName}</strong></div>}
            {recordNumber && <div><span>{ar ? "رقم السجل" : "Record"}</span><strong dir="auto">{recordNumber}</strong></div>}
            {dateRange && <div><span>{ar ? "الفترة" : "Date range"}</span><strong>{dateRange}</strong></div>}
            {filters.map((filter, index) => <div key={`${filter}-${index}`}><span>{ar ? "مرشح" : "Filter"}</span><strong>{filter}</strong></div>)}
          </section>
        )}

        <section className="nl-print-content">{children}</section>

        <footer className="nl-print-footer">
          <div className="flex flex-col gap-1">
            <span>{footerNote || (ar ? "نايل لينك لوجستكس · دمياط، مصر" : "NileLink Logistics · Damietta, Egypt")}</span>
            <span>{generatedLabel ? `${ar ? "تاريخ الإصدار" : "Generated"}: ${generatedLabel}` : ""}</span>
          </div>
          {whatsappQrUrl && (
            <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-2.5 py-2">
              <div className="text-end text-[10px] leading-4 text-slate-600">
                <strong className="block text-[11px] font-bold text-slate-900">
                  {whatsappQrLabel || (ar ? "تواصل عبر واتساب" : "WhatsApp Support")}
                </strong>
                <span dir="ltr">+20 100 001 8549</span>
              </div>
              <QRCodeSVG value={whatsappQrUrl} size={68} level="M" bgColor="#FFFFFF" fgColor="#161616" />
            </div>
          )}
        </footer>
      </article>
    </main>
  )
}
