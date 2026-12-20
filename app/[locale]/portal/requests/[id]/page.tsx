"use client"
import {FinalShipmentDocuments} from "@/components/portal/requests/FinalShipmentDocuments"
import {RequestTimeline} from "@/components/portal/requests/RequestTimeline"

import { serviceStatusLabels } from "@/lib/requests/progress"
import { visibleRequestServices } from "@/lib/requests/visible-services"
import { usePortalLiveRefresh } from "@/hooks/useLiveUpdates"
import React, { useEffect, useState } from "react"
import { useParams, useSearchParams } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"
import { PortalHeader } from "@/components/portal/PortalHeader"
import { UploadCloud, CheckCircle2, Clock, AlertCircle } from "lucide-react"
import { toast } from "sonner"
import { MultiFileUploadZone } from "@/components/portal/documents/MultiFileUploadZone"
import { DocumentTable } from "@/components/portal/documents/DocumentTable"
import { usePortal } from "@/components/portal/PortalContext"
import { cn } from "@/lib/utils"
import { Link } from "@/navigation"
import { Button } from "@/components/ui/Button"
import { UCRSection } from "@/components/portal/requests/UCRSection"
import { QuoteServiceSelector } from "@/components/portal/quotes/QuoteServiceSelector"
import { RequestInvoices } from "@/components/admin/shipments/RequestInvoices"
import { PublishedInvoiceLink, ServiceProgress } from "@/components/portal/requests/ServiceProgress"
import { portalRequestHref } from "@/lib/requests/portal-list-filters"

