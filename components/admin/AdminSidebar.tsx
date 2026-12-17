"use client"
import {canDrive} from "@/lib/drive/permissions"

import { useTranslations, useLocale } from "next-intl"
import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import {
  FolderOpen,
  LayoutDashboard,
  FileCheck,
  Users,
  Bell,
  LogOut,
  Activity,
  Ship,
  FileCheck2,
  Receipt,
  Warehouse,
  Truck,
  FileSpreadsheet,
  Layers,
  DatabaseBackup,
  Mail,
  History,
  MessageSquare,
  LockKeyhole,
  LockKeyholeOpen,
  Menu,
  Shield,
  UserCog,
} from "lucide-react"
import Image from "next/image"
import { NileLinkBrandLockup } from "@/components/internal-brand/NileLinkBrandLockup"
import { Link, usePathname, useRouter } from "@/navigation"
import { isInternalRouteActive } from "@/components/internal-brand/navigation-state"
import { cn } from "@/lib/utils"
import { MailboxUnreadBadge } from "./mailbox/MailboxUnreadBadge"
import { useWorkspaceCounts } from "./WorkspaceActivity"
import type { AdminNavPermissions } from "./AdminExperienceContext"

const desktopQuery = "(min-width: 48rem)"

function subscribeToDesktop(onChange: () => void) {
  const query = window.matchMedia(desktopQuery)
  query.addEventListener("change", onChange)
  return () => query.removeEventListener("change", onChange)
}

