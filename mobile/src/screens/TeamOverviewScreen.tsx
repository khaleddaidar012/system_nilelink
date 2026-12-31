/**
 * MOB-030 — NileLink Team Overview Screen (`Team · Overview` · Figma `4:68389..68872`).
 *
 * Guarantees:
 * - Loads live staff permissions & work queues from BOTH `GET /api/auth/me` and
 *   `GET /api/admin/overview` (and refreshes on pull-to-refresh & app foreground).
 * - Strictly hides restricted financial KPIs, Accounting entry, and unauthorized queues
 *   based on live server permissions (e.g. Documents-only staff sees their review queue
 *   with ZERO financial metrics or Accounting button).
 * - Mid-session permission revocation immediately removes revoked cards/tabs on refresh.
 * - Includes the Accounting (`الحسابات`) shortcut in Team Overview strictly when
 *   `capabilities.canAccessAccounts === true` (MOB-030 + MOB-042).
 * - Blocks non-staff/customer sessions with a strict 403 / access-denied state.
 */

import React, { useCallback, useEffect, useMemo, useState } from "react"
import {
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native"
import {
  TeamBottomNav,
  type TeamTabKey,
} from "../components/navigation/TeamBottomNav"
import {
  ErrorStateView,
  LoadingSkeletonState,
} from "../components/states/SharedStates"
import { BottomSheet, StateBanner, StatusBadge } from "../components/ui"
import { AppIcon, type AppIconName } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import { useConnectivityRefresh } from "../offline/useConnectivityRefresh"
import {
  canStaffAccessDestination,
  createIsolatedWebPreviewStaffOverview,
  parseStaffOverviewResponse,
  resolveStaffCapabilities,
  type StaffCapabilities,
  type StaffOverviewSnapshot,
  type TeamDestinationKey,
  type TeamPreviewRolePreset,
} from "../staff/teamOverviewCore"
import { isStaffRole, type SessionBootstrapSnapshot } from "../navigation/routingCore"
import { isRtlLocale, type AppLocale } from "../i18n/translations"
import type { NileLinkMobileApiClient } from "../services/apiClient"
import { NileLinkApiError } from "../services/apiContract"
import { formatDateDMY } from "../theme/formatting"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  type ResolvedTheme,
  type ThemeMode,
} from "../theme/tokens"

export interface TeamOverviewScreenProps {
  apiClient: NileLinkMobileApiClient
  session: SessionBootstrapSnapshot
  previewRolePreset?: TeamPreviewRolePreset
  onChangePreviewRolePreset?: (preset: TeamPreviewRolePreset) => void
  onOverviewLoaded?: (snapshot: StaffOverviewSnapshot) => void
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onOpenMore: () => void
  onOpenRequests?: () => void
  onOpenDocuments?: () => void
  onOpenCustomers?: () => void
  onOpenAccounting?: () => void
  onOpenWhatsAppInbox?: () => void
  /** MOB-045: Live per-user unread WhatsApp count shown on WhatsApp entry & Team bar. */
  whatsAppUnreadCount?: number | null
  /** MOB-051: Employee Mailbox shortcut & live unread count. */
  onOpenMailbox?: () => void
  mailboxUnreadCount?: number | null
  /** MOB-056: External Quotations shortcut & live per-staff unseen badge. */
  onOpenExternalQuotations?: () => void
  externalQuotesUnreadCount?: number | null
  onOpenMessages: () => void
  onOpenNotifications: () => void
  onOpenSettings: () => void
  onSessionExpired?: () => void
  onUnauthorizedAccess?: () => void
}

interface ModulePreviewModalState {
  destination: TeamDestinationKey
  titleAr: string
  titleEn: string
  descriptionAr: string
  descriptionEn: string
  metricLabelAr?: string
  metricLabelEn?: string
  metricValue?: string
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return "NL"
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase()
}

function getCategoryLabel(capabilities: StaffCapabilities, locale: AppLocale): string {
  const ar = locale === "ar"
  if (capabilities.role === "super_admin") return ar ? "مدير عام" : "Super Admin"
  if (capabilities.readOnly || capabilities.staffCategory === "designer") {
    return ar ? "مصمم · للقراءة فقط" : "Designer · Read-Only"
  }
  if (capabilities.staffCategory === "accounts") {
    return ar ? "فريق الحسابات" : "Accounts Team"
  }
  if (capabilities.canReviewDocuments && !capabilities.canViewRequests) {
    return ar ? "مراجعة الوثائق" : "Documents Team"
  }
  return ar ? "فريق العمليات" : "Operations Team"
}

function getPreviewStaffIdentity(preset: TeamPreviewRolePreset, locale: AppLocale): {
  name: string
  email: string
} {
  const ar = locale === "ar"
  if (preset === "docs_staff") {
    return {
      name: ar ? "نورهان سمير" : "Nourhan Samir",
      email: "docs@nilelinklogistics.com",
    }
  }
  if (preset === "accounts_staff") {
    return {
      name: ar ? "كريم عادل" : "Karim Adel",
      email: "accounts@nilelinklogistics.com",
    }
  }
  if (preset === "designer") {
    return {
      name: ar ? "يوسف حسام" : "Youssef Hossam",
      email: "design@nilelinklogistics.com",
    }
  }
  return {
    name: ar ? "محمد الزناتي" : "Mohamed El-Zanaty",
    email: "admin@nilelinklogistics.com",
  }
}

