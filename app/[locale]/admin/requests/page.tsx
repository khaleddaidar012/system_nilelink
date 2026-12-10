"use client"

import { useState, useEffect } from "react"
import { useTranslations, useLocale } from "next-intl"
import { AdminHeader } from "@/components/admin/AdminHeader"
import {
  Search,
  Clock,
  RefreshCw,
  Layers,
  Edit,
  CheckCircle2,
  AlertCircle,
  DollarSign,
  PlayCircle,
  XCircle,
  Filter,
  Printer,
} from "lucide-react"
import { Button } from "@/components/ui/Button"
import { cn } from "@/lib/utils"
import { Link } from "@/navigation"
import { RequestQRCode } from "@/components/admin/requests/RequestQRCode"
import { ProfessionalPrintPage } from "@/components/shared/ProfessionalPrintPage"

type FilterCategory = "all" | "review" | "document_required" | "quotes" | "processing" | "completed" | "cancelled"

export default function AdminRequestsPage() {
  const t = useTranslations()
  const locale = useLocale()
  const isAr = locale === "ar"

  const [requests, setRequests] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [activeCategory, setActiveCategory] = useState<FilterCategory>("all")
  const [searchQuery, setSearchQuery] = useState("")
  const [printReport, setPrintReport] = useState<{ title: string; records: any[]; filters: string[] } | null>(null)

  const fetchRequests = async () => {
    setLoading(true)
    setLoadError(false)
    try {
      const collected: any[] = []
      let page = 1
      let total = Number.POSITIVE_INFINITY
      while (collected.length < total) {
        const res = await fetch(`/api/admin/requests?page=${page}&limit=200`, { cache: "no-store" })
        const data = await res.json()
        if (!res.ok || !Array.isArray(data.requests)) throw Error("Requests unavailable")
        collected.push(...data.requests)
        total = Number(data.total ?? collected.length)
        if (!data.requests.length) break
        page += 1
      }
      setRequests(collected)
    } catch {
      setLoadError(true)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchRequests()
  }, [])

  const CATEGORIES = [
    {
      key: "all" as FilterCategory,
      labelAr: "كل الطلبات",
      labelEn: "All Requests",
      icon: Layers,
      match: () => true,
    },
    {
      key: "review" as FilterCategory,
      labelAr: "قيد المراجعة",
      labelEn: "Under Review",
      icon: Clock,
      match: (status: string) => ["submitted", "document_under_review"].includes(status),
      cardBorder: "border-sky-200 dark:border-sky-800/60",
      cardBg: "bg-sky-50/50 dark:bg-sky-950/20",
      iconBg: "bg-sky-100 text-sky-700 dark:bg-sky-900/60 dark:text-sky-300",
      activeChip: "bg-sky-600 text-white shadow-sm shadow-sky-500/20",
    },
    {
      key: "document_required" as FilterCategory,
      labelAr: "مطلوب مستندات",
      labelEn: "Docs Required",
      icon: AlertCircle,
      match: (status: string) => status === "document_required",
      cardBorder: "border-amber-200 dark:border-amber-800/60",
      cardBg: "bg-amber-50/50 dark:bg-amber-950/20",
      iconBg: "bg-amber-100 text-amber-700 dark:bg-amber-900/60 dark:text-amber-300",
      activeChip: "bg-amber-600 text-white shadow-sm shadow-amber-500/20",
    },
    {
      key: "quotes" as FilterCategory,
      labelAr: "عروض الأسعار",
      labelEn: "Quotations",
      icon: DollarSign,
      match: (status: string) => ["quote_pending", "quote_provided", "quote_accepted"].includes(status),
      cardBorder: "border-indigo-200 dark:border-indigo-800/60",
      cardBg: "bg-indigo-50/50 dark:bg-indigo-950/20",
      iconBg: "bg-indigo-100 text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-300",
      activeChip: "bg-indigo-600 text-white shadow-sm shadow-indigo-500/20",
    },
    {
      key: "processing" as FilterCategory,
      labelAr: "قيد التنفيذ (نشط)",
      labelEn: "In Processing (Active)",
      icon: PlayCircle,
      match: (status: string) => status === "processing",
      cardBorder: "border-blue-200 dark:border-blue-800/60",
      cardBg: "bg-blue-50/50 dark:bg-blue-950/20",
      iconBg: "bg-blue-100 text-blue-700 dark:bg-blue-900/60 dark:text-blue-300",
      activeChip: "bg-blue-600 text-white shadow-sm shadow-blue-500/20",
    },
    {
      key: "completed" as FilterCategory,
      labelAr: "مكتمل",
      labelEn: "Completed",
      icon: CheckCircle2,
      match: (status: string) => status === "completed",
      cardBorder: "border-emerald-200 dark:border-emerald-800/60",
      cardBg: "bg-emerald-50/50 dark:bg-emerald-950/20",
      iconBg: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300",
      activeChip: "bg-emerald-600 text-white shadow-sm shadow-emerald-500/20",
    },
    {
      key: "cancelled" as FilterCategory,
      labelAr: "ملغى",
      labelEn: "Cancelled",
      icon: XCircle,
      match: (status: string) => status === "cancelled",
      cardBorder: "border-rose-200 dark:border-rose-800/60",
      cardBg: "bg-rose-50/50 dark:bg-rose-950/20",
      iconBg: "bg-rose-100 text-rose-700 dark:bg-rose-900/60 dark:text-rose-300",
      activeChip: "bg-rose-600 text-white shadow-sm shadow-rose-500/20",
    },
  ]

  const getCategoryCount = (cat: (typeof CATEGORIES)[number]) => {
    return requests.filter((r) => cat.match(r.status)).length
  }

  const filteredRequests = requests.filter((req) => {
    // 1. Status Filter
    const activeCatObj = CATEGORIES.find((c) => c.key === activeCategory)
    const matchesStatus = activeCatObj ? activeCatObj.match(req.status) : true

    // 2. Search Query Filter
    const query = searchQuery.toLowerCase().trim()
    if (!query) return matchesStatus

    const trackingMatch = [req.trackingNumber, req.legacyTrackingNumber, req.customerCode, ...(req.previousTrackingNumbers || [])].some(value => String(value || "").toLowerCase().includes(query))
    const companyMatch = (req.customerId?.companyName || "").toLowerCase().includes(query)
    const subjectMatch = (req.subject || "").toLowerCase().includes(query)
    const serviceTypeMatch = (req.serviceType || "").toLowerCase().includes(query)
    const multiServiceMatch = req.services?.some((s: any) =>
      typeof s === "object" && (s.serviceKey || "").toLowerCase().includes(query)
    )

    return matchesStatus && (trackingMatch || companyMatch || subjectMatch || serviceTypeMatch || multiServiceMatch)
  })

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "submitted":
        return {
          label: isAr ? "طلب جديد" : "Submitted",
          className: "bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800",
          icon: Clock,
        }
      case "document_under_review":
        return {
          label: isAr ? "المستند قيد المراجعة" : "Doc Under Review",
          className: "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800",
          icon: Clock,
        }
      case "document_required":
        return {
          label: isAr ? "مطلوب مستندات" : "Document Required",
          className: "bg-orange-100 text-orange-800 border-orange-200 dark:bg-orange-950/50 dark:text-orange-300 dark:border-orange-800",
          icon: AlertCircle,
        }
      case "quote_pending":
        return {
          label: isAr ? "جاري تجهيز السعر" : "Quote Pending",
          className: "bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-950/50 dark:text-purple-300 dark:border-purple-800",
          icon: DollarSign,
        }
      case "quote_provided":
        return {
          label: isAr ? "عرض السعر جاهز" : "Quote Ready",
          className: "bg-indigo-100 text-indigo-800 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800",
          icon: DollarSign,
        }
      case "quote_accepted":
        return {
          label: isAr ? "تم قبول العرض" : "Quote Accepted",
          className: "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800",
          icon: CheckCircle2,
        }
      case "processing":
        return {
          label: isAr ? "قيد التنفيذ (نشط)" : "In Processing",
          className: "bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800",
          icon: PlayCircle,
        }
      case "completed":
        return {
          label: isAr ? "مكتمل" : "Completed",
          className: "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800",
          icon: CheckCircle2,
        }
      case "cancelled":
        return {
          label: isAr ? "ملغى" : "Cancelled",
          className: "bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800",
          icon: XCircle,
        }
      default:
        return {
          label: status?.replace(/_/g, " ") || "—",
          className: "bg-secondary-100 text-secondary-800 border-secondary-200 dark:bg-app-subtle dark:text-app-text-secondary",
          icon: Clock,
        }
    }
  }

  const SERVICE_LABELS: Record<string, string> = {
    sea_freight: "شحن بحري",
    ocean_freight: "شحن بحري",
    air_freight: "شحن جوي",
    land_freight: "شحن بري",
    land_transport: "نقل بري",
    customs_clearance: "تخليص جمركي",
    warehousing: "تخزين",
    inland_transportation: "نقل داخلي",
    general_inquiry: "استفسار عام",
    storage: "تخزين",
    freight_booking: "حجز شحن",
  }

  const columns = [
    t("admin.requests.colCompany") || (isAr ? "العميل / الشركة" : "Client / Company"),
    t("admin.requests.colTracking") || (isAr ? "رقم التتبع والموضوع" : "Tracking & Subject"),
    t("admin.requests.colService") || (isAr ? "نوع الخدمة" : "Service Type"),
    t("admin.requests.colStatus") || (isAr ? "الحالة التشغيلية" : "Status"),
    t("admin.requests.colActions") || (isAr ? "الإجراءات" : "Actions"),
  ]

  const printRequests = (record?: any) => {
    const records = record ? [record] : filteredRequests
    const selectedCategory = CATEGORIES.find(category => category.key === activeCategory)
    const filters = [
      ...(selectedCategory && activeCategory !== "all" ? [isAr ? `الحالة: ${selectedCategory.labelAr}` : `Status: ${selectedCategory.labelEn}`] : []),
      ...(searchQuery.trim() ? [isAr ? `البحث: ${searchQuery.trim()}` : `Search: ${searchQuery.trim()}`] : []),
    ]
    setPrintReport({ title: record ? (isAr ? "بيانات طلب خدمة" : "Service Request Record") : (isAr ? "تقرير طلبات الخدمات" : "Service Requests Report"), records, filters })
  }

  if (printReport) {
    const printServices = (record: any) => {
      const services = record.services?.filter((service: any) => typeof service === "object" && service.serviceKey).map((service: any) => SERVICE_LABELS[service.serviceKey] || service.serviceKey.replace(/_/g, " "))
      return services?.length ? services.join("، ") : SERVICE_LABELS[record.serviceType] || record.serviceType?.replace(/_/g, " ") || "—"
    }
    return <ProfessionalPrintPage title={printReport.title} filters={printReport.filters} orientation="landscape" footerNote={isAr ? "بيانات تشغيلية للاستخدام الداخلي · لا تتضمن الملاحظات الداخلية" : "Operational report · Internal notes excluded"}>
      <div className="nl-print-summary"><span>{isAr ? `عدد الطلبات: ${printReport.records.length}` : `Requests: ${printReport.records.length}`}</span></div>
      <table><thead><tr>{[isAr ? "العميل" : "Customer", isAr ? "رقم التتبع" : "Tracking", isAr ? "الموضوع" : "Subject", isAr ? "الخدمات" : "Services", isAr ? "الحالة" : "Status", isAr ? "تاريخ التقديم" : "Submitted"].map(value => <th key={value}>{value}</th>)}</tr></thead>
        <tbody>{printReport.records.map(record => <tr key={record._id}>
          <td>{record.customerId?.companyName || "—"}{printReport.records.length === 1 && record.customerId?.contactEmail ? <div>{record.customerId.contactEmail}</div> : null}</td>
          <td dir="ltr">{record.trackingNumber || record.legacyTrackingNumber || "—"}</td><td>{record.subject || "—"}</td><td>{printServices(record)}</td>
          <td>{getStatusBadge(record.status).label}</td><td dir="ltr">{record.createdAt ? new Date(record.createdAt).toLocaleDateString(isAr ? "ar-EG" : "en-US") : "—"}</td>
        </tr>)}</tbody></table>
      {printReport.records.length === 1 && <section className="mt-5 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
        {[{ ar: "رقم العميل", en: "Customer code", value: printReport.records[0].customerCode }, { ar: "رقم التتبع السابق", en: "Previous tracking", value: printReport.records[0].legacyTrackingNumber }, { ar: "رقم طلب العميل", en: "Client reference", value: printReport.records[0].clientReference }, { ar: "تاريخ آخر تحديث", en: "Last updated", value: printReport.records[0].updatedAt ? new Date(printReport.records[0].updatedAt).toLocaleString(isAr ? "ar-EG" : "en-US") : "—" }].map(field => <div key={field.en} className="nl-print-keep-together border border-slate-200 p-2"><div className="text-slate-500">{isAr ? field.ar : field.en}</div><strong><bdi>{field.value || "—"}</bdi></strong></div>)}
      </section>}
      {printReport.records.length === 1 && Array.isArray(printReport.records[0].timeline) && printReport.records[0].timeline.length > 0 && <section className="mt-5">
        <h2 className="mb-2 text-sm font-bold">{isAr ? "سجل تغييرات الحالة" : "Status history"}</h2>
        <table><thead><tr><th>{isAr ? "التاريخ" : "Date"}</th><th>{isAr ? "الحالة" : "Status"}</th><th>{isAr ? "الحدث" : "Event"}</th></tr></thead><tbody>
          {[...printReport.records[0].timeline].sort((a: any, b: any) => String(a.createdAt || "").localeCompare(String(b.createdAt || ""))).map((event: any, index: number) => <tr key={event.eventId || `${event.status}-${event.createdAt}-${index}`}><td dir="ltr">{event.createdAt ? new Date(event.createdAt).toLocaleString(isAr ? "ar-EG" : "en-US") : "—"}</td><td>{getStatusBadge(event.status).label}</td><td>{event.title || "—"}</td></tr>)}
        </tbody></table>
      </section>}
      <div className="nl-no-print mt-5 flex justify-end"><button type="button" className="rounded-lg border px-3 py-2 text-sm" onClick={() => setPrintReport(null)}>{isAr ? "العودة لقائمة الطلبات" : "Back to requests"}</button></div>
    </ProfessionalPrintPage>
  }

  return (
    <div className="flex flex-col pb-16">
      <AdminHeader
        title={t("admin.sidebar.requests") || (isAr ? "طلبات خدمات العملاء" : "Client Service Requests")}
        subtitle={
          isAr
            ? "إدارة ومتابعة طلبات الشحن والخدمات اللوجستية وتصنيفها حسب المرحلة التشغيلية"
            : "Manage, track, and filter incoming client requests by operational status"
        }
      />

      <div className="mx-auto w-full max-w-[var(--nl-grid-content-max)] space-y-5 p-3 sm:p-8">
        {/* Top Header & Refresh */}
        <div className="flex flex-col gap-3 rounded-2xl border border-secondary-200/80 bg-white p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between dark:border-app-border-strong dark:bg-app-card">
          <div>
            <h2 className="text-base font-bold text-secondary-900 dark:text-app-text">
              {isAr ? "قائمة طلبات الخدمات" : "Master Requests Queue"}
            </h2>
            <p className="text-xs text-secondary-500">
              {isAr
                ? "اضغط على أي تصنيف أدناه لفرز وعرض الطلبات الخاصة بتلك المرحلة مباشرة"
                : "Click any category below to immediately filter requests by operational status"}
            </p>
          </div>
          <Button
            onClick={fetchRequests}
            variant="outline"
            className="rounded-xl font-semibold transition-colors"
          >
            <RefreshCw className={cn("mr-1.5 h-4 w-4 rtl:mr-0 rtl:ml-1.5", loading && "animate-spin")} />
            <span>{isAr ? "تحديث البيانات" : "Refresh Data"}</span>
          </Button>
          <Button onClick={() => printRequests()} variant="outline" className="rounded-xl font-semibold" disabled={loading || filteredRequests.length === 0}>
            <Printer className="mr-1.5 h-4 w-4 rtl:mr-0 rtl:ml-1.5" />
            <span>{isAr ? "معاينة وطباعة النتائج" : "Preview / print matches"}</span>
          </Button>
        </div>

        {/* ─── Classification KPI Cards (Clickable) ─── */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {CATEGORIES.filter((c) => c.key !== "cancelled").map((cat) => {
            const Icon = cat.icon
            const count = getCategoryCount(cat)
            const isActive = activeCategory === cat.key

            return (
              <button
                key={cat.key}
                type="button"
                onClick={() => setActiveCategory(cat.key)}
                className={cn(
                  "group relative flex flex-col justify-between rounded-2xl border p-4 text-start transition-all cursor-pointer",
                  isActive
                    ? "border-primary-500 bg-primary-50/80 shadow-md ring-2 ring-primary-500/20 dark:bg-primary-950/40 dark:border-primary-500"
                    : "border-secondary-200/80 bg-white hover:border-secondary-300 hover:shadow-xs dark:border-app-border-strong dark:bg-app-card dark:hover:border-app-border-strong"
                )}
              >
                <div className="flex items-center justify-between mb-3">
                  <div
                    className={cn(
                      "flex h-9 w-9 items-center justify-center rounded-xl transition-colors",
                      isActive
                        ? "bg-primary-600 text-white"
                        : cat.iconBg || "bg-secondary-100 text-secondary-600 dark:bg-app-subtle dark:text-app-text-secondary"
                    )}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <span
                    className={cn(
                      "rounded-lg px-2 py-0.5 text-xs font-black",
                      isActive
                        ? "bg-primary-600 text-white"
                        : "bg-secondary-100 text-secondary-700 dark:bg-app-subtle dark:text-app-text-secondary"
                    )}
                  >
                    {count}
                  </span>
                </div>
                <div>
                  <span
                    className={cn(
                      "block text-xs font-bold leading-tight",
                      isActive
                        ? "text-primary-900 dark:text-primary-100"
                        : "text-secondary-700 dark:text-app-text-secondary"
                    )}
                  >
                    {isAr ? cat.labelAr : cat.labelEn}
                  </span>
                  <span className="block text-[10px] text-secondary-400 mt-0.5">
                    {count} {isAr ? "طلب" : "requests"}
                  </span>
                </div>
              </button>
            )
          })}
        </div>

        {/* ─── Search Bar & Filter Chips ─── */}
        <div className="flex flex-col gap-3 rounded-2xl border border-secondary-200/80 bg-white p-4 shadow-xs dark:border-app-border-strong dark:bg-app-card">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            {/* Search Input */}
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-secondary-400 rtl:left-auto rtl:right-3.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  isAr
                    ? "بحث برقم التتبع، اسم الشركة، نوع الخدمة، أو الموضوع..."
                    : "Search by tracking #, company, service, or subject..."
                }
                className="nl-control w-full py-2.5 ps-10 pe-4 text-sm"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label={isAr ? "مسح البحث" : "Clear search"}
                  onClick={() => setSearchQuery("")}
                  className="absolute top-1/2 right-3 -translate-y-1/2 text-xs font-bold text-secondary-400 hover:text-secondary-600 dark:hover:text-app-text-secondary rtl:right-auto rtl:left-3"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Quick Filter Tabs / Chips */}
            <div className="flex flex-wrap items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0">
              {CATEGORIES.map((cat) => {
                const count = getCategoryCount(cat)
                const isActive = activeCategory === cat.key

                return (
                  <button
                    key={cat.key}
                    type="button"
                    onClick={() => setActiveCategory(cat.key)}
                    aria-pressed={isActive}
                    className="nl-filter inline-flex items-center gap-1.5 whitespace-nowrap px-3 text-xs font-bold"
                  >
                    <span>{isAr ? cat.labelAr : cat.labelEn}</span>
                    <span
                      className={cn(
                        "rounded-md px-1.5 py-0.2 text-[10px] font-black",
                        isActive
                          ? "bg-[var(--nl-surface)] text-[var(--nl-accent)]"
                          : "bg-white dark:bg-app-card text-secondary-700 dark:text-app-text-secondary"
                      )}
                    >
                      {count}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Active Filter Notice if filtered */}
          {(activeCategory !== "all" || searchQuery) && (
            <div className="flex items-center justify-between pt-2 border-t border-secondary-100 dark:border-app-border-strong text-xs text-secondary-500">
              <div className="flex items-center gap-2">
                <Filter className="h-3.5 w-3.5 text-primary-500" />
                <span>
                  {isAr ? "النتائج المعروضة:" : "Filtered results:"}{" "}
                  <strong className="text-secondary-900 dark:text-app-text">{filteredRequests.length}</strong>{" "}
                  {isAr ? "من إجمالي" : "of"} {requests.length} {isAr ? "طلب" : "requests"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveCategory("all")
                  setSearchQuery("")
                }}
                className="text-primary-600 hover:underline font-semibold cursor-pointer dark:text-primary-400"
              >
                {isAr ? "إعادة ضبط التصفية" : "Reset filter"}
              </button>
            </div>
          )}
        </div>

        {/* ─── Requests Master Table ─── */}
        {loadError && <p role="alert" className="nl-card p-3 text-sm">{isAr ? "تعذر تحميل الطلبات. حاول التحديث." : "Could not load requests. Try refreshing."}</p>}
        <div className="nl-table-panel min-w-0 overflow-hidden">
          <div aria-busy={loading} className="overflow-x-auto" role="region" tabIndex={0} aria-label={isAr ? "طلبات الخدمة" : "Service requests"}>
            <table role="table" className="nl-admin-request-table w-full min-w-[45rem] text-start text-xs">
              <thead role="rowgroup" className="nl-table-head text-[11px] font-bold uppercase tracking-wider">
                <tr role="row">
                  <th role="columnheader" scope="col" className="px-5 py-3.5">{columns[0]}</th>
                  <th role="columnheader" scope="col" className="px-4 py-3.5">{columns[1]}</th>
                  <th role="columnheader" scope="col" className="px-4 py-3.5">{columns[2]}</th>
                  <th role="columnheader" scope="col" className="px-4 py-3.5">{columns[3]}</th>
                  <th role="columnheader" scope="col" className="px-5 py-3.5 text-right rtl:text-left">{columns[4]}</th>
                </tr>
              </thead>
              <tbody role="rowgroup" className="divide-y divide-secondary-100 dark:divide-app-border-strong">
                {loading ? (
                  <tr role="row">
                    <td role="cell" colSpan={5} className="py-12 text-center text-secondary-400">
                      <div className="flex items-center justify-center gap-2">
                        <RefreshCw className="h-4 w-4 animate-spin text-primary-500" />
                        <span>{t("admin.requests.loading") || (isAr ? "جاري تحميل الطلبات..." : "Loading requests...")}</span>
                      </div>
                    </td>
                  </tr>
                ) : filteredRequests.length === 0 ? (
                  <tr role="row">
                    <td role="cell" colSpan={5} className="py-14 text-center">
                      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-secondary-100 text-secondary-400 dark:bg-app-subtle dark:text-app-text-secondary">
                        <Layers className="h-7 w-7" />
                      </div>
                      <p className="mt-3 text-sm font-bold text-secondary-900 dark:text-app-text">
                        {isAr ? "لا توجد طلبات تطابق هذا التصنيف" : "No requests found for this classification"}
                      </p>
                      <p className="text-xs text-secondary-500 mt-1">
                        {isAr
                          ? "حاول تغيير حالة التصنيف أو إفراغ خانة البحث لإظهار الطلبات."
                          : "Try changing the filter category or clearing the search query."}
                      </p>
                      {(activeCategory !== "all" || searchQuery) && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setActiveCategory("all")
                            setSearchQuery("")
                          }}
                          className="mt-3 rounded-xl"
                        >
                          {isAr ? "عرض كل الطلبات" : "Show All Requests"}
                        </Button>
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredRequests.map((req) => {
                    const badge = getStatusBadge(req.status)
                    const BadgeIcon = badge.icon

                    return (
                      <tr role="row" key={req._id} className="group hover:bg-secondary-50/60 dark:hover:bg-app-subtle/40 transition-colors">
                        <td role="cell" className="px-5 py-4">
                          <span aria-hidden="true" className="nl-admin-request-label">{columns[0]}</span>
                          <div className="min-w-0">
                            <span className="block font-bold text-secondary-900 dark:text-app-text text-sm">
                              {req.customerId?.companyName || (isAr ? "غير محدد" : "Unknown")}
                            </span>
                            <span className="text-[11px] text-secondary-500">
                              <bdi dir="ltr">{req.customerId?.contactEmail || ""}</bdi>
                            </span>
                          </div>
                        </td>

                        <td role="cell" className="px-4 py-4">
                          <span aria-hidden="true" className="nl-admin-request-label">{columns[1]}</span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 mb-0.5">
                              <span className="block font-mono font-bold text-primary-600 dark:text-primary-400 text-xs">
                                <bdi dir="ltr">{req.trackingNumber}</bdi>
                              </span>
                              <RequestQRCode requestId={req._id} trackingNumber={req.trackingNumber} />
                            </div>
                            <span className="block font-medium text-secondary-700 dark:text-app-text-secondary">
                              <bdi>{req.subject}</bdi>
                            </span>
                          </div>
                        </td>

                        <td role="cell" className="px-4 py-4">
                          <span aria-hidden="true" className="nl-admin-request-label">{columns[2]}</span>
                          <div className="min-w-0">
                            {(() => {
                              // ① Multi-service array
                              const populatedServices = req.services?.filter((s: any) => typeof s === "object" && s.serviceKey)
                              if (populatedServices?.length > 0) {
                                return (
                                  <div className="flex flex-wrap gap-1">
                                    {populatedServices.map((s: any, i: number) => (
                                      <span key={i} className="inline-block rounded-md bg-primary-50 px-2 py-0.5 text-[10px] font-bold text-primary-700 dark:bg-primary-950/50 dark:text-primary-300">
                                        {SERVICE_LABELS[s.serviceKey] || s.serviceKey.replace(/_/g, " ")}
                                      </span>
                                    ))}
                                  </div>
                                )
                              }

                              // ② Single serviceType
                              if (req.serviceType) {
                                return (
                                  <span className="inline-block rounded-md bg-secondary-100 px-2 py-0.5 text-[10px] font-bold text-secondary-700 dark:bg-app-subtle dark:text-app-text-secondary">
                                    {SERVICE_LABELS[req.serviceType] || req.serviceType.replace(/_/g, " ")}
                                  </span>
                                )
                              }

                              return (
                                <span className="inline-block rounded-md bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-600 dark:bg-amber-950/30 dark:text-amber-400">
                                  {isAr ? "متعدد الخدمات" : "Multi-Service"}
                                </span>
                              )
                            })()}
                          </div>
                        </td>

                        <td role="cell" className="px-4 py-4">
                          <span aria-hidden="true" className="nl-admin-request-label">{columns[3]}</span>
                          <div className="min-w-0">
                            <span
                              className={cn(
                                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold",
                                badge.className
                              )}
                            >
                              <BadgeIcon className="h-3.5 w-3.5" />
                              <span>{badge.label}</span>
                            </span>
                          </div>
                        </td>

                        <td role="cell" className="px-5 py-4 text-right rtl:text-left">
                          <span aria-hidden="true" className="nl-admin-request-label">{columns[4]}</span>
                          <div className="min-w-0">
                            <Link href={`/admin/requests/${req._id}`} className="nl-action inline-flex items-center px-3 text-xs font-semibold">
                                <Edit className="mr-1.5 h-3.5 w-3.5 rtl:mr-0 rtl:ml-1.5" />
                                <span>{t("admin.requests.viewDetails") || (isAr ? "عرض التفاصيل" : "View Details")}</span>
                            </Link>
                            <button type="button" onClick={() => printRequests(req)} className="nl-action ms-2 inline-flex items-center px-3 text-xs font-semibold">
                              <Printer className="me-1.5 h-3.5 w-3.5" /><span>{isAr ? "طباعة" : "Print"}</span>
                            </button>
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
      </div>
    </div>
  )
}
