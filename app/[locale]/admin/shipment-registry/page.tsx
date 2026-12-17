"use client"

import { useCallback, useEffect, useState } from "react"
import { useLocale } from "next-intl"
import { ArrowUpRight, Building2, Container, History, Search, Ship } from "lucide-react"
import { Link } from "@/navigation"
import { AdminHeader } from "@/components/admin/AdminHeader"
import { useSilentAutoRefresh } from "@/lib/hooks/useSilentAutoRefresh"

export default function AdminShipmentRegistryPage() {
  const ar = useLocale() === "ar"
  const tr = (a: string, e: string) => (ar ? a : e)

  const [q, setQ] = useState("")
  const [shipper, setShipper] = useState("")
  const [records, setRecords] = useState<any[]>([])
  const [shippers, setShippers] = useState<string[]>([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams()
      if (q.trim()) qs.set("q", q.trim())
      if (shipper) qs.set("shipper", shipper)
      const res = await fetch(`/api/admin/shipment-registry?${qs}`, { cache: "no-store" })
      if (!res.ok) return
      const data = await res.json()
      setRecords(data.records || [])
      setShippers(data.shippers || [])
    } finally {
      setLoading(false)
    }
  }, [q, shipper])

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 180)
    return () => window.clearTimeout(t)
  }, [load])
  useSilentAutoRefresh(() => load(), { intervalMs: 15000 })

  return (
    <div className="flex min-h-screen flex-col">
      <AdminHeader
        title={tr("سجل الشحنة", "Shipment Registry")}
        subtitle={tr("كارت مستقل لكل شحنة — ابحث بالعميل أو رقم الشحنة وادخل لمتابعة كل حركة وبيانات صاحب الشركة.", "Per-shipment independent cards with client search, owner details, and full activity history.")}
      />

      <div className="mx-auto w-full max-w-6xl space-y-5 p-4 sm:p-6" dir={ar ? "rtl" : "ltr"}>
        {/* Search by Client / Company + Smart Search */}
        <section className="nl-card grid gap-3 p-4 sm:grid-cols-2">
          <label className="space-y-1 text-xs font-bold">
            <span className="flex items-center gap-1.5"><Building2 className="h-3.5 w-3.5" /> {tr("فلتر حسب العميل / الشركة", "Filter by Client / Company")}</span>
            <select value={shipper} onChange={(e) => setShipper(e.target.value)} className="nl-control w-full px-3 py-2 text-sm">
              <option value="">{tr("كل العملاء والشركات", "All Clients & Companies")}</option>
              {shippers.map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-xs font-bold">
            <span className="flex items-center gap-1.5"><Search className="h-3.5 w-3.5" /> {tr("بحث في سجل الشحنات", "Search Shipment Registry")}</span>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={tr("اسم العميل، Booking، UCR، رقم 46، رقم الفاتورة، الحاوية…", "Client name, Booking, UCR, #46, Invoice, Container…")}
              className="nl-control w-full px-3 py-2 text-sm"
            />
          </label>
        </section>

        {loading ? (
          <p className="text-sm text-slate-500">{tr("جارٍ تحميل سجل الشحنات…", "Loading shipment registry…")}</p>
        ) : records.length === 0 ? (
          <div className="nl-card p-8 text-center text-sm text-slate-500">
            {tr("لا توجد شحنات مطابقة للبحث الحالي.", "No shipments match the current filter.")}
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {records.map((r) => (
              <Link
                key={r.id}
                href={`/admin/shipment-registry/${r.id}`}
                className="nl-card group flex flex-col justify-between gap-3 p-4 transition hover:border-primary-500"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-700 dark:bg-primary-950/50 dark:text-primary-300">
                      <Ship className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="truncate text-sm font-black">{r.shipper || tr("شركة غير محددة", "Unassigned Company")}</h2>
                      <p className="font-mono text-[11px] text-slate-500" dir="ltr">{r.shipment_date || "—"}</p>
                    </div>
                  </div>
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-400 transition group-hover:text-primary-600" />
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-2.5 text-[11px] dark:bg-slate-900/60">
                  <div>
                    <span className="block text-slate-400">Booking</span>
                    <strong className="font-mono" dir="ltr">{r.booking || "—"}</strong>
                  </div>
                  <div>
                    <span className="block text-slate-400">{tr("رقم 46", "Number 46")}</span>
                    <strong className="font-mono" dir="ltr">{r.number_46 || "—"}</strong>
                  </div>
                  <div>
                    <span className="block text-slate-400">UCR</span>
                    <strong className="truncate block font-mono" dir="ltr">{r.ucr || "—"}</strong>
                  </div>
                  <div>
                    <span className="block text-slate-400">{tr("رقم الفاتورة", "Invoice")}</span>
                    <strong className="truncate block font-mono" dir="ltr">{r.export_invoice || "—"}</strong>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px]">
                  <span className="inline-flex items-center gap-1 font-bold text-slate-600 dark:text-slate-300">
                    <Container className="h-3.5 w-3.5" />
                    {r.container_count} {tr("حاوية", "containers")}
                  </span>
                  <span className="inline-flex items-center gap-1 font-bold text-primary-700 dark:text-primary-300">
                    <History className="h-3.5 w-3.5" />
                    {tr("فتح سجل الشحنة", "Open Registry")}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
