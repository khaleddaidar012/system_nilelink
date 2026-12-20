"use client"

import { useTranslations, useLocale } from "next-intl"
import { useState } from "react"
import { Dialog } from "@headlessui/react"
import { X, Printer, AlertCircle } from "lucide-react"
import { format } from "date-fns"
import { QuoteStatusBadge } from "./QuoteStatusBadge"
import { RequestTracking } from "@/components/portal/requests/RequestTracking"
import { QuoteServiceSelector } from "./QuoteServiceSelector"
import { Button } from "@/components/ui/Button"
import { Link } from "@/navigation"

interface QuoteDetailsModalProps {
  quote: any
  onQuoteUpdated: (updatedQuote?: any) => void
}

export function QuoteDetails({ quote, onQuoteUpdated, onClose }: QuoteDetailsModalProps & { onClose?: () => void }) {
  const t = useTranslations()
  const locale = useLocale()
  const isAr = locale === "ar"

  const [loadingAction, setLoadingAction] = useState<"accept" | "reject" | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const [selection,setSelection]=useState<{quoteId:string;keys:string[]}|null>(null)
  if (!quote) return null
  const offeredKeys=[...new Set((quote.items||[]).map((item:any)=>String(item.serviceKey)))] as string[]
  const selectedServices=selection && selection.quoteId===quote._id?selection.keys:quote.acceptedServices||offeredKeys

  const canTakeAction = quote.status === "sent" || quote.status === "viewed" || quote.status === "pending"

  const handleAccept = async () => {
    try {
      setLoadingAction("accept")
      setActionError(null)
      const res = await fetch(`/api/portal/quotes/${quote._id}/accept`, {
        method: "POST",
        headers: {"content-type":"application/json"},body:JSON.stringify({acceptedServices:offeredKeys.length?selectedServices:undefined}),
      })
      const data = await res.json()
      if (!res.ok) {
        setActionError(data.error || (isAr ? "فشل قبول عرض السعر" : "Failed to accept quote"))
        return
      }
      onQuoteUpdated(data.quote)
      onClose?.()
    } catch {
      setActionError(isAr ? "حدث خطأ في الاتصال بالخادم" : "Network error occurred")
    } finally {
      setLoadingAction(null)
    }
  }

  const handleReject = async () => {
    try {
      setLoadingAction("reject")
      setActionError(null)
      const res = await fetch(`/api/portal/quotes/${quote._id}/reject`, {
        method: "POST",
      })
      const data = await res.json()
      if (!res.ok) {
        setActionError(data.error || (isAr ? "فشل رفض عرض السعر" : "Failed to reject quote"))
        return
      }
      onQuoteUpdated(data.quote)
      onClose?.()
    } catch {
      setActionError(isAr ? "حدث خطأ في الاتصال بالخادم" : "Network error occurred")
    } finally {
      setLoadingAction(null)
    }
  }

  const items = Array.isArray(quote.items) && quote.items.length > 0 ? quote.items : []
  const origin = quote.requestId?.origin || quote.origin || (isAr ? "ميناء الإقلاع / الشحن" : "Departure Port")
  const destination = quote.requestId?.destination || quote.destination || (isAr ? "ميناء الوصول / التخزين" : "Arrival Port")


  const accepted = ["accepted", "partially_accepted"].includes(quote.status)
  const requestId = quote.requestId?._id || quote.requestId

  return (
    <div className="space-y-4">
      <section className="nl-card rounded-xl border p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold"><bdi>{quote.quoteNumber}</bdi></h2>
          <QuoteStatusBadge status={quote.status} />
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm md:grid-cols-3">
          {[
            [isAr ? "الطلب" : "Request", quote.requestNumber],
            [isAr ? "تاريخ الإصدار" : "Created", quote.createdAt && format(new Date(quote.createdAt), "MMM d, yyyy")],
            [isAr ? "صالح حتى" : "Valid until", quote.validUntil && format(new Date(quote.validUntil), "MMM d, yyyy")],
            [isAr ? "نقطة الانطلاق" : "Origin", origin],
            [isAr ? "الوجهة" : "Destination", destination],
            [isAr ? "العملة" : "Currency", quote.currency || "EGP"],
          ].map(([label, value]) => (
            <div key={label}><dt className="nl-state text-xs">{label}</dt><dd><bdi>{value || "—"}</bdi></dd></div>
          ))}
        </dl>
        {quote.complianceReference?.number && <p className="mt-3 text-sm">{quote.complianceReference.type}: <bdi dir="ltr">{quote.complianceReference.number}</bdi></p>}
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(13rem,1fr)]">
        <section className="nl-card min-w-0 space-y-4 rounded-xl border p-5">
          <h3 className="font-semibold">{t("portal.quotes.details.pricing")}</h3>
          {accepted ? (requestId && <RequestTracking requestId={requestId} />) : items.length ? (
            <QuoteServiceSelector key={quote._id} items={items} currency={quote.currency || "EGP"} ar={isAr}
              editable={canTakeAction && !loadingAction} selected={selectedServices} onChange={keys => setSelection({ quoteId: quote._id, keys })} />
          ) : <p className="nl-state text-sm">{isAr ? "راجع ملاحظات العرض لمعرفة تفاصيل الخدمات." : "Review the quotation notes for service details."}</p>}
          {quote.reusableAgreement && <p className="nl-alert p-3 text-sm">{isAr
            ? "قبول الاتفاق يتيح تطبيقه على طلباتك المطابقة حتى انتهاء صلاحيته."
            : "Acceptance allows this agreement to be reused for matching requests until expiry."}</p>}
          {quote.notes && <div className="border-t pt-3 text-sm"><h4 className="font-semibold">{isAr ? "الشروط والملاحظات" : "Notes and terms"}</h4><p dir="auto" className="mt-1 whitespace-pre-wrap">{quote.notes}</p></div>}
        </section>
        <aside className="nl-card min-w-0 space-y-3 rounded-xl border p-4">
          <h3 className="font-semibold">{isAr ? "الرد على العرض" : "Your response"}</h3>
          {actionError && <p role="alert" className="nl-alert flex gap-2 p-2 text-sm text-rose-700 dark:text-rose-300"><AlertCircle className="h-4 w-4 shrink-0" />{actionError}</p>}
          {canTakeAction ? (
            <>
              {offeredKeys.length > 0 && <p role="status" className="nl-state text-sm">{isAr ? "الخدمات المختارة" : "Selected services"} <bdi>{selectedServices.length} / {offeredKeys.length}</bdi></p>}
              <Button type="button" className="w-full px-3 text-sm" loading={loadingAction === "accept"}
                disabled={!!loadingAction || (offeredKeys.length > 0 && !selectedServices.length)} onClick={handleAccept}>
                {isAr ? "قبول الخدمات المحددة" : "Accept selected services"}
              </Button>
              <Button type="button" className="w-full px-3 text-sm" variant="outline" loading={loadingAction === "reject"}
                disabled={!!loadingAction} onClick={handleReject}>{t("portal.quotes.actions.reject")}</Button>
            </>
          ) : <QuoteStatusBadge status={quote.status} />}
          <Link href={`/portal/quotes/${quote._id}?print=1&previewTab=1`} target="_blank" rel="noopener" className="nl-control inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-md border px-3 text-sm">
            <Printer aria-hidden="true" className="h-4 w-4" />{isAr ? "طباعة" : "Print"}
          </Link>
        </aside>
      </div>
    </div>
  )
}

export function QuoteDetailsModal({ isOpen, onClose, ...props }: QuoteDetailsModalProps & { isOpen: boolean; onClose: () => void }) {
  const ar = useLocale() === "ar"
  return (
    <Dialog open={isOpen && !!props.quote} onClose={onClose} className="relative z-50" dir={ar ? "rtl" : "ltr"}>
      <div className="fixed inset-0 bg-black/55" aria-hidden="true" />
      <div className="fixed inset-0 overflow-y-auto p-3 sm:p-6">
        <Dialog.Panel className="ms-auto min-h-full max-w-5xl space-y-4 rounded-xl bg-white p-4 shadow-xl dark:bg-app-card dark:text-app-text sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <Dialog.Title className="text-lg font-semibold">{ar ? "تفاصيل عرض السعر" : "Quotation details"}</Dialog.Title>
            <button type="button" aria-label={ar ? "إغلاق" : "Close"} onClick={onClose} className="rounded-md p-2">
              <X aria-hidden="true" className="h-5 w-5" />
            </button>
          </div>
          <QuoteDetails {...props} onClose={onClose} />
        </Dialog.Panel>
      </div>
    </Dialog>
  )
}
