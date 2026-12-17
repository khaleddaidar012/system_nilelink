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
import { SystemPageNavBar } from "@/components/shared/SystemPageNavBar"

interface PortalHeaderProps {
  title?: string
  subtitle?: string
}

export function PortalHeader({ title, subtitle }: PortalHeaderProps) {
  const locale = useLocale()
  const { customer } = usePortal()

  return (
    <>
      <header className="nl-topbar sticky top-0 z-30 flex min-h-16 flex-col items-stretch justify-between gap-2 border-b px-3 py-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:px-6">
      <div className="flex min-w-0 items-center gap-3 sm:flex-[1_1_12rem]">
        <div className="min-w-0 flex-1">
          <h1 className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-bold text-[var(--nl-text)] sm:text-lg">
            <span className="min-w-0 truncate">{title || (customer ? customer.companyName : "Client Portal")}</span>
            {customer && <CompanyStatusBadge status={customer.accountStatus} />}
          </h1>
          {subtitle && (
            <p className="hidden sm:block text-xs text-[var(--nl-text-muted)] line-clamp-1">{subtitle}</p>
          )}
        </div>
      </div>

      <div className="flex max-w-full flex-wrap items-center justify-between gap-1.5 sm:justify-end sm:gap-2.5">
        <InternalLanguageSelect />

        {/* Notifications Popover */}
        <ChatLink portal />
        <NotificationBellPopover />
        <LiveIndicator />

        <ThemeModeSelect />

        <AccountDropdown />
      </div>
      </header>
      <SystemPageNavBar />
    </>
  )
}
