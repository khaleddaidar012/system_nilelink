/**
 * MOB-020 — Quote Details & Itemized Breakdown Screen
 * (100% Pixel-Faithful to Official Figma `Quote details` `4:61067..61289`).
 *
 * Guarantees:
 * - Loads directly by ID (`GET /api/portal/quotes/{id}`) — works seamlessly from notification deep links.
 * - Uses exact server totals & currencies without internal cost/margin fields.
 * - Automatically refreshes validity & price on foreground resume, SSE `quote_updated`, and pre-decision check.
 * - If server price/items/status changed while viewing, displays the UPDATED version with a clear banner
 *   BEFORE permitting any decision (MOB-020 AC #2).
 * - Expired, accepted, rejected, or superseded quotes NEVER display unavailable decision buttons.
 */

import React, { useCallback, useEffect, useRef, useState } from "react"
import {
  AppState,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native"
import { FigmaActionButton } from "../components/navigation/StickyActionBar"
import {
  ErrorStateView,
  LoadingSkeletonState,
} from "../components/states/SharedStates"
import { StateBanner, StatusBadge } from "../components/ui"
import { QuoteAcceptSheet } from "../components/quotes/QuoteAcceptSheet"
import { QuoteDeclineSheet } from "../components/quotes/QuoteDeclineSheet"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import { useConnectivityRefresh } from "../offline/useConnectivityRefresh"
import { subscribePortalLiveEvents } from "../notifications/portalEventsClient"
import type { QuoteDecisionSuccess } from "../portal/quoteDecisionCore"
import {
  createIsolatedWebPreviewQuotes,
  detectQuoteVersionDrift,
  parseQuoteDetailResponse,
  type CustomerQuoteView,
  type QuoteVersionDriftResult,
} from "../portal/quotesCore"
import { getQuoteStatusMeta } from "./QuotesListScreen"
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

export type QuoteDetailPreviewSim = "active" | "expired" | "price_changed"

export interface QuoteDetailsScreenProps {
  apiClient: NileLinkMobileApiClient
  quoteId: string
  previewSim?: QuoteDetailPreviewSim
  initialDecisionSheet?: "accept" | "decline" | null
  simulateConflictPreview?: boolean
  previewStatusOverride?: "accepted" | "partially_accepted" | "rejected" | null
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onBack: () => void
  onOpenLinkedRequest?: (requestId: string) => void
  onAcceptedNavigateToRequest?: (result: QuoteDecisionSuccess) => void
  onDeclinedReturnToQuotes?: (result: QuoteDecisionSuccess) => void
}

function getServiceName(key: string, locale: AppLocale): string {
  const ar = locale === "ar"
  const map: Record<string, { ar: string; en: string }> = {
    sea_freight: { ar: "الشحن البحري", en: "Sea Freight" },
    air_freight: { ar: "الشحن الجوي", en: "Air Freight" },
    land_freight: { ar: "الشحن البري", en: "Land Freight" },
    customs_clearance: { ar: "التخليص الجمركي", en: "Customs Clearance" },
    warehousing: { ar: "التخزين", en: "Warehousing" },
    inland_transportation: { ar: "النقل الداخلي", en: "Inland Transportation" },
  }
  return map[key] ? (ar ? map[key]!.ar : map[key]!.en) : key
}

export function QuoteDetailsScreen({
  apiClient,
  quoteId,
  previewSim = "active",
  initialDecisionSheet = null,
  simulateConflictPreview = false,
  previewStatusOverride = null,
  locale,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onBack,
  onOpenLinkedRequest,
  onAcceptedNavigateToRequest,
  onDeclinedReturnToQuotes,
}: QuoteDetailsScreenProps) {
  const palette = getPalette(resolvedTheme)
  const heroBg = resolvedTheme === "dark" ? "#1e1c1a" : "#161616"
  const heroText = "#f2eee6"
  const heroMuted = "#b8b0a4"
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"

  const resolvePreviewQuote = useCallback(
    (sim: QuoteDetailPreviewSim): CustomerQuoteView => {
      const list = createIsolatedWebPreviewQuotes(locale)
      if (sim === "expired") return list.find((q) => q.isExpired) ?? list[0]!
      const match = list.find((q) => q.id === quoteId) ?? list[0]!
      if (previewStatusOverride) {
        return {
          ...match,
          rawStatus: previewStatusOverride,
          effectiveStatus: previewStatusOverride,
          canDecide: false,
        }
      }
      if (sim === "price_changed") {
        return {
          ...match,
          revision: (match.revision ?? 1) + 1,
          totalAmount: match.totalAmount + 2500,
          updatedAt: new Date().toISOString(),
        }
      }
      return match
    },
    [locale, previewStatusOverride, quoteId],
  )

  const [quote, setQuote] = useState<CustomerQuoteView | null>(() =>
    Platform.OS === "web" ? resolvePreviewQuote(previewSim) : null,
  )
  const [driftBanner, setDriftBanner] = useState<QuoteVersionDriftResult | null>(() => {
    if (Platform.OS === "web" && previewSim === "price_changed") {
      const base = createIsolatedWebPreviewQuotes(locale)[0]!
      const updated = { ...base, revision: (base.revision ?? 1) + 1, totalAmount: base.totalAmount + 2500 }
      return detectQuoteVersionDrift(base, updated)
    }
    return null
  })
  const [conflictRefreshBanner, setConflictRefreshBanner] = useState<string | null>(null)
  const [loading, setLoading] = useState(Platform.OS !== "web")
  const [refreshing, setRefreshing] = useState(false)
  const [checkingBeforeDecision, setCheckingBeforeDecision] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [decisionSheet, setDecisionSheet] = useState<"accept" | "decline" | null>(
    initialDecisionSheet,
  )

  const latestQuoteRef = useRef<CustomerQuoteView | null>(quote)
  latestQuoteRef.current = quote

  useEffect(() => {
    setDecisionSheet(initialDecisionSheet)
  }, [initialDecisionSheet])

  useEffect(() => {
    if (Platform.OS === "web") {
      setQuote(resolvePreviewQuote(previewSim))
    }
  }, [previewSim, resolvePreviewQuote])

  const fetchFreshQuote = useCallback(
    async (opts: { isRefresh?: boolean } = {}): Promise<CustomerQuoteView | null> => {
      if (opts.isRefresh) setRefreshing(true)
      setLoadError(null)

      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 140))
        const next = resolvePreviewQuote(previewSim)
        setQuote(next)
        setLoading(false)
        setRefreshing(false)
        return next
      }

      try {
        const raw = await apiClient.getPortalQuote(quoteId)
        const fresh = parseQuoteDetailResponse(raw, Date.now())
        if (!fresh) {
          throw new Error(locale === "ar" ? "عرض السعر غير موجود." : "Quote not found.")
        }
        if (latestQuoteRef.current) {
          const drift = detectQuoteVersionDrift(latestQuoteRef.current, fresh)
          if (drift.changed) {
            setDriftBanner(drift)
          }
        }
        setQuote(fresh)
        return fresh
      } catch (err) {
        setLoadError(
          err instanceof Error
            ? err.message
            : locale === "ar"
              ? "تعذر تحميل عرض السعر أو لا تملك صلاحية عرضه."
              : "Could not load quote or access is denied.",
        )
        return null
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [apiClient, locale, previewSim, quoteId, resolvePreviewQuote],
  )

  useEffect(() => {
    if (Platform.OS !== "web") {
      void fetchFreshQuote()
    }
  }, [fetchFreshQuote])

  // Re-check validity & live price when returning to app foreground
  useEffect(() => {
    if (Platform.OS === "web") return
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") void fetchFreshQuote({ isRefresh: true })
    })
    return () => sub.remove()
  }, [fetchFreshQuote])

  // Re-fetch live on SSE `quote_updated` while viewing this quote
  useEffect(() => {
    if (Platform.OS === "web") return
    return subscribePortalLiveEvents({
      url: apiClient.getPortalEventsUrl(),
      onEvent: (ev) => {
        if (ev === "quote_updated") void fetchFreshQuote({ isRefresh: true })
      },
      onReconnectRefetch: () => {
        void fetchFreshQuote({ isRefresh: true })
      },
    })
  }, [apiClient, fetchFreshQuote])

  useConnectivityRefresh({
    onReconnectOrForeground: () => {
      if (Platform.OS !== "web") void fetchFreshQuote({ isRefresh: true })
    },
  })

  // MOB-020 AC #2: Always verify latest server version BEFORE opening a decision sheet!
  const handleDecisionIntent = async (intent: "accept" | "decline") => {
    if (!quote || !quote.canDecide || checkingBeforeDecision) return
    if (Platform.OS !== "web") {
      setCheckingBeforeDecision(true)
      const prev = quote
      const fresh = await fetchFreshQuote()
      setCheckingBeforeDecision(false)
      if (!fresh || !fresh.canDecide) return
      const drift = detectQuoteVersionDrift(prev, fresh)
      if (drift.changed) {
        setDriftBanner(drift)
        return // Pause so customer reviews the NEW updated price first!
      }
    }
    setDecisionSheet(intent)
  }

  const handleRefreshAfterConflict = useCallback(() => {
    if (Platform.OS === "web" && simulateConflictPreview) {
      setQuote((prev) =>
        prev
          ? {
              ...prev,
              rawStatus: "accepted",
              effectiveStatus: "accepted",
              canDecide: false,
            }
          : prev,
      )
      setConflictRefreshBanner(
        locale === "ar"
          ? "تم تحديث العرض من الخادم: تم حسم هذا العرض مسبقًا على البوابة الإلكترونية ولا يقبل قرارًا ثانيًا."
          : "Quote refreshed from server: this quote was already settled on the web portal and cannot accept another decision.",
      )
      return
    }
    void fetchFreshQuote({ isRefresh: true })
  }, [fetchFreshQuote, locale, simulateConflictPreview])

  const statusMeta = quote ? getQuoteStatusMeta(quote.effectiveStatus, locale) : null

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      {/* Header */}
      <View
        style={[
          styles.headerBar,
          { flexDirection: rowDirection, borderBottomColor: palette.border },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={locale === "ar" ? "رجوع" : "Back"}
          onPress={onBack}
          style={[
            styles.circleBtn,
            { backgroundColor: palette.card, borderColor: palette.borderStrong },
          ]}
        >
          <AppIcon name={rtl ? "arrow-right" : "arrow-left"} size={18} color={palette.textPrimary} />
        </Pressable>

        <View style={styles.flexOne}>
          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
            {locale === "ar" ? "تفاصيل عرض السعر" : "Quote details"}
          </AppText>
          <AppText variant="h2" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits numberOfLines={1}>
            {quote?.quoteNumber ?? quoteId}
          </AppText>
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
            onRefresh={() => void fetchFreshQuote({ isRefresh: true })}
            tintColor={palette.accent}
          />
        }
      >
        {loading ? (
          <LoadingSkeletonState resolvedTheme={resolvedTheme} variant="dashboard" />
        ) : loadError || !quote ? (
          <ErrorStateView
            title={locale === "ar" ? "تعذر فتح عرض السعر" : "Could not open quote"}
            description={loadError ?? ""}
            retryLabel={locale === "ar" ? "إعادة المحاولة" : "Retry"}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onRetry={() => void fetchFreshQuote({ isRefresh: true })}
          />
        ) : (
          <>
            {/* Server Conflict / Mid-Sheet Refresh Banner (MOB-021 AC #2) */}
            {conflictRefreshBanner ? (
              <StateBanner
                tone="warning"
                message={conflictRefreshBanner}
                locale={locale}
                resolvedTheme={resolvedTheme}
              />
            ) : null}

            {/* Live Price / Version Update Warning Banner (MOB-020 AC #2) */}
            {driftBanner?.changed ? (
              <StateBanner
                tone="warning"
                message={
                  driftBanner.priceChanged
                    ? locale === "ar"
                      ? `تم تحديث سعر العرض من ${formatCurrencyAmount(driftBanner.previousTotal, driftBanner.previousCurrency, locale)} إلى ${formatCurrencyAmount(driftBanner.nextTotal, driftBanner.nextCurrency, locale)} — يرجى مراجعة النسخة الجديدة قبل اتخاذ القرار.`
                      : `Quote price updated from ${formatCurrencyAmount(driftBanner.previousTotal, driftBanner.previousCurrency, locale)} to ${formatCurrencyAmount(driftBanner.nextTotal, driftBanner.nextCurrency, locale)} — please review the updated version before deciding.`
                    : locale === "ar"
                      ? "تم تحديث حالة أو بنود هذا العرض من الإدارة — يتم عرض النسخة الأحدث الآن."
                      : "This quote was updated on the server — you are now viewing the latest version."
                }
                locale={locale}
                resolvedTheme={resolvedTheme}
              />
            ) : null}

            {/* Dark Hero Total Card */}
            <View style={[styles.heroCard, { backgroundColor: heroBg }]}>
              <View style={[styles.heroTopRow, { flexDirection: rowDirection }]}>
                {statusMeta ? (
                  <StatusBadge
                    label={statusMeta.label}
                    tone={statusMeta.tone}
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                  />
                ) : null}
                <View style={styles.currencyTag}>
                  <AppText variant="caption" locale="en" resolvedTheme={resolvedTheme} style={styles.currencyTagText}>
                    {quote.currency}
                  </AppText>
                </View>
              </View>

              <View style={styles.totalWrap}>
                <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} style={{ color: heroMuted }}>
                  {locale === "ar" ? "الإجمالي المعتمد للعرض" : "Verified quote total"}
                </AppText>
                <AppText variant="display" locale="en" resolvedTheme={resolvedTheme} latinDigits style={{ color: heroText }}>
                  {formatCurrencyAmount(quote.totalAmount, quote.currency, locale)}
                </AppText>
              </View>

              {quote.validUntil ? (
                <View style={[styles.validityRow, { flexDirection: rowDirection }]}>
                  <AppIcon name="calendar" size={15} color={quote.isExpired ? "#e05252" : "#df7b4f"} />
                  <AppText
                    variant="caption"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    latinDigits
                    style={{ color: quote.isExpired ? "#f08585" : heroMuted }}
                  >
                    {quote.isExpired
                      ? locale === "ar"
                        ? `انتهت صلاحية العرض في ${formatDateDMY(quote.validUntil)}`
                        : `Expired on ${formatDateDMY(quote.validUntil)}`
                      : locale === "ar"
                        ? `صالح حتى ${formatDateDMY(quote.validUntil)}`
                        : `Valid until ${formatDateDMY(quote.validUntil)}`}
                  </AppText>
                </View>
              ) : null}
            </View>

            {/* Linked Request Card */}
            {quote.request ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => onOpenLinkedRequest?.(quote.request!.id)}
                style={[
                  styles.linkedRequestCard,
                  { flexDirection: rowDirection, backgroundColor: palette.card, borderColor: palette.border },
                ]}
              >
                <View style={[styles.iconTile, { backgroundColor: palette.accentSoft }]}>
                  <AppIcon name="ship" size={18} color={palette.accent} />
                </View>
                <View style={styles.flexOne}>
                  <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                    {locale === "ar" ? "الطلب المرتبط" : "Linked service request"}
                  </AppText>
                  <AppText variant="bodyStrong" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                    {quote.request.trackingNumber}
                  </AppText>
                  {quote.request.subject ? (
                    <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} numberOfLines={1}>
                      {quote.request.subject}
                    </AppText>
                  ) : null}
                </View>
                <AppIcon name={rtl ? "chevron-left" : "chevron-right"} size={17} color={palette.textTertiary} />
              </Pressable>
            ) : null}

            {/* Itemized Service Breakdown (Customer-Safe Fields ONLY!) */}
            <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
              <AppText variant="label" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {locale === "ar"
                  ? `تفصيل البنود (${quote.items.length})`
                  : `Itemized breakdown (${quote.items.length})`}
              </AppText>

              {quote.items.map((item, idx) => (
                <View
                  key={item.id}
                  style={[
                    styles.itemBlock,
                    {
                      borderTopColor: palette.border,
                      borderTopWidth: idx === 0 ? 0 : StyleSheet.hairlineWidth,
                    },
                  ]}
                >
                  <View style={[styles.itemHead, { flexDirection: rowDirection }]}>
                    <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} style={styles.flexOne}>
                      {getServiceName(item.serviceKey, locale)}
                    </AppText>
                    <AppText variant="bodyStrong" tone="accent" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                      {formatCurrencyAmount(item.finalPrice, item.currency, locale)}
                    </AppText>
                  </View>

                  {item.breakdown.length > 0 ? (
                    <View style={styles.subLines}>
                      {item.breakdown.map((b, bIdx) => (
                        <View key={`${item.id}_b_${bIdx}`} style={[styles.subLineRow, { flexDirection: rowDirection }]}>
                          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} style={styles.flexOne}>
                            {b.label}
                          </AppText>
                          <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                            {formatCurrencyAmount(b.amount, item.currency, locale)}
                          </AppText>
                        </View>
                      ))}
                    </View>
                  ) : null}

                  {item.discount > 0 ? (
                    <View style={[styles.subLineRow, { flexDirection: rowDirection }]}>
                      <AppText variant="caption" tone="positive" locale={locale} resolvedTheme={resolvedTheme} style={styles.flexOne}>
                        {locale === "ar" ? "خصم مطبّق" : "Applied discount"}
                      </AppText>
                      <AppText variant="caption" tone="positive" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                        {`-${formatCurrencyAmount(item.discount, item.currency, locale)}`}
                      </AppText>
                    </View>
                  ) : null}

                  {item.note ? (
                    <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
                      {item.note}
                    </AppText>
                  ) : null}
                </View>
              ))}

              {/* Exact Server Total Summary Line */}
              <View style={[styles.grandTotalRow, { flexDirection: rowDirection, borderTopColor: palette.borderStrong }]}>
                <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                  {locale === "ar" ? "الإجمالي النهائي" : "Final total"}
                </AppText>
                <AppText variant="h2" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                  {formatCurrencyAmount(quote.totalAmount, quote.currency, locale)}
                </AppText>
              </View>
            </View>

            {/* Quote Notes */}
            {quote.notes ? (
              <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
                <AppText variant="label" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                  {locale === "ar" ? "ملاحظات وشروط العرض" : "Quote notes & terms"}
                </AppText>
                <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                  {quote.notes}
                </AppText>
              </View>
            ) : null}

            {/* Read-only notice for expired or already-settled quotes */}
            {!quote.canDecide ? (
              <StateBanner
                tone={quote.isExpired ? "warning" : "info"}
                message={
                  quote.isExpired
                    ? locale === "ar"
                      ? "انتهت صلاحية هذا العرض ولا يمكن قبوله أو رفضه. تواصل مع فريق نايل لينك لتحديث التسعير."
                      : "This quote has expired and no longer accepts a decision. Contact NileLink for a refreshed quote."
                    : locale === "ar"
                      ? "تم حسم حالة هذا العرض بالفعل — العرض متاح للمراجعة فقط."
                      : "A decision has already been recorded on this quote — read-only view."
                }
                locale={locale}
                resolvedTheme={resolvedTheme}
              />
            ) : null}
          </>
        )}
      </ScrollView>

      {/* Sticky Decision Footer — ONLY shown when quote is active, valid & undecided! */}
      {quote && quote.canDecide ? (
        <View
          style={[
            styles.footerBar,
            { flexDirection: rowDirection, backgroundColor: palette.surface, borderTopColor: palette.border },
          ]}
        >
          <View style={styles.flexOne}>
            <FigmaActionButton
              label={
                checkingBeforeDecision
                  ? locale === "ar"
                    ? "جارٍ التحقق من السعر..."
                    : "Verifying price..."
                  : locale === "ar"
                    ? "قبول العرض"
                    : "Accept quote"
              }
              variant="primary"
              icon="check-circle"
              loading={checkingBeforeDecision}
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={() => void handleDecisionIntent("accept")}
            />
          </View>
          <Pressable
            accessibilityRole="button"
            disabled={checkingBeforeDecision}
            onPress={() => void handleDecisionIntent("decline")}
            style={[
              styles.declineBtn,
              { backgroundColor: palette.card, borderColor: palette.borderStrong },
            ]}
          >
            <AppText variant="bodyStrong" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
              {locale === "ar" ? "رفض" : "Decline"}
            </AppText>
          </Pressable>
        </View>
      ) : null}

      {/* MOB-021 Official Quote Accept & Decline Bottom Sheets */}
      {quote ? (
        <>
          <QuoteAcceptSheet
            visible={decisionSheet === "accept"}
            quote={quote}
            apiClient={apiClient}
            simulateConflictPreview={simulateConflictPreview}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onCancel={() => setDecisionSheet(null)}
            onRefreshQuoteNeeded={handleRefreshAfterConflict}
            onAccepted={(result) => {
              setDecisionSheet(null)
              setQuote((prev) =>
                prev
                  ? {
                      ...prev,
                      rawStatus: result.quoteStatus,
                      effectiveStatus: result.quoteStatus,
                      canDecide: false,
                    }
                  : prev,
              )
              onAcceptedNavigateToRequest?.(result)
            }}
          />
          <QuoteDeclineSheet
            visible={decisionSheet === "decline"}
            quote={quote}
            apiClient={apiClient}
            simulateConflictPreview={simulateConflictPreview}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onCancel={() => setDecisionSheet(null)}
            onRefreshQuoteNeeded={handleRefreshAfterConflict}
            onDeclined={(result) => {
              setDecisionSheet(null)
              setQuote((prev) =>
                prev
                  ? {
                      ...prev,
                      rawStatus: "rejected",
                      effectiveStatus: "rejected",
                      canDecide: false,
                    }
                  : prev,
              )
              onDeclinedReturnToQuotes?.(result)
            }}
          />
        </>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  headerBar: {
    alignItems: "center",
    gap: 12,
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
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
    paddingBottom: 28,
  },
  heroCard: {
    borderRadius: 20,
    padding: 18,
    gap: 12,
  },
  heroTopRow: {
    alignItems: "center",
    justifyContent: "space-between",
  },
  currencyTag: {
    backgroundColor: "rgba(223, 123, 79, 0.22)",
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
  },
  currencyTagText: {
    color: "#df7b4f",
    fontWeight: "700",
  },
  totalWrap: { gap: 4 },
  validityRow: {
    alignItems: "center",
    gap: 6,
  },
  linkedRequestCard: {
    alignItems: "center",
    gap: 12,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: 14,
  },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  card: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  itemBlock: {
    paddingTop: 12,
    gap: 6,
  },
  itemHead: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  subLines: { gap: 4, paddingTop: 2 },
  subLineRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  grandTotalRow: {
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 12,
    borderTopWidth: 1,
  },
  footerBar: {
    alignItems: "center",
    gap: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 12,
  },
  declineBtn: {
    height: 52,
    paddingHorizontal: 18,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  flexOne: { flex: 1 },
})
