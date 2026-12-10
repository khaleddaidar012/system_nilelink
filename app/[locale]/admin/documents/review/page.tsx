"use client"

import { useState, useEffect, useRef } from "react"
import { useTranslations, useLocale } from "next-intl"
import { AdminHeader } from "@/components/admin/AdminHeader"
import {
  FileCheck,
  Search,
  Building2,
  Calendar,
  Eye,
  RefreshCw,
  Clock,
  Sparkles,
} from "lucide-react"
import { Button } from "@/components/ui/Button"
import { DocumentReviewModal, ReviewDocumentItem } from "@/components/admin/review/DocumentReviewModal"

export default function AdminReviewQueuePage() {
  const t = useTranslations()
  const locale = useLocale()
  const [documents, setDocuments] = useState<ReviewDocumentItem[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [query, setQuery] = useState("")
  const headingRef = useRef<HTMLHeadingElement>(null)
  const [activeModalDoc, setActiveModalDoc] = useState<ReviewDocumentItem | null>(null)

  const fetchQueue = async () => {
    setLoading(true)
    setLoadError(false)
    try {
      const res = await fetch("/api/admin/documents/review")
      const data = await res.json()
      if (!res.ok || !Array.isArray(data.documents)) throw Error("Document queue unavailable")
      {
        // Sort documents by newest first
        const sortedDocs = data.documents.sort((a: ReviewDocumentItem, b: ReviewDocumentItem) => {
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        })
        setDocuments(sortedDocs)
      }
    } catch {
      setLoadError(true)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchQueue()
  }, [])

  const ar = locale === "ar"
  const search = query.trim().toLocaleLowerCase()
  const visible = documents.filter(doc => [doc.title, doc.companyName, doc.fileName, doc.uploadedByName].some(value => value?.toLocaleLowerCase().includes(search)))

  return (
    <div className="flex flex-col">
      <AdminHeader
        title={t("admin.sidebar.reviewQueue") || "Document Review Queue"}
        subtitle={
          t("admin.review.pageSubtitle") ||
          "Inspect uploaded customer certificates, edit metadata live, and approve or reject submissions"
        }
      />

      <div className="mx-auto w-full max-w-[var(--nl-grid-content-max)] space-y-4 p-4 sm:p-8">
        <div className="nl-table-panel min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-secondary-100 p-4 dark:border-app-border-strong">
            <h3 ref={headingRef} tabIndex={-1} className="text-sm font-bold">
              {t("admin.review.queueHeading") || "Pending Document Review Queue"} ({visible.length})
            </h3>
            <label className="relative min-w-0 sm:ms-auto">
              <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2" />
              <input type="search" aria-label={ar ? "بحث في المستندات" : "Search documents"} value={query} onChange={event => setQuery(event.target.value)} placeholder={ar ? "الشركة أو المستند" : "Company or document"} className="nl-control w-full pe-3 ps-9 text-sm" />
            </label>
            <Button
              variant="outline"
              size="sm"
              disabled={loading}
              onClick={fetchQueue}
              className="border-secondary-200 bg-white hover:bg-secondary-50 dark:border-app-border-strong dark:bg-app-card"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            </Button>
          </div>

          <div className="overflow-x-auto" tabIndex={0} role="region" aria-busy={loading} aria-label={ar ? "طابور المستندات" : "Document queue"}>
            <table className="w-full min-w-[42rem] text-start text-xs">
              <thead className="nl-table-head text-[11px] font-bold uppercase tracking-wider">
                <tr>
                  <th className="px-5 py-3.5">{t("admin.customerTable.client") || "Company Name"}</th>
                  <th className="px-4 py-3.5">{t("admin.review.colDocTitle") || "Document Title"}</th>
                  <th className="px-4 py-3.5">{t("admin.settings.colType") || "Category"}</th>
                  <th className="px-4 py-3.5">{t("admin.review.colUploadedBy") || "Uploaded By"}</th>
                  <th className="px-4 py-3.5">{t("admin.review.colUploadDate") || "Upload Date"}</th>
                  <th className="px-5 py-3.5 text-right rtl:text-left">{t("common.actions") || "Inspection"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-secondary-100 dark:divide-app-border-strong">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-secondary-400">
                      <div className="flex items-center justify-center gap-2">
                        <RefreshCw className="h-4 w-4 animate-spin text-primary-500" />
                        <span>{t("common.loading") || "Loading verification queue..."}</span>
                      </div>
                    </td>
                  </tr>
                ) : loadError ? (
                  <tr><td colSpan={6} className="p-8 text-center"><p role="alert">{ar ? "تعذر تحميل طابور المراجعة. حاول التحديث." : "Could not load the review queue. Try refreshing."}</p></td></tr>
                ) : search && visible.length === 0 ? (
                  <tr><td colSpan={6} className="p-8 text-center"><p role="status">{ar ? "لا توجد مستندات مطابقة." : "No matching documents."}</p></td></tr>
                ) : visible.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-14 text-center">
                      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
                        <FileCheck className="h-6 w-6" />
                      </div>
                      <p className="mt-3 text-sm font-bold text-secondary-900 dark:text-app-text">
                        {t("admin.review.queueClear") || "Review Queue is Clear! 🎉"}
                      </p>
                      <p className="mt-1 text-xs text-secondary-500">
                        {t("admin.review.queueClearSub") || "All uploaded customer documents have been reviewed."}
                      </p>
                    </td>
                  </tr>
                ) : (
                  visible.map((doc) => (
                    <tr
                      key={doc.id}
                      className="transition-colors hover:bg-secondary-50/60 dark:hover:bg-app-subtle/40"
                    >
                      <td className="px-5 py-4 font-semibold text-secondary-900 dark:text-app-text">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary-50 text-primary-600 dark:bg-primary-950/60 dark:text-primary-400">
                            <Building2 className="h-4 w-4" />
                          </div>
                          <span>{doc.companyName}</span>
                        </div>
                      </td>
                      <td className="px-4 py-4 font-bold text-secondary-900 dark:text-app-text">{doc.title}</td>
                      <td className="px-4 py-4 capitalize text-secondary-600 dark:text-app-text-secondary">
                        <span className="rounded-md bg-secondary-100 px-2 py-0.5 text-[11px] font-semibold text-secondary-800 dark:bg-app-subtle dark:text-app-text-secondary">
                          {doc.category.replace("_", " ")}
                        </span>
                      </td>
                      <td className="px-4 py-4 text-secondary-600 dark:text-app-text-secondary">
                        {doc.uploadedByName} ({doc.uploadedByEmail})
                      </td>
                      <td suppressHydrationWarning className="px-4 py-4 text-secondary-500 text-[11px]">
                        {new Date(doc.createdAt).toLocaleDateString(locale, {
                          day: "2-digit",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                      <td className="px-5 py-4 text-right rtl:text-left">
                        <Button
                          size="sm"
                          onClick={() => setActiveModalDoc(doc)}
                          className="bg-primary-600 font-bold text-white shadow-sm hover:bg-primary-700"
                        >
                          <Eye className="mr-1.5 h-3.5 w-3.5 rtl:mr-0 rtl:ml-1.5" />
                          <span>{t("admin.review.reviewBtnAction") || "Review & Edit"}</span>
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {activeModalDoc && (
        <DocumentReviewModal
          document={activeModalDoc}
          onClose={() => setActiveModalDoc(null)}
          onSuccess={() => {
            void fetchQueue()
            requestAnimationFrame(() => headingRef.current?.focus())
          }}
        />
      )}
    </div>
  )
}
