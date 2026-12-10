"use client"

import { useLocale } from "next-intl"
import { ThemeModeSelect } from "@/components/layout/ThemeModeSelect"
import { CompanyStatusBadge } from "./CompanyStatusBadge"
import { usePortal } from "./PortalContext"
import { NotificationBellPopover } from "./NotificationBellPopover"
import { AccountDropdown } from "./header/AccountDropdown"
import { LiveIndicator } from "./header/LiveIndicator"
import { ChatLink } from "@/components/chat/ChatLink"
import { InternalLanguageSelect } from "@/components/internal-brand/InternalLanguageSelect"

interface PortalHeaderProps {
  title?: string
  subtitle?: string
}

export function PortalHeader({ title, subtitle }: PortalHeaderProps) {
  const locale = useLocale()
  const { customer } = usePortal()

  return (
    <header className="nl-topbar sticky top-0 z-30 flex min-h-16 flex-wrap items-center justify-between gap-2 border-b px-3 py-2 sm:px-6">
      <div className="flex min-w-0 flex-[1_1_9rem] items-center gap-3">
        <div className="min-w-0">
          <h1 className="text-sm font-bold text-slate-900 dark:text-app-text sm:text-lg truncate flex items-center gap-2">
            <span className="min-w-0 truncate">{title || (customer ? customer.companyName : "Client Portal")}</span>
            {customer && <CompanyStatusBadge status={customer.accountStatus} />}
          </h1>
          {subtitle && (
            <p className="hidden sm:block text-xs text-secondary-500 dark:text-app-text-secondary line-clamp-1">{subtitle}</p>
          )}
        </div>
      </div>

      <div className="flex max-w-full flex-wrap items-center gap-1.5 sm:gap-3">
        <InternalLanguageSelect />

        {/* Notifications Popover */}
        <ChatLink portal />
        <NotificationBellPopover />
        <LiveIndicator />

        <ThemeModeSelect />

        <AccountDropdown />
      </div>
    </header>
  )
}
