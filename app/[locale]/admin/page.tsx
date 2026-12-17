"use client"
import {DriveStatusCard} from "@/components/admin/drive/DriveStatusCard"
import { ExternalQuotationsCard } from "@/components/admin/quotes/ExternalQuotations"
import {canDrive} from "@/lib/drive/permissions"

import { useState } from "react"
import { useTranslations, useLocale } from "next-intl"
import { ArrowUpRight, Bell, DatabaseBackup, FileCheck2, FileSpreadsheet, FolderOpen, History, LayoutDashboard, Mail, MessageSquare, PackageSearch, Receipt, Settings2, Shield, UsersRound, type LucideIcon } from "lucide-react"
import { useWorkspaceCounts } from "@/components/admin/WorkspaceActivity"
import { AdminHeader } from "@/components/admin/AdminHeader"
import { AdminOverviewDashboard } from "@/components/admin/overview/AdminOverviewDashboard"
import { AdminAnalyticsOverview } from "@/components/admin/analytics/AdminAnalyticsOverview"
import { CustomerOverviewTable } from "@/components/admin/customers/CustomerOverviewTable"
import { cn } from "@/lib/utils"
import { Link } from "@/navigation"
import { useAdminNavPermissions, useAdminRole, useCanAccessAccounts, useCanManageAdminBackups, useCanMarkReadyForAccounts, useCanViewShipmentData, useSimpleAdminExperience } from "@/components/admin/AdminExperienceContext"

type WorkspaceAction = {
  href: string
  title: string
  detail?: string
  icon: LucideIcon
  group: "daily" | "management"
  tone: "sky" | "violet" | "emerald" | "amber" | "blue" | "rose"
}

const workspaceToneStyles = {
  sky: "bg-sky-50 text-sky-700 ring-sky-100 group-hover:bg-sky-100 dark:bg-sky-950/50 dark:text-sky-300 dark:ring-sky-900/70 dark:group-hover:bg-sky-900/70",
  violet: "bg-violet-50 text-violet-700 ring-violet-100 group-hover:bg-violet-100 dark:bg-violet-950/50 dark:text-violet-300 dark:ring-violet-900/70 dark:group-hover:bg-violet-900/70",
  emerald: "bg-emerald-50 text-emerald-700 ring-emerald-100 group-hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-900/70 dark:group-hover:bg-emerald-900/70",
  amber: "bg-amber-50 text-amber-700 ring-amber-100 group-hover:bg-amber-100 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-900/70 dark:group-hover:bg-amber-900/70",
  blue: "bg-blue-50 text-blue-700 ring-blue-100 group-hover:bg-blue-100 dark:bg-blue-950/50 dark:text-blue-300 dark:ring-blue-900/70 dark:group-hover:bg-blue-900/70",
  rose: "bg-rose-50 text-rose-700 ring-rose-100 group-hover:bg-rose-100 dark:bg-rose-950/50 dark:text-rose-300 dark:ring-rose-900/70 dark:group-hover:bg-rose-900/70",
} as const

