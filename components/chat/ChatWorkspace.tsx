"use client"

import "./chat-workspace.css"
import { useCallback, useEffect, useRef, useState } from "react"
import { useLocale } from "next-intl"
import {
  MessageSquare,
  Search,
  Plus,
  Users,
  Send,
  Check,
  Reply,
  X,
  ArrowRight,
  Loader2,
  Settings,
  RefreshCw,
  UserRound,
  Paperclip,
  Mic,
  Square,
  Trash2,
  Pencil,
  FileText,
  Ban,
  Download,
} from "lucide-react"
import { messageReceipt } from "@/lib/chat/receipts"
import type { MemberReceipt } from "@/lib/chat/receipts"
import { MessageReceipt } from "./MessageReceipt"

interface Person {
  id: string
  name: string
  username: string
  role: string
  status: string
  company?: string
}

interface Conversation {
  id: string
  kind: "direct" | "group"
  title: string
  members: Person[]
  ownerId: string
  unread: number
  lastMessage: string
  lastSenderId?: string
  updatedAt: string
  canManage: boolean
}

interface ChatAttachment {
  id: string
  name: string
  mimeType: string
  size: number
  kind: "image" | "audio" | "file"
  durationSec?: number
  url: string
}

interface Message {
  _id: string
  conversationId: string
  senderId: string
  sender: Person
  text: string
  sequence: number
  createdAt: string
  updatedAt?: string
  editedAt?: string
  deletedAt?: string
  isDeleted?: boolean
  attachment?: ChatAttachment | null
  clientMessageId: string
  recipientIds?: string[]
  replyTo?: { id: string; name: string; text: string } | null
}

interface Draft {
  id: string
  text: string
  reply?: Message
  failed: boolean
  conversationId: string
  attachmentLabel?: string
}

const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024
const field =
  "w-full rounded-xl border border-[var(--nl-border)] bg-[var(--nl-bg-card)] px-3 py-2.5 text-sm text-[var(--nl-text)] outline-none focus:border-[var(--nl-accent)]"

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
}

