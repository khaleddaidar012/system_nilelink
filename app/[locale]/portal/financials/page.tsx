"use client"

import { useState, useEffect, useMemo } from "react"
import { useLocale, useTranslations } from "next-intl"
import { PortalHeader } from "@/components/portal/PortalHeader"
import { FinancialsSummaryCards } from "@/components/portal/financials/FinancialsSummaryCards"
import { FinancialsToolbar } from "@/components/portal/financials/FinancialsToolbar"
import { InvoicesTable } from "@/components/portal/financials/InvoicesTable"
import { InvoiceDetailsModal } from "@/components/portal/financials/InvoiceDetailsModal"
import { matchesPortalInvoice } from "@/lib/finance/portal-invoice-filters"
import { ProfessionalPrintPage } from "@/components/shared/ProfessionalPrintPage"
import { Printer, FileDown } from "lucide-react"

export default function PortalFinancialsPage() {
  const t = useTranslations()
  const ar = useLocale() === "ar"
  const [invoices, setInvoices] = useState<any[]>([])
  const [payments, setPayments] = useState<any[]>([])
  const [metrics, setMetrics] = useState<any>({ totalInvoicesValue: 0, totalPaid: 0, totalRemaining: 0 })
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  
  // Search & Filters State
  const [searchQuery, setSearchQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState("all")
  
  // Modal State
  const [selectedInvoice, setSelectedInvoice] = useState<any | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [printReport, setPrintReport] = useState<{ invoices: any[]; payments: any[]; filters: string[] } | null>(null)
  const [printLoading, setPrintLoading] = useState(false)
  const [statementFrom, setStatementFrom] = useState("")
  const [statementTo, setStatementTo] = useState("")
  const [statementCurrency, setStatementCurrency] = useState("EGP")
  const [statementPreview, setStatementPreview] = useState<any | null>(null)
  const [statementLoading, setStatementLoading] = useState(false)

  const fetchFinancials = async () => {
    setLoading(true)
    try {
      const res = await fetch("/api/portal/financials", { cache: "no-store" })
      if (!res.ok) throw new Error("Unable to load financials")
      const data = await res.json()
      if (data.invoices) setInvoices(data.invoices)
      if (Array.isArray(data.payments)) setPayments(data.payments)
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

  const prepareFinancialPrint = async () => {
    setPrintLoading(true)
    try {
      const invoiceIds = new Set(filteredInvoices.map(invoice => String(invoice._id)))
      const matchingPayments = payments.filter(payment => invoiceIds.has(String(payment.invoiceId)))
      const statusLabel = statusFilter === "all" ? (ar ? "كل الحالات" : "All statuses") : (t.has(`portal.financials.status.${statusFilter}`) ? t(`portal.financials.status.${statusFilter}`) : statusFilter)
      setPrintReport({ invoices: filteredInvoices, payments: matchingPayments, filters: [statusLabel, ...(searchQuery.trim() ? [`${ar ? "بحث" : "Search"}: ${searchQuery.trim()}`] : [])] })
    } catch {
      setLoadError(true)
    } finally {
      setPrintLoading(false)
    }
  }

  const prepareStatementPreview = async () => {
    setStatementLoading(true)
    try {
      const params = new URLSearchParams({ currency: statementCurrency })
      if (statementFrom) params.set("fromDate", statementFrom)
      if (statementTo) params.set("toDate", statementTo)
      const response = await fetch("/api/portal/statement?" + params.toString(), { cache: "no-store" })
      const data = await response.json()
      if (!response.ok || !data.success || !data.statement) throw new Error("Statement unavailable")
      setStatementPreview(data.statement)
    } catch {
      setLoadError(true)
    } finally {
      setStatementLoading(false)
    }
  }

  if (printReport) {
    const labelStatus = (status: string) => {
      const key = `portal.financials.status.${status}`
      return t.has(key) ? t(key) : status.replace(/_/g, " ")
    }
    return <ProfessionalPrintPage title={ar ? "سجل الفواتير والمدفوعات" : "Invoice & Payment History"} filters={printReport.filters} orientation="landscape" footerNote={ar ? "بيانات حسابك فقط · لا تتضمن الملاحظات الداخلية" : "Your account only · Internal notes excluded"}>
      <div className="nl-print-summary"><span>{ar ? `الفواتير: ${printReport.invoices.length}` : `Invoices: ${printReport.invoices.length}`}</span><span>{ar ? `المدفوعات: ${printReport.payments.length}` : `Payments: ${printReport.payments.length}`}</span></div>
      <h2 className="mb-2 text-sm font-bold">{ar ? "الفواتير" : "Invoices"}</h2>
      <table><thead><tr>{[ar ? "رقم الفاتورة" : "Invoice", ar ? "تاريخ الإصدار" : "Issue date", ar ? "الاستحقاق" : "Due date", ar ? "الإجمالي" : "Total", ar ? "المدفوع" : "Paid", ar ? "المتبقي" : "Remaining", ar ? "الحالة" : "Status"].map(label => <th key={label}>{label}</th>)}</tr></thead><tbody>
        {printReport.invoices.map(invoice => <tr key={invoice._id}><td dir="ltr">{invoice.referenceNumber || invoice.invoiceNumber || "—"}</td><td dir="ltr">{invoice.issueDate ? new Date(invoice.issueDate).toLocaleDateString(ar ? "ar-EG" : "en-US") : "—"}</td><td dir="ltr">{invoice.dueDate ? new Date(invoice.dueDate).toLocaleDateString(ar ? "ar-EG" : "en-US") : "—"}</td><td>{Number(invoice.totalAmount || 0).toLocaleString(ar ? "ar-EG" : "en-US", { minimumFractionDigits: 2 })} {invoice.currency || "EGP"}</td><td>{Number(invoice.paidAmount || 0).toLocaleString(ar ? "ar-EG" : "en-US", { minimumFractionDigits: 2 })} {invoice.currency || "EGP"}</td><td>{Number(invoice.remainingAmount || 0).toLocaleString(ar ? "ar-EG" : "en-US", { minimumFractionDigits: 2 })} {invoice.currency || "EGP"}</td><td>{labelStatus(invoice.status)}</td></tr>)}
      </tbody></table>
      <h2 className="mb-2 mt-5 text-sm font-bold">{ar ? "سجل المدفوعات" : "Payment history"}</h2>
      {printReport.payments.length ? <table><thead><tr>{[ar ? "التاريخ" : "Date", ar ? "رقم الفاتورة" : "Invoice", ar ? "المرجع" : "Reference", ar ? "طريقة الدفع" : "Method", ar ? "المبلغ" : "Amount"].map(label => <th key={label}>{label}</th>)}</tr></thead><tbody>{printReport.payments.map((payment, index) => <tr key={payment._id || `${payment.invoiceNumber}-${index}`}><td dir="ltr">{payment.paymentDate ? new Date(payment.paymentDate).toLocaleDateString(ar ? "ar-EG" : "en-US") : "—"}</td><td dir="ltr">{payment.invoiceNumber || "—"}</td><td dir="ltr">{payment.referenceNumber || "—"}</td><td>{payment.paymentMethod?.replace(/_/g, " ") || "—"}</td><td>{Number(payment.amount || 0).toLocaleString(ar ? "ar-EG" : "en-US", { minimumFractionDigits: 2 })} {payment.currency || payment.invoiceCurrency || "EGP"}</td></tr>)}</tbody></table> : <p className="text-xs">{ar ? "لا توجد مدفوعات ضمن الفواتير المطابقة." : "No payments found for the matching invoices."}</p>}
      <div className="nl-no-print mt-5 flex justify-end"><button type="button" className="rounded-lg border px-3 py-2 text-sm" onClick={() => setPrintReport(null)}>{ar ? "العودة للماليات" : "Back to financials"}</button></div>
    </ProfessionalPrintPage>
  }

  if (statementPreview) {
    const summary = statementPreview.summary
    const money = (value: number) => Number(value || 0).toLocaleString(ar ? "ar-EG" : "en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " " + summary.currency
    return <ProfessionalPrintPage title={ar ? "كشف حساب العميل" : "Customer Account Statement"} customerName={statementPreview.customer?.companyName} dateRange={(statementPreview.period?.from || (ar ? "من البداية" : "Beginning")) + " — " + (statementPreview.period?.to || (ar ? "حتى اليوم" : "Today"))} filters={[summary.currency]} footerNote={ar ? "نايل لينك للخدمات اللوجستية · كشف حساب خاص بحسابك" : "Nile Link Logistics · Statement for your account only"}>
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[{ title: ar ? "الرصيد الافتتاحي" : "Opening balance", value: summary.openingBalance }, { title: ar ? "إجمالي المدين" : "Total charges", value: summary.totalDebit }, { title: ar ? "إجمالي الدائن" : "Total payments", value: summary.totalCredit }, { title: ar ? "الرصيد الختامي" : "Closing balance", value: summary.closingBalance }].map(item => <div key={item.title} className="nl-print-keep-together border p-3"><div className="text-xs text-slate-500">{item.title}</div><strong>{money(item.value)}</strong></div>)}
      </div>
      <table><thead><tr>{[ar ? "التاريخ" : "Date", ar ? "البيان" : "Description", ar ? "المرجع" : "Reference", ar ? "مدين" : "Debit", ar ? "دائن" : "Credit", ar ? "الرصيد" : "Balance"].map(label => <th key={label}>{label}</th>)}</tr></thead><tbody>
        {statementPreview.entries.map((entry: any, index: number) => <tr key={entry.id || index}><td dir="ltr">{entry.date ? new Date(entry.date).toLocaleDateString(ar ? "ar-EG" : "en-US") : "—"}</td><td>{entry.description || "—"}</td><td dir="ltr">{entry.reference || "—"}</td><td>{entry.debit ? money(entry.debit) : "—"}</td><td>{entry.credit ? money(entry.credit) : "—"}</td><td>{money(entry.balance)}</td></tr>)}
      </tbody></table>
      <div className="nl-no-print mt-5 flex justify-end"><button type="button" className="rounded-lg border px-3 py-2 text-sm" onClick={() => setStatementPreview(null)}>{ar ? "العودة للماليات" : "Back to financials"}</button></div>
    </ProfessionalPrintPage>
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
          <div className="flex flex-col gap-3 border-b p-4 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
            <div className="flex flex-wrap items-end gap-2">
              <label className="text-xs font-semibold">{ar ? "من تاريخ كشف الحساب" : "Statement from"}<input type="date" value={statementFrom} onChange={event => setStatementFrom(event.target.value)} className="nl-control mt-1 block px-2 py-1.5" /></label>
              <label className="text-xs font-semibold">{ar ? "إلى تاريخ" : "To date"}<input type="date" value={statementTo} onChange={event => setStatementTo(event.target.value)} className="nl-control mt-1 block px-2 py-1.5" /></label>
              <label className="text-xs font-semibold">{ar ? "العملة" : "Currency"}<select value={statementCurrency} onChange={event => setStatementCurrency(event.target.value)} className="nl-filter mt-1 block px-3 py-1.5"><option>EGP</option><option>USD</option><option>EUR</option></select></label>
              <button type="button" onClick={() => { const params = new URLSearchParams({ currency: statementCurrency }); if (statementFrom) params.set("fromDate", statementFrom); if (statementTo) params.set("toDate", statementTo); window.open(`/api/portal/statement/pdf?${params}`, "_blank", "noopener,noreferrer") }} disabled={loading || Boolean(statementFrom && statementTo && statementFrom > statementTo)} className="nl-action inline-flex items-center gap-1.5 px-3 text-xs font-semibold disabled:opacity-50"><FileDown className="h-3.5 w-3.5" />{ar ? "كشف حساب PDF" : "Account statement PDF"}</button>
              <button type="button" onClick={() => void prepareStatementPreview()} disabled={loading || statementLoading || Boolean(statementFrom && statementTo && statementFrom > statementTo)} className="nl-control inline-flex items-center gap-1.5 px-3 text-xs font-semibold disabled:opacity-50"><Printer className="h-3.5 w-3.5" />{statementLoading ? (ar ? "جارٍ التجهيز…" : "Preparing…") : (ar ? "معاينة كشف الحساب" : "Preview statement")}</button>
            </div>
            <button type="button" onClick={() => void prepareFinancialPrint()} disabled={loading || printLoading || filteredInvoices.length === 0} className="nl-control inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold disabled:opacity-50"><Printer className="h-3.5 w-3.5" />{printLoading ? (ar ? "جارٍ التجهيز…" : "Preparing…") : (ar ? "معاينة وطباعة النتائج" : "Preview / print matches")}</button>
          </div>
          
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