export default function AdminDashboardPage() {
  const counts = useWorkspaceCounts()
  const t = useTranslations()
  const locale = useLocale()
  const isAr = locale === "ar"
  const simpleView = useSimpleAdminExperience()
  const role = useAdminRole()
  const navPerms = useAdminNavPermissions()
  const canReplyExternalQuotes = !navPerms.readOnly && (role === "super_admin" || navPerms.canReplyExternalQuotes === true)
  const canManageBackups = useCanManageAdminBackups()

  const canViewShipmentData = useCanViewShipmentData()
  const canAccessAccounts = useCanAccessAccounts()
  const canMarkReadyForAccounts = useCanMarkReadyForAccounts()
  const shipmentTitle = isAr ? "بيانات الشحنات" : "Shipment data"
  const shipmentHref = "/admin/coming-soon/shipments"

  const [activeTab, setActiveTab] = useState<"overview" | "compliance">("overview")

  if (simpleView) {
    const isAdmin = role === "super_admin"
    const isAccountsOnly = !isAdmin && navPerms.staffCategory === "accounts"
    const isOperations = !isAdmin && navPerms.staffCategory === "operations"
    const isCategorized = isOperations || isAccountsOnly
    const canSeeDocs = isAdmin || navPerms.canReviewDocuments === true
    const canSeeCustomers = isAdmin || navPerms.canManageCustomers === true || navPerms.canReviewDocuments === true || navPerms.viewCustomerStatements === true || !isCategorized
    const canSeeInvoices = isAdmin || canAccessAccounts || navPerms.createInvoice === true || navPerms.viewCustomerStatements === true
    const canSeeRequests = isAdmin || !isAccountsOnly
    const canSeeQuotes = isAdmin || !isAccountsOnly

    const actions: WorkspaceAction[] = [
      ...(canReplyExternalQuotes ? [{ href: "/admin/external-quotations", title: isAr ? "عروض الأسعار الخارجية" : "External Quotations", icon: FileSpreadsheet, group: "daily" as const, tone: "amber" as const }] : []),
      ...(canDrive({ role, staffPermissions: navPerms }, "access") ? [{
        href: "/admin/drive",
        title: isAr ? "ملفات الشركة — نايل لينك لوجستكس" : "NileLink Logistics Drive",
        detail: isAr ? "رفع وتنظيم ومشاركة ملفات الشركة بأمان." : "Upload, organize and securely share company files.",
        icon: FolderOpen,
        group: "daily" as const,
        tone: "sky" as const,
      }] : []),
      ...((canAccessAccounts || canSeeCustomers) ? [{ href: canSeeCustomers ? "/admin/customers" : "/admin/shipment-invoices", title: canAccessAccounts && canSeeCustomers ? (isAr ? "الحسابات والشركات" : "Accounts & Companies") : canAccessAccounts ? (isAr ? "الحسابات" : "Accounts") : (isAr ? "حسابات الشركات" : "Company Accounts"), detail: canAccessAccounts ? (isAr ? "حسابات الشركات وتكاليف الشحنات ومسودات الفواتير" : "Company accounts, shipment costs, and invoice drafts") : (isAr ? "ابحث عن حسابات العملاء والشركات" : "Find customer and company accounts"), icon: UsersRound, group: "daily" as const, tone: "emerald" as const }] : []),
      ...((canAccessAccounts || canMarkReadyForAccounts) ? [{ href: "/admin/accounts-ready", title: isAccountsOnly ? (isAr ? "طلبات التحويل" : "Transfer requests") : (isAr ? "طلبات الموظفين" : "Staff requests"), detail: isAr ? "متابعة واعتماد طلبات التحويل والحذف بين الأقسام" : "Review and approve staff transfer & deletion requests", icon: FileCheck2, group: "daily" as const, tone: "amber" as const }] : []),
      ...(canViewShipmentData ? [{ href: shipmentHref, title: shipmentTitle, detail: isAr ? "إدارة ومتابعة بيانات الشحنات" : "Manage and track shipment records", icon: PackageSearch, group: "daily" as const, tone: "sky" as const }] : []),
      ...(canViewShipmentData ? [{ href: "/admin/shipment-registry", title: isAr ? "سجل الشحنة" : "Shipment Registry", detail: isAr ? "كارت مستقل لكل شحنة مع بحث بالعميل وبيانات صاحب الشركة وكل الحركات" : "Per-shipment card registry with client search, owner details & full activity log", icon: History, group: "daily" as const, tone: "emerald" as const }] : []),
      { href: "/admin/chat", title: isAr ? "الشات" : "Chat", detail: isAr ? "تابع رسائلك مع الفريق والعملاء" : "Catch up with staff and customer conversations", icon: MessageSquare, group: "daily", tone: "violet" },
      ...(canSeeRequests ? [{ href: "/admin/requests", title: isAr ? "الطلبات" : "Requests", detail: isAr ? "افتح طلبات الخدمة وتابع حالتها" : "Open service requests and follow their status", icon: PackageSearch, group: "daily" as const, tone: "sky" as const }] : []),
      ...(isAdmin || !isCategorized ? [{ href: "/admin/mailbox", title: isAr ? "البريد الإلكتروني" : "Email", detail: isAr ? "راجع أحدث رسائل العمل" : "Review your latest work email", icon: Mail, group: "daily" as const, tone: "blue" as const }] : []),
      ...(isAdmin || !isCategorized ? [{ href: "/admin/activity", title: isAr ? "سجل الحركات" : "Activity log", detail: isAr ? "راجع آخر أنشطة العملاء والفريق" : "Review recent customer and team activity", icon: History, group: "daily" as const, tone: "amber" as const }] : []),
      ...(canSeeDocs ? [{ href: "/admin/documents/review", title: isAr ? "مراجعة المستندات" : "Document review", detail: isAr ? "راجع مستندات العملاء وطلبات التحقق" : "Review customer documents and verification requests", icon: FileCheck2, group: "daily" as const, tone: "sky" as const }] : []),
      ...(canSeeQuotes ? [{ href: "/admin/quotes", title: isAr ? "عروض الأسعار" : "Quotations", detail: isAr ? "تابع عروض الأسعار وحالاتها" : "Review quotations and their status", icon: FileSpreadsheet, group: "management" as const, tone: "violet" as const }] : []),
      ...(canSeeInvoices ? [{ href: "/admin/invoices", title: isAr ? "الفواتير والمدفوعات" : "Invoices & Billing", detail: isAr ? "تابع الفواتير والتحصيلات" : "Manage invoices, payments, and balances", icon: Receipt, group: "management" as const, tone: "emerald" as const }] : []),
      { href: "/admin/notifications", title: isAr ? "مركز الإشعارات" : "Notification center", detail: isAr ? "تابع التنبيهات ومواعيد انتهاء المستندات" : "Track alerts and document expiry dates", icon: Bell, group: "management", tone: "rose" },
      ...(isAdmin ? [{ href: "/admin/staff", title: isAr ? "الموظفون والصلاحيات" : "Staff & Permissions", detail: isAr ? "إدارة حسابات الفريق وصلاحياته" : "Manage team accounts and permissions", icon: UsersRound, group: "management" as const, tone: "blue" as const }] : []),
      ...(isAdmin ? [{ href: "/admin/settings", title: isAr ? "إعدادات النظام" : "System settings", detail: isAr ? "إدارة أنواع المستندات وإعدادات التشغيل" : "Manage document types and operational settings", icon: Settings2, group: "management" as const, tone: "amber" as const }] : []),
      ...(canManageBackups ? [{ href: "/admin/system/backups", title: isAr ? "النسخ الاحتياطية" : "System backups", detail: isAr ? "راجع النسخ الاحتياطية وحالة الحماية" : "Review backups and protection status", icon: DatabaseBackup, group: "management" as const, tone: "sky" as const }] : []),
      ...(canManageBackups ? [{ href: "/admin/system/guardian", title: isAr ? "مراقبة الأنظمة" : "System Guardian", detail: isAr ? "حالة خدمات السيرفر، النسخ المؤكدة، الشبكة والأعطال" : "Server services, verified backups, network & incidents", icon: Shield, group: "management" as const, tone: "emerald" as const }] : []),
    ]
    const sections = [
      { id: "daily", title: isAr ? "العمل اليومي" : "Daily work" },
      { id: "management", title: isAr ? "الإدارة والماليات" : "Management & finance" },
    ] as const
    const indicatorRoutes = ["/admin/requests", "/admin/documents/review", "/admin/chat"]
    const indicators = actions.filter(action => indicatorRoutes.includes(action.href))
    if (canAccessAccounts) {
      indicators.push({
        href: "/admin/shipment-invoices",
        title: isAr ? "فواتير الشحنات" : "Shipment invoices",
        icon: Receipt,
        group: "daily",
        tone: "emerald",
      })
    }

    return <div className="flex min-h-screen flex-col">
      <AdminHeader title={isAr ? "مساحة العمل" : "Workspace"} />
      <div className="mx-auto w-full max-w-[var(--nl-grid-content-max)] space-y-6 p-4 sm:p-6 lg:p-8" dir={isAr ? "rtl" : "ltr"}>
        <section aria-label={isAr ? "تحديثات مساحة العمل" : "Workspace updates"} className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {indicators.map(({ href, title, icon: Icon }) => {
            const count = counts[href.replace("/admin/", "")]
            return <Link key={href} href={href} className="nl-card flex min-w-0 flex-col items-start gap-2 p-4 hover:border-[var(--nl-accent)]">
              <Icon aria-hidden="true" className="size-4 text-[var(--nl-accent)]" />
              <span className="text-sm font-semibold">{title}</span>
              <bdi className="text-2xl font-bold tabular-nums">{count ?? "—"}</bdi>
              <span className="text-xs text-[var(--nl-text-muted)]">{isAr ? "تحديثات جديدة" : "New updates"}</span>
            </Link>
          })}
        </section>
        {sections.map(section => {
          const sectionActions = actions.filter(action => action.group === section.id)
          const newCount = sectionActions.reduce((sum, action) => sum + (counts[action.href.replace("/admin/", "")] || 0), 0)
          if (!sectionActions.length) return null
          return <section key={section.id} className="space-y-4">
            <div className="flex items-end justify-between gap-4">
              <h2 className="text-base font-bold text-[var(--nl-text)]">{section.title}</h2>
              {newCount > 0 && <span className="rounded-full bg-blue-700 px-3 py-1 text-xs font-bold text-white" aria-live="polite">{isAr ? "جديد" : "New"}: {newCount > 99 ? "99+" : newCount}</span>}
            </div>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {sectionActions.map(action => {
                if(action.href === "/admin/drive") return <DriveStatusCard key={action.href}/>
                if(action.href === "/admin/external-quotations") return <ExternalQuotationsCard key={action.href}/>
                const Icon = action.icon
                const count = counts[action.href.replace("/admin/", "")] || 0
                return <Link key={action.href} href={action.href} className="nl-card group flex min-h-32 min-w-0 flex-col justify-between p-4 transition-colors hover:border-[var(--nl-accent)]">
                  <div className="flex items-start justify-between gap-3"><span aria-hidden="true" className={cn("grid h-12 w-12 shrink-0 place-items-center rounded-2xl ring-1 transition-colors", workspaceToneStyles[action.tone])}><Icon className="h-5 w-5" /></span>{count > 0 && <span className="ms-auto rounded-full bg-blue-700 px-2 py-0.5 text-xs font-bold text-white" aria-label={`${count} ${isAr ? "جديد" : "new updates"}`}>{count > 99 ? "99+" : count}</span>}<ArrowUpRight className="mt-1 h-4 w-4 shrink-0 text-slate-300 transition duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary-600 rtl:rotate-[-90deg] dark:text-app-text-tertiary" /></div>
                  <span className="mt-6 block"><span className="block text-sm font-bold text-slate-900 transition-colors group-hover:text-primary-700 dark:text-app-text dark:group-hover:text-primary-300">{action.title}</span>{action.detail && <span className="mt-1.5 block text-xs leading-5 text-slate-500 dark:text-app-text-secondary">{action.detail}</span>}</span>
                </Link>
              })}
            </div>
          </section>
        })}
      </div>
    </div>
  }

  return (
    <div className="flex flex-col">
      <AdminHeader
        title={isAr ? "لوحة التحكم والنظرة العامة" : "Admin Overview & Operations"}
        subtitle={
          isAr
            ? "المراقبة التشغيلية الحية، خوادم البريد، النسخ الاحتياطي، وفريق العمل"
            : "Central operational health, email server, backups, staff and recent audit events"
        }
      />

      <div className="mx-auto w-full max-w-[var(--nl-grid-content-max)] space-y-6 p-4 sm:p-8">
        {canDrive({role,staffPermissions:navPerms},"access") && <div className="max-w-sm"><DriveStatusCard/></div>}
        {canReplyExternalQuotes && <div className="max-w-sm"><ExternalQuotationsCard /></div>}
        {canAccessAccounts && <Link href="/admin/shipment-invoices" className="nl-card flex max-w-sm items-center gap-3 p-5 font-bold hover:border-[var(--nl-accent)]">
          <Receipt className="h-5 w-5 text-emerald-600" />{isAr ? "الحسابات" : "Accounts"}<ArrowUpRight className="ms-auto h-4 w-4" />
        </Link>}
        {(canAccessAccounts || canMarkReadyForAccounts) && <Link href="/admin/accounts-ready" className="nl-card flex max-w-sm items-center gap-3 p-5 font-bold hover:border-[var(--nl-accent)]">
          <FileCheck2 className="h-5 w-5 text-amber-600" />{isAr ? "طلبات الموظفين" : "Staff requests"}<ArrowUpRight className="ms-auto h-4 w-4" />
        </Link>}
        {canViewShipmentData && (
          <Link href={shipmentHref} className="nl-card flex max-w-sm items-center gap-3 p-5 font-bold hover:border-[var(--nl-accent)]">
            <PackageSearch className="h-5 w-5 text-primary-600" />
            {shipmentTitle}
            <ArrowUpRight className="ms-auto h-4 w-4" />
          </Link>
        )}
        {/* View Switcher Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-secondary-200 pb-3 dark:border-app-border-strong">
          <button
            type="button"
            onClick={() => setActiveTab("overview")}
            aria-pressed={activeTab === "overview"}
            className={cn(
              "inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all shadow-xs",
              activeTab === "overview"
                ? "bg-primary-600 text-white shadow-sm"
                : "bg-white text-secondary-600 hover:bg-secondary-100 hover:text-secondary-900 dark:bg-app-card dark:text-app-text-secondary dark:hover:bg-app-subtle dark:hover:text-white"
            )}
          >
            <LayoutDashboard className="h-4 w-4" />
            <span>{isAr ? "نظرة عامة على المنظومة" : "System Overview"}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("compliance")}
            aria-pressed={activeTab === "compliance"}
            className={cn(
              "inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-all shadow-xs",
              activeTab === "compliance"
                ? "bg-primary-600 text-white shadow-sm"
                : "bg-white text-secondary-600 hover:bg-secondary-100 hover:text-secondary-900 dark:bg-app-card dark:text-app-text-secondary dark:hover:bg-app-subtle dark:hover:text-white"
            )}
          >
            <FileSpreadsheet className="h-4 w-4" />
            <span>{isAr ? "امتثال المستندات والعملاء" : "Compliance & Accounts"}</span>
          </button>
        </div>

        {/* Tab Content */}
        {activeTab === "overview" ? (
          <AdminOverviewDashboard />
        ) : (
          <div className="space-y-6 animate-in fade-in-50 duration-200">
            {/* Executive KPIs & Fast Actions */}
            <AdminAnalyticsOverview />

            {/* Customer Accounts Quick Overview */}
            <div className="pt-2">
              <div className="mb-4">
                <h3 className="text-base font-bold text-secondary-900 dark:text-app-text">
                  {t("admin.customerTable.title") || "Customer Accounts Overview"}
                </h3>
              </div>
              <CustomerOverviewTable />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
