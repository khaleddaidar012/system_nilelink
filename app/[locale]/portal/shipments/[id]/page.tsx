"use client"

import { useCallback, useEffect, useState } from "react"
import { useParams } from "next/navigation"
import { useLocale } from "next-intl"
import { Container, Printer, Receipt, Ship } from "lucide-react"
import { Link } from "@/navigation"
import { PortalHeader } from "@/components/portal/PortalHeader"
import { ProfessionalPrintPage } from "@/components/shared/ProfessionalPrintPage"
import { useSilentAutoRefresh } from "@/lib/hooks/useSilentAutoRefresh"

export default function PortalShipmentDetailPage() {
  const params = useParams()
  const id = String(params?.id || "")
  const ar = useLocale() === "ar"
  const tr = (a: string, e: string) => (ar ? a : e)

  const [shipment, setShipment] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [printMode, setPrintMode] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/portal/shipments?page=1&export=print`, { cache: "no-store" })
      if (!res.ok) return
      const json = await res.json()
      const found = (json.shipments || []).find((s: any) => s.id === id)
      setShipment(found || null)
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    void load()
  }, [load])
  useSilentAutoRefresh(() => load(), { intervalMs: 15000, enabled: !printMode })

  if (printMode && shipment) {
    return (
      <ProfessionalPrintPage
        title={tr("تفاصيل الشحنة", "Shipment Details")}
        recordNumber={shipment.booking || shipment.ucr || shipment.id}
        footerNote={tr("نايل لينك لوجستكس · نسخة العميل", "NileLink Logistics · Customer Copy")}
      >
        <div className="mb-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
          <div><strong>{tr("التاريخ", "Date")}:</strong> {shipment.shipmentDate || "—"}</div>
          <div><strong>Booking:</strong> {shipment.booking || "—"}</div>
          <div><strong>{tr("رقم 46", "Number 46")}:</strong> {shipment.number46 || "—"}</div>
          <div><strong>UCR:</strong> {shipment.ucr || "—"}</div>
          <div><strong>{tr("الخط الملاحي", "Shipping Line")}:</strong> {shipment.shippingLine || "—"}</div>
          <div><strong>{tr("الحاويات", "Containers")}:</strong> {shipment.containerCount || 0} ({shipment.containerSize || "—"})</div>
          <div><strong>{tr("منفذ الشحن", "Loading Port")}:</strong> {shipment.portOfLoading || "—"}</div>
          <div><strong>{tr("منفذ الوصول", "Arrival Port")}:</strong> {shipment.portOfDischarge || "—"}</div>
          <div><strong>{tr("الصنف", "Item")}:</strong> {shipment.itemName || "—"}</div>
        </div>
        {shipment.containerNumbers?.length > 0 && (
          <p className="text-sm"><strong>{tr("أرقام الحاويات:", "Container Numbers:")}</strong> {shipment.containerNumbers.join(" · ")}</p>
        )}
        <div className="nl-no-print mt-4 flex justify-end">
          <button type="button" onClick={() => setPrintMode(false)} className="rounded-lg border px-3 py-2 text-sm">
            {tr("العودة لتفاصيل الشحنة", "Back to shipment")}
          </button>
        </div>
      </ProfessionalPrintPage>
    )
  }

  return (
    <div className="flex flex-col">
      <PortalHeader
        title={tr("تفاصيل الشحنة", "Shipment Details")}
        subtitle={shipment ? `Booking: ${shipment.booking || "—"}` : undefined}
      />
      <div className="mx-auto w-full max-w-4xl space-y-5 p-4 sm:p-6" dir={ar ? "rtl" : "ltr"}>
        {loading ? (
          <p className="text-sm text-slate-500">{tr("جارٍ تحميل تفاصيل الشحنة…", "Loading shipment details…")}</p>
        ) : !shipment ? (
          <div className="nl-card p-6 text-center text-sm text-slate-500">
            {tr("تعذر العثور على هذه الشحنة.", "Shipment not found.")}
          </div>
        ) : (
          <section className="nl-card space-y-5 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Ship className="h-5 w-5 text-primary-600" />
                <h2 className="text-lg font-black" dir="ltr">{shipment.booking || shipment.ucr || shipment.id}</h2>
              </div>
              <div className="flex flex-wrap gap-2">
                {shipment.publishedInvoice?.token && (
                  <Link
                    href={`/invoice/${shipment.publishedInvoice.token}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    <Receipt className="h-4 w-4" />
                    {tr("عرض الفاتورة", "View Invoice")} ({shipment.publishedInvoice.invoiceNumber})
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => setPrintMode(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-bold hover:border-primary-400 dark:border-slate-700"
                >
                  <Printer className="h-4 w-4" />
                  {tr("طباعة (A4)", "Print (A4)")}
                </button>
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
              {[
                [tr("التاريخ", "Date"), shipment.shipmentDate],
                ["Booking", shipment.booking],
                [tr("رقم 46", "Number 46"), shipment.number46],
                ["UCR", shipment.ucr],
                [tr("الخط الملاحي", "Shipping Line"), shipment.shippingLine],
                [tr("عدد الحاويات", "Containers"), `${shipment.containerCount || 0} (${shipment.containerSize || "—"})`],
                [tr("منفذ الشحن", "Loading Port"), shipment.portOfLoading],
                [tr("منفذ الوصول", "Arrival Port"), shipment.portOfDischarge],
                [tr("الصنف", "Item"), shipment.itemName],
              ].map(([k, v]) => (
                <div key={String(k)} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
                  <dt className="text-[11px] text-slate-500">{k}</dt>
                  <dd className="mt-1 font-bold"><bdi>{v || "—"}</bdi></dd>
                </div>
              ))}
            </dl>

            {shipment.containerNumbers?.length > 0 && (
              <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
                <h3 className="mb-2 flex items-center gap-1.5 text-xs font-black">
                  <Container className="h-4 w-4 text-primary-600" />
                  {tr("أرقام الحاويات", "Container Numbers")}
                </h3>
                <div className="flex flex-wrap gap-2">
                  {shipment.containerNumbers.map((num: string, idx: number) => (
                    <span key={idx} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1 font-mono text-xs font-bold dark:border-slate-700 dark:bg-slate-900" dir="ltr">
                      #{idx + 1}: {num}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  )
}
