"use client"

import { useState, useEffect } from "react"
import { useTranslations, useLocale } from "next-intl"
import { useRouter } from "@/navigation"
import {
  Search,
  Building2,
  Clock,
  AlertOctagon,
  ShieldCheck,
  AlertTriangle,
  XCircle,
  Send,
  RefreshCw,
  SlidersHorizontal,
  Printer,
  Users,
  LayoutGrid,
  List,
} from "lucide-react"
import { useAdminNavPermissions, useAdminRole } from "@/components/admin/AdminExperienceContext"
import { Button } from "@/components/ui/Button"
import { ManualWarningModal } from "@/components/admin/documents/ManualWarningModal"
import { ProfessionalPrintPage } from "@/components/shared/ProfessionalPrintPage"

export interface CustomerAdminItem {
  id: string
  customerCode?: string
  companyName: string
  commercialRegisterNumber: string
  taxCardNumber: string
  contactEmail: string
  contactPhone: string
  accountStatus: "active" | "warning" | "inactive" | "under_review" | "unverified"
  statusReason?: string
  totalDocs: number
  expiringCount: number
  expiredCount: number
  pendingCount: number
  maxAllowed: number
  subAccountsCount?: number
  createdAt: string
}

export function CustomerOverviewTable() {
  const t = useTranslations()
  const locale = useLocale()
  const router = useRouter()
  const role = useAdminRole()
  const permissions = useAdminNavPermissions()
  const canWarn = role === "super_admin" || permissions.canSendAlerts === true
  const [customers, setCustomers] = useState<CustomerAdminItem[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState("all")
  const [warningModalTarget, setWarningModalTarget] = useState<CustomerAdminItem | null>(null)
  const [printReport, setPrintReport] = useState<{ customer?: CustomerAdminItem; customers: CustomerAdminItem[] } | null>(null)
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards")

  const isAr = locale === "ar"

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setLoadError(false)
    const params = new URLSearchParams()
    if (search.trim()) params.set("search", search.trim())
    if (statusFilter !== "all") params.set("status", statusFilter)

    fetch("/api/admin/customers?" + params, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw Error("Companies unavailable")
        const data = await response.json()
        if (!Array.isArray(data.customers)) throw Error("Invalid company list")
        if (!controller.signal.aborted) setCustomers(data.customers)
      })
      .catch(() => { if (!controller.signal.aborted) setLoadError(true) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [search, statusFilter, refresh])

  const handleRowClick = (customer: CustomerAdminItem) => {
    router.push(`/admin/customers/${customer.id}`)
  }

  const renderStatusBadge = (status: string, reason?: string) => {
    if (status === "active") {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-bold text-emerald-600 dark:text-emerald-400">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>{t("admin.customers.statusActive") || "Active"}</span>
        </span>
      )
    }
    if (status === "under_review" || status === "unverified") {
      return <span className="nl-chip inline-flex border border-[var(--nl-border)] px-2.5 py-0.5 font-semibold">
        {status === "under_review" ? (locale === "ar" ? "قيد المراجعة" : "Under review") : (locale === "ar" ? "غير مؤكد" : "Unverified")}
      </span>
    }
    if (status === "warning") {
      return (
        <span
          className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-amber-600 dark:text-amber-400 animate-pulse"
          title={reason}
        >
          <AlertTriangle className="h-3.5 w-3.5" />
          <span>{t("admin.customers.statusWarning") || "Warning"}</span>
        </span>
      )
    }
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/15 px-2.5 py-0.5 text-xs font-bold text-rose-600 dark:text-rose-400"
        title={reason}
      >
        <XCircle className="h-3.5 w-3.5" />
        <span>{t("admin.customers.statusInactive") || "Restricted"}</span>
      </span>
    )
  }

  if (printReport) {
    const records = printReport.customer ? [printReport.customer] : printReport.customers
    return <ProfessionalPrintPage title={printReport.customer ? (isAr ? "ملف العميل" : "Customer Profile") : (isAr ? "دليل العملاء" : "Customer Directory")} customerName={printReport.customer?.companyName} recordNumber={printReport.customer?.customerCode || undefined} filters={[...(search.trim() ? [isAr ? `البحث: ${search.trim()}` : `Search: ${search.trim()}`] : []), ...(statusFilter !== "all" ? [isAr ? `الحالة: ${statusFilter}` : `Status: ${statusFilter}`] : [])]} orientation="landscape" footerNote={isAr ? "بيانات عملاء للاستخدام الداخلي المصرح به" : "Customer information · Authorized internal use"}>
      <div className="nl-print-summary"><span>{isAr ? `عدد العملاء: ${records.length}` : `Customers: ${records.length}`}</span></div>
      <table><thead><tr>{[isAr ? "الشركة / الكود" : "Company / Code", isAr ? "السجل التجاري" : "Commercial register", isAr ? "البريد والهاتف" : "Email / Phone", isAr ? "المستندات" : "Documents", isAr ? "تنتهي قريبًا" : "Expiring", isAr ? "منتهية" : "Expired", isAr ? "حالة الحساب" : "Account status", isAr ? "تاريخ التسجيل" : "Created"].map(item => <th key={item}>{item}</th>)}</tr></thead>
        <tbody>{records.map(customer => <tr key={customer.id}><td>{customer.companyName}<div dir="ltr">{customer.customerCode || "—"}</div></td><td dir="ltr">{customer.commercialRegisterNumber || "—"}</td><td><div dir="ltr">{customer.contactEmail || "—"}</div><div dir="ltr">{customer.contactPhone || "—"}</div></td><td>{customer.totalDocs} / {customer.maxAllowed}{customer.pendingCount ? <div>{isAr ? `معلّق: ${customer.pendingCount}` : `Pending: ${customer.pendingCount}`}</div> : null}</td><td>{customer.expiringCount}</td><td>{customer.expiredCount}</td><td>{customer.accountStatus}</td><td dir="ltr">{customer.createdAt ? new Date(customer.createdAt).toLocaleDateString(isAr ? "ar-EG" : "en-US") : "—"}</td></tr>)}</tbody></table>
      <div className="nl-no-print mt-5 flex justify-end"><button type="button" className="rounded-lg border px-3 py-2 text-sm" onClick={() => setPrintReport(null)}>{isAr ? "العودة لدليل العملاء" : "Back to directory"}</button></div>
    </ProfessionalPrintPage>
  }

  return (
    <div className="space-y-4">
      {/* Search & Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative min-w-0 flex-1 max-w-md">
          <Search className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-secondary-400 rtl:right-3.5 rtl:left-auto" />
          <input aria-label={locale === "ar" ? "بحث عن شركة" : "Search companies"}
            type="text"
            placeholder={t("admin.customers.searchPlaceholder") || "Search by company name, CR number, or email..."}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="nl-control w-full py-2.5 ps-10 pe-4 text-sm"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-secondary-200 bg-white p-0.5 dark:border-app-border-strong dark:bg-app-card">
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${viewMode === "cards" ? "bg-primary-600 text-white" : "text-secondary-600 hover:bg-secondary-50 dark:text-app-text-secondary dark:hover:bg-app-subtle"}`}
              aria-label={isAr ? "عرض كروت" : "Cards view"}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>{isAr ? "كروت" : "Cards"}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${viewMode === "table" ? "bg-primary-600 text-white" : "text-secondary-600 hover:bg-secondary-50 dark:text-app-text-secondary dark:hover:bg-app-subtle"}`}
              aria-label={isAr ? "عرض جدول" : "Table view"}
            >
              <List className="h-3.5 w-3.5" />
              <span>{isAr ? "جدول" : "Table"}</span>
            </button>
          </div>
          <Button variant="outline" size="sm" disabled={loading || customers.length === 0} onClick={() => setPrintReport({ customers })} className="border-secondary-200 bg-white dark:border-app-border-strong dark:bg-app-card">
            <Printer className="h-3.5 w-3.5" /><span className="ms-1.5">{isAr ? "طباعة النتائج" : "Print matches"}</span>
          </Button>
          <select aria-label={locale === "ar" ? "حالة الحساب" : "Account status"}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-secondary-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-secondary-700 shadow-sm focus:border-primary-500 focus:outline-none dark:border-app-border-strong dark:bg-app-card dark:text-app-text-secondary"
          >
            <option value="all">{t("admin.customers.filterAll") || "All Account Statuses"}</option>
            <option value="active">{t("admin.customers.filterActive") || "Active & Compliant"}</option>
            <option value="under_review">{locale === "ar" ? "قيد المراجعة" : "Under review"}</option>
            <option value="unverified">{locale === "ar" ? "غير مؤكد" : "Unverified"}</option>
            <option value="warning">{t("admin.customers.filterWarning") || "Warning / Action Required"}</option>
            <option value="inactive">{t("admin.customers.filterInactive") || "Inactive / Restricted"}</option>
          </select>

          <Button
            variant="outline"
            size="sm"
            onClick={() => setRefresh(value => value + 1)}
            className="border-secondary-200 bg-white hover:bg-secondary-50 dark:border-app-border-strong dark:bg-app-card"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </Button>
        </div>
      </div>

      {/* Company Cards View */}
      {viewMode === "cards" ? (
        loading ? (
          <div className="nl-card flex items-center justify-center gap-2 py-14 text-secondary-400">
            <RefreshCw className="h-4 w-4 animate-spin text-primary-500" />
            <span className="text-sm">{t("common.loading") || "Loading customer overview..."}</span>
          </div>
        ) : loadError ? (
          <div className="nl-card p-8 text-center">
            <p role="alert">{locale === "ar" ? "تعذر تحميل الشركات. حاول التحديث." : "Could not load companies. Try refreshing."}</p>
          </div>
        ) : customers.length === 0 ? (
          <div className="nl-card py-14 text-center text-secondary-400">
            <Building2 className="mx-auto h-8 w-8 text-secondary-300 dark:text-app-text-tertiary" />
            <p className="mt-2 text-sm font-bold text-secondary-700 dark:text-app-text-secondary">
              {t("admin.customers.noCustomers") || "No customers found"}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {customers.map((cust) => (
              <div
                key={cust.id}
                onClick={() => handleRowClick(cust)}
                className="nl-card group flex cursor-pointer flex-col justify-between gap-4 p-5 transition-all hover:-translate-y-0.5 hover:border-primary-300 hover:shadow-md dark:hover:border-primary-700"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-600 transition-transform group-hover:scale-105 dark:bg-primary-950/60 dark:text-primary-400">
                        <Building2 className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-secondary-900 dark:text-app-text">
                          {cust.companyName}
                        </p>
                        {cust.customerCode && (
                          <bdi dir="ltr" className="block text-xs font-mono text-primary-600 dark:text-primary-300">
                            {cust.customerCode}
                          </bdi>
                        )}
                      </div>
                    </div>
                    {renderStatusBadge(cust.accountStatus, cust.statusReason)}
                  </div>

                  <p className="truncate text-[11px] text-secondary-500">
                    CR: {cust.commercialRegisterNumber || "—"} • {cust.contactEmail || "—"}
                  </p>

                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1 rounded-lg bg-secondary-100 px-2.5 py-1 font-semibold text-secondary-700 dark:bg-app-subtle dark:text-app-text-secondary">
                      {isAr ? "المستندات:" : "Docs:"} {cust.totalDocs}/{cust.maxAllowed}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 font-semibold text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300">
                      <Users className="h-3 w-3" />
                      <span>
                        {cust.subAccountsCount ?? 0} {isAr ? "حساب فرعي" : "sub-accounts"}
                      </span>
                    </span>
                    {cust.expiredCount > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2 py-1 font-bold text-rose-600 dark:bg-rose-950/40 dark:text-rose-400">
                        <AlertOctagon className="h-3 w-3" />
                        {cust.expiredCount}
                      </span>
                    )}
                    {cust.expiringCount > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-1 font-bold text-amber-600 dark:bg-amber-950/40 dark:text-amber-400">
                        <Clock className="h-3 w-3" />
                        {cust.expiringCount}
                      </span>
                    )}
                  </div>
                </div>

                <div
                  className="flex items-center justify-between gap-2 border-t border-secondary-100 pt-3 dark:border-app-border-strong"
                  onClick={(e) => e.stopPropagation()}
                >
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleRowClick(cust)}
                    className="rounded-xl border-secondary-200 bg-white text-xs font-semibold text-secondary-700 hover:bg-secondary-50 dark:border-app-border-strong dark:bg-app-subtle dark:text-app-text-secondary"
                  >
                    <SlidersHorizontal className="me-1.5 h-3.5 w-3.5" />
                    <span>{isAr ? "فتح الشركة والحسابات" : "Open Company"}</span>
                  </Button>
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setPrintReport({ customer: cust, customers: [cust] })}
                      className="rounded-xl border-secondary-200 bg-white dark:border-app-border-strong dark:bg-app-subtle"
                      title={isAr ? "طباعة ملف العميل" : "Print customer profile"}
                    >
                      <Printer className="h-3.5 w-3.5" />
                    </Button>
                    {canWarn && (cust.expiringCount > 0 || cust.expiredCount > 0) && (
                      <Button
                        size="sm"
                        onClick={() => setWarningModalTarget(cust)}
                        className="rounded-xl bg-amber-600 text-xs font-semibold text-white hover:bg-amber-700"
                      >
                        <Send className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
      /* Table Canvas */
      <div className="nl-table-panel min-w-0 overflow-hidden">
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-busy={loading} aria-label={locale === "ar" ? "الشركات" : "Companies"}>
          <table className="w-full min-w-[42rem] text-start text-xs">
            <thead className="nl-table-head text-[11px] font-bold uppercase tracking-wider">
              <tr>
                <th className="px-5 py-3.5">{t("admin.customerTable.client") || "Client / Company"}</th>
                <th className="px-4 py-3.5">{t("admin.customerTable.totalDocs") || "Documents"}</th>
                <th className="px-4 py-3.5">{t("admin.customerTable.expiring") || "Expiring (≤10d)"}</th>
                <th className="px-4 py-3.5">{t("admin.customerTable.expired") || "Expired"}</th>
                <th className="px-4 py-3.5">{t("admin.customerTable.status") || "Account Status"}</th>
                <th className="px-5 py-3.5 text-right rtl:text-left">{t("admin.customerTable.actions") || "Actions"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-secondary-100 dark:divide-app-border-strong">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-secondary-400">
                    <div className="flex items-center justify-center gap-2">
                      <RefreshCw className="h-4 w-4 animate-spin text-primary-500" />
                      <span>{t("common.loading") || "Loading customer overview..."}</span>
                    </div>
                  </td>
                </tr>
              ) : loadError ? (
                <tr><td colSpan={6} className="p-8 text-center"><p role="alert">{locale === "ar" ? "تعذر تحميل الشركات. حاول التحديث." : "Could not load companies. Try refreshing."}</p></td></tr>
              ) : customers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-14 text-center text-secondary-400">
                    <Building2 className="mx-auto h-8 w-8 text-secondary-300 dark:text-app-text-tertiary" />
                    <p className="mt-2 text-sm font-bold text-secondary-700 dark:text-app-text-secondary">
                      {t("admin.customers.noCustomers") || "No customers found"}
                    </p>
                  </td>
                </tr>
              ) : (
                customers.map((cust) => (
                  <tr
                    key={cust.id}
                    onClick={() => handleRowClick(cust)}
                    className="group cursor-pointer transition-colors hover:bg-secondary-50/60 dark:hover:bg-app-subtle/40"
                  >
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-600 dark:bg-primary-950/60 dark:text-primary-400 transition-transform group-hover:scale-105">
                          <Building2 className="h-5 w-5" />
                        </div>
                        <div>
                          <p className="font-bold text-secondary-900 dark:text-app-text text-sm">
                            {cust.companyName}
                            {cust.customerCode && <bdi dir="ltr" className="block text-xs font-mono text-primary-600 dark:text-primary-300">{cust.customerCode}</bdi>}
                          </p>
                          <p className="text-[11px] text-secondary-500">
                            CR: {cust.commercialRegisterNumber} • {cust.contactEmail}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-secondary-900 dark:text-app-text">
                          {cust.totalDocs}
                        </span>
                        <span className="text-secondary-400 text-xs">/ {cust.maxAllowed}</span>
                        {cust.pendingCount > 0 && (
                          <span className="rounded-full border border-indigo-500/20 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
                            +{cust.pendingCount} pending
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      {cust.expiringCount > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-xs font-bold text-amber-600 dark:text-amber-400">
                          <Clock className="h-3 w-3" />
                          <span>{cust.expiringCount} files</span>
                        </span>
                      ) : (
                        <span className="text-secondary-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-4">
                      {cust.expiredCount > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-0.5 text-xs font-bold text-rose-600 dark:text-rose-400">
                          <AlertOctagon className="h-3 w-3" />
                          <span>{cust.expiredCount} expired</span>
                        </span>
                      ) : (
                        <span className="text-secondary-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-4">{renderStatusBadge(cust.accountStatus, cust.statusReason)}</td>
                    <td className="px-5 py-4 text-right rtl:text-left" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-2 rtl:justify-start">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleRowClick(cust)}
                          className="rounded-xl border-secondary-200 bg-white font-semibold text-secondary-700 hover:bg-secondary-50 dark:border-app-border-strong dark:bg-app-subtle dark:text-app-text-secondary"
                        >
                          <SlidersHorizontal className="mr-1.5 h-3.5 w-3.5 rtl:mr-0 rtl:ml-1.5" />
                          <span>{t("admin.customerTable.inspect") || "Inspect"}</span>
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => setPrintReport({ customer: cust, customers: [cust] })} className="rounded-xl border-secondary-200 bg-white dark:border-app-border-strong dark:bg-app-subtle" title={isAr ? "طباعة ملف العميل" : "Print customer profile"}>
                          <Printer className="h-3.5 w-3.5" />
                        </Button>

                        {canWarn && (cust.expiringCount > 0 || cust.expiredCount > 0) && (
                          <Button
                            size="sm"
                            onClick={() => setWarningModalTarget(cust)}
                            className="rounded-xl bg-amber-600 text-xs font-semibold text-white shadow-sm hover:bg-amber-700 transition-colors"
                          >
                            <Send className="mr-1.5 h-3.5 w-3.5 rtl:mr-0 rtl:ml-1.5" />
                            <span>{t("admin.customerTable.sendWarning") || "Alert"}</span>
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* Manual Warning Modal */}
      {warningModalTarget && (
        <ManualWarningModal
          documentId={warningModalTarget.id}
          documentTitle="Legal Compliance Verification"
          companyName={warningModalTarget.companyName}
          contactEmail={warningModalTarget.contactEmail}
          contactPhone={warningModalTarget.contactPhone}
          onClose={() => setWarningModalTarget(null)}
          onSuccess={() => setRefresh(value => value + 1)}
        />
      )}
    </div>
  )
}
