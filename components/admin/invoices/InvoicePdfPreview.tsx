"use client"

import { useEffect, useState } from "react"
import { useLocale } from "next-intl"

export function InvoicePdfPreview({ url, invoiceNumber }: { url: string; invoiceNumber: string }) {
  const isAr = useLocale() === "ar"
  const title = isAr ? "معاينة الفاتورة" : "Invoice preview"
  const [previewUrl, setPreviewUrl] = useState("")
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    let objectUrl: string | undefined

    async function load() {
      try {
        const response = await fetch(url, { signal: controller.signal, cache: "no-store" })
        if (!response.ok || !response.headers.get("content-type")?.startsWith("application/pdf")) {
          throw new Error("Invoice PDF unavailable")
        }
        const pdf = await response.blob()
        if (!controller.signal.aborted) {
          objectUrl = URL.createObjectURL(pdf)
          setPreviewUrl(objectUrl)
        }
      } catch {
        if (!controller.signal.aborted) setFailed(true)
      }
    }

    void load()
    return () => {
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [url])

  if (failed) {
    return <p role="alert" className="p-5 text-sm text-rose-700 dark:text-rose-300">{isAr ? "تعذّر تحميل المعاينة. تحقق من صلاحية عرض المستند وحاول مرة أخرى." : "Unable to load the preview. Check your document permissions and try again."}</p>
  }
  if (!previewUrl) {
    return <p role="status" className="p-5 text-sm">{isAr ? "جاري تجهيز معاينة الفاتورة…" : "Preparing invoice preview…"}</p>
  }

  return (
    <div className="space-y-2 p-3 sm:p-4">
      <p className="text-start text-sm">{isAr ? "استخدم زر الطباعة في شريط أدوات الملف للطباعة أو الحفظ بصيغة PDF." : "Use the PDF toolbar to print or save as PDF."}</p>
      <iframe src={previewUrl} title={title} className="h-[65dvh] w-full rounded-lg border border-slate-200 bg-white dark:border-app-border-strong" />
      <a href={previewUrl} download={`invoice-${invoiceNumber.replace(/[^\p{L}\p{N}_.-]/gu, "_")}.pdf`} className="inline-block text-sm font-semibold underline">
        {isAr ? "حفظ ملف PDF" : "Save PDF"}
      </a>
    </div>
  )
}
