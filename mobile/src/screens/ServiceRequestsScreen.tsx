/**
 * MOB-017 — Service Requests List, Search & Filters Screen
 * (100% Pixel-Faithful to Official Figma `Service requests` `4:56845..57445`).
 *
 * Guarantees:
 * - Server-side search (`q`), status, operationType, and serviceKey filtering via `GET /api/portal/requests`.
 * - Strict separation between draft filters inside `RequestsFiltersSheet` and applied filters.
 * - `LatestRequestGuard` + `AbortController` prevents slow/older search results from overwriting newer queries.
 * - Preserves applied filters, search query, and `scrollY` offset when opening a request and returning.
 * - Explicitly distinguishes Empty Account (zero company requests -> Create first request CTA)
 *   from No Filter Matches (active filters/search -> Clear filters CTA).
 * - Full Arabic RTL / English LTR, Light / Dark mode, Pull-to-Refresh, and 6-tab `CustomerBottomNav`.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native"
import {
  CustomerBottomNav,
  type CustomerTabKey,
} from "../components/navigation/CustomerBottomNav"
import { FigmaActionButton } from "../components/navigation/StickyActionBar"
import { RequestsFiltersSheet } from "../components/requests/RequestsFiltersSheet"
import {
  EmptyStateView,
  ErrorStateView,
  LoadingSkeletonState,
} from "../components/states/SharedStates"
import { BottomSheet, StatusBadge } from "../components/ui"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import { useConnectivityRefresh } from "../offline/useConnectivityRefresh"
import {
  classifyEmptyRequestsState,
  countActiveFilters,
  createIsolatedWebPreviewRequests,
  DEFAULT_REQUESTS_FILTERS,
  filterRequestsPreviewLocally,
  hasAnyActiveFilterOrSearch,
  LatestRequestGuard,
  parsePortalRequestsResponse,
  type PortalRequestListItem,
  type PreservedRequestsViewSnapshot,
  type ServiceRequestsFilterState,
} from "../portal/serviceRequestsCore"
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

export interface ServiceRequestsScreenProps {
  apiClient: NileLinkMobileApiClient
  preservedState: PreservedRequestsViewSnapshot
  onPersistState: (next: PreservedRequestsViewSnapshot) => void
  initialFiltersSheetOpen?: boolean
  previewEmptyAccount?: boolean
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onSelectBottomTab: (tab: CustomerTabKey) => void
  onOpenNewRequest?: () => void
  onOpenRequestDetail?: (request: PortalRequestListItem) => void
}

function getStatusBadgeMeta(status: string, locale: AppLocale): {
  label: string
  tone: "positive" | "warning" | "danger" | "info" | "neutral"
} {
  const ar = locale === "ar"
  switch (status) {
    case "processing":
      return { label: ar ? "قيد التنفيذ" : "Processing", tone: "info" }
    case "quote_provided":
      return { label: ar ? "عرض سعر جاهز" : "Quote ready", tone: "warning" }
    case "quote_accepted":
      return { label: ar ? "تم اعتماد العرض" : "Quote accepted", tone: "positive" }
    case "document_required":
      return { label: ar ? "مطلوب مستندات" : "Docs required", tone: "warning" }
    case "document_under_review":
      return { label: ar ? "مراجعة المستندات" : "Docs review", tone: "info" }
    case "quote_pending":
      return { label: ar ? "جارٍ التسعير" : "Quoting", tone: "info" }
    case "completed":
      return { label: ar ? "مكتمل" : "Completed", tone: "positive" }
    case "cancelled":
      return { label: ar ? "ملغي" : "Cancelled", tone: "danger" }
    default:
      return { label: ar ? "تم الاستلام" : "Submitted", tone: "neutral" }
  }
}

function getServiceLabel(key: string, locale: AppLocale): string {
  const ar = locale === "ar"
  const map: Record<string, { ar: string; en: string }> = {
    sea_freight: { ar: "شحن بحري", en: "Sea" },
    air_freight: { ar: "شحن جوي", en: "Air" },
    land_freight: { ar: "شحن بري", en: "Land" },
    customs_clearance: { ar: "تخليص جمركي", en: "Customs" },
    warehousing: { ar: "تخزين", en: "Warehousing" },
    inland_transportation: { ar: "نقل داخلي", en: "Inland" },
  }
  return map[key] ? (ar ? map[key]!.ar : map[key]!.en) : key
}

function getOperationLabel(op: string, locale: AppLocale): string | null {
  if (op === "import") return locale === "ar" ? "استيراد" : "Import"
  if (op === "export") return locale === "ar" ? "تصدير" : "Export"
  if (op === "transit") return locale === "ar" ? "ترانزيت" : "Transit"
  return null
}

export function ServiceRequestsScreen({
  apiClient,
  preservedState,
  onPersistState,
  initialFiltersSheetOpen = false,
  previewEmptyAccount = false,
  locale,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onSelectBottomTab,
  onOpenNewRequest,
  onOpenRequestDetail,
}: ServiceRequestsScreenProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"

  const [searchQuery, setSearchQuery] = useState(preservedState.searchQuery)
  const [appliedFilters, setAppliedFilters] = useState<ServiceRequestsFilterState>(
    preservedState.appliedFilters,
  )
  const [filtersOpen, setFiltersOpen] = useState(initialFiltersSheetOpen)
  const [items, setItems] = useState<PortalRequestListItem[]>([])
  const [accountTotal, setAccountTotal] = useState(0)
  const [totalFiltered, setTotalFiltered] = useState(0)
  const [loading, setLoading] = useState(Platform.OS !== "web")
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [detailSheetItem, setDetailSheetItem] = useState<PortalRequestListItem | null>(null)

  const guardRef = useRef(new LatestRequestGuard())
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null)
  const latestScrollYRef = useRef(preservedState.scrollY)
  const restoredScrollRef = useRef(false)

  // Keep parent preserved state synced whenever search/filters change
  useEffect(() => {
    onPersistState({
      searchQuery,
      appliedFilters,
      scrollY: latestScrollYRef.current,
      selectedRequestId: detailSheetItem?.id ?? null,
    })
  }, [appliedFilters, detailSheetItem?.id, onPersistState, searchQuery])

  // Abort any in-flight search on unmount
  useEffect(() => {
    const guard = guardRef.current
    return () => {
      guard.abortAll()
    }
  }, [])

  const runFetch = useCallback(
    async (
      filtersToUse: ServiceRequestsFilterState,
      queryToUse: string,
      opts: { isRefresh?: boolean } = {},
    ) => {
      const { seq, signal } = guardRef.current.begin()
      if (opts.isRefresh) setRefreshing(true)
      setLoadError(null)

      if (Platform.OS === "web") {
        const previewAll = createIsolatedWebPreviewRequests(locale, previewEmptyAccount)
        const result = filterRequestsPreviewLocally(previewAll, filtersToUse, queryToUse)
        if (!guardRef.current.isLatest(seq)) return
        setItems(result.requests)
        setTotalFiltered(result.total)
        setAccountTotal(result.accountTotal)
        setLoading(false)
        setRefreshing(false)
        return
      }

      try {
        const raw = await apiClient.listPortalRequests(
          {
            status: filtersToUse.status,
            operationType: filtersToUse.operationType,
            serviceKey: filtersToUse.serviceKey,
            q: queryToUse,
          },
          signal,
        )
        if (!guardRef.current.isLatest(seq)) return
        const parsed = parsePortalRequestsResponse(raw as unknown as Record<string, unknown>)
        setItems(parsed.requests)
        setTotalFiltered(parsed.total)
        setAccountTotal(parsed.accountTotal)
      } catch (err) {
        if (!guardRef.current.isLatest(seq)) return
        if ((err as { name?: string } | null)?.name === "AbortError") return
        setLoadError(
          err instanceof Error
            ? err.message
            : locale === "ar"
              ? "تعذر تحميل طلبات الخدمة حاليًا."
              : "Could not load service requests right now.",
        )
      } finally {
        if (guardRef.current.isLatest(seq)) {
          setLoading(false)
          setRefreshing(false)
        }
      }
    },
    [apiClient, locale, previewEmptyAccount],
  )

  // Debounced search + immediate filter execution with race-condition guard
  useEffect(() => {
    const delayMs = searchQuery.trim().length > 0 ? 180 : 0
    const timer = setTimeout(() => {
      void runFetch(appliedFilters, searchQuery)
    }, delayMs)
    return () => clearTimeout(timer)
  }, [appliedFilters, runFetch, searchQuery])

  // Restore preserved scrollY ONCE after initial list renders when returning from details
  useEffect(() => {
    if (!loading && !restoredScrollRef.current && preservedState.scrollY > 0) {
      restoredScrollRef.current = true
      setTimeout(() => {
        scrollRef.current?.scrollTo({ y: preservedState.scrollY, animated: false })
      }, 40)
    }
  }, [loading, preservedState.scrollY])

  useConnectivityRefresh({
    onReconnectOrForeground: () => {
      if (Platform.OS !== "web") {
        void runFetch(appliedFilters, searchQuery, { isRefresh: true })
      }
    },
  })

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    latestScrollYRef.current = e.nativeEvent.contentOffset.y
  }

  const handleResetAll = () => {
    setSearchQuery("")
    setAppliedFilters({ ...DEFAULT_REQUESTS_FILTERS })
  }

  const activeFilterCount = countActiveFilters(appliedFilters)
  const hasFiltersOrSearch = hasAnyActiveFilterOrSearch(appliedFilters, searchQuery)
  const emptyKind = classifyEmptyRequestsState({
    itemsCount: items.length,
    accountTotal,
    filters: appliedFilters,
    searchQuery,
  })

  const activeChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; onRemove: () => void }> = []
    if (appliedFilters.status !== "all") {
      chips.push({
        key: "status",
        label:
          appliedFilters.status === "active"
            ? locale === "ar"
              ? "نشط فقط"
              : "Active only"
            : getStatusBadgeMeta(appliedFilters.status, locale).label,
        onRemove: () => setAppliedFilters((prev) => ({ ...prev, status: "all" })),
      })
    }
    if (appliedFilters.operationType !== "all") {
      const opLabel = getOperationLabel(appliedFilters.operationType, locale)
      if (opLabel) {
        chips.push({
          key: "op",
          label: opLabel,
          onRemove: () => setAppliedFilters((prev) => ({ ...prev, operationType: "all" })),
        })
      }
    }
    if (appliedFilters.serviceKey !== "all") {
      chips.push({
        key: "svc",
        label: getServiceLabel(appliedFilters.serviceKey, locale),
        onRemove: () => setAppliedFilters((prev) => ({ ...prev, serviceKey: "all" })),
      })
    }
    return chips
  }, [appliedFilters, locale])

  const quickTabs: Array<{ key: ServiceRequestsFilterState["status"]; ar: string; en: string }> = [
    { key: "all", ar: "الكل", en: "All" },
    { key: "active", ar: "نشط", en: "Active" },
    { key: "quote_provided", ar: "بانتظار قرار", en: "Quotes" },
    { key: "processing", ar: "قيد التنفيذ", en: "In progress" },
    { key: "completed", ar: "مكتمل", en: "Completed" },
  ]

  const handlePressCard = (item: PortalRequestListItem) => {
    onPersistState({
      searchQuery,
      appliedFilters,
      scrollY: latestScrollYRef.current,
      selectedRequestId: item.id,
    })
    if (onOpenRequestDetail) {
      onOpenRequestDetail(item)
      return
    }
    setDetailSheetItem(item)
  }

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      {/* Figma Header */}
      <View
        style={[
          styles.header,
          { flexDirection: rowDirection, borderBottomColor: palette.border },
        ]}
      >
        <View style={styles.flexOne}>
          <View style={[styles.titleRow, { flexDirection: rowDirection }]}>
            <AppText variant="h2" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
              {locale === "ar" ? "طلبات الخدمة" : "Service requests"}
            </AppText>
            <View style={[styles.countPill, { backgroundColor: palette.accentSoft }]}>
              <AppText variant="caption" tone="accent" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                {totalFiltered}
              </AppText>
            </View>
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
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={locale === "ar" ? "طلب جديد" : "New request"}
            onPress={onOpenNewRequest}
            style={[styles.circleBtn, { backgroundColor: palette.accent, borderColor: palette.accent }]}
          >
            <AppIcon name="plus" size={18} color={palette.accentOnFill} />
          </Pressable>
        </View>
      </View>

      {/* Search Bar + Filters Sheet Trigger */}
      <View style={[styles.searchRow, { flexDirection: rowDirection }]}>
        <View
          style={[
            styles.searchBox,
            {
              flexDirection: rowDirection,
              backgroundColor: palette.card,
              borderColor: palette.borderStrong,
            },
          ]}
        >
          <AppIcon name="search" size={17} color={palette.textTertiary} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder={
              locale === "ar"
                ? "ابحث برقم التتبع، الموضوع، أو الميناء..."
                : "Search tracking #, subject, or port..."
            }
            placeholderTextColor={palette.textTertiary}
            returnKeyType="search"
            style={[
              styles.searchInput,
              { color: palette.textPrimary, textAlign },
            ]}
          />
          {searchQuery.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={locale === "ar" ? "مسح البحث" : "Clear search"}
              onPress={() => setSearchQuery("")}
              hitSlop={8}
            >
              <AppIcon name="x" size={16} color={palette.textSecondary} />
            </Pressable>
          ) : null}
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={locale === "ar" ? "تصفية" : "Filters"}
          onPress={() => setFiltersOpen(true)}
          style={[
            styles.filterTrigger,
            {
              backgroundColor: activeFilterCount > 0 ? palette.accentSoft : palette.card,
              borderColor: activeFilterCount > 0 ? palette.accent : palette.borderStrong,
            },
          ]}
        >
          <AppIcon
            name="settings"
            size={18}
            color={activeFilterCount > 0 ? palette.accent : palette.textPrimary}
          />
          {activeFilterCount > 0 ? (
            <View style={[styles.filterBadge, { backgroundColor: palette.accent }]}>
              <AppText variant="caption" locale="en" resolvedTheme={resolvedTheme} latinDigits style={styles.filterBadgeText}>
                {activeFilterCount}
              </AppText>
            </View>
          ) : null}
        </Pressable>
      </View>

      {/* Quick Status Strip */}
      <View style={styles.quickTabsWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.quickTabsRow, { flexDirection: rowDirection }]}
        >
          {quickTabs.map((tab) => {
            const active = appliedFilters.status === tab.key
            return (
              <Pressable
                key={tab.key}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => setAppliedFilters((prev) => ({ ...prev, status: tab.key }))}
                style={[
                  styles.quickChip,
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

      {/* Removable Active Applied Filter Chips */}
      {activeChips.length > 0 ? (
        <View style={[styles.activeChipsBar, { flexDirection: rowDirection }]}>
          {activeChips.map((chip) => (
            <Pressable
              key={chip.key}
              accessibilityRole="button"
              onPress={chip.onRemove}
              style={[
                styles.appliedChip,
                {
                  flexDirection: rowDirection,
                  backgroundColor: palette.accentSoft,
                  borderColor: palette.accent,
                },
              ]}
            >
              <AppText variant="caption" tone="accent" locale={locale} resolvedTheme={resolvedTheme}>
                {chip.label}
              </AppText>
              <AppIcon name="x" size={13} color={palette.accent} />
            </Pressable>
          ))}
          <Pressable
            accessibilityRole="button"
            onPress={handleResetAll}
            style={styles.clearAllLink}
          >
            <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
              {locale === "ar" ? "مسح الكل" : "Clear all"}
            </AppText>
          </Pressable>
        </View>
      ) : null}

      {/* Requests List */}
      <ScrollView
        ref={scrollRef}
        style={styles.root}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        onScroll={handleScroll}
        scrollEventThrottle={100}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void runFetch(appliedFilters, searchQuery, { isRefresh: true })}
            tintColor={palette.accent}
          />
        }
      >
        {loading ? (
          <LoadingSkeletonState resolvedTheme={resolvedTheme} variant="list" rows={4} />
        ) : loadError ? (
          <ErrorStateView
            title={locale === "ar" ? "تعذر تحميل الطلبات" : "Could not load requests"}
            description={loadError}
            retryLabel={locale === "ar" ? "إعادة المحاولة" : "Retry"}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onRetry={() => void runFetch(appliedFilters, searchQuery, { isRefresh: true })}
          />
        ) : emptyKind === "empty_account" ? (
          <EmptyStateView
            title={locale === "ar" ? "لا توجد طلبات خدمة بعد" : "No service requests yet"}
            description={
              locale === "ar"
                ? "ابدأ بإنشاء أول طلب شحن أو تخليص جمركي لشركتك وتابع كل مرحلة من هنا."
                : "Create your company's first freight or customs request and track every milestone live here."
            }
            actionLabel={locale === "ar" ? "إنشاء أول طلب خدمة" : "Create first request"}
            onActionPress={onOpenNewRequest}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        ) : emptyKind === "no_filter_matches" ? (
          <EmptyStateView
            title={
              locale === "ar"
                ? "لا توجد طلبات مطابقة للتصفية"
                : "No matching service requests"
            }
            description={
              locale === "ar"
                ? "جرّب تعديل كلمات البحث أو إعادة ضبط الفلاتر لعرض جميع طلبات شركتك."
                : "Try adjusting your search query or resetting active filters to view all company requests."
            }
            actionLabel={
              hasFiltersOrSearch
                ? locale === "ar"
                  ? "مسح الفلاتر والبحث"
                  : "Reset filters & search"
                : undefined
            }
            onActionPress={hasFiltersOrSearch ? handleResetAll : undefined}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        ) : (
          items.map((item) => {
            const badge = getStatusBadgeMeta(item.status, locale)
            const opLabel = getOperationLabel(item.operationType, locale)
            return (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                onPress={() => handlePressCard(item)}
                style={[
                  styles.requestCard,
                  { backgroundColor: palette.card, borderColor: palette.border },
                ]}
              >
                {/* Top row: Tracking number + Status badge */}
                <View style={[styles.cardTopRow, { flexDirection: rowDirection }]}>
                  <View style={[styles.trackingGroup, { flexDirection: rowDirection }]}>
                    <AppText
                      variant="bodyStrong"
                      tone="primary"
                      locale="en"
                      resolvedTheme={resolvedTheme}
                      latinDigits
                    >
                      {item.trackingNumber}
                    </AppText>
                    {opLabel ? (
                      <View style={[styles.opTag, { backgroundColor: palette.surface }]}>
                        <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                          {opLabel}
                        </AppText>
                      </View>
                    ) : null}
                  </View>
                  <StatusBadge
                    label={badge.label}
                    tone={badge.tone}
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                  />
                </View>

                {/* Subject */}
                <AppText
                  variant="bodyStrong"
                  tone="primary"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  numberOfLines={2}
                >
                  {item.subject}
                </AppText>

                {/* Route line (origin -> destination) */}
                {item.origin || item.destination ? (
                  <View style={[styles.routeRow, { flexDirection: rowDirection }]}>
                    <AppIcon name="map-pin" size={14} color={palette.accent} />
                    <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} numberOfLines={1}>
                      {item.origin ?? "—"}
                    </AppText>
                    <AppIcon
                      name={rtl ? "arrow-left" : "arrow-right"}
                      size={13}
                      color={palette.textTertiary}
                    />
                    <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} numberOfLines={1}>
                      {item.destination ?? "—"}
                    </AppText>
                  </View>
                ) : null}

                {/* Service pills */}
                {item.serviceKeys.length > 0 ? (
                  <View style={[styles.servicesRow, { flexDirection: rowDirection }]}>
                    {item.serviceKeys.slice(0, 3).map((sk) => (
                      <View
                        key={sk}
                        style={[
                          styles.servicePill,
                          { backgroundColor: palette.surface, borderColor: palette.border },
                        ]}
                      >
                        <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                          {getServiceLabel(sk, locale)}
                        </AppText>
                      </View>
                    ))}
                  </View>
                ) : null}

                {/* Progress bar + footer stage & date */}
                <View style={[styles.progressTrack, { backgroundColor: palette.muted }]}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        backgroundColor:
                          item.status === "cancelled"
                            ? palette.danger
                            : item.status === "completed"
                              ? palette.positive
                              : palette.accent,
                        width: `${item.progressPercent}%`,
                      },
                    ]}
                  />
                </View>

                <View style={[styles.cardFooter, { flexDirection: rowDirection }]}>
                  <AppText
                    variant="caption"
                    tone="secondary"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    numberOfLines={1}
                    style={styles.flexOne}
                  >
                    {locale === "ar"
                      ? item.currentStageAr ?? badge.label
                      : item.currentStageEn ?? badge.label}
                  </AppText>
                  <AppText
                    variant="caption"
                    tone="tertiary"
                    locale="en"
                    resolvedTheme={resolvedTheme}
                    latinDigits
                  >
                    {formatDateDMY(item.createdAt)}
                  </AppText>
                </View>
              </Pressable>
            )
          })
        )}
      </ScrollView>

      {/* Persistent 6-tab Customer Bottom Navigation */}
      <CustomerBottomNav
        activeTab="portal_requests"
        locale={locale}
        resolvedTheme={resolvedTheme}
        onSelectTab={onSelectBottomTab}
      />

      {/* Official Figma Requests · Filters (sheet) */}
      <RequestsFiltersSheet
        visible={filtersOpen}
        appliedFilters={appliedFilters}
        locale={locale}
        resolvedTheme={resolvedTheme}
        onApply={(next) => {
          setAppliedFilters(next)
          setFiltersOpen(false)
        }}
        onCancel={() => setFiltersOpen(false)}
      />

      {/* Request Detail Handoff Sheet (replaced by full MOB-018 screen next task!) */}
      <BottomSheet
        visible={detailSheetItem !== null}
        title={detailSheetItem ? detailSheetItem.trackingNumber : ""}
        onClose={() => setDetailSheetItem(null)}
        locale={locale}
        resolvedTheme={resolvedTheme}
      >
        {detailSheetItem ? (
          <View style={styles.detailSheetBody}>
            <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
              {detailSheetItem.subject}
            </AppText>
            <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
              {locale === "ar"
                ? detailSheetItem.currentStageAr ?? ""
                : detailSheetItem.currentStageEn ?? ""}
            </AppText>
            <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
              {locale === "ar"
                ? "شاشة تفاصيل وتتبع الطلب الكاملة مع المراحل والعروض والفواتير ستُربط مباشرة هنا في MOB-018 مع الحفاظ التام على الفلاتر وموضع التمرير عند الرجوع."
                : "Full request tracking details (milestones, quotes & invoices) connect directly here in MOB-018 while preserving your filters & scroll position on return."}
            </AppText>
            <FigmaActionButton
              label={locale === "ar" ? "رجوع للقائمة" : "Back to list"}
              variant="primary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={() => setDetailSheetItem(null)}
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
  header: {
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  titleRow: {
    alignItems: "center",
    gap: 8,
  },
  countPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
  },
  headerControls: {
    alignItems: "center",
    gap: 8,
  },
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
  searchRow: {
    alignItems: "center",
    gap: 10,
    paddingHorizontal: LAYOUT.screenPadding,
    paddingTop: 12,
    paddingBottom: 8,
  },
  searchBox: {
    flex: 1,
    height: 46,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    paddingHorizontal: 12,
    alignItems: "center",
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  filterTrigger: {
    width: 46,
    height: 46,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  filterBadge: {
    position: "absolute",
    top: -5,
    right: -5,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  filterBadgeText: {
    color: "#ffffff",
    fontSize: 10,
    lineHeight: 12,
    fontWeight: "700",
  },
  quickTabsWrap: {
    paddingBottom: 8,
  },
  quickTabsRow: {
    paddingHorizontal: LAYOUT.screenPadding,
    gap: 8,
  },
  quickChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  activeChipsBar: {
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: LAYOUT.screenPadding,
    paddingBottom: 8,
  },
  appliedChip: {
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  clearAllLink: {
    paddingHorizontal: 4,
    paddingVertical: 4,
  },
  listContent: {
    padding: LAYOUT.screenPadding,
    gap: 12,
    paddingBottom: 24,
  },
  requestCard: {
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
  trackingGroup: {
    alignItems: "center",
    gap: 8,
    flexShrink: 1,
  },
  opTag: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
  },
  routeRow: {
    alignItems: "center",
    gap: 6,
  },
  servicesRow: {
    flexWrap: "wrap",
    gap: 6,
  },
  servicePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.sm,
    borderWidth: StyleSheet.hairlineWidth,
  },
  progressTrack: {
    height: 5,
    borderRadius: RADIUS.pill,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: RADIUS.pill,
  },
  cardFooter: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  flexOne: {
    flex: 1,
  },
  detailSheetBody: {
    gap: 12,
  },
})
