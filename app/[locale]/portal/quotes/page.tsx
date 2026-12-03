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
          return (
            <section key={quote._id} className="nl-card space-y-3 p-4">
              <Link className="text-sm font-semibold text-[var(--nl-accent)] hover:underline" href={`/portal/requests/${requestId}`}>
                <bdi>{quote.requestNumber || quote.quoteNumber}</bdi>
              </Link>
              <RequestTracking requestId={requestId} />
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
