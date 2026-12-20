"use client"

import { useEffect, useState } from "react"
import { useLocale } from "next-intl"
import { Calendar, Container, ExternalLink, Receipt, Search, Ship, X, Printer } from "lucide-react"
import { Link } from "@/navigation"
import { resolveDatePreset, type DateRangePreset } from "@/lib/shipments/smart-search"
import { ProfessionalPrintPage } from "@/components/shared/ProfessionalPrintPage"
import { ShipmentExecutionBadge } from "@/components/shared/ShipmentExecutionBadge"
import type { ShipmentExecutionStatus } from "@/lib/shipments/request-shipment"
import { usePortalLiveRefresh } from "@/hooks/useLiveUpdates"

interface PortalShipment {
  id: string
  shipmentDate: string
  booking: string
  number46: string
  ucr: string
  shippingLine: string
  containerCount: number
  containerSize: string
  portOfLoading: string
  portOfDischarge: string
  itemName: string
  requestId?: string | null
  executionStatus?: ShipmentExecutionStatus | null
  containerNumbers: string[]
  publishedInvoice: {
    id: string
    invoiceNumber: string
    token: string
  } | null
}

interface PortalShipmentsResponse {
  shipments: PortalShipment[]
  total: number
  containers: number
  page: number
  pageSize: number
}

