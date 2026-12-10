"use client"

import { useState, useEffect, useRef, useCallback, useId } from "react"
import { useTranslations, useLocale } from "next-intl"
import { motion, AnimatePresence } from "framer-motion"
import { Bell, Check, Clock, AlertTriangle, AlertCircle, Info } from "lucide-react"
import { Link } from "@/navigation"
import { usePortal } from "./PortalContext"
import { cn } from "@/lib/utils"
import { markPortalNotificationsRead } from "@/lib/notifications/mark-read"
import { usePortalLiveRefresh } from "@/hooks/useLiveUpdates"

interface NotificationItem {
  _id: string
  title: string
  message: string
  severity: "normal" | "warning" | "urgent" | "critical"
  isRead: boolean
  createdAt: string
  actionUrl?: string
  type?: string
}

export function NotificationBellPopover() {
  const t = useTranslations()
  const ar = useLocale() === "ar"
  const panelId = useId()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const { unreadCount, setUnreadCount, refreshData } = usePortal()
  const [isOpen, setIsOpen] = useState(false)
  const [notifications, setNotifications] = useState<NotificationItem[]>([])
  const [loading, setLoading] = useState(false)
  const [readError, setReadError] = useState(false)
  const [liveRevision, setLiveRevision] = useState(0)
  usePortalLiveRefresh(() => { if (isOpen) setLiveRevision(value => value + 1) }, ["notification"])
  const unreadCountRef = useRef(unreadCount)
  useEffect(() => { unreadCountRef.current = unreadCount }, [unreadCount])
  const markingRead = useRef(false)
  const popoverRef = useRef<HTMLDivElement>(null)

  // Handle click outside to close
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }

    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside)
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside)
    }
  }, [isOpen])

  const markAllRead = useCallback(async () => {
    if (markingRead.current) return
    markingRead.current = true
    const previousCount = unreadCountRef.current
    setUnreadCount(0)
    setReadError(false)
    try {
      await markPortalNotificationsRead()
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })))
    } catch {
      setUnreadCount(previousCount)
      setReadError(true)
    } finally {
      markingRead.current = false
      await refreshData()
    }
  }, [setUnreadCount, refreshData])

  useEffect(() => {
    if (isOpen) {
      setLoading(true)
      setReadError(false)
      fetch("/api/portal/notifications?limit=5", { cache: "no-store" })
        .then((res) => { if (!res.ok) throw new Error("Unavailable"); return res.json() })
        .then(async (data) => {
          if (data.notifications) {
            setNotifications(data.notifications)
          }
        })
        .catch(() => setReadError(true))
        .finally(() => setLoading(false))
    }
  }, [isOpen, liveRevision])


  const getSeverityIcon = (severity: string) => {
    switch (severity) {
      case "critical":
        return <AlertCircle className="h-4 w-4 text-rose-500" />
      case "urgent":
        return <AlertTriangle className="h-4 w-4 text-orange-500" />
      case "warning":
        return <Clock className="h-4 w-4 text-amber-500" />
      default:
        return <Info className="h-4 w-4 text-primary-500" />
    }
  }

  return (
    <div className="sm:relative" ref={popoverRef} onKeyDown={event => {
      if (event.key === "Escape" && isOpen) {
        setIsOpen(false)
        triggerRef.current?.focus()
      }
    }}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="nl-top-control relative px-2"
        aria-label={ar ? "الإشعارات" : "Notifications"}
        aria-expanded={isOpen}
        aria-controls={isOpen ? panelId : undefined}
        data-tour="notifications"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -end-1 flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-[10px] font-bold text-white shadow-sm motion-safe:animate-pulse">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            id={panelId}
            initial={{ opacity: 0, y: 8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ duration: 0.15 }}
            className="nl-card absolute inset-x-3 top-full z-50 mt-2 p-4 shadow-premium-xl sm:start-auto sm:end-0 sm:w-96"
          >
            <div className="flex items-center justify-between border-b border-secondary-100 pb-3 dark:border-app-border-strong">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-secondary-900 dark:text-app-text">
                  {t("portal.header.notifications") || "Notifications"}
                </span>
                {unreadCount > 0 && (
                  <span className="rounded-full bg-primary-100 px-2 py-0.5 text-[10px] font-bold text-primary-700 dark:bg-primary-950/60 dark:text-primary-300">
                    {unreadCount} {t("portal.header.newBadge") || "new"}
                  </span>
                )}
              </div>
              {unreadCount > 0 && (
                <button
                  onClick={markAllRead}
                  className="flex items-center gap-1 text-xs text-primary-600 hover:underline dark:text-primary-400"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>{t("portal.header.markAllRead") || "Mark read"}</span>
                </button>
              )}
            </div>

            {readError && <p role="alert" className="mt-2 text-xs text-amber-700">{t("portal.header.notifications")} — تعذر تحديث حالة القراءة، حاول مرة أخرى.</p>}
            <div className="my-2 max-h-72 space-y-2 overflow-y-auto">
              {loading ? (
                <div className="py-6 text-center text-xs text-secondary-400">
                  {t("common.loading") || "Loading notifications..."}
                </div>
              ) : notifications.length === 0 ? (
                <div className="py-6 text-center text-xs text-secondary-400">
                  {t("portal.header.noNotifications") || "No unread notifications"}
                </div>
              ) : (
                notifications.map((item) => (
                  <Link
                    key={item._id}
                    href={item.actionUrl || "/portal/notifications"}
                    onClick={() => {
                      setIsOpen(false)
                      if (!item.isRead) void fetch("/api/portal/notifications/mark-read", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ notificationId: item._id }) }).then(response => { if (!response.ok) throw new Error("Read failed"); return refreshData() }).catch(() => setReadError(true))
                    }}
                    className={cn(
                      "flex gap-3 rounded-xl p-2.5 text-xs transition-colors hover:bg-secondary-50 dark:hover:bg-app-subtle",
                      !item.isRead ? "bg-primary-50/60 dark:bg-primary-950/20" : ""
                    )}
                  >
                    <div className="mt-0.5 shrink-0">{getSeverityIcon(item.severity)}</div>
                    <div className="flex-1">
                      <p className="font-semibold text-secondary-900 dark:text-app-text">
                        {item.type&&!item.type.startsWith("invoice_")&&item.type!=="request_update"&&t.has(`portal.notifications.${item.type}.title`) ? t(`portal.notifications.${item.type}.title`) : item.title}
                      </p>
                      <p className="mt-0.5 text-secondary-600 line-clamp-2 dark:text-app-text-secondary">
                        {item.type&&!item.type.startsWith("invoice_")&&item.type!=="request_update"&&t.has(`portal.notifications.${item.type}.message`) ? t(`portal.notifications.${item.type}.message`) : item.message}
                      </p>
                    </div>
                  </Link>
                ))
              )}
            </div>

            <div className="border-t border-secondary-100 pt-2 text-center dark:border-app-border-strong">
              <Link
                href="/portal/notifications"
                onClick={() => setIsOpen(false)}
                className="text-xs font-semibold text-primary-600 hover:underline dark:text-primary-400"
              >
                {t("portal.header.viewAll") || "View all notifications"} →
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
