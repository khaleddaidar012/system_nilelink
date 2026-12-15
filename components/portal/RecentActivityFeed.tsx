"use client"

import { useEffect, useState } from "react"
import { useTranslations, useLocale } from "next-intl"
import { FileText, CheckCircle2, AlertTriangle, Send, CreditCard, ShieldCheck } from "lucide-react"
import { Link } from "@/navigation"
import { usePortal } from "./PortalContext"

interface ActivityItem {
  id: string
  title: string
  description: string
  timeAgo: string
  type: "upload" | "approve" | "warning" | "request" | "payment" | "verify"
  rawType?: string
}

export function RecentActivityFeed() {
  const t = useTranslations()
  const locale = useLocale()
  const {} = usePortal()
  const [activities, setActivities] = useState<ActivityItem[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetch("/api/portal/notifications?limit=6")
      .then((res) => res.json())
      .then((data) => {
        if (data.notifications && data.notifications.length > 0) {
          setActivities(
            data.notifications.map((n: { _id: string; title: string; message: string; createdAt: string; type: string }) => {
              const typeLower = (n.type || "").toLowerCase()
              let actType: ActivityItem["type"] = "upload"

              if (typeLower.includes("approve")) actType = "approve"
              else if (typeLower.includes("expir") || typeLower.includes("warn")) actType = "warning"
              else if (typeLower.includes("verif") || typeLower.includes("channel")) actType = "verify"
              else if (typeLower.includes("pay") || typeLower.includes("inv")) actType = "payment"
              else if (typeLower.includes("req")) actType = "request"

              const date = new Date(n.createdAt)
              const formattedDate = date.toLocaleDateString(locale === "ar" ? "ar-EG" : locale, {
                day: "2-digit",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              })

              return {
                id: n._id,
                title: n.title,
                description: n.message,
                timeAgo: formattedDate,
                type: actType,
                rawType: n.type,
              }
            })
          )
        } else {
          // Provide default sample activities if no notifications exist yet
          const now = new Date()
          const sampleDate = now.toLocaleDateString(locale === "ar" ? "ar-EG" : locale, {
            day: "2-digit",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
          })

          setActivities([
            {
              id: "act-1",
              title: t("portal.dashboard.activity.accountCreatedTitle") || "Corporate Account Registered",
              description: t("portal.dashboard.activity.accountCreatedDesc") || "Account created and ready for compliance verification",
              timeAgo: sampleDate,
              type: "verify",
            },
            {
              id: "act-2",
              title: t("portal.dashboard.activity.uploadGuideTitle") || "Document Upload Guidelines",
              description: t("portal.dashboard.activity.uploadGuideDesc") || "Please upload your Commercial Register and Tax Card for clearance approval",
              timeAgo: sampleDate,
              type: "upload",
            },
          ])
        }
      })
      .catch(() => setActivities([]))
      .finally(() => setLoading(false))
  }, [t, locale])

  const getIcon = (type: string) => {
    switch (type) {
      case "approve":
        return <CheckCircle2 className="h-4 w-4 text-emerald-500" />
      case "warning":
        return <AlertTriangle className="h-4 w-4 text-amber-500" />
      case "payment":
        return <CreditCard className="h-4 w-4 text-indigo-500" />
      case "request":
        return <Send className="h-4 w-4 text-primary-500" />
      case "verify":
        return <ShieldCheck className="h-4 w-4 text-cyan-500" />
      default:
        return <FileText className="h-4 w-4 text-primary-500" />
    }
  }

  const getLocalizedTitle = (act: ActivityItem) => {
    if (act.type === "approve") return t("portal.dashboard.activity.approveTitle") || act.title
    if (act.type === "warning") return t("portal.dashboard.activity.warningTitle") || act.title
    if (act.type === "verify") return t("portal.dashboard.activity.verifyTitle") || act.title
    if (act.type === "upload") return t("portal.dashboard.activity.uploadTitle") || act.title
    return act.title
  }

  const getLocalizedDescription = (act: ActivityItem) => {
    const desc = act.description
    const uploadMatch = desc.match(/(.*?) uploaded (\d+) new document\(s\) for verification\./i)
    if (uploadMatch && locale === "ar") {
      return `قامت شركة ${uploadMatch[1]} برفع ${uploadMatch[2]} مستند(ات) للمراجعة والتوثيق.`
    }
    return desc
  }


  return (
    <div className="nl-card flex h-full flex-col p-5 sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-[var(--nl-text)]">
          {t("portal.dashboard.recentActivity") || "Recent Activity Timeline"}
        </h3>
        <Link href="/portal/notifications" className="text-xs font-semibold text-[var(--nl-text-muted)] hover:text-[var(--nl-accent)] hover:underline">
          {locale === "ar" ? "عرض الكل" : "View all"}
        </Link>
      </div>

      {loading ? (
        <div className="space-y-4 py-2">
          {[1, 2, 3].map((i) => (
            <div key={i} className="flex items-start gap-3 pl-8 rtl:pr-8 rtl:pl-0 animate-pulse">
              <div className="h-4 w-4 rounded-full bg-slate-200 dark:bg-app-subtle" />
              <div className="flex-1 space-y-1.5">
                <div className="h-3.5 w-1/3 rounded bg-slate-200 dark:bg-app-subtle" />
                <div className="h-3 w-3/4 rounded bg-slate-100 dark:bg-app-subtle/60" />
              </div>
            </div>
          ))}
        </div>
      ) : activities.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-400">
          {t("portal.dashboard.noActivity") || "No recent activity recorded."}
        </div>
      ) : (
        <div className="relative space-y-4 before:absolute before:top-2 before:bottom-2 before:left-3.5 before:w-0.5 before:bg-[var(--nl-border)] rtl:before:right-3.5 rtl:before:left-auto">
          {activities.map((act) => (
            <div key={act.id} className="relative flex items-start gap-3 pl-8 rtl:pr-8 rtl:pl-0">
              <div className="absolute top-0.5 left-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-[var(--nl-bg-card)] ring-4 ring-[var(--nl-bg-card)] rtl:right-1.5 rtl:left-auto">
                {getIcon(act.type)}
              </div>
              <div className="flex min-w-0 flex-1 items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-[var(--nl-text)]">
                    {getLocalizedTitle(act)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[var(--nl-text-muted)] line-clamp-2">
                    {getLocalizedDescription(act)}
                  </p>
                </div>
                <span className="shrink-0 text-[10px] text-[var(--nl-text-tertiary)]">
                  {act.timeAgo}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