export function AdminSidebar({ role = "staff", permissions = {}, canManageBackups = false, canViewShipmentData = false, canAccessAccounts = false, canMarkReadyForAccounts = false, userId }: { role?: string; permissions?: AdminNavPermissions; canManageBackups?: boolean; canViewShipmentData?: boolean; canAccessAccounts?: boolean; canMarkReadyForAccounts?: boolean; userId?: string }) {
  const counts=useWorkspaceCounts()
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [mode, setMode] = useState<"auto" | "open" | "closed">("auto")
  const [mobileExpanded, setMobileExpanded] = useState(false)
  const mobileToggle = useRef<HTMLButtonElement>(null)
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const cancelCollapse = () => {
    if (hoverTimerRef.current === null) return
    clearTimeout(hoverTimerRef.current)
    hoverTimerRef.current = null
  }
  const scheduleCollapse = () => {
    cancelCollapse()
    hoverTimerRef.current = setTimeout(() => {
      setHovered(false)
      hoverTimerRef.current = null
    }, 160)
  }
  useEffect(() => () => { if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current) }, [])
  const desktop = useSyncExternalStore(subscribeToDesktop, () => window.matchMedia(desktopQuery).matches, () => false)
  const expanded = desktop ? mode === "open" || (mode === "auto" && (hovered || focused)) : mobileExpanded
  const storageKey = `nilelink:admin-sidebar-lock:${userId || "default"}`
  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey)
      setMode(saved === "open" || saved === "closed" ? saved : "auto")
    } catch { setMode("auto") }
  }, [storageKey])
  const changeMode = (next: "auto" | "open" | "closed") => {
    setMode(next)
    try { localStorage.setItem(storageKey, next) } catch { /* The controls still work when storage is unavailable. */ }
  }
  const t = useTranslations()
  const locale = useLocale()
  const pathname = usePathname()
  const router = useRouter()
  const isAr = locale === "ar"

  const isAdmin = role === "super_admin"
  const category = permissions.staffCategory
  const isAccountsOnly = !isAdmin && category === "accounts"
  const isOperations = !isAdmin && category === "operations"
  const isCategorized = isOperations || isAccountsOnly
  const canSeeDocs = isAdmin || permissions.canReviewDocuments === true
  const canSeeCustomers = isAdmin || permissions.canManageCustomers === true || permissions.canReviewDocuments === true || permissions.viewCustomerStatements === true || !isCategorized
  const canSeeInvoices = isAdmin || canAccessAccounts || permissions.createInvoice === true || permissions.viewCustomerStatements === true
  const canSeeRequests = isAdmin || !isAccountsOnly
  const canSeeQuotes = isAdmin || !isAccountsOnly

  const coreNavItems = [
    ...(canDrive({role,staffPermissions:permissions},"access") ? [{href:"/admin/drive", label:isAr?"ملفات الشركة — نايل لينك لوجستكس":"NileLink Logistics Drive",icon:FolderOpen}] : []),
    {
      href: "/admin",
      label: isAr ? "نظرة عامة" : "Overview",
      icon: LayoutDashboard,
    },
    ...(canViewShipmentData ? [{ href: "/admin/coming-soon/shipments", label: isAr ? "بيانات الشحنات" : "Shipment data", icon: Ship }] : []),
    ...(canViewShipmentData ? [{ href: "/admin/shipment-registry", label: isAr ? "سجل الشحنة" : "Shipment Registry", icon: History }] : []),
    ...((canAccessAccounts || canSeeCustomers) ? [{
      href: canSeeCustomers ? "/admin/customers" : "/admin/shipment-invoices",
      label: canAccessAccounts && canSeeCustomers
        ? (isAr ? "الحسابات والشركات" : "Accounts & Companies")
        : canAccessAccounts
          ? (isAr ? "الحسابات" : "Accounts")
          : (t("admin.sidebar.customers") || "Customer Accounts"),
      icon: canAccessAccounts && !canSeeCustomers ? Receipt : Users,
    }] : []),
    ...((canAccessAccounts || canMarkReadyForAccounts) ? [{ href: "/admin/accounts-ready", label: isAccountsOnly ? (isAr ? "طلبات التحويل" : "Transfer requests") : (isAr ? "طلبات الموظفين" : "Staff requests"), icon: FileCheck2 }] : []),
    ...(isAdmin || !isCategorized ? [{ href: "/admin/activity", label: isAr ? "سجل الحركات" : "Activity log", icon: History }] : []),
    { href: "/admin/chat", label: isAr ? "الشات" : "Chat", icon: MessageSquare },
    ...(canSeeDocs ? [{
      href: "/admin/documents/review",
      label: t("admin.sidebar.reviewQueue") || "Document Review Queue",
      icon: FileCheck,
    }] : []),
    ...(canSeeRequests ? [{
      href: "/admin/requests",
      label: t("admin.sidebar.requests") || "Service Requests",
      icon: Layers,
    }] : []),
    ...(canSeeQuotes ? [{
      href: "/admin/quotes",
      label: isAr ? "عروض الأسعار" : "Quotations",
      icon: FileSpreadsheet,
    }] : []),
    ...(canSeeQuotes ? [{ href: "/admin/pricing", label: isAr ? "قواعد التسعير" : "Pricing rules", icon: Receipt }] : []),
    ...(canSeeInvoices ? [{
      href: "/admin/invoices",
      label: isAr ? "إدارة الفواتير والماليات" : "Invoices & Billing",
      icon: Receipt,
    }] : []),
    {
      href: "/admin/notifications",
      label: t("admin.sidebar.notifications") || "Notification Center",
      icon: Bell,
    },
    ...(isAdmin || !isCategorized || pathname === "/admin/mailbox" ? [{
      href: "/admin/mailbox",
      label: isAr ? "البريد الإلكتروني" : "Email",
      icon: Mail,
    }] : []),
    { href: "/admin/my-settings", label: isAr ? "إعداداتي" : "My settings", icon: UserCog },
    ...(isAdmin ? [{
      href: "/admin/staff",
      label: t("admin.sidebar.staff") || "Staff & Permissions",
      icon: Users,
    }] : []),
    ...(isAdmin ? [{
      href: "/admin/settings",
      label: t("admin.sidebar.settings") || "System Settings",
      icon: Activity,
    }] : []),
    ...(canManageBackups
      ? [
          {
            href: "/admin/system/backups",
            label: isAr ? "النسخ الاحتياطي" : "System Backups",
            icon: DatabaseBackup,
          },
          {
            href: "/admin/system/guardian",
            label: isAr ? "مراقبة الأنظمة" : "System Guardian",
            icon: Shield,
          },
        ]
      : []),
  ]

  const upcomingLogisticsModules = [

    {
      href: "/admin/coming-soon/customs",
      label: isAr ? "الإقرارات الجمركية و ACID" : "Customs & ACID Nafeza",
      icon: FileCheck2,
    },
    {
      href: "/admin/coming-soon/warehouses",
      label: isAr ? "المستودعات والساحات" : "Bonded Warehouses",
      icon: Warehouse,
    },
    {
      href: "/admin/coming-soon/fleet",
      label: isAr ? "أسطول النقل البري (GPS)" : "Fleet & Truck Dispatch",
      icon: Truck,
    },
  ]

  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" })
    } finally {
      if (typeof window !== "undefined") {
        window.location.href = "/login"
      } else {
        router.push("/login")
      }
    }
  }

  const collapsed = !expanded
  const floatingExpand = !collapsed && (!desktop || mode === "auto")

  return (
    <div
      className={cn(
        "sticky top-0 z-30 h-dvh shrink-0 transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
        mode === "open" ? "w-16 md:w-64" : "w-16 md:w-[72px]",
        mobileExpanded && "max-md:z-40"
      )}
    >
    <aside
      onKeyDown={event => {
        if (event.key === "Escape" && !desktop && mobileExpanded) {
          setMobileExpanded(false)
          mobileToggle.current?.focus()
        }
      }}
      onPointerEnter={event => {
        if (event.pointerType !== "mouse" || !desktop) return
        cancelCollapse()
        if (!(event.target as Element).closest("[data-sidebar-lock]")) setHovered(true)
      }}
      onPointerOver={event => {
        if (event.pointerType === "mouse" && desktop && !hovered && !(event.target as Element).closest("[data-sidebar-lock]")) setHovered(true)
      }}
      onPointerLeave={event => {
        if (event.pointerType === "mouse" && desktop) scheduleCollapse()
      }}
      onFocusCapture={event => { if (!(event.target as Element).closest("[data-sidebar-lock]")) setFocused((event.target as Element).matches(":focus-visible")) }}
      onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false) }}
      className={cn(
        "nl-sidebar admin-sidebar absolute inset-y-0 start-0 z-30 flex h-dvh max-w-[calc(100vw-2rem)] shrink-0 flex-col overflow-x-hidden transition-[width,box-shadow] duration-300 ease-in-out motion-reduce:transition-none",
        collapsed ? "w-16 md:w-[72px]" : "w-56 md:w-64",
        floatingExpand && "shadow-2xl shadow-black/25"
      )}
    >
      {/* Brand Header */}
      <div className="nl-sidebar-heading flex h-16 shrink-0 items-center overflow-hidden border-b px-3.5 md:px-4" dir="ltr">
        <NileLinkBrandLockup tone="on-dark" size="sm" wordmarkHidden={collapsed} />
      </div>

      <div data-sidebar-lock className={cn("nl-sidebar-heading flex shrink-0 items-center border-b py-1.5 transition-[padding] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]", collapsed ? "justify-center px-1" : "justify-end px-3")}>
        <button
          type="button"
          ref={mobileToggle}
          className="nl-sidebar-control inline-grid min-h-11 min-w-11 place-items-center rounded-lg md:hidden"
          aria-expanded={expanded}
          aria-controls="admin-primary-navigation"
          aria-label={isAr ? (expanded ? "طي القائمة" : "توسيع القائمة") : (expanded ? "Collapse navigation" : "Expand navigation")}
          onClick={() => setMobileExpanded(value => !value)}
        >
          <Menu aria-hidden="true" className="h-4 w-4" />
        </button>
        <button
          type="button"
          aria-pressed={mode !== "auto"}
          aria-label={isAr ? (mode === "auto" ? "تثبيت وضع القائمة الحالي" : "إلغاء التثبيت والفتح تلقائيًا") : (mode === "auto" ? "Lock current sidebar position" : "Unlock automatic sidebar")}
          title={isAr ? (mode === "auto" ? "تثبيت وضع القائمة الحالي" : "إلغاء التثبيت والفتح تلقائيًا") : (mode === "auto" ? "Lock current sidebar position" : "Unlock automatic sidebar")}
          onClick={() => changeMode(mode === "auto" ? (expanded ? "open" : "closed") : "auto")}
          className={cn("nl-sidebar-control hidden rounded-lg p-1.5 md:inline-flex", mode !== "auto" && "bg-[var(--nl-mute)]")}
        >{mode === "auto" ? <LockKeyholeOpen className="h-4 w-4" /> : <LockKeyhole className="h-4 w-4" />}</button>
      </div>

      {/* Navigation Body */}
      <nav onClick={event => {
        if (!desktop && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey && (event.target as Element).closest("a[href], [data-mailbox-folder]")) {
          setMobileExpanded(false)
        }
      }} id="admin-primary-navigation" aria-label={isAr ? "تنقل الإدارة" : "Admin navigation"} className="admin-sidebar-scroll flex-1 space-y-6 overflow-y-auto overflow-x-hidden px-2.5 py-4">
        {/* Core Group */}
        <div>
          <span
            aria-hidden={collapsed}
            className={cn(
              "block overflow-hidden whitespace-nowrap px-3 nl-sidebar-muted text-[10px] font-bold uppercase tracking-wider transition-[opacity,max-height] duration-200 ease-out motion-reduce:transition-none",
              collapsed ? "max-h-0 opacity-0" : "max-h-6 opacity-100 delay-75"
            )}
          >
            {isAr ? "العمليات الأساسية" : "Core Operations"}
          </span>
          <div className="mt-1.5 space-y-1">
            {coreNavItems.map((item) => {
              const isActive = isInternalRouteActive(pathname, item.href, "/admin")

              if (item.href === "/admin/mailbox") return (
                <div key={item.href}>
                  <div data-active={isActive} className="nl-nav-link flex items-center text-xs font-semibold transition-colors">
                  {collapsed ? (
                    <Link href={item.href} title={item.label} aria-label={item.label} aria-current={isActive ? "location" : undefined} className="nl-nav-link flex w-full items-center justify-center py-2">
                      <item.icon className="h-4 w-4 shrink-0" />
                    </Link>
                  ) : <>
                    <Link href={item.href} aria-current={isActive ? "location" : undefined} className="nl-nav-link flex min-w-0 flex-1 items-center gap-3 py-2 ps-3.5 pe-1">
                      <item.icon className="h-4 w-4 shrink-0" /><span className="truncate">{item.label}</span>
                    </Link>
                    <MailboxUnreadBadge ar={isAr} />
                  </>}
                  </div>
                </div>
              )
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={collapsed ? item.label : undefined}
                  aria-label={collapsed ? item.label : undefined}
                  aria-current={isActive ? "location" : undefined}
                  data-active={isActive}
                  className="nl-nav-link relative flex items-center gap-3 px-3.5 py-2 text-xs font-semibold transition-colors"
                >
                  <item.icon className="h-4 w-4 shrink-0" />
                  <span
                    className={cn(
                      "truncate whitespace-nowrap transition-opacity duration-200 ease-out motion-reduce:transition-none",
                      collapsed ? "pointer-events-none w-0 opacity-0" : "opacity-100 delay-75"
                    )}
                  >
                    {item.label}
                  </span>
                  {!collapsed && (counts[item.href.replace("/admin/","")]??0)>0&&<span className="ms-auto inline-flex min-w-5 items-center justify-center rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold text-white transition-all duration-200">{counts[item.href.replace("/admin/","")]>99?"99+":counts[item.href.replace("/admin/","")]}</span>}
                </Link>
              )
            })}
          </div>
        </div>

        {/* Logistics Industry Roadmap Group ("Coming Soon" / "قريباً") */}
        <div>
          <div
            aria-hidden={collapsed}
            className={cn(
              "flex items-center justify-between overflow-hidden whitespace-nowrap px-3 transition-[opacity,max-height] duration-200 ease-out motion-reduce:transition-none",
              collapsed ? "max-h-0 opacity-0" : "max-h-6 opacity-100 delay-75"
            )}
          >
            <span className="text-[10px] font-bold uppercase tracking-wider text-secondary-400 dark:text-app-text-secondary">
              {isAr ? "منظومة الشحن المتكاملة" : "Enterprise Logistics"}
            </span>
            <span className="inline-flex items-center rounded-full bg-purple-50 px-1.5 py-0.2 text-[9px] font-bold text-purple-700 dark:bg-purple-950/60 dark:text-purple-300">
              {isAr ? "قريباً" : "Soon"}
            </span>
          </div>

          <div className="mt-1.5 space-y-1">
            {upcomingLogisticsModules.map((item) => {
              const isActive = pathname === item.href

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={collapsed ? item.label : undefined}
                  aria-label={collapsed ? item.label : undefined}
                  aria-current={isActive ? "page" : undefined}
                  data-active={isActive}
                  className="nl-nav-link group flex items-center justify-between gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <item.icon className="h-4 w-4 shrink-0 text-secondary-400 group-hover:text-purple-600 dark:text-app-text-secondary dark:group-hover:text-purple-400 transition-colors" />
                    <span
                      className={cn(
                        "truncate whitespace-nowrap transition-opacity duration-200 ease-out motion-reduce:transition-none",
                        collapsed ? "pointer-events-none w-0 opacity-0" : "opacity-100 delay-75"
                      )}
                    >
                      {item.label}
                    </span>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 rounded bg-secondary-100 px-1.5 py-0.5 text-[9px] font-bold text-secondary-600 group-hover:bg-purple-100 group-hover:text-purple-700 dark:bg-app-subtle dark:text-app-text-secondary dark:group-hover:bg-purple-950 dark:group-hover:text-purple-300 transition-opacity duration-200",
                      collapsed ? "pointer-events-none w-0 overflow-hidden px-0 opacity-0" : "opacity-100 delay-75"
                    )}
                  >
                    {isAr ? "قريباً" : "Soon"}
                  </span>
                </Link>
              )
            })}
          </div>
        </div>
      </nav>

      {/* Bottom Logout */}
      <div className="nl-sidebar-heading border-t p-2.5">
        <button
          onClick={handleLogout}
          aria-label={collapsed ? (t("common.logout") || "Sign Out") : undefined}
          title={collapsed ? (t("common.logout") || "Sign Out") : undefined}
          className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:text-red-400 dark:hover:bg-red-950/40 dark:hover:text-red-300 transition-colors"
        >
          <LogOut className="h-4 w-4 shrink-0 rtl:rotate-180" />
          <span
            className={cn(
              "truncate whitespace-nowrap transition-opacity duration-200 ease-out motion-reduce:transition-none",
              collapsed ? "pointer-events-none w-0 opacity-0" : "opacity-100 delay-75"
            )}
          >
            {t("common.logout") || "Sign Out"}
          </span>
        </button>
      </div>
    </aside>
    </div>
  )
}