export function ChatWorkspace({ portal = false }: { portal?: boolean }) {
  const ar = useLocale() === "ar"
  const t = useCallback((a: string, b: string) => (ar ? a : b), [ar])

  const [rooms, setRooms] = useState<Conversation[]>([])
  const [user, setUser] = useState<Person | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [search, setSearch] = useState("")
  const [messages, setMessages] = useState<Message[]>([])
  const [readBy, setReadBy] = useState<MemberReceipt[]>([])
  const [pending, setPending] = useState<Draft[]>([])
  const [text, setText] = useState("")
  const [reply, setReply] = useState<Message | undefined>()
  const [editing, setEditing] = useState<Message | null>(null)
  const [attachedFile, setAttachedFile] = useState<File | null>(null)
  const [attachedPreviewUrl, setAttachedPreviewUrl] = useState<string | null>(null)
  const [recording, setRecording] = useState(false)
  const [recordSeconds, setRecordSeconds] = useState(0)
  const [sending, setSending] = useState(false)
  const [mutatingId, setMutatingId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [threadLoading, setThreadLoading] = useState(false)
  const [older, setOlder] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [error, setError] = useState("")

  const [modal, setModal] = useState<"create" | "manage" | null>(null)
  const [group, setGroup] = useState(false)
  const [title, setTitle] = useState("")
  const [directorySearch, setDirectorySearch] = useState("")
  const [directory, setDirectory] = useState<Person[]>([])
  const [chosen, setChosen] = useState<Person[]>([])
  const [saving, setSaving] = useState(false)
  const [directoryLoading, setDirectoryLoading] = useState(false)
  const [modalError, setModalError] = useState("")

  const list = useRef<HTMLDivElement>(null)
  const nearBottom = useRef(true)
  const current = useRef<string | null>(null)
  const textarea = useRef<HTMLTextAreaElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const mediaChunksRef = useRef<Blob[]>([])
  const mediaStreamRef = useRef<MediaStream | null>(null)
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const recordDurationRef = useRef<number>(0)
  const cancelRecordingRef = useRef<boolean>(false)

  const term = search.trim().toLocaleLowerCase()
  const filteredRooms = rooms.filter((item) =>
    [item.title, item.lastMessage, ...item.members.map((person) => person.name)].some((value) =>
      value?.toLocaleLowerCase().includes(term)
    )
  )
  const room = rooms.find((item) => item.id === selected)
  const isStaff = user?.role === "staff" || user?.role === "super_admin"
  const signalChange = () => window.dispatchEvent(new Event("chat-updated"))

  const api = async (body: unknown) => {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    })
    const data = await response.json()
    if (!response.ok) throw Error(data.error || "Chat unavailable")
    return data
  }

  const clearAttachment = useCallback(() => {
    setAttachedFile(null)
    setAttachedPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev)
      return null
    })
    if (fileInput.current) fileInput.current.value = ""
  }, [])

  const stopTracks = useCallback(() => {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current)
      recordTimerRef.current = null
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop())
      mediaStreamRef.current = null
    }
  }, [])

  useEffect(() => {
    return () => {
      stopTracks()
      if (attachedPreviewUrl) URL.revokeObjectURL(attachedPreviewUrl)
    }
  }, [stopTracks, attachedPreviewUrl])

  const refreshRooms = async (signal?: AbortSignal) => {
    const response = await fetch("/api/chat", { cache: "no-store", signal })
    if (!response.ok) throw Error("unavailable")
    const data = await response.json()
    if (signal?.aborted) return
    setRooms(data.conversations)
    setUser(data.user)
    setLoading(false)
  }

  useEffect(() => {
    const controller = new AbortController()
    const run = async () => {
      if (document.hidden) return
      try {
        await refreshRooms(controller.signal)
        setError("")
      } catch {
        if (!controller.signal.aborted) {
          setLoading(false)
          setError(t("تعذر تحديث المحادثات. حاول مرة أخرى.", "Could not refresh conversations. Please retry."))
        }
      }
    }
    void run()
    const timer = setInterval(run, 10000)
    window.addEventListener("chat-updated", run)
    return () => {
      controller.abort()
      clearInterval(timer)
      window.removeEventListener("chat-updated", run)
    }
  }, [ar, t])

  useEffect(() => {
    current.current = selected
    setMessages([])
    setReadBy([])
    setReply(undefined)
    setEditing(null)
    setText("")
    clearAttachment()
    setOlder(false)
    nearBottom.current = true
    if (!selected) return

    const controller = new AbortController()
    let cursor = 0
    let lastSync = ""
    let busy = false
    setThreadLoading(true)

    const run = async () => {
      if (busy || document.hidden) return
      busy = true
      try {
        const params = new URLSearchParams({ action: "messages", conversationId: selected })
        if (cursor) {
          params.set("after", String(cursor))
          if (lastSync) params.set("updatedAfter", lastSync)
        }
        const response = await fetch(`/api/chat?${params.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        })
        if (response.status === 404) {
          setSelected(null)
          signalChange()
          return
        }
        if (!response.ok) throw Error("unavailable")
        const data = await response.json()
        if (controller.signal.aborted) return
        if (!cursor) setOlder(data.hasMore)
        if (data.serverTime) lastSync = data.serverTime
        if (data.messages.length) {
          cursor = Math.max(cursor, ...data.messages.map((message: Message) => message.sequence))
          setMessages((previous) =>
            [...new Map([...previous, ...data.messages].map((message: Message) => [message._id, message])).values()].sort(
              (a, b) => a.sequence - b.sequence
            )
          )
          setPending((previous) =>
            previous.filter((draft) => !data.messages.some((message: Message) => message.clientMessageId === draft.id))
          )
        }
        setReadBy(data.readBy)
        setThreadLoading(false)
        setError("")
        if (cursor) await api({ action: "delivered", receipts: [{ conversationId: selected, sequence: cursor }] })
        if (cursor && nearBottom.current && document.hasFocus()) {
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
          if (!controller.signal.aborted && !document.hidden && document.hasFocus() && nearBottom.current && current.current === selected) {
            await api({ action: "read", conversationId: selected, sequence: cursor })
            setRooms((previous) => previous.map((item) => (item.id === selected ? { ...item, unread: 0 } : item)))
            signalChange()
          }
        }
      } catch {
        if (!controller.signal.aborted) {
          setThreadLoading(false)
          setError(t("الاتصال انقطع. بنحاول نحدّث المحادثة.", "Connection interrupted. Retrying conversation updates."))
        }
      } finally {
        busy = false
      }
    }

    void run()
    const timer = setInterval(run, 4000)
    document.addEventListener("visibilitychange", run)
    window.addEventListener("focus", run)
    return () => {
      controller.abort()
      clearInterval(timer)
      document.removeEventListener("visibilitychange", run)
      window.removeEventListener("focus", run)
    }
  }, [selected, ar, t, clearAttachment])

  useEffect(() => {
    if (nearBottom.current) list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "auto" })
  }, [messages, pending, selected])

  useEffect(() => {
    if (!modal) return
    const controller = new AbortController()
    setDirectoryLoading(true)
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/chat?action=directory&group=${group || modal === "manage"}&q=${encodeURIComponent(directorySearch)}`,
          { cache: "no-store", signal: controller.signal }
        )
        if (!response.ok) throw Error("unavailable")
        const data = await response.json()
        if (!controller.signal.aborted) setDirectory(data.people)
      } catch {
        if (!controller.signal.aborted) setModalError(t("تعذر تحميل الأشخاص", "Could not load people"))
      } finally {
        if (!controller.signal.aborted) setDirectoryLoading(false)
      }
    }, 200)
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [modal, directorySearch, group, ar, t])

  const select = (id: string) => {
    setSelected(id)
    setError("")
  }

  const sendMediaFile = async (file: File, caption: string, durationSec?: number) => {
    if (!selected || !user) return
    const clientMessageId = crypto.randomUUID()
    const label = file.type.startsWith("audio/")
      ? t("رسالة صوتية", "Voice message")
      : file.type.startsWith("image/")
        ? t("صورة", "Image")
        : file.name
    const draft: Draft = {
      id: clientMessageId,
      text: caption || label,
      reply,
      failed: false,
      conversationId: selected,
      attachmentLabel: label,
    }
    setPending((previous) => [...previous, draft])
    setText("")
    setReply(undefined)
    clearAttachment()
    nearBottom.current = true
    setSending(true)
    try {
      const form = new FormData()
      form.append("conversationId", selected)
      form.append("clientMessageId", clientMessageId)
      form.append("file", file)
      if (caption) form.append("text", caption)
      if (draft.reply) form.append("replyTo", draft.reply._id)
      if (durationSec && durationSec > 0) form.append("durationSec", String(Math.round(durationSec)))

      const response = await fetch("/api/chat", { method: "POST", body: form })
      const data = await response.json()
      if (!response.ok) throw Error(data.error || t("فشل رفع المرفق", "Attachment upload failed"))
      if (current.current === selected) {
        setMessages((previous) =>
          [...new Map([...previous, data.message].map((v: Message) => [v._id, v])).values()].sort(
            (a, b) => a.sequence - b.sequence
          )
        )
      }
      setPending((previous) => previous.filter((v) => v.id !== clientMessageId))
      signalChange()
    } catch (err) {
      setPending((previous) => previous.filter((v) => v.id !== clientMessageId))
      setError(err instanceof Error ? err.message : t("تعذر إرسال المرفق", "Could not send attachment"))
    } finally {
      setSending(false)
      textarea.current?.focus()
    }
  }

  const send = async (draft?: Draft) => {
    if (!selected || !user || sending) return

    // Handle Edit mode
    if (editing && !draft) {
      const nextText = text.trim()
      if (!nextText) return
      setSending(true)
      try {
        const data = await api({
          action: "edit",
          conversationId: selected,
          messageId: editing._id,
          text: nextText,
        })
        setMessages((previous) => previous.map((m) => (m._id === editing._id ? data.message : m)))
        setEditing(null)
        setText("")
        signalChange()
      } catch (err) {
        setError(err instanceof Error ? err.message : t("تعذر تعديل الرسالة", "Could not edit message"))
      } finally {
        setSending(false)
        textarea.current?.focus()
      }
      return
    }

    // Handle attached file (image / audio / document)
    if (attachedFile && !draft) {
      await sendMediaFile(attachedFile, text.trim())
      return
    }

    const item = draft || {
      id: crypto.randomUUID(),
      text: text.trim(),
      reply,
      failed: false,
      conversationId: selected,
    }
    if (!item.text) return
    if (!draft) {
      setPending((previous) => [...previous, item])
      setText("")
      setReply(undefined)
      nearBottom.current = true
    } else {
      setPending((previous) => previous.map((value) => (value.id === item.id ? { ...value, failed: false } : value)))
    }
    setSending(true)
    try {
      const data = await api({
        action: "send",
        conversationId: item.conversationId,
        text: item.text,
        clientMessageId: item.id,
        ...(item.reply ? { replyTo: item.reply._id } : {}),
      })
      if (current.current === item.conversationId) {
        setMessages((previous) =>
          [...new Map([...previous, data.message].map((value: Message) => [value._id, value])).values()].sort(
            (a, b) => a.sequence - b.sequence
          )
        )
      }
      setPending((previous) => previous.filter((value) => value.id !== item.id))
      signalChange()
    } catch {
      setPending((previous) => previous.map((value) => (value.id === item.id ? { ...value, failed: true } : value)))
    } finally {
      setSending(false)
      textarea.current?.focus()
    }
  }

  const handleFilePick = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    if (file.size > MAX_ATTACHMENT_BYTES) {
      setError(t("الحد الأقصى لحجم الملف هو 4 ميجابايت", "Maximum attachment size is 4 MB"))
      event.target.value = ""
      return
    }
    setError("")
    setEditing(null)
    setAttachedFile(file)
    if (file.type.startsWith("image/")) {
      const url = URL.createObjectURL(file)
      setAttachedPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev)
        return url
      })
    } else {
      setAttachedPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev)
        return null
      })
    }
  }

  const startVoiceRecording = async () => {
    if (recording || sending || !selected) return
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError(t("متصفحك لا يدعم التسجيل الصوتي", "Your browser does not support voice recording"))
      return
    }
    try {
      setError("")
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      mediaStreamRef.current = stream
      const preferredMime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/mp4")
          ? "audio/mp4"
          : ""
      const recorder = preferredMime ? new MediaRecorder(stream, { mimeType: preferredMime }) : new MediaRecorder(stream)
      mediaRecorderRef.current = recorder
      mediaChunksRef.current = []
      cancelRecordingRef.current = false
      recordDurationRef.current = 0
      setRecordSeconds(0)
      setRecording(true)

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) mediaChunksRef.current.push(ev.data)
      }
      recorder.onstop = () => {
        const wasCancelled = cancelRecordingRef.current
        const duration = Math.max(1, recordDurationRef.current)
        const mimeType = recorder.mimeType || "audio/webm"
        const blob = new Blob(mediaChunksRef.current, { type: mimeType })
        stopTracks()
        setRecording(false)
        setRecordSeconds(0)
        if (!wasCancelled && blob.size > 0) {
          const ext = mimeType.includes("mp4") ? "m4a" : mimeType.includes("ogg") ? "ogg" : "webm"
          const voiceFile = new File([blob], `voice-${Date.now()}.${ext}`, { type: mimeType })
          void sendMediaFile(voiceFile, "", duration)
        }
      }

      recorder.start()
      recordTimerRef.current = setInterval(() => {
        recordDurationRef.current += 1
        setRecordSeconds(recordDurationRef.current)
      }, 1000)
    } catch {
      stopTracks()
      setRecording(false)
      setError(t("تعذر الوصول للميكروفون. تأكد من صلاحية الصوت.", "Could not access microphone. Please allow microphone permission."))
    }
  }

  const stopVoiceRecording = (cancel: boolean) => {
    cancelRecordingRef.current = cancel
    const recorder = mediaRecorderRef.current
    if (recorder && recorder.state !== "inactive") {
      recorder.stop()
    } else {
      stopTracks()
      setRecording(false)
      setRecordSeconds(0)
    }
  }

  const startEdit = (message: Message) => {
    if (message.isDeleted || message.deletedAt) return
    clearAttachment()
    setReply(undefined)
    setEditing(message)
    setText(message.text)
    textarea.current?.focus()
  }

  const deleteMessage = async (message: Message) => {
    if (!selected || mutatingId) return
    const ok = window.confirm(
      t("هل تريد حذف هذه الرسالة؟ سيظهر للطرف الآخر أنه تم حذفها.", "Delete this message? The other side will see that it was deleted.")
    )
    if (!ok) return
    setMutatingId(message._id)
    try {
      const data = await api({
        action: "delete",
        conversationId: selected,
        messageId: message._id,
      })
      setMessages((previous) => previous.map((m) => (m._id === message._id ? data.message : m)))
      if (editing?._id === message._id) {
        setEditing(null)
        setText("")
      }
      signalChange()
    } catch (err) {
      setError(err instanceof Error ? err.message : t("تعذر حذف الرسالة", "Could not delete message"))
    } finally {
      setMutatingId(null)
    }
  }

  const loadOlder = async () => {
    if (!selected || !messages.length || loadingOlder) return
    setLoadingOlder(true)
    const id = selected
    const height = list.current?.scrollHeight || 0
    try {
      const response = await fetch(
        `/api/chat?action=messages&conversationId=${encodeURIComponent(id)}&before=${messages[0].sequence}`,
        { cache: "no-store" }
      )
      if (!response.ok) throw Error("unavailable")
      const data = await response.json()
      if (current.current !== id) return
      nearBottom.current = false
      setMessages((previous) => [...data.messages, ...previous])
      setOlder(data.hasMore)
      requestAnimationFrame(() => {
        if (list.current) list.current.scrollTop = list.current.scrollHeight - height
      })
    } catch {
      setError(t("تعذر تحميل الرسائل الأقدم", "Could not load older messages"))
    } finally {
      setLoadingOlder(false)
    }
  }

  const openModal = (mode: "create" | "manage") => {
    setModal(mode)
    setGroup(mode === "manage")
    setTitle(mode === "manage" ? room?.title || "" : "")
    setChosen(mode === "manage" ? room?.members || [] : [])
    setDirectorySearch("")
    setModalError("")
  }

  const save = async () => {
    setSaving(true)
    setModalError("")
    try {
      if (modal === "manage" && room) {
        await api({
          action: "manage",
          conversationId: room.id,
          title,
          add: chosen.filter((p) => !room.members.some((m) => m.id === p.id)).map((p) => p.id),
          remove: room.members.filter((m) => !chosen.some((p) => p.id === m.id)).map((p) => p.id),
        })
      } else {
        const data = await api({
          action: "create",
          kind: group ? "group" : "direct",
          ...(group ? { title } : {}),
          userIds: chosen.map((p) => p.id),
        })
        setSelected(data.id)
      }
      await refreshRooms()
      setModal(null)
      signalChange()
    } catch (error) {
      setModalError(error instanceof Error ? error.message : t("تعذر حفظ المحادثة", "Could not save conversation"))
    } finally {
      setSaving(false)
    }
  }

  const role = (person: Person) =>
    person.role === "super_admin" ? t("أدمن", "Admin") : person.role === "staff" ? t("موظف", "Staff") : t("عميل", "Customer")
  const time = (date: string) =>
    new Intl.DateTimeFormat(ar ? "ar-EG" : "en-GB", {
      timeZone: "Africa/Cairo",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(date))

  const formatLastMessage = (raw: string) => {
    if (raw === "[deleted]") return t("تم حذف الرسالة", "Message deleted")
    return raw || t("ابدأ المحادثة", "Start the conversation")
  }

  return (
    <div
      className={`nl-chat nl-table-panel flex ${portal ? "h-[calc(100dvh-10.5rem)] md:h-[calc(100dvh-7rem)]" : "h-[calc(100dvh-7rem)]"} min-h-[350px] min-w-0 flex-col overflow-hidden`}
    >
      {error && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300"
        >
          <span>{error}</span>
          <button onClick={() => void refreshRooms().catch(() => {})} aria-label={t("إعادة المحاولة", "Retry")}>
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        <aside className={`${selected ? "hidden md:flex" : "flex"} w-full shrink-0 flex-col border-e border-[var(--nl-border)] md:w-80 lg:w-96`}>
          <div className="space-y-3 border-b border-[var(--nl-border)] p-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-[var(--nl-text)]">{t("المحادثات", "Messages")}</h2>
                <p className="mt-0.5 text-[11px] text-[var(--nl-text-muted)]">
                  {t("تواصل واضح، في مكان واحد", "Keep every conversation together")}
                </p>
              </div>
              {isStaff && (
                <button
                  onClick={() => openModal("create")}
                  title={t("محادثة جديدة", "New conversation")}
                  aria-label={t("محادثة جديدة", "New conversation")}
                  className="nl-action rounded-xl p-2.5"
                >
                  <Plus className="h-4 w-4" />
                </button>
              )}
            </div>
            <label className="relative block">
              <span className="sr-only">{t("بحث في المحادثات", "Search conversations")}</span>
              <Search className="absolute start-3 top-3 h-4 w-4 text-[var(--nl-text-tertiary)]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("ابحث عن شخص أو مجموعة…", "Find a person or group…")}
                className={`${field} ps-9`}
              />
            </label>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {loading ? (
              <div className="flex justify-center p-12">
                <Loader2 className="h-5 w-5 animate-spin text-[var(--nl-accent)]" />
              </div>
            ) : (
              filteredRooms.map((item) => (
                <button
                  key={item.id}
                  onClick={() => select(item.id)}
                  aria-current={selected === item.id ? "true" : undefined}
                  className={`mb-1 flex w-full items-center gap-3 rounded-xl p-3 text-start transition-colors ${selected === item.id ? "bg-[var(--nl-accent-soft)]" : "hover:bg-[var(--nl-bg-surface)]"}`}
                >
                  <span
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${item.kind === "group" ? "bg-[#35587a]/15 text-[#35587a] dark:bg-[#93b4d4]/15 dark:text-[#93b4d4]" : "bg-[var(--nl-accent-soft)] text-[var(--nl-accent)]"}`}
                  >
                    {item.kind === "group" ? <Users className="h-5 w-5" /> : <span className="text-sm font-bold">{item.title.slice(0, 2).toUpperCase()}</span>}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-[var(--nl-text)]">{item.title}</span>
                      <time className="shrink-0 text-[10px] text-[var(--nl-text-tertiary)]">{time(item.updatedAt)}</time>
                    </span>
                    <span className="mt-1 flex items-center justify-between gap-2">
                      <span className="truncate text-xs text-[var(--nl-text-muted)]">{formatLastMessage(item.lastMessage)}</span>
                      {item.unread > 0 && (
                        <span className="min-w-5 rounded-full bg-[var(--nl-accent)] px-1.5 text-center text-[10px] leading-5 text-[var(--nl-on-accent)]">
                          {item.unread > 99 ? "99+" : item.unread}
                        </span>
                      )}
                    </span>
                  </span>
                </button>
              ))
            )}
            {!loading && !error && rooms.length > 0 && filteredRooms.length === 0 && (
              <p role="status" className="p-6 text-center text-sm text-[var(--nl-text-muted)]">
                {t("لا توجد محادثات مطابقة", "No matching conversations")}
              </p>
            )}
            {!loading && !error && !rooms.length && (
              <div className="p-8 text-center">
                <MessageSquare className="mx-auto mb-3 h-8 w-8 text-[var(--nl-text-tertiary)]" />
                <p className="text-sm text-[var(--nl-text-muted)]">
                  {isStaff
                    ? t("ابدأ محادثة مع موظف أو عميل", "Start a conversation with a colleague or customer")
                    : t("ستظهر هنا محادثاتك مع فريق العمل", "Your conversations with the team will appear here")}
                </p>
              </div>
            )}
          </div>
        </aside>

        <section className={`${selected ? "flex" : "hidden md:flex"} min-w-0 flex-1 flex-col`}>
          {room ? (
            <>
              <div className="flex min-h-16 shrink-0 items-center gap-3 border-b border-[var(--nl-border)] px-4 py-3">
                <button
                  onClick={() => setSelected(null)}
                  aria-label={t("الرجوع للمحادثات", "Back to conversations")}
                  className="rounded-lg p-1.5 text-[var(--nl-text-muted)] md:hidden"
                >
                  <ArrowRight className="h-5 w-5 ltr:rotate-180" />
                </button>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--nl-accent-soft)] text-[var(--nl-accent)]">
                  {room.kind === "group" ? <Users className="h-5 w-5" /> : <UserRound className="h-5 w-5" />}
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-sm font-bold text-[var(--nl-text)]">{room.title}</h3>
                  <p className="mt-0.5 truncate text-[11px] text-[var(--nl-text-muted)]">
                    {room.kind === "group"
                      ? `${room.members.length} ${t("أعضاء · مجموعة داخلية", "members · Internal group")}`
                      : room.members
                          .filter((p) => p.id !== user?.id)
                          .map((p) => role(p))
                          .join(" · ")}
                  </p>
                </div>
                {room.canManage && (
                  <button
                    onClick={() => openModal("manage")}
                    title={t("إدارة المجموعة", "Manage group")}
                    aria-label={t("إدارة المجموعة", "Manage group")}
                    className="rounded-lg p-2 text-[var(--nl-text-muted)] hover:bg-[var(--nl-bg-surface)]"
                  >
                    <Settings className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div
                ref={list}
                onScroll={() => {
                  if (list.current) {
                    nearBottom.current = list.current.scrollHeight - list.current.scrollTop - list.current.clientHeight < 100
                  }
                }}
                className="nl-chat-thread min-h-0 flex-1 overflow-y-auto bg-[var(--nl-bg-canvas)]/70 px-3 py-5 sm:px-6"
              >
                {older && (
                  <div className="mb-4 text-center">
                    <button
                      onClick={() => void loadOlder()}
                      disabled={loadingOlder}
                      className="nl-control rounded-full px-4 py-1.5 text-[11px] text-[var(--nl-text-muted)]"
                    >
                      {loadingOlder ? t("تحميل…", "Loading…") : t("رسائل أقدم", "Older messages")}
                    </button>
                  </div>
                )}

                {threadLoading ? (
                  <div className="flex justify-center p-12">
                    <Loader2 className="h-5 w-5 animate-spin text-[var(--nl-accent)]" />
                  </div>
                ) : (
                  !messages.length && (
                    <div className="py-12 text-center text-xs text-[var(--nl-text-tertiary)]">
                      {t("بداية محادثة جديدة. اكتب أول رسالة.", "A new conversation. Write the first message.")}
                    </div>
                  )
                )}

                {messages.map((message, index) => {
                  const own = message.senderId === user?.id
                  const isDeleted = Boolean(message.isDeleted || message.deletedAt)
                  const isEdited = Boolean(message.editedAt && !isDeleted)
                  const canEdit = own && !isDeleted && Boolean(message.text)
                  const canDelete = (own || user?.role === "super_admin") && !isDeleted
                  const date = new Intl.DateTimeFormat(ar ? "ar-EG" : "en-GB", {
                    timeZone: "Africa/Cairo",
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  }).format(new Date(message.createdAt))
                  const previous = index
                    ? new Date(messages[index - 1].createdAt).toLocaleDateString("en-GB", { timeZone: "Africa/Cairo" })
                    : ""
                  const showDate =
                    previous !== new Date(message.createdAt).toLocaleDateString("en-GB", { timeZone: "Africa/Cairo" })
                  const receipt = messageReceipt(message.sequence, message.senderId, readBy, message.recipientIds)

                  return (
                    <div key={message._id}>
                      {showDate && (
                        <div className="my-4 text-center">
                          <span className="rounded-full bg-[var(--nl-bg-subtle)] px-3 py-1 text-[10px] text-[var(--nl-text-muted)]">
                            {date}
                          </span>
                        </div>
                      )}
                      <div className={`group mb-3 flex items-end gap-1.5 ${own ? "justify-start" : "justify-end"}`}>
                        <div
                          className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 shadow-sm sm:max-w-[75%] ${
                            isDeleted
                              ? "border border-dashed border-[var(--nl-border)] bg-[var(--nl-bg-surface)] text-[var(--nl-text-muted)]"
                              : own
                                ? "nl-chat-own rounded-ss-sm bg-[var(--nl-accent)] text-[var(--nl-on-accent)]"
                                : "nl-chat-other rounded-se-sm border border-[var(--nl-border)] bg-[var(--nl-bg-card)] text-[var(--nl-text)]"
                          }`}
                        >
                          {!own && room.kind === "group" && (
                            <p className="mb-1.5 text-[11px] font-bold text-[var(--nl-accent)]">{message.sender.name}</p>
                          )}

                          {!isDeleted && message.replyTo && (
                            <blockquote
                              className={`mb-2 rounded-lg border-s-2 p-2 text-xs ${own ? "border-current/40 bg-black/10" : "border-[var(--nl-accent)] bg-[var(--nl-bg-surface)]"}`}
                            >
                              <p className="mb-1 font-bold">{message.replyTo.name}</p>
                              <p className="line-clamp-2 whitespace-pre-wrap break-words opacity-75">
                                {message.replyTo.text || t("مرفق", "Attachment")}
                              </p>
                            </blockquote>
                          )}

                          {isDeleted ? (
                            <p className="flex items-center gap-1.5 text-xs italic opacity-80">
                              <Ban className="h-3.5 w-3.5 shrink-0" />
                              {t("تم حذف هذه الرسالة", "This message was deleted")}
                            </p>
                          ) : (
                            <>
                              {message.attachment && (
                                <div className="mb-2">
                                  {message.attachment.kind === "image" ? (
                                    <a
                                      href={message.attachment.url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="block overflow-hidden rounded-xl border border-black/10"
                                    >
                                      {/* eslint-disable-next-line @next/next/no-img-element */}
                                      <img
                                        src={message.attachment.url}
                                        alt={message.attachment.name}
                                        className="max-h-64 w-full max-w-xs object-cover"
                                        loading="lazy"
                                      />
                                    </a>
                                  ) : message.attachment.kind === "audio" ? (
                                    <div className="flex min-w-[210px] flex-col gap-1">
                                      <audio
                                        controls
                                        preload="metadata"
                                        src={message.attachment.url}
                                        className="h-9 w-full max-w-[260px]"
                                      />
                                      {message.attachment.durationSec ? (
                                        <span className="text-[10px] opacity-75">
                                          {t("رسالة صوتية", "Voice note")} · {formatDuration(message.attachment.durationSec)}
                                        </span>
                                      ) : null}
                                    </div>
                                  ) : (
                                    <a
                                      href={message.attachment.url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs ${own ? "bg-black/15 text-current hover:bg-black/25" : "bg-[var(--nl-bg-surface)] text-[var(--nl-text)] hover:bg-[var(--nl-bg-subtle)]"}`}
                                    >
                                      <FileText className="h-4 w-4 shrink-0" />
                                      <span className="min-w-0 flex-1 truncate font-medium">{message.attachment.name}</span>
                                      <span className="shrink-0 text-[10px] opacity-75">{formatBytes(message.attachment.size)}</span>
                                      <Download className="h-3.5 w-3.5 shrink-0 opacity-75" />
                                    </a>
                                  )}
                                </div>
                              )}
                              {message.text && (
                                <p dir="auto" className="whitespace-pre-wrap break-words text-sm leading-6 [overflow-wrap:anywhere]">
                                  {message.text}
                                </p>
                              )}
                            </>
                          )}

                          <div
                            className={`mt-1.5 flex items-center justify-end gap-1.5 text-[9px] ${isDeleted ? "text-[var(--nl-text-tertiary)]" : own ? "opacity-75" : "text-[var(--nl-text-tertiary)]"}`}
                          >
                            {isEdited && (
                              <span className="font-medium italic">
                                {t("تم التعديل", "Edited")}
                              </span>
                            )}
                            <time>{time(message.createdAt)}</time>
                            {own && !isDeleted && <MessageReceipt status={receipt} ar={ar} />}
                          </div>
                        </div>

                        {!isDeleted && (
                          <div className="flex shrink-0 items-center gap-0.5 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100">
                            <button
                              type="button"
                              onClick={() => {
                                setEditing(null)
                                setReply(message)
                                textarea.current?.focus()
                              }}
                              aria-label={t("رد على الرسالة", "Reply to message")}
                              title={t("رد", "Reply")}
                              className="rounded-lg p-1.5 text-[var(--nl-text-tertiary)] hover:bg-[var(--nl-bg-subtle)]"
                            >
                              <Reply className="h-3.5 w-3.5" />
                            </button>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => startEdit(message)}
                                aria-label={t("تعديل الرسالة", "Edit message")}
                                title={t("تعديل", "Edit")}
                                className="rounded-lg p-1.5 text-[var(--nl-text-tertiary)] hover:bg-[var(--nl-bg-subtle)]"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                disabled={mutatingId === message._id}
                                onClick={() => void deleteMessage(message)}
                                aria-label={t("حذف الرسالة", "Delete message")}
                                title={t("حذف", "Delete")}
                                className="rounded-lg p-1.5 text-rose-500/80 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })}

                {pending
                  .filter((draft) => draft.conversationId === selected)
                  .map((draft) => (
                    <div
                      key={draft.id}
                      className="mb-3 max-w-[85%] rounded-2xl border border-[var(--nl-accent)]/30 bg-[var(--nl-accent-soft)] p-3"
                    >
                      <p dir="auto" className="whitespace-pre-wrap break-words text-sm text-[var(--nl-text)]">
                        {draft.text}
                      </p>
                      {draft.failed ? (
                        <button
                          onClick={() => void send(draft)}
                          disabled={sending}
                          className="mt-2 text-xs font-semibold text-amber-600"
                        >
                          {t("لم يتأكد الإرسال · إعادة المحاولة", "Send unconfirmed · Retry")}
                        </button>
                      ) : (
                        <p className="mt-1 text-[10px] text-[var(--nl-text-muted)]">{t("جارٍ الإرسال…", "Sending…")}</p>
                      )}
                    </div>
                  ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  void send()
                }}
                className="nl-chat-composer shrink-0 border-t border-[var(--nl-border)] bg-[var(--nl-bg-card)] p-3"
              >
                {editing && (
                  <div className="mb-2 flex items-center justify-between gap-3 rounded-lg border-s-2 border-amber-500 bg-amber-50 p-2 text-xs dark:bg-amber-950/30">
                    <div className="min-w-0">
                      <p className="font-semibold text-amber-700 dark:text-amber-300">
                        {t("تعديل الرسالة", "Editing message")}
                      </p>
                      <p className="mt-0.5 truncate text-[var(--nl-text-muted)]">{editing.text}</p>
                    </div>
                    <button
                      type="button"
                      aria-label={t("إلغاء التعديل", "Cancel edit")}
                      onClick={() => {
                        setEditing(null)
                        setText("")
                      }}
                    >
                      <X className="h-4 w-4 text-[var(--nl-text-tertiary)]" />
                    </button>
                  </div>
                )}

                {reply && !editing && (
                  <div className="mb-2 flex items-center justify-between gap-3 rounded-lg border-s-2 border-[var(--nl-accent)] bg-[var(--nl-accent-soft)] p-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-[var(--nl-accent)]">
                        {t("رد على ", "Reply to ")}
                        {reply.sender.name}
                      </p>
                      <p className="mt-1 truncate text-[var(--nl-text-muted)]">
                        {reply.text || reply.attachment?.name || t("مرفق", "Attachment")}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={t("إلغاء الرد", "Cancel reply")}
                      onClick={() => setReply(undefined)}
                    >
                      <X className="h-4 w-4 text-[var(--nl-text-tertiary)]" />
                    </button>
                  </div>
                )}

                {attachedFile && (
                  <div className="mb-2 flex items-center justify-between gap-3 rounded-xl border border-[var(--nl-border)] bg-[var(--nl-bg-surface)] p-2 text-xs">
                    <div className="flex min-w-0 items-center gap-2.5">
                      {attachedPreviewUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={attachedPreviewUrl} alt={attachedFile.name} className="h-10 w-10 rounded-lg object-cover" />
                      ) : (
                        <FileText className="h-5 w-5 shrink-0 text-[var(--nl-accent)]" />
                      )}
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-[var(--nl-text)]">{attachedFile.name}</p>
                        <p className="text-[10px] text-[var(--nl-text-muted)]">{formatBytes(attachedFile.size)}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={clearAttachment}
                      aria-label={t("إزالة المرفق", "Remove attachment")}
                      className="rounded-lg p-1 text-[var(--nl-text-tertiary)] hover:bg-[var(--nl-bg-subtle)]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}

                {recording ? (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2.5 dark:border-rose-900 dark:bg-rose-950/30">
                    <div className="flex items-center gap-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
                      <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rose-600" />
                      <span>{t("جارٍ تسجيل رسالة صوتية…", "Recording voice note…")}</span>
                      <span className="font-mono">{formatDuration(recordSeconds)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => stopVoiceRecording(true)}
                        className="rounded-lg border border-rose-300 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:text-rose-300"
                      >
                        {t("إلغاء", "Cancel")}
                      </button>
                      <button
                        type="button"
                        onClick={() => stopVoiceRecording(false)}
                        className="flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                      >
                        <Square className="h-3 w-3 fill-current" />
                        {t("إرسال الصوت", "Send voice")}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-end gap-2">
                    <input
                      ref={fileInput}
                      type="file"
                      accept="image/*,audio/*,.pdf,.txt,.docx,.xlsx"
                      onChange={handleFilePick}
                      className="hidden"
                    />
                    {!editing && (
                      <>
                        <button
                          type="button"
                          disabled={sending}
                          onClick={() => fileInput.current?.click()}
                          title={t("إرفاق صورة أو ملف", "Attach image or file")}
                          aria-label={t("إرفاق صورة أو ملف", "Attach image or file")}
                          className="nl-control flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[var(--nl-text-muted)] hover:text-[var(--nl-text)] disabled:opacity-40"
                        >
                          <Paperclip className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={sending}
                          onClick={() => void startVoiceRecording()}
                          title={t("تسجيل رسالة صوتية", "Record voice note")}
                          aria-label={t("تسجيل رسالة صوتية", "Record voice note")}
                          className="nl-control flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[var(--nl-text-muted)] hover:text-[var(--nl-text)] disabled:opacity-40"
                        >
                          <Mic className="h-4 w-4" />
                        </button>
                      </>
                    )}
                    <textarea
                      ref={textarea}
                      aria-label={t("رسالتك", "Your message")}
                      dir="auto"
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                          e.preventDefault()
                          void send()
                        }
                      }}
                      maxLength={4000}
                      rows={2}
                      placeholder={
                        editing
                          ? t("عدّل رسالتك…", "Edit your message…")
                          : attachedFile
                            ? t("أضف تعليقًا اختياريًا…", "Add an optional caption…")
                            : t("اكتب رسالة…", "Write a message…")
                      }
                      className="max-h-36 min-h-12 flex-1 resize-none rounded-xl border border-[var(--nl-border)] bg-[var(--nl-bg-surface)] px-3 py-2.5 text-sm text-[var(--nl-text)] outline-none focus:border-[var(--nl-accent)]"
                    />
                    <button
                      type="submit"
                      disabled={sending || (!text.trim() && !attachedFile)}
                      aria-label={editing ? t("حفظ التعديل", "Save edit") : t("إرسال الرسالة", "Send message")}
                      className="nl-action flex h-11 w-11 shrink-0 items-center justify-center rounded-xl disabled:opacity-40"
                    >
                      {sending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : editing ? (
                        <Check className="h-4 w-4" />
                      ) : (
                        <Send className="h-4 w-4 rtl:rotate-180" />
                      )}
                    </button>
                  </div>
                )}

                <p className="mt-1.5 text-[9px] text-[var(--nl-text-tertiary)]">
                  {t(
                    "Enter للإرسال · Shift + Enter لسطر جديد · يدعم الصوت والصور والملفات (حتى 4MB) · الوقت بتوقيت القاهرة",
                    "Enter to send · Shift + Enter for a new line · Supports voice, images & files (up to 4MB) · Cairo time"
                  )}
                </p>
              </form>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
              <div className="rounded-2xl bg-[#35587a]/10 p-5 dark:bg-[#93b4d4]/15">
                <MessageSquare className="h-8 w-8 text-[#35587a] dark:text-[#93b4d4]" />
              </div>
              <h3 className="mt-1 text-lg font-bold text-[var(--nl-text)]">{t("كل محادثة ليها مكان", "A place for every conversation")}</h3>
              <p className="max-w-xs text-xs leading-6 text-[var(--nl-text-muted)]">
                {portal
                  ? t("اختار محادثة من القائمة.", "Select a conversation from the list.")
                  : t(
                      "اختار محادثة للمتابعة، أو ابدأ تواصل جديد مع فريقك وعملائك.",
                      "Select a conversation to continue, or start talking to your team and customers."
                    )}
              </p>
            </div>
          )}
        </section>
      </div>

      {modal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          onClick={() => {
            if (!saving) setModal(null)
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={modal === "manage" ? t("إدارة المجموعة", "Manage group") : t("محادثة جديدة", "New conversation")}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[85dvh] w-full max-w-lg flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-app-border-strong dark:bg-app-canvas"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-app-text">
                {modal === "manage" ? t("إدارة المجموعة", "Manage group") : t("محادثة جديدة", "New conversation")}
              </h3>
              <button disabled={saving} onClick={() => setModal(null)} aria-label={t("إغلاق", "Close")}>
                <X className="h-5 w-5 text-slate-400 dark:text-app-text-tertiary" />
              </button>
            </div>
            {modal === "create" && (
              <div className="mb-3 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1 dark:bg-app-card">
                {[false, true].map((value) => (
                  <button
                    key={String(value)}
                    onClick={() => {
                      setGroup(value)
                      setChosen([])
                    }}
                    className={`rounded-lg px-3 py-2 text-xs font-semibold ${group === value ? "bg-white text-primary-600 shadow-sm dark:bg-app-subtle" : "text-slate-500 dark:text-app-text-tertiary"}`}
                  >
                    {value ? t("مجموعة موظفين", "Staff group") : t("رسالة خاصة", "Direct message")}
                  </button>
                ))}
              </div>
            )}
            {(group || modal === "manage") && (
              <input
                aria-label={t("اسم المجموعة", "Group name")}
                value={title}
                maxLength={80}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t("اسم المجموعة", "Group name")}
                className={`${field} mb-3`}
              />
            )}
            <input
              aria-label={t("بحث عن شخص", "Search people")}
              value={directorySearch}
              onChange={(e) => setDirectorySearch(e.target.value)}
              placeholder={
                group || modal === "manage"
                  ? t("ابحث عن موظف…", "Find a colleague…")
                  : t("ابحث عن موظف أو عميل أو شركة…", "Find a colleague, customer or company…")
              }
              className={`${field} mb-3`}
            />
            {chosen.length > 0 && (
              <div className="mb-3 flex max-h-24 flex-wrap gap-1 overflow-y-auto">
                {chosen.map((p) => (
                  <button
                    key={p.id}
                    disabled={modal === "manage" && p.id === room?.ownerId}
                    onClick={() => setChosen((previous) => previous.filter((v) => v.id !== p.id))}
                    className="flex items-center gap-1 rounded-full bg-primary-50 px-2.5 py-1 text-[11px] text-primary-700 dark:bg-primary-950 dark:text-primary-300"
                  >
                    {p.name}
                    <X className="h-3 w-3" />
                  </button>
                ))}
              </div>
            )}
            <div className="min-h-32 flex-1 overflow-y-auto">
              {directoryLoading ? (
                <Loader2 className="mx-auto my-8 h-5 w-5 animate-spin text-primary-500" />
              ) : (
                directory
                  .filter((p) => p.id !== user?.id)
                  .map((p) => (
                    <button
                      key={p.id}
                      disabled={modal === "manage" && p.id === room?.ownerId}
                      onClick={() =>
                        setChosen((previous) =>
                          previous.some((v) => v.id === p.id)
                            ? previous.filter((v) => v.id !== p.id)
                            : group || modal === "manage"
                              ? [...previous, p]
                              : [p]
                        )
                      }
                      className="flex w-full items-center gap-3 rounded-xl p-3 text-start hover:bg-slate-50 dark:hover:bg-app-card"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-500 dark:bg-app-subtle dark:text-app-text-tertiary">
                        {p.name.slice(0, 2).toUpperCase()}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-slate-800 dark:text-app-text">{p.name}</span>
                        <span className="block truncate text-[11px] text-slate-400 dark:text-app-text-tertiary">
                          {role(p)}
                          {p.company ? ` · ${p.company}` : p.username ? ` · @${p.username}` : ""}
                        </span>
                      </span>
                      {chosen.some((v) => v.id === p.id) && <Check className="h-4 w-4 text-primary-500" />}
                    </button>
                  ))
              )}
              {!directoryLoading && !directory.length && (
                <p className="p-6 text-center text-xs text-slate-400 dark:text-app-text-tertiary">
                  {t("لا توجد نتائج", "No results")}
                </p>
              )}
            </div>
            {modalError && (
              <p role="alert" className="mt-3 text-xs text-rose-600">
                {modalError}
              </p>
            )}
            <button
              onClick={() => void save()}
              disabled={saving || (!chosen.length && modal === "create") || ((group || modal === "manage") && title.trim().length < 2)}
              className="mt-4 rounded-xl bg-primary-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-40"
            >
              {saving
                ? t("جارٍ الحفظ…", "Saving…")
                : modal === "manage"
                  ? t("حفظ التغييرات", "Save changes")
                  : group
                    ? t("إنشاء المجموعة", "Create group")
                    : t("فتح المحادثة", "Open conversation")}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
