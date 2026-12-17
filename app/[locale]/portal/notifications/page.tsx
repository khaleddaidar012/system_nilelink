"use client"

import { useState, useEffect } from "react"
import { useLocale, useTranslations } from "next-intl"
import { PortalHeader } from "@/components/portal/PortalHeader"
import { Bell, Check, Clock, AlertTriangle, AlertCircle, Info } from "lucide-react"
import { Button } from "@/components/ui/Button"
import { Link } from "@/navigation"
import { usePortal } from "@/components/portal/PortalContext"
import { markPortalNotificationsRead } from "@/lib/notifications/mark-read"

export default function PortalNotificationsPage() {
  const t = useTranslations()
  const ar = useLocale() === "ar"
  const { refreshData, setUnreadCount } = usePortal()
  const [notifications, setNotifications] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [readError, setReadError] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [markingRead, setMarkingRead] = useState(false)
  const [unreadOnly, setUnreadOnly] = useState(false)
  const visibleNotifications = unreadOnly ? notifications.filter(item => !item.isRead) : notifications
  const formatDay = new Intl.DateTimeFormat(ar ? "ar-EG" : "en-GB", { dateStyle: "medium", timeZone: "Africa/Cairo" })
  const getDay = (value: string) => {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? (ar ? "تاريخ غير متاح" : "Date unavailable") : formatDay.format(date)
  }

  const fetchNotifs = async () => {
    setLoading(true)
    try {
      const res = await fetch("/api/portal/notifications?limit=50", { cache: "no-store" })
      if (!res.ok) throw new Error("Unable to load notifications")
      const data = await res.json()
      const list = Array.isArray(data.notifications) ? data.notifications : []
      setNotifications(list)
      setLoadError(false)
      // Task 90: Automatically clear unread badge as soon as the customer opens Notifications
      if (list.some((n: any) => !n.isRead)) {
        try {
          await markPortalNotificationsRead()
          setNotifications(list.map((n: any) => ({ ...n, isRead: true })))
          setUnreadCount(0)
          void refreshData()
        } catch {
          // Keep manual button available if background mark-read fails
        }
      }
    } catch { setLoadError(true) } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchNotifs()
  }, [])

  const markAllRead = async () => {
    setMarkingRead(true)
    setReadError(false)
    try {
      await markPortalNotificationsRead()
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })))
      setUnreadCount(0)
      await refreshData()
    } catch { setReadError(true) } finally { setMarkingRead(false) }
  }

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
    <div className="flex flex-col">
      <PortalHeader
        title={t("portal.sidebar.notifications") || "Notification Center"}
        subtitle={ar ? "تابع تحديثات الشحن ومراجعة المستندات." : "Follow shipment updates and document reviews."}
      />

      <div className="mx-auto w-full max-w-[var(--nl-grid-content-max)] space-y-4 p-4 sm:p-8">
        {readError && <p role="alert" className="nl-alert p-3 text-sm text-amber-800 dark:text-amber-300">{ar ? "تعذّر تحديد الإشعارات كمقروءة." : "Unable to mark notifications as read."}</p>}
        {loadError && <div className="nl-alert flex flex-wrap items-center justify-between gap-3 p-3 text-sm text-rose-700 dark:text-rose-300">
          <p role="alert">{ar ? "تعذّر تحميل الإشعارات." : "Unable to load notifications."}</p>
          <Button size="sm" variant="outline" onClick={() => void fetchNotifs()}>{ar ? "إعادة المحاولة" : "Retry"}</Button>
        </div>}
        <div className="nl-card p-4 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b pb-3">
            <div className="flex gap-2">
              <button type="button" className="nl-filter px-3 text-sm" aria-pressed={!unreadOnly} onClick={() => setUnreadOnly(false)}>{ar ? "الكل" : "All"}</button>
              <button type="button" className="nl-filter px-3 text-sm" aria-pressed={unreadOnly} onClick={() => setUnreadOnly(true)}>{ar ? "غير مقروءة" : "Unread"}</button>
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={markAllRead} loading={markingRead} disabled={loading || !notifications.some(item => !item.isRead)} className="text-xs">
                <Check className="mr-1 h-3 w-3 rtl:mr-0 rtl:ml-1" />
                <span>{ar ? "تحديد الكل كمقروءة" : "Mark all as read"}</span>
              </Button>
            </div>
          </div>

          <div className="space-y-3">
            {loading ? (
              <div role="status" className="nl-state py-12 text-center text-sm">{ar ? "جارٍ تحميل الإشعارات…" : "Loading notifications…"}</div>
            ) : visibleNotifications.length === 0 ? !loadError && (
              <div className="py-12 text-center text-xs text-secondary-400">
                <Bell className="mx-auto h-8 w-8 text-secondary-300 dark:text-app-text-tertiary" />
                <p className="mt-2 text-sm font-semibold text-secondary-700 dark:text-app-text-secondary">{ar ? "لا توجد إشعارات لعرضها" : "No notifications to show"}</p>
              </div>
            ) : (
              visibleNotifications.map((n, index) => {
                const day = getDay(n.createdAt)
                const previous = visibleNotifications[index - 1]
                const showDate = !previous || getDay(previous.createdAt) !== day
                const isClickable = !!n.actionUrl
                const Wrapper = isClickable ? Link : "div" as any
                
                return (
                <section key={n._id}>
                {showDate && <h3 className="mb-2 mt-2 text-[11px] font-bold uppercase tracking-wider text-[var(--nl-text-muted)]">{day}</h3>}
                <Wrapper
                  {...(isClickable ? { href: n.actionUrl } : {})}
                  className={`flex items-start gap-3.5 rounded-xl border p-4 transition-colors ${
                    isClickable ? "hover:border-[var(--nl-accent)] cursor-pointer" : ""
                  } ${
                    !n.isRead
                      ? "border-[var(--nl-accent)]/30 bg-[var(--nl-accent-soft)]/45"
                      : "border-[var(--nl-border)] bg-[var(--nl-bg-card)]"
                  }`}
                >
                  <div className="mt-0.5">{getSeverityIcon(n.severity)}</div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-xs font-bold text-secondary-900 dark:text-app-text">
                        {n.type&&!n.type.startsWith("invoice_")&&n.type!=="request_update"&&t.has(`portal.notifications.${n.type}.title`) ? t(`portal.notifications.${n.type}.title`) : n.title}
                      </h4>
                      <span className="text-[10px] text-secondary-400">
                        {new Date(n.createdAt).toLocaleTimeString(ar ? "ar-EG" : "en-GB", {
                          timeZone: "Africa/Cairo",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-secondary-600 dark:text-app-text-secondary">
                      {n.type&&!n.type.startsWith("invoice_")&&n.type!=="request_update"&&t.has(`portal.notifications.${n.type}.message`) ? t(`portal.notifications.${n.type}.message`) : n.message}
                    </p>
                  </div>
                </Wrapper>
                </section>
              )})
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