export function MyShipmentsCard() {
  const isAr = useLocale() === "ar"
  const label = (ar: string, en: string) => (isAr ? ar : en)

  const [q, setQ] = useState("")
  const [dateFrom, setDateFrom] = useState("")
  const [dateTo, setDateTo] = useState("")
  const [activePreset, setActivePreset] = useState<DateRangePreset>("all")
  const [page, setPage] = useState(1)
  const [data, setData] = useState<PortalShipmentsResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [printReport, setPrintReport] = useState<{ records: PortalShipment[]; filters: string[]; single: boolean } | null>(null)
  const [printLoading, setPrintLoading] = useState(false)
  const [refresh, setRefresh] = useState(0)
  usePortalLiveRefresh(() => setRefresh(value => value + 1), ["request_updated", "notification"])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(false)
    const params = new URLSearchParams({
      q,
      dateFrom,
      dateTo,
      page: String(page),
    })
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/portal/shipments?${params}`, {
          signal: controller.signal,
          cache: "no-store",
        })
        if (!res.ok) throw new Error("Failed")
        const json: PortalShipmentsResponse = await res.json()
        if (!controller.signal.aborted) setData(json)
      } catch {
        if (!controller.signal.aborted) setError(true)
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }, 200)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [q, dateFrom, dateTo, page, refresh])

  function applyPreset(preset: DateRangePreset) {
    const range = resolveDatePreset(preset)
    setActivePreset(preset)
    setDateFrom(range.dateFrom)
    setDateTo(range.dateTo)
    setPage(1)
  }

  function clearFilters() {
    setQ("")
    setDateFrom("")
    setDateTo("")
    setActivePreset("all")
    setPage(1)
  }

  const hasFilters = Boolean(q || dateFrom || dateTo)
  const pageCount = Math.max(1, Math.ceil((data?.total ?? 0) / (data?.pageSize ?? 20)))

  async function preparePrint(shipment?: PortalShipment) {
    if (shipment) {
      setPrintReport({ records: [shipment], filters: [], single: true })
      return
    }
    setPrintLoading(true)
    try {
      const params = new URLSearchParams({ q, dateFrom, dateTo, page: "1", export: "print" })
      const response = await fetch(`/api/portal/shipments?${params}`, { cache: "no-store" })
      const result: PortalShipmentsResponse = await response.json()
      if (!response.ok || !Array.isArray(result.shipments)) throw new Error("Shipments unavailable")
      setPrintReport({ records: result.shipments, filters: [
        ...(q.trim() ? [`${label("بحث", "Search")}: ${q.trim()}`] : []),
        ...(dateFrom ? [`${label("من", "From")}: ${dateFrom}`] : []),
        ...(dateTo ? [`${label("إلى", "To")}: ${dateTo}`] : []),
        ...(!hasFilters ? [label("كل الشحنات", "All shipments")] : []),
      ], single: false })
    } catch {
      setError(true)
    } finally {
      setPrintLoading(false)
    }
  }

  if (printReport) return <ProfessionalPrintPage onBack={() => setPrintReport(null)} title={printReport.single ? label("بيانات الشحنة", "Shipment Details") : label("سجل شحنات العميل", "Customer Shipment Register")} orientation="landscape" filters={printReport.filters} recordNumber={printReport.single ? printReport.records[0]?.booking : undefined} footerNote={label("بيانات حسابك فقط · نسخة للطباعة", "Your account only · Customer copy")}>
    <div className="nl-print-summary"><span>{label(`عدد الشحنات: ${printReport.records.length}`, `Shipments: ${printReport.records.length}`)}</span></div>
    <table><thead><tr>{[label("التاريخ", "Date"), label("رقم الحجز", "Booking"), label("رقم 46", "No. 46"), label("الخط الملاحي", "Shipping line"), label("عدد الحاويات", "Containers"), "UCR", label("المسار", "Route"), label("البضاعة", "Cargo")].map(item => <th key={item}>{item}</th>)}</tr></thead><tbody>
      {printReport.records.map(item => <tr key={item.id}><td dir="ltr">{item.shipmentDate || "—"}</td><td dir="ltr">{item.booking || "—"}</td><td dir="ltr">{item.number46 || "—"}</td><td>{item.shippingLine || "—"}</td><td>{item.containerCount}{item.containerSize ? ` × ${item.containerSize}` : ""}</td><td dir="ltr">{item.ucr || "—"}</td><td>{item.portOfLoading || "—"} → {item.portOfDischarge || "—"}</td><td>{item.itemName || "—"}</td></tr>)}
    </tbody></table>
    {printReport.single && printReport.records[0]?.containerNumbers?.length > 0 && <p className="mt-3 text-xs">{label("أرقام الحاويات", "Container numbers")}: <bdi dir="ltr">{printReport.records[0].containerNumbers.join(", ")}</bdi></p>}
    {printReport.records.some(item => item.publishedInvoice) && <p className="mt-3 text-xs">{label("توجد فواتير منشورة؛ افتح رابط الفاتورة من سجل الشحنات لعرض نسخة الفاتورة الرسمية.", "Published invoices are available from your shipment register as official invoice copies.")}</p>}
  </ProfessionalPrintPage>

  const presets: { key: DateRangePreset; ar: string; en: string }[] = [
    { key: "all", ar: "كل الفترات", en: "All dates" },
    { key: "today", ar: "اليوم", en: "Today" },
    { key: "last7", ar: "آخر 7 أيام", en: "Last 7 days" },
    { key: "thisMonth", ar: "هذا الشهر", en: "This month" },
    { key: "last30", ar: "آخر 30 يومًا", en: "Last 30 days" },
  ]

  return (
    <section
      id="my-shipments"
      dir={isAr ? "rtl" : "ltr"}
      className="nl-card overflow-hidden"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--nl-border)] px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--nl-bg-surface)] text-[var(--nl-text)]">
            <Ship className="h-5 w-5 text-[var(--nl-accent)]" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-[var(--nl-text)]">
              {label("شحناتي", "My Shipments")}
            </h2>
            <p className="text-xs text-[var(--nl-text-muted)]">
              {label("تابع شحناتك النشطة والسابقة والبحث الذكي حسب الفترة", "Track your shipments with smart keyword & date range search")}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--nl-border)] bg-[var(--nl-bg-surface)] px-3 py-1 text-xs font-bold text-[var(--nl-text)]">
            <Ship className="h-3.5 w-3.5 text-[var(--nl-text-muted)]" />
            <bdi dir="ltr">{data?.total ?? 0}</bdi> {label("شحنة", "shipments")}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--nl-border)] bg-[var(--nl-bg-surface)] px-3 py-1 text-xs font-bold text-[var(--nl-text)]">
            <Container className="h-3.5 w-3.5 text-[var(--nl-text-muted)]" />
            <bdi dir="ltr">{data?.containers ?? 0}</bdi> {label("حاوية", "containers")}
          </span>
          <button type="button" disabled={loading || printLoading || !data?.total} onClick={() => void preparePrint()} className="nl-control inline-flex items-center gap-1.5 px-3 text-xs font-semibold disabled:opacity-50">
            <Printer className="h-3.5 w-3.5" />{printLoading ? label("جارٍ التجهيز…", "Preparing…") : label("طباعة النتائج", "Print matches")}
          </button>
        </div>
      </div>

      {/* Smart Search & Date Range Filter Bar */}
      <div className="space-y-3 border-b border-[var(--nl-border)] bg-[var(--nl-bg-surface)]/60 px-5 py-3.5">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <label className="space-y-1 text-xs font-bold text-[var(--nl-text-muted)]">
            <span className="flex items-center gap-1"><Search className="h-3.5 w-3.5" />{label("بحث ذكي في شحناتي", "Smart search")}</span>
            <input
              type="text"
              value={q}
              maxLength={200}
              onChange={e => { setQ(e.target.value); setPage(1) }}
              placeholder={label("رقم الحجز، UCR، الخط الملاحي، الميناء…", "Booking, UCR, shipping line, port…")}
              className="nl-control w-full px-3 py-2 text-xs focus:outline-none"
            />
          </label>
          <label className="space-y-1 text-xs font-bold text-[var(--nl-text-muted)]">
            <span className="flex items-center gap-1"><Calendar className="h-3.5 w-3.5" />{label("من تاريخ", "From date")}</span>
            <input
              type="date"
              value={dateFrom}
              onChange={e => { setDateFrom(e.target.value); setActivePreset("all"); setPage(1) }}
              className="nl-control w-full px-3 py-2 text-xs focus:outline-none"
            />
          </label>
          <label className="space-y-1 text-xs font-bold text-[var(--nl-text-muted)]">
            <span className="flex items-center gap-1"><Calendar className="h-3.5 w-3.5" />{label("إلى تاريخ", "To date")}</span>
            <input
              type="date"
              value={dateTo}
              onChange={e => { setDateTo(e.target.value); setActivePreset("all"); setPage(1) }}
              className="nl-control w-full px-3 py-2 text-xs focus:outline-none"
            />
          </label>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {presets.map(p => (
              <button
                key={p.key}
                type="button"
                onClick={() => applyPreset(p.key)}
                className={`rounded-full border px-3 py-1 text-[11px] font-bold transition ${
                  activePreset === p.key && (p.key !== "all" || (!dateFrom && !dateTo))
                    ? "border-[#161616] bg-[#161616] text-[#f2eee6] dark:border-[#f2eee6] dark:bg-[#f2eee6] dark:text-[#161616]"
                    : "border-[var(--nl-border)] bg-[var(--nl-bg-card)] text-[var(--nl-text-muted)] hover:bg-[var(--nl-bg-surface)]"
                }`}
              >
                {label(p.ar, p.en)}
              </button>
            ))}
          </div>
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--nl-border)] bg-[var(--nl-bg-card)] px-2.5 py-1 text-[11px] font-bold text-[var(--nl-text-muted)] hover:bg-[var(--nl-bg-surface)]"
            >
              <X className="h-3 w-3" />
              {label("مسح الفلاتر", "Clear filters")}
            </button>
          )}
        </div>
      </div>

      {/* Shipments List */}
      <div className="p-4 sm:p-5">
        {loading ? (
          <p className="py-8 text-center text-sm text-[var(--nl-text-muted)]">{label("جارٍ تحميل شحناتك…", "Loading your shipments…")}</p>
        ) : error ? (
          <p role="alert" className="py-8 text-center text-sm text-rose-600">{label("تعذّر تحميل الشحنات حاليًا.", "Unable to load shipments right now.")}</p>
        ) : !data?.shipments.length ? (
          <div className="py-10 text-center">
            <Ship className="mx-auto mb-2 h-8 w-8 text-[var(--nl-text-tertiary)]" />
            <p className="text-sm font-semibold text-[var(--nl-text-muted)]">
              {hasFilters
                ? label("لا توجد شحنات مطابقة للبحث أو الفترة المحددة.", "No shipments match your search or selected period.")
                : label("لا توجد شحنات مسجلة لحسابك حتى الآن.", "No shipments are registered for your account yet.")}
            </p>
            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="nl-action mt-3 px-4 py-1.5 text-xs font-bold"
              >
                {label("عرض كل شحناتي", "Show all my shipments")}
              </button>
            )}
          </div>
        ) : (
          <>
          <div className="space-y-2.5 md:hidden">
            {data.shipments.map(s => (
              <div key={s.id} className="rounded-xl border border-[var(--nl-border)] bg-[var(--nl-bg-surface)] p-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <bdi dir="ltr" className="font-mono font-bold text-[var(--nl-accent)]">{s.booking || "—"}</bdi>
                  <bdi dir="ltr" className="tabular-nums text-[var(--nl-text-muted)]">{s.shipmentDate || "—"}</bdi>
                </div>
                <p className="text-xs font-medium text-[var(--nl-text)]">
                  {s.portOfLoading || s.portOfDischarge ? `${s.portOfLoading || "—"} → ${s.portOfDischarge || "—"}` : "—"}
                </p>
                {s.requestId && <Link href={`/portal/requests/${s.requestId}`} aria-label={label("متابعة الطلب", "Track request")}><ShipmentExecutionBadge status={s.executionStatus} ar={isAr} /></Link>}
                <div className="flex items-center justify-between gap-2 pt-1">
                  {s.publishedInvoice ? (
                    <Link
                      href={s.publishedInvoice.token ? `/invoice/${s.publishedInvoice.token}` : "/portal/financials"}
                      className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[var(--nl-text-muted)] hover:text-[var(--nl-accent)] hover:underline"
                    >
                      <span>{label("الفاتورة", "Invoice")} · <bdi dir="ltr">{s.publishedInvoice.invoiceNumber}</bdi></span>
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  ) : (
                    <span className="text-[11px] text-[var(--nl-text-tertiary)]">—</span>
                  )}
                  <Link href={`/portal/shipments/${s.id}`} className="rounded-lg bg-primary-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-primary-700">
                    {label("التفاصيل", "Details")}
                  </Link>
                  <button type="button" onClick={() => void preparePrint(s)} className="nl-control inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold" aria-label={label("طباعة بيانات الشحنة", "Print shipment details")}>
                    <Printer className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full whitespace-nowrap text-start text-xs sm:text-sm">
              <thead className="nl-table-head text-[11px] font-bold uppercase tracking-wider">
                <tr className="border-b border-[var(--nl-border)]">
                  <th className="px-3 py-2.5 text-start">{label("التاريخ", "Date")}</th>
                  <th className="px-3 py-2.5 text-start">{label("رقم الحجز", "Booking")}</th>
                  <th className="px-3 py-2.5 text-start">{label("الحالة", "Status")}</th>
                  <th className="px-3 py-2.5 text-start">{label("الخط الملاحي", "Shipping Line")}</th>
                  <th className="px-3 py-2.5 text-start">{label("الحاويات", "Containers")}</th>
                  <th className="px-3 py-2.5 text-start">UCR</th>
                  <th className="px-3 py-2.5 text-start">{label("المسار", "Route")}</th>
                  <th className="px-3 py-2.5 text-end">{label("الفاتورة", "Invoice")}</th>
                </tr>
              </thead>
              <tbody>
                {data.shipments.map(s => (
                  <tr key={s.id} className="border-b border-[var(--nl-border)] last:border-0 hover:bg-[var(--nl-bg-surface)]/50">
                    <td className="px-3 py-3 tabular-nums text-[var(--nl-text-muted)]"><bdi dir="ltr">{s.shipmentDate || "—"}</bdi></td>
                    <td className="px-3 py-3 font-mono font-bold text-[var(--nl-accent)]">
                      <Link href={`/portal/shipments/${s.id}`} className="hover:underline">
                        <bdi dir="ltr">{s.booking || "—"}</bdi>
                      </Link>
                      {s.number46 && (
                        <span className="ms-1.5 rounded bg-[var(--nl-bg-surface)] px-1.5 py-0.5 font-sans text-[10px] font-semibold text-[var(--nl-text-muted)]">
                          46: <bdi dir="ltr">{s.number46}</bdi>
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3">{s.requestId
                      ? <Link href={`/portal/requests/${s.requestId}`} aria-label={label("متابعة الطلب", "Track request")}><ShipmentExecutionBadge status={s.executionStatus} ar={isAr} /></Link>
                      : "—"}</td>
                    <td className="px-3 py-3"><bdi dir="ltr">{s.shippingLine || "—"}</bdi></td>
                    <td className="px-3 py-3 tabular-nums">
                      <bdi dir="ltr">{s.containerCount}{s.containerSize ? ` × ${s.containerSize}` : ""}</bdi>
                    </td>
                    <td className="px-3 py-3 font-mono text-xs"><bdi dir="ltr">{s.ucr || "—"}</bdi></td>
                    <td className="px-3 py-3 text-xs text-[var(--nl-text-muted)]">
                      {s.portOfLoading || s.portOfDischarge
                        ? `${s.portOfLoading || "—"} → ${s.portOfDischarge || "—"}`
                        : "—"}
                    </td>
                    <td className="px-3 py-3 text-end">
                      <div className="flex items-center justify-end gap-2">
                      <button type="button" onClick={() => void preparePrint(s)} className="nl-control inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold" aria-label={label("طباعة بيانات الشحنة", "Print shipment details")}><Printer className="h-3.5 w-3.5" /></button>
                      {s.publishedInvoice ? (
                        <Link
                          href={s.publishedInvoice.token ? `/invoice/${s.publishedInvoice.token}` : "/portal/financials"}
                          className="inline-flex items-center gap-1 font-mono text-xs font-bold text-[var(--nl-accent)] hover:underline"
                        >
                          <Receipt className="h-3.5 w-3.5" />
                          <bdi dir="ltr">{s.publishedInvoice.invoiceNumber}</bdi>
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                      ) : (
                        <span className="text-xs text-[var(--nl-text-tertiary)]">—</span>
                      )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}

        {pageCount > 1 && (
          <div className="mt-4 flex items-center justify-end gap-2 text-xs">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage(p => p - 1)}
              className="rounded-lg border border-secondary-200 px-3 py-1.5 font-bold disabled:opacity-40 dark:border-app-border-strong"
            >
              {label("السابق", "Previous")}
            </button>
            <span className="font-bold tabular-nums">{page} / {pageCount}</span>
            <button
              type="button"
              disabled={page >= pageCount}
              onClick={() => setPage(p => p + 1)}
              className="rounded-lg border border-secondary-200 px-3 py-1.5 font-bold disabled:opacity-40 dark:border-app-border-strong"
            >
              {label("التالي", "Next")}
            </button>
          </div>
        )}
      </div>
    </section>
  )
}
