/**
 * MOB-022 — Invoices & Balances Screen
 * (Matched to Official Figma `Invoices` `4:62197..62671`).
 *
 * Guarantees:
 * - Reads authoritative balances & payments from `GET /api/portal/financials`.
 * - Strictly separates currency summaries (EGP / USD / EUR are NEVER added together).
 * - Preserves exact server `totalAmount`, `paidAmount`, `remainingAmount` (including partial payments).
 * - Never includes a payment gateway (per MOB-022 scope).
 * - Persists account-scoped offline cache via `mobileOfflineCache` and ALWAYS shows the exact
 *   last-updated timestamp (`cachedAtIso`) when rendering a saved snapshot.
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
import { mobileOfflineCache } from "../offline/offlineStorage"
import { subscribePortalLiveEvents } from "../notifications/portalEventsClient"
import {
  createIsolatedWebPreviewFinancials,
  filterInvoicesByTab,
  formatCachedSnapshotTimestamp,
  parsePortalFinancialsResponse,
  type CustomerInvoiceDocumentType,
  type CustomerInvoiceStatus,
  type CustomerInvoiceView,
  type InvoicesFilterTab,
  type PortalFinancialsData,
} from "../portal/invoicesCore"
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

export type InvoicesListPreviewSim = "normal" | "cached" | "empty"

export interface InvoicesListScreenProps {
  apiClient: NileLinkMobileApiClient
  accountScopeUserId?: string | null
  previewSim?: InvoicesListPreviewSim
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onSelectBottomTab: (tab: CustomerTabKey) => void
  onOpenInvoiceDetail: (invoice: CustomerInvoiceView) => void
}

export function getInvoiceStatusMeta(
  status: CustomerInvoiceStatus,
  locale: AppLocale,
): { label: string; tone: "positive" | "warning" | "danger" | "info" | "neutral" } {
  const ar = locale === "ar"
  switch (status) {
    case "paid":
      return { label: ar ? "مدفوعة بالكامل" : "Paid", tone: "positive" }
    case "partially_paid":
      return { label: ar ? "مدفوعة جزئيًا" : "Partially paid", tone: "warning" }
    case "overdue":
      return { label: ar ? "متأخرة السداد" : "Overdue", tone: "danger" }
    case "cancelled":
      return { label: ar ? "ملغاة" : "Cancelled", tone: "neutral" }
    case "sent":
      return { label: ar ? "مرسلة للسداد" : "Sent", tone: "info" }
    default:
      return { label: ar ? "صادرة" : "Issued", tone: "info" }
  }
}

export function getInvoiceDocTypeLabel(
  docType: CustomerInvoiceDocumentType,
  locale: AppLocale,
): string {
  const ar = locale === "ar"
  if (docType === "tax_invoice") return ar ? "فاتورة ضريبية" : "Tax invoice"
  if (docType === "statement") return ar ? "بيان حساب" : "Statement"
  return ar ? "فاتورة" : "Invoice"
}

export function InvoicesListScreen({
  apiClient,
  accountScopeUserId = null,
  previewSim = "normal",
  locale,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onSelectBottomTab,
  onOpenInvoiceDetail,
}: InvoicesListScreenProps) {
  const palette = getPalette(resolvedTheme)
  const heroBg = resolvedTheme === "dark" ? "#1e1c1a" : "#161616"
  const heroText = "#f2eee6"
  const heroMuted = "#b8b0a4"
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"

  const buildPreviewData = useCallback(
    (sim: InvoicesListPreviewSim): PortalFinancialsData => {
      if (sim === "empty") return { invoices: [], payments: [], byCurrency: [] }
      return createIsolatedWebPreviewFinancials(locale)
    },
    [locale],
  )

  const [data, setData] = useState<PortalFinancialsData>(() =>
    Platform.OS === "web"
      ? buildPreviewData(previewSim)
      : { invoices: [], payments: [], byCurrency: [] },
  )
  const [cachedAtIso, setCachedAtIso] = useState<string | null>(() =>
    Platform.OS === "web" && previewSim === "cached" ? "2026-12-26T18:15:00.000Z" : null,
  )
  const [activeTab, setActiveTab] = useState<InvoicesFilterTab>("all")
  const [loading, setLoading] = useState(Platform.OS !== "web")
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    if (Platform.OS === "web") {
      setData(buildPreviewData(previewSim))
      setCachedAtIso(previewSim === "cached" ? "2026-12-26T18:15:00.000Z" : null)
    }
  }, [buildPreviewData, previewSim])

  const fetchFinancials = useCallback(
    async (opts: { isRefresh?: boolean } = {}) => {
      if (opts.isRefresh) setRefreshing(true)
      setLoadError(null)

      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 150))
        setData(buildPreviewData(previewSim))
        setCachedAtIso(previewSim === "cached" ? "2026-12-26T18:15:00.000Z" : null)
        setLoading(false)
        setRefreshing(false)
        return
      }

      const scopeId = accountScopeUserId ?? apiClient.scopeGuard.getScope()?.userId ?? null
      try {
        const raw = await apiClient.listPortalFinancials()
        const parsed = parsePortalFinancialsResponse(raw, Date.now())
        setData(parsed)
        setCachedAtIso(null)
        if (scopeId) {
          await mobileOfflineCache
            .write({
              userId: scopeId,
              resource: "invoices",
              data: parsed,
              containsFinancialBalances: true,
            })
            .catch(() => undefined)
        }
      } catch (err) {
        // Fallback to account-scoped encrypted cache WITH explicit last-updated timestamp (MOB-022 AC #2)
        if (scopeId) {
          const cached = await mobileOfflineCache.read<PortalFinancialsData>(scopeId, "invoices")
          if (cached.source === "cache" && cached.snapshot) {
            setData(cached.snapshot.data)
            setCachedAtIso(cached.snapshot.cachedAtIso)
            setLoadError(null)
            setLoading(false)
            setRefreshing(false)
            return
          }
        }
        setLoadError(
          err instanceof Error
            ? err.message
            : locale === "ar"
              ? "تعذر تحميل الفواتير حاليًا."
              : "Could not load invoices right now.",
        )
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [accountScopeUserId, apiClient, buildPreviewData, locale, previewSim],
  )

  useEffect(() => {
    if (Platform.OS !== "web") {
      void fetchFinancials()
    }
  }, [fetchFinancials])

  // Refresh live partial payments & balances on foreground resume
  useEffect(() => {
    if (Platform.OS === "web") return
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") void fetchFinancials({ isRefresh: true })
    })
    return () => sub.remove()
  }, [fetchFinancials])

  // Live SSE refresh when a payment is recorded or an invoice is issued on the web portal
  useEffect(() => {
    if (Platform.OS === "web") return
    return subscribePortalLiveEvents({
      url: apiClient.getPortalEventsUrl(),
      onEvent: (ev) => {
        if (ev === "notification" || ev === "account_updated" || ev === "request_updated") {
          void fetchFinancials({ isRefresh: true })
        }
      },
      onReconnectRefetch: () => {
        void fetchFinancials({ isRefresh: true })
      },
    })
  }, [apiClient, fetchFinancials])

  useConnectivityRefresh({
    onReconnectOrForeground: () => {
      if (Platform.OS !== "web") void fetchFinancials({ isRefresh: true })
    },
  })

  const filteredInvoices = useMemo(
    () => filterInvoicesByTab(data.invoices, activeTab),
    [activeTab, data.invoices],
  )

  const openCount = useMemo(
    () => data.invoices.filter((i) => i.remainingAmount > 0 && i.status !== "paid" && i.status !== "cancelled").length,
    [data.invoices],
  )
  const overdueCount = useMemo(
    () => data.invoices.filter((i) => i.isOverdue).length,
    [data.invoices],
  )

  const filterTabs: Array<{ key: InvoicesFilterTab; ar: string; en: string }> = [
    { key: "all", ar: "الكل", en: "All" },
    {
      key: "open",
      ar: openCount > 0 ? `مستحقة (${openCount})` : "مستحقة",
      en: openCount > 0 ? `Open (${openCount})` : "Open",
    },
    { key: "partially_paid", ar: "مدفوعة جزئيًا", en: "Partially paid" },
    {
      key: "overdue",
      ar: overdueCount > 0 ? `متأخرة (${overdueCount})` : "متأخرة",
      en: overdueCount > 0 ? `Overdue (${overdueCount})` : "Overdue",
    },
    { key: "paid", ar: "مدفوعة", en: "Paid" },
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
            {locale === "ar" ? "الفواتير" : "Invoices"}
          </AppText>
          <View style={[styles.countPill, { backgroundColor: palette.accentSoft }]}>
            <AppText variant="caption" tone="accent" locale="en" resolvedTheme={resolvedTheme} latinDigits>
              {data.invoices.length}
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

      <ScrollView
        style={styles.root}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void fetchFinancials({ isRefresh: true })}
            tintColor={palette.accent}
          />
        }
      >
        {/* Saved Offline Snapshot Timestamp Notice (MOB-022 AC #2) */}
        {cachedAtIso ? (
          <StateBanner
            tone="warning"
            message={`${formatCachedSnapshotTimestamp(cachedAtIso, locale)} · ${
              locale === "ar"
                ? "اسحب للأسفل لتحديث الأرصدة الحية عند عودة الاتصال."
                : "Pull to refresh for live balances once reconnected."
            }`}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        ) : null}

        {loading ? (
          <LoadingSkeletonState resolvedTheme={resolvedTheme} variant="dashboard" />
        ) : loadError ? (
          <ErrorStateView
            title={locale === "ar" ? "تعذر تحميل الفواتير" : "Could not load invoices"}
            description={loadError}
            retryLabel={locale === "ar" ? "إعادة المحاولة" : "Retry"}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onRetry={() => void fetchFinancials({ isRefresh: true })}
          />
        ) : (
          <>
            {/* Per-Currency Balance Hero Cards (STRICTLY separated — NEVER sums EGP + USD!) */}
            {data.byCurrency.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={[styles.currencyStrip, { flexDirection: rowDirection }]}
              >
                {data.byCurrency.map((summary) => {
                  const pct =
                    summary.totalInvoicesValue > 0
                      ? Math.min(100, Math.round((summary.totalPaid / summary.totalInvoicesValue) * 100))
                      : 0
                  return (
                    <View
                      key={summary.currency}
                      style={[styles.currencyHeroCard, { backgroundColor: heroBg }]}
                    >
                      <View style={[styles.heroTopRow, { flexDirection: rowDirection }]}>
                        <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} style={{ color: heroMuted }}>
                          {locale === "ar"
                            ? `المتبقي المستحق (${summary.currency})`
                            : `Remaining due (${summary.currency})`}
                        </AppText>
                        <View style={styles.currencyBadge}>
                          <AppText variant="caption" locale="en" resolvedTheme={resolvedTheme} style={styles.currencyBadgeText}>
                            {summary.currency}
                          </AppText>
                        </View>
                      </View>

                      <AppText variant="h1" locale="en" resolvedTheme={resolvedTheme} latinDigits style={{ color: heroText }}>
                        {formatCurrencyAmount(summary.totalRemaining, summary.currency, locale)}
                      </AppText>

                      <View style={styles.progressTrack}>
                        <View style={[styles.progressFill, { width: `${pct}%` }]} />
                      </View>

                      <View style={[styles.heroSplitRow, { flexDirection: rowDirection }]}>
                        <View style={styles.flexOne}>
                          <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} style={{ color: heroMuted }}>
                            {locale === "ar" ? "المدفوع" : "Paid"}
                          </AppText>
                          <AppText variant="bodyStrong" locale="en" resolvedTheme={resolvedTheme} latinDigits style={{ color: "#4fb477" }}>
                            {formatCurrencyAmount(summary.totalPaid, summary.currency, locale)}
                          </AppText>
                        </View>
                        <View style={styles.flexOne}>
                          <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} style={{ color: heroMuted }}>
                            {locale === "ar" ? "الإجمالي" : "Invoiced"}
                          </AppText>
                          <AppText variant="bodyStrong" locale="en" resolvedTheme={resolvedTheme} latinDigits style={{ color: heroText }}>
                            {formatCurrencyAmount(summary.totalInvoicesValue, summary.currency, locale)}
                          </AppText>
                        </View>
                      </View>
                    </View>
                  )
                })}
              </ScrollView>
            ) : null}

            {/* Filter Tabs */}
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

            {/* Invoice Cards */}
            {filteredInvoices.length === 0 ? (
              <EmptyStateView
                title={locale === "ar" ? "لا توجد فواتير في هذا التصنيف" : "No invoices here"}
                description={
                  activeTab === "all"
                    ? locale === "ar"
                      ? "ستظهر الفواتير الرسمية وكشوف الحساب هنا فور إصدارها لشحناتك."
                      : "Official invoices and statements for your shipments will appear here once issued."
                    : locale === "ar"
                      ? "لا توجد فواتير مطابقة لهذا التصنيف حاليًا."
                      : "No invoices match the selected filter right now."
                }
                actionLabel={
                  activeTab !== "all"
                    ? locale === "ar"
                      ? "عرض جميع الفواتير"
                      : "Show all invoices"
                    : undefined
                }
                onActionPress={activeTab !== "all" ? () => setActiveTab("all") : undefined}
                locale={locale}
                resolvedTheme={resolvedTheme}
              />
            ) : (
              <View style={styles.cardsColumn}>
                {filteredInvoices.map((inv) => {
                  const statusMeta = getInvoiceStatusMeta(inv.status, locale)
                  const paidRatio =
                    inv.totalAmount > 0
                      ? Math.min(100, Math.round((inv.paidAmount / inv.totalAmount) * 100))
                      : 0
                  return (
                    <Pressable
                      key={inv.id}
                      accessibilityRole="button"
                      onPress={() => onOpenInvoiceDetail(inv)}
                      style={[
                        styles.invoiceCard,
                        {
                          backgroundColor: palette.card,
                          borderColor: inv.isOverdue ? palette.danger : palette.border,
                        },
                      ]}
                    >
                      <View style={[styles.cardHeaderRow, { flexDirection: rowDirection }]}>
                        <View style={styles.flexOne}>
                          <AppText variant="bodyStrong" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                            {inv.displayNumber}
                          </AppText>
                          <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
                            {getInvoiceDocTypeLabel(inv.documentType, locale)}
                          </AppText>
                        </View>
                        <StatusBadge
                          label={statusMeta.label}
                          tone={statusMeta.tone}
                          locale={locale}
                          resolvedTheme={resolvedTheme}
                        />
                      </View>

                      {/* Amounts Grid: Total / Paid / Remaining */}
                      <View style={[styles.amountsGrid, { flexDirection: rowDirection, backgroundColor: palette.surface }]}>
                        <View style={styles.amountCol}>
                          <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
                            {locale === "ar" ? "الإجمالي" : "Total"}
                          </AppText>
                          <AppText variant="bodyStrong" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                            {formatCurrencyAmount(inv.totalAmount, inv.currency, locale)}
                          </AppText>
                        </View>
                        <View style={styles.amountCol}>
                          <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
                            {locale === "ar" ? "المدفوع" : "Paid"}
                          </AppText>
                          <AppText variant="bodyStrong" tone="positive" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                            {formatCurrencyAmount(inv.paidAmount, inv.currency, locale)}
                          </AppText>
                        </View>
                        <View style={styles.amountCol}>
                          <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
                            {locale === "ar" ? "المتبقي" : "Remaining"}
                          </AppText>
                          <AppText
                            variant="bodyStrong"
                            tone={inv.remainingAmount > 0 ? (inv.isOverdue ? "danger" : "accent") : "positive"}
                            locale="en"
                            resolvedTheme={resolvedTheme}
                            latinDigits
                          >
                            {formatCurrencyAmount(inv.remainingAmount, inv.currency, locale)}
                          </AppText>
                        </View>
                      </View>

                      {inv.status === "partially_paid" ? (
                        <View style={[styles.miniProgressTrack, { backgroundColor: palette.muted }]}>
                          <View style={[styles.miniProgressFill, { width: `${paidRatio}%`, backgroundColor: palette.positive }]} />
                        </View>
                      ) : null}

                      {/* Linked Request & Due Date Footer */}
                      <View style={[styles.cardFooter, { flexDirection: rowDirection, borderTopColor: palette.border }]}>
                        <View style={[styles.metaRow, { flexDirection: rowDirection }]}>
                          {inv.shipment?.trackingNumber ? (
                            <>
                              <AppIcon name="ship" size={14} color={palette.accent} />
                              <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                                {inv.shipment.trackingNumber}
                              </AppText>
                            </>
                          ) : null}
                          {inv.dueDate ? (
                            <AppText
                              variant="caption"
                              tone={inv.isOverdue ? "danger" : "tertiary"}
                              locale={locale}
                              resolvedTheme={resolvedTheme}
                              latinDigits
                            >
                              {inv.shipment?.trackingNumber ? "· " : ""}
                              {locale === "ar"
                                ? `استحقاق ${formatDateDMY(inv.dueDate)}`
                                : `Due ${formatDateDMY(inv.dueDate)}`}
                            </AppText>
                          ) : null}
                        </View>
                        <AppIcon name={rtl ? "chevron-left" : "chevron-right"} size={16} color={palette.textTertiary} />
                      </View>
                    </Pressable>
                  )
                })}
              </View>
            )}
          </>
        )}
      </ScrollView>

      <CustomerBottomNav
        activeTab="portal_invoices"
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
  scrollContent: {
    padding: LAYOUT.screenPadding,
    gap: 14,
    paddingBottom: 24,
  },
  currencyStrip: { gap: 12 },
  currencyHeroCard: {
    width: 280,
    borderRadius: 20,
    padding: 16,
    gap: 10,
  },
  heroTopRow: {
    alignItems: "center",
    justifyContent: "space-between",
  },
  currencyBadge: {
    backgroundColor: "rgba(223, 123, 79, 0.22)",
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
  },
  currencyBadgeText: { color: "#df7b4f", fontWeight: "700" },
  progressTrack: {
    height: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: "rgba(255,255,255,0.14)",
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: RADIUS.pill,
    backgroundColor: "#4fb477",
  },
  heroSplitRow: { gap: 12 },
  tabsRow: { gap: 8 },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  cardsColumn: { gap: 12 },
  invoiceCard: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  cardHeaderRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  amountsGrid: {
    borderRadius: RADIUS.md,
    padding: 10,
    gap: 8,
  },
  amountCol: { flex: 1, gap: 2 },
  miniProgressTrack: {
    height: 4,
    borderRadius: RADIUS.pill,
    overflow: "hidden",
  },
  miniProgressFill: {
    height: "100%",
    borderRadius: RADIUS.pill,
  },
  cardFooter: {
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  metaRow: { alignItems: "center", gap: 6, flex: 1 },
  flexOne: { flex: 1 },
})
