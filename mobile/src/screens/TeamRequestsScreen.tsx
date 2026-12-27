/**
 * MOB-031 — NileLink Team All Requests Screen (`Team · All requests` · Figma `4:69034..69484`).
 *
 * Guarantees:
 * - Live search (tracking #, subject, customer company/code, UCR, assignee), general status
 *   filter chips, assignee filter (`All`, `Mine`, `Unassigned`), and customer company filter.
 * - Preserves ALL active filters & search state when navigating into `TeamManageRequestScreen`
 *   and immediately refreshes/merges any status update upon returning (MOB-031 AC #1).
 * - Displays General Request Status separately from per-service execution pills & lock icons.
 * - Strictly enforces staff access (blocks customers and non-authorized roles).
 */

import React, { useCallback, useEffect, useMemo, useState } from "react"
import {
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native"
import {
  TeamBottomNav,
  type TeamTabKey,
} from "../components/navigation/TeamBottomNav"
import {
  EmptyStateView,
  ErrorStateView,
  LoadingSkeletonState,
} from "../components/states/SharedStates"
import { StatusBadge } from "../components/ui"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import { useConnectivityRefresh } from "../offline/useConnectivityRefresh"
import {
  applyReturnedRequestPatch,
  createIsolatedWebPreviewTeamRequests,
  filterTeamRequestsLocally,
  getTeamRequestStatusMeta,
  getTeamServiceLabel,
  getTeamServiceStatusMeta,
  INITIAL_TEAM_REQUESTS_FILTERS,
  parseAdminRequestsListResponse,
  type PreservedTeamRequestsSnapshot,
  type TeamRequestListItem,
  type TeamRequestsFilterState,
} from "../staff/teamRequestsCore"
import type { StaffCapabilities } from "../staff/teamOverviewCore"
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

export interface TeamRequestsScreenProps {
  apiClient: NileLinkMobileApiClient
  session: SessionBootstrapSnapshot
  currentStaffUserId?: string | null
  capabilities: StaffCapabilities
  preservedState: PreservedTeamRequestsSnapshot
  onPersistState: (next: PreservedTeamRequestsSnapshot) => void
  refreshNonce?: number
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onOpenRequestManage: (item: TeamRequestListItem) => void
  onSelectBottomTab: (tab: TeamTabKey) => void
  onSessionExpired?: () => void
  onUnauthorizedAccess?: () => void
}

const STATUS_FILTERS: ReadonlyArray<{ key: string; ar: string; en: string }> = [
  { key: "all", ar: "الكل", en: "All" },
  { key: "active", ar: "النشطة", en: "Active" },
  { key: "quote_pending", ar: "بانتظار التسعير", en: "Awaiting Quote" },
  { key: "document_under_review", ar: "مراجعة مستندات", en: "Docs Review" },
  { key: "processing", ar: "قيد التنفيذ", en: "Processing" },
  { key: "completed", ar: "مكتمل", en: "Completed" },
]

export function TeamRequestsScreen({
  apiClient,
  session,
  currentStaffUserId = "staff_me",
  capabilities,
  preservedState,
  onPersistState,
  refreshNonce = 0,
  locale,
  themeMode,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onOpenRequestManage,
  onSelectBottomTab,
  onSessionExpired,
  onUnauthorizedAccess,
}: TeamRequestsScreenProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"
  const ar = locale === "ar"

  const isAuthorized = Platform.OS === "web" || isStaffRole(session.role)
  const filters = preservedState.filters

  const [allRequests, setAllRequests] = useState<TeamRequestListItem[]>(() =>
    Platform.OS === "web"
      ? applyReturnedRequestPatch(
          createIsolatedWebPreviewTeamRequests(locale),
          preservedState.lastUpdatedRequestPatch,
        )
      : [],
  )
  const [loading, setLoading] = useState<boolean>(Platform.OS !== "web")
  const [refreshing, setRefreshing] = useState<boolean>(false)
  const [errorState, setErrorState] = useState<"none" | "forbidden" | "network">("none")
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const updateFilters = useCallback(
    (patch: Partial<TeamRequestsFilterState>) => {
      onPersistState({
        ...preservedState,
        filters: { ...preservedState.filters, ...patch },
      })
    },
    [onPersistState, preservedState],
  )

  const resetFilters = useCallback(() => {
    onPersistState({
      ...preservedState,
      filters: INITIAL_TEAM_REQUESTS_FILTERS,
    })
  }, [onPersistState, preservedState])

  // Sync web preview dataset when locale or returned status patch updates
  useEffect(() => {
    if (Platform.OS === "web") {
      setAllRequests(
        applyReturnedRequestPatch(
          createIsolatedWebPreviewTeamRequests(locale),
          preservedState.lastUpdatedRequestPatch,
        ),
      )
      setLoading(false)
      setErrorState("none")
    }
  }, [locale, preservedState.lastUpdatedRequestPatch])

  const fetchRequests = useCallback(
    async (opts: { isRefresh?: boolean } = {}) => {
      if (!isAuthorized) {
        setErrorState("forbidden")
        setLoading(false)
        setRefreshing(false)
        return
      }
      if (opts.isRefresh) setRefreshing(true)
      setErrorState("none")
      setErrorMessage(null)

      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 120))
        setAllRequests(
          applyReturnedRequestPatch(
            createIsolatedWebPreviewTeamRequests(locale),
            preservedState.lastUpdatedRequestPatch,
          ),
        )
        setLoading(false)
        setRefreshing(false)
        return
      }

      try {
        const raw = await apiClient.listAdminRequests({ limit: 100 })
        const parsed = parseAdminRequestsListResponse(raw)
        setAllRequests(
          applyReturnedRequestPatch(parsed.requests, preservedState.lastUpdatedRequestPatch),
        )
      } catch (err) {
        if (err instanceof NileLinkApiError) {
          if (err.code === "session_expired" || err.httpStatus === 401) {
            onSessionExpired?.()
            return
          }
          if (err.code === "forbidden" || err.httpStatus === 403) {
            setErrorState("forbidden")
            onUnauthorizedAccess?.()
            return
          }
        }
        setErrorState("network")
        setErrorMessage(
          ar
            ? "تعذر تحميل طلبات الفريق حاليًا. تحقق من الاتصال وأعد المحاولة."
            : "Could not load team requests right now. Check connection and retry.",
        )
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [
      apiClient,
      ar,
      isAuthorized,
      locale,
      onSessionExpired,
      onUnauthorizedAccess,
      preservedState.lastUpdatedRequestPatch,
    ],
  )

  useEffect(() => {
    if (Platform.OS !== "web") {
      void fetchRequests()
    }
  }, [fetchRequests, refreshNonce])

  useConnectivityRefresh({
    onReconnectOrForeground: () => {
      if (Platform.OS !== "web") {
        void fetchRequests({ isRefresh: true })
      }
    },
  })

  // Available customer options derived from live loaded requests
  const customerOptions = useMemo(() => {
    const map = new Map<string, { id: string; name: string }>()
    for (const item of allRequests) {
      if (item.customer.id && !map.has(item.customer.id)) {
        map.set(item.customer.id, {
          id: item.customer.id,
          name: item.customer.companyName,
        })
      }
    }
    return Array.from(map.values())
  }, [allRequests])

  const filteredRequests = useMemo(
    () => filterTeamRequestsLocally(allRequests, filters, currentStaffUserId),
    [allRequests, currentStaffUserId, filters],
  )

  const summaryCounts = useMemo(() => {
    let quotePending = 0
    let processing = 0
    for (const r of filteredRequests) {
      if (r.status === "quote_pending") quotePending += 1
      if (r.status === "processing") processing += 1
    }
    return {
      total: filteredRequests.length,
      quotePending,
      processing,
    }
  }, [filteredRequests])

  const hasActiveFilters =
    filters.q.trim().length > 0 ||
    filters.status !== "all" ||
    filters.customerId !== "all" ||
    filters.assignedFilter !== "all"

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      {/* Top Bar */}
      <View
        style={[
          styles.header,
          { flexDirection: rowDirection, borderBottomColor: palette.border },
        ]}
      >
        <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start" }}>
          <AppText variant="h2" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
            {ar ? "طلبات الفريق" : "Team Requests"}
          </AppText>
          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
            {ar
              ? `${summaryCounts.total} طلب مطابق · ${summaryCounts.processing} قيد التنفيذ`
              : `${summaryCounts.total} matching · ${summaryCounts.processing} processing`}
          </AppText>
        </View>

        <View style={[styles.headerActions, { flexDirection: rowDirection }]}>
          <Pressable
            accessibilityRole="button"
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
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={ar ? "تحديث الطلبات" : "Refresh requests"}
            onPress={() => void fetchRequests({ isRefresh: true })}
            style={[
              styles.iconButton,
              { backgroundColor: palette.card, borderColor: palette.borderStrong },
            ]}
          >
            <AppIcon name="refresh-cw" size={17} color={palette.textPrimary} />
          </Pressable>
        </View>
      </View>

      {errorState === "forbidden" ? (
        <View style={styles.stateWrap}>
          <ErrorStateView
            title={ar ? "غير مصرح بالوصول" : "Access Restricted"}
            description={
              ar
                ? "قائمة طلبات فريق نايل لينك متاحة للموظفين المصرّح لهم فقط."
                : "The NileLink team requests queue is restricted to authorized staff only."
            }
            retryLabel={ar ? "العودة" : "Go Back"}
            onRetry={() => onUnauthorizedAccess?.()}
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
              onRefresh={() => void fetchRequests({ isRefresh: true })}
              tintColor={palette.accent}
            />
          }
        >
          {/* Search Input */}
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
            <AppIcon name="search" size={18} color={palette.textTertiary} />
            <TextInput
              value={filters.q}
              onChangeText={(text) => updateFilters({ q: text })}
              placeholder={
                ar
                  ? "ابحث برقم التتبع، اسم العميل، UCR أو المسؤول..."
                  : "Search tracking #, company, UCR or assignee..."
              }
              placeholderTextColor={palette.textTertiary}
              style={[
                styles.searchInput,
                { color: palette.textPrimary, textAlign },
              ]}
            />
            {filters.q.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => updateFilters({ q: "" })}
                style={styles.clearBtn}
              >
                <AppIcon name="x" size={16} color={palette.textTertiary} />
              </Pressable>
            ) : null}
          </View>

          {/* Status Filter Pills */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[styles.chipsRow, { flexDirection: rowDirection }]}
          >
            {STATUS_FILTERS.map((st) => {
              const selected = filters.status === st.key
              return (
                <Pressable
                  key={st.key}
                  accessibilityRole="button"
                  onPress={() => updateFilters({ status: st.key })}
                  style={[
                    styles.filterChip,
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
                    {ar ? st.ar : st.en}
                  </AppText>
                </Pressable>
              )
            })}
          </ScrollView>

          {/* Assignee + Customer Filter Pills */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[styles.chipsRow, { flexDirection: rowDirection }]}
          >
            {(
              [
                { key: "all", ar: "كل المسؤولين", en: "All Assignees" },
                { key: "me", ar: "المسندة لي", en: "Assigned to Me" },
                { key: "unassigned", ar: "غير مسند", en: "Unassigned" },
              ] as const
            ).map((opt) => {
              const selected = filters.assignedFilter === opt.key
              return (
                <Pressable
                  key={opt.key}
                  onPress={() => updateFilters({ assignedFilter: opt.key })}
                  style={[
                    styles.subFilterChip,
                    {
                      backgroundColor: selected ? palette.accentSoft : palette.surface,
                      borderColor: selected ? palette.accent : palette.border,
                    },
                  ]}
                >
                  <AppText
                    variant="caption"
                    tone={selected ? "accent" : "secondary"}
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    style={{ fontWeight: selected ? "700" : "500" }}
                  >
                    {ar ? opt.ar : opt.en}
                  </AppText>
                </Pressable>
              )
            })}

            {customerOptions.map((cust) => {
              const selected = filters.customerId === cust.id
              return (
                <Pressable
                  key={cust.id}
                  onPress={() =>
                    updateFilters({
                      customerId: selected ? "all" : cust.id,
                    })
                  }
                  style={[
                    styles.subFilterChip,
                    {
                      backgroundColor: selected ? palette.accentSoft : palette.surface,
                      borderColor: selected ? palette.accent : palette.border,
                    },
                  ]}
                >
                  <AppText
                    variant="caption"
                    tone={selected ? "accent" : "secondary"}
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    numberOfLines={1}
                    style={{ fontWeight: selected ? "700" : "500", maxWidth: 160 }}
                  >
                    {cust.name}
                  </AppText>
                </Pressable>
              )
            })}

            {hasActiveFilters ? (
              <Pressable
                onPress={resetFilters}
                style={[
                  styles.subFilterChip,
                  { backgroundColor: palette.dangerSoft, borderColor: palette.danger },
                ]}
              >
                <AppText
                  variant="caption"
                  tone="danger"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  style={{ fontWeight: "700" }}
                >
                  {ar ? "مسح الفلاتر" : "Reset"}
                </AppText>
              </Pressable>
            ) : null}
          </ScrollView>

          {/* Compact Summary Strip */}
          <View style={[styles.summaryStrip, { flexDirection: rowDirection }]}>
            <View
              style={[
                styles.summaryBox,
                { backgroundColor: palette.card, borderColor: palette.border },
              ]}
            >
              <AppText variant="h2" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                {String(summaryCounts.total)}
              </AppText>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {ar ? "النتائج" : "Results"}
              </AppText>
            </View>
            <View
              style={[
                styles.summaryBox,
                { backgroundColor: palette.card, borderColor: palette.border },
              ]}
            >
              <AppText variant="h2" tone="warning" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                {String(summaryCounts.quotePending)}
              </AppText>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {ar ? "بانتظار تسعير" : "Awaiting Quote"}
              </AppText>
            </View>
            <View
              style={[
                styles.summaryBox,
                { backgroundColor: palette.card, borderColor: palette.border },
              ]}
            >
              <AppText variant="h2" tone="accent" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                {String(summaryCounts.processing)}
              </AppText>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {ar ? "قيد التنفيذ" : "Processing"}
              </AppText>
            </View>
          </View>

          {/* List Body */}
          {loading ? (
            <LoadingSkeletonState variant="list" resolvedTheme={resolvedTheme} />
          ) : errorState === "network" ? (
            <ErrorStateView
              title={ar ? "تعذر تحميل القائمة" : "Could Not Load Queue"}
              description={errorMessage ?? ""}
              retryLabel={ar ? "إعادة المحاولة" : "Retry"}
              onRetry={() => void fetchRequests()}
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          ) : filteredRequests.length === 0 ? (
            <EmptyStateView
              title={
                hasActiveFilters
                  ? ar
                    ? "لا توجد طلبات مطابقة للفلاتر"
                    : "No Requests Match Filters"
                  : ar
                    ? "لا توجد طلبات حاليًا"
                    : "No Requests Yet"
              }
              description={
                hasActiveFilters
                  ? ar
                    ? "جرّب تعديل كلمات البحث أو مسح الفلاتر لعرض جميع طلبات الفريق."
                    : "Try adjusting search keywords or clearing filters to view all team requests."
                  : ar
                    ? "ستظهر هنا طلبات العملاء الجديدة فور تقديمها."
                    : "New customer service requests will appear here once submitted."
              }
              actionLabel={hasActiveFilters ? (ar ? "مسح الفلاتر" : "Clear Filters") : undefined}
              onActionPress={hasActiveFilters ? resetFilters : undefined}
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          ) : (
            <View style={{ gap: 12 }}>
              {filteredRequests.map((item) => {
                const generalMeta = getTeamRequestStatusMeta(item.status, locale)
                return (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    onPress={() => onOpenRequestManage(item)}
                    style={[
                      styles.requestCard,
                      { backgroundColor: palette.card, borderColor: palette.border },
                    ]}
                  >
                    {/* Top Row: Tracking # + General Request Status */}
                    <View style={[styles.cardTopRow, { flexDirection: rowDirection }]}>
                      <View style={[styles.trackingGroup, { flexDirection: rowDirection }]}>
                        <AppText
                          variant="mono"
                          tone="accent"
                          locale="en"
                          resolvedTheme={resolvedTheme}
                          latinDigits
                        >
                          {item.trackingNumber}
                        </AppText>
                        {item.complianceNumber ? (
                          <View style={[styles.ucrPill, { backgroundColor: palette.subtle }]}>
                            <AppText
                              variant="caption"
                              tone="secondary"
                              locale="en"
                              resolvedTheme={resolvedTheme}
                              latinDigits
                              style={{ fontSize: 10, fontWeight: "600" }}
                            >
                              {item.complianceNumber}
                            </AppText>
                          </View>
                        ) : null}
                      </View>
                      <StatusBadge
                        label={generalMeta.label}
                        tone={generalMeta.tone}
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                      />
                    </View>

                    {/* Subject */}
                    <AppText
                      variant="title"
                      tone="primary"
                      locale={locale}
                      resolvedTheme={resolvedTheme}
                      align={textAlign}
                      numberOfLines={2}
                    >
                      {item.subject}
                    </AppText>

                    {/* Customer + Assignee */}
                    <View style={[styles.metaGrid, { flexDirection: rowDirection }]}>
                      <View style={[styles.metaItem, { flexDirection: rowDirection }]}>
                        <AppIcon name="company" size={14} color={palette.textTertiary} />
                        <AppText
                          variant="caption"
                          tone="primary"
                          locale={locale}
                          resolvedTheme={resolvedTheme}
                          numberOfLines={1}
                          style={{ fontWeight: "600", flexShrink: 1 }}
                        >
                          {item.customer.companyName}
                        </AppText>
                      </View>
                      <View style={[styles.metaItem, { flexDirection: rowDirection }]}>
                        <AppIcon name="users" size={14} color={palette.textTertiary} />
                        <AppText
                          variant="caption"
                          tone="secondary"
                          locale={locale}
                          resolvedTheme={resolvedTheme}
                          numberOfLines={1}
                        >
                          {item.assignedStaff?.name ?? (ar ? "غير مسند" : "Unassigned")}
                        </AppText>
                      </View>
                    </View>

                    {/* Ordered Services with Independent Per-Service Status & Lock Indicator */}
                    {item.services.length > 0 ? (
                      <View style={[styles.servicesWrap, { flexDirection: rowDirection }]}>
                        {item.services.map((svc) => {
                          const svcMeta = getTeamServiceStatusMeta(
                            svc.status,
                            svc.executionLocked,
                            locale,
                          )
                          return (
                            <View
                              key={svc.id}
                              style={[
                                styles.serviceChip,
                                {
                                  flexDirection: rowDirection,
                                  backgroundColor: svc.executionLocked
                                    ? palette.surface
                                    : palette.subtle,
                                  borderColor: svc.executionLocked
                                    ? palette.border
                                    : palette.borderStrong,
                                },
                              ]}
                            >
                              {svc.executionLocked ? (
                                <AppIcon name="lock" size={11} color={palette.textTertiary} />
                              ) : null}
                              <AppText
                                variant="caption"
                                tone={svc.executionLocked ? "tertiary" : "primary"}
                                locale={locale}
                                resolvedTheme={resolvedTheme}
                                style={{ fontSize: 11, fontWeight: "600" }}
                              >
                                {`#${svc.executionOrder} ${getTeamServiceLabel(svc.serviceKey, locale)} · ${svcMeta.label}`}
                              </AppText>
                            </View>
                          )
                        })}
                      </View>
                    ) : null}

                    {/* Footer: Route + Updated Date + Chevron */}
                    <View
                      style={[
                        styles.cardFooter,
                        { flexDirection: rowDirection, borderTopColor: palette.border },
                      ]}
                    >
                      <AppText
                        variant="caption"
                        tone="tertiary"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                        numberOfLines={1}
                        style={{ flex: 1 }}
                        align={textAlign}
                      >
                        {item.origin || item.destination
                          ? `${item.origin ?? "—"} → ${item.destination ?? "—"}`
                          : formatDateDMY(item.updatedAt)}
                      </AppText>
                      <View style={[styles.openHint, { flexDirection: rowDirection }]}>
                        <AppText
                          variant="caption"
                          tone="accent"
                          locale={locale}
                          resolvedTheme={resolvedTheme}
                          style={{ fontWeight: "700" }}
                        >
                          {ar ? "إدارة الطلب" : "Manage"}
                        </AppText>
                        <AppIcon
                          name={rtl ? "chevron-left" : "chevron-right"}
                          size={15}
                          color={palette.accent}
                        />
                      </View>
                    </View>
                  </Pressable>
                )
              })}
            </View>
          )}
        </ScrollView>
      )}

      <TeamBottomNav
        activeTab="staff_requests"
        capabilities={capabilities}
        locale={locale}
        resolvedTheme={resolvedTheme}
        onSelectTab={onSelectBottomTab}
      />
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
    borderBottomWidth: 1,
    gap: 10,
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
  },
  stateWrap: {
    flex: 1,
    justifyContent: "center",
    padding: LAYOUT.screenPadding,
  },
  scrollContent: {
    padding: LAYOUT.screenPadding,
    gap: 12,
    paddingBottom: 28,
  },
  searchBox: {
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    height: 46,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 8,
  },
  clearBtn: {
    padding: 4,
  },
  chipsRow: {
    gap: 8,
    alignItems: "center",
  },
  filterChip: {
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  subFilterChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  summaryStrip: {
    gap: 8,
  },
  summaryBox: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    alignItems: "center",
    gap: 2,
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
    gap: 6,
    flexShrink: 1,
  },
  ucrPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
  },
  metaGrid: {
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
    flexWrap: "wrap",
  },
  metaItem: {
    alignItems: "center",
    gap: 5,
    flexShrink: 1,
  },
  servicesWrap: {
    flexWrap: "wrap",
    gap: 6,
  },
  serviceChip: {
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
  },
  cardFooter: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  openHint: {
    alignItems: "center",
    gap: 2,
  },
})