export function TeamOverviewScreen({
  apiClient,
  session,
  previewRolePreset = "super_admin",
  onChangePreviewRolePreset,
  onOverviewLoaded,
  locale,
  themeMode,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onOpenMore,
  onOpenRequests,
  onOpenDocuments,
  onOpenCustomers,
  onOpenAccounting,
  onOpenWhatsAppInbox,
  whatsAppUnreadCount = null,
  onOpenMailbox,
  mailboxUnreadCount = null,
  onOpenExternalQuotations,
  externalQuotesUnreadCount = null,
  onOpenMessages,
  onOpenNotifications,
  onOpenSettings,
  onSessionExpired,
  onUnauthorizedAccess,
}: TeamOverviewScreenProps) {
  const palette = getPalette(resolvedTheme)
  const heroBg = resolvedTheme === "dark" ? "#1e1c1a" : "#161616"
  const heroText = "#f2eee6"
  const heroMuted = "#b8b0a4"
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"
  const ar = locale === "ar"

  const isAuthorizedSession =
    Platform.OS === "web" || isStaffRole(session.role)

  const [snapshot, setSnapshot] = useState<StaffOverviewSnapshot | null>(() =>
    Platform.OS === "web"
      ? createIsolatedWebPreviewStaffOverview(previewRolePreset, locale)
      : null,
  )
  const [liveUserName, setLiveUserName] = useState<string>(
    session.userName || getPreviewStaffIdentity(previewRolePreset, locale).name,
  )
  const [unreadCount, setUnreadCount] = useState<number>(0)
  const [loading, setLoading] = useState<boolean>(Platform.OS !== "web")
  const [refreshing, setRefreshing] = useState<boolean>(false)
  const [errorState, setErrorState] = useState<"none" | "forbidden" | "network">("none")
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [upcomingModal, setUpcomingModal] = useState<ModulePreviewModalState | null>(null)

  // Keep web preview synchronized when role preset or locale toggles
  useEffect(() => {
    if (Platform.OS === "web") {
      const next = createIsolatedWebPreviewStaffOverview(previewRolePreset, locale)
      setSnapshot(next)
      setLiveUserName(getPreviewStaffIdentity(previewRolePreset, locale).name)
      onOverviewLoaded?.(next)
      setErrorState("none")
      setLoading(false)
    }
  }, [locale, onOverviewLoaded, previewRolePreset])

  const fetchLiveOverview = useCallback(
    async (opts: { isRefresh?: boolean } = {}) => {
      if (!isAuthorizedSession) {
        setErrorState("forbidden")
        setSnapshot(null)
        setLoading(false)
        setRefreshing(false)
        return
      }
      if (opts.isRefresh) setRefreshing(true)
      setErrorState("none")
      setErrorMessage(null)

      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 140))
        const next = createIsolatedWebPreviewStaffOverview(previewRolePreset, locale)
        setSnapshot(next)
        onOverviewLoaded?.(next)
        setLoading(false)
        setRefreshing(false)
        return
      }

      try {
        const [meResult, overviewResult] = await Promise.all([
          apiClient.getAuthMe(),
          apiClient.getAdminOverview(),
        ])

        const meUser =
          meResult.user && typeof meResult.user === "object"
            ? (meResult.user as unknown as Record<string, unknown>)
            : null
        const meRole =
          meUser && typeof meUser.role === "string"
            ? (meUser.role as SessionBootstrapSnapshot["role"])
            : session.role

        if (!isStaffRole(meRole)) {
          setSnapshot(null)
          setErrorState("forbidden")
          onUnauthorizedAccess?.()
          return
        }

        if (meUser) {
          const full = `${String(meUser.firstName ?? "")} ${String(meUser.lastName ?? "")}`.trim()
          if (full) setLiveUserName(full)
        }
        if (typeof meResult.unreadNotificationsCount === "number") {
          setUnreadCount(meResult.unreadNotificationsCount)
        }

        // Merge live `/api/auth/me` permissions as fallback if overview omits permissions
        const mergedRaw: Record<string, unknown> = {
          ...overviewResult,
          permissions:
            overviewResult.permissions && typeof overviewResult.permissions === "object"
              ? overviewResult.permissions
              : {
                  role: meRole,
                  ...(meUser?.staffPermissions &&
                  typeof meUser.staffPermissions === "object"
                    ? (meUser.staffPermissions as Record<string, unknown>)
                    : {}),
                },
        }
        const parsed = parseStaffOverviewResponse(mergedRaw, meRole)
        setSnapshot(parsed)
        onOverviewLoaded?.(parsed)
      } catch (err) {
        if (err instanceof NileLinkApiError) {
          if (err.code === "session_expired" || err.httpStatus === 401) {
            onSessionExpired?.()
            return
          }
          if (err.code === "forbidden" || err.httpStatus === 403) {
            setSnapshot(null)
            setErrorState("forbidden")
            onUnauthorizedAccess?.()
            return
          }
        }
        setErrorState("network")
        setErrorMessage(
          ar
            ? "تعذر تحميل مؤشرات فريق العمل حاليًا. تحقق من الاتصال وأعد المحاولة."
            : "Could not load team overview right now. Check connection and retry.",
        )
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [
      apiClient,
      ar,
      isAuthorizedSession,
      locale,
      onOverviewLoaded,
      onSessionExpired,
      onUnauthorizedAccess,
      previewRolePreset,
      session.role,
    ],
  )

  useEffect(() => {
    if (Platform.OS !== "web") {
      void fetchLiveOverview()
    }
  }, [fetchLiveOverview])

  useConnectivityRefresh({
    onReconnectOrForeground: () => {
      if (Platform.OS !== "web") {
        void fetchLiveOverview({ isRefresh: true })
      }
    },
  })

  const capabilities = useMemo(
    () =>
      snapshot?.capabilities ??
      resolveStaffCapabilities({ role: isAuthorizedSession ? session.role : null }),
    [isAuthorizedSession, session.role, snapshot?.capabilities],
  )

  const handleOpenDestination = (dest: TeamDestinationKey) => {
    if (!canStaffAccessDestination(dest, capabilities)) {
      return
    }
    if (dest === "staff_home") return
    if (dest === "staff_more") {
      onOpenMore()
      return
    }
    if (dest === "staff_messages") {
      onOpenMessages()
      return
    }
    if (dest === "staff_whatsapp_inbox") {
      onOpenWhatsAppInbox?.()
      return
    }
    if (dest === "staff_mailbox") {
      onOpenMailbox?.()
      return
    }
    if (dest === "staff_external_quotations") {
      onOpenExternalQuotations?.()
      return
    }
    if (dest === "settings") {
      onOpenSettings()
      return
    }

    if (dest === "staff_requests") {
      if (onOpenRequests) {
        onOpenRequests()
        return
      }
      setUpcomingModal({
        destination: dest,
        titleAr: "طلبات العملاء والتشغيل",
        titleEn: "Requests & Operations",
        descriptionAr:
          "يتم تجهيز شاشة طابور الطلبات التفصيلية والتسعير في الخطوة التالية (MOB-031). الأرقام المعروضة مطابقة للوحة الويب.",
        descriptionEn:
          "The full Requests Queue & Operations screen is next in MOB-031. Counts match the live web dashboard.",
        metricLabelAr: "الطلبات النشطة حاليًا",
        metricLabelEn: "Active Requests",
        metricValue: String(snapshot?.workQueues.requests?.pendingServiceRequests ?? 0),
      })
      return
    }
    if (dest === "staff_documents") {
      if (onOpenDocuments) {
        onOpenDocuments()
        return
      }
      setUpcomingModal({
        destination: dest,
        titleAr: "طابور مراجعة الوثائق",
        titleEn: "Document Review Queue",
        descriptionAr:
          "يتم تجهيز شاشة اعتماد ورفض المستندات وتنبيهات انتهاء الصلاحية في MOB-034. طابورك الحالي جاهز للمتابعة.",
        descriptionEn:
          "Document approval/rejection and expiry controls are scheduled in MOB-034. Your live queue is synced.",
        metricLabelAr: "مستندات بانتظار المراجعة",
        metricLabelEn: "Pending Review Docs",
        metricValue: String(snapshot?.workQueues.documents?.pendingReviewDocs ?? 0),
      })
      return
    }
    if (dest === "staff_customers") {
      if (onOpenCustomers) {
        onOpenCustomers()
        return
      }
      setUpcomingModal({
        destination: dest,
        titleAr: "دليل العملاء والشركات",
        titleEn: "Customers Directory",
        descriptionAr:
          "سيتم ربط شاشة البحث عن العملاء وتفاصيل الامتثال في MOB-035 بناءً على نفس صلاحياتك الحالية.",
        descriptionEn:
          "Customer search and company compliance profiles will open here in MOB-035 under your live permissions.",
        metricLabelAr: "إجمالي الشركات",
        metricLabelEn: "Total Companies",
        metricValue: String(snapshot?.workQueues.customers?.totalCustomers ?? 0),
      })
      return
    }
    if (dest === "staff_accounting") {
      if (onOpenAccounting) {
        onOpenAccounting()
        return
      }
      setUpcomingModal({
        destination: dest,
        titleAr: "الحسابات والخزينة (MOB-042)",
        titleEn: "Accounting & Treasury (MOB-042)",
        descriptionAr:
          "هذا المدخل متاح فقط لأصحاب صلاحية الحسابات. يضم لوحة الحسابات، دليل الجهات، كشف الحساب، التحويل الجمركي وإقفال الشهر.",
        descriptionEn:
          "Visible strictly to accounts-authorized staff. Covers Accounting Overview, Ledger Directory, Statements, FX & Month Close.",
        metricLabelAr: "الفواتير المفتوحة",
        metricLabelEn: "Open Invoices",
        metricValue: String(snapshot?.workQueues.financials?.openInvoicesCount ?? 0),
      })
    }
  }

  const handleSelectBottomTab = (tab: TeamTabKey) => {
    handleOpenDestination(tab as TeamDestinationKey)
  }

  const heroPrimaryMetric = useMemo(() => {
    const q = snapshot?.workQueues
    if (!q) {
      return {
        labelAr: "مساحة عمل الفريق",
        labelEn: "Team Workspace",
        value: "—",
        subAr: "جارٍ تحميل مؤشرات العمل",
        subEn: "Loading workspace metrics",
      }
    }
    // Documents-only staff sees their documents queue prominently with ZERO financial numbers
    if (q.documents && !q.requests && !q.financials) {
      return {
        labelAr: "طابور مراجعة الوثائق",
        labelEn: "Documents Review Queue",
        value: String(q.documents.pendingReviewDocs),
        subAr: `${q.documents.expiringSoonDocs} قريب الانتهاء · ${q.documents.expiredDocs} منتهي`,
        subEn: `${q.documents.expiringSoonDocs} expiring soon · ${q.documents.expiredDocs} expired`,
      }
    }
    // Accounts-only staff sees open invoices prominently
    if (q.financials && !q.requests && !q.documents) {
      return {
        labelAr: "الفواتير المفتوحة للحسابات",
        labelEn: "Open Accounts Invoices",
        value: String(q.financials.openInvoicesCount),
        subAr: `${q.financials.paidInvoicesCount} مدفوعة · ${q.financials.totalInvoices} إجمالي`,
        subEn: `${q.financials.paidInvoicesCount} paid · ${q.financials.totalInvoices} total`,
      }
    }
    // Operations / Super Admin primary workload
    if (q.requests) {
      return {
        labelAr: "الطلبات قيد التشغيل والمتابعة",
        labelEn: "Active Service Requests",
        value: String(q.requests.pendingServiceRequests),
        subAr: `${q.requests.quotePendingRequests} بانتظار تسعير · ${q.requests.processingRequests} قيد التنفيذ`,
        subEn: `${q.requests.quotePendingRequests} awaiting quote · ${q.requests.processingRequests} processing`,
      }
    }
    return {
      labelAr: "دليل العملاء",
      labelEn: "Active Customers",
      value: String(q.customers?.activeCustomers ?? 0),
      subAr: `${q.customers?.totalCustomers ?? 0} شركة مسجلة`,
      subEn: `${q.customers?.totalCustomers ?? 0} registered companies`,
    }
  }, [snapshot?.workQueues])

  const quickShortcuts = useMemo(() => {
    const items: Array<{
      key: TeamDestinationKey
      icon: AppIconName
      ar: string
      en: string
      highlight?: boolean
    }> = []

    if (canStaffAccessDestination("staff_whatsapp_inbox", capabilities)) {
      items.push({
        key: "staff_whatsapp_inbox",
        icon: "whatsapp",
        ar: "واتساب الشركة",
        en: "WhatsApp",
        highlight: true,
      })
    }
    if (canStaffAccessDestination("staff_mailbox", capabilities)) {
      items.push({
        key: "staff_mailbox",
        icon: "mail",
        ar: "البريد الإلكتروني",
        en: "Mailbox",
        highlight: true,
      })
    }
    if (canStaffAccessDestination("staff_external_quotations", capabilities)) {
      items.push({
        key: "staff_external_quotations",
        icon: "quotes",
        ar: "عروض خارجية",
        en: "External Quotes",
        highlight: true,
      })
    }
    if (capabilities.canViewRequests) {
      items.push({ key: "staff_requests", icon: "send", ar: "الطلبات", en: "Requests" })
    }
    if (capabilities.canReviewDocuments) {
      items.push({
        key: "staff_documents",
        icon: "legal-documents",
        ar: "مراجعة الوثائق",
        en: "Docs Queue",
      })
    }
    if (
      capabilities.canManageCustomers ||
      capabilities.canReviewDocuments ||
      capabilities.canViewFinancials
    ) {
      items.push({ key: "staff_customers", icon: "users", ar: "العملاء", en: "Customers" })
    }
    // Strictly show Accounting ONLY when `canAccessAccounts === true` (MOB-030 + MOB-042)!
    if (capabilities.canAccessAccounts) {
      items.push({
        key: "staff_accounting",
        icon: "wallet",
        ar: "الحسابات",
        en: "Accounting",
        highlight: true,
      })
    }
    items.push({
      key: "staff_messages",
      icon: "message-square",
      ar: "المحادثات",
      en: "Messages",
    })
    items.push({ key: "staff_more", icon: "menu", ar: "المزيد", en: "More" })

    return items
  }, [capabilities])

  const systemHealthBadge = useMemo(() => {
    const st = snapshot?.systemStatus ?? "healthy"
    if (st === "critical") {
      return { tone: "danger" as const, ar: "تنبيه حرج", en: "Critical" }
    }
    if (st === "warning") {
      return { tone: "warning" as const, ar: "يحتاج مراجعة", en: "Needs Review" }
    }
    return { tone: "positive" as const, ar: "النظام مستقر", en: "Healthy" }
  }, [snapshot?.systemStatus])

  const displayName = liveUserName || (ar ? "فريق نايل لينك" : "NileLink Team")

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      {/* Top Team Header */}
      <View
        style={[
          styles.header,
          {
            flexDirection: rowDirection,
            borderBottomColor: palette.border,
            backgroundColor: palette.canvas,
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          onPress={onOpenMore}
          style={[styles.identityGroup, { flexDirection: rowDirection }]}
        >
          <View style={[styles.avatarCircle, { backgroundColor: palette.accentSoft }]}>
            <AppText
              variant="bodyStrong"
              tone="accent"
              locale="en"
              resolvedTheme={resolvedTheme}
              align="center"
            >
              {getInitials(displayName)}
            </AppText>
          </View>
          <View style={[styles.identityText, { alignItems: rtl ? "flex-end" : "flex-start" }]}>
            <AppText
              variant="caption"
              tone="secondary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              numberOfLines={1}
            >
              {getCategoryLabel(capabilities, locale)}
            </AppText>
            <AppText
              variant="title"
              tone="primary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              numberOfLines={1}
            >
              {displayName}
            </AppText>
          </View>
        </Pressable>

        <View style={[styles.headerActions, { flexDirection: rowDirection }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={ar ? "تغيير اللغة" : "Toggle language"}
            onPress={() => onChangeLocale(ar ? "en" : "ar")}
            style={[
              styles.iconButton,
              { backgroundColor: palette.card, borderColor: palette.borderStrong },
            ]}
          >
            <AppText variant="caption" tone="primary" locale="en" resolvedTheme={resolvedTheme}>
              {ar ? "EN" : "AR"}
            </AppText>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={ar ? "تغيير المظهر" : "Toggle theme"}
            onPress={() => onChangeThemeMode(resolvedTheme === "dark" ? "light" : "dark")}
            style={[
              styles.iconButton,
              { backgroundColor: palette.card, borderColor: palette.borderStrong },
            ]}
          >
            <AppIcon
              name={resolvedTheme === "dark" ? "sun" : "moon"}
              size={18}
              color={palette.textPrimary}
            />
          </Pressable>
          {canStaffAccessDestination("staff_whatsapp_inbox", capabilities) && onOpenWhatsAppInbox ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={ar ? "صندوق واتساب الشركة" : "Company WhatsApp Inbox"}
              onPress={onOpenWhatsAppInbox}
              style={[
                styles.iconButton,
                {
                  backgroundColor: "rgba(22, 163, 108, 0.14)",
                  borderColor: "rgba(22, 163, 108, 0.45)",
                },
              ]}
            >
              <AppIcon name="whatsapp" size={18} color="#16a36c" />
              {whatsAppUnreadCount && whatsAppUnreadCount > 0 ? (
                <View
                  style={[
                    styles.bellBadge,
                    rtl ? styles.bellBadgeLeft : styles.bellBadgeRight,
                    { backgroundColor: "#087754" },
                  ]}
                >
                  <AppText variant="caption" locale="en" resolvedTheme={resolvedTheme} style={styles.bellBadgeText}>
                    {whatsAppUnreadCount > 99 ? "99+" : String(whatsAppUnreadCount)}
                  </AppText>
                </View>
              ) : null}
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={ar ? "المحادثات" : "Messages"}
            onPress={onOpenMessages}
            style={[
              styles.iconButton,
              { backgroundColor: palette.card, borderColor: palette.borderStrong },
            ]}
          >
            <AppIcon name="message-square" size={18} color={palette.textPrimary} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={ar ? "الإشعارات" : "Notifications"}
            onPress={onOpenNotifications}
            style={[
              styles.iconButton,
              { backgroundColor: palette.card, borderColor: palette.borderStrong },
            ]}
          >
            <AppIcon name="bell" size={18} color={palette.textPrimary} />
            {unreadCount > 0 ? (
              <View style={[styles.bellBadge, rtl ? styles.bellBadgeLeft : styles.bellBadgeRight]}>
                <AppText variant="caption" locale="en" resolvedTheme={resolvedTheme} style={styles.bellBadgeText}>
                  {unreadCount > 9 ? "9+" : String(unreadCount)}
                </AppText>
              </View>
            ) : null}
          </Pressable>
        </View>
      </View>

      {/* Isolated Web Preview Role Switcher (web-only, zero prod impact) */}
      {Platform.OS === "web" && onChangePreviewRolePreset ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[
            styles.previewRoleStrip,
            { flexDirection: rowDirection },
          ]}
          style={[
            styles.previewRoleBar,
            { backgroundColor: palette.surface, borderBottomColor: palette.border },
          ]}
        >
          {(
            [
              { id: "super_admin", ar: "مدير عام", en: "Super Admin" },
              { id: "docs_staff", ar: "موظف وثائق فقط", en: "Docs Staff Only" },
              { id: "accounts_staff", ar: "موظف حسابات", en: "Accounts Staff" },
              { id: "designer", ar: "مصمم (قراءة فقط)", en: "Designer (RO)" },
            ] as const
          ).map((item) => {
            const selected = previewRolePreset === item.id
            return (
              <Pressable
                key={item.id}
                onPress={() => onChangePreviewRolePreset(item.id)}
                style={[
                  styles.roleChip,
                  {
                    backgroundColor: selected ? palette.accent : palette.card,
                    borderColor: selected ? palette.accent : palette.borderStrong,
                  },
                ]}
              >
                <AppText
                  variant="caption"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  style={{
                    color: selected ? "#ffffff" : palette.textSecondary,
                    fontWeight: selected ? "700" : "500",
                  }}
                >
                  {ar ? item.ar : item.en}
                </AppText>
              </Pressable>
            )
          })}
        </ScrollView>
      ) : null}

      {/* Main Content */}
      {errorState === "forbidden" ? (
        <View style={styles.stateWrap}>
          <ErrorStateView
            title={ar ? "غير مصرح بالوصول" : "Access Restricted"}
            description={
              ar
                ? "لوحة فريق نايل لينك متاحة لموظفي الشركة فقط ولا يمكن فتحها من حساب عميل."
                : "NileLink Team Overview is restricted to authorized staff accounts only."
            }
            retryLabel={ar ? "العودة" : "Go Back"}
            onRetry={() => onUnauthorizedAccess?.()}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        </View>
      ) : loading ? (
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <LoadingSkeletonState variant="dashboard" resolvedTheme={resolvedTheme} />
        </ScrollView>
      ) : errorState === "network" && !snapshot ? (
        <View style={styles.stateWrap}>
          <ErrorStateView
            title={ar ? "تعذر تحميل اللوحة" : "Could Not Load Overview"}
            description={errorMessage ?? ""}
            retryLabel={ar ? "إعادة المحاولة" : "Retry"}
            onRetry={() => void fetchLiveOverview()}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void fetchLiveOverview({ isRefresh: true })}
              tintColor={palette.accent}
            />
          }
        >
          {/* Obsidian Hero Card */}
          <View style={[styles.heroCard, { backgroundColor: heroBg }]}>
            <View style={[styles.heroTopRow, { flexDirection: rowDirection }]}>
              <View style={[styles.heroTagRow, { flexDirection: rowDirection }]}>
                <AppIcon name="shield-check" size={16} color={palette.accent} />
                <AppText
                  variant="caption"
                  locale={locale}
                  resolvedTheme="dark"
                  style={{ color: heroMuted, fontWeight: "600" }}
                >
                  {ar ? "لوحة فريق نايل لينك" : "NILELINK TEAM CONSOLE"}
                </AppText>
              </View>
              <StatusBadge
                label={ar ? systemHealthBadge.ar : systemHealthBadge.en}
                tone={systemHealthBadge.tone}
                locale={locale}
                resolvedTheme="dark"
              />
            </View>

            <View style={{ alignItems: rtl ? "flex-end" : "flex-start", gap: 4 }}>
              <AppText
                variant="caption"
                locale={locale}
                resolvedTheme="dark"
                style={{ color: heroMuted }}
              >
                {ar ? heroPrimaryMetric.labelAr : heroPrimaryMetric.labelEn}
              </AppText>
              <AppText
                variant="display"
                locale="en"
                resolvedTheme="dark"
                latinDigits
                style={{ color: heroText }}
              >
                {heroPrimaryMetric.value}
              </AppText>
              <AppText
                variant="body"
                locale={locale}
                resolvedTheme="dark"
                align={textAlign}
                style={{ color: heroMuted }}
              >
                {ar ? heroPrimaryMetric.subAr : heroPrimaryMetric.subEn}
              </AppText>
            </View>

            {/* Context-Aware Primary Action Inside Hero */}
            <View style={[styles.heroActionsRow, { flexDirection: rowDirection }]}>
              {capabilities.canReviewDocuments && !capabilities.canAccessAccounts ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => handleOpenDestination("staff_documents")}
                  style={[styles.heroPrimaryBtn, { backgroundColor: palette.accent }]}
                >
                  <AppIcon name="legal-documents" size={16} color="#ffffff" />
                  <AppText variant="bodyStrong" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff" }}>
                    {ar ? "فتح طابور الوثائق" : "Open Docs Queue"}
                  </AppText>
                </Pressable>
              ) : capabilities.canAccessAccounts ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => handleOpenDestination("staff_accounting")}
                  style={[styles.heroPrimaryBtn, { backgroundColor: palette.accent }]}
                >
                  <AppIcon name="wallet" size={16} color="#ffffff" />
                  <AppText variant="bodyStrong" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff" }}>
                    {ar ? "دخول الحسابات" : "Open Accounting"}
                  </AppText>
                </Pressable>
              ) : capabilities.canViewRequests ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => handleOpenDestination("staff_requests")}
                  style={[styles.heroPrimaryBtn, { backgroundColor: palette.accent }]}
                >
                  <AppIcon name="send" size={16} color="#ffffff" />
                  <AppText variant="bodyStrong" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff" }}>
                    {ar ? "متابعة الطلبات" : "View Requests"}
                  </AppText>
                </Pressable>
              ) : null}

              <Pressable
                accessibilityRole="button"
                onPress={onOpenMore}
                style={[styles.heroSecondaryBtn, { borderColor: "rgba(242,238,230,0.22)" }]}
              >
                <AppText variant="caption" locale={locale} resolvedTheme="dark" style={{ color: heroText, fontWeight: "600" }}>
                  {ar ? "قائمة المزيد" : "More Tools"}
                </AppText>
              </Pressable>
            </View>

            {capabilities.readOnly ? (
              <View style={[styles.readOnlyStrip, { flexDirection: rowDirection }]}>
                <AppIcon name="eye" size={15} color={palette.accent} />
                <AppText
                  variant="caption"
                  locale={locale}
                  resolvedTheme="dark"
                  align={textAlign}
                  style={{ color: heroMuted, flex: 1 }}
                >
                  {ar
                    ? "وضع القراءة فقط مفعّل لحساب المصمم — جميع الإجراءات التعديلية محمية."
                    : "Read-only Designer mode active — all write and approval actions are disabled."}
                </AppText>
              </View>
            ) : null}
          </View>

          {/* System Alerts if present */}
          {snapshot && snapshot.alerts.length > 0 ? (
            <View style={{ gap: 8 }}>
              {snapshot.alerts.map((alert) => (
                <StateBanner
                  key={alert.id}
                  tone={
                    alert.level === "critical"
                      ? "danger"
                      : alert.level === "warning"
                        ? "warning"
                        : "info"
                  }
                  title={ar ? alert.titleAr : alert.titleEn}
                  message={ar ? alert.messageAr : alert.messageEn}
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                />
              ))}
            </View>
          ) : null}

          {/* Quick Shortcuts Strip (strictly authorized destinations) */}
          <View style={{ gap: 10 }}>
            <AppText
              variant="title"
              tone="primary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              align={textAlign}
            >
              {ar ? "الاختصارات السريعة" : "Quick Shortcuts"}
            </AppText>
            <View style={[styles.shortcutsGrid, { flexDirection: rowDirection }]}>
              {quickShortcuts.map((sc) => {
                const isWa = sc.key === "staff_whatsapp_inbox"
                const isMail = sc.key === "staff_mailbox"
                const isExtQuotes = sc.key === "staff_external_quotations"
                const waCount = isWa && whatsAppUnreadCount && whatsAppUnreadCount > 0 ? whatsAppUnreadCount : 0
                const mailCount = isMail && mailboxUnreadCount && mailboxUnreadCount > 0 ? mailboxUnreadCount : 0
                const extCount =
                  isExtQuotes && externalQuotesUnreadCount && externalQuotesUnreadCount > 0
                    ? externalQuotesUnreadCount
                    : 0
                const badgeCount = isWa ? waCount : isMail ? mailCount : isExtQuotes ? extCount : 0
                const badgeBg = isWa ? "#087754" : palette.accent
                return (
                  <Pressable
                    key={sc.key}
                    accessibilityRole="button"
                    onPress={() => handleOpenDestination(sc.key)}
                    style={[
                      styles.shortcutTile,
                      {
                        backgroundColor: isWa
                          ? "rgba(22, 163, 108, 0.10)"
                          : sc.highlight
                            ? palette.accentSoft
                            : palette.card,
                        borderColor: isWa
                          ? "rgba(22, 163, 108, 0.45)"
                          : sc.highlight
                            ? palette.accent
                            : palette.border,
                        position: "relative",
                      },
                    ]}
                  >
                    {badgeCount > 0 ? (
                      <View
                        style={[
                          styles.bellBadge,
                          rtl ? { top: 8, left: 8 } : { top: 8, right: 8 },
                          { backgroundColor: badgeBg },
                        ]}
                      >
                        <AppText variant="caption" locale="en" resolvedTheme="dark" style={styles.bellBadgeText}>
                          {badgeCount > 99 ? "99+" : String(badgeCount)}
                        </AppText>
                      </View>
                    ) : null}
                    <View
                      style={[
                        styles.shortcutIconWrap,
                        {
                          backgroundColor: isWa
                            ? "#16a36c"
                            : sc.highlight
                              ? palette.accent
                              : palette.subtle,
                        },
                      ]}
                    >
                      <AppIcon
                        name={sc.icon}
                        size={18}
                        color={isWa || sc.highlight ? "#ffffff" : palette.accent}
                      />
                    </View>
                    <AppText
                      variant="caption"
                      tone={isWa ? "primary" : sc.highlight ? "accent" : "primary"}
                      locale={locale}
                      resolvedTheme={resolvedTheme}
                      align="center"
                      numberOfLines={1}
                      style={{ fontWeight: "600", ...(isWa ? { color: "#16a36c" } : null) }}
                    >
                      {ar ? sc.ar : sc.en}
                    </AppText>
                  </Pressable>
                )
              })}
            </View>
          </View>

          {/* Permission-Gated KPI Grid */}
          <View style={{ gap: 10 }}>
            <View style={[styles.sectionHeaderRow, { flexDirection: rowDirection }]}>
              <AppText
                variant="title"
                tone="primary"
                locale={locale}
                resolvedTheme={resolvedTheme}
              >
                {ar ? "مؤشرات العمل الفعلية" : "Live Work Queues"}
              </AppText>
              <Pressable
                accessibilityRole="button"
                onPress={() => void fetchLiveOverview({ isRefresh: true })}
                style={[styles.refreshPill, { flexDirection: rowDirection }]}
              >
                <AppIcon name="refresh-cw" size={14} color={palette.accent} />
                <AppText variant="caption" tone="accent" locale={locale} resolvedTheme={resolvedTheme}>
                  {ar ? "تحديث" : "Refresh"}
                </AppText>
              </Pressable>
            </View>

            <View style={[styles.kpiGrid, { flexDirection: rowDirection }]}>
              {snapshot?.workQueues.requests ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => handleOpenDestination("staff_requests")}
                  style={[
                    styles.kpiCard,
                    { backgroundColor: palette.card, borderColor: palette.border },
                  ]}
                >
                  <View style={[styles.kpiCardTop, { flexDirection: rowDirection }]}>
                    <View style={[styles.kpiIconBox, { backgroundColor: palette.accentSoft }]}>
                      <AppIcon name="send" size={18} color={palette.accent} />
                    </View>
                    <StatusBadge
                      label={`${snapshot.workQueues.requests.quotePendingRequests} ${ar ? "تسعير" : "quotes"}`}
                      tone="warning"
                      locale={locale}
                      resolvedTheme={resolvedTheme}
                    />
                  </View>
                  <AppText
                    variant="h1"
                    tone="primary"
                    locale="en"
                    resolvedTheme={resolvedTheme}
                    latinDigits
                    align={textAlign}
                  >
                    {String(snapshot.workQueues.requests.pendingServiceRequests)}
                  </AppText>
                  <AppText
                    variant="bodyStrong"
                    tone="primary"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    align={textAlign}
                  >
                    {ar ? "الطلبات النشطة" : "Active Requests"}
                  </AppText>
                  <AppText
                    variant="caption"
                    tone="secondary"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    align={textAlign}
                  >
                    {ar
                      ? `من إجمالي ${snapshot.workQueues.requests.totalServiceRequests} طلب`
                      : `Out of ${snapshot.workQueues.requests.totalServiceRequests} total`}
                  </AppText>
                </Pressable>
              ) : null}

              {snapshot?.workQueues.documents ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => handleOpenDestination("staff_documents")}
                  style={[
                    styles.kpiCard,
                    { backgroundColor: palette.card, borderColor: palette.border },
                  ]}
                >
                  <View style={[styles.kpiCardTop, { flexDirection: rowDirection }]}>
                    <View style={[styles.kpiIconBox, { backgroundColor: palette.accentSoft }]}>
                      <AppIcon name="legal-documents" size={18} color={palette.accent} />
                    </View>
                    {snapshot.workQueues.documents.expiredDocs > 0 ? (
                      <StatusBadge
                        label={`${snapshot.workQueues.documents.expiredDocs} ${ar ? "منتهي" : "expired"}`}
                        tone="danger"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                      />
                    ) : null}
                  </View>
                  <AppText
                    variant="h1"
                    tone="primary"
                    locale="en"
                    resolvedTheme={resolvedTheme}
                    latinDigits
                    align={textAlign}
                  >
                    {String(snapshot.workQueues.documents.pendingReviewDocs)}
                  </AppText>
                  <AppText
                    variant="bodyStrong"
                    tone="primary"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    align={textAlign}
                  >
                    {ar ? "مستندات للمراجعة" : "Docs Pending Review"}
                  </AppText>
                  <AppText
                    variant="caption"
                    tone="secondary"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    align={textAlign}
                  >
                    {ar
                      ? `${snapshot.workQueues.documents.expiringSoonDocs} قريب الانتهاء`
                      : `${snapshot.workQueues.documents.expiringSoonDocs} expiring soon`}
                  </AppText>
                </Pressable>
              ) : null}

              {snapshot?.workQueues.customers ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => handleOpenDestination("staff_customers")}
                  style={[
                    styles.kpiCard,
                    { backgroundColor: palette.card, borderColor: palette.border },
                  ]}
                >
                  <View style={[styles.kpiCardTop, { flexDirection: rowDirection }]}>
                    <View style={[styles.kpiIconBox, { backgroundColor: palette.accentSoft }]}>
                      <AppIcon name="users" size={18} color={palette.accent} />
                    </View>
                    {snapshot.workQueues.customers.warningCustomers > 0 ? (
                      <StatusBadge
                        label={`${snapshot.workQueues.customers.warningCustomers} ${ar ? "تنبيه" : "warn"}`}
                        tone="warning"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                      />
                    ) : null}
                  </View>
                  <AppText
                    variant="h1"
                    tone="primary"
                    locale="en"
                    resolvedTheme={resolvedTheme}
                    latinDigits
                    align={textAlign}
                  >
                    {String(snapshot.workQueues.customers.totalCustomers)}
                  </AppText>
                  <AppText
                    variant="bodyStrong"
                    tone="primary"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    align={textAlign}
                  >
                    {ar ? "الشركات والعملاء" : "Customer Companies"}
                  </AppText>
                  <AppText
                    variant="caption"
                    tone="secondary"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    align={textAlign}
                  >
                    {ar
                      ? `${snapshot.workQueues.customers.activeCustomers} نشط · ${snapshot.workQueues.customers.inactiveCustomers} غير نشط`
                      : `${snapshot.workQueues.customers.activeCustomers} active · ${snapshot.workQueues.customers.inactiveCustomers} inactive`}
                  </AppText>
                </Pressable>
              ) : null}

              {/* Strictly rendered ONLY when live permissions grant financial visibility! */}
              {snapshot?.workQueues.financials && capabilities.canViewFinancials ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    handleOpenDestination(
                      capabilities.canAccessAccounts ? "staff_accounting" : "staff_more",
                    )
                  }
                  style={[
                    styles.kpiCard,
                    {
                      backgroundColor: palette.card,
                      borderColor: capabilities.canAccessAccounts
                        ? palette.accent
                        : palette.border,
                    },
                  ]}
                >
                  <View style={[styles.kpiCardTop, { flexDirection: rowDirection }]}>
                    <View style={[styles.kpiIconBox, { backgroundColor: palette.accentSoft }]}>
                      <AppIcon name="wallet" size={18} color={palette.accent} />
                    </View>
                    <StatusBadge
                      label={ar ? "الحسابات" : "Accounting"}
                      tone="info"
                      locale={locale}
                      resolvedTheme={resolvedTheme}
                    />
                  </View>
                  <AppText
                    variant="h1"
                    tone="primary"
                    locale="en"
                    resolvedTheme={resolvedTheme}
                    latinDigits
                    align={textAlign}
                  >
                    {String(snapshot.workQueues.financials.openInvoicesCount)}
                  </AppText>
                  <AppText
                    variant="bodyStrong"
                    tone="primary"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    align={textAlign}
                  >
                    {ar ? "فواتير مفتوحة" : "Open Invoices"}
                  </AppText>
                  <AppText
                    variant="caption"
                    tone="secondary"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    align={textAlign}
                  >
                    {ar
                      ? `${snapshot.workQueues.financials.paidInvoicesCount} مدفوعة من ${snapshot.workQueues.financials.totalInvoices}`
                      : `${snapshot.workQueues.financials.paidInvoicesCount} paid of ${snapshot.workQueues.financials.totalInvoices}`}
                  </AppText>
                </Pressable>
              ) : null}
            </View>
          </View>

          {/* Dedicated Accounting Banner for Authorized Staff (MOB-030 + MOB-042) */}
          {capabilities.canAccessAccounts ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => handleOpenDestination("staff_accounting")}
              style={[
                styles.accountingCard,
                {
                  backgroundColor: palette.card,
                  borderColor: palette.accent,
                  flexDirection: rowDirection,
                },
              ]}
            >
              <View style={[styles.accountingIconCircle, { backgroundColor: palette.accentSoft }]}>
                <AppIcon name="wallet" size={22} color={palette.accent} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <AppText
                  variant="bodyStrong"
                  tone="primary"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  align={textAlign}
                >
                  {ar ? "مدخل الحسابات والخزينة" : "Accounting & Treasury Workspace"}
                </AppText>
                <AppText
                  variant="caption"
                  tone="secondary"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  align={textAlign}
                >
                  {ar
                    ? "دليل الجهات، كشف الحساب، التحويل الجمركي وإقفال الشهر"
                    : "Ledger directory, customer statements, customs FX & month close"}
                </AppText>
              </View>
              <AppIcon
                name={rtl ? "chevron-left" : "chevron-right"}
                size={20}
                color={palette.accent}
              />
            </Pressable>
          ) : null}

          {/* Recent Activity Feed */}
          {snapshot && snapshot.recentActivity.length > 0 ? (
            <View style={{ gap: 10 }}>
              <AppText
                variant="title"
                tone="primary"
                locale={locale}
                resolvedTheme={resolvedTheme}
                align={textAlign}
              >
                {ar ? "أحدث الحركات" : "Recent Activity"}
              </AppText>
              <View
                style={[
                  styles.activityCard,
                  { backgroundColor: palette.card, borderColor: palette.border },
                ]}
              >
                {snapshot.recentActivity.slice(0, 5).map((act, idx) => (
                  <View
                    key={act.id}
                    style={[
                      styles.activityRow,
                      {
                        flexDirection: rowDirection,
                        borderTopWidth: idx === 0 ? 0 : 1,
                        borderTopColor: palette.border,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.activityDot,
                        { backgroundColor: palette.accent },
                      ]}
                    />
                    <View style={{ flex: 1, gap: 2 }}>
                      <AppText
                        variant="bodyStrong"
                        tone="primary"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                        align={textAlign}
                      >
                        {ar ? act.titleAr : act.titleEn}
                      </AppText>
                      <AppText
                        variant="caption"
                        tone="secondary"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                        align={textAlign}
                      >
                        {`${ar ? act.summaryAr : act.summaryEn} · ${act.actorName}`}
                      </AppText>
                    </View>
                    <AppText
                      variant="caption"
                      tone="tertiary"
                      locale="en"
                      resolvedTheme={resolvedTheme}
                      latinDigits
                    >
                      {formatDateDMY(act.createdAt)}
                    </AppText>
                  </View>
                ))}
              </View>
            </View>
          ) : null}
        </ScrollView>
      )}

      {/* Permission-Aware Team Bottom Navigation */}
      <TeamBottomNav
        activeTab="staff_home"
        capabilities={capabilities}
        locale={locale}
        resolvedTheme={resolvedTheme}
        pendingDocsBadge={snapshot?.workQueues.documents?.pendingReviewDocs ?? null}
        pendingRequestsBadge={snapshot?.workQueues.requests?.pendingServiceRequests ?? null}
        whatsAppUnreadBadge={whatsAppUnreadCount}
        onSelectTab={handleSelectBottomTab}
      />

      {/* Upcoming Authorized Module Sheet */}
      <BottomSheet
        visible={upcomingModal !== null}
        title={
          upcomingModal ? (ar ? upcomingModal.titleAr : upcomingModal.titleEn) : ""
        }
        onClose={() => setUpcomingModal(null)}
        locale={locale}
        resolvedTheme={resolvedTheme}
      >
        {upcomingModal ? (
          <View style={{ gap: 14 }}>
            {upcomingModal.metricValue !== undefined ? (
              <View
                style={[
                  styles.modalMetricBox,
                  {
                    backgroundColor: palette.subtle,
                    borderColor: palette.border,
                    flexDirection: rowDirection,
                  },
                ]}
              >
                <AppText
                  variant="body"
                  tone="secondary"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                >
                  {ar ? upcomingModal.metricLabelAr : upcomingModal.metricLabelEn}
                </AppText>
                <AppText
                  variant="h2"
                  tone="accent"
                  locale="en"
                  resolvedTheme={resolvedTheme}
                  latinDigits
                >
                  {upcomingModal.metricValue}
                </AppText>
              </View>
            ) : null}
            <AppText
              variant="body"
              tone="secondary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              align={textAlign}
            >
              {ar ? upcomingModal.descriptionAr : upcomingModal.descriptionEn}
            </AppText>
            <Pressable
              accessibilityRole="button"
              onPress={() => setUpcomingModal(null)}
              style={[styles.modalCloseBtn, { backgroundColor: palette.accent }]}
            >
              <AppText variant="bodyStrong" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff" }}>
                {ar ? "حسناً" : "Got it"}
              </AppText>
            </Pressable>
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
  header: {
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 10,
  },
  identityGroup: {
    flex: 1,
    alignItems: "center",
    gap: 10,
  },
  avatarCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  identityText: {
    flex: 1,
    gap: 1,
  },
  headerActions: {
    alignItems: "center",
    gap: 6,
  },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  bellBadge: {
    position: "absolute",
    top: -4,
    backgroundColor: "#ff4d7a",
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    borderRadius: RADIUS.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  bellBadgeLeft: { left: -4 },
  bellBadgeRight: { right: -4 },
  bellBadgeText: {
    color: "#ffffff",
    fontSize: 10,
    lineHeight: 12,
    fontWeight: "700",
  },
  previewRoleBar: {
    maxHeight: 46,
    borderBottomWidth: 1,
  },
  previewRoleStrip: {
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 8,
    gap: 8,
    alignItems: "center",
  },
  roleChip: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  stateWrap: {
    flex: 1,
    justifyContent: "center",
    padding: LAYOUT.screenPadding,
  },
  scrollContent: {
    padding: LAYOUT.screenPadding,
    gap: 18,
    paddingBottom: 28,
  },
  heroCard: {
    borderRadius: RADIUS.xl,
    padding: 18,
    gap: 14,
  },
  heroTopRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  heroTagRow: {
    alignItems: "center",
    gap: 6,
  },
  heroActionsRow: {
    alignItems: "center",
    gap: 10,
    flexWrap: "wrap",
  },
  heroPrimaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: RADIUS.pill,
  },
  heroSecondaryBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  readOnlyStrip: {
    alignItems: "center",
    gap: 8,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "rgba(242,238,230,0.12)",
  },
  shortcutsGrid: {
    flexWrap: "wrap",
    gap: 10,
  },
  shortcutTile: {
    width: "31%",
    minWidth: 96,
    flexGrow: 1,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    alignItems: "center",
    gap: 8,
  },
  shortcutIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  sectionHeaderRow: {
    alignItems: "center",
    justifyContent: "space-between",
  },
  refreshPill: {
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  kpiGrid: {
    flexWrap: "wrap",
    gap: 12,
  },
  kpiCard: {
    width: "47.5%",
    minWidth: 148,
    flexGrow: 1,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: 14,
    gap: 6,
  },
  kpiCardTop: {
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
    gap: 6,
  },
  kpiIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  accountingCard: {
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: RADIUS.lg,
    borderWidth: 1.5,
  },
  accountingIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  activityCard: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    overflow: "hidden",
  },
  activityRow: {
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  activityDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  modalMetricBox: {
    alignItems: "center",
    justifyContent: "space-between",
    padding: 14,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  modalCloseBtn: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    borderRadius: RADIUS.pill,
  },
})
