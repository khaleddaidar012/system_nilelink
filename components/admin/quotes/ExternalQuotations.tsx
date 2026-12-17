"use client"

import { useCallback, useEffect, useState } from "react"
import { useLocale } from "next-intl"
import { FileSpreadsheet } from "lucide-react"
import { Link } from "@/navigation"
import type { QuickQuoteData } from "@/types/quick-quote"
import { QuotationEditor, type ExternalQuoteEditorInput } from "./QuotationEditor"
import { SystemPageNavBar } from "@/components/shared/SystemPageNavBar"
import { useSilentAutoRefresh } from "@/lib/hooks/useSilentAutoRefresh"

const endpoint = "/api/admin/external-quotations"
type Inquiry = { id: string; created_at: string; replied_at: string | null; contact: QuickQuoteData }
type Queue = { pending: number; requests: Inquiry[] }
function serviceKey(value: string) {
  if (/sea|ocean|بحري/i.test(value)) return "sea_freight"
  if (/air|جوي/i.test(value)) return "air_freight"
  if (/customs|جمرك/i.test(value)) return "customs_clearance"
  if (/land|road|بري/i.test(value)) return "land_freight"
  if (/warehous|تخزين/i.test(value)) return "warehousing"
  return "general_inquiry"
}

export function ExternalQuotationsCard() {
  const ar = useLocale() === "ar"
  const [count, setCount] = useState<number | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    async function refresh() {
      if (document.hidden || controller.signal.aborted) return
      try {
        const response = await fetch(endpoint + "?count=1", { signal: controller.signal, cache: "no-store" })
        if (response.ok) setCount((await response.json()).pending)
        else if (response.status === 403) setCount(null)
      } catch { /* A later refresh will retry. */ }
    }
    void refresh()
    const timer = window.setInterval(refresh, 15000)
    document.addEventListener("visibilitychange", refresh)
    return () => { controller.abort(); clearInterval(timer); document.removeEventListener("visibilitychange", refresh) }
  }, [])
  return <Link href="/admin/external-quotations" className="nl-card flex min-h-36 flex-col justify-between gap-3 p-4 hover:border-[var(--nl-accent)]">
    <div className="flex items-center justify-between">
      <FileSpreadsheet className="size-6 text-primary-600" aria-hidden="true" />
      {count !== null && <span role="status" className="rounded-full bg-primary-600 px-2.5 py-1 text-xs font-bold text-white">{count} {ar ? "بانتظار الرد" : "awaiting reply"}</span>}
    </div>
    <div><h3 className="font-bold">{ar ? "عروض الأسعار الخارجية" : "External Quotations"}</h3>
      <p className="text-sm text-app-text-secondary">{ar ? "طلبات التسعير الواردة من الموقع" : "Quote inquiries from the public website"}</p></div>
  </Link>
}

