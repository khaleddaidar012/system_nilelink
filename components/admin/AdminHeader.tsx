"use client"

import { useState, type ReactNode } from "react"
import { useLocale } from "next-intl"
import { useTheme } from "@/components/layout/ThemeProvider"
import { Moon, Sun, Shield, Bell, History, House, KeyRound } from "lucide-react"
import { Link, usePathname } from "@/navigation"
import { ChatLink } from "@/components/chat/ChatLink"
import { InternalLanguageSelect } from "@/components/internal-brand/InternalLanguageSelect"
import { StaffChangePasswordModal } from "@/components/admin/StaffChangePasswordModal"
import { useAdminNavPermissions, useAdminRole } from "@/components/admin/AdminExperienceContext"

interface AdminHeaderProps {
  title?: ReactNode
  subtitle?: string
}

export function AdminHomeLink() {
  const locale = useLocale()
  const label = locale === "ar" ? "الرجوع للرئيسية" : "Back to workspace"
  return (
    <Link href="/admin" aria-label={label} title={label}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-primary-200 bg-primary-50 px-2.5 py-2 text-xs font-semibold text-primary-700 hover:bg-primary-100 dark:border-primary-900 dark:bg-primary-950/50 dark:text-primary-300">
      <House aria-hidden="true" className="h-4 w-4" />
      <span>{label}</span>
    </Link>
  )
}

export function AdminHeader({ title, subtitle }: AdminHeaderProps) {
  const locale = useLocale()
  const pathname = usePathname()
  const { theme, setTheme } = useTheme()
  const [passwordOpen, setPasswordOpen] = useState(false)
  const adminRole = useAdminRole()
  const adminPerms = useAdminNavPermissions()
  const showActivityIcon = adminRole === "super_admin" || !adminPerms.staffCategory

  return (
    <>
      <header className="nl-topbar sticky top-0 z-30 flex min-h-16 flex-wrap items-center justify-between gap-2 border-b px-3 py-2 sm:px-6">
        <div className="flex min-w-0 flex-[1_1_9rem] items-center gap-2 sm:gap-3">
          <div className="min-w-0">
            <h1 className="break-words text-base font-bold text-secondary-900 sm:text-lg dark:text-white">
              {title || (locale === "ar" ? "لوحة التشغيل" : "Operations Dashboard")}
            </h1>
            {subtitle && (
              <p className="text-xs text-secondary-500 line-clamp-1 dark:text-slate-400">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        <div className="flex max-w-full flex-wrap items-center gap-1.5 sm:gap-3">
          <InternalLanguageSelect />

          {/* Notifications Center Link */}
          <ChatLink />
          {showActivityIcon && <Link href="/admin/activity" aria-label={locale === "ar" ? "سجل الحركات" : "Activity log"} title={locale === "ar" ? "سجل الحركات" : "Activity log"} className="nl-top-control px-2">
            <History className="h-4 w-4" />
          </Link>}
          <Link href="/admin/notifications" aria-label={locale === "ar" ? "الإشعارات" : "Notifications"} className="nl-top-control px-2">
            <Bell aria-hidden="true" className="h-4 w-4" />
          </Link>

          {/* Theme Toggle */}
          <button
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            className="nl-top-control px-2"
            aria-label={locale === "ar" ? "تغيير المظهر" : "Toggle theme"}
          >
            {theme === "dark" ? (
              <Sun className="h-4 w-4 text-amber-400" />
            ) : (
              <Moon className="h-4 w-4 text-secondary-700" />
            )}
          </button>

          {/* Change Password */}
          <button
            type="button"
            onClick={() => setPasswordOpen(true)}
            className="nl-top-control px-2"
            title={locale === "ar" ? "تغيير كلمة المرور" : "Change Password"}
            aria-label={locale === "ar" ? "تغيير كلمة المرور" : "Change Password"}
          >
            <KeyRound className="h-4 w-4" />
          </button>

          {/* Staff Role Badge */}
          <div className="hidden items-center gap-2 rounded-xl border border-primary-500/30 bg-primary-50 px-3 py-1.5 text-xs text-primary-700 shadow-sm sm:flex dark:bg-primary-950/40 dark:text-primary-300">
            <Shield className="h-3.5 w-3.5 text-primary-600 dark:text-primary-400" />
            <span className="font-bold">{locale === "ar" ? "فريق نايل لينك" : "NileLink Staff"}</span>
          </div>
        </div>
      </header>
      {pathname.startsWith("/admin/") && (
        <div className="px-4 pt-4 sm:px-6">
          <AdminHomeLink />
        </div>
      )}
      <StaffChangePasswordModal isOpen={passwordOpen} onClose={() => setPasswordOpen(false)} />
    </>
  )
}
