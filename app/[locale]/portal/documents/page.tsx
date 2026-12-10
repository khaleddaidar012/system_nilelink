"use client"

import { useState } from "react"
import { useLocale, useTranslations } from "next-intl"
import { UploadCloud, FileText } from "lucide-react"
import { PortalHeader } from "@/components/portal/PortalHeader"
import { MultiFileUploadZone } from "@/components/portal/documents/MultiFileUploadZone"
import { DocumentTable } from "@/components/portal/documents/DocumentTable"
import { usePortal } from "@/components/portal/PortalContext"
import { Button } from "@/components/ui/Button"

export default function PortalDocumentsPage() {
  const t = useTranslations()
  const ar = useLocale() === "ar"
  const { documentStats, refreshData } = usePortal()
  const [showUploadModal, setShowUploadModal] = useState(false)
  const [tableKey, setTableKey] = useState(0)

  const handleUploadDone = () => {
    refreshData()
    setTableKey((k) => k + 1)
  }

  const handleRenew = () => {
    setShowUploadModal(true)
  }

  return (
    <div className="flex flex-col">
      <PortalHeader
        title={t("documents.table.title") || "Corporate Documents Registry"}
        subtitle={t("documents.subtitle") || "Upload and manage up to 20 business certificates, licenses & agreements"}
      />

      <div className="mx-auto w-full max-w-[var(--nl-grid-content-max)] space-y-4 p-4 sm:space-y-6 sm:p-8">
        {/* Top Action Bar */}
        <div className="nl-card flex flex-wrap items-center justify-between gap-3 p-5">
          <div>
            <h2 className="text-base font-bold text-secondary-900 dark:text-app-text">
              {t("documents.table.title") || "Company Documents"}
            </h2>
            <p className="text-xs text-secondary-500">
              {t("documents.registeredCount", {
                count: documentStats?.totalDocs || 0,
                max: documentStats?.maxAllowed || 20,
              }) || `${documentStats?.totalDocs || 0} of ${documentStats?.maxAllowed || 20} documents registered`}
            </p>
          </div>
          <Button
            type="button"
            aria-expanded={showUploadModal}
            aria-controls={showUploadModal ? "company-document-upload" : undefined}
            onClick={() => setShowUploadModal(!showUploadModal)}
            className="bg-primary-600 font-semibold text-white shadow hover:bg-primary-700"
          >
            <UploadCloud className="mr-1.5 h-4 w-4 rtl:mr-0 rtl:ml-1.5" />
            <span>
              {showUploadModal
                ? (t("documents.hideUpload") || "Hide Upload Area")
                : (t("documents.showUpload") || t("documents.upload.title") || "Upload New Documents")}
            </span>
          </Button>
        </div>

        {documentStats && (
          <div className="nl-card flex items-center gap-3 p-4 text-sm">
            <FileText aria-hidden="true" className="h-5 w-5 shrink-0 text-[var(--nl-accent)]" />
            <p>{ar ? "المستندات المعتمدة" : "Approved documents"} <bdi className="font-semibold">{documentStats.approvedDocs}</bdi>
              <span className="mx-2">·</span>
              {ar ? "تحتاج إلى تجديد" : "Need renewal"} <bdi className="font-semibold">{documentStats.expiredDocs + documentStats.expiringDocs}</bdi>
            </p>
          </div>
        )}
        {showUploadModal && (
          <div id="company-document-upload" className="nl-card p-4 sm:p-6">
            <h3 className="mb-4 text-sm font-bold text-secondary-900 dark:text-app-text">
              {t("documents.upload.title") || "Upload Corporate Documents (Up to 20 Files)"}
            </h3>
            <MultiFileUploadZone
              currentCount={documentStats?.totalDocs || 0}
              maxAllowed={documentStats?.maxAllowed || 20}
              onUploadComplete={handleUploadDone}
            />
          </div>
        )}

        {/* Master Documents Data Table */}
        <DocumentTable key={tableKey} onRenewClick={handleRenew} />
      </div>
    </div>
  )
}