export function ExternalQuotationsQueue() {
  const locale = useLocale()
  const ar = locale === "ar"
  const [queue, setQueue] = useState<Queue | null>(null)
  const [error, setError] = useState("")
  const [selected, setSelected] = useState("")
  const [ready, setReady] = useState<{ id: string; link: string } | null>(null)
  const [sending, setSending] = useState(false)
  const [notice, setNotice] = useState("")
  const [operationId, setOperationId] = useState("")
  const load = useCallback(async () => {
    try {
      const response = await fetch(endpoint, { cache: "no-store" })
      if (!response.ok) throw new Error()
      setQueue(await response.json())
      setError("")
    } catch { setError(ar ? "تعذّر فتح طلبات التسعير أو ليس لديك صلاحية." : "Inquiries are unavailable or access is restricted.") }
  }, [ar])
  useEffect(() => { void load() }, [load])
  useSilentAutoRefresh(() => load(), { intervalMs: 15000, enabled: !selected })

  async function sendReply(id: string) {
    if (sending || ready?.id !== id) return
    setSending(true)
    setNotice("")
    try {
      const token = new URL(ready.link).searchParams.get("token")
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, token, locale: ar ? "ar" : "en" }) })
      if (!response.ok) throw new Error()
      setReady(null)
      setSelected("")
      await load()
      setNotice(ar ? "تم إرسال رابط عرض السعر." : "Quotation link sent.")
    } catch { setNotice(ar ? "لم يتأكد الإرسال. جرّب مرة أخرى باستخدام نفس الرابط." : "Delivery was not confirmed. Retry with the same link.") }
    finally { setSending(false) }
  }

  const editing = queue?.requests.find(inquiry => inquiry.id === selected && !inquiry.replied_at)
  if (editing?.contact.email && ready?.id !== editing.id) {
    const contact = editing.contact
    const save: ExternalQuoteEditorInput["onSave"] = async input => {
      const response = await fetch("/api/admin/quotation-invitations", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...input, operationId, email: contact.email, companyName: (contact.fullName || contact.email || "").slice(0, 200), subject: contact.shipmentType, origin: contact.from, destination: contact.to }),
      })
      const result = await response.json()
      if (!response.ok || !result.path) throw new Error(result.error || "Invitation link unavailable")
      setReady({ id: editing.id, link: `${window.location.origin}/${locale}${result.path}` })
    }
    return <QuotationEditor key={editing.id} id={editing.id} external={{
      companyName: contact.fullName || contact.email || "", email: contact.email || "", phone: contact.phone,
      subject: contact.shipmentType, serviceKey: serviceKey(contact.shipmentType), onSave: save, onClose: () => setSelected(""),
    }} />
  }

  return <section className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6" dir={ar ? "rtl" : "ltr"}>
    <SystemPageNavBar className="px-0 pt-0" />
    <div className="flex items-center justify-between gap-3">
      <h1 className="text-xl font-bold">{ar ? "عروض الأسعار الخارجية" : "External Quotations"}</h1>
      <button type="button" className="nl-filter px-4" onClick={() => void load()}>{ar ? "تحديث" : "Refresh"}</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {queue && <p className="text-sm text-app-text-secondary">{queue.pending} {ar ? "طلبات بانتظار الرد" : "inquiries awaiting reply"}</p>}
    {queue?.requests.map(inquiry => {
      const contact = inquiry.contact
      return <article key={inquiry.id} className="nl-card space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold">{contact.fullName || contact.email || contact.phone}</h2>
          <span className="text-xs text-app-text-secondary">{inquiry.replied_at ? (ar ? "تم الرد" : "Replied") : (ar ? "بانتظار الرد" : "Awaiting reply")} · {new Date(inquiry.created_at).toLocaleString(locale)}</span>
        </div>
        <p dir="auto" className="text-sm">{contact.from} → {contact.to} · {contact.shipmentType}</p>
        <p dir="ltr" className="break-all text-start text-sm">{[contact.email, contact.phone].filter(Boolean).join(" · ")}</p>
        {contact.cargo && <p dir="auto" className="whitespace-pre-wrap break-words text-sm">{contact.cargo}</p>}
        {!inquiry.replied_at && ready?.id !== inquiry.id && (contact.email ? <button type="button" disabled={sending || Boolean(ready)} className="nl-filter px-4" onClick={() => { setOperationId(crypto.randomUUID()); setSelected(inquiry.id) }}>{ar ? "تجهيز رد بعرض سعر" : "Prepare a quotation reply"}</button> : <p className="text-sm">{ar ? "لا يوجد بريد مسجل لإرسال رابط العرض." : "No recipient email was provided."}</p>)}
        {!inquiry.replied_at && ready?.id === inquiry.id && <button type="button" disabled={sending} className="rounded-xl bg-primary-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50" onClick={() => void sendReply(inquiry.id)}>{ar ? "إرسال رابط العرض بالبريد" : "Email the quotation link"}</button>}
      </article>
    })}
  </section>
}
