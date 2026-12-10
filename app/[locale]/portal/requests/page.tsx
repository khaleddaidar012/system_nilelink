"use client"

import { usePortalLiveRefresh } from "@/hooks/useLiveUpdates"
import { useState, useEffect } from "react"
import { useLocale, useTranslations } from "next-intl"
import { useSearchParams } from "next/navigation"
import { PortalHeader } from "@/components/portal/PortalHeader"
import { Send, Plus, Clock, RefreshCw, ChevronRight, Search } from "lucide-react"
import { Link } from "@/navigation"
import { PublishedInvoiceLink, ServiceProgress } from "@/components/portal/requests/ServiceProgress"
import { matchesPortalRequest, portalRequestFilterParams, portalRequestHref } from "@/lib/requests/portal-list-filters"

export default function PortalRequestsPage() {
  const t = useTranslations()
  const ar = useLocale() === "ar"
  const params = useSearchParams()
  const query = params.get("q") ?? ""
  const status = params.get("status") || "all"
  const [requests, setRequests] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)

  const statuses = [...new Set<string>(requests.map(request => request.status).filter(Boolean))]
  if (status !== "all" && !statuses.includes(status)) statuses.push(status)
  const visibleRequests = requests.filter(request => matchesPortalRequest(request, query, status))
  const statusLabel = (value: string = "") => {
    const key = `portal.requests.status_${value}`
    return t.has(key) ? t(key) : value.replace(/_/g, " ") || "—"
  }

  const updateFilters = (text: string, filter: string) => {
    const url = new URL(window.location.href)
    const current = portalRequestFilterParams(text, filter)
    for (const key of ["q", "status"]) {
      const value = current.get(key)
      if (value) url.searchParams.set(key, value)
      else url.searchParams.delete(key)
    }
    window.history.replaceState(null, "", url)
  }

  const fetchRequests = async (background = false) => {
    if (!background) setLoading(true)
    try {
      const res = await fetch("/api/portal/requests")
      if (!res.ok) throw new Error("Unable to load requests")
      const data = await res.json()
      if (data.requests) setRequests(data.requests)
      setLoadError(false)
    } catch {
      setLoadError(true)
    } finally {
      if (!background) setLoading(false)
    }
  }

  useEffect(() => {
    fetchRequests()
    const refresh=()=>{if(document.visibilityState==="visible")void fetchRequests(true)}
    window.addEventListener("focus",refresh)

    return()=>{window.removeEventListener("focus",refresh);}
  }, [])



  usePortalLiveRefresh(() => { void fetchRequests(true) }, ["request_updated", "quote_updated"])

  return (
    <div className="flex flex-col">
      <PortalHeader
        title={t("portal.sidebar.requests") || "Service Inquiries & Operations"}
        subtitle={t("portal.requests.subtitle") || "Track live shipments, customs clearances, and operations inquiries in real time"}
      />

      <div className="mx-auto w-full max-w-[var(--nl-grid-content-max)] space-y-4 p-4 sm:space-y-6 sm:p-8">
        {/* Action Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-secondary-900 dark:text-app-text">{t("portal.requests.activeRequests")}</h2>
            <p className="text-xs text-secondary-500">{t("portal.requests.activeRequestsSub")}</p>
          </div>
          <Link
            href="/portal/requests/new"
            className="nl-action inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold"
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
            <span>{t("portal.requests.newRequest")}</span>
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="relative w-full sm:w-80">
            <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2" />
            <input type="search" key="request-search" defaultValue={query} maxLength={160}
              onChange={event => updateFilters(event.currentTarget.value, status)}
              aria-label={ar ? "البحث بعنوان الطلب أو رقمه" : "Search by request title or reference"}
              placeholder={ar ? "ابحث بعنوان الطلب أو رقمه" : "Search by title or reference"}
              className="nl-control w-full py-2 ps-9 pe-3 text-sm"
            />
          </label>
          <select value={status} onChange={event => updateFilters(query, event.currentTarget.value)}
            aria-label={ar ? "حالة الطلب" : "Request status"} className="nl-filter max-w-full px-4 text-sm">
            <option value="all">{ar ? "كل الحالات" : "All statuses"}</option>
            {statuses.map(value => <option key={value} value={value}>{statusLabel(value)}</option>)}
          </select>
        </div>

        {loadError && <div className="nl-alert flex flex-wrap items-center justify-between gap-3 p-3 text-sm text-rose-700 dark:text-rose-300" role="alert">
          <p>{ar ? "تعذّر تحديث الطلبات." : "Could not refresh the requests."}</p>
          <button type="button" className="nl-control px-3" onClick={() => void fetchRequests()}>{ar ? "إعادة المحاولة" : "Retry"}</button>
        </div>}

        <div className="nl-table-panel overflow-hidden">
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={t("portal.sidebar.requests")}>
            <table className="w-full min-w-[720px] table-fixed text-left text-xs rtl:text-right">
              <colgroup><col className="w-[15%]"/><col className="w-[34%]"/><col className="w-[21%]"/><col className="w-[14%]"/><col className="w-[16%]"/></colgroup>
              <thead className="nl-table-head text-[11px] font-bold uppercase tracking-wider">
                <tr>
                  <th className="px-5 py-3.5">{t("portal.requests.colTracking")}</th>
                  <th className="px-4 py-3.5">{t("portal.requests.colService")}</th>
                  <th className="px-4 py-3.5">{t("portal.requests.colSubject")}</th>
                  <th className="px-4 py-3.5">{t("portal.requests.colStatus")}</th>
                  <th className="px-5 py-3.5 text-right rtl:text-left">{t("portal.requests.colTimeline")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-secondary-100 dark:divide-secondary-800">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-secondary-400">
                      <div role="status" className="nl-state flex items-center justify-center gap-2">
                        <RefreshCw aria-hidden="true" className="h-4 w-4 motion-safe:animate-spin" />
                        <span>{t("portal.requests.loading")}</span>
                      </div>
                    </td>
                  </tr>
                ) : visibleRequests.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-14 text-center">
                      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-secondary-100 text-secondary-400 dark:bg-app-subtle dark:text-app-text-secondary">
                        <Send className="h-7 w-7" />
                      </div>
                      <p className="mt-3 text-sm font-bold">{loadError
                        ? (ar ? "الطلبات غير متاحة حاليًا" : "Requests are currently unavailable")
                        : query || status !== "all"
                          ? (ar ? "لا توجد طلبات مطابقة" : "No matching requests")
                          : t("portal.requests.empty")}</p>
                      {!loadError && !query && status === "all" && <p className="nl-state mx-auto mt-1 max-w-sm text-xs">{t("portal.requests.emptySub")}</p>}
                    </td>
                  </tr>
                ) : (
                  visibleRequests.map((req) => (
                    <tr key={req._id} className="group hover:bg-secondary-50/60 dark:hover:bg-app-subtle/40 transition-colors">
                      <td className="px-5 py-4 font-mono font-bold text-primary-600 dark:text-primary-400 text-sm">
                        <Link href={portalRequestHref(query, status, req._id)} className="hover:underline">
                          <bdi dir="ltr">{req.trackingNumber}</bdi>
                        </Link>
                      </td>
                      <td className="px-4 py-4">
                        {req.services?.length ? <ServiceProgress services={req.services} compact /> : <span className="text-secondary-500">{req.serviceType?.replace(/_/g," ") || t("common.details")}</span>}
                      </td>
                      <td className="px-4 py-4 font-semibold text-secondary-900 dark:text-app-text">
                        <Link href={portalRequestHref(query, status, req._id)} className="line-clamp-2 break-words hover:underline" title={req.subject}>{req.subject}</Link>
                      </td>
                      <td className="px-4 py-4">
                        <span className="inline-flex items-center gap-1 rounded-full border border-primary-500/20 bg-primary-50 px-2.5 py-0.5 text-xs font-bold text-primary-700 dark:bg-primary-950/60 dark:text-primary-300">
                          <Clock className="h-3 w-3" />
                          <span className="capitalize">{statusLabel(req.status)}</span>
                        </span>
                      </td>
                      <td className="px-5 py-4 text-right rtl:text-left">
                        <Link
                          href={portalRequestHref(query, status, req._id)}
                          className="inline-flex items-center justify-center rounded-xl border border-secondary-200 bg-white px-3 py-1.5 text-xs font-semibold text-secondary-700 shadow-sm transition-colors hover:bg-secondary-100 dark:border-app-border-strong dark:bg-app-subtle dark:text-app-text-secondary dark:hover:bg-app-muted"
                        >
                          <span>{t("portal.requests.viewMilestones") || "View Details"}</span>
                          <ChevronRight className="ml-1 h-3.5 w-3.5 rtl:mr-1 rtl:ml-0 rtl:rotate-180" />
                        </Link>
                        {req.publishedInvoice&&<div className="mt-2"><PublishedInvoiceLink invoice={req.publishedInvoice}/></div>}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

    </div>
  )
}
