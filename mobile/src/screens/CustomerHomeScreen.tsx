/**
 * MOB-014 — Customer Home Dashboard & Quick Navigation Screen
 * (100% Pixel-Faithful to Official Figma `Home` / `State · Loading` frame geometry `4:67508`).
 *
 * Exact Figma structure:
 * - `CustomerHomeHeader` (`Header · Home`: 44px avatar, greeting, company name, Messages + Bell with 9+ badge)
 * - Slot 1 (`64px`): Priority action / alert strip
 * - Slot 2 (`190px`): Dark Hero featured active shipment card with live milestone progress
 * - Slot 3 (4-up `84px`): Quick action tiles (New request, Quotes, Docs, Invoices) respecting role/status
 * - Slot 4 (2×2 `120px`): Independent KPI cards (Active Requests, Quotes, Financials Balance, Notifications)
 *   — Each section fetches independently; if Financials fails, Tracking/Requests/Quotes remain 100% live
 *   and Financials displays a Retry button instead of a misleading `0`!
 * - Persistent 6-tab `CustomerBottomNav` (`Home`, `Docs`, `Requests`, `Quotes`, `Invoices`, `Account`)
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
  CustomerBottomNav,
  type CustomerTabKey,
} from "../components/navigation/CustomerBottomNav"
import { CustomerHomeHeader } from "../components/navigation/CustomerHomeHeader"
import { FigmaActionButton } from "../components/navigation/StickyActionBar"
import { LoadingSkeletonState } from "../components/states/SharedStates"
import { BottomSheet, StateBanner } from "../components/ui"
import { AppIcon, type AppIconName } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import { useConnectivityRefresh } from "../offline/useConnectivityRefresh"
import {
  createIsolatedWebPreviewCustomerHome,
  getCustomerDashboardPermissions,
  loadCustomerHomeDashboard,
  parseFinancialsSection,
  parseNotificationsSection,
  parseQuotesSection,
  parseRequestsSection,
  type CustomerHomeDashboardState,
  type CustomerPortalSectionTarget,
  type FeaturedRequestSummary,
} from "../portal/customerHomeCore"
import type { SessionBootstrapSnapshot } from "../navigation/routingCore"
import { isRtlLocale, type AppLocale } from "../i18n/translations"
import type { NileLinkMobileApiClient } from "../services/apiClient"
import { formatCurrencyAmount, formatDateDMY } from "../theme/formatting"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  type ResolvedTheme,
  type ThemeMode,
} from "../theme/tokens"

export interface CustomerHomeScreenProps {
  apiClient: NileLinkMobileApiClient
  session: SessionBootstrapSnapshot
  simulateFinancialsError?: boolean
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  deniedReason?: "unauthorized_role_link" | null
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onOpenNotifications?: () => void
  onOpenRequests?: () => void
  onOpenRequestDetail?: (requestId: string) => void
  onOpenNewRequest?: () => void
  onOpenQuotes?: () => void
  onOpenInvoices?: () => void
  onOpenDocuments?: () => void
  onOpenMessages?: () => void
  onOpenAccount?: () => void
  onOpenSettings: () => void
  onSignOut: () => void
}

interface TargetPreviewSheet {
  target: CustomerPortalSectionTarget
  titleAr: string
  titleEn: string
  detailAr: string
  detailEn: string
  entityLabel?: string
}

export function CustomerHomeScreen({
  apiClient,
  session,
  simulateFinancialsError = false,
  locale,
  themeMode,
  resolvedTheme,
  deniedReason = null,
  onChangeLocale,
  onChangeThemeMode,
  onOpenNotifications,
  onOpenRequests,
  onOpenRequestDetail,
  onOpenNewRequest,
  onOpenQuotes,
  onOpenInvoices,
  onOpenDocuments,
  onOpenMessages,
  onOpenAccount,
  onOpenSettings,
  onSignOut,
}: CustomerHomeScreenProps) {
  const palette = getPalette(resolvedTheme)
  const heroBg = resolvedTheme === "dark" ? "#1e1c1a" : "#161616"
  const heroText = "#f2eee6"
  const heroMuted = "#b8b0a4"
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"

  const [dashboard, setDashboard] = useState<CustomerHomeDashboardState>(() => {
    if (Platform.OS === "web") {
      return createIsolatedWebPreviewCustomerHome({ simulateFinancialsError })
    }
    return {
      requests: { status: "loading" },
      quotes: { status: "loading" },
      financials: { status: "loading" },
      notifications: { status: "loading" },
      lastSyncedAtIso: null,
    }
  })
  const [refreshing, setRefreshing] = useState(false)
  const [activeSheet, setActiveSheet] = useState<TargetPreviewSheet | null>(null)
  const [accountSheetOpen, setAccountSheetOpen] = useState(false)

  const permissions = useMemo(
    () =>
      getCustomerDashboardPermissions({
        role: session.role,
        accountStatus: session.accountStatus ?? "active",
      }),
    [session.role, session.accountStatus],
  )

  const fetchAllSections = useCallback(
    async (opts: { isRefresh?: boolean } = {}) => {
      if (opts.isRefresh) setRefreshing(true)

      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 220))
        setDashboard(createIsolatedWebPreviewCustomerHome({ simulateFinancialsError }))
        setRefreshing(false)
        return
      }

      const next = await loadCustomerHomeDashboard({
        fetchRequests: () => apiClient.listPortalRequests(),
        fetchQuotes: () => apiClient.listPortalQuotes(),
        fetchFinancials: () => apiClient.listPortalFinancials(),
        fetchNotifications: () => apiClient.listPortalNotifications(),
      })
      setDashboard(next)
      setRefreshing(false)
    },
    [apiClient, simulateFinancialsError],
  )

  useEffect(() => {
    if (Platform.OS !== "web") {
      void fetchAllSections()
    }
  }, [fetchAllSections])

  useConnectivityRefresh({
    onReconnectOrForeground: () => {
      if (Platform.OS !== "web") {
        void fetchAllSections({ isRefresh: true })
      }
    },
  })

  // Retry ONLY the single failed section without resetting healthy sections
  const retrySingleSection = async (
    section: "requests" | "quotes" | "financials" | "notifications",
  ) => {
    setDashboard((prev) => ({ ...prev, [section]: { status: "loading" } }))

    if (Platform.OS === "web") {
      await new Promise((r) => setTimeout(r, 260))
      const fresh = createIsolatedWebPreviewCustomerHome({ simulateFinancialsError: false })
      setDashboard((prev) => ({
        ...prev,
        [section]: fresh[section],
        lastSyncedAtIso: new Date().toISOString(),
      }))
      return
    }

    try {
      if (section === "requests") {
        const raw = await apiClient.listPortalRequests()
        setDashboard((prev) => ({
          ...prev,
          requests: { status: "ready", data: parseRequestsSection(raw) },
        }))
      } else if (section === "quotes") {
        const raw = await apiClient.listPortalQuotes()
        setDashboard((prev) => ({
          ...prev,
          quotes: { status: "ready", data: parseQuotesSection(raw) },
        }))
      } else if (section === "financials") {
        const raw = await apiClient.listPortalFinancials()
        setDashboard((prev) => ({
          ...prev,
          financials: { status: "ready", data: parseFinancialsSection(raw) },
        }))
      } else {
        const raw = await apiClient.listPortalNotifications()
        setDashboard((prev) => ({
          ...prev,
          notifications: { status: "ready", data: parseNotificationsSection(raw) },
        }))
      }
    } catch (err) {
      setDashboard((prev) => ({
        ...prev,
        [section]: {
          status: "error",
          message: err instanceof Error ? err.message : "Retry failed",
          retryable: true,
        },
      }))
    }
  }

  const openPortalSection = (
    target: CustomerPortalSectionTarget,
    entityLabel?: string,
  ) => {
    if (target === "customer_home") return
    if (target === "portal_notifications" && onOpenNotifications) {
      onOpenNotifications()
      return
    }
    if (target === "portal_requests" && onOpenRequests) {
      onOpenRequests()
      return
    }
    if (target === "portal_request_detail" && onOpenRequestDetail) {
      onOpenRequestDetail(entityLabel ?? featuredRequest?.id ?? "req_prev_0041")
      return
    }
    if (target === "portal_new_request" && onOpenNewRequest) {
      onOpenNewRequest()
      return
    }
    if (target === "portal_quotes" && onOpenQuotes) {
      onOpenQuotes()
      return
    }
    if (target === "portal_invoices" && onOpenInvoices) {
      onOpenInvoices()
      return
    }
    if (target === "portal_documents" && onOpenDocuments) {
      onOpenDocuments()
      return
    }
    if (target === "portal_messages" && onOpenMessages) {
      onOpenMessages()
      return
    }
    if (target === "portal_account") {
      if (onOpenAccount) {
        onOpenAccount()
      } else {
        setAccountSheetOpen(true)
      }
      return
    }
    const metaMap: Record<
      Exclude<CustomerPortalSectionTarget, "customer_home" | "portal_account">,
      { titleAr: string; titleEn: string; detailAr: string; detailEn: string }
    > = {
      portal_requests: {
        titleAr: "طلبات الخدمة والشحنات",
        titleEn: "Service requests",
        detailAr: "ستفتح قائمة طلبات شركتك الكاملة مع الفلترة والتفاصيل في MOB-017.",
        detailEn: "Opens your full company service requests list with filters in MOB-017.",
      },
      portal_request_detail: {
        titleAr: "تفاصيل وتتبع الطلب",
        titleEn: "Request tracking details",
        detailAr: "ستفتح المراحل الحية وعروض الأسعار والفواتير المرتبطة بهذا الطلب في MOB-018.",
        detailEn: "Opens live execution milestones, quotes, and invoices for this request in MOB-018.",
      },
      portal_new_request: {
        titleAr: "إنشاء طلب خدمة جديد",
        titleEn: "New service request",
        detailAr: "سيفتح نموذج إنشاء طلب جديد بخطوتين في MOB-019.",
        detailEn: "Opens the 2-step new service request wizard in MOB-019.",
      },
      portal_quotes: {
        titleAr: "عروض الأسعار",
        titleEn: "Quotes",
        detailAr: "ستفتح قائمة عروض الأسعار وقرارات القبول والرفض في MOB-020 / MOB-021.",
        detailEn: "Opens itemised quotes and acceptance/decline flows in MOB-020 / MOB-021.",
      },
      portal_invoices: {
        titleAr: "الفواتير وكشف الحساب",
        titleEn: "Invoices & statement",
        detailAr: "ستفتح الفواتير وكشف الحساب متعدد العملات وتحميل PDF في MOB-022.",
        detailEn: "Opens multi-currency invoices, statements, and PDF downloads in MOB-022.",
      },
      portal_documents: {
        titleAr: "مستندات الشركة",
        titleEn: "Company documents",
        detailAr: "ستفتح خزنة المستندات والمسح بالكاميرا وتنبيهات الصلاحية في MOB-023 / MOB-025.",
        detailEn: "Opens your company document vault, scanner, and expiry alerts in MOB-023 / MOB-025.",
      },
      portal_messages: {
        titleAr: "المحادثات مع فريق نايل لينك",
        titleEn: "Messages",
        detailAr: "ستفتح محادثات التشغيل الفورية مع فريق نايل لينك في MOB-026.",
        detailEn: "Opens live operations chat threads with NileLink staff in MOB-026.",
      },
      portal_notifications: {
        titleAr: "مركز التنبيهات",
        titleEn: "Notifications",
        detailAr: "سيفتح سجل الإشعارات الفورية والتحديثات غير المقروءة في MOB-016.",
        detailEn: "Opens your real-time notifications feed and read controls in MOB-016.",
      },
    }
    setActiveSheet({ target, entityLabel, ...metaMap[target] })
  }

  const handleSelectBottomTab = (tab: CustomerTabKey) => {
    openPortalSection(tab)
  }

  const allLoading =
    dashboard.requests.status === "loading" &&
    dashboard.quotes.status === "loading" &&
    dashboard.financials.status === "loading" &&
    dashboard.notifications.status === "loading"

  const unreadCount =
    dashboard.notifications.status === "ready" ? dashboard.notifications.data.unreadCount : 0
  const pendingQuotesCount =
    dashboard.quotes.status === "ready" ? dashboard.quotes.data.pendingDecisionCount : 0
  const featuredRequest: FeaturedRequestSummary | null =
    dashboard.requests.status === "ready" ? dashboard.requests.data.featuredRequest : null

  const quickActions: Array<{
    key: string
    target: CustomerPortalSectionTarget
    icon: AppIconName
    ar: string
    en: string
    enabled: boolean
  }> = [
    {
      key: "new_req",
      target: "portal_new_request",
      icon: "plus",
      ar: "طلب جديد",
      en: "New",
      enabled: permissions.canCreateRequest,
    },
    {
      key: "quotes",
      target: "portal_quotes",
      icon: "quotes",
      ar: "العروض",
      en: "Quotes",
      enabled: permissions.canManageQuotes,
    },
    {
      key: "docs",
      target: "portal_documents",
      icon: "legal-documents",
      ar: "المستندات",
      en: "Docs",
      enabled: permissions.canUploadDocuments,
    },
    {
      key: "invoices",
      target: "portal_invoices",
      icon: "invoice",
      ar: "الفواتير",
      en: "Invoices",
      enabled: permissions.canViewFinancials,
    },
  ]

  const renderPrimaryBalanceText = (): { primary: string; secondary: string } => {
    if (dashboard.financials.status !== "ready") return { primary: "—", secondary: "" }
    const { balances, invoiceCount, unpaidInvoiceCount } = dashboard.financials.data
    if (balances.length === 0) {
      return {
        primary: formatCurrencyAmount(0, "EGP", locale),
        secondary:
          locale === "ar" ? `${invoiceCount} فواتير` : `${invoiceCount} invoices`,
      }
    }
    const primaryGroup =
      balances.find((b) => (b.totalRemaining ?? 0) > 0) ?? balances[0]!
    if (primaryGroup.reconciliationRequired || primaryGroup.totalRemaining === null) {
      return {
        primary: locale === "ar" ? "قيد المراجعة" : "Reviewing",
        secondary: locale === "ar" ? "يرجى مراجعة كشف الحساب" : "Check statement",
      }
    }
    const extraCurrencies = balances.length > 1 ? ` +${balances.length - 1}` : ""
    return {
      primary: `${formatCurrencyAmount(primaryGroup.totalRemaining, primaryGroup.currency, locale)}${extraCurrencies}`,
      secondary:
        unpaidInvoiceCount > 0
          ? locale === "ar"
            ? `${unpaidInvoiceCount} فواتير مستحقة`
            : `${unpaidInvoiceCount} open invoices`
          : locale === "ar"
            ? `${invoiceCount} فواتير مسددة`
            : `${invoiceCount} settled`,
    }
  }

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      <CustomerHomeHeader
        userName={session.userName ?? (locale === "ar" ? "معاذ" : "Moaz")}
        companyName={session.companyName ?? "Zanaty Company"}
        unreadNotificationsCount={unreadCount}
        locale={locale}
        resolvedTheme={resolvedTheme}
        onPressMessages={() => openPortalSection("portal_messages")}
        onPressNotifications={() => openPortalSection("portal_notifications")}
        onPressAvatar={() => setAccountSheetOpen(true)}
      />

      <ScrollView
        style={styles.root}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void fetchAllSections({ isRefresh: true })}
            tintColor={palette.accent}
          />
        }
      >
        {deniedReason === "unauthorized_role_link" ? (
          <StateBanner
            tone="warning"
            message={
              locale === "ar"
                ? "الرابط المطلوب مخصص لفريق العمليات ولا يمكن فتحه من حساب العميل."
                : "That link is restricted to operations staff and cannot be opened in a customer account."
            }
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        ) : null}

        {allLoading ? (
          <LoadingSkeletonState resolvedTheme={resolvedTheme} variant="dashboard" />
        ) : (
          <>
            {/* ── SLOT 1 (64px): PRIORITY ACTION / ALERT STRIP ──────────── */}
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                openPortalSection(
                  pendingQuotesCount > 0 ? "portal_quotes" : "portal_notifications",
                )
              }
              style={[
                styles.alertStrip,
                {
                  flexDirection: rowDirection,
                  backgroundColor: palette.card,
                  borderColor: pendingQuotesCount > 0 ? palette.accent : palette.border,
                },
              ]}
            >
              <View
                style={[
                  styles.stripIconTile,
                  {
                    backgroundColor:
                      pendingQuotesCount > 0 ? palette.accentSoft : palette.infoSoft,
                  },
                ]}
              >
                <AppIcon
                  name={pendingQuotesCount > 0 ? "quotes" : "bell"}
                  size={18}
                  color={pendingQuotesCount > 0 ? palette.accent : palette.info}
                />
              </View>
              <View style={styles.flexOne}>
                <AppText
                  variant="bodyStrong"
                  tone="primary"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  numberOfLines={1}
                >
                  {pendingQuotesCount > 0
                    ? locale === "ar"
                      ? `${pendingQuotesCount} عرض سعر بانتظار قرارك`
                      : `${pendingQuotesCount} quote(s) awaiting your decision`
                    : dashboard.notifications.status === "ready" &&
                        dashboard.notifications.data.latestTitle
                      ? dashboard.notifications.data.latestTitle
                      : locale === "ar"
                        ? "جميع طلباتك ومستنداتك محدثة"
                        : "All requests & documents up to date"}
                </AppText>
                <AppText
                  variant="caption"
                  tone="secondary"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  numberOfLines={1}
                  latinDigits
                >
                  {pendingQuotesCount > 0 &&
                  dashboard.quotes.status === "ready" &&
                  dashboard.quotes.data.latestPendingQuoteNumber
                    ? `${dashboard.quotes.data.latestPendingQuoteNumber}${
                        dashboard.quotes.data.latestPendingAmount !== null &&
                        dashboard.quotes.data.latestPendingCurrency
                          ? ` · ${formatCurrencyAmount(
                              dashboard.quotes.data.latestPendingAmount,
                              dashboard.quotes.data.latestPendingCurrency,
                              locale,
                            )}`
                          : ""
                      }`
                    : locale === "ar"
                      ? "اضغط للمراجعة السريعة"
                      : "Tap to review details"}
                </AppText>
              </View>
              <AppIcon
                name={rtl ? "chevron-left" : "chevron-right"}
                size={18}
                color={palette.textTertiary}
              />
            </Pressable>

            {/* ── SLOT 2 (190px): DARK HERO ACTIVE SHIPMENT CARD ────────── */}
            <View style={[styles.heroCard, { backgroundColor: heroBg }]}>
              {dashboard.requests.status === "error" ? (
                <View style={styles.heroErrorWrap}>
                  <AppText
                    variant="bodyStrong"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    style={{ color: heroText }}
                  >
                    {locale === "ar"
                      ? "تعذر تحميل الشحنة النشطة"
                      : "Could not load active shipment"}
                  </AppText>
                  <AppText
                    variant="caption"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    style={{ color: heroMuted }}
                  >
                    {locale === "ar"
                      ? "باقي أقسام لوحتك تعمل بشكل طبيعي."
                      : "Other dashboard sections remain available."}
                  </AppText>
                  <FigmaActionButton
                    label={locale === "ar" ? "إعادة المحاولة" : "Retry"}
                    variant="primary"
                    icon="refresh-cw"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    onPress={() => void retrySingleSection("requests")}
                  />
                </View>
              ) : featuredRequest ? (
                <>
                  <View style={[styles.heroTopRow, { flexDirection: rowDirection }]}>
                    <View style={styles.flexOne}>
                      <AppText
                        variant="caption"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                        style={{ color: heroMuted }}
                      >
                        {locale === "ar" ? "الشحنة النشطة الحالية" : "Active shipment"}
                      </AppText>
                      <AppText
                        variant="h2"
                        locale="en"
                        resolvedTheme={resolvedTheme}
                        latinDigits
                        style={{ color: heroText, textAlign }}
                      >
                        {featuredRequest.trackingNumber}
                      </AppText>
                    </View>
                    <View style={styles.heroBadge}>
                      <AppText
                        variant="caption"
                        locale="en"
                        resolvedTheme={resolvedTheme}
                        latinDigits
                        style={styles.heroBadgeText}
                      >
                        {featuredRequest.progressPercent}%
                      </AppText>
                    </View>
                  </View>

                  {featuredRequest.origin || featuredRequest.destination ? (
                    <View style={[styles.routeRow, { flexDirection: rowDirection }]}>
                      <AppIcon name="ship" size={16} color="#df7b4f" />
                      <AppText
                        variant="bodyStrong"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                        style={{ color: heroText, flexShrink: 1 }}
                        numberOfLines={1}
                      >
                        {featuredRequest.origin ?? "—"}
                      </AppText>
                      <AppIcon
                        name={rtl ? "arrow-left" : "arrow-right"}
                        size={15}
                        color={heroMuted}
                      />
                      <AppText
                        variant="bodyStrong"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                        style={{ color: heroText, flexShrink: 1 }}
                        numberOfLines={1}
                      >
                        {featuredRequest.destination ?? "—"}
                      </AppText>
                    </View>
                  ) : null}

                  <AppText
                    variant="body"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    style={{ color: heroMuted }}
                    numberOfLines={1}
                  >
                    {locale === "ar"
                      ? featuredRequest.activeStageAr ?? featuredRequest.subject
                      : featuredRequest.activeStageEn ?? featuredRequest.subject}
                  </AppText>

                  <View style={styles.progressTrack}>
                    <View
                      style={[
                        styles.progressFill,
                        { width: `${featuredRequest.progressPercent}%` },
                      ]}
                    />
                  </View>

                  <View style={[styles.heroActionsRow, { flexDirection: rowDirection }]}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() =>
                        openPortalSection(
                          "portal_request_detail",
                          featuredRequest.trackingNumber,
                        )
                      }
                      style={[styles.heroCtaPrimary, { backgroundColor: "#df7b4f" }]}
                    >
                      <AppText
                        variant="label"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                        style={{ color: "#121110", fontWeight: "700" }}
                      >
                        {locale === "ar" ? "فتح تتبع الطلب" : "Open tracking"}
                      </AppText>
                    </Pressable>
                    {permissions.canCreateRequest ? (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => openPortalSection("portal_new_request")}
                        style={styles.heroCtaSecondary}
                      >
                        <AppIcon name="plus" size={15} color="#f2eee6" />
                        <AppText
                          variant="label"
                          locale={locale}
                          resolvedTheme={resolvedTheme}
                          style={{ color: "#f2eee6" }}
                        >
                          {locale === "ar" ? "طلب جديد" : "New request"}
                        </AppText>
                      </Pressable>
                    ) : null}
                  </View>
                </>
              ) : (
                <View style={styles.heroErrorWrap}>
                  <AppText
                    variant="h2"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    style={{ color: heroText }}
                  >
                    {locale === "ar" ? "ابدأ أول شحنة لشركتك" : "Start your first shipment"}
                  </AppText>
                  <AppText
                    variant="caption"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    style={{ color: heroMuted }}
                  >
                    {locale === "ar"
                      ? "أنشئ طلب خدمة وتابع كل المراحل لحظة بلحظة من هنا."
                      : "Create a service request and track every milestone live here."}
                  </AppText>
                  {permissions.canCreateRequest ? (
                    <FigmaActionButton
                      label={locale === "ar" ? "إنشاء طلب جديد" : "Create new request"}
                      variant="primary"
                      icon="plus"
                      locale={locale}
                      resolvedTheme={resolvedTheme}
                      onPress={() => openPortalSection("portal_new_request")}
                    />
                  ) : null}
                </View>
              )}
            </View>

            {/* ── SLOT 3 (4-UP 84px): QUICK ACTIONS ROW ─────────────────── */}
            <View style={[styles.fourRow, { flexDirection: rowDirection }]}>
              {quickActions.map((qa) => (
                <Pressable
                  key={qa.key}
                  accessibilityRole="button"
                  disabled={!qa.enabled}
                  onPress={() => openPortalSection(qa.target)}
                  style={[
                    styles.quickTile,
                    {
                      backgroundColor: palette.card,
                      borderColor: palette.border,
                      opacity: qa.enabled ? 1 : 0.45,
                    },
                  ]}
                >
                  <View style={[styles.quickIconCircle, { backgroundColor: palette.accentSoft }]}>
                    <AppIcon name={qa.icon} size={18} color={palette.accent} />
                  </View>
                  <AppText
                    variant="caption"
                    tone="primary"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    align="center"
                    numberOfLines={1}
                  >
                    {locale === "ar" ? qa.ar : qa.en}
                  </AppText>
                </Pressable>
              ))}
            </View>

            {/* ── SLOT 4 (2×2 120px): INDEPENDENT KPI SUMMARY GRID ─────── */}
            <View style={[styles.kpiGrid, { flexDirection: rowDirection }]}>
              {/* KPI 1: Requests */}
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  dashboard.requests.status === "error"
                    ? void retrySingleSection("requests")
                    : openPortalSection("portal_requests")
                }
                style={[
                  styles.kpiCard,
                  {
                    backgroundColor: palette.card,
                    borderColor:
                      dashboard.requests.status === "error" ? palette.danger : palette.border,
                  },
                ]}
              >
                <View style={[styles.kpiHeadRow, { flexDirection: rowDirection }]}>
                  <View style={[styles.kpiIcon, { backgroundColor: palette.accentSoft }]}>
                    <AppIcon name="send" size={16} color={palette.accent} />
                  </View>
                  <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                    {locale === "ar" ? "الطلبات" : "Requests"}
                  </AppText>
                </View>

                {dashboard.requests.status === "error" ? (
                  <View style={styles.kpiErrorBody}>
                    <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
                      {locale === "ar" ? "تعذر التحميل" : "Failed to load"}
                    </AppText>
                    <View style={[styles.miniRetryPill, { backgroundColor: palette.dangerSoft }]}>
                      <AppIcon name="refresh-cw" size={12} color={palette.danger} />
                      <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
                        {locale === "ar" ? "إعادة المحاولة" : "Retry"}
                      </AppText>
                    </View>
                  </View>
                ) : dashboard.requests.status === "ready" ? (
                  <View style={styles.kpiMetricBody}>
                    <AppText
                      variant="h1"
                      tone="primary"
                      locale="en"
                      resolvedTheme={resolvedTheme}
                      latinDigits
                      style={[styles.kpiNumber, { textAlign }]}
                    >
                      {dashboard.requests.data.activeRequestsCount}
                    </AppText>
                    <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme} latinDigits>
                      {locale === "ar"
                        ? `نشط · إجمالي ${dashboard.requests.data.totalRequests}`
                        : `Active · ${dashboard.requests.data.totalRequests} total`}
                    </AppText>
                  </View>
                ) : (
                  <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
                    ...
                  </AppText>
                )}
              </Pressable>

              {/* KPI 2: Quotes */}
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  dashboard.quotes.status === "error"
                    ? void retrySingleSection("quotes")
                    : openPortalSection("portal_quotes")
                }
                style={[
                  styles.kpiCard,
                  {
                    backgroundColor: palette.card,
                    borderColor:
                      dashboard.quotes.status === "error" ? palette.danger : palette.border,
                  },
                ]}
              >
                <View style={[styles.kpiHeadRow, { flexDirection: rowDirection }]}>
                  <View style={[styles.kpiIcon, { backgroundColor: palette.infoSoft }]}>
                    <AppIcon name="quotes" size={16} color={palette.info} />
                  </View>
                  <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                    {locale === "ar" ? "العروض" : "Quotes"}
                  </AppText>
                </View>

                {dashboard.quotes.status === "error" ? (
                  <View style={styles.kpiErrorBody}>
                    <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
                      {locale === "ar" ? "تعذر التحميل" : "Failed to load"}
                    </AppText>
                    <View style={[styles.miniRetryPill, { backgroundColor: palette.dangerSoft }]}>
                      <AppIcon name="refresh-cw" size={12} color={palette.danger} />
                      <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
                        {locale === "ar" ? "إعادة المحاولة" : "Retry"}
                      </AppText>
                    </View>
                  </View>
                ) : dashboard.quotes.status === "ready" ? (
                  <View style={styles.kpiMetricBody}>
                    <AppText
                      variant="h1"
                      tone="primary"
                      locale="en"
                      resolvedTheme={resolvedTheme}
                      latinDigits
                      style={[styles.kpiNumber, { textAlign }]}
                    >
                      {dashboard.quotes.data.pendingDecisionCount}
                    </AppText>
                    <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme} latinDigits>
                      {locale === "ar"
                        ? `بانتظار القرار · ${dashboard.quotes.data.totalQuotes} عرض`
                        : `Pending · ${dashboard.quotes.data.totalQuotes} total`}
                    </AppText>
                  </View>
                ) : (
                  <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
                    ...
                  </AppText>
                )}
              </Pressable>

              {/* KPI 3: Financials (STRICT FAULT ISOLATION — NEVER SHOWS MISLEADING 0 ON ERROR!) */}
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  dashboard.financials.status === "error"
                    ? void retrySingleSection("financials")
                    : openPortalSection("portal_invoices")
                }
                style={[
                  styles.kpiCard,
                  {
                    backgroundColor: palette.card,
                    borderColor:
                      dashboard.financials.status === "error" ? palette.danger : palette.border,
                  },
                ]}
              >
                <View style={[styles.kpiHeadRow, { flexDirection: rowDirection }]}>
                  <View
                    style={[
                      styles.kpiIcon,
                      {
                        backgroundColor:
                          dashboard.financials.status === "error"
                            ? palette.dangerSoft
                            : palette.warningSoft,
                      },
                    ]}
                  >
                    <AppIcon
                      name={dashboard.financials.status === "error" ? "info" : "invoice"}
                      size={16}
                      color={
                        dashboard.financials.status === "error"
                          ? palette.danger
                          : palette.warning
                      }
                    />
                  </View>
                  <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                    {locale === "ar" ? "المستحق" : "Balance"}
                  </AppText>
                </View>

                {dashboard.financials.status === "error" ? (
                  <View style={styles.kpiErrorBody}>
                    <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
                      {locale === "ar" ? "تعذر تحميل المالية" : "Financials unavailable"}
                    </AppText>
                    <View style={[styles.miniRetryPill, { backgroundColor: palette.dangerSoft }]}>
                      <AppIcon name="refresh-cw" size={12} color={palette.danger} />
                      <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
                        {locale === "ar" ? "إعادة المحاولة" : "Retry"}
                      </AppText>
                    </View>
                  </View>
                ) : dashboard.financials.status === "ready" ? (
                  <View style={styles.kpiMetricBody}>
                    <AppText
                      variant="h2"
                      tone="primary"
                      locale="en"
                      resolvedTheme={resolvedTheme}
                      latinDigits
                      numberOfLines={1}
                      style={[styles.kpiAmount, { textAlign }]}
                    >
                      {renderPrimaryBalanceText().primary}
                    </AppText>
                    <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme} latinDigits>
                      {renderPrimaryBalanceText().secondary}
                    </AppText>
                  </View>
                ) : (
                  <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
                    ...
                  </AppText>
                )}
              </Pressable>

              {/* KPI 4: Notifications */}
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  dashboard.notifications.status === "error"
                    ? void retrySingleSection("notifications")
                    : openPortalSection("portal_notifications")
                }
                style={[
                  styles.kpiCard,
                  {
                    backgroundColor: palette.card,
                    borderColor:
                      dashboard.notifications.status === "error" ? palette.danger : palette.border,
                  },
                ]}
              >
                <View style={[styles.kpiHeadRow, { flexDirection: rowDirection }]}>
                  <View style={[styles.kpiIcon, { backgroundColor: palette.positiveSoft }]}>
                    <AppIcon name="bell" size={16} color={palette.positive} />
                  </View>
                  <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                    {locale === "ar" ? "التنبيهات" : "Alerts"}
                  </AppText>
                </View>

                {dashboard.notifications.status === "error" ? (
                  <View style={styles.kpiErrorBody}>
                    <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
                      {locale === "ar" ? "تعذر التحميل" : "Failed to load"}
                    </AppText>
                    <View style={[styles.miniRetryPill, { backgroundColor: palette.dangerSoft }]}>
                      <AppIcon name="refresh-cw" size={12} color={palette.danger} />
                      <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
                        {locale === "ar" ? "إعادة المحاولة" : "Retry"}
                      </AppText>
                    </View>
                  </View>
                ) : dashboard.notifications.status === "ready" ? (
                  <View style={styles.kpiMetricBody}>
                    <AppText
                      variant="h1"
                      tone="primary"
                      locale="en"
                      resolvedTheme={resolvedTheme}
                      latinDigits
                      style={[styles.kpiNumber, { textAlign }]}
                    >
                      {dashboard.notifications.data.unreadCount}
                    </AppText>
                    <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme} latinDigits>
                      {locale === "ar"
                        ? `غير مقروء · إجمالي ${dashboard.notifications.data.totalCount}`
                        : `Unread · ${dashboard.notifications.data.totalCount} total`}
                    </AppText>
                  </View>
                ) : (
                  <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
                    ...
                  </AppText>
                )}
              </Pressable>
            </View>

            {/* Recent Requests Quick Jump List */}
            {dashboard.requests.status === "ready" &&
            dashboard.requests.data.recentRequests.length > 0 ? (
              <View style={styles.recentSection}>
                <View style={[styles.sectionHeaderRow, { flexDirection: rowDirection }]}>
                  <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                    {locale === "ar" ? "أحدث الطلبات" : "Recent requests"}
                  </AppText>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => openPortalSection("portal_requests")}
                  >
                    <AppText variant="caption" tone="accent" locale={locale} resolvedTheme={resolvedTheme}>
                      {locale === "ar" ? "عرض الكل" : "View all"}
                    </AppText>
                  </Pressable>
                </View>

                {dashboard.requests.data.recentRequests.map((reqItem) => (
                  <Pressable
                    key={reqItem.id}
                    accessibilityRole="button"
                    onPress={() =>
                      openPortalSection("portal_request_detail", reqItem.trackingNumber)
                    }
                    style={[
                      styles.recentRow,
                      {
                        flexDirection: rowDirection,
                        backgroundColor: palette.card,
                        borderColor: palette.border,
                      },
                    ]}
                  >
                    <View style={[styles.stripIconTile, { backgroundColor: palette.accentSoft }]}>
                      <AppIcon name="ship" size={18} color={palette.accent} />
                    </View>
                    <View style={styles.flexOne}>
                      <AppText
                        variant="bodyStrong"
                        tone="primary"
                        locale="en"
                        resolvedTheme={resolvedTheme}
                        latinDigits
                        style={{ textAlign }}
                      >
                        {reqItem.trackingNumber}
                      </AppText>
                      <AppText
                        variant="caption"
                        tone="secondary"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                        numberOfLines={1}
                      >
                        {locale === "ar"
                          ? reqItem.activeStageAr ?? reqItem.subject
                          : reqItem.activeStageEn ?? reqItem.subject}
                      </AppText>
                    </View>
                    <View style={styles.recentMetaCol}>
                      <AppText
                        variant="caption"
                        tone="accent"
                        locale="en"
                        resolvedTheme={resolvedTheme}
                        latinDigits
                      >
                        {reqItem.progressPercent}%
                      </AppText>
                      <AppText
                        variant="caption"
                        tone="tertiary"
                        locale="en"
                        resolvedTheme={resolvedTheme}
                        latinDigits
                      >
                        {formatDateDMY(reqItem.updatedAt)}
                      </AppText>
                    </View>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </>
        )}
      </ScrollView>

      <CustomerBottomNav
        activeTab="customer_home"
        locale={locale}
        resolvedTheme={resolvedTheme}
        onSelectTab={handleSelectBottomTab}
      />

      {/* Section Handoff Sheet (for upcoming MOB-016..MOB-026 portal modules) */}
      <BottomSheet
        visible={activeSheet !== null}
        title={activeSheet ? (locale === "ar" ? activeSheet.titleAr : activeSheet.titleEn) : ""}
        subtitle={activeSheet?.entityLabel}
        locale={locale}
        resolvedTheme={resolvedTheme}
        onClose={() => setActiveSheet(null)}
        footer={
          <FigmaActionButton
            label={locale === "ar" ? "إغلاق" : "Close"}
            variant="primary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => setActiveSheet(null)}
          />
        }
      >
        {activeSheet ? (
          <StateBanner
            tone="info"
            message={locale === "ar" ? activeSheet.detailAr : activeSheet.detailEn}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        ) : null}
      </BottomSheet>

      {/* Account Quick Sheet (Language, Theme, Settings/Sound, Sign Out) */}
      <BottomSheet
        visible={accountSheetOpen}
        title={session.companyName ?? (locale === "ar" ? "حسابي" : "Account")}
        subtitle={session.userName ?? undefined}
        locale={locale}
        resolvedTheme={resolvedTheme}
        onClose={() => setAccountSheetOpen(false)}
      >
        <View style={styles.accountActions}>
          <FigmaActionButton
            label={locale === "ar" ? "الإعدادات وصوت الإشعارات" : "Settings & notification sound"}
            variant="secondary"
            icon="settings"
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => {
              setAccountSheetOpen(false)
              onOpenSettings()
            }}
          />
          <FigmaActionButton
            label={locale === "ar" ? "تغيير اللغة إلى English" : "Switch language to العربية"}
            variant="secondary"
            icon="globe"
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => onChangeLocale(locale === "ar" ? "en" : "ar")}
          />
          <FigmaActionButton
            label={
              themeMode === "dark"
                ? locale === "ar"
                  ? "الوضع النهاري"
                  : "Switch to Light mode"
                : locale === "ar"
                  ? "الوضع الليلي"
                  : "Switch to Dark mode"
            }
            variant="secondary"
            icon={resolvedTheme === "dark" ? "sun" : "moon"}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => onChangeThemeMode(resolvedTheme === "dark" ? "light" : "dark")}
          />
          <FigmaActionButton
            label={locale === "ar" ? "تسجيل الخروج" : "Sign out"}
            variant="ghost"
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => {
              setAccountSheetOpen(false)
              onSignOut()
            }}
          />
        </View>
      </BottomSheet>
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: LAYOUT.screenPadding,
    paddingTop: 6,
    paddingBottom: 24,
    gap: 16,
  },
  alertStrip: {
    minHeight: 64,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignItems: "center",
    gap: 12,
  },
  stripIconTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  heroCard: {
    minHeight: 190,
    borderRadius: 20,
    padding: 18,
    justifyContent: "space-between",
    gap: 12,
  },
  heroErrorWrap: {
    gap: 10,
  },
  heroTopRow: {
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  heroBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    backgroundColor: "rgba(223, 123, 79, 0.22)",
  },
  heroBadgeText: {
    color: "#df7b4f",
    fontWeight: "700",
  },
  routeRow: {
    alignItems: "center",
    gap: 8,
  },
  progressTrack: {
    height: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: "rgba(255, 255, 255, 0.12)",
    overflow: "hidden",
  },
  progressFill: {
    height: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: "#df7b4f",
  },
  heroActionsRow: {
    gap: 10,
    paddingTop: 2,
  },
  heroCtaPrimary: {
    flex: 1,
    minHeight: 40,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  heroCtaSecondary: {
    minHeight: 40,
    borderRadius: 10,
    paddingHorizontal: 12,
    backgroundColor: "rgba(255, 255, 255, 0.10)",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  fourRow: {
    gap: 8,
  },
  quickTile: {
    flex: 1,
    height: 84,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 4,
  },
  quickIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  kpiGrid: {
    flexWrap: "wrap",
    gap: 10,
  },
  kpiCard: {
    width: "48.2%",
    minHeight: 120,
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    justifyContent: "space-between",
    gap: 8,
  },
  kpiHeadRow: {
    alignItems: "center",
    gap: 8,
  },
  kpiIcon: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  kpiMetricBody: {
    gap: 2,
  },
  kpiNumber: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: "700",
  },
  kpiAmount: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "700",
  },
  kpiErrorBody: {
    gap: 6,
  },
  miniRetryPill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
  },
  recentSection: {
    gap: 10,
  },
  sectionHeaderRow: {
    alignItems: "center",
    justifyContent: "space-between",
  },
  recentRow: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    alignItems: "center",
    gap: 12,
  },
  recentMetaCol: {
    alignItems: "flex-end",
    gap: 2,
  },
  accountActions: {
    gap: 10,
  },
  flexOne: {
    flex: 1,
  },
})
