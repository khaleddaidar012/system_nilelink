"use client"

import { useTranslations } from "next-intl"
import { UploadCloud, ArrowRight } from "lucide-react"
import { Link } from "@/navigation"
import { usePortal } from "./PortalContext"

export function QuickUploadWidget() {
  const t = useTranslations()
  const { loading, customer } = usePortal()

  if (loading) {
    return (
      <div className="h-64 w-full animate-pulse rounded-2xl bg-slate-200/60 dark:bg-app-subtle/60"></div>
    )
  }

  if (customer?.accountStatus === "active") return null

  return (
    <div className="nl-card p-6">
      <div className="flex h-12 w-12 items-center justify-center rounded-[var(--nl-radius-md)] bg-[var(--nl-surface-alt)] text-[var(--nl-accent)]">
        <UploadCloud className="h-6 w-6" />
      </div>
      <h3 className="mt-4 text-base font-bold">
        {t("portal.dashboard.quickUpload") || "Quick Document Upload"}
      </h3>
      <p className="nl-state mt-1 text-sm">
        {t("portal.dashboard.quickUploadDesc") || "Upload your Commercial Register, Tax Card, or licenses in seconds."}
      </p>
      <div className="mt-5">
        <Link href="/portal/documents" className="nl-action inline-flex w-full items-center justify-center gap-2 px-3 text-sm font-semibold">
            <span>{t("portal.dashboard.manageUploadBtn") || "Manage & Upload Documents"}</span>
            <ArrowRight className="ml-1.5 h-4 w-4 rtl:mr-1.5 rtl:ml-0 rtl:rotate-180" />
        </Link>
      </div>
    </div>
  )
}
