"use client"

import { useState, useEffect } from "react"
import { useLocale } from "next-intl"
import { AdminHeader } from "@/components/admin/AdminHeader"
import {
  Search,
  RefreshCw,
  FileSpreadsheet,
  Receipt,
  Eye,
  CheckCircle2,
  Clock,
  XCircle,
  ArrowUpRight,
  Printer,
} from "lucide-react"
import { Button } from "@/components/ui/Button"
import { cn } from "@/lib/utils"
import { Link } from "@/navigation"
import { QuoteStatusBadge } from "@/components/portal/quotes/QuoteStatusBadge"
import { QuotationInvitations } from "@/components/admin/quotes/QuotationInvitations"
import { ProfessionalPrintPage } from "@/components/shared/ProfessionalPrintPage"

export default function AdminQuotesPage() {
  const locale = useLocale()
  const isAr = locale === "ar"

  const [quotes, setQuotes] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [searchQuery, setSearchQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState("all")
  const [quotePreview, setQuotePreview] = useState<{ quote: any; items: any[] } | null>(null)
  const [quoteListPreview, setQuoteListPreview] = useState(false)
  const [printingQuoteId, setPrintingQuoteId] = useState<string | null>(null)
  const [printError, setPrintError] = useState(false)

  const fetchQuotes = async () => {
    setLoading(true)
    setLoadError(false)
    try {
      const res = await fetch("/api/admin/quotes")
      const data = await res.json()
      if (!res.ok || !data.success || !Array.isArray(data.quotes)) throw Error("Quotations unavailable")
      setQuotes(data.quotes)
    } catch {
      setLoadError(true)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchQuotes()
  }, [])

  const filteredQuotes = quotes.filter((q) => {
    const matchesStatus = statusFilter === "all" || q.status === statusFilter
    const qNum = (q.quoteNumber || "").toLowerCase()
    const compName = (q.customerId?.companyName || "").toLowerCase()
    const tracking = (q.requestId?.trackingNumber || "").toLowerCase()
    const query = searchQuery.toLowerCase().trim()
    const matchesSearch = !query || qNum.includes(query) || compName.includes(query) || tracking.includes(query)
    return matchesStatus && matchesSearch
  })

  const stats = {
    total: quotes.length,
    sent: quotes.filter((q) => q.status === "sent").length,
    accepted: quotes.filter((q) => q.status === "accepted").length,
    rejected: quotes.filter((q) => q.status === "rejected").length,
  }

  const formatAmount = (value: number, currency: string) => `${Number(value || 0).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency || "EGP"}`
  const statusLabel = (status: string) => {
    const labels: Record<string, string> = { draft: isAr ? "مسودة" : "Draft", sent: isAr ? "مُرسل" : "Sent", accepted: isAr ? "مقبول" : "Accepted", partially_accepted: isAr ? "مقبول جزئيًا" : "Partially accepted", rejected: isAr ? "مرفوض" : "Rejected", expired: isAr ? "منتهي" : "Expired" }
    return labels[status] || status
  }

  const openQuotePrint = async (quoteId: string) => {
    setPrintingQuoteId(quoteId)
    setPrintError(false)
    try {
      const response = await fetch(`/api/admin/quotes?quoteId=${encodeURIComponent(quoteId)}`, { cache: "no-store" })
      const data = await response.json()
      if (!response.ok || !data.success || !data.quote) throw new Error("Quotation unavailable")
      setQuotePreview({ quote: data.quote, items: Array.isArray(data.items) ? data.items : [] })
    } catch {
      setPrintError(true)
    } finally {
      setPrintingQuoteId(null)
    }
  }

  if (quotePreview) {
    const { quote, items } = quotePreview
    return <ProfessionalPrintPage title={isAr ? "عرض سعر" : "Quotation"} subtitle={quote.requestId?.trackingNumber || undefined} customerName={quote.customerId?.companyName || undefined} recordNumber={quote.quoteNumber} dateRange={quote.validUntil ? `${isAr ? "ساري حتى" : "Valid until"} ${new Date(quote.validUntil).toLocaleDateString(locale)}` : undefined} filters={[statusLabel(quote.status)]} footerNote={isAr ? "نايل لينك للخدمات اللوجستية · عرض سعر رسمي" : "Nile Link Logistics Services · Official quotation"}>
      {quote.requestId?.subject && <p className="mb-4 text-sm">{quote.requestId.subject}</p>}
      {quote.requestId?.origin && <p className="mb-4 text-xs text-slate-600">{isAr ? "المسار" : "Route"}: {quote.requestId.origin} → {quote.requestId.destination || "—"}</p>}
      {items.length ? <table><thead><tr><th>{isAr ? "الخدمة" : "Service"}</th><th>{isAr ? "السعر الأساسي" : "Base"}</th><th>{isAr ? "رسوم إضافية" : "Additional"}</th><th>{isAr ? "الخصم" : "Discount"}</th><th>{isAr ? "الإجمالي" : "Total"}</th></tr></thead><tbody>{items.map((item: any, index: number) => <tr key={item._id || `${item.serviceKey}-${index}`}><td><strong>{String(item.serviceKey || "—").replace(/_/g, " ")}</strong>{item.breakdown?.length > 0 && <ul className="mt-1 space-y-1">{item.breakdown.map((part: any, row: number) => <li key={`${part.description}-${row}`}>{part.description}: {formatAmount(Number(part.basePrice || 0) + Number(part.additionalCharges || 0), item.currency)}</li>)}</ul>}</td><td>{formatAmount(item.basePrice, item.currency)}</td><td>{formatAmount(item.additionalCharges, item.currency)}</td><td>{formatAmount(item.discount, item.currency)}</td><td className="font-bold">{formatAmount(item.finalPrice, item.currency)}</td></tr>)}</tbody><tfoot><tr className="nl-print-total"><td colSpan={4}>{isAr ? "الإجمالي" : "Grand total"}</td><td>{formatAmount(quote.totalAmount, quote.currency)}</td></tr></tfoot></table> : <div className="border border-slate-200 p-4"><span>{isAr ? "إجمالي عرض السعر" : "Quotation total"}</span><strong className="ms-3">{formatAmount(quote.totalAmount, quote.currency)}</strong></div>}
      <div className="nl-no-print mt-5 flex justify-end"><button type="button" className="rounded-lg border px-3 py-2 text-sm" onClick={() => setQuotePreview(null)}>{isAr ? "العودة للعروض" : "Back to quotations"}</button></div>
    </ProfessionalPrintPage>
  }

  if (quoteListPreview) return <ProfessionalPrintPage title={isAr ? "سجل عروض الأسعار" : "Quotation register"} filters={[statusFilter === "all" ? (isAr ? "كل الحالات" : "All statuses") : statusLabel(statusFilter), ...(searchQuery.trim() ? [`${isAr ? "بحث" : "Search"}: ${searchQuery.trim()}`] : [])]} orientation="landscape">
    <table><thead><tr><th>{isAr ? "رقم العرض" : "Quote #"}</th><th>{isAr ? "العميل" : "Customer"}</th><th>{isAr ? "رقم الطلب" : "Request #"}</th><th>{isAr ? "الإجمالي" : "Total"}</th><th>{isAr ? "ساري حتى" : "Valid until"}</th><th>{isAr ? "الحالة" : "Status"}</th></tr></thead><tbody>{filteredQuotes.map((quote: any) => <tr key={quote._id}><td dir="ltr">{quote.quoteNumber || "—"}</td><td>{quote.customerId?.companyName || "—"}</td><td dir="ltr">{quote.requestId?.trackingNumber || "—"}</td><td>{formatAmount(quote.totalAmount, quote.currency)}</td><td>{quote.validUntil ? new Date(quote.validUntil).toLocaleDateString(locale) : "—"}</td><td>{statusLabel(quote.status)}</td></tr>)}</tbody></table>
    <p className="mt-3 text-xs">{isAr ? `عدد العروض: ${filteredQuotes.length}` : `Quotations: ${filteredQuotes.length}`}</p>
    <div className="nl-no-print mt-5 flex justify-end"><button type="button" className="rounded-lg border px-3 py-2 text-sm" onClick={() => setQuoteListPreview(false)}>{isAr ? "العودة للعروض" : "Back to quotations"}</button></div>
  </ProfessionalPrintPage>
  return (
    <div className="flex flex-col pb-16">
      <AdminHeader
        title={isAr ? "عروض الأسعار والعملاء" : "Quotation & Rate Engine"}
        subtitle={
          isAr
            ? "متابعة وإدارة كافة عروض الأسعار الصادرة للعملاء ومتابعة حالات القبول والرفض"
            : "Manage and track all issued client quotations and approval statuses"
        }
      />

      <div className="space-y-6 p-6 sm:p-8">
        <QuotationInvitations />
        {/* KPI Summary Cards */}
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="rounded-2xl border border-secondary-200/80 bg-white p-5 shadow-xs dark:border-app-border-strong dark:bg-app-card">
            <div className="flex items-center justify-between text-secondary-500 mb-2">
              <span className="text-xs font-bold uppercase tracking-wider">{isAr ? "إجمالي العروض" : "Total Quotes"}</span>
              <FileSpreadsheet className="h-4 w-4" />
            </div>
            <p className="text-2xl font-black text-secondary-900 dark:text-app-text">{stats.total}</p>
          </div>

          <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/50 p-5 shadow-xs dark:border-indigo-900/40 dark:bg-indigo-950/20">
            <div className="flex items-center justify-between text-indigo-600 dark:text-indigo-400 mb-2">
              <span className="text-xs font-bold uppercase tracking-wider">{isAr ? "بانتظار العميل" : "Pending Review"}</span>
              <Clock className="h-4 w-4" />
            </div>
            <p className="text-2xl font-black text-indigo-700 dark:text-indigo-300">{stats.sent}</p>
          </div>

          <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/50 p-5 shadow-xs dark:border-emerald-900/40 dark:bg-emerald-950/20">
            <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400 mb-2">
              <span className="text-xs font-bold uppercase tracking-wider">{isAr ? "عروض معتمدة" : "Accepted"}</span>
              <CheckCircle2 className="h-4 w-4" />
            </div>
            <p className="text-2xl font-black text-emerald-700 dark:text-emerald-300">{stats.accepted}</p>
          </div>

          <div className="rounded-2xl border border-rose-200/80 bg-rose-50/50 p-5 shadow-xs dark:border-rose-900/40 dark:bg-rose-950/20">
            <div className="flex items-center justify-between text-rose-600 dark:text-rose-400 mb-2">
              <span className="text-xs font-bold uppercase tracking-wider">{isAr ? "عروض مرفوضة" : "Rejected"}</span>
              <XCircle className="h-4 w-4" />
            </div>
            <p className="text-2xl font-black text-rose-700 dark:text-rose-300">{stats.rejected}</p>
          </div>
        </div>

        {/* Filter and Search Bar */}
        <div className="flex flex-col gap-4 rounded-2xl border border-secondary-200/80 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between dark:border-app-border-strong dark:bg-app-card">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-secondary-400 rtl:left-auto rtl:right-3.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isAr ? "بحث برقم العرض، اسم العميل، أو رقم الطلب..." : "Search by quote #, client, or tracking #..."}
              className="nl-control w-full py-2.5 ps-10 pe-4 text-sm"
            />
          </div>

          <div className="flex items-center gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { key: "all", labelAr: "الكل", labelEn: "All" },
                { key: "draft", labelAr: "مسودة", labelEn: "Draft" },
                { key: "partially_accepted", labelAr: "مقبول جزئيًا", labelEn: "Partially accepted" },
                { key: "sent", labelAr: "مُرسل", labelEn: "Sent" },
                { key: "accepted", labelAr: "معتمد", labelEn: "Accepted" },
                { key: "rejected", labelAr: "مرفوض", labelEn: "Rejected" },
              ].map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => setStatusFilter(tab.key)}
                  aria-pressed={statusFilter === tab.key}
                  className="nl-filter px-3 text-xs font-bold"
                >
                  {isAr ? tab.labelAr : tab.labelEn}
                </button>
              ))}
            </div>

            <Button variant="outline" size="sm" className="rounded-xl" disabled={loading || filteredQuotes.length === 0} onClick={() => setQuoteListPreview(true)}>
              <Printer className="h-3.5 w-3.5" /> {isAr ? "معاينة وطباعة النتائج" : "Preview / print matches"}
            </Button>

            <Button aria-label={isAr ? "تحديث العروض" : "Refresh quotations"} disabled={loading} onClick={fetchQuotes} variant="outline" size="sm" className="rounded-xl">
              <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
            </Button>
          </div>
        </div>

        {loadError && <p role="alert" className="nl-card p-3 text-sm">{isAr ? "تعذر تحميل عروض الأسعار. حاول التحديث." : "Could not load quotations. Try refreshing."}</p>}

        {/* Master Quotes Table */}
        <div className="nl-table-panel min-w-0 overflow-hidden">
          <div aria-busy={loading} className="overflow-x-auto" role="region" tabIndex={0} aria-label={isAr ? "عروض الأسعار" : "Quotations"}>
            <table className="w-full min-w-[45rem] text-start text-xs">
              <thead className="nl-table-head text-[11px] font-bold uppercase tracking-wider">
                <tr>
                  <th className="px-5 py-3.5">{isAr ? "رقم عرض السعر" : "Quote Number"}</th>
                  <th className="px-4 py-3.5">{isAr ? "العميل والشركة" : "Client / Company"}</th>
                  <th className="px-4 py-3.5">{isAr ? "الطلب المرتبط" : "Related Request"}</th>
                  <th className="px-4 py-3.5">{isAr ? "إجمالي العرض" : "Total Price"}</th>
                  <th className="px-4 py-3.5">{isAr ? "الصلاحية" : "Valid Until"}</th>
                  <th className="px-4 py-3.5">{isAr ? "الحالة" : "Status"}</th>
                  <th className="px-5 py-3.5 text-right rtl:text-left">{isAr ? "الإجراءات" : "Actions"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-secondary-100 dark:divide-app-border-strong">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-secondary-400">
                      <div className="flex items-center justify-center gap-2">
                        <RefreshCw className="h-4 w-4 animate-spin text-primary-500" />
                        <span>{isAr ? "جاري تحميل عروض الأسعار..." : "Loading quotations..."}</span>
                      </div>
                    </td>
                  </tr>
                ) : filteredQuotes.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-14 text-center">
                      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-secondary-100 text-secondary-400 dark:bg-app-subtle dark:text-app-text-secondary">
                        <Receipt className="h-7 w-7" />
                      </div>
                      <p className="mt-3 text-sm font-bold text-secondary-900 dark:text-app-text">
                        {isAr ? "لم يتم العثور على أي عروض أسعار" : "No quotations found"}
                      </p>
                      <p className="text-xs text-secondary-500 mt-1">
                        {isAr
                          ? "يمكنك إنشاء عروض أسعار جديدة من خلال صفحة تفاصيل أي طلب خدمة."
                          : "You can generate new quotations from the request detail pages."}
                      </p>
                    </td>
                  </tr>
                ) : (
                  filteredQuotes.map((q) => {
                    const reqId = q.requestId?._id || q.requestId
                    return (
                      <tr key={q._id} className="group hover:bg-secondary-50/60 dark:hover:bg-app-subtle/40 transition-colors">
                        <td className="px-5 py-4">
                          <span className="font-mono font-black text-sm text-indigo-600 dark:text-indigo-400 block">
                            <bdi dir="ltr">{q.quoteNumber}</bdi>
                          </span>
                          <span className="text-[10px] text-secondary-400">
                            {q.createdAt ? new Date(q.createdAt).toLocaleDateString(isAr ? "ar-EG" : "en-US") : "—"}
                          </span>
                        </td>

                        <td className="px-4 py-4">
                          <span className="font-bold text-secondary-900 dark:text-app-text block text-sm">
                            {q.customerId?.companyName || "N/A"}
                          </span>
                          <span className="text-[11px] text-secondary-500">
                            {q.customerId?.contactEmail || ""}
                          </span>
                        </td>

                        <td className="px-4 py-4">
                          <Link
                            href={`/admin/requests/${reqId}`}
                            className="font-mono font-bold text-xs text-primary-600 hover:underline inline-flex items-center gap-1 dark:text-primary-400"
                          >
                            <span>{q.requestId?.trackingNumber || "View Request"}</span>
                            <ArrowUpRight className="h-3 w-3" />
                          </Link>
                          {q.requestId?.subject && (
                            <p className="text-[11px] text-secondary-500 truncate max-w-[200px]">
                              {q.requestId.subject}
                            </p>
                          )}
                        </td>

                        <td className="px-4 py-4">
                          <span className="font-black text-sm text-secondary-900 dark:text-app-text">
                            <bdi>{q.totalAmount?.toLocaleString(locale, { maximumFractionDigits: 2 }) ?? "—"} {q.currency ?? ""}</bdi>
                          </span>
                        </td>

                        <td className="px-4 py-4">
                          <span className="font-semibold text-secondary-700 dark:text-app-text-secondary text-xs">
                            {q.validUntil ? new Date(q.validUntil).toLocaleDateString(isAr ? "ar-EG" : "en-US") : "—"}
                          </span>
                        </td>

                        <td className="px-4 py-4">
                          <QuoteStatusBadge status={q.status} />
                        </td>

                        <td className="px-5 py-4 text-right rtl:text-left">
                          <div className="flex items-center justify-end gap-1.5 rtl:justify-start">
                            <Button variant="outline" size="sm" className="h-8 rounded-lg" disabled={printingQuoteId === String(q._id)} onClick={() => void openQuotePrint(String(q._id))}>
                              <Printer className="h-3.5 w-3.5" /> {isAr ? "طباعة" : "Print"}
                            </Button>
                            <Link href={`/admin/requests/${reqId}`}>
                              <Button variant="ghost" size="sm" className="h-8 rounded-lg text-secondary-700 dark:text-app-text-secondary">
                                <Eye className="h-3.5 w-3.5 mr-1 rtl:mr-0 rtl:ml-1" />
                                {isAr ? "الطلب" : "Request"}
                              </Button>
                            </Link>

                            {["draft", "sent", "rejected", "expired"].includes(q.status) && <Link href={`/admin/requests/${reqId}/quote`}>
                              <Button size="sm" className="h-8 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700">
                                {isAr ? "تعديل العرض" : "Edit Quote"}
                              </Button>
                            </Link>}
                          </div>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {printError && <p role="alert" className="text-sm text-rose-700">{isAr ? "تعذر تجهيز معاينة العرض. حاول مرة أخرى." : "Could not prepare the quotation preview. Try again."}</p>}
      </div>
    </div>
  )
}
