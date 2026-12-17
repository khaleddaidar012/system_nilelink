"use client"

import { useState, useEffect, useCallback, use } from "react"
import { useLocale, useTranslations } from "next-intl"
import { useRouter } from "@/navigation"
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  ShieldCheck,
  AlertTriangle,
  XCircle,
  FileText,
  Clock,
  Calendar,
  ExternalLink,
  Eye,
  Users,
  CheckCircle2,
  Ban,
  Loader2,
  Mail,
  Phone,
  MapPin,
  FileCheck,
  Receipt,
  Plus,
} from "lucide-react"
import { Button } from "@/components/ui/Button"
import { ExpiryStatusBadge } from "@/components/shared/ExpiryStatusBadge"
import { LiveDocumentViewerModal } from "@/components/shared/LiveDocumentViewerModal"
import { DocumentReviewModal, ReviewDocumentItem } from "@/components/admin/review/DocumentReviewModal"
import { CustomerInvoicesTab } from "@/components/admin/customers/CustomerInvoicesTab"
import { useAdminNavPermissions, useAdminRole } from "@/components/admin/AdminExperienceContext"
import { CustomerStatementTab } from "@/components/admin/customers/CustomerStatementTab"
import { CustomerDealingStatementModal } from "@/components/admin/customers/CustomerDealingStatementModal"

export interface CustomerDetailData {
  customerCode?: string
  id: string
  companyName: string
  commercialRegisterNumber: string
  taxCardNumber: string
  industry?: string
  country?: string
  city?: string
  address?: string
  contactEmail: string
  contactPhone: string
  accountStatus: "active" | "warning" | "inactive" | "under_review"
  statusReason?: string
  maxAllowedDocuments: number
  createdAt: string
}

export interface CustomerDocumentItem {
  id: string
  title: string
  category: string
  fileName: string
  fileUrl: string
  fileSize: number
  mimeType: string
  status: "pending_review" | "approved" | "expiring_soon" | "expired" | "rejected"
  startDate?: string
  expiryDate?: string
  rejectionReason?: string
  reviewNotes?: string
  createdAt: string
}

import { AdminHeader } from "@/components/admin/AdminHeader"

