"use client"

import { useState, useEffect, useMemo } from "react"
import { useLocale, useTranslations } from "next-intl"
import { PortalHeader } from "@/components/portal/PortalHeader"
import { FinancialsSummaryCards } from "@/components/portal/financials/FinancialsSummaryCards"
import { FinancialsToolbar } from "@/components/portal/financials/FinancialsToolbar"
import { InvoicesTable } from "@/components/portal/financials/InvoicesTable"
import { InvoiceDetailsModal } from "@/components/portal/financials/InvoiceDetailsModal"
import { matchesPortalInvoice } from "@/lib/finance/portal-invoice-filters"

export default function PortalFinancialsPage() {
  const t = useTranslations()
  const ar = useLocale() === "ar"
  const [invoices, setInvoices] = useState<any[]>([])
  const [metrics, setMetrics] = useState<any>({ totalInvoicesValue: 0, totalPaid: 0, totalRemaining: 0 })
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  
  // Search & Filters State
  const [searchQuery, setSearchQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState("all")
  
  // Modal State
  const [selectedInvoice, setSelectedInvoice] = useState<any | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)

  const fetchFinancials = async () => {
    setLoading(true)
    try {
      const res = await fetch("/api/portal/financials", { cache: "no-store" })
      if (!res.ok) throw new Error("Unable to load financials")
      const data = await res.json()
      if (data.invoices) setInvoices(data.invoices)
      if (data.metrics) setMetrics(data.metrics)
      setLoadError(false)
    } catch {
      setLoadError(true)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchFinancials()
  }, [])

  // Filtered invoices for the table
  const filteredInvoices = useMemo(
    () => invoices.filter(invoice => matchesPortalInvoice(invoice, searchQuery, statusFilter)),
    [invoices, searchQuery, statusFilter]
  )

  const handleViewInvoice = (invoice: any) => {
    setSelectedInvoice(invoice)
    setIsModalOpen(true)
  }

  return (
    <div className="flex min-h-full flex-col">
      <PortalHeader
        title={t("portal.sidebar.financials") || "Financials & Invoices"}
        subtitle={t("portal.financials.subtitle") || "Track your invoices, view payment history, and monitor your outstanding balance."}
      />

      <div className="space-y-6 p-4 sm:p-6 lg:p-8 max-w-[var(--nl-grid-content-max)] mx-auto w-full">
        {loadError ? <div role="alert" className="nl-alert flex flex-wrap items-center justify-between gap-3 p-4 text-sm text-rose-700 dark:text-rose-300">
          <p>{ar ? "تعذّر تحميل الفواتير." : "Unable to load invoices."}</p>
          <button type="button" className="nl-control px-3" onClick={() => void fetchFinancials()}>{ar ? "إعادة المحاولة" : "Retry"}</button>
        </div> : <FinancialsSummaryCards data={metrics} count={invoices.length} loading={loading} />}
        
        <div className="nl-table-panel overflow-hidden">
          <FinancialsToolbar 
            searchQuery={searchQuery}
            setSearchQuery={setSearchQuery}
            statusFilter={statusFilter}
            setStatusFilter={setStatusFilter}
          />
          
          <InvoicesTable 
            invoices={filteredInvoices} 
            loading={loading} 
            onViewDetails={handleViewInvoice} 
          />
        </div>
      </div>

      {isModalOpen && selectedInvoice && (
        <InvoiceDetailsModal 
          isOpen={isModalOpen} 
          onClose={() => setIsModalOpen(false)} 
          invoiceToken={selectedInvoice.token} 
        />
      )}
    </div>
  )
}
