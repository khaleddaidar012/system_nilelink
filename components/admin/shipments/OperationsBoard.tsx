"use client"

import { useEffect, useState } from "react"
import { useLocale } from "next-intl"
import { AdminHeader } from "@/components/admin/AdminHeader"
import { Link } from "@/navigation"
import { useCanViewShipmentData } from "@/components/admin/AdminExperienceContext"
import { canonicalServiceStatus, serviceLabels, serviceStatusLabels } from "@/lib/requests/progress"

interface Operation {
  _id: string
  serviceKey: string
  status: string
  requestId: { _id: string; trackingNumber: string; customerId?: { companyName?: string } } | null
}

export function OperationsBoard() {
  const ar = useLocale() === "ar"
  const canViewShipments = useCanViewShipmentData()
  const language = ar ? 0 : 1
  const [query, setQuery] = useState("")
  const [retry, setRetry] = useState(0)
  const [services, setServices] = useState<Operation[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    setFailed(false)
    fetch("/api/admin/operations", { signal: controller.signal, cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw Error("Operations unavailable")
        const payload = await response.json()
        if (!payload.success || !Array.isArray(payload.data)) throw Error("Invalid operations response")
        if (!controller.signal.aborted) setServices(payload.data)
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true)
      })
    return () => controller.abort()
  }, [retry])

  const search = query.trim().toLocaleLowerCase()
  const visible = services?.filter(service => [
    service.requestId?.trackingNumber,
    service.requestId?.customerId?.companyName,
    serviceLabels[service.serviceKey]?.[language] ?? service.serviceKey,
  ].some(value => value?.toLocaleLowerCase().includes(search)))
  const headings = ar ? ["الطلب", "العميل", "الخدمة", "الحالة", "الإجراء"] : ["Request", "Customer", "Service", "Status", "Action"]

  return <>
    <AdminHeader title={ar ? "لوحة التشغيل" : "Operations"} />
    <div className="mx-auto w-full max-w-[var(--nl-grid-content-max)] space-y-4 p-4 sm:p-8">
      <div className="nl-card flex flex-wrap items-end gap-3 p-4">
        <label className="min-w-0 flex-1 text-sm font-semibold">
          {ar ? "بحث بالعميل أو رقم التتبع أو الخدمة" : "Search customer, tracking reference, or service"}
          <input type="search" value={query} onChange={event => setQuery(event.target.value)} className="nl-control mt-1 block w-full px-3" />
        </label>
        {canViewShipments && <Link href="/admin/coming-soon/shipments" className="nl-control inline-flex items-center px-3 text-sm font-semibold">
          {ar ? "سجل الشحنات" : "Shipment register"}
        </Link>}
      </div>
      {failed ? (
        <div role="alert" className="nl-card space-y-3 p-5">
          <p>{ar ? "تعذر تحميل العمليات" : "Could not load operations"}</p>
          <button type="button" onClick={() => setRetry(value => value + 1)} className="nl-control px-3">{ar ? "إعادة المحاولة" : "Retry"}</button>
        </div>
      ) : !visible ? (
        <p role="status" className="nl-card p-5">{ar ? "جاري تحميل العمليات" : "Loading operations"}</p>
      ) : visible.length ? (
        <div role="region" aria-label={ar ? "العمليات" : "Operations"} tabIndex={0} className="nl-table-panel overflow-x-auto">
          <table className="w-full min-w-[40rem] text-start text-sm">
            <thead className="nl-table-head">
              <tr>{headings.map(heading => <th key={heading} scope="col" className="p-3 text-start">{heading}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-[var(--nl-border)]">
              {visible.map(service => (
                <tr key={service._id}>
                  <td className="p-3"><bdi dir="ltr">{service.requestId?.trackingNumber ?? "—"}</bdi></td>
                  <td className="p-3"><bdi>{service.requestId?.customerId?.companyName ?? "—"}</bdi></td>
                  <td className="p-3">{serviceLabels[service.serviceKey]?.[language] ?? service.serviceKey}</td>
                  <td className="p-3">{serviceStatusLabels[canonicalServiceStatus(service.status)]?.[language] ?? service.status}</td>
                  <td className="p-3">{service.requestId?._id && (
                    <Link href={"/admin/requests/" + encodeURIComponent(service.requestId._id) + "#service-execution"} className="nl-control inline-flex items-center px-3 font-semibold">
                      {ar ? "عرض مراحل التنفيذ" : "View execution stages"}
                    </Link>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p role="status" className="nl-card p-5">{ar ? "لا توجد عمليات مطابقة" : "No matching operations"}</p>
      )}
    </div>
  </>
}