export default function CustomerDetailPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const unwrappedParams = use(params)
  const customerId = unwrappedParams.id
  const t = useTranslations()
  const locale = useLocale()
  const isEn = locale === "en"
  const router = useRouter()

  const [data, setData] = useState<{
    currentUserRole?: string
    customer: CustomerDetailData
    users: any[]
    complianceStats: {
      totalDocs: number
      approvedDocs: number
      expiringDocs: number
      expiredDocs: number
      pendingDocs: number
      rejectedDocs: number
      maxAllowed: number
    }
    documents: CustomerDocumentItem[]
  } | null>(null)

  const role = useAdminRole()
  const permissions = useAdminNavPermissions()
  const isAdmin = role === "super_admin"
  const canManage = isAdmin || permissions.canManageCustomers === true
  const canReview = isAdmin || permissions.canReviewDocuments === true
  const canViewStatement = isAdmin || permissions.viewCustomerStatements === true
  const canViewInvoices = isAdmin || permissions.staffCategory !== "operations"

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [updatingStatus, setUpdatingStatus] = useState(false)
  const [selectedTab, setSelectedTab] = useState<"documents" | "profile" | "invoices" | "statements" | "governance">("documents")
  const [newStatus, setNewStatus] = useState<"active" | "warning" | "inactive" | "under_review">("active")
  const [statusReason, setStatusReason] = useState("")
  const [previewDoc, setPreviewDoc] = useState<CustomerDocumentItem | null>(null)
  const [reviewDocTarget, setReviewDocTarget] = useState<ReviewDocumentItem | null>(null)
  const [dealingStatementOpen, setDealingStatementOpen] = useState(false)
  const [refreshTrigger, setRefreshTrigger] = useState(0)

  const fetchCustomerDetail = useCallback(async (id: string) => {
    setLoading(true)
    setLoadError(false)
    try {
      const res = await fetch(`/api/admin/customers/${id}`)
      if (!res.ok) throw Error("Company unavailable")
      {
        const json = (await res.json()) as any
        
        // Sort documents by newest first
        if (json.documents) {
          json.documents.sort((a: CustomerDocumentItem, b: CustomerDocumentItem) => {
            return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          })
        }
        
        setData(json)
        setNewStatus(json.customer?.accountStatus)
        setStatusReason(json.customer?.statusReason || "")
      }
    } catch {
      setData(null)
      setLoadError(true)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (customerId) {
      fetchCustomerDetail(customerId)
    }
  }, [customerId, refreshTrigger, fetchCustomerDetail])

  const handleUpdateStatus = async (statusToSet: "active" | "warning" | "inactive" | "under_review") => {
    if (!customerId) return
    setUpdatingStatus(true)
    try {
      const res = await fetch(`/api/admin/customers/${customerId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountStatus: statusToSet,
          statusReason:
            statusReason ||
            (statusToSet === "active"
              ? "All documents approved & compliant"
              : statusToSet === "warning"
              ? "Action required on compliance documents"
              : statusToSet === "under_review"
              ? "Account is under review. Please upload required documents to begin verification."
              : "Account restricted by administrator"),
        }),
      })

      if (res.ok) {
        await fetchCustomerDetail(customerId)
      } else {
        const errData = (await res.json()) as any
        alert(errData.error || "Status update failed")
      }
    } catch {
      alert("Network error updating status")
    } finally {
      setUpdatingStatus(false)
    }
  }

  const handleDeleteCustomer = async () => {
    if (!customerId) return
    const confirmed = window.confirm(
      isEn 
        ? "Are you sure you want to permanently delete this customer and all associated users, documents, and invoices? This action cannot be undone." 
        : "هل أنت متأكد من حذف هذا العميل وجميع المستخدمين والمستندات والفواتير المرتبطة به نهائياً؟ هذا الإجراء لا يمكن التراجع عنه."
    )
    if (!confirmed) return

    try {
      const res = await fetch(`/api/admin/customers/${customerId}`, {
        method: "DELETE",
      })
      if (res.ok) {
        alert(isEn ? "Customer deleted successfully" : "تم حذف العميل بنجاح")
        router.push(`/admin/customers`)
      } else {
        const errData = (await res.json()) as any
        alert(errData.error || "Failed to delete customer")
      }
    } catch {
      alert("Network error deleting customer")
    }
  }

  const handleReviewDocClick = (doc: CustomerDocumentItem) => {
    if (!data) return
    setReviewDocTarget({
      id: doc.id,
      title: doc.title,
      category: doc.category,
      fileName: doc.fileName,
      fileUrl: doc.fileUrl,
      fileSize: doc.fileSize,
      mimeType: doc.mimeType,
      companyName: data.customer.companyName,
      commercialRegisterNumber: data.customer.commercialRegisterNumber,
      uploadedByName: "Customer User",
      uploadedByEmail: data.customer.contactEmail,
      createdAt: doc.createdAt,
    })
  }

  const handleReviewSuccess = () => {
    setRefreshTrigger((prev) => prev + 1)
  }

  return (
    <div className="flex flex-col h-full bg-secondary-50/30 dark:bg-app-canvas">
      <AdminHeader 
        title={t("admin.customers.detailTitle") || (isEn ? "Customer Compliance Details" : "تفاصيل التزام العميل")}
        subtitle={data?.customer.companyName || ""}
      />
      
      {/* Header & Breadcrumb */}
      <div className="border-b border-secondary-200 bg-white px-6 py-4 dark:border-app-border-strong dark:bg-app-card">
        <div className="flex flex-wrap items-center gap-4">
          <button
            onClick={() => router.push(`/admin/customers`)}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-secondary-200 bg-white text-secondary-500 hover:bg-secondary-50 hover:text-secondary-900 transition-colors dark:border-app-border-strong dark:bg-app-subtle dark:hover:bg-app-muted dark:text-app-text-secondary dark:hover:text-white"
          >
            {isEn ? <ArrowLeft className="h-5 w-5" /> : <ArrowRight className="h-5 w-5" />}
          </button>
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-secondary-500 dark:text-app-text-secondary">
              <span className="cursor-pointer hover:text-primary-600 transition-colors" onClick={() => router.push(`/admin/customers`)}>
                {t("admin.customers.pageTitle") || "Customers"}
              </span>
              <span>/</span>
              <span className="text-secondary-900 dark:text-app-text">
                {data?.customer.companyName || (t("common.loading") || "Loading...")}
              </span>
            </div>
            <h1 className="mt-1 text-2xl font-bold text-secondary-900 dark:text-app-text">
              {t("admin.customers.detailTitle") || (isEn ? "Customer Compliance Details" : "تفاصيل التزام العميل")}
            </h1>
          </div>
          <div className="flex-1" />
          {data?.customer && (data?.currentUserRole === "super_admin" || data?.currentUserRole === "staff") && (
            <button
              type="button"
              onClick={() => setDealingStatementOpen(true)}
              className="flex items-center gap-2 rounded-xl bg-primary-600 px-4 py-2 text-sm font-bold text-white shadow-sm transition-colors hover:bg-primary-700"
            >
              <FileCheck className="h-4 w-4" />
              {isEn ? "Dealing Statement" : "بيان تعامل للعميل"}
            </button>
          )}
          {(data?.currentUserRole === "super_admin" || data?.currentUserRole === "staff") && (
            <button
              onClick={handleDeleteCustomer}
              className="flex items-center gap-2 rounded-xl bg-rose-50 px-4 py-2 text-sm font-bold text-rose-600 transition-colors hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-400 dark:hover:bg-rose-900/60"
            >
              <XCircle className="h-4 w-4" />
              {isEn ? "Delete Customer" : "حذف العميل نهائياً"}
            </button>
          )}
        </div>
      </div>

      {loadError ? (
        <div role="alert" className="nl-card m-4 space-y-3 p-5">
          <p>{isEn ? "Could not load the company." : "تعذر تحميل بيانات الشركة."}</p>
          <button type="button" className="nl-control px-3" onClick={() => void fetchCustomerDetail(customerId)}>{isEn ? "Retry" : "إعادة المحاولة"}</button>
        </div>
      ) : loading || !data ? (
        <div className="flex flex-1 items-center justify-center">
          <div className="flex flex-col items-center gap-3 text-secondary-500">
            <Loader2 className="h-8 w-8 animate-spin text-primary-600" />
            <span className="text-sm font-semibold">{t("common.loading") || "Loading customer details..."}</span>
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-6">
          <div className="mx-auto w-full max-w-[var(--nl-grid-content-max)] space-y-6">
            
            {/* Customer Summary Card */}
            <div className="nl-card min-w-0 p-4 sm:p-6">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-6">
                <div className="flex items-start gap-4">
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-primary-50 text-primary-600 dark:bg-primary-950/60 dark:text-primary-400">
                    <Building2 className="h-8 w-8" />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-secondary-900 dark:text-app-text">
                      {data.customer.companyName}
                      {data.customer.customerCode && <bdi dir="ltr" className="block font-mono text-sm text-primary-600">{data.customer.customerCode}</bdi>}
                    </h2>
                    <p className="mt-1 text-sm text-secondary-500">
                      CR: {data.customer.commercialRegisterNumber} • Tax ID: {data.customer.taxCardNumber}
                    </p>
                    <div className="mt-3 flex items-center gap-3">
                      {data.customer.accountStatus === "active" && (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/60">
                          <ShieldCheck className="h-4 w-4" />
                          <span>{isEn ? "Active & Compliant" : "نشط ومعتمد"}</span>
                        </span>
                      )}
                      {data.customer.accountStatus === "warning" && (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-700 dark:bg-amber-950/60 dark:text-amber-400 border border-amber-200 dark:border-amber-800/60">
                          <AlertTriangle className="h-4 w-4" />
                          <span>{isEn ? "Warning (Action Needed)" : "تحذير - مطلوب إجراء"}</span>
                        </span>
                      )}
                      {data.customer.accountStatus === "under_review" && (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-3 py-1 text-xs font-bold text-sky-700 dark:bg-sky-950/60 dark:text-sky-400 border border-sky-200 dark:border-sky-800/60">
                          <Clock className="h-4 w-4" />
                          <span>{isEn ? "Under Review" : "جاري المراجعة"}</span>
                        </span>
                      )}
                      {data.customer.accountStatus === "inactive" && (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-xs font-bold text-rose-700 dark:bg-rose-950/60 dark:text-rose-400 border border-rose-200 dark:border-rose-800/60">
                          <XCircle className="h-4 w-4" />
                          <span>{isEn ? "Restricted" : "حساب مقيد"}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex gap-4">
                  <div className="flex flex-col items-center justify-center rounded-xl bg-emerald-50 px-5 py-3 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/50">
                    <span className="text-[10px] font-bold text-emerald-600/80 uppercase dark:text-emerald-400/80">{isEn ? "Approved" : "معتمد"}</span>
                    <span className="text-xl font-bold text-emerald-700 dark:text-emerald-400">{data.complianceStats.approvedDocs}</span>
                  </div>
                  <div className="flex flex-col items-center justify-center rounded-xl bg-amber-50 px-5 py-3 dark:bg-amber-950/30 border border-amber-100 dark:border-amber-900/50">
                    <span className="text-[10px] font-bold text-amber-600/80 uppercase dark:text-amber-400/80">{isEn ? "Expiring" : "ينتهي قريباً"}</span>
                    <span className="text-xl font-bold text-amber-700 dark:text-amber-400">{data.complianceStats.expiringDocs}</span>
                  </div>
                  <div className="flex flex-col items-center justify-center rounded-xl bg-primary-50 px-5 py-3 dark:bg-primary-950/30 border border-primary-100 dark:border-primary-900/50">
                    <span className="text-[10px] font-bold text-primary-600/80 uppercase dark:text-primary-400/80">{isEn ? "Pending" : "قيد المراجعة"}</span>
                    <span className="text-xl font-bold text-primary-700 dark:text-primary-400">{data.complianceStats.pendingDocs}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Company Employee Sub-Accounts Mini Cards */}
            {(() => {
              const subAccounts = (data.users || []).filter((u: any) => Boolean(u.isSubAccount))
              return (
                <div className="nl-card min-w-0 p-4 sm:p-5">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Users className="h-4 w-4 text-primary-600 dark:text-primary-400" />
                      <h3 className="text-sm font-bold text-secondary-900 dark:text-app-text">
                        {isEn ? "Employee Sub-Accounts" : "الحسابات الفرعية لموظفي الشركة"}
                      </h3>
                      <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300">
                        {subAccounts.length}
                      </span>
                    </div>
                    <span className="text-[11px] text-secondary-500">
                      {isEn
                        ? "Verified directly by the main company account"
                        : "يتم توثيقها مباشرة من الحساب الرئيسي للشركة"}
                    </span>
                  </div>

                  {subAccounts.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-secondary-200 px-4 py-3 text-xs text-secondary-500 dark:border-app-border-strong">
                      {isEn
                        ? "This company has not created any employee sub-accounts yet."
                        : "لم تقم هذه الشركة بإنشاء أي حسابات فرعية للموظفين بعد."}
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {subAccounts.map((sub: any) => {
                        const isSuspended = sub.status === "suspended"
                        const isVerified = Boolean(sub.verifiedByCompany || sub.emailVerified) && !isSuspended
                        return (
                          <div
                            key={sub.id}
                            className="flex flex-col justify-between gap-2 rounded-xl border border-secondary-200/80 bg-secondary-50/50 p-3.5 dark:border-app-border-strong dark:bg-app-subtle/40"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="truncate text-xs font-bold text-secondary-900 dark:text-app-text">
                                  {sub.name}
                                </p>
                                {sub.jobTitle && (
                                  <p className="truncate text-[11px] text-secondary-500">{sub.jobTitle}</p>
                                )}
                              </div>
                              {isSuspended ? (
                                <span className="shrink-0 rounded-full bg-rose-500/10 px-2 py-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-400">
                                  {isEn ? "Suspended" : "موقوف"}
                                </span>
                              ) : isVerified ? (
                                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                                  <ShieldCheck className="h-3 w-3" />
                                  {isEn ? "Verified by Company" : "موثق من الشركة"}
                                </span>
                              ) : (
                                <span className="shrink-0 rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-400">
                                  {isEn ? "Pending" : "بانتظار التوثيق"}
                                </span>
                              )}
                            </div>
                            <div className="space-y-0.5 text-[11px] text-secondary-600 dark:text-app-text-secondary">
                              <p className="truncate" dir="ltr">{sub.email}</p>
                              {sub.phone && <p dir="ltr">{sub.phone}</p>}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })()}

            {/* Navigation Tabs */}
            <div className="flex flex-wrap gap-2 border-b border-[var(--nl-border)] pb-2">
              <button
                onClick={() => setSelectedTab("documents")}
                aria-pressed={selectedTab === "documents"}
                className="nl-filter px-4 text-sm font-semibold"
              >
                {t("admin.customers.tabDocs") || (isEn ? "Documents Registry" : "سجل المستندات")} ({data.documents.length})
              </button>
              {canViewInvoices && <button
                onClick={() => setSelectedTab("invoices")}
                aria-pressed={selectedTab === "invoices"}
                className="nl-filter px-4 text-sm font-semibold"
              >
                {isEn ? "Invoices & Billing" : "الفواتير والماليات"}
              </button>}
              {canViewStatement && <button
                onClick={() => setSelectedTab("statements")}
                aria-pressed={selectedTab === "statements"}
                className="nl-filter px-4 text-sm font-semibold"
              >
                {isEn ? "Account Statement" : "كشف الحساب المالي"}
              </button>}
              {canManage && <button
                onClick={() => setSelectedTab("governance")}
                aria-pressed={selectedTab === "governance"}
                className="nl-filter px-4 text-sm font-semibold"
              >
                {t("admin.customers.tabGovernance") || (isEn ? "Account Governance" : "إدارة الحساب")}
              </button>}
              <button
                onClick={() => setSelectedTab("profile")}
                aria-pressed={selectedTab === "profile"}
                className="nl-filter px-4 text-sm font-semibold"
              >
                {t("admin.customers.tabProfile") || (isEn ? "Company Contacts" : "جهات الاتصال")}
              </button>
            </div>

            {/* Tab Content */}
            <div className="pt-2">
              {selectedTab === "documents" && (
                <div className="space-y-4">
                  {data.documents.length === 0 ? (
                    <div className="py-20 text-center text-secondary-400 rounded-2xl border-2 border-dashed border-secondary-200 bg-secondary-50/50 dark:border-app-border-strong dark:bg-app-card/30">
                      <FileText className="mx-auto h-12 w-12 text-secondary-300" />
                      <p className="mt-3 text-sm font-bold text-secondary-700 dark:text-app-text-secondary">
                        {t("admin.customers.noDocs") || (isEn ? "No documents uploaded yet" : "لم يتم رفع أي مستندات بعد")}
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {data.documents.map((doc) => (
                        <div
                          key={doc.id}
                          className="flex flex-col gap-4 rounded-2xl border border-secondary-200 bg-white p-5 shadow-sm transition-all hover:shadow-md dark:border-app-border-strong dark:bg-app-card/60"
                        >
                          {/* Top Row: Info and Status */}
                          <div className="flex items-start justify-between gap-4">
                            <div className="flex items-start gap-4">
                              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-600 dark:bg-primary-950/50 dark:text-primary-400">
                                <FileText className="h-5 w-5" />
                              </div>
                              <div>
                                <p className="text-sm font-bold text-secondary-900 dark:text-app-text">
                                  {doc.title}
                                </p>
                                <p className="mt-0.5 text-xs text-secondary-500">
                                  {doc.category.replace("_", " ")} • {doc.fileName}
                                </p>
                              </div>
                            </div>
                            
                            <ExpiryStatusBadge status={doc.status} expiryDate={doc.expiryDate} />
                          </div>

                          {/* Middle Row: Dates Grid */}
                          <div className="grid grid-cols-2 gap-4 rounded-xl bg-secondary-50 p-3 dark:bg-app-subtle/40 border border-secondary-100 dark:border-app-border-strong">
                            <div className="flex items-center gap-2">
                              <Calendar className="h-4 w-4 text-secondary-400" />
                              <div className="flex flex-col">
                                <span className="text-[10px] font-bold uppercase text-secondary-500">
                                  {isEn ? "Issue Date" : "تاريخ الإصدار"}
                                </span>
                                <p suppressHydrationWarning className="text-xs font-semibold text-secondary-900 dark:text-app-text">
                                  {doc.startDate ? new Date(doc.startDate).toLocaleDateString(locale) : (isEn ? "Not Provided" : "غير محدد")}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <Clock className="h-4 w-4 text-secondary-400" />
                              <div className="flex flex-col">
                                <span className="text-[10px] font-bold uppercase text-secondary-500">
                                  {isEn ? "Expiry Date" : "تاريخ الانتهاء"}
                                </span>
                                <p suppressHydrationWarning className="text-xs font-semibold text-secondary-900 dark:text-app-text">
                                  {doc.expiryDate ? new Date(doc.expiryDate).toLocaleDateString(locale) : (isEn ? "Not Provided" : "غير محدد")}
                                </p>
                              </div>
                            </div>
                          </div>

                          {/* Bottom Row: Actions */}
                          <div className="flex items-center justify-end gap-2 pt-1 border-t border-secondary-100 dark:border-app-border-strong/50 pt-3 mt-1">
                            <button
                              type="button"
                              onClick={() => setPreviewDoc(doc)}
                              className="flex items-center gap-1.5 rounded-lg bg-primary-50 px-3 py-1.5 text-xs font-bold text-primary-600 transition-colors hover:bg-primary-100 dark:bg-primary-950/60 dark:text-primary-400 dark:hover:bg-primary-900/80"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              <span>{isEn ? "Preview" : "معاينة"}</span>
                            </button>

                            {doc.fileUrl && (
                              <a
                                href={doc.fileUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="flex items-center gap-1.5 rounded-lg border border-secondary-200 bg-white px-3 py-1.5 text-xs font-bold text-secondary-600 transition-colors hover:bg-secondary-50 dark:border-app-border-strong dark:bg-app-subtle dark:text-app-text-secondary dark:hover:bg-app-subtle/80"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                                <span>{isEn ? "Open" : "فتح الملف"}</span>
                              </a>
                            )}

                            {canReview && <Button
                              size="sm"
                              onClick={() => handleReviewDocClick(doc)}
                              className="ml-2 h-7 rounded-lg text-xs rtl:mr-2 rtl:ml-0"
                            >
                              <FileCheck className="mr-1 h-3.5 w-3.5 rtl:mr-0 rtl:ml-1" />
                              <span>{t("admin.customers.reviewAction") || (isEn ? "Review" : "مراجعة")}</span>
                            </Button>}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {canManage && selectedTab === "governance" && (
                <div className="space-y-6">
                  <div className="nl-card min-w-0 p-4 sm:p-6">
                    <h4 className="text-base font-bold text-secondary-900 dark:text-app-text">
                      {t("admin.customers.statusControlTitle") || (isEn ? "Account Status & Operational Access" : "حالة الحساب وصلاحيات العمليات")}
                    </h4>
                    <p className="mt-1 text-sm text-secondary-500">
                      {t("admin.customers.statusControlSub") ||
                        (isEn ? "Change customer legal standing to restrict port operations or reactivate services" : "قم بتغيير الحالة القانونية للعميل لتقييد عمليات الشحن أو إعادة تفعيلها")}
                    </p>

                    <div className="mt-6 flex flex-col sm:flex-row gap-4">
                      <button
                        type="button"
                        onClick={() => handleUpdateStatus("active")}
                        disabled={updatingStatus}
                        className={`flex flex-1 items-center justify-center gap-2 rounded-xl border py-4 text-sm font-bold transition-all ${
                          data.customer.accountStatus === "active"
                            ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 ring-2 ring-emerald-500/20 shadow-sm"
                            : "border-secondary-200 bg-white text-secondary-600 hover:bg-secondary-50 dark:border-app-border-strong dark:bg-app-subtle dark:text-app-text-secondary"
                        }`}
                      >
                        <CheckCircle2 className={`h-5 w-5 ${data.customer.accountStatus === "active" ? "text-emerald-600" : ""}`} />
                        <span>{isEn ? "Active (Compliant)" : "نشط (معتمد)"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleUpdateStatus("warning")}
                        disabled={updatingStatus}
                        className={`flex flex-1 items-center justify-center gap-2 rounded-xl border py-4 text-sm font-bold transition-all ${
                          data.customer.accountStatus === "warning"
                            ? "border-amber-500 bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 ring-2 ring-amber-500/20 shadow-sm"
                            : "border-secondary-200 bg-white text-secondary-600 hover:bg-secondary-50 dark:border-app-border-strong dark:bg-app-subtle dark:text-app-text-secondary"
                        }`}
                      >
                        <AlertTriangle className={`h-5 w-5 ${data.customer.accountStatus === "warning" ? "text-amber-600" : ""}`} />
                        <span>{isEn ? "Warning (Action Needed)" : "تحذير (مطلوب إجراء)"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleUpdateStatus("inactive")}
                        disabled={updatingStatus}
                        className={`flex flex-1 items-center justify-center gap-2 rounded-xl border py-4 text-sm font-bold transition-all ${
                          data.customer.accountStatus === "inactive"
                            ? "border-rose-500 bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 ring-2 ring-rose-500/20 shadow-sm"
                            : "border-secondary-200 bg-white text-secondary-600 hover:bg-secondary-50 dark:border-app-border-strong dark:bg-app-subtle dark:text-app-text-secondary"
                        }`}
                      >
                        <Ban className={`h-5 w-5 ${data.customer.accountStatus === "inactive" ? "text-rose-600" : ""}`} />
                        <span>{isEn ? "Restricted" : "حساب مقيد"}</span>
                      </button>
                    </div>

                    <div className="mt-6">
                      <label className="text-sm font-bold text-secondary-700 dark:text-app-text-secondary">
                        {t("admin.customers.reasonLabel") || (isEn ? "Reason / Customer Notification Note" : "السبب / ملاحظة إشعار العميل")}
                      </label>
                      <input
                        type="text"
                        value={statusReason}
                        onChange={(e) => setStatusReason(e.target.value)}
                        placeholder={isEn ? "e.g. All documents verified and compliant." : "مثال: تم مراجعة جميع المستندات واعتمادها"}
                        className="mt-2 w-full rounded-xl border border-secondary-200 bg-white px-4 py-3 text-sm text-secondary-900 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 focus:outline-none dark:border-app-border-strong dark:bg-app-subtle dark:text-app-text"
                      />
                    </div>
                  </div>
                </div>
              )}

              {selectedTab === "profile" && (
                <div className="space-y-6">
                  <div className="nl-card min-w-0 p-4 sm:p-6">
                    <h4 className="text-base font-bold text-secondary-900 dark:text-app-text mb-6">
                      {t("admin.customers.contactDetails") || (isEn ? "Company Location & Contacts" : "موقع الشركة وجهات الاتصال")}
                    </h4>
                    
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                      <div className="flex items-start gap-4 p-4 rounded-xl bg-secondary-50 dark:bg-app-subtle/40 border border-secondary-100 dark:border-app-border-strong">
                        <Mail className="h-6 w-6 text-primary-500 mt-0.5" />
                        <div>
                          <span className="text-xs font-bold text-secondary-500 uppercase">{isEn ? "Primary Email" : "البريد الإلكتروني الأساسي"}</span>
                          <p className="mt-1 text-sm font-semibold text-secondary-900 dark:text-app-text">{data.customer.contactEmail}</p>
                        </div>
                      </div>
                      <div className="flex items-start gap-4 p-4 rounded-xl bg-secondary-50 dark:bg-app-subtle/40 border border-secondary-100 dark:border-app-border-strong">
                        <Phone className="h-6 w-6 text-primary-500 mt-0.5" />
                        <div>
                          <span className="text-xs font-bold text-secondary-500 uppercase">{isEn ? "Contact Phone" : "رقم الهاتف"}</span>
                          <p className="mt-1 text-sm font-semibold text-secondary-900 dark:text-app-text" dir="ltr">{data.customer.contactPhone}</p>
                        </div>
                      </div>
                      <div className="flex items-start gap-4 p-4 rounded-xl bg-secondary-50 dark:bg-app-subtle/40 border border-secondary-100 dark:border-app-border-strong sm:col-span-2">
                        <MapPin className="h-6 w-6 text-primary-500 mt-0.5" />
                        <div>
                          <span className="text-xs font-bold text-secondary-500 uppercase">{isEn ? "Address & Location" : "العنوان والموقع"}</span>
                          <p className="mt-1 text-sm font-semibold text-secondary-900 dark:text-app-text">
                            {data.customer.address || "N/A"}, {data.customer.city || "N/A"} - {data.customer.country || "N/A"}
                          </p>
                        </div>
                      </div>
                    </div>
                    
                    <div className="mt-8">
                      <h5 className="text-sm font-bold text-secondary-900 dark:text-app-text mb-4 flex items-center gap-2">
                        <Users className="h-4 w-4" />
                        {t("admin.customers.teamMembers") || (isEn ? "Team Members" : "أعضاء فريق العمل")}
                      </h5>
                      <div className="space-y-3">
                        {data.users.length === 0 ? (
                          <p className="text-sm text-secondary-500 bg-secondary-50 p-4 rounded-xl dark:bg-app-subtle/40">No team members registered yet.</p>
                        ) : (
                          data.users.map((user) => (
                            <div
                              key={user.id}
                              className="flex items-center justify-between rounded-xl border border-secondary-100 p-4 dark:border-app-border-strong"
                            >
                              <div className="flex items-center gap-4">
                                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary-100 font-bold text-secondary-600 dark:bg-app-subtle dark:text-app-text-secondary">
                                  {user.name?.charAt(0) || user.email.charAt(0).toUpperCase()}
                                </div>
                                <div>
                                  <p className="text-sm font-bold text-secondary-900 dark:text-app-text">
                                    {user.name || "Unnamed User"}
                                  </p>
                                  <p className="text-xs text-secondary-500">{user.email}</p>
                                </div>
                              </div>
                              <span className="rounded-lg bg-secondary-100 px-3 py-1.5 text-xs font-bold text-secondary-600 dark:bg-app-subtle dark:text-app-text-secondary">
                                {user.role}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
              {canViewInvoices && selectedTab === "invoices" && (
                <CustomerInvoicesTab
                  customerId={data.customer.id}
                  customerName={data.customer.companyName}
                />
              )}
              {canViewStatement && selectedTab === "statements" && (
                <CustomerStatementTab
                  customerId={data.customer.id}
                  customerName={data.customer.companyName}
                  customerEmail={data.customer.contactEmail}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      <LiveDocumentViewerModal
        isOpen={!!previewDoc}
        onClose={() => setPreviewDoc(null)}
        fileUrl={previewDoc?.fileUrl || ""}
        fileName={previewDoc?.fileName || ""}
        mimeType={previewDoc?.mimeType || ""}
      />

      {reviewDocTarget && (
        <DocumentReviewModal
          document={reviewDocTarget}
          onClose={() => setReviewDocTarget(null)}
          onSuccess={handleReviewSuccess}
        />
      )}

      {data?.customer && (
        <CustomerDealingStatementModal
          isOpen={dealingStatementOpen}
          onClose={() => setDealingStatementOpen(false)}
          ar={!isEn}
          customer={data.customer}
          documents={data.documents || []}
        />
      )}
    </div>
  )
}