export default function RequestDetailsAndDocumentsPage() {
  const params = useParams()
  const search = useSearchParams()
  const returnHref = portalRequestHref(search.get("q") ?? "", search.get("status") || "all")
  const t = useTranslations()
  const isAr=useLocale()==="ar"
  const [request, setRequest] = useState<any>(null)
  const [quote, setQuote] = useState<any>(null)
  const [selection,setSelection]=useState<{quoteId:string;keys:string[]}|null>(null)
  const [quoteItems, setQuoteItems] = useState<any[]>([])
  const selectedServices=selection && selection.quoteId===quote?._id?selection.keys:[...new Set(quoteItems.map(item=>String(item.serviceKey)))]
  const [loading, setLoading] = useState(true)
  const { refreshData, user } = usePortal()

  useEffect(() => {
    if (params.id) {
      fetchRequestDetails()
    }
  }, [params.id])
  useEffect(()=>{
    let active=true
    const refresh=async()=>{if(document.visibilityState!=="visible")return;try{const response=await fetch("/api/portal/requests",{cache:"no-store"});if(!response.ok)return;const data=await response.json();const current=data.requests?.find((row:any)=>row._id===params.id);if(active&&current)setRequest(current)}catch{}}
    window.addEventListener("focus",refresh)
    return()=>{active=false;window.removeEventListener("focus",refresh)}
  },[params.id])

  usePortalLiveRefresh(() => { void fetchRequestDetails(true) }, ["request_updated", "quote_updated", "document_updated"])

  const fetchRequestDetails = async (background = false) => {
    try {
      if (!background) setLoading(true)
      // Fetch request list and find ours
      const res = await fetch("/api/portal/requests")
      const data = await res.json()
      if (data.requests) {
        const req = data.requests.find((r: any) => r._id === params.id)
        setRequest(req)
      }

      // Fetch quote details
      const quoteRes = await fetch(`/api/portal/requests/${params.id}/quotes`)
      const quoteData = await quoteRes.json()
      if (quoteData.success && quoteData.quote) {
        setQuote(quoteData.quote)
        setQuoteItems(quoteData.items || [])
      }
    } catch (err) {
      toast.error("Failed to load request")
    } finally {
      if (!background) setLoading(false)
    }
  }

  const handleUploadDone = () => {
    refreshData()
    fetchRequestDetails()
    toast.success("Documents uploaded successfully")
  }

  const handleQuoteAction = async (action: "accept" | "reject") => {
    if (!quote) return
    try {
      setLoading(true)
      const res = await fetch(`/api/portal/quotes/${quote._id}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, acceptedServices:quoteItems.length?selectedServices:undefined }),
      })
      if (!res.ok) throw new Error("Failed to update quote")
      toast.success(action === "accept" ? "Quote accepted" : "Quote rejected")
      fetchRequestDetails()
      refreshData()
    } catch (err) {
      toast.error("An error occurred")
    } finally {
      setLoading(false)
    }
  }

  const handleRequestCompliance = async (type: "ACID" | "UCR") => {
    try {
      setLoading(true)
      const res = await fetch(`/api/portal/requests/${request._id}/request-compliance`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ complianceType: type }),
      })
      if (!res.ok) throw new Error("Failed to request compliance")
      toast.success(type + " requested successfully")
      fetchRequestDetails()
      refreshData()
    } catch (err) {
      toast.error("An error occurred while requesting " + type)
    } finally {
      setLoading(false)
    }
  }

  if (loading) {
    return <div className="p-8 text-center">{t("portal.requests.details.loading_details") || "Loading request details..."}</div>
  }

  if (!request) {
    return <div className="p-8 text-center text-red-500">{t("portal.requests.details.not_found") || "Request not found."}</div>
  }

  const visibleServices = visibleRequestServices<any>(request.services || [], request.acceptedServiceIds)

  return (
    <div className="flex flex-col pb-20">
      <PortalHeader
        title={t("portal.requests.details.request_tracking", { trackingNumber: request.trackingNumber }) || `Request: ${request.trackingNumber}`}
        subtitle={request.subject}
      />

      <div className="mx-auto w-full max-w-[var(--nl-grid-content-max)] space-y-4 p-4 sm:p-8">
        <div className="nl-card flex flex-wrap items-center justify-between gap-3 p-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <bdi dir="ltr" className="block break-all font-mono text-sm font-bold text-[var(--nl-accent)]">{request.trackingNumber}</bdi>
              {request.status && (
                <span className="inline-flex items-center rounded-full border border-[#35587a]/30 bg-[#35587a]/10 px-2.5 py-0.5 text-[11px] font-bold text-[#35587a] dark:border-[#93b4d4]/30 dark:bg-[#93b4d4]/15 dark:text-[#93b4d4]">
                  {t.has(`portal.requests.status_${request.status}`) ? t(`portal.requests.status_${request.status}`) : request.status.replace(/_/g, " ")}
                </span>
              )}
            </div>
            <p dir="auto" className="mt-1 break-words font-bold text-[var(--nl-text)]">{request.subject}</p>
          </div>
          <Link href={returnHref} className="nl-control inline-flex items-center px-3.5 text-xs font-semibold hover:bg-[var(--nl-bg-surface)]">
            {isAr ? "العودة إلى الطلبات" : "Back to requests"}
          </Link>
        </div>

        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(17rem,1fr)]">
          <div className="min-w-0 space-y-4">
            <ServiceProgress key={request._id} services={visibleServices} requestId={request._id} viewerId={user?.id} />
            {/* Quotation & Offer */}
            {quote && !["accepted","partially_accepted"].includes(quote.status) && (
              <div className="nl-card p-5 sm:p-6">
                {request.quoteRequired===false&&<p className="mb-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-600 dark:bg-app-subtle dark:text-app-text-secondary">{isAr?"عرض سعر سابق محفوظ للمرجع. هذا الطلب يعمل حاليًا بمسار التنفيذ المباشر.":"Previous quotation retained for reference. This request currently uses direct processing."}</p>}
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6">
                  <h2 className="text-xl font-bold flex items-center gap-2">
                    <CheckCircle2 className="text-primary-600 h-6 w-6" />
                    {t("portal.requests.details.official_quotation") || "Official Quotation & Offer"}
                  </h2>
                  <span className={cn(
                    "px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider",
                    quote.status === "accepted" ? "bg-emerald-100 text-emerald-700" :
                    quote.status === "rejected" ? "bg-rose-100 text-rose-700" :
                    "bg-amber-100 text-amber-700"
                  )}>
                    {quote.status}
                  </span>
                </div>

                <div className="space-y-4 mb-8">
                  {quote.reusableAgreement&&<p className="mb-3 rounded-xl bg-sky-50 p-3 text-sm text-sky-900">{isAr?"قبول هذا الاتفاق يسمح باستخدام نفس الأسعار للطلبات المطابقة في الخدمات والمسار والكميات حتى انتهاء صلاحيته.":"Accepting this agreement authorizes reuse for matching services, route and quantities until expiry."}</p>}
                  <QuoteServiceSelector items={quoteItems} currency={quote.currency || "EGP"} ar={isAr} selected={quote.acceptedServices || selectedServices} onChange={keys=>setSelection({quoteId:quote._id,keys})} editable={request.quoteRequired!==false&&request.status==="quote_provided"} />

                </div>

                {request.quoteRequired !== false && request.status === "quote_provided" && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Button disabled={loading || (quoteItems.length>0&&!selectedServices.length)} className="flex-1" size="lg" onClick={() => handleQuoteAction("accept")}>
                      {isAr ? "قبول الخدمات المحددة" : "Accept selected services"}
                    </Button>
                    <Button variant="outline" className="flex-1" size="lg" onClick={() => handleQuoteAction("reject")}>
                      {t("portal.requests.details.reject_quotation") || "Reject Quotation"}
                    </Button>
                  </div>
                )}
              </div>
            )}

            {/* Services Summary */}
            <div className="nl-card p-5 sm:p-6">
              <h2 className="text-base font-bold mb-4 text-[var(--nl-text)]">{t("portal.requests.details.requested_services") || "Requested Services"}</h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {visibleServices.map((service: any) => (
                  <div key={service._id} className="rounded-xl border border-[var(--nl-border)] bg-[var(--nl-bg-surface)] p-4">
                    <h3 className="font-bold text-sm capitalize text-[var(--nl-text)]">
                      {t(`portal.requests.new.${service.serviceKey}`) === `portal.requests.new.${service.serviceKey}` ? service.serviceKey.replace(/_/g, " ") : t(`portal.requests.new.${service.serviceKey}`)}
                    </h3>
                    <span className={cn(
                      "mt-1 inline-block text-xs font-semibold",
                      service.status === "completed" ? "text-[#2f6b45] dark:text-[#7fc79a]" : "text-[#9a6412] dark:text-[#e3ad55]"
                    )}>
                      {serviceStatusLabels[service.status]?.[isAr ? 0 : 1] ?? (t.has(`portal.requests.status_${service.status}`) ? t(`portal.requests.status_${service.status}`) : (isAr ? "قيد المراجعة" : "Under review"))}
                    </span>
                    <dl className="mt-3 space-y-1.5 border-t border-[var(--nl-border)] pt-2.5 text-xs">
                      {service.details?.containerType && <div className="flex justify-between gap-2"><dt className="text-[var(--nl-text-muted)]">{t("portal.requests.details.container_type")}</dt><dd className="font-semibold text-[var(--nl-text)]">{t.has(`portal.requests.details.container_types.${service.details.containerType}`) ? t(`portal.requests.details.container_types.${service.details.containerType}`) : service.details.containerType}</dd></div>}
                      {service.details?.containerSize && <div className="flex justify-between gap-2"><dt className="text-[var(--nl-text-muted)]">{t("portal.requests.details.container_size")}</dt><dd className="font-semibold text-[var(--nl-text)]">{t.has(`portal.requests.details.container_sizes.${service.details.containerSize}`) ? t(`portal.requests.details.container_sizes.${service.details.containerSize}`) : service.details.containerSize}</dd></div>}
                      {service.details?.origin && <div className="flex justify-between gap-2"><dt className="text-[var(--nl-text-muted)]">{t("portal.requests.details.origin")}</dt><dd className="font-semibold text-[var(--nl-text)]">{service.details.origin}</dd></div>}
                      {service.details?.destination && <div className="flex justify-between gap-2"><dt className="text-[var(--nl-text-muted)]">{t("portal.requests.details.destination")}</dt><dd className="font-semibold text-[var(--nl-text)]">{service.details.destination}</dd></div>}
                    </dl>
                  </div>
                ))}
              </div>
            </div>

            <RequestTimeline services={request.services||[]} events={request.timeline||[]} />

            {request && <RequestInvoices requestId={request._id} portal />}
          </div>
          <div className="min-w-0 space-y-4">
            {request.details?.containerCount !== undefined && <p className="nl-card p-4 font-semibold">{isAr ? "عدد الحاويات: " : "Container count: "}{request.details.containerCount}</p>}
            <UCRSection requestId={String(params.id)} />
            <FinalShipmentDocuments requestId={String(params.id)} updatedAt={request.updatedAt} />
            <PublishedInvoiceLink invoice={request.publishedInvoice} />
            {request.complianceNumber && (
              <div className="nl-alert bg-emerald-50 p-4 text-emerald-800 dark:bg-emerald-900/20 dark:text-emerald-300">
                <p className="font-semibold">
                  {t("portal.requests.details.compliance_issued", { type: request.complianceType })}
                </p>
                <bdi dir="ltr" className="mt-2 block break-all font-mono text-lg font-bold">{request.complianceNumber}</bdi>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
