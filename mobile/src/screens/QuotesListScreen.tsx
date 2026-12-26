/**
 * MOB-020 — Quotes List Screen
 * (100% Pixel-Faithful to Official Figma `Quotes` `4:60486..60915`).
 *
 * Guarantees:
 * - Uses exact server `totalAmount` & `currency` from `GET /api/portal/quotes`.
 * - Strictly separates summary totals by currency (NEVER adds EGP + USD).
 * - Automatically refreshes validity on foreground return & Pull-to-Refresh.
 * - Full Arabic RTL / English LTR, Light / Dark mode, and persistent 6-tab `CustomerBottomNav`.
 */

import React, { useCallback, useEffect, useMemo, useState } from "react"
import {
  AppState,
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
import {
  EmptyStateView,
  ErrorStateView,
  LoadingSkeletonState,
} from "../components/states/SharedStates"
import { StateBanner, StatusBadge } from "../components/ui"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import { useConnectivityRefresh } from "../offline/useConnectivityRefresh"
import {
  createIsolatedWebPreviewQuotes,
  filterQuotesByTab,
  parseQuotesListResponse,
  summarizeQuotesByCurrency,
  type CustomerQuoteView,
  type QuoteEffectiveStatus,
  type QuotesFilterTab,
} from "../portal/quotesCore"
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

export interface QuotesListScreenProps {
  apiClient: NileLinkMobileApiClient
  refreshNonce?: number
  previewStatusOverrides?: Record<string, "accepted" | "partially_accepted" | "rejected">
  statusFeedbackBanner?: string | null
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onSelectBottomTab: (tab: CustomerTabKey) => void
  onOpenQuoteDetail: (quote: CustomerQuoteView) => void
}

export function getQuoteStatusMeta(status: QuoteEffectiveStatus, locale: AppLocale): {
  label: string
  tone: "positive" | "warning" | "danger" | "info" | "neutral"
} {
  const ar = locale === "ar"
  switch (status) {
    case "sent":
      return { label: ar ? "بانتظار قرارك" : "Awaiting decision", tone: "warning" }
    case "accepted":
      return { label: ar ? "تم القبول" : "Accepted", tone: "positive" }
    case "partially_accepted":
      return { label: ar ? "قبول جزئي" : "Partially accepted", tone: "positive" }
    case "rejected":
      return { label: ar ? "مرفوض" : "Declined", tone: "danger" }
    case "expired":
      return { label: ar ? "منتهي الصلاحية" : "Expired", tone: "danger" }
    case "superseded":
      return { label: ar ? "تم تحديثه" : "Superseded", tone: "neutral" }
    default:
      return { label: ar ? "مسودة" : "Draft", tone: "neutral" }
  }
}

export function QuotesListScreen({
  apiClient,
  refreshNonce = 0,
  previewStatusOverrides,
  statusFeedbackBanner = null,
  locale,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onSelectBottomTab,
  onOpenQuoteDetail,
}: QuotesListScreenProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"

  const applyPreviewOverrides = useCallback(
    (items: CustomerQuoteView[]): CustomerQuoteView[] => {
      if (!previewStatusOverrides) return items
      return items.map((q) => {
        const override = previewStatusOverrides[q.id]
        if (!override) return q
        return {
          ...q,
          rawStatus: override,
          effectiveStatus: override,
          canDecide: false,
        }
      })
    },
    [previewStatusOverrides],
  )

  const [quotes, setQuotes] = useState<CustomerQuoteView[]>(() =>
    Platform.OS === "web" ? applyPreviewOverrides(createIsolatedWebPreviewQuotes(locale)) : [],
  )
  const [activeTab, setActiveTab] = useState<QuotesFilterTab>("all")
  const [loading, setLoading] = useState(Platform.OS !== "web")
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    if (Platform.OS === "web") {
      setQuotes(applyPreviewOverrides(createIsolatedWebPreviewQuotes(locale)))
    }
  }, [applyPreviewOverrides, locale])

  const fetchQuotes = useCallback(
    async (opts: { isRefresh?: boolean } = {}) => {
      if (opts.isRefresh) setRefreshing(true)
      setLoadError(null)

      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 150))
        setQuotes(applyPreviewOverrides(createIsolatedWebPreviewQuotes(locale)))
        setLoading(false)
        setRefreshing(false)
        return
      }

      try {
        const raw = await apiClient.listPortalQuotes()
        const parsed = parseQuotesListResponse(raw as unknown as Record<string, unknown>, Date.now())
        setQuotes(parsed)
      } catch (err) {
        setLoadError(
          err instanceof Error
            ? err.message
            : locale === "ar"
              ? "تعذر تحميل عروض الأسعار حاليًا."
              : "Could not load quotes right now.",
        )
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [apiClient, applyPreviewOverrides, locale],
  )

  useEffect(() => {
    if (Platform.OS !== "web") {
      void fetchQuotes({ isRefresh: refreshNonce > 0 })
    }
  }, [fetchQuotes, refreshNonce])

  // Refresh live quote validity & server prices when returning to the app
  useEffect(() => {
    if (Platform.OS === "web") return
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") void fetchQuotes({ isRefresh: true })
    })
    return () => sub.remove()
  }, [fetchQuotes])

  useConnectivityRefresh({
    onReconnectOrForeground: () => {
      if (Platform.OS !== "web") void fetchQuotes({ isRefresh: true })
    },
  })

  const currencySummaries = useMemo(() => summarizeQuotesByCurrency(quotes), [quotes])
  const filteredQuotes = useMemo(() => filterQuotesByTab(quotes, activeTab), [quotes, activeTab])
  const pendingCount = useMemo(() => quotes.filter((q) => q.canDecide).length, [quotes])

  const filterTabs: Array<{ key: QuotesFilterTab; ar: string; en: string }> = [
    { key: "all", ar: "الكل", en: "All" },
    {
      key: "pending",
      ar: pendingCount > 0 ? `بانتظار القرار (${pendingCount})` : "بانتظار القرار",
      en: pendingCount > 0 ? `Pending (${pendingCount})` : "Pending",
    },
    { key: "accepted", ar: "مقبول", en: "Accepted" },
    { key: "closed", ar: "منتهي أو مرفوض", en: "Expired & Declined" },
  ]

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      {/* Header */}
      <View
        style={[
          styles.header,
          { flexDirection: rowDirection, borderBottomColor: palette.border },
        ]}
      >
        <View style={[styles.titleRow, { flexDirection: rowDirection }]}>
          <AppText variant="h2" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
            {locale === "ar" ? "عروض الأسعار" : "Quotes"}
          </AppText>
          <View style={[styles.countPill, { backgroundColor: palette.accentSoft }]}>
            <AppText variant="caption" tone="accent" locale="en" resolvedTheme={resolvedTheme} latinDigits>
              {quotes.length}
            </AppText>
          </View>
        </View>

        <View style={[styles.headerControls, { flexDirection: rowDirection }]}>
          <Pressable
            accessibilityRole="button"
            onPress={() => onChangeLocale(locale === "ar" ? "en" : "ar")}
            style={[
              styles.langChip,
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
              styles.circleBtn,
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

      {/* Per-Currency Pending Totals (STRICTLY separated — NEVER mixes EGP + USD!) */}
      {currencySummaries.some((c) => c.pendingCount > 0) ? (
        <View style={styles.currencyStripWrap}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[styles.currencyStripRow, { flexDirection: rowDirection }]}
          >
            {currencySummaries
              .filter((c) => c.pendingCount > 0)
              .map((cs) => (
                <View
                  key={cs.currency}
                  style={[
                    styles.currencyCard,
                    { backgroundColor: palette.card, borderColor: palette.border },
                  ]}
                >
                  <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                    {locale === "ar"
                      ? `بانتظار القرار (${cs.currency})`
                      : `Pending (${cs.currency})`}
                  </AppText>
                  <AppText
                    variant="h2"
                    tone="accent"
                    locale="en"
                    resolvedTheme={resolvedTheme}
                    latinDigits
                  >
                    {formatCurrencyAmount(cs.pendingTotal, cs.currency, locale)}
                  </AppText>
                  <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme} latinDigits>
                    {locale === "ar" ? `${cs.pendingCount} عرض سارٍ` : `${cs.pendingCount} active quote(s)`}
                  </AppText>
                </View>
              ))}
          </ScrollView>
        </View>
      ) : null}

      {/* Filter Tabs */}
      <View style={styles.tabsWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.tabsRow, { flexDirection: rowDirection }]}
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
      </View>

      {/* Quotes List */}
      <ScrollView
        style={styles.root}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void fetchQuotes({ isRefresh: true })}
            tintColor={palette.accent}
          />
        }
      >
        {statusFeedbackBanner ? (
          <StateBanner
            tone="info"
            message={statusFeedbackBanner}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        ) : null}
        {loading ? (
          <LoadingSkeletonState resolvedTheme={resolvedTheme} variant="list" rows={4} />
        ) : loadError ? (
          <ErrorStateView
            title={locale === "ar" ? "تعذر تحميل عروض الأسعار" : "Could not load quotes"}
            description={loadError}
            retryLabel={locale === "ar" ? "إعادة المحاولة" : "Retry"}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onRetry={() => void fetchQuotes({ isRefresh: true })}
          />
        ) : filteredQuotes.length === 0 ? (
          <EmptyStateView
            title={locale === "ar" ? "لا توجد عروض أسعار هنا" : "No quotes in this view"}
            description={
              activeTab === "all"
                ? locale === "ar"
                  ? "بمجرد إعداد عرض سعر لطلباتك سيظهر هنا بتفصيل كامل للبنود والصلاحية."
                  : "Once our team issues a quote for your requests, itemized pricing and validity will appear here."
                : locale === "ar"
                  ? "لا توجد عروض مطابقة لهذا التصنيف حاليًا."
                  : "No quotes match the selected status filter right now."
            }
            actionLabel={activeTab !== "all" ? (locale === "ar" ? "عرض جميع العروض" : "Show all quotes") : undefined}
            onActionPress={activeTab !== "all" ? () => setActiveTab("all") : undefined}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        ) : (
          filteredQuotes.map((q) => {
            const meta = getQuoteStatusMeta(q.effectiveStatus, locale)
            return (
              <Pressable
                key={q.id}
                accessibilityRole="button"
                onPress={() => onOpenQuoteDetail(q)}
                style={[
                  styles.quoteCard,
                  {
                    backgroundColor: palette.card,
                    borderColor: q.canDecide ? palette.accent : palette.border,
                  },
                ]}
              >
                <View style={[styles.cardTopRow, { flexDirection: rowDirection }]}>
                  <AppText variant="bodyStrong" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                    {q.quoteNumber}
                  </AppText>
                  <StatusBadge
                    label={meta.label}
                    tone={meta.tone}
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                  />
                </View>

                <View style={[styles.amountRow, { flexDirection: rowDirection }]}>
                  <AppText variant="h1" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                    {formatCurrencyAmount(q.totalAmount, q.currency, locale)}
                  </AppText>
                  <View style={[styles.itemsCountBadge, { backgroundColor: palette.surface }]}>
                    <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} latinDigits>
                      {locale === "ar" ? `${q.items.length} بنود` : `${q.items.length} item(s)`}
                    </AppText>
                  </View>
                </View>

                {q.request ? (
                  <View style={[styles.requestLinkRow, { flexDirection: rowDirection }]}>
                    <AppIcon name="send" size={14} color={palette.accent} />
                    <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                      {q.request.trackingNumber}
                    </AppText>
                    {q.request.origin || q.request.destination ? (
                      <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme} numberOfLines={1} style={styles.flexOne}>
                        {`· ${q.request.origin ?? "—"} → ${q.request.destination ?? "—"}`}
                      </AppText>
                    ) : null}
                  </View>
                ) : null}

                <View style={[styles.cardFooter, { flexDirection: rowDirection, borderTopColor: palette.border }]}>
                  <View style={[styles.validityGroup, { flexDirection: rowDirection }]}>
                    <AppIcon
                      name="calendar"
                      size={14}
                      color={q.isExpired ? palette.danger : palette.textTertiary}
                    />
                    <AppText
                      variant="caption"
                      tone={q.isExpired ? "danger" : "secondary"}
                      locale={locale}
                      resolvedTheme={resolvedTheme}
                      latinDigits
                    >
                      {q.validUntil
                        ? q.isExpired
                          ? locale === "ar"
                            ? `انتهت الصلاحية ${formatDateDMY(q.validUntil)}`
                            : `Expired ${formatDateDMY(q.validUntil)}`
                          : locale === "ar"
                            ? `صالح حتى ${formatDateDMY(q.validUntil)}`
                            : `Valid until ${formatDateDMY(q.validUntil)}`
                        : locale === "ar"
                          ? "عرض سعر رسمي"
                          : "Official quote"}
                    </AppText>
                  </View>
                  <AppIcon name={rtl ? "chevron-left" : "chevron-right"} size={16} color={palette.textTertiary} />
                </View>
              </Pressable>
            )
          })
        )}
      </ScrollView>

      <CustomerBottomNav
        activeTab="portal_quotes"
        locale={locale}
        resolvedTheme={resolvedTheme}
        onSelectTab={onSelectBottomTab}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  titleRow: { alignItems: "center", gap: 8 },
  countPill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: RADIUS.pill },
  headerControls: { alignItems: "center", gap: 8 },
  langChip: {
    height: 34,
    paddingHorizontal: 10,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  circleBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  currencyStripWrap: { paddingTop: 12 },
  currencyStripRow: { paddingHorizontal: LAYOUT.screenPadding, gap: 10 },
  currencyCard: {
    minWidth: 172,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: 12,
    gap: 3,
  },
  tabsWrap: { paddingTop: 12, paddingBottom: 8 },
  tabsRow: { paddingHorizontal: LAYOUT.screenPadding, gap: 8 },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  listContent: {
    padding: LAYOUT.screenPadding,
    gap: 12,
    paddingBottom: 24,
  },
  quoteCard: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  cardTopRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  amountRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  itemsCountBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
  requestLinkRow: {
    alignItems: "center",
    gap: 6,
  },
  cardFooter: {
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  validityGroup: {
    alignItems: "center",
    gap: 6,
  },
  flexOne: { flex: 1 },
})
