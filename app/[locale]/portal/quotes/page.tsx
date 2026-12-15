"use client"

import { usePortalLiveRefresh } from "@/hooks/useLiveUpdates"
import { useState, useEffect, useMemo } from "react"
import { useLocale, useTranslations } from "next-intl"
import { RequestTracking } from "@/components/portal/requests/RequestTracking"
import { Link } from "@/navigation"
import { PortalHeader } from "@/components/portal/PortalHeader"
import { QuoteSummaryCards } from "@/components/portal/quotes/QuoteSummaryCards"
import { QuotesToolbar } from "@/components/portal/quotes/QuotesToolbar"
import { QuotesTable } from "@/components/portal/quotes/QuotesTable"
import { QuoteDetailsModal } from "@/components/portal/quotes/QuoteDetailsModal"
import { QuoteStatusBadge } from "@/components/portal/quotes/QuoteStatusBadge"
import { ProfessionalPrintPage } from "@/components/shared/ProfessionalPrintPage"
import { Printer } from "lucide-react"

export default function PortalQuotesPage() {
  const t = useTranslations()
  const ar = useLocale() === "ar"
  const [quotes, setQuotes] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  
  // Search & Filters State
  const [searchQuery, setSearchQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState("all")
  
  // Modal State
  const [selectedQuote, setSelectedQuote] = useState<any | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [printList, setPrintList] = useState(false)

  const fetchQuotes = async (background = false) => {
    if (!background) setLoading(true)
    try {
      const res = await fetch("/api/portal/quotes", {cache:"no-store"})
      if (!res.ok) throw new Error("Unable to load quotations")
      const data = await res.json()
      if (data.quotes) {
        setQuotes(data.quotes)
        setSelectedQuote((current: any) => current ? data.quotes.find((quote: any) => quote._id === current._id) || null : null)
      }
      setLoadError(false)
    } catch {
      setLoadError(true)
    } finally {
      if (!background) setLoading(false)
    }
  }

  useEffect(() => {
    fetchQuotes()
  }, [])

  usePortalLiveRefresh(() => { void fetchQuotes(true) }, ["quote_updated", "request_updated"])

  // Derived state for summary cards
  const summaryData = useMemo(() => {
    return {
      total: quotes.length,
      accepted: quotes.filter(q => ["accepted","partially_accepted"].includes(q.status)).length,
      pending: quotes.filter(q => ["sent", "pending", "viewed"].includes(q.status)).length,
    }
  }, [quotes])

  // Filtered quotes for the table
  const filteredQuotes = useMemo(() => {
    return quotes.filter(q => {
      const matchesSearch = searchQuery === "" || 
        q.quoteNumber?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        q.requestNumber?.toLowerCase().includes(searchQuery.toLowerCase())
      
      const matchesStatus = statusFilter === "all" || q.status === statusFilter
      
      return matchesSearch && matchesStatus
    })
  }, [quotes, searchQuery, statusFilter])

  const handleViewQuote = (quote: any) => {
    setSelectedQuote(quote)
    setIsModalOpen(true)
  }

  if (printList) {
    const statusLabel = (status: string) => {
      const key = `portal.quotes.status.${status}`
      return t.has(key) ? t(key) : status.replace(/_/g, " ")
    }
    return <ProfessionalPrintPage title={ar ? "سجل عروض الأسعار" : "Quotation Register"} orientation="landscape" filters={[statusFilter === "all" ? (ar ? "كل الحالات" : "All statuses") : statusLabel(statusFilter), ...(searchQuery.trim() ? [`${ar ? "بحث" : "Search"}: ${searchQuery.trim()}`] : [])]} footerNote={ar ? "العروض المرتبطة بحسابك فقط" : "Quotations linked to your account only"}>
      <div className="nl-print-summary"><span>{ar ? `عدد العروض: ${filteredQuotes.length}` : `Quotations: ${filteredQuotes.length}`}</span></div>
      <table><thead><tr>{[ar ? "رقم العرض" : "Quote #", ar ? "رقم الطلب" : "Request #", ar ? "تاريخ الإصدار" : "Issued", ar ? "ساري حتى" : "Valid until", ar ? "الإجمالي" : "Total", ar ? "الحالة" : "Status"].map(label => <th key={label}>{label}</th>)}</tr></thead><tbody>{filteredQuotes.map(quote => <tr key={quote._id}><td dir="ltr">{quote.quoteNumber||"—"}</td><td dir="ltr">{quote.requestNumber||quote.requestId?.trackingNumber||"—"}</td><td dir="ltr">{quote.createdAt?new Date(quote.createdAt).toLocaleDateString(ar?"ar-EG":"en-US"):"—"}</td><td dir="ltr">{quote.validUntil?new Date(quote.validUntil).toLocaleDateString(ar?"ar-EG":"en-US"):"—"}</td><td>{Number(quote.totalAmount||0).toLocaleString(ar?"ar-EG":"en-US",{minimumFractionDigits:2})} {quote.currency||"EGP"}</td><td>{statusLabel(quote.status)}</td></tr>)}</tbody></table>
      <div className="nl-no-print mt-5 flex justify-end"><button type="button" className="rounded-lg border px-3 py-2 text-sm" onClick={() => setPrintList(false)}>{ar ? "العودة للعروض" : "Back to quotes"}</button></div>
    </ProfessionalPrintPage>
  }

  return (
    <div className="flex min-h-full flex-col">
      <PortalHeader
        title={t("portal.sidebar.quotes") || "Quotes"}
        subtitle={t("portal.quotes.subtitle") || "Review and manage shipping quotes sent to your company."}
      />

      <div className="space-y-6 p-4 sm:p-6 lg:p-8 max-w-[var(--nl-grid-content-max)] mx-auto w-full">
        {loadError ? <div role="alert" className="nl-alert flex flex-wrap items-center justify-between gap-3 p-4 text-sm text-rose-700 dark:text-rose-300">
          <p>{ar ? "تعذّر تحديث عروض الأسعار." : "Unable to refresh quotations."}</p>
          <button type="button" className="nl-control px-3" onClick={() => void fetchQuotes()}>{ar ? "إعادة المحاولة" : "Retry"}</button>
        </div> : <QuoteSummaryCards data={summaryData} loading={loading} />}
        <div className="nl-table-panel overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--nl-border)] px-5 py-4">
            <div>
              <h2 className="text-sm font-bold text-[var(--nl-text)]">{ar ? "عروض أسعار الشحن" : "Shipping quotes"}</h2>
              <p className="mt-0.5 text-xs text-[var(--nl-text-muted)]">
                {ar ? `${filteredQuotes.length} عرض أسعار مرسل لشركتك` : `${filteredQuotes.length} quotes sent to your company`}
              </p>
            </div>
            <button type="button" disabled={loading || filteredQuotes.length === 0} onClick={() => setPrintList(true)} className="nl-control inline-flex items-center gap-1.5 px-3 text-xs font-semibold disabled:opacity-50">
              <Printer className="h-3.5 w-3.5" />
              {ar ? "معاينة وطباعة النتائج" : "Preview / print matches"}
            </button>
          </div>
          <QuotesToolbar 
            searchQuery={searchQuery}
            setSearchQuery={setSearchQuery}
            statusFilter={statusFilter}
            setStatusFilter={setStatusFilter}
          />
          
          <QuotesTable 
            quotes={filteredQuotes} 
            loading={loading} 
            onViewDetails={handleViewQuote} 
          />
        </div>
        {filteredQuotes.filter(quote => ["accepted", "partially_accepted"].includes(quote.status) && quote.requestId).map(quote => {
          const requestId = quote.requestId._id || quote.requestId
          const reqRef = quote.requestNumber || quote.requestId?.trackingNumber || quote.quoteNumber
          return (
            <section key={quote._id} className="nl-card space-y-4 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <Link className="text-sm font-bold text-[var(--nl-text)] hover:text-[var(--nl-accent)] hover:underline" href={`/portal/requests/${requestId}`}>
                    {ar ? "الطلب" : "Request"} <bdi dir="ltr">{reqRef}</bdi> · {ar ? "مراحل التنفيذ" : "Milestones"}
                  </Link>
                  <p className="mt-0.5 font-mono text-xs text-[var(--nl-text-muted)]">
                    {ar ? "مرتبط بعرض" : "Linked to"} <bdi dir="ltr">{quote.quoteNumber}</bdi>
                  </p>
                </div>
                <QuoteStatusBadge status={quote.status} />
              </div>
              <RequestTracking requestId={requestId} compactGrid />
            </section>
          )
        })}
      </div>

      <QuoteDetailsModal 
        isOpen={isModalOpen} 
        onClose={() => setIsModalOpen(false)} 
        quote={selectedQuote} 
        onQuoteUpdated={(updatedQuote:any) => { if(updatedQuote){setQuotes(current=>current.map(row=>row._id===updatedQuote._id?{...row,...updatedQuote}:row));setSelectedQuote((current:any)=>current?{...current,...updatedQuote}:null)} void fetchQuotes(true) }}
      />
    </div>
  )
}
