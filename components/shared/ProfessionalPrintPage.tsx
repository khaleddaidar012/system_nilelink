"use client"

import { useEffect, useMemo, useState, type ReactNode } from "react"
import { useLocale } from "next-intl"
import { FileDown, Printer } from "lucide-react"

export interface ProfessionalPrintPageProps {
  title: string
  subtitle?: string
  customerName?: string
  recordNumber?: string
  dateRange?: string
  filters?: string[]
  orientation?: "portrait" | "landscape"
  footerNote?: string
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
  children,
}: ProfessionalPrintPageProps) {
  const currentLocale = useLocale()
  const locale = currentLocale === "ar" ? "ar" : "en"
  const ar = locale === "ar"
  const [generatedAt, setGeneratedAt] = useState<string | null>(null)

  useEffect(() => {
    setGeneratedAt(new Date().toISOString())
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
      <div className="nl-print-actions" dir={ar ? "rtl" : "ltr"}>
        <button type="button" className="nl-print-action-primary" onClick={() => print()}>
          <Printer aria-hidden="true" size={17} /> {ar ? "طباعة" : "Print"}
        </button>
        <button type="button" className="nl-print-action-secondary" onClick={() => print(true)}>
          <FileDown aria-hidden="true" size={17} /> {ar ? "حفظ كـ PDF" : "Save as PDF"}
        </button>
      </div>

      <article className="nl-print-sheet">
        <header className="nl-print-header">
          <div className="nl-print-brand">
            {ar ? (
              <div className="nl-print-brand-lockup">
                <img src="/brand/nilelink/logos/mark-primary.svg" width="48" height="48" alt="" />
                <strong>نايل لينك لوجستكس</strong>
              </div>
            ) : (
              <img src="/brand/nilelink/logos/lockup-en-on-light.png" width="220" alt="Nile Link Logistics Services" />
            )}
            <span>{ar ? "مصر ← العالم" : "EGYPT → WORLD"}</span>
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
          <span>{footerNote || (ar ? "نايل لينك للخدمات اللوجستية · دمياط، مصر" : "Nile Link Logistics Services · Damietta, Egypt")}</span>
          <span>{generatedLabel ? `${ar ? "تاريخ الإصدار" : "Generated"}: ${generatedLabel}` : ""}</span>
        </footer>
      </article>
    </main>
  )
}
