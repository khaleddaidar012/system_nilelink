"use client"

import { useCallback, useEffect, useState, type FormEvent } from "react"
import { useLocale } from "next-intl"
import {
  Building2,
  Container,
  FileCheck2,
  FilePlus2,
  History,
  Mail,
  Phone,
  Printer,
  Ship,
  User,
} from "lucide-react"
import { Link } from "@/navigation"
import { AdminHeader } from "@/components/admin/AdminHeader"
import { ProfessionalPrintPage } from "@/components/shared/ProfessionalPrintPage"
import { useSilentAutoRefresh } from "@/lib/hooks/useSilentAutoRefresh"

export function ShipmentDetailWorkspace({
  shipmentId,
  mode = "detail",
}: {
  shipmentId: string
  mode?: "detail" | "registry"
}) {
  const ar = useLocale() === "ar"
  const tr = (a: string, e: string) => (ar ? a : e)

  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [printMode, setPrintMode] = useState(false)

  const [docTitle, setDocTitle] = useState("")
  const [docNote, setDocNote] = useState("")
  const [requestingDoc, setRequestingDoc] = useState(false)
  const [docFeedback, setDocFeedback] = useState("")

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/shipment-registry/${shipmentId}`, { cache: "no-store" })
      if (!res.ok) throw new Error("Failed")
      setData(await res.json())
      setError("")
    } catch {
      setError(tr("تعذر تحميل تفاصيل الشحنة.", "Unable to load shipment details."))
    } finally {
      setLoading(false)
    }
  }, [shipmentId, ar])

  useEffect(() => {
    void load()
  }, [load])
  useSilentAutoRefresh(() => load(), { intervalMs: 15000, enabled: !printMode })

  async function handleRequestDoc(e: FormEvent) {
    e.preventDefault()
    if (!docTitle.trim() || requestingDoc) return
    setRequestingDoc(true)
    setDocFeedback("")
    try {
      const res = await fetch(`/api/admin/shipment-registry/${shipmentId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "request_document", title: docTitle.trim(), note: docNote.trim() }),
      })
      if (!res.ok) throw new Error()
      setDocTitle("")
      setDocNote("")
      setDocFeedback(tr("تم إرسال طلب المستند وإشعار العميل.", "Document request sent and customer notified."))
      await load()
    } catch {
      setDocFeedback(tr("تعذر إرسال طلب المستند.", "Failed to request document."))
    } finally {
      setRequestingDoc(false)
    }
  }

  if (printMode && data?.shipment) {
    const s = data.shipment
    return (
      <ProfessionalPrintPage
        title={tr("ملف الشحنة الكامل", "Complete Shipment File")}
        subtitle={s.shipper || undefined}
        customerName={data.company?.companyName || s.shipper || undefined}
        recordNumber={s.booking || s.ucr || s.id}
        footerNote={tr("نايل لينك لوجستكس · ملف شحنة داخلي", "NileLink Logistics · Official Shipment File")}
      >
        <div className="mb-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
          <div><strong>{tr("التاريخ", "Date")}:</strong> {s.shipment_date || "—"}</div>
          <div><strong>Booking:</strong> {s.booking || "—"}</div>
          <div><strong>{tr("رقم 46", "Number 46")}:</strong> {s.number_46 || "—"}</div>
          <div><strong>UCR:</strong> {s.ucr || "—"}</div>
          <div><strong>{tr("رقم الفاتورة", "Invoice No.")}:</strong> {s.export_invoice || "—"}</div>
          <div><strong>{tr("الخط الملاحي", "Shipping Line")}:</strong> {s.shipping_line || "—"}</div>
          <div><strong>{tr("عدد الحاويات", "Containers")}:</strong> {s.container_count || 0} ({s.container_size || "—"})</div>
          <div><strong>{tr("منفذ الشحن", "Loading Port")}:</strong> {s.port_of_loading || "—"}</div>
          <div><strong>{tr("منفذ الوصول", "Arrival Port")}:</strong> {s.port_of_discharge || "—"}</div>
        </div>
        {s.containers?.length > 0 && (
          <div className="mb-4">
            <h2 className="mb-2 text-sm font-bold">{tr("أرقام الحاويات", "Container Numbers")}</h2>
            <table>
              <thead><tr><th>#</th><th>{tr("رقم الحاوية", "Container No.")}</th><th>{tr("رقم السائق", "Driver")}</th><th>{tr("رقم العربية", "Truck")}</th></tr></thead>
              <tbody>
                {s.containers.map((c: any, i: number) => (
                  <tr key={i}><td>{i + 1}</td><td>{c.number || "—"}</td><td>{c.driver_number || "—"}</td><td>{c.truck_number || "—"}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="nl-no-print mt-4 flex justify-end">
          <button type="button" onClick={() => setPrintMode(false)} className="rounded-lg border px-3 py-2 text-sm">
            {tr("العودة لصفحة الشحنة", "Back to shipment")}
          </button>
        </div>
      </ProfessionalPrintPage>
    )
  }

  const s = data?.shipment
  const company = data?.company

  return (
    <div className="flex min-h-screen flex-col">
      <AdminHeader
        title={mode === "registry" ? tr("سجل الشحنة", "Shipment Registry") : tr("تفاصيل الشحنة", "Shipment Details")}
        subtitle={s ? `${s.booking || s.ucr || s.id}${s.shipper ? ` · ${s.shipper}` : ""}` : undefined}
      />

      <div className="mx-auto w-full max-w-6xl space-y-5 p-4 sm:p-6" dir={ar ? "rtl" : "ltr"}>
        {loading && <p className="text-sm text-slate-500">{tr("جارٍ تحميل بيانات الشحنة…", "Loading shipment…")}</p>}
        {error && <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm font-bold text-rose-700">{error}</p>}

        {s && (
          <>
            {/* Top Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-primary-50 px-3 py-1.5 text-xs font-black text-primary-700 dark:bg-primary-950/50 dark:text-primary-300">
                  <Ship className="h-4 w-4" />
                  Booking: <bdi dir="ltr">{s.booking || "—"}</bdi>
                </span>
                {s.ucr && (
                  <span className="rounded-xl bg-sky-50 px-3 py-1.5 font-mono text-xs font-bold text-sky-800 dark:bg-sky-950/50 dark:text-sky-300" dir="ltr">
                    UCR: {s.ucr}
                  </span>
                )}
                {s.number_46 && (
                  <span className="rounded-xl bg-amber-50 px-3 py-1.5 font-mono text-xs font-bold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300" dir="ltr">
                    #46: {s.number_46}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {mode === "detail" && (
                  <Link
                    href={`/admin/shipment-registry/${shipmentId}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#A4492A] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#873A23]"
                  >
                    <History className="h-4 w-4" />
                    {tr("سجل الشحنة (رحلة الشحنة)", "Open Shipment Registry")}
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => setPrintMode(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 hover:border-primary-400 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  <Printer className="h-4 w-4" />
                  {tr("طباعة ملف الشحنة (A4)", "Print Shipment File (A4)")}
                </button>
              </div>
            </div>

            {/* Company & Owner Details Card (Task 74) */}
            <section className="nl-card p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-black">
                  <Building2 className="h-4 w-4 text-primary-600" />
                  {tr("بيانات الشركة وصاحب الحساب", "Company & Owner Details")}
                </h2>
                {company?.id && (
                  <Link href={`/admin/customers/${company.id}`} className="text-xs font-bold text-primary-600 underline">
                    {tr("فتح ملف الشركة", "Open Company Profile")}
                  </Link>
                )}
              </div>
              <div className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <span className="text-slate-500">{tr("اسم الشركة / الشاحن", "Company / Shipper")}</span>
                  <strong className="mt-0.5 block text-sm">{company?.companyName || s.shipper || "—"}</strong>
                </div>
                <div>
                  <span className="flex items-center gap-1 text-slate-500"><User className="h-3 w-3" /> {tr("صاحب الشركة / المسؤول", "Company Owner")}</span>
                  <strong className="mt-0.5 block text-sm">{company?.ownerName || "—"}</strong>
                </div>
                <div>
                  <span className="flex items-center gap-1 text-slate-500"><Mail className="h-3 w-3" /> {tr("البريد الإلكتروني", "Email")}</span>
                  <strong className="mt-0.5 block font-mono text-xs" dir="ltr">{company?.email || "—"}</strong>
                </div>
                <div>
                  <span className="flex items-center gap-1 text-slate-500"><Phone className="h-3 w-3" /> {tr("رقم الهاتف", "Phone")}</span>
                  <strong className="mt-0.5 block font-mono text-xs" dir="ltr">{company?.phone || "—"}</strong>
                </div>
              </div>
            </section>

            {/* Full Shipment Data Card (Task 81) */}
            <section className="nl-card p-5">
              <h2 className="mb-3 text-sm font-black">{tr("كامل بيانات الشحنة", "Complete Shipment Details")}</h2>
              <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3 lg:grid-cols-4">
                {[
                  [tr("التاريخ", "Date"), s.shipment_date],
                  ["Booking", s.booking],
                  [tr("رقم 46", "Number 46"), s.number_46],
                  ["UCR", s.ucr],
                  [tr("رقم الفاتورة", "Export Invoice"), s.export_invoice],
                  [tr("الخط الملاحي", "Shipping Line"), s.shipping_line],
                  [tr("عدد الحاويات", "Container Count"), String(s.container_count || 0)],
                  [tr("مقاس الحاوية", "Container Size"), s.container_size],
                  [tr("المخلّص", "Broker"), s.broker],
                  [tr("منفذ الشحن", "Loading Port"), s.port_of_loading],
                  [tr("منفذ الوصول", "Arrival Port"), s.port_of_discharge],
                  [tr("الصنف", "Item Name"), s.item_name],
                  [tr("البند الجمركي", "HS Code"), s.hs_code],
                ].map(([k, v]) => (
                  <div key={String(k)} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
                    <dt className="text-[11px] text-slate-500">{k}</dt>
                    <dd className="mt-1 font-bold break-words"><bdi>{v || "—"}</bdi></dd>
                  </div>
                ))}
              </dl>

              {s.containers?.length > 0 && (
                <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <h3 className="mb-2 flex items-center gap-1.5 text-xs font-black">
                    <Container className="h-4 w-4 text-primary-600" />
                    {tr("الحاويات المرتبطة", "Linked Containers")} ({s.containers.length})
                  </h3>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {s.containers.map((c: any, idx: number) => (
                      <div key={idx} className="rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-700">
                        <strong className="block">{tr(`الحاوية رقم ${idx + 1}`, `Container #${idx + 1}`)}</strong>
                        <p className="mt-1 font-mono">{tr("رقم الحاوية:", "No:")} {c.number || "—"}</p>
                        {(c.driver_number || c.truck_number) && (
                          <p className="mt-0.5 text-slate-500">
                            {c.driver_number ? `${tr("السائق:", "Driver:")} ${c.driver_number} ` : ""}
                            {c.truck_number ? `${tr("العربية:", "Truck:")} ${c.truck_number}` : ""}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Request Document from Customer (Task 88) */}
            <section className="nl-card p-5">
              <h2 className="mb-3 flex items-center gap-2 text-sm font-black">
                <FilePlus2 className="h-4 w-4 text-primary-600" />
                {tr("طلب مستند من العميل (مع إشعار فوري على كارت الشحنات)", "Request Document From Customer")}
              </h2>
              <form onSubmit={handleRequestDoc} className="grid gap-3 sm:grid-cols-3">
                <input
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  required
                  maxLength={140}
                  placeholder={tr("اسم المستند المطلوب (مثال: Packing List)", "Requested document name")}
                  className="nl-control px-3 py-2 text-xs"
                />
                <input
                  value={docNote}
                  onChange={(e) => setDocNote(e.target.value)}
                  maxLength={400}
                  placeholder={tr("ملاحظة اختيارية للعميل", "Optional note for customer")}
                  className="nl-control px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  disabled={requestingDoc || !docTitle.trim()}
                  className="rounded-xl bg-primary-600 px-4 py-2 text-xs font-bold text-white hover:bg-primary-700 disabled:opacity-50"
                >
                  {requestingDoc ? tr("جارٍ الإرسال…", "Sending…") : tr("إرسال طلب مستند للعميل", "Send Document Request")}
                </button>
              </form>
              {docFeedback && <p className="mt-2 text-xs font-bold text-emerald-700 dark:text-emerald-300">{docFeedback}</p>}

              {data.docRequests?.length > 0 && (
                <ul className="mt-4 space-y-2 text-xs">
                  {data.docRequests.map((dr: any) => (
                    <li key={dr.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                      <div>
                        <strong className="inline-flex items-center gap-1.5">
                          <FileCheck2 className="h-3.5 w-3.5 text-primary-600" />
                          {dr.title}
                        </strong>
                        {dr.note && <p className="mt-0.5 text-slate-500">{dr.note}</p>}
                      </div>
                      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${dr.status === "uploaded" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
                        {dr.status === "uploaded" ? tr("تم الرفع", "Uploaded") : tr("مطلوب من العميل", "Requested")}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Full Per-Shipment Activity Timeline (Task 74) */}
            <section className="nl-card p-5">
              <h2 className="mb-3 flex items-center gap-2 text-sm font-black">
                <History className="h-4 w-4 text-primary-600" />
                {tr("السجل الزمني الكامل للشحنة (كل من قام بإجراء عليها)", "Full Shipment Activity Timeline")}
              </h2>
              {data.timeline?.length === 0 ? (
                <p className="text-xs text-slate-500">{tr("لا توجد حركات مسجلة في السجل بعد.", "No activity events recorded yet.")}</p>
              ) : (
                <ol className="space-y-3">
                  {data.timeline.map((ev: any) => (
                    <li key={ev.id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-900/40">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <strong className="text-slate-900 dark:text-white">{ev.title}</strong>
                        <span className="font-mono text-[11px] text-slate-500">{String(ev.at || "").slice(0, 16).replace("T", " ")}</span>
                      </div>
                      {ev.detail && <p className="mt-1 text-slate-600 dark:text-slate-300">{ev.detail}</p>}
                      <p className="mt-1.5 text-[11px] font-semibold text-primary-700 dark:text-primary-300">
                        {tr("بواسطة:", "By:")} {ev.actor} ({ev.role})
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  )
}
