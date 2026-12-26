/**
 * MOB-016 — Notifications Inbox & Deep-Link Target Resolution Screen
 * (100% Pixel-Faithful to Official Figma `Notifications` `4:56508..56757`).
 *
 * Implements:
 * - All 7 operational notification events from `INTEGRATION.md#push`
 *   (milestone_completed, quote_created, quote_expiring, ucr_or_documents_required,
 *    invoice_issued, document_expiring_or_rejected, message_received).
 * - Deduplicated list merging (identical event received twice never creates 2 rows).
 * - Synchronized single & mark-all read (`POST /api/portal/notifications/mark-read`)
 *   so mobile unread count always matches the website portal.
 * - Live SSE stream (`GET /api/portal/events`) while active with automatic re-fetch
 *   after disconnect/rotation + Pull-to-Refresh + foreground reconnect sync.
 * - Strict deep-link guard verifying role & server ownership before opening targets,
 *   showing clear states for deleted records (`404`), other-company links (`403`),
 *   and malformed external links without ever leaking foreign data.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native"
import { FigmaActionButton } from "../components/navigation/StickyActionBar"
import {
  EmptyStateView,
  ErrorStateView,
  LoadingSkeletonState,
} from "../components/states/SharedStates"
import { BottomSheet, StateBanner } from "../components/ui"
import { AppIcon, type AppIconName } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import { useConnectivityRefresh } from "../offline/useConnectivityRefresh"
import {
  createIsolatedWebPreviewNotifications,
  filterNotificationsByTab,
  mergeNotificationsDeduplicated,
  parseNotificationsInboxResponse,
  resolveAuthorizedNotificationTarget,
  type DeepLinkGuardOutcome,
  type NotificationEventType,
  type NotificationFilterTab,
  type PortalNotificationItem,
  type TargetOwnershipVerifier,
  type VerifiedTargetSummary,
} from "../notifications/notificationsInboxCore"
import {
  subscribePortalLiveEvents,
  type PortalStreamStatus,
} from "../notifications/portalEventsClient"
import type { SessionBootstrapSnapshot } from "../navigation/routingCore"
import { isRtlLocale, type AppLocale } from "../i18n/translations"
import type { NileLinkMobileApiClient } from "../services/apiClient"
import { formatDateDMY } from "../theme/formatting"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  type ResolvedTheme,
  type ThemeMode,
} from "../theme/tokens"

export type NotificationsPreviewSimulation = "normal" | "empty" | "deleted" | "forbidden"

export interface NotificationsScreenProps {
  apiClient: NileLinkMobileApiClient
  session: SessionBootstrapSnapshot
  initialDeepLinkUrl?: string | null
  previewSimulation?: NotificationsPreviewSimulation
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onBack: () => void
  onUnreadCountChange?: (unreadCount: number) => void
  onOpenSettings?: () => void
}

function getIconForEvent(eventType: NotificationEventType): AppIconName {
  switch (eventType) {
    case "milestone_completed":
      return "ship"
    case "quote_created":
    case "quote_expiring":
      return "quotes"
    case "invoice_issued":
      return "invoice"
    case "document_expiring_or_rejected":
      return "legal-documents"
    case "ucr_or_documents_required":
    case "message_received":
      return "message-square"
    default:
      return "bell"
  }
}

function isSameCalendarDay(iso: string, nowMs: number): boolean {
  const ts = Date.parse(iso)
  if (!Number.isFinite(ts)) return false
  const a = new Date(ts)
  const b = new Date(nowMs)
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

function formatNotificationTime(iso: string, locale: AppLocale): string {
  const ts = Date.parse(iso)
  if (!Number.isFinite(ts)) return ""
  const diffMin = Math.max(0, Math.round((Date.now() - ts) / 60_000))
  if (diffMin < 1) return locale === "ar" ? "الآن" : "Just now"
  if (diffMin < 60) return locale === "ar" ? `منذ ${diffMin} د` : `${diffMin}m ago`
  const diffHr = Math.round(diffMin / 60)
  if (diffHr < 24) return locale === "ar" ? `منذ ${diffHr} س` : `${diffHr}h ago`
  return formatDateDMY(iso)
}

export function NotificationsScreen({
  apiClient,
  session,
  initialDeepLinkUrl = null,
  previewSimulation = "normal",
  locale,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onBack,
  onUnreadCountChange,
}: NotificationsScreenProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"

  const [items, setItems] = useState<PortalNotificationItem[]>(() =>
    Platform.OS === "web"
      ? createIsolatedWebPreviewNotifications(
          locale,
          previewSimulation === "empty" ? "empty" : "normal",
        ).notifications
      : [],
  )
  const [unreadCount, setUnreadCount] = useState<number>(() =>
    Platform.OS === "web"
      ? createIsolatedWebPreviewNotifications(
          locale,
          previewSimulation === "empty" ? "empty" : "normal",
        ).unreadCount
      : 0,
  )
  const [loading, setLoading] = useState(Platform.OS !== "web")
  const [refreshing, setRefreshing] = useState(false)
  const [markingAll, setMarkingAll] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<NotificationFilterTab>("all")
  const [streamStatus, setStreamStatus] = useState<PortalStreamStatus>(
    Platform.OS === "web" ? "live" : "connecting",
  )
  const [guardBanner, setGuardBanner] = useState<{
    tone: "danger" | "warning" | "info"
    message: string
  } | null>(null)
  const [verifiedTarget, setVerifiedTarget] = useState<{
    canonicalUrl: string
    summary: VerifiedTargetSummary
  } | null>(null)
  const [verifyingTargetId, setVerifyingTargetId] = useState<string | null>(null)

  const consumedInitialLinkRef = useRef<string | null>(null)

  useEffect(() => {
    onUnreadCountChange?.(unreadCount)
  }, [onUnreadCountChange, unreadCount])

  // Sync preview fixture copy cleanly when user switches AR <-> EN on web preview
  useEffect(() => {
    if (Platform.OS !== "web") return
    const next = createIsolatedWebPreviewNotifications(
      locale,
      previewSimulation === "empty" ? "empty" : "normal",
    )
    setItems((prev) => {
      if (previewSimulation === "empty") return []
      const readSet = new Set(prev.filter((p) => p.isRead).map((p) => p.id))
      const synced = next.notifications.map((item) =>
        readSet.has(item.id) ? { ...item, isRead: true } : item,
      )
      setUnreadCount(synced.filter((n) => !n.isRead).length)
      return synced
    })
  }, [locale, previewSimulation])

  const fetchNotifications = useCallback(
    async (opts: { isRefresh?: boolean } = {}) => {
      if (opts.isRefresh) setRefreshing(true)
      setLoadError(null)

      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 180))
        setRefreshing(false)
        setLoading(false)
        return
      }

      try {
        const raw = await apiClient.listPortalNotifications({ page: 1, limit: 30 })
        const parsed = parseNotificationsInboxResponse(raw)
        setItems((prev) =>
          opts.isRefresh ? parsed.notifications : mergeNotificationsDeduplicated(prev, parsed.notifications),
        )
        setUnreadCount(parsed.unreadCount)
      } catch (err) {
        setLoadError(
          err instanceof Error
            ? err.message
            : locale === "ar"
              ? "تعذر تحميل الإشعارات حاليًا."
              : "Could not load notifications right now.",
        )
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [apiClient, locale],
  )

  useEffect(() => {
    if (Platform.OS !== "web") {
      void fetchNotifications({ isRefresh: true })
    }
  }, [fetchNotifications])

  // MOB-016: Live SSE stream (`GET /api/portal/events`) while active with auto-refetch after disconnect
  useEffect(() => {
    if (Platform.OS === "web" || session.status !== "authenticated") return
    return subscribePortalLiveEvents({
      url: apiClient.getPortalEventsUrl(),
      onStatusChange: setStreamStatus,
      onEvent: (eventType) => {
        if (
          eventType === "notification" ||
          eventType === "request_updated" ||
          eventType === "quote_updated" ||
          eventType === "document_updated"
        ) {
          void fetchNotifications({ isRefresh: true })
        }
      },
      onReconnectRefetch: () => {
        void fetchNotifications({ isRefresh: true })
      },
    })
  }, [apiClient, fetchNotifications, session.status])

  useConnectivityRefresh({
    onReconnectOrForeground: () => {
      if (Platform.OS !== "web") {
        void fetchNotifications({ isRefresh: true })
      }
    },
  })

  const ownershipVerifier = useMemo<TargetOwnershipVerifier>(() => {
    if (Platform.OS === "web") {
      return {
        async verifyRequest(id) {
          if (id === "req_deleted_404") return null
          if (id === "req_other_co_403") throw Object.assign(new Error("Forbidden"), { httpStatus: 403 })
          return {
            trackingNumber: "NL20260041-1",
            currentStageAr: "اكتمل التخليص الجمركي بميناء دمياط · المرحلة 4 من 5",
            currentStageEn: "Damietta customs clearance completed · Stage 4 of 5",
          }
        },
        async verifyQuote(id) {
          if (id === "qt_deleted_404") return null
          if (id === "qt_other_co_403") throw Object.assign(new Error("Forbidden"), { httpStatus: 403 })
          const isExpiring = id === "qt_prev_0017"
          return {
            quoteNumber: isExpiring ? "NL-QT-2026-000017" : "NL-QT-2026-000019",
            totalAmount: isExpiring ? 28500 : 46000,
            currency: "EGP",
            validUntil: new Date(Date.now() + 20 * 3_600_000).toISOString(),
          }
        },
        async verifyInvoice(id) {
          if (id === "inv_deleted_404") return null
          return {
            invoiceNumber: "INV-2026-0088",
            remainingAmount: 32500,
            currency: "EGP",
            status: "sent",
          }
        },
        async verifyDocument(id) {
          if (id === "doc_deleted_404") return null
          return {
            title: locale === "ar" ? "البطاقة الضريبية للشركة" : "Company Tax Card",
            expiryDate: "2027-01-05T00:00:00.000Z",
          }
        },
        async verifyMessageThread(id) {
          if (id === "thread_other_co_403") throw Object.assign(new Error("Forbidden"), { httpStatus: 403 })
          return {
            subject: id === "thread_prev_0041" ? "NL20260041-1" : id,
          }
        },
      }
    }

    return {
      async verifyRequest(id) {
        const res = await apiClient.getPortalRequestTracking(id)
        return (res.request as Record<string, unknown> | undefined) ?? res
      },
      async verifyQuote(id) {
        const res = await apiClient.getPortalQuote(id)
        return (res.quote as Record<string, unknown> | undefined) ?? res
      },
      async verifyInvoice(id) {
        const res = await apiClient.listPortalFinancials()
        const invoices = Array.isArray(res.invoices) ? res.invoices : []
        const found = invoices.find(
          (inv) =>
            inv &&
            typeof inv === "object" &&
            ((inv as Record<string, unknown>)._id === id || (inv as Record<string, unknown>).id === id),
        )
        return (found as Record<string, unknown> | undefined) ?? null
      },
      async verifyDocument(id) {
        const res = await apiClient.listPortalDocuments()
        const docs = Array.isArray(res.documents) ? res.documents : []
        const found = docs.find(
          (doc) =>
            doc &&
            typeof doc === "object" &&
            ((doc as Record<string, unknown>)._id === id || (doc as Record<string, unknown>).id === id),
        )
        return (found as Record<string, unknown> | undefined) ?? null
      },
      async verifyMessageThread(id) {
        const res = await apiClient.listChatThreads()
        const threads = Array.isArray(res.threads)
          ? res.threads
          : Array.isArray(res.conversations)
            ? res.conversations
            : []
        const found = threads.find(
          (th) =>
            th &&
            typeof th === "object" &&
            ((th as Record<string, unknown>)._id === id ||
              (th as Record<string, unknown>).id === id ||
              (th as Record<string, unknown>).requestId === id),
        )
        return (found as Record<string, unknown> | undefined) ?? null
      },
    }
  }, [apiClient, locale])

  const handleOpenDeepLink = useCallback(
    async (rawUrl: string | null | undefined, sourceNotificationId?: string) => {
      setGuardBanner(null)
      setVerifyingTargetId(sourceNotificationId ?? "external")
      try {
        const outcome: DeepLinkGuardOutcome = await resolveAuthorizedNotificationTarget({
          rawUrl,
          authenticated: session.status === "authenticated",
          role: session.role,
          verifier: ownershipVerifier,
        })

        if (outcome.status === "authorized") {
          setVerifiedTarget({
            canonicalUrl: outcome.target.canonicalUrl,
            summary: outcome.verifiedSummary,
          })
          return
        }

        if (outcome.status === "deleted_or_missing") {
          setGuardBanner({
            tone: "warning",
            message:
              locale === "ar"
                ? "السجل المرتبط بهذا الإشعار لم يعد متاحًا أو تم حذفه."
                : "The record linked to this notification is no longer available or was deleted.",
          })
          return
        }

        if (outcome.status === "forbidden_company" || outcome.status === "forbidden_role") {
          setGuardBanner({
            tone: "danger",
            message:
              locale === "ar"
                ? "هذا الرابط مخصص لشركة أو صلاحية أخرى ولا يمكن فتح بياناته من حسابك."
                : "This link belongs to another company or restricted role and cannot be opened.",
          })
          return
        }

        setGuardBanner({
          tone: "warning",
          message:
            locale === "ar"
              ? "رابط الإشعار غير معروف أو غير مدعوم."
              : "This notification link is unknown or unsupported.",
        })
      } catch {
        setGuardBanner({
          tone: "danger",
          message:
            locale === "ar"
              ? "تعذر التحقق من السجل على الخادم الآن. حاول مرة أخرى."
              : "Could not verify the target record on the server right now. Please retry.",
        })
      } finally {
        setVerifyingTargetId(null)
      }
    },
    [locale, ownershipVerifier, session.role, session.status],
  )

  // Handle preview simulations (`?sim=deleted` / `?sim=forbidden`) or cold-start deep links once
  useEffect(() => {
    if (Platform.OS === "web") {
      if (previewSimulation === "deleted" && consumedInitialLinkRef.current !== "sim_deleted") {
        consumedInitialLinkRef.current = "sim_deleted"
        void handleOpenDeepLink("nilelink://requests/req_deleted_404")
        return
      }
      if (previewSimulation === "forbidden" && consumedInitialLinkRef.current !== "sim_forbidden") {
        consumedInitialLinkRef.current = "sim_forbidden"
        void handleOpenDeepLink("nilelink://requests/req_other_co_403")
        return
      }
    }
    if (initialDeepLinkUrl && consumedInitialLinkRef.current !== initialDeepLinkUrl) {
      consumedInitialLinkRef.current = initialDeepLinkUrl
      void handleOpenDeepLink(initialDeepLinkUrl)
    }
  }, [handleOpenDeepLink, initialDeepLinkUrl, previewSimulation])

  const handleTapNotification = async (item: PortalNotificationItem) => {
    if (!item.isRead) {
      // Optimistically update locally and sync with D1 (`POST /api/portal/notifications/mark-read`)
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)))
      setUnreadCount((c) => Math.max(0, c - 1))

      if (Platform.OS !== "web") {
        void apiClient.markNotificationsRead({ notificationId: item.id }).catch(() => {
          void fetchNotifications({ isRefresh: true })
        })
      }
    }
    if (item.deepLink) {
      await handleOpenDeepLink(item.deepLink, item.id)
    }
  }

  const handleMarkAllRead = async () => {
    if (unreadCount === 0 || markingAll) return
    setMarkingAll(true)
    try {
      if (Platform.OS !== "web") {
        await apiClient.markNotificationsRead({})
      }
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })))
      setUnreadCount(0)
    } catch {
      setGuardBanner({
        tone: "danger",
        message:
          locale === "ar"
            ? "تعذر تحديث حالة القراءة على الخادم. حاول مرة أخرى."
            : "Could not mark notifications as read on the server. Please retry.",
      })
    } finally {
      setMarkingAll(false)
    }
  }

  const filteredItems = useMemo(
    () => filterNotificationsByTab(items, activeTab),
    [items, activeTab],
  )

  const grouped = useMemo(() => {
    const nowMs = Date.now()
    const today: PortalNotificationItem[] = []
    const earlier: PortalNotificationItem[] = []
    for (const item of filteredItems) {
      if (isSameCalendarDay(item.createdAt, nowMs)) today.push(item)
      else earlier.push(item)
    }
    return { today, earlier }
  }, [filteredItems])

  const filterTabs: Array<{ key: NotificationFilterTab; ar: string; en: string }> = [
    { key: "all", ar: "الكل", en: "All" },
    {
      key: "unread",
      ar: unreadCount > 0 ? `غير مقروء (${unreadCount})` : "غير مقروء",
      en: unreadCount > 0 ? `Unread (${unreadCount})` : "Unread",
    },
    { key: "shipments", ar: "الشحنات", en: "Shipments" },
    { key: "quotes_billing", ar: "العروض والفواتير", en: "Quotes & Billing" },
    { key: "docs_messages", ar: "المستندات والرسائل", en: "Docs & Chat" },
  ]

  const renderNotificationRow = (item: PortalNotificationItem) => {
    const iconName = getIconForEvent(item.eventType)
    const isBusy = verifyingTargetId === item.id
    return (
      <Pressable
        key={item.id}
        accessibilityRole="button"
        disabled={isBusy}
        onPress={() => void handleTapNotification(item)}
        style={[
          styles.rowCard,
          {
            flexDirection: rowDirection,
            backgroundColor: item.isRead ? palette.card : palette.surface,
            borderColor: item.isRead ? palette.border : palette.accent,
            opacity: isBusy ? 0.7 : 1,
          },
        ]}
      >
        <View
          style={[
            styles.rowIconTile,
            {
              backgroundColor: item.isRead ? palette.muted : palette.accentSoft,
            },
          ]}
        >
          <AppIcon
            name={iconName}
            size={19}
            color={item.isRead ? palette.textSecondary : palette.accent}
          />
        </View>

        <View style={styles.flexOne}>
          <View style={[styles.rowTitleLine, { flexDirection: rowDirection }]}>
            <AppText
              variant="bodyStrong"
              tone="primary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              numberOfLines={1}
              style={styles.flexOne}
            >
              {item.title}
            </AppText>
            {!item.isRead ? <View style={[styles.unreadDot, { backgroundColor: palette.accent }]} /> : null}
          </View>

          <AppText
            variant="caption"
            tone="secondary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            numberOfLines={2}
          >
            {item.message}
          </AppText>

          <View style={[styles.rowMetaLine, { flexDirection: rowDirection }]}>
            <AppText
              variant="caption"
              tone="tertiary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              latinDigits
            >
              {formatNotificationTime(item.createdAt, locale)}
            </AppText>
            {item.requiresValidityRecheck ? (
              <AppText
                variant="caption"
                tone="accent"
                locale={locale}
                resolvedTheme={resolvedTheme}
              >
                {locale === "ar" ? "· فحص صلاحية تلقائي" : "· Live validity check"}
              </AppText>
            ) : null}
          </View>
        </View>

        <AppIcon
          name={rtl ? "chevron-left" : "chevron-right"}
          size={17}
          color={palette.textTertiary}
        />
      </Pressable>
    )
  }

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      {/* Figma Notifications Top Header */}
      <View
        style={[
          styles.headerBar,
          {
            flexDirection: rowDirection,
            borderBottomColor: palette.border,
            backgroundColor: palette.canvas,
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={locale === "ar" ? "رجوع" : "Back"}
          onPress={onBack}
          style={[
            styles.iconCircle,
            { backgroundColor: palette.card, borderColor: palette.borderStrong },
          ]}
        >
          <AppIcon
            name={rtl ? "arrow-right" : "arrow-left"}
            size={18}
            color={palette.textPrimary}
          />
        </Pressable>

        <View style={styles.flexOne}>
          <View style={[styles.titleRow, { flexDirection: rowDirection }]}>
            <AppText variant="h2" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
              {locale === "ar" ? "الإشعارات" : "Notifications"}
            </AppText>
            {unreadCount > 0 ? (
              <View style={[styles.unreadCountPill, { backgroundColor: palette.accentSoft }]}>
                <AppText
                  variant="caption"
                  tone="accent"
                  locale="en"
                  resolvedTheme={resolvedTheme}
                  latinDigits
                >
                  {unreadCount}
                </AppText>
              </View>
            ) : null}
          </View>
          <View style={[styles.streamRow, { flexDirection: rowDirection }]}>
            <View
              style={[
                styles.streamDot,
                {
                  backgroundColor:
                    streamStatus === "live"
                      ? palette.positive
                      : streamStatus === "reconnecting"
                        ? palette.warning
                        : palette.textTertiary,
                },
              ]}
            />
            <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
              {streamStatus === "live"
                ? locale === "ar"
                  ? "تحديث لحظي متصل"
                  : "Live updates connected"
                : streamStatus === "reconnecting"
                  ? locale === "ar"
                    ? "جارٍ إعادة الاتصال وإعادة الجلب..."
                    : "Reconnecting & syncing..."
                  : locale === "ar"
                    ? "اسحب للتحديث"
                    : "Pull to refresh"}
            </AppText>
          </View>
        </View>

        {/* Quick AR/EN + Theme controls for instant 4-mode review */}
        <View style={[styles.headerControls, { flexDirection: rowDirection }]}>
          <Pressable
            accessibilityRole="button"
            onPress={() => onChangeLocale(locale === "ar" ? "en" : "ar")}
            style={[
              styles.langPill,
              { backgroundColor: palette.card, borderColor: palette.borderStrong },
            ]}
          >
            <AppText variant="caption" tone="primary" locale="en" resolvedTheme={resolvedTheme}>
              {locale === "ar" ? "EN" : "عربي"}
            </AppText>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => onChangeThemeMode(resolvedTheme === "dark" ? "light" : "dark")}
            style={[
              styles.iconCircle,
              { backgroundColor: palette.card, borderColor: palette.borderStrong },
            ]}
          >
            <AppIcon
              name={resolvedTheme === "dark" ? "sun" : "moon"}
              size={16}
              color={palette.textPrimary}
            />
          </Pressable>
        </View>
      </View>

      {/* Action Sub-bar: Filter Chips + Mark All Read */}
      <View style={[styles.subBar, { borderBottomColor: palette.border }]}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.filterRow, { flexDirection: rowDirection }]}
        >
          {filterTabs.map((tab) => {
            const active = activeTab === tab.key
            return (
              <Pressable
                key={tab.key}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => setActiveTab(tab.key)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? palette.accent : palette.card,
                    borderColor: active ? palette.accent : palette.border,
                  },
                ]}
              >
                <AppText
                  variant="caption"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  latinDigits
                  style={{
                    color: active ? palette.accentOnFill : palette.textSecondary,
                    fontWeight: active ? "700" : "500",
                  }}
                >
                  {locale === "ar" ? tab.ar : tab.en}
                </AppText>
              </Pressable>
            )
          })}
        </ScrollView>

        {unreadCount > 0 ? (
          <View style={[styles.markAllWrap, { flexDirection: rowDirection }]}>
            <Pressable
              accessibilityRole="button"
              disabled={markingAll}
              onPress={() => void handleMarkAllRead()}
              style={styles.markAllBtn}
            >
              <AppIcon name="check-circle" size={15} color={palette.accent} />
              <AppText variant="caption" tone="accent" locale={locale} resolvedTheme={resolvedTheme}>
                {markingAll
                  ? locale === "ar"
                    ? "جارٍ التحديث..."
                    : "Updating..."
                  : locale === "ar"
                    ? "تحديد الكل كمقروء"
                    : "Mark all as read"}
              </AppText>
            </Pressable>
          </View>
        ) : null}
      </View>

      {/* Main List */}
      <ScrollView
        style={styles.root}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void fetchNotifications({ isRefresh: true })}
            tintColor={palette.accent}
          />
        }
      >
        {guardBanner ? (
          <StateBanner
            tone={guardBanner.tone}
            message={guardBanner.message}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        ) : null}

        {loading ? (
          <LoadingSkeletonState resolvedTheme={resolvedTheme} variant="list" />
        ) : loadError ? (
          <ErrorStateView
            title={locale === "ar" ? "تعذر تحميل الإشعارات" : "Failed to load notifications"}
            description={loadError}
            retryLabel={locale === "ar" ? "إعادة المحاولة" : "Retry"}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onRetry={() => void fetchNotifications({ isRefresh: true })}
          />
        ) : filteredItems.length === 0 ? (
          <EmptyStateView
            title={
              activeTab === "unread"
                ? locale === "ar"
                  ? "لا توجد إشعارات غير مقروءة"
                  : "All caught up"
                : locale === "ar"
                  ? "لا توجد إشعارات حاليًا"
                  : "No notifications yet"
            }
            description={
              activeTab === "unread"
                ? locale === "ar"
                  ? "كل تنبيهات شركتك مقروءة ومطابقة لبوابة الموقع."
                  : "All company alerts are marked read and synced with the web portal."
                : locale === "ar"
                  ? "ستظهر هنا تحديثات الشحنات وعروض الأسعار والفواتير والمستندات والرسائل فور صدورها."
                  : "Shipment updates, quotes, invoices, document alerts, and team messages will appear here."
            }
            actionLabel={activeTab !== "all" ? (locale === "ar" ? "عرض كل الإشعارات" : "Show all notifications") : undefined}
            onActionPress={activeTab !== "all" ? () => setActiveTab("all") : undefined}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        ) : (
          <>
            {grouped.today.length > 0 ? (
              <View style={styles.sectionGroup}>
                <AppText variant="label" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                  {locale === "ar" ? "اليوم" : "Today"}
                </AppText>
                <View style={styles.cardsStack}>{grouped.today.map(renderNotificationRow)}</View>
              </View>
            ) : null}

            {grouped.earlier.length > 0 ? (
              <View style={styles.sectionGroup}>
                <AppText variant="label" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                  {locale === "ar" ? "سابقًا" : "Earlier"}
                </AppText>
                <View style={styles.cardsStack}>{grouped.earlier.map(renderNotificationRow)}</View>
              </View>
            ) : null}
          </>
        )}
      </ScrollView>

      {/* Verified Deep-Link Target Sheet */}
      <BottomSheet
        visible={verifiedTarget !== null}
        title={
          verifiedTarget
            ? locale === "ar"
              ? verifiedTarget.summary.headlineAr
              : verifiedTarget.summary.headlineEn
            : ""
        }
        onClose={() => setVerifiedTarget(null)}
        locale={locale}
        resolvedTheme={resolvedTheme}
      >
        {verifiedTarget ? (
          <View style={styles.targetSheetBody}>
            <View
              style={[
                styles.deepLinkBox,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme}>
                {verifiedTarget.canonicalUrl}
              </AppText>
              {verifiedTarget.summary.badgeAr ? (
                <View style={[styles.verifiedBadge, { backgroundColor: palette.positiveSoft }]}>
                  <AppText variant="caption" tone="positive" locale={locale} resolvedTheme={resolvedTheme}>
                    {locale === "ar"
                      ? verifiedTarget.summary.badgeAr
                      : verifiedTarget.summary.badgeEn}
                  </AppText>
                </View>
              ) : null}
            </View>

            <AppText variant="body" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
              {locale === "ar"
                ? verifiedTarget.summary.detailAr
                : verifiedTarget.summary.detailEn}
            </AppText>

            {verifiedTarget.summary.recheckNoteAr ? (
              <StateBanner
                tone="info"
                message={
                  locale === "ar"
                    ? verifiedTarget.summary.recheckNoteAr
                    : verifiedTarget.summary.recheckNoteEn ?? ""
                }
                locale={locale}
                resolvedTheme={resolvedTheme}
              />
            ) : null}

            <FigmaActionButton
              label={locale === "ar" ? "تم" : "Done"}
              variant="primary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={() => setVerifiedTarget(null)}
            />
          </View>
        ) : null}
      </BottomSheet>
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  headerBar: {
    alignItems: "center",
    gap: 12,
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  titleRow: {
    alignItems: "center",
    gap: 8,
  },
  unreadCountPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
  },
  streamRow: {
    alignItems: "center",
    gap: 6,
    marginTop: 2,
  },
  streamDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  headerControls: {
    alignItems: "center",
    gap: 8,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  langPill: {
    height: 34,
    paddingHorizontal: 10,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  subBar: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    paddingBottom: 10,
    gap: 8,
  },
  filterRow: {
    paddingHorizontal: LAYOUT.screenPadding,
    gap: 8,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  markAllWrap: {
    paddingHorizontal: LAYOUT.screenPadding,
    justifyContent: "flex-end",
  },
  markAllBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 2,
  },
  listContent: {
    padding: LAYOUT.screenPadding,
    gap: 16,
    paddingBottom: 32,
  },
  sectionGroup: {
    gap: 10,
  },
  cardsStack: {
    gap: 10,
  },
  rowCard: {
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
  },
  rowIconTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  rowTitleLine: {
    alignItems: "center",
    gap: 8,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  rowMetaLine: {
    alignItems: "center",
    gap: 6,
    marginTop: 4,
  },
  flexOne: {
    flex: 1,
  },
  targetSheetBody: {
    gap: 14,
  },
  deepLinkBox: {
    padding: 12,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    gap: 8,
    alignItems: "flex-start",
  },
  verifiedBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
})
