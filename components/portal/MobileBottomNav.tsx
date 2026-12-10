"use client"

import { useLocale, useTranslations } from "next-intl"
import { LayoutDashboard, FileText, FileCheck, Send, CreditCard, User, ShieldAlert } from "lucide-react"
import { Link, usePathname } from "@/navigation"
import { usePortal } from "./PortalContext"
import { isInternalRouteActive } from "@/components/internal-brand/navigation-state"
import { cn } from "@/lib/utils"

export function MobileBottomNav() {
  const t = useTranslations()
  const ar = useLocale() === "ar"
  const navLabel = ar ? "تنقل بوابة العميل" : "Client portal navigation"
  const pathname = usePathname()
  const { user, documentStats } = usePortal()
  const isUnverified = Boolean(user && !user.emailVerified)

  if (isUnverified) {
    return (
      <nav aria-label={navLabel} className="nl-bottom-nav fixed inset-x-0 bottom-0 z-40 flex justify-center min-h-16 items-center border-t px-2 pb-[env(safe-area-inset-bottom)] md:hidden">
        <Link
          href="/portal/verification"
          className="flex items-center gap-2 rounded-xl bg-rose-500/10 px-4 py-2 text-xs font-bold text-rose-600 dark:text-rose-400"
        >
          <ShieldAlert className="h-4 w-4 animate-pulse" />
          <span>{t("portal.verification.title") || "تفعيل الحساب والأمان (مطلوب)"}</span>
        </Link>
      </nav>
    )
  }

  const links = [
    { href: "/portal", label: t("portal.sidebar.dashboard") || "Dashboard", shortLabel: ar ? "الرئيسية" : "Home", icon: LayoutDashboard },
    {
      href: "/portal/documents",
      label: t("portal.sidebar.documents") || "Documents",
      shortLabel: ar ? "المستندات" : "Docs",
      icon: FileText,
      badge: documentStats && documentStats.expiringDocs > 0 ? documentStats.expiringDocs : null,
    },
    { href: "/portal/requests", label: t("portal.sidebar.requests") || "Requests", shortLabel: ar ? "الطلبات" : "Requests", icon: Send },
    { href: "/portal/quotes", label: t("portal.sidebar.quotes"), shortLabel: ar ? "العروض" : "Quotes", icon: FileCheck },
    { href: "/portal/financials", label: t("portal.sidebar.financials") || "Invoices", shortLabel: ar ? "الفواتير" : "Invoices", icon: CreditCard },
    { href: "/portal/profile", label: t("portal.sidebar.profile") || "Profile", shortLabel: ar ? "الشركة" : "Profile", icon: User },
  ]

  return (
    <nav aria-label={navLabel} className="nl-bottom-nav fixed inset-x-0 bottom-0 z-40 grid grid-cols-6 min-h-16 items-center border-t px-2 pb-[env(safe-area-inset-bottom)] md:hidden">
      {links.map((item) => {
        const isActive = isInternalRouteActive(pathname, item.href, "/portal")

        return (
          <Link
            key={item.href}
            href={item.href}
            aria-label={item.label}
            aria-current={isActive ? "location" : undefined}
            data-active={isActive}
            data-tour={item.href === "/portal" ? "dashboard" : item.href.split("/").pop()}
            className={cn(
              "relative flex min-h-12 min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-0.5 py-1 text-center text-[10px] leading-tight font-medium transition-colors",
              isActive
                ? "text-primary-600 dark:text-primary-400 font-bold"
                : "text-secondary-500 hover:text-secondary-900 dark:text-app-text-secondary dark:hover:text-white"
            )}
          >
            <div className="relative">
              <item.icon className="h-5 w-5" />
              {item.badge && (
                <span className="absolute -top-1 -end-2 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-amber-500 text-[9px] font-bold text-white">
                  {item.badge}
                </span>
              )}
            </div>
            <span>{item.shortLabel}</span>
          </Link>
        )
      })}
    </nav>
  )
}
