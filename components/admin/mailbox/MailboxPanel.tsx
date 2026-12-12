"use client"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { useLocale } from "next-intl"
import { useSearchParams } from "next/navigation"
import {
  Mail, Inbox, Send, Plus, RefreshCw, Settings2, Unplug, Reply, Paperclip, X, ArrowLeft,
  Loader2, ShieldCheck, AlertCircle, PenLine, FilePenLine, ShieldAlert, ArchiveX, Trash2,
  MessageSquare, List, ChevronDown, Code2, type LucideIcon,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { getCompanyEmailSignature } from "@/lib/email/templates/company-signature"
import { AdminHomeLink } from "@/components/admin/AdminHeader"
import { ThemeModeSelect } from "@/components/layout/ThemeModeSelect"
import { MAILBOX_REFRESH_EVENT, type MailboxStatus, type MailListing, type MailMessage, type MailSummary } from "./types"
import {
  buildThreads, isOutgoingAddress, isSentFolder, stripQuotedReply,
  type IndexedMailSummary, type MailThread, type ThreadMessage,
} from "./thread-utils"

const inputClass = "box-border w-full min-w-0 max-w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:border-app-border-strong dark:bg-app-card"
const buttonClass = "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50 dark:border-app-border-strong dark:hover:bg-app-subtle"

interface ComposeDraft {
  requestId: string
  to: string
  cc: string
  subject: string
  text: string
  quote?: string
  includeSignature: boolean
  reply?: { folder: string; uid: number; uidValidity: string }
  attachments: { name: string; contentType: string; base64: string }[]
}

function folderPresentation(folder: { path: string; name: string; specialUse: string | null }, ar: boolean): { label: string; Icon: LucideIcon } {
  const path = folder.path.trim().toLowerCase(), name = folder.name.trim().toLowerCase(), special = (folder.specialUse || "").trim().toLowerCase()
  const text = `${path} ${name} ${special}`
  if (path === "inbox" || name === "inbox" || special.includes("\\inbox")) return { label: ar ? "الوارد" : "Inbox", Icon: Inbox }
  if (/sent items/.test(text)) return { label: ar ? "عناصر المرسل" : "Sent Items", Icon: Send }
  if (special.includes("\\sent") || /(^|[\\/ ])sent([\\/ ]|$)/.test(text)) return { label: ar ? "المرسل" : "Sent", Icon: Send }
  if (special.includes("\\drafts") || /draft/.test(text)) return { label: ar ? "المسودات" : "Drafts", Icon: FilePenLine }
  if (special.includes("\\junk") || /junk|spam|bulk/.test(text)) return { label: ar ? "البريد المزعج" : "Junk E-mail", Icon: ShieldAlert }
  if (/deleted items|deleted/.test(text)) return { label: ar ? "العناصر المحذوفة" : "Deleted Items", Icon: ArchiveX }
  if (special.includes("\\trash") || /(^|[\\/ ])trash([\\/ ]|$)/.test(text)) return { label: ar ? "المهملات" : "Trash", Icon: Trash2 }
  return { label: folder.name, Icon: Mail }
}

function errorMessage(code: string, ar: boolean): string {
  const values: Record<string, [string, string]> = {
    MAILBOX_NOT_CONFIGURED: ["موصل البريد لم يُربط بالسيرفر بعد. تواصل مع مسؤول النظام.", "The mail connector is not configured yet. Contact your administrator."],
    MAIL_SERVER_UNAVAILABLE: ["تعذر الاتصال بصندوق البريد. راجع بيانات الدخول واتصال السيرفر.", "Could not connect to the mailbox. Check the credentials and server connection."],
    SEND_OUTCOME_UNKNOWN: ["تعذر تأكيد نتيجة الإرسال. راجع صندوق المرسل أو مسؤول النظام قبل إعادة إرسال الرسالة؛ لن نكرر إرسالها تلقائيًا.", "The sending result is uncertain. Check Sent or contact your administrator before resending; this message will not be automatically sent again."],
    MAILBOX_CHANGED: ["تغيّر صندوق البريد. حدّث قائمة الرسائل ثم افتح الرسالة من جديد.", "The mailbox changed. Refresh the list and reopen the message."],
    MESSAGE_TOO_LARGE: ["هذه الرسالة أكبر من حد العرض (8 ميجابايت). افتحها من الويب ميل.", "This message exceeds the 8 MB display limit. Open it in webmail."],
    MESSAGE_NOT_FOUND: ["الرسالة لم تعد موجودة. حدّث القائمة.", "This message is no longer available. Refresh the list."],
    ACCOUNT_CHANGED: ["تغيّرت إعدادات الحساب أثناء العملية. حدّث الصفحة وحاول مجددًا.", "Account settings changed during the operation. Refresh and try again."],
    DOMAIN_NOT_ALLOWED: ["استخدم بريد الشركة المنتهي بـ @nilelinklogistics.com.", "Use your @nilelinklogistics.com work email."],
    RATE_LIMIT: ["طلبات كثيرة. انتظر قليلًا ثم حاول مجددًا.", "Too many requests. Please wait and try again."],
    ATTACHMENTS_TOO_LARGE: ["حجم المرفقات يتجاوز 5 ميجابايت.", "Attachments exceed the 5 MB limit."],
    REQUEST_CONFLICT: ["هذا الطلب مستخدم لرسالة مختلفة. راجع صندوق المرسل قبل إنشاء رسالة جديدة.", "This request belongs to another draft. Check Sent before composing a new message."],
  }
  return values[code]?.[ar ? 0 : 1] || (ar ? "تعذر إتمام الطلب. تحقق من البيانات وحاول مجددًا." : "Could not complete the request. Check the details and try again.")
}

async function api<T>(query: string, body?: unknown): Promise<T> {
  const response = await fetch("/api/admin/mailbox" + query, {
    method: body ? "POST" : "GET",
    cache: "no-store",
    ...(body ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}),
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || "MAILBOX_UNAVAILABLE")
  return data
}

export function MailboxPanel({ connectionOnly = false }: { connectionOnly?: boolean }) {
  const locale = useLocale(), ar = locale === "ar"
  const searchParams = useSearchParams()
  const [folderNav, setFolderNav] = useState<HTMLElement | null>(null)
  const [status, setStatus] = useState<MailboxStatus | null>(null), [settings, setSettings] = useState(false)
  const [email, setEmail] = useState(""), [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false), [loading, setLoading] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("")
  const [folder, setFolder] = useState("INBOX"), [page, setPage] = useState(0), [listing, setListing] = useState<MailListing | null>(null)
  const [sentListings, setSentListings] = useState<MailListing[]>([])
  const [viewMode, setViewMode] = useState<"chat" | "single">("chat")

  // Single message state
  const [message, setMessage] = useState<MailMessage | null>(null), [reading, setReading] = useState(false), [draft, setDraft] = useState<ComposeDraft | null>(null)
  const [selectedUid, setSelectedUid] = useState<number | null>(null)

  // Chat thread state
  const [selectedThreadKey, setSelectedThreadKey] = useState<string | null>(null)
  const [threadMessages, setThreadMessages] = useState<ThreadMessage[]>([])
  const [expandedQuotes, setExpandedQuotes] = useState<Record<string, boolean>>({})
  const [htmlPreviewMap, setHtmlPreviewMap] = useState<Record<string, boolean>>({})
  const [quickReply, setQuickReply] = useState("")
  const [quickSig, setQuickSig] = useState(true)
  const [quickSending, setQuickSending] = useState(false)

  const [sending, setSending] = useState(false), [uncertain, setUncertain] = useState(false)
  const [attaching, setAttaching] = useState(false)
  const readSequence = useRef(0), listSequence = useRef(0)
  const autoOpenedUid = useRef("")
  const selectedRow = useRef<HTMLButtonElement | null>(null)
  const chatEndRef = useRef<HTMLDivElement | null>(null)

  const notify = (unread: number) => window.dispatchEvent(new CustomEvent(MAILBOX_REFRESH_EVENT, { detail: { unread } }))

  const loadStatus = useCallback(async () => {
    try { const value = await api<MailboxStatus>("?action=status"); setStatus(value); setEmail(value.email?.split("@")[0] || "") }
    catch (err) { setError(errorMessage((err as Error).message, ar)) }
  }, [ar])

  useEffect(() => { void loadStatus() }, [loadStatus])
  useEffect(() => {
    if (!connectionOnly) setFolderNav(document.getElementById("admin-mailbox-folders"))
  }, [connectionOnly])

  const loadList = useCallback(async () => {
    if (connectionOnly || !status?.available || !status.connected) return
    const current = ++listSequence.current; setLoading(true)
    try {
      const data = await api<MailListing>(`?action=list&folder=${encodeURIComponent(folder)}&page=${page}`)
      if (current !== listSequence.current) return
      setListing(data); notify(data.unread); setStatus(previous => previous ? { ...previous, unread: data.unread } : previous)

      // In Chat Thread mode on INBOX/Sent, also load Sent folders so outgoing replies merge into the same chat!
      const currentIsInbox = folder.toLowerCase() === "inbox"
      if (currentIsInbox && data.folders?.length) {
        const sentFolders = data.folders.filter(f => isSentFolder(f) && f.path !== folder).slice(0, 2)
        if (sentFolders.length > 0) {
          const results = await Promise.allSettled(
            sentFolders.map(f => api<MailListing>(`?action=list&folder=${encodeURIComponent(f.path)}&page=0`))
          )
          if (current !== listSequence.current) return
          const loadedSent = results
            .filter((r): r is PromiseFulfilledResult<MailListing> => r.status === "fulfilled")
            .map(r => r.value)
          setSentListings(loadedSent)
        } else {
          setSentListings([])
        }
      } else {
        setSentListings([])
      }
    } catch (err) { if (current === listSequence.current) setError(errorMessage((err as Error).message, ar)) }
    finally { if (current === listSequence.current) setLoading(false) }
  }, [connectionOnly, status?.available, status?.connected, folder, page, ar])

  useEffect(() => { void loadList() }, [loadList])
  useEffect(() => {
    const interval = setInterval(() => { if (document.visibilityState !== "hidden" && !draft) void loadList() }, 60000)
    return () => clearInterval(interval)
  }, [loadList, draft])
  useEffect(() => () => { readSequence.current++; listSequence.current++ }, [])

  const threads: MailThread[] = useMemo(() => {
    if (!listing) return []
    const currentFolderMeta = listing.folders?.find(f => f.path === folder) || { path: folder, name: folder, specialUse: null }
    const currentIsSent = isSentFolder(currentFolderMeta)
    const indexed: IndexedMailSummary[] = listing.messages.map(m => ({
      ...m,
      folder,
      uidValidity: listing.uidValidity,
      outgoing: isOutgoingAddress(m, status?.email, currentIsSent),
    }))
    if (folder.toLowerCase() === "inbox") {
      for (const sList of sentListings) {
        for (const m of sList.messages) {
          indexed.push({
            ...m,
            folder: sList.folder,
            uidValidity: sList.uidValidity,
            outgoing: true,
          })
        }
      }
    }
    return buildThreads(indexed, status?.email)
  }, [listing, sentListings, folder, status?.email])

  const activeThread = useMemo(
    () => threads.find(t => t.key === selectedThreadKey) || null,
    [threads, selectedThreadKey]
  )

  const connect = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setError(""); setNotice("")
    try {
      await api("", { action: "connect", email: email.trim().includes("@") ? email.trim() : `${email.trim()}@nilelinklogistics.com`, password })
      readSequence.current++; listSequence.current++; setPassword(""); setSettings(false); setListing(null); setSentListings([]); setMessage(null); setSelectedThreadKey(null); setThreadMessages([]); setFolder("INBOX"); setPage(0)
      await loadStatus()
      setNotice(ar ? "تم ربط صندوق البريد بحسابك." : "Your mailbox is connected.")
    } catch (err) { setError(errorMessage((err as Error).message, ar)) }
    finally { setBusy(false) }
  }

  const disconnect = async () => {
    setBusy(true); setError("")
    try {
      await api("", { action: "disconnect" })
      readSequence.current++; listSequence.current++; setListing(null); setSentListings([]); setMessage(null); setSelectedThreadKey(null); setThreadMessages([]); setDraft(null); setPassword(""); setSettings(false); notify(0)
      await loadStatus()
    } catch (err) { setError(errorMessage((err as Error).message, ar)) }
    finally { setBusy(false) }
  }

  const openThread = useCallback(async (thread: MailThread) => {
    setSelectedThreadKey(thread.key)
    setMessage(null)
    setExpandedQuotes({})
    setHtmlPreviewMap({})
    const sequence = ++readSequence.current
    setReading(true); setThreadMessages([]); setError("")
    try {
      const targetMessages = thread.messages.slice(-12)
      const results = await Promise.allSettled(
        targetMessages.map(async (item): Promise<ThreadMessage> => {
          const data = await api<MailMessage>(`?action=message&folder=${encodeURIComponent(item.folder)}&uid=${item.uid}&uidValidity=${item.uidValidity}`)
          return { ...data, folder: item.folder, uidValidity: item.uidValidity, outgoing: item.outgoing }
        })
      )
      if (sequence !== readSequence.current) return
      const loaded = results
        .filter((r): r is PromiseFulfilledResult<ThreadMessage> => r.status === "fulfilled")
        .map(r => r.value)
        .sort((a, b) => (a.date ? Date.parse(a.date) : 0) - (b.date ? Date.parse(b.date) : 0))
      setThreadMessages(loaded)

      // Mark any unread incoming messages in this thread as read
      const unreadItems = targetMessages.filter(m => !m.seen && !m.outgoing)
      if (unreadItems.length > 0) {
        let latestUnread = status?.unread ?? 0
        for (const u of unreadItems) {
          try {
            const res = await api<{ unread: number }>("", { action: "read", folder: u.folder, uid: u.uid, uidValidity: u.uidValidity })
            latestUnread = res.unread
          } catch { /* ignore individual read mark failure */ }
        }
        if (sequence !== readSequence.current) return
        const readUids = new Set(unreadItems.map(u => `${u.folder}:${u.uid}`))
        setListing(prev => prev ? {
          ...prev,
          messages: prev.messages.map(m => readUids.has(`${folder}:${m.uid}`) ? { ...m, seen: true } : m),
          unread: latestUnread,
        } : prev)
        setStatus(prev => prev ? { ...prev, unread: latestUnread } : prev)
        notify(latestUnread)
      }
      setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: "smooth" }), 60)
    } catch (err) {
      if (sequence === readSequence.current) setError(errorMessage((err as Error).message, ar))
    } finally {
      if (sequence === readSequence.current) setReading(false)
    }
  }, [folder, ar, status?.unread])

  const openMessage = useCallback(async (item: MailSummary) => {
    if (!listing) return
    setSelectedUid(item.uid)
    setSelectedThreadKey(null)
    const sequence = ++readSequence.current, validity = listing.uidValidity
    setReading(true); setMessage(null); setError("")
    try {
      const data = await api<MailMessage>(`?action=message&folder=${encodeURIComponent(folder)}&uid=${item.uid}&uidValidity=${validity}`)
      if (sequence !== readSequence.current) return
      setMessage(data)
      if (!item.seen) {
        listSequence.current++; setLoading(false)
        const result = await api<{ unread: number }>("", { action: "read", folder, uid: item.uid, uidValidity: validity })
        if (sequence !== readSequence.current) return
        setListing(previous => previous ? { ...previous, messages: previous.messages.map(m => m.uid === item.uid ? { ...m, seen: true } : m), unread: result.unread } : previous)
        setStatus(previous => previous ? { ...previous, unread: result.unread } : previous); notify(result.unread)
      }
    } catch (err) { if (sequence === readSequence.current) setError(errorMessage((err as Error).message, ar)) }
    finally { if (sequence === readSequence.current) setReading(false) }
  }, [listing, folder, ar])

  useEffect(() => {
    const requestedUid = searchParams.get("uid")
    if (!requestedUid || !listing || folder !== (searchParams.get("folder") || "INBOX")) return
    const key = `${folder}:${requestedUid}`
    if (autoOpenedUid.current === key) return
    const item = listing.messages.find(candidate => String(candidate.uid) === requestedUid)
    if (!item) return
    autoOpenedUid.current = key
    if (viewMode === "chat") {
      const matchingThread = threads.find(t => t.messages.some(m => m.uid === item.uid))
      if (matchingThread) { void openThread(matchingThread); return }
    }
    void openMessage(item)
  }, [searchParams, listing, folder, openMessage, openThread, threads, viewMode])

  useEffect(() => {
    if (message || activeThread) selectedRow.current?.scrollIntoView({ block: "nearest", behavior: "smooth" })
  }, [message, activeThread])

  const compose = (reply = false, targetMsg?: ThreadMessage | MailMessage | null, targetFolder?: string, targetValidity?: string) => {
    setError(""); setUncertain(false)
    const refMsg = targetMsg ?? message
    const refFolder = targetFolder || folder
    const refValidity = targetValidity || listing?.uidValidity || ""
    setDraft({
      requestId: crypto.randomUUID(),
      to: reply ? refMsg?.replyTo.map(a => a.address).filter(Boolean).join(", ") || refMsg?.from.map(a => a.address).filter(Boolean).join(", ") || "" : "",
      cc: "",
      subject: reply ? (/^re:/i.test(refMsg?.subject || "") ? refMsg!.subject : `Re: ${refMsg?.subject || ""}`) : "",
      text: "",
      ...(reply ? { quote: `From: ${refMsg?.from.map(a => a.address).join(", ") || ""}${refMsg?.date ? `\nDate: ${new Date(refMsg.date).toLocaleString(locale)}` : ""}\n\n${refMsg?.text || ""}` } : {}),
      includeSignature: true,
      ...(reply && refMsg && refValidity ? { reply: { folder: refFolder, uid: refMsg.uid, uidValidity: refValidity } } : {}),
      attachments: [],
    })
  }

  const sendQuickReply = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!activeThread || !quickReply.trim() || quickSending) return
    const latestIncoming = [...threadMessages].reverse().find(m => !m.outgoing) || threadMessages[threadMessages.length - 1]
    const recipient = latestIncoming?.replyTo?.[0]?.address || activeThread.counterpartEmail || latestIncoming?.from?.[0]?.address
    if (!recipient) { setError(ar ? "لا يوجد عنوان بريد للرد عليه." : "No recipient email found."); return }
    const subject = /^re:/i.test(activeThread.subject) ? activeThread.subject : `Re: ${activeThread.subject || ""}`
    const replyText = quickReply.trim()
    setQuickSending(true); setError(""); setNotice("")
    try {
      await api<{ accepted: boolean }>("", {
        action: "send",
        requestId: crypto.randomUUID(),
        to: [recipient],
        cc: [],
        subject,
        text: replyText,
        includeSignature: quickSig,
        locale: ar ? "ar" : "en",
        ...(latestIncoming ? { reply: { folder: latestIncoming.folder, uid: latestIncoming.uid, uidValidity: latestIncoming.uidValidity } } : {}),
        attachments: [],
      })
      const optimistic: ThreadMessage = {
        uid: Date.now(),
        folder: "Sent",
        uidValidity: "0",
        outgoing: true,
        subject,
        from: [{ name: status?.employeeName || status?.email || "", address: status?.email || "" }],
        to: [{ name: activeThread.counterpart, address: recipient }],
        replyTo: [],
        date: new Date().toISOString(),
        seen: true,
        size: replyText.length,
        text: replyText,
        attachments: [],
      }
      setThreadMessages(prev => [...prev, optimistic])
      setQuickReply("")
      setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: "smooth" }), 50)
      void loadList()
    } catch (err) {
      setError(errorMessage((err as Error).message, ar))
    } finally {
      setQuickSending(false)
    }
  }

  const attach = async (files: FileList | null) => {
    if (!files || !draft) return
    const chosen = Array.from(files)
    if (chosen.length + draft.attachments.length > 5 || chosen.reduce((n, f) => n + f.size, 0) + draft.attachments.reduce((n, a) => n + a.base64.length * 0.75, 0) > 5 * 1024 * 1024) { setError(errorMessage("ATTACHMENTS_TOO_LARGE", ar)); return }
    setAttaching(true)
    try {
      const attachments = await Promise.all(chosen.map(file => new Promise<{ name: string; contentType: string; base64: string }>((resolve, reject) => { const reader = new FileReader(); reader.onerror = reject; reader.onload = () => resolve({ name: file.name, contentType: file.type || "application/octet-stream", base64: String(reader.result).split(",")[1] }); reader.readAsDataURL(file) })))
      setDraft(previous => previous?.requestId === draft.requestId ? { ...previous, attachments: [...previous.attachments, ...attachments] } : previous)
    } catch { setError(ar ? "تعذر قراءة المرفق." : "Could not read the attachment.") }
    finally { setAttaching(false) }
  }

  const send = async (event: React.FormEvent) => {
    event.preventDefault(); if (!draft || sending || attaching || uncertain) return
    setSending(true); setError(""); setNotice("")
    try {
      const result = await api<{ accepted: boolean; sentCopySaved: boolean; partialDelivery: boolean }>("", { ...draft, action: "send", locale: ar ? "ar" : "en", to: draft.to.split(/[,;]+/).map(v => v.trim()).filter(Boolean), cc: draft.cc.split(/[,;]+/).map(v => v.trim()).filter(Boolean) })
      setDraft(null)
      setNotice(result.partialDelivery ? (ar ? "قبل السيرفر الإرسال لبعض المستلمين فقط. راجع بريدك قبل إعادة المحاولة." : "The server accepted delivery to only some recipients. Check your mailbox before resending.") : result.sentCopySaved ? (ar ? "تم قبول الرسالة للإرسال وحفظ نسخة في المرسل." : "The server accepted the message and saved a copy in Sent.") : (ar ? "قبل السيرفر الرسالة للإرسال، لكن تعذر حفظ نسخة في المرسل. لا تعِد إرسالها." : "The server accepted the message, but the Sent copy could not be saved. Do not resend it."))
      void loadList()
    } catch (err) {
      const code = (err as Error).message
      const unknown = ["SEND_OUTCOME_UNKNOWN", "REQUEST_CONFLICT"].includes(code) || !["INVALID_REQUEST", "ATTACHMENTS_TOO_LARGE", "RATE_LIMIT", "MAILBOX_NOT_CONFIGURED", "MAILBOX_NOT_CONNECTED"].includes(code)
      if (unknown) setUncertain(true)
      setError(errorMessage(unknown && code !== "REQUEST_CONFLICT" ? "SEND_OUTCOME_UNKNOWN" : code, ar))
    } finally { setSending(false) }
  }

  const selectFolder = (value: string) => {
    readSequence.current++
    setMessage(null); setSelectedUid(null); setSelectedThreadKey(null); setThreadMessages([])
    setFolder(value); setPage(0); setError("")
  }

  const hasDetailOpen = Boolean(message || activeThread || reading)

  return <div className="w-full min-w-0 space-y-5 p-4 sm:p-6" dir={ar ? "rtl" : "ltr"}>
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <h1 className="flex items-center gap-3 text-2xl font-black"><Mail className="h-7 w-7 shrink-0 text-primary-600" />{ar ? "البريد الإلكتروني" : "Email"}</h1>
          {status?.connected && <bdi className="break-all text-sm font-semibold text-app-text-secondary" dir="ltr">{status.email}</bdi>}
        </div>
        <p className="mt-1 text-sm text-slate-500">{ar ? "صندوق بريد عملك، مرتبط بحسابك فقط." : "Your work mailbox, linked only to your account."}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2"><a className={buttonClass} href="https://webmail.nilelinklogistics.com/Mondo/lang/sys/login.aspx" target="_blank" rel="noopener noreferrer">{ar ? "فتح الويب ميل" : "Open webmail"}</a>{status?.connected && <button className={buttonClass} onClick={() => setSettings(!settings)}><Settings2 className="h-4 w-4" />{ar ? "إعدادات الربط" : "Connection settings"}</button>}</div>
    </header>
    <div className="flex flex-wrap items-center justify-between gap-3"><AdminHomeLink /><ThemeModeSelect /></div>
    {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}
    {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</div>}
    {!status && <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />{ar ? "جاري التحقق من الاتصال…" : "Checking connection…"}</p>}
    {status?.needsServerSetup && <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900"><h2 className="font-bold">{ar ? "خطوة إعداد مطلوبة على السيرفر" : "Server setup required"}</h2><p className="mt-2 leading-7">{ar ? "ثبّت موصل NileLink Mail Agent على سيرفر Windows، ثم اربط عنوانه الآمن بإعدادات الموقع. بعد نجاح الاتصال، يقدر كل موظف ربط بريده هنا. قراءة الرسائل والإرسال غير متاحين حتى اكتمال هذه الخطوة." : "Install NileLink Mail Agent on the Windows mail server and configure its secure endpoint. Once connected, each employee can link their own mailbox here. Reading and sending are unavailable until setup is complete."}</p></div>}
    {status && (connectionOnly || !status.connected || settings) && <form onSubmit={connect} className="nl-card max-w-2xl space-y-4 p-5">
      <h2 className="text-lg font-bold">{ar ? "ربط بريد العمل" : "Connect your work mailbox"}</h2><p className="text-sm leading-6 text-slate-500">{ar ? "اكتب اسم مستخدم البريد فقط، مثل info، ثم كلمة مرور البريد. تُحفظ كلمة المرور مشفّرة." : "Enter only your mailbox username, such as info, and its password. The password is stored encrypted."}</p>
      <label className="block text-sm font-semibold">{ar ? "اسم مستخدم البريد" : "Mailbox username"}<input type="text" required autoComplete="username" autoCapitalize="none" spellCheck={false} dir="ltr" placeholder="info" value={email} onChange={e => setEmail(e.target.value)} className={cn(inputClass, "mt-2")} disabled={busy || !status.available} /></label>
      <label className="block text-sm font-semibold">{ar ? "كلمة مرور البريد" : "Mailbox password"}<input type="password" required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} className={cn(inputClass, "mt-2")} disabled={busy || !status.available} /></label>
      <div className="flex flex-wrap gap-2"><button type="submit" disabled={busy || !status.available} className={cn(buttonClass, "border-primary-600 bg-primary-600 text-white hover:bg-primary-700")}><ShieldCheck className="h-4 w-4" />{busy ? (ar ? "جاري التحقق…" : "Checking…") : (ar ? "اختبار الاتصال وربط البريد" : "Test and connect")}</button>{status.connected && <button type="button" onClick={() => void disconnect()} disabled={busy} className={cn(buttonClass, "text-rose-600")}><Unplug className="h-4 w-4" />{ar ? "فصل البريد من حسابي" : "Disconnect my mailbox"}</button>}</div>
    </form>}

    {!connectionOnly && status?.available && status.connected && <section className="nl-card min-w-0 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4 dark:border-app-border-strong">
        <div>
          <p className="mt-1 text-xs text-slate-500">{ar ? `${status.unread} رسالة غير مقروءة` : `${status.unread} unread messages`}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 dark:border-app-border-strong dark:bg-app-subtle">
            <button
              type="button"
              onClick={() => { setViewMode("chat"); setMessage(null) }}
              className={cn("inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition", viewMode === "chat" ? "bg-white text-slate-900 shadow-xs dark:bg-app-card dark:text-app-text" : "text-slate-500 hover:text-slate-800")}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              {ar ? "محادثات (شات)" : "Chat Threads"}
            </button>
            <button
              type="button"
              onClick={() => { setViewMode("single"); setSelectedThreadKey(null); setThreadMessages([]) }}
              className={cn("inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition", viewMode === "single" ? "bg-white text-slate-900 shadow-xs dark:bg-app-card dark:text-app-text" : "text-slate-500 hover:text-slate-800")}
            >
              <List className="h-3.5 w-3.5" />
              {ar ? "رسائل فردية" : "Single"}
            </button>
          </div>
          <button className={buttonClass} disabled={loading} onClick={() => void loadList()}><RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />{ar ? "تحديث" : "Refresh"}</button>
          <button className={cn(buttonClass, "border-primary-600 bg-primary-600 text-white hover:bg-primary-700")} onClick={() => compose()}><Plus className="h-4 w-4" />{ar ? "رسالة جديدة" : "Compose"}</button>
        </div>
      </div>

      {folderNav && createPortal(
        <div role="group" aria-label={ar ? "مجلدات البريد" : "Mail folders"} className="my-1 space-y-0.5 border-s border-current/20 ps-2 group-data-[collapsed=true]/mail-folders:border-0 group-data-[collapsed=true]/mail-folders:ps-0">
        {(listing?.folders || [{ path: "INBOX", name: "INBOX", specialUse: "\\Inbox" }]).map(f => {
          const folderView = folderPresentation(f, ar); const Icon = folderView.Icon
          return <button key={f.path} type="button" data-mailbox-folder title={folderView.label} aria-label={folderView.label} aria-pressed={f.path === folder} data-active={f.path === folder} onClick={() => selectFolder(f.path)} className="nl-nav-link flex w-full min-w-0 items-center gap-3 px-3.5 py-2 text-start text-xs font-semibold group-data-[collapsed=true]/mail-folders:justify-center group-data-[collapsed=true]/mail-folders:px-0"><Icon className="h-4 w-4 shrink-0" aria-hidden="true" /><span className="truncate group-data-[collapsed=true]/mail-folders:hidden">{folderView.label}</span></button>
        })}
        </div>, folderNav)}

      <div className="grid min-h-[560px] min-w-0 lg:grid-cols-[minmax(0,clamp(220px,24vw,360px))_minmax(0,1fr)]">
        {/* LEFT LIST */}
        <div className={cn("flex max-h-[min(780px,calc(100vh-230px))] min-h-[560px] flex-col overflow-hidden border-e border-slate-100 dark:border-app-border-strong", hasDetailOpen && "hidden lg:flex")}>
          {loading && !listing && <p className="shrink-0 p-6 text-sm text-slate-500">{ar ? "جاري تحميل الرسائل…" : "Loading messages…"}</p>}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]">
            {viewMode === "chat" ? (
              <>
                {!loading && threads.length === 0 && <p className="p-6 text-sm text-slate-500">{ar ? "لا توجد محادثات في هذا المجلد." : "No conversations in this folder."}</p>}
                {threads.map(thread => {
                  const selected = selectedThreadKey === thread.key
                  const hasUnread = thread.unreadCount > 0
                  return <button
                    key={thread.key}
                    onClick={() => void openThread(thread)}
                    aria-pressed={selected}
                    ref={selected ? selectedRow : undefined}
                    className={cn(
                      "block w-full border-b border-s-[3px] border-b-slate-100 border-s-transparent p-4 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500/60 dark:border-b-app-border-strong",
                      !hasUnread ? "bg-white hover:bg-slate-50 dark:bg-app-card dark:hover:bg-app-subtle/70" : "bg-sky-50/70 hover:bg-sky-100/70 dark:bg-sky-950/30 dark:hover:bg-sky-950/50",
                      selected && "border-s-amber-500 bg-amber-50 ring-1 ring-inset ring-amber-300 dark:border-s-amber-400 dark:bg-amber-950/30 dark:ring-amber-800"
                    )}
                  >
                    <span className="flex min-w-0 items-center justify-between gap-2">
                      <span className={cn("min-w-0 flex-1 truncate text-sm", !hasUnread ? "font-medium text-slate-700 dark:text-app-text-secondary" : "font-bold text-slate-950 dark:text-app-text")}>
                        {thread.counterpart}
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        {thread.messages.length > 1 && (
                          <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-app-muted dark:text-app-text-secondary">
                            {thread.messages.length}
                          </span>
                        )}
                        {hasUnread && <span aria-label={ar ? "غير مقروءة" : "Unread"} className="h-2 w-2 rounded-full bg-primary-500 ring-4 ring-primary-500/10" />}
                      </span>
                    </span>
                    <span className={cn("mt-1 block truncate text-sm", !hasUnread ? "text-slate-500 dark:text-app-text-secondary" : "font-semibold text-slate-800 dark:text-app-text-secondary")}>
                      {thread.subject || (ar ? "بدون عنوان" : "No subject")}
                    </span>
                    <span className="mt-2 block text-[11px] text-slate-400">
                      {thread.latestDate ? new Date(thread.latestDate).toLocaleString(locale) : ""}
                    </span>
                  </button>
                })}
              </>
            ) : (
              <>
                {!loading && listing?.messages.length === 0 && <p className="p-6 text-sm text-slate-500">{ar ? "لا توجد رسائل في هذا المجلد." : "This folder is empty."}</p>}
                {listing?.messages.map(item => {
                  const selected = selectedUid === item.uid
                  return <button key={item.uid} onClick={() => void openMessage(item)} aria-pressed={selected} className={cn(
                    "block w-full border-b border-s-[3px] border-b-slate-100 border-s-transparent p-4 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500/60 dark:border-b-app-border-strong",
                    item.seen ? "bg-white hover:bg-slate-50 dark:bg-app-card dark:hover:bg-app-subtle/70" : "bg-sky-50/70 hover:bg-sky-100/70 dark:bg-sky-950/30 dark:hover:bg-sky-950/50",
                    selected && "border-s-amber-500 bg-amber-50 ring-1 ring-inset ring-amber-300 dark:border-s-amber-400 dark:bg-amber-950/30 dark:ring-amber-800"
                  )} ref={selected ? selectedRow : undefined}><span className="flex min-w-0 items-center justify-between gap-3"><span className={cn("min-w-0 flex-1 truncate text-sm", item.seen ? "font-medium text-slate-600 dark:text-app-text-secondary" : "font-semibold text-slate-950 dark:text-app-text")}>{item.from[0]?.name || item.from[0]?.address || (ar ? "مرسل غير معروف" : "Unknown sender")}</span>{!item.seen && <span aria-label={ar ? "غير مقروءة" : "Unread"} className="h-2 w-2 shrink-0 rounded-full bg-primary-500 ring-4 ring-primary-500/10 dark:bg-primary-400 dark:ring-primary-400/10" />}</span><span className={cn("mt-1.5 block truncate text-sm", item.seen ? "text-slate-500 dark:text-app-text-secondary" : "font-medium text-slate-700 dark:text-app-text-secondary")}>{item.subject || (ar ? "بدون عنوان" : "No subject")}</span><span className="mt-2.5 block text-[11px] text-slate-500 dark:text-app-text-secondary">{item.date ? new Date(item.date).toLocaleString(locale) : ""}</span></button>
                })}
              </>
            )}
          </div>
          <div className="flex justify-between gap-2 border-t border-slate-100 p-3 dark:border-app-border-strong"><button disabled={page === 0 || loading} className={buttonClass} onClick={() => setPage(p => p - 1)}>{ar ? "الأحدث" : "Newer"}</button><button disabled={!listing?.hasMore || loading} className={buttonClass} onClick={() => setPage(p => p + 1)}>{ar ? "الأقدم" : "Older"}</button></div>
        </div>

        {/* RIGHT PANE */}
        <div className={cn("flex max-h-[min(780px,calc(100vh-230px))] min-h-[560px] min-w-0 flex-col bg-[#F7F5F0]/60 dark:bg-app-canvas/40", !hasDetailOpen && "hidden lg:flex")}>
          {reading && <div className="flex flex-1 items-center justify-center gap-2 p-8 text-sm text-slate-500"><Loader2 className="h-5 w-5 animate-spin" />{ar ? "جاري تحميل المحادثة…" : "Loading conversation…"}</div>}

          {!reading && !activeThread && !message && (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-slate-400">
              <MessageSquare className="h-12 w-12" />
              <p>{ar ? "اختر محادثة لعرض الرسائل الواردة والردود كـ شات" : "Select a conversation to view sent and received messages as a chat"}</p>
            </div>
          )}

          {/* CHAT CONVERSATION VIEW */}
          {!reading && activeThread && (
            <>
              {/* Chat Header */}
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white px-5 py-3.5 dark:border-app-border-strong dark:bg-app-card">
                <div className="flex min-w-0 items-center gap-3">
                  <button
                    onClick={() => { readSequence.current++; setSelectedThreadKey(null); setThreadMessages([]) }}
                    className={cn(buttonClass, "lg:hidden")}
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <div className="min-w-0">
                    <h2 className="truncate text-base font-bold text-slate-900 dark:text-app-text">
                      {activeThread.subject || (ar ? "بدون عنوان" : "No subject")}
                    </h2>
                    <p className="truncate text-xs text-slate-500" dir="ltr">
                      {activeThread.counterpart} {activeThread.counterpartEmail ? `<${activeThread.counterpartEmail}>` : ""} · {threadMessages.length} {ar ? "رسائل" : "messages"}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  className={buttonClass}
                  onClick={() => {
                    const last = [...threadMessages].reverse().find(m => !m.outgoing) || threadMessages[threadMessages.length - 1]
                    compose(true, last, last?.folder, last?.uidValidity)
                  }}
                >
                  <Reply className="h-4 w-4" />
                  {ar ? "رد بمرفقات" : "Full reply"}
                </button>
              </div>

              {/* Chat Bubbles Stream */}
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
                {threadMessages.map((msg) => {
                  const key = `${msg.folder}:${msg.uid}`
                  const { main, quoted } = stripQuotedReply(msg.text || "")
                  const showHtml = htmlPreviewMap[key] === true
                  const showQuoted = expandedQuotes[key] === true
                  const senderLabel = msg.outgoing
                    ? (ar ? "أنت" : "You")
                    : (msg.from[0]?.name || msg.from[0]?.address || activeThread.counterpart)

                  return (
                    <div key={key} className={cn("flex flex-col", msg.outgoing ? "items-end" : "items-start")}>
                      <div className="mb-1 flex items-center gap-2 px-1 text-[11px] text-slate-500">
                        <span className="font-semibold text-slate-700 dark:text-app-text-secondary">{senderLabel}</span>
                        <span>·</span>
                        <span>{msg.date ? new Date(msg.date).toLocaleString(locale) : ""}</span>
                      </div>

                      <div
                        className={cn(
                          "max-w-[88%] rounded-2xl px-4 py-3 shadow-xs sm:max-w-[78%]",
                          msg.outgoing
                            ? "rounded-ee-sm bg-[#141413] text-white dark:bg-[#C2522B]"
                            : "rounded-es-sm border border-slate-200/90 bg-white text-slate-900 dark:border-app-border-strong dark:bg-app-card dark:text-app-text"
                        )}
                      >
                        {showHtml && msg.html ? (
                          <iframe
                            title={msg.subject || "Email HTML"}
                            sandbox=""
                            referrerPolicy="no-referrer"
                            className="min-h-[320px] w-full min-w-[260px] rounded-lg border border-slate-200 bg-white"
                            srcDoc={`<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; font-src data:; media-src https: data:; form-action 'none'; base-uri 'none'"><style>html,body{margin:0;padding:10px;font:13px/1.6 system-ui,sans-serif;overflow-wrap:anywhere}img{max-width:100%;height:auto}table{max-width:100%;border-collapse:collapse}</style></head><body>${msg.html}</body></html>`}
                          />
                        ) : (
                          <div dir="auto" className="whitespace-pre-wrap break-words text-sm leading-6 [overflow-wrap:anywhere]">
                            {main || msg.text || (ar ? "(محتوى HTML)" : "(HTML content)")}
                          </div>
                        )}

                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          {quoted && !showHtml && (
                            <button
                              type="button"
                              onClick={() => setExpandedQuotes(prev => ({ ...prev, [key]: !prev[key] }))}
                              className={cn(
                                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
                                msg.outgoing ? "bg-white/15 text-white/85 hover:bg-white/25" : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-app-subtle dark:text-app-text-secondary"
                              )}
                            >
                              <ChevronDown className={cn("h-3 w-3 transition-transform", showQuoted && "rotate-180")} />
                              {showQuoted ? (ar ? "إخفاء المقتبس" : "Hide quoted") : (ar ? "عرض الرسالة السابقة" : "Show quoted")}
                            </button>
                          )}
                          {msg.html && (
                            <button
                              type="button"
                              onClick={() => setHtmlPreviewMap(prev => ({ ...prev, [key]: !prev[key] }))}
                              className={cn(
                                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
                                msg.outgoing ? "bg-white/15 text-white/85 hover:bg-white/25" : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-app-subtle dark:text-app-text-secondary"
                              )}
                            >
                              <Code2 className="h-3 w-3" />
                              {showHtml ? (ar ? "نص الشات" : "Chat text") : (ar ? "عرض التصميم الأصلي" : "Original HTML")}
                            </button>
                          )}
                        </div>

                        {showQuoted && quoted && !showHtml && (
                          <div
                            dir="auto"
                            className={cn(
                              "mt-2 whitespace-pre-wrap break-words border-s-2 ps-3 text-xs leading-5",
                              msg.outgoing ? "border-white/30 text-white/75" : "border-slate-300 text-slate-500 dark:border-app-border dark:text-app-text-secondary"
                            )}
                          >
                            {quoted}
                          </div>
                        )}

                        {msg.attachments.length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-1.5 border-t border-current/10 pt-2.5">
                            {msg.attachments.map(a => (
                              <a
                                key={a.index}
                                href={`/api/admin/mailbox?action=attachment&folder=${encodeURIComponent(msg.folder)}&uid=${msg.uid}&uidValidity=${msg.uidValidity}&index=${a.index}`}
                                className={cn(
                                  "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium",
                                  msg.outgoing ? "bg-white/15 text-white hover:bg-white/25" : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-app-subtle dark:text-app-text-secondary"
                                )}
                              >
                                <Paperclip className="h-3.5 w-3.5" />
                                {a.name} · {Math.ceil(a.size / 1024)} KB
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })}
                <div ref={chatEndRef} />
              </div>

              {/* Inline Chat Quick-Reply Bar */}
              <form onSubmit={sendQuickReply} className="shrink-0 border-t border-slate-200/80 bg-white p-3 sm:p-4 dark:border-app-border-strong dark:bg-app-card">
                <div className="flex items-end gap-2">
                  <textarea
                    rows={2}
                    dir="auto"
                    value={quickReply}
                    onChange={e => setQuickReply(e.target.value)}
                    onKeyDown={e => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); void sendQuickReply(e) } }}
                    placeholder={ar ? "اكتب ردك هنا... (Ctrl+Enter للإرسال السريع)" : "Write your reply here... (Ctrl+Enter to send)"}
                    disabled={quickSending}
                    className={cn(inputClass, "resize-none py-2")}
                  />
                  <button
                    type="button"
                    onClick={() => setQuickSig(v => !v)}
                    title={ar ? "تضمين التوقيع الإلكتروني" : "Include signature"}
                    className={cn(buttonClass, "shrink-0", quickSig && "border-amber-400 bg-amber-50 text-amber-900")}
                  >
                    <PenLine className="h-4 w-4" />
                  </button>
                  <button
                    type="submit"
                    disabled={quickSending || !quickReply.trim()}
                    className={cn(buttonClass, "shrink-0 border-[#C2522B] bg-[#C2522B] text-white hover:bg-[#A94422]")}
                  >
                    {quickSending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    <span className="hidden sm:inline">{ar ? "إرسال" : "Send"}</span>
                  </button>
                </div>
              </form>
            </>
          )}

          {/* SINGLE MESSAGE VIEW (Fallback mode) */}
          {!reading && message && (
            <div className="flex-1 overflow-y-auto bg-white p-5 sm:p-7 dark:bg-app-card">
              <button onClick={() => { readSequence.current++; setMessage(null) }} className={cn(buttonClass, "mb-4 lg:hidden")}><ArrowLeft className="h-4 w-4" />{ar ? "العودة للرسائل" : "Back to messages"}</button>
              <div className="flex flex-wrap justify-between gap-3"><h2 className="break-words text-xl font-bold">{message.subject || (ar ? "بدون عنوان" : "No subject")}</h2><button className={buttonClass} onClick={() => compose(true)}><Reply className="h-4 w-4" />{ar ? "رد" : "Reply"}</button></div>
              <div className="my-4 space-y-1 border-b border-slate-100 pb-4 text-xs text-slate-500 dark:border-app-border-strong"><p dir="auto">{ar ? "من: " : "From: "}{message.from.map(a => `${a.name} <${a.address}>`).join(", ")}</p><p dir="auto">{ar ? "إلى: " : "To: "}{message.to.map(a => a.address).join(", ")}</p>{message.date && <p>{new Date(message.date).toLocaleString(locale)}</p>}</div>
              {message.html ? <iframe title={message.subject || (ar ? "محتوى البريد" : "Email content")} sandbox="" referrerPolicy="no-referrer" className="min-h-[520px] w-full rounded-lg border border-slate-100 bg-white dark:border-app-border-strong" srcDoc={`<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; font-src data:; media-src https: data:; form-action 'none'; base-uri 'none'"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;padding:12px;font:14px/1.6 system-ui,sans-serif;overflow-wrap:anywhere}img{max-width:100%;height:auto}table{max-width:100%;border-collapse:collapse}pre{white-space:pre-wrap}a{overflow-wrap:anywhere}</style></head><body>${message.html}</body></html>`} /> : <div dir="auto" className="whitespace-pre-wrap break-words text-sm leading-7 [overflow-wrap:anywhere]">{message.text || (ar ? "لا تحتوي الرسالة على نص قابل للعرض." : "This message has no displayable text.")}</div>}
              {message.attachments.length > 0 && <div className="mt-6 flex flex-wrap gap-2 border-t border-slate-100 pt-4 dark:border-app-border-strong">{message.attachments.map(a => <a key={a.index} className={buttonClass} href={`/api/admin/mailbox?action=attachment&folder=${encodeURIComponent(folder)}&uid=${message.uid}&uidValidity=${listing?.uidValidity}&index=${a.index}`}><Paperclip className="h-4 w-4" />{a.name} · {Math.ceil(a.size / 1024)} KB</a>)}</div>}
            </div>
          )}
        </div>
      </div>
    </section>}

    {draft && <div className="fixed inset-0 z-50 overflow-y-auto overflow-x-hidden overscroll-contain bg-slate-950/50 p-3 sm:p-8"><form onSubmit={send} role="dialog" aria-modal="true" aria-label={ar ? "كتابة رسالة" : "Compose message"} className="mx-auto box-border max-h-[calc(100dvh-1.5rem)] w-full min-w-0 max-w-3xl space-y-4 overflow-y-auto overflow-x-hidden rounded-2xl bg-white p-4 shadow-xl sm:max-h-[calc(100dvh-4rem)] sm:p-5 dark:bg-app-card"><div className="flex items-center justify-between"><h2 className="text-lg font-bold">{draft.reply ? (ar ? "الرد على الرسالة" : "Reply") : (ar ? "رسالة جديدة" : "New message")}</h2><button type="button" disabled={sending || attaching} onClick={() => setDraft(null)} aria-label={ar ? "إغلاق" : "Close"} className={buttonClass}><X className="h-4 w-4" /></button></div><p className="text-xs text-slate-500">{ar ? "من: " : "From: "}{status?.email}</p>{error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}<fieldset disabled={sending || attaching || uncertain} className="min-w-0 space-y-3"><label className="block min-w-0 text-sm">{ar ? "إلى (افصل العناوين بفاصلة)" : "To (comma-separated)"}<input required dir="ltr" className={cn(inputClass, "mt-1")} value={draft.to} onChange={e => setDraft({ ...draft, to: e.target.value })} /></label><label className="block text-sm">CC<input dir="ltr" className={cn(inputClass, "mt-1")} value={draft.cc} onChange={e => setDraft({ ...draft, cc: e.target.value })} /></label><label className="block text-sm">{ar ? "الموضوع" : "Subject"}<input maxLength={250} className={cn(inputClass, "mt-1")} value={draft.subject} onChange={e => setDraft({ ...draft, subject: e.target.value })} /></label><label className="block text-sm">{ar ? "الرسالة" : "Message"}<textarea rows={10} maxLength={100000} dir="auto" className={cn(inputClass, "mt-1 resize-y")} value={draft.text} onChange={e => setDraft({ ...draft, text: e.target.value })} /></label><div className="space-y-2"><button type="button" className={cn(buttonClass, draft.includeSignature && "border-amber-400 bg-amber-50 text-amber-900 dark:bg-amber-950/30 dark:text-amber-100")} onClick={() => setDraft({ ...draft, includeSignature: !draft.includeSignature })}><PenLine className="h-4 w-4" />{draft.includeSignature ? (ar ? "إزالة التوقيع الإلكتروني" : "Remove electronic signature") : (ar ? "إدراج التوقيع الإلكتروني" : "Insert electronic signature")}</button>{draft.includeSignature && <div className="max-w-full overflow-x-auto rounded-lg border border-slate-200 bg-white p-3" dir="auto"><div dangerouslySetInnerHTML={{ __html: getCompanyEmailSignature(ar ? "ar" : "en").html }} /></div>}</div>{draft.quote && <blockquote className="max-h-36 overflow-auto rounded-lg border-s-2 border-slate-300 bg-slate-50 p-3 text-xs leading-6 text-slate-600 dark:border-app-border dark:bg-app-subtle dark:text-app-text-secondary" dir="auto">{draft.quote}</blockquote>}<label className="inline-flex cursor-pointer items-center gap-2 text-sm text-primary-600"><Paperclip className="h-4 w-4" />{ar ? "إرفاق ملفات (حتى 5 ميجابايت إجمالًا)" : "Attach files (5 MB total)"}<input type="file" multiple className="sr-only" onChange={e => { void attach(e.target.files); e.target.value = "" }} /></label><div className="flex flex-wrap gap-2">{draft.attachments.map((a, i) => <button type="button" className={buttonClass} key={i} onClick={() => setDraft({ ...draft, attachments: draft.attachments.filter((_, index) => index !== i) })}>{a.name}<X className="h-3 w-3" /></button>)}</div></fieldset><div className="flex items-center justify-between border-t border-slate-100 pt-4 dark:border-app-border-strong"><p className="text-xs text-slate-500">{ar ? "القبول للإرسال لا يضمن الوصول إلى صندوق الوارد." : "Server acceptance does not guarantee inbox delivery."}</p><button type="submit" disabled={sending || attaching || uncertain || (!draft.text.trim() && !draft.quote?.trim() && !draft.includeSignature)} className={cn(buttonClass, "border-primary-600 bg-primary-600 text-white hover:bg-primary-700")}>{sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}{ar ? "إرسال" : "Send"}</button></div></form></div>}
  </div>
}
