"use client"

import { usePortalLiveRefresh } from "@/hooks/useLiveUpdates"
import { useState, useEffect, useCallback, useRef } from "react"
import { useLocale, useTranslations } from "next-intl"
import { Search, Download, Eye, RefreshCw, FileText, AlertCircle } from "lucide-react"
import { ExpiryStatusBadge } from "@/components/shared/ExpiryStatusBadge"
import { Button } from "@/components/ui/Button"

import { LiveDocumentViewerModal } from "@/components/shared/LiveDocumentViewerModal"
import { RejectionReasonModal } from "./RejectionReasonModal"

export interface CustomerDocumentItem {
  id: string
  title: string
  category: string
  fileName: string
  fileUrl: string
  fileSize: number
  mimeType: string
  status: "pending_review" | "approved" | "expiring_soon" | "expired" | "rejected"
  startDate?: string | null
  expiryDate?: string | null
  rejectionReason?: string | null
  reviewNotes?: string | null
  warningEscalationTier?: string
  createdAt: string
}

interface DocumentTableProps {
  onRenewClick?: (doc: CustomerDocumentItem) => void
  onPreviewClick?: (doc: CustomerDocumentItem) => void
}

export function DocumentTable({ onRenewClick, onPreviewClick }: DocumentTableProps) {
  const t = useTranslations()
  const [documents, setDocuments] = useState<CustomerDocumentItem[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [selectedCategory, setSelectedCategory] = useState("all")
  const [selectedStatus, setSelectedStatus] = useState("all")

  // Modal States
  const [previewDoc, setPreviewDoc] = useState<CustomerDocumentItem | null>(null)
  const [rejectionTarget, setRejectionTarget] = useState<CustomerDocumentItem | null>(null)

  const ar = useLocale() === "ar"
  const [loadError, setLoadError] = useState(false)
  const activeRequest = useRef<AbortController | null>(null)

  const fetchDocuments = useCallback(async (background = false) => {
    activeRequest.current?.abort()
    const request = new AbortController()
    activeRequest.current = request
    if (!background) setLoading(true)

    const params = new URLSearchParams()
    if (search.trim()) params.set("search", search.trim())
    if (selectedCategory !== "all") params.set("category", selectedCategory)
    if (selectedStatus !== "all") params.set("status", selectedStatus)

    try {
      const response = await fetch("/api/portal/documents?" + params, { signal: request.signal, cache: "no-store" })
      if (!response.ok) throw new Error("Unable to load documents")
      const data = await response.json()
      if (!request.signal.aborted) {
        setDocuments(Array.isArray(data.documents) ? data.documents : [])
        setLoadError(false)
      }
    } catch {
      if (!request.signal.aborted) setLoadError(true)
    } finally {
      if (!request.signal.aborted) setLoading(false)
    }
  }, [search, selectedCategory, selectedStatus])

  useEffect(() => {
    void fetchDocuments()
    return () => activeRequest.current?.abort()
  }, [fetchDocuments])

  usePortalLiveRefresh(() => { void fetchDocuments(true) }, ["document_updated"])

  const categories = [
    { id: "all", label: t("documents.allCategories") || "All Categories" },
    { id: "commercial_register", label: t("documents.categories.commercial_register") || "Commercial Register" },
    { id: "tax_card", label: t("documents.categories.tax_card") || "Tax Card" },
    { id: "license", label: t("documents.categories.license") || "Import/Export License" },
    { id: "customs_certificate", label: t("documents.categories.customs_certificate") || "Customs Certificate" },
    { id: "contract", label: t("documents.categories.contract") || "Contracts & Agreements" },
    { id: "other", label: t("documents.categories.other") || "Other Document" },
  ]

  const statuses = [
    { id: "all", label: t("documents.allStatuses") || "All Statuses" },
    { id: "approved", label: t("documents.statuses.approved") || "Approved / Active" },
    { id: "expiring_soon", label: t("documents.statuses.expiring_soon") || "Expiring Soon" },
    { id: "pending_review", label: t("documents.statuses.pending_review") || "Pending Review" },
    { id: "expired", label: t("documents.statuses.expired") || "Expired" },
    { id: "rejected", label: t("documents.statuses.rejected") || "Rejected" },
  ]

  const formatDate = (dateStr?: string | null) => {
    if (!dateStr) return "—"
    const date = new Date(dateStr)
    if (Number.isNaN(date.getTime())) return "—"
    return date.toLocaleDateString(ar ? "ar-EG" : "en-GB", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    })
  }

  return (
    <div className="space-y-4">
      {/* Search & Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-secondary-400 rtl:right-3.5 rtl:left-auto" />
          <input
            type="text"
            aria-label={t("documents.searchPlaceholder")}
            placeholder={t("documents.searchPlaceholder") || "Search documents by name or file..."}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="nl-control w-full py-2.5 ps-10 pe-4 text-xs font-medium"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <select
              aria-label={t("documents.allCategories")}
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="nl-filter px-3.5 py-2.5 text-xs font-semibold"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div className="relative">
            <select
              aria-label={t("documents.allStatuses")}
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="nl-filter px-3.5 py-2.5 text-xs font-semibold"
            >
              {statuses.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {loadError && <div className="nl-alert flex flex-wrap items-center justify-between gap-3 p-3 text-sm text-rose-700 dark:text-rose-300">
        <p role="alert">{ar ? "تعذّر تحميل المستندات." : "Unable to load documents."}</p>
        <Button type="button" variant="outline" size="sm" onClick={() => void fetchDocuments()}>{ar ? "إعادة المحاولة" : "Retry"}</Button>
      </div>}

      {loading ? (
        <div role="status" className="nl-card nl-state flex items-center justify-center gap-2 p-8 text-sm">
          <RefreshCw className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" />
          {t("documents.loading")}
        </div>
      ) : documents.length ? (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {documents.map(doc => {
            const category = categories.find(item => item.id === doc.category)?.label ?? (doc.category || "—").replaceAll("_", " ")
            const canRenew = onRenewClick && ["expiring_soon", "expired", "rejected"].includes(doc.status)

            return (
              <li key={doc.id} className="nl-card flex min-w-0 flex-col gap-4 p-5">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--nl-accent-soft)] text-[var(--nl-accent)]">
                    <FileText aria-hidden="true" className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 dir="auto" className="font-semibold text-[var(--nl-text)]">{doc.title || doc.fileName}</h3>
                    <p className="nl-state mt-1 text-xs"><bdi>{category}</bdi> · <bdi>{(doc.fileSize / (1024 * 1024)).toFixed(2)} MB</bdi></p>
                  </div>
                </div>
                <div><ExpiryStatusBadge status={doc.status} expiryDate={doc.expiryDate} /></div>
                <dl className="grid grid-cols-2 gap-3 border-t border-[var(--nl-border)] pt-3 text-xs">
                  <div><dt className="nl-state">{ar ? "تاريخ الإصدار" : "Issued"}</dt><dd className="mt-1 font-medium"><bdi>{formatDate(doc.startDate)}</bdi></dd></div>
                  <div><dt className="nl-state">{ar ? "تاريخ الانتهاء" : "Expires"}</dt><dd className="mt-1 font-medium"><bdi>{formatDate(doc.expiryDate)}</bdi></dd></div>
                </dl>
                {doc.rejectionReason && <button type="button" className="self-start text-start text-sm text-rose-700 underline dark:text-rose-300" onClick={() => setRejectionTarget(doc)}>
                  <AlertCircle aria-hidden="true" className="me-1 inline h-4 w-4" />{ar ? "سبب الرفض" : "Rejection reason"}
                </button>}
                <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-[var(--nl-border)] pt-3">
                  <button type="button" onClick={() => setPreviewDoc(doc)} className="nl-control inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold">
                    <Eye aria-hidden="true" className="h-4 w-4" />{t("documents.table.preview")}
                  </button>
                  <a href={"/api/portal/documents/" + encodeURIComponent(doc.id) + "/download"} target="_blank" rel="noreferrer" className="nl-control inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold">
                    <Download aria-hidden="true" className="h-4 w-4" />{t("documents.table.download")}
                  </a>
                  {canRenew && <Button type="button" size="sm" onClick={() => onRenewClick(doc)}>{t("documents.table.renew")}</Button>}
                </div>
              </li>
            )
          })}
        </ul>
      ) : !loadError && (
        <div className="nl-card p-8 text-center">
          <FileText aria-hidden="true" className="mx-auto h-6 w-6 text-[var(--nl-accent)]" />
          <p className="mt-2 text-sm font-semibold">{t("documents.noDocsFound")}</p>
          <p className="nl-state mt-1 text-xs">{t("documents.noDocsSub")}</p>
        </div>
      )}

      {/* Live Document Viewer Modal */}
      {previewDoc && (
        <LiveDocumentViewerModal
          isOpen={!!previewDoc}
          onClose={() => setPreviewDoc(null)}
          fileUrl={previewDoc.fileUrl || `/api/portal/documents/${previewDoc.id}/download`}
          fileName={previewDoc.fileName}
          title={previewDoc.title}
          mimeType={previewDoc.mimeType}
        />
      )}

      {/* Rejection Reason Popup Modal */}
      {rejectionTarget && (
        <RejectionReasonModal
          isOpen={!!rejectionTarget}
          onClose={() => setRejectionTarget(null)}
          onRenewClick={() => onRenewClick && onRenewClick(rejectionTarget)}
          docTitle={rejectionTarget.title}
          rejectionReason={rejectionTarget.rejectionReason}
          reviewNotes={rejectionTarget.reviewNotes}
        />
      )}
    </div>
  )
}
