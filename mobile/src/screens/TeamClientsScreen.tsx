/**
 * MOB-034 — NileLink Team Clients Directory (`Team · Clients` · Figma `4:71331..71733`).
 *
 * Guarantees:
 * - Disambiguates similarly named companies via unique `customerCode`, `commercialRegisterNumber`,
 *   and city so staff always select the exact intended company (MOB-034 AC #1).
 * - Debounced search (`ClientDirectorySearchController`) aborts superseded in-flight queries,
 *   drops late out-of-order responses, and IMMEDIATELY clears prior company results on error
 *   so a search failure NEVER shows stale data from another company (MOB-034 AC #2).
 * - Company context sheet strictly separates Company Office Contact info from Primary Admin
 *   and Sub-Accounts without ever mixing phone numbers.
 * - Direct action opens `TeamRequestsScreen` pre-filtered strictly to the selected `customerId`.
 * - Strictly blocked for customer roles (`403` on server + client RBAC guard).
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
import { BottomSheet, StateBanner, StatusBadge } from "../components/ui"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import {
  buildCompanyDisambiguator,
  ClientDirectorySearchController,
  createIsolatedWebPreviewClientDetail,
  createIsolatedWebPreviewClients,
  getClientStatusMeta,
  parseAdminCustomerDetailResponse,
  parseAdminCustomersResponse,
  type ClientSearchState,
  type TeamClientDetailBundle,
  type TeamClientSummary,
} from "../staff/teamClientsCore"
import type { StaffCapabilities } from "../staff/teamOverviewCore"
import { isStaffRole, type SessionBootstrapSnapshot } from "../navigation/routingCore"
import { isRtlLocale, type AppLocale } from "../i18n/translations"
import type { NileLinkMobileApiClient } from "../services/apiClient"
import { NileLinkApiError } from "../services/apiContract"
import { formatCurrencyAmount } from "../theme/formatting"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  type ResolvedTheme,
  type ThemeMode,
} from "../theme/tokens"

export type TeamClientsPreviewSim = "normal" | "search_error"

export interface TeamClientsScreenProps {
  apiClient: NileLinkMobileApiClient
  session: SessionBootstrapSnapshot
  capabilities: StaffCapabilities
  initialQuery?: string
  previewSim?: TeamClientsPreviewSim
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onOpenCompanyRequests: (company: TeamClientSummary) => void
  onOpenPrepareQuote?: (company: TeamClientSummary) => void
  onSelectBottomTab: (tab: TeamTabKey) => void
  onSessionExpired?: () => void
  onUnauthorizedAccess?: () => void
}

const STATUS_FILTERS: ReadonlyArray<{ key: string; ar: string; en: string }> = [
  { key: "all", ar: "الكل", en: "All" },
  { key: "active", ar: "نشط", en: "Active" },
  { key: "warning", ar: "تحذير", en: "Warning" },
  { key: "under_review", ar: "قيد المراجعة", en: "Under Review" },
  { key: "inactive", ar: "موقوف", en: "Inactive" },
]

export function TeamClientsScreen({
  apiClient,
  session,
  capabilities,
  initialQuery = "",
  previewSim = "normal",
  locale,
  themeMode,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onOpenCompanyRequests,
  onOpenPrepareQuote,
  onSelectBottomTab,
  onSessionExpired,
  onUnauthorizedAccess,
}: TeamClientsScreenProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"
  const ar = locale === "ar"

  const isAuthorized =
    (Platform.OS === "web" || isStaffRole(session.role)) &&
    (capabilities.canManageCustomers ||
      capabilities.canReviewDocuments ||
      capabilities.canViewFinancials ||
      capabilities.canViewRequests)

  const searchControllerRef = useRef<ClientDirectorySearchController>(
    new ClientDirectorySearchController(),
  )
  const [queryText, setQueryText] = useState<string>(initialQuery)
  const [statusFilter, setStatusFilter] = useState<string>("all")
  const [webSimError, setWebSimError] = useState<boolean>(previewSim === "search_error")
  const [forbidden, setForbidden] = useState<boolean>(!isAuthorized)
  const [refreshing, setRefreshing] = useState<boolean>(false)
  const [searchState, setSearchState] = useState<ClientSearchState>(() => {
    if (Platform.OS === "web") {
      if (previewSim === "search_error") {
        return {
          status: "error",
          query: initialQuery,
          results: [],
          errorMessage: ar
            ? "تعذر البحث في دليل العملاء — تم مسح النتائج السابقة لمنع أي خلط بين الشركات."
            : "Client search failed — previous results were cleared to prevent mixing companies.",
        }
      }
      return {
        status: "ready",
        query: initialQuery,
        results: createIsolatedWebPreviewClients(locale),
        errorMessage: null,
      }
    }
    return { status: "loading", query: initialQuery, results: [], errorMessage: null }
  })

  // Selected company detail sheet
  const [selectedSummary, setSelectedSummary] = useState<TeamClientSummary | null>(null)
  const [detailBundle, setDetailBundle] = useState<TeamClientDetailBundle | null>(null)
  const [detailLoading, setDetailLoading] = useState<boolean>(false)
  const [detailError, setDetailError] = useState<string | null>(null)

  const executeDirectoryFetch = useCallback(
    async (q: string, st: string, opts?: { isRefresh?: boolean }) => {
      if (!isAuthorized) {
        setForbidden(true)
        return
      }
      if (opts?.isRefresh) setRefreshing(true)

      await searchControllerRef.current.runSearch({
        query: q,
        onStateChange: (next) => setSearchState(next),
        fetcher: async (term, signal) => {
          if (Platform.OS === "web") {
            await new Promise((r) => setTimeout(r, 120))
            if (webSimError) {
              throw new Error(
                ar
                  ? "فشل البحث في دليل العملاء — لم تُعرض نتائج أي شركة سابقة."
                  : "Client directory search failed — prior company results cleared.",
              )
            }
            const base = createIsolatedWebPreviewClients(locale)
            const lower = term.trim().toLowerCase()
            return base.filter((c) => {
              if (st !== "all" && c.accountStatus !== st) return false
              if (!lower) return true
              return [
                c.companyName,
                c.customerCode,
                c.commercialRegisterNumber,
                c.taxCardNumber,
                c.contactEmail,
                c.contactPhone,
                c.city,
              ]
                .filter(Boolean)
                .join(" ")
                .toLowerCase()
                .includes(lower)
            })
          }

          try {
            const trimmed = term.trim()
            if (trimmed && st === "all") {
              const raw = await apiClient.searchAdminCustomers(trimmed, signal)
              return parseAdminCustomersResponse(raw)
            }
            const raw = await apiClient.listAdminCustomers(
              { search: trimmed || undefined, status: st },
              signal,
            )
            return parseAdminCustomersResponse(raw)
          } catch (err) {
            if (err instanceof NileLinkApiError) {
              if (err.code === "session_expired" || err.httpStatus === 401) {
                onSessionExpired?.()
              } else if (err.code === "forbidden" || err.httpStatus === 403) {
                setForbidden(true)
                onUnauthorizedAccess?.()
              }
            }
            throw new Error(
              ar
                ? "تعذر البحث في دليل العملاء. تحقق من الاتصال وأعد المحاولة."
                : "Could not search client directory. Check connection and retry.",
            )
          }
        },
      })

      setRefreshing(false)
    },
    [apiClient, ar, isAuthorized, locale, onSessionExpired, onUnauthorizedAccess, webSimError],
  )

  // Debounced search effect (260ms) — automatically cancels superseded in-flight queries!
  useEffect(() => {
    if (!isAuthorized) {
      setForbidden(true)
      return
    }
    setForbidden(false)
    const timer = setTimeout(() => {
      void executeDirectoryFetch(queryText, statusFilter)
    }, 260)
    return () => {
      clearTimeout(timer)
    }
  }, [executeDirectoryFetch, isAuthorized, queryText, statusFilter])

  useEffect(() => {
    return () => {
      searchControllerRef.current.cancel()
    }
  }, [])

  const openClientContext = async (summary: TeamClientSummary) => {
    setSelectedSummary(summary)
    setDetailBundle(null)
    setDetailError(null)
    setDetailLoading(true)

    if (Platform.OS === "web") {
      await new Promise((r) => setTimeout(r, 100))
      setDetailBundle(createIsolatedWebPreviewClientDetail(summary.id, locale, capabilities))
      setDetailLoading(false)
      return
    }

    try {
      const raw = await apiClient.getAdminCustomerDetail(summary.id)
      const parsed = parseAdminCustomerDetailResponse(raw, capabilities)
      if (!parsed) throw new Error("Invalid customer payload")
      setDetailBundle(parsed)
    } catch {
      setDetailError(
        ar
          ? "تعذر تحميل ملف هذه الشركة حاليًا."
          : "Could not load this company profile right now.",
      )
    } finally {
      setDetailLoading(false)
    }
  }

  const displayedResults = useMemo(() => {
    // Strictly never render stale results when status === "error"
    if (searchState.status === "error") return []
    return searchState.results
  }, [searchState.results, searchState.status])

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
            {ar ? "دليل العملاء" : "Clients Directory"}
          </AppText>
          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
            {searchState.status === "ready"
              ? ar
                ? `${displayedResults.length} شركة مطابقة`
                : `${displayedResults.length} matching companies`
              : ar
                ? "اختر الشركة الصحيحة قبل فتح طلباتها"
                : "Verify company code before opening requests"}
          </AppText>
        </View>

        <View style={[styles.headerActions, { flexDirection: rowDirection }]}>
          <Pressable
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
        </View>
      </View>

      {forbidden ? (
        <View style={styles.stateWrap}>
          <ErrorStateView
            title={ar ? "غير مصرح بالوصول" : "Access Restricted"}
            description={
              ar
                ? "دليل عملاء نايل لينك متاح لموظفي الشركة المصرّح لهم فقط ولا يُتاح لحسابات العملاء."
                : "The NileLink clients directory is restricted to authorized staff only."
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
              onRefresh={() => void executeDirectoryFetch(queryText, statusFilter, { isRefresh: true })}
              tintColor={palette.accent}
            />
          }
        >
          {/* Debounced Search Input */}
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
              value={queryText}
              onChangeText={(txt) => {
                setWebSimError(false)
                setQueryText(txt)
              }}
              placeholder={
                ar
                  ? "ابحث باسم الشركة، كود العميل (NL-C)، السجل التجاري..."
                  : "Search company name, client code (NL-C), CR #..."
              }
              placeholderTextColor={palette.textTertiary}
              style={[styles.searchInput, { color: palette.textPrimary, textAlign }]}
            />
            {queryText.length > 0 ? (
              <Pressable
                onPress={() => {
                  setWebSimError(false)
                  setQueryText("")
                }}
              >
                <AppIcon name="x" size={16} color={palette.textTertiary} />
              </Pressable>
            ) : null}
          </View>

          {/* Status Filters */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[styles.chipsRow, { flexDirection: rowDirection }]}
          >
            {STATUS_FILTERS.map((st) => {
              const selected = statusFilter === st.key
              return (
                <Pressable
                  key={st.key}
                  onPress={() => {
                    setWebSimError(false)
                    setStatusFilter(st.key)
                  }}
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

            {Platform.OS === "web" ? (
              <Pressable
                onPress={() => setWebSimError((v) => !v)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: webSimError ? palette.dangerSoft : palette.surface,
                    borderColor: webSimError ? palette.danger : palette.border,
                  },
                ]}
              >
                <AppText
                  variant="caption"
                  tone={webSimError ? "danger" : "secondary"}
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  style={{ fontWeight: "700" }}
                >
                  {ar ? "محاكاة خطأ بحث" : "Sim Search Error"}
                </AppText>
              </Pressable>
            ) : null}
          </ScrollView>

          {/* Search Body */}
          {searchState.status === "loading" ? (
            <LoadingSkeletonState variant="list" resolvedTheme={resolvedTheme} />
          ) : searchState.status === "error" ? (
            <ErrorStateView
              title={ar ? "تعذر إتمام البحث" : "Search Failed"}
              description={
                searchState.errorMessage ||
                (ar
                  ? "تم إخفاء نتائج البحث السابقة لضمان عدم فتح شركة خاطئة."
                  : "Previous results were cleared so you never select the wrong company.")
              }
              retryLabel={ar ? "إعادة المحاولة" : "Retry"}
              onRetry={() => {
                setWebSimError(false)
                void executeDirectoryFetch(queryText, statusFilter)
              }}
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          ) : displayedResults.length === 0 ? (
            <EmptyStateView
              title={ar ? "لا توجد شركات مطابقة" : "No Matching Companies"}
              description={
                ar
                  ? "تحقق من اسم الشركة أو كود العميل أو رقم السجل التجاري."
                  : "Check the company name, customer code, or commercial register number."
              }
              actionLabel={
                queryText || statusFilter !== "all"
                  ? ar
                    ? "عرض كل الشركات"
                    : "Show All Companies"
                  : undefined
              }
              onActionPress={
                queryText || statusFilter !== "all"
                  ? () => {
                      setQueryText("")
                      setStatusFilter("all")
                    }
                  : undefined
              }
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          ) : (
            <View style={{ gap: 12 }}>
              {displayedResults.map((client) => {
                const stMeta = getClientStatusMeta(client.accountStatus, locale)
                return (
                  <Pressable
                    key={client.id}
                    accessibilityRole="button"
                    onPress={() => void openClientContext(client)}
                    style={[
                      styles.clientCard,
                      { backgroundColor: palette.card, borderColor: palette.border },
                    ]}
                  >
                    {/* Top Row: Unique Customer Code + Status Badge */}
                    <View style={[styles.cardTopRow, { flexDirection: rowDirection }]}>
                      <View style={[styles.codePill, { backgroundColor: palette.accentSoft }]}>
                        <AppText
                          variant="mono"
                          tone="accent"
                          locale="en"
                          resolvedTheme={resolvedTheme}
                          latinDigits
                          style={{ fontSize: 12 }}
                        >
                          {client.customerCode}
                        </AppText>
                      </View>
                      <StatusBadge
                        label={stMeta.label}
                        tone={stMeta.tone}
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                      />
                    </View>

                    {/* Company Name + Disambiguator (CR # + City) */}
                    <View style={{ gap: 3 }}>
                      <AppText
                        variant="title"
                        tone="primary"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                        align={textAlign}
                      >
                        {client.companyName}
                      </AppText>
                      <AppText
                        variant="caption"
                        tone="secondary"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                        align={textAlign}
                        style={{ fontWeight: "600" }}
                      >
                        {buildCompanyDisambiguator(client)}
                      </AppText>
                    </View>

                    {/* Company Contact (strictly Company phone/email) + Sub-accounts count */}
                    <View style={[styles.metaRow, { flexDirection: rowDirection }]}>
                      <AppText
                        variant="caption"
                        tone="tertiary"
                        locale="en"
                        resolvedTheme={resolvedTheme}
                        latinDigits
                        numberOfLines={1}
                        style={{ flex: 1 }}
                        align={textAlign}
                      >
                        {client.contactPhone || client.contactEmail || "—"}
                      </AppText>
                      <AppText
                        variant="caption"
                        tone="secondary"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                      >
                        {ar
                          ? `${client.subAccountsCount} حساب فرعي · ${client.totalDocs} وثيقة`
                          : `${client.subAccountsCount} sub-acct · ${client.totalDocs} docs`}
                      </AppText>
                    </View>

                    {/* Quick Direct Actions for THIS exact company */}
                    <View
                      style={[
                        styles.cardFooter,
                        { flexDirection: rowDirection, borderTopColor: palette.border },
                      ]}
                    >
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => onOpenCompanyRequests(client)}
                        style={[
                          styles.inlineActionBtn,
                          { backgroundColor: palette.accentSoft },
                        ]}
                      >
                        <AppIcon name="send" size={14} color={palette.accent} />
                        <AppText
                          variant="caption"
                          tone="accent"
                          locale={locale}
                          resolvedTheme={resolvedTheme}
                          style={{ fontWeight: "700" }}
                        >
                          {ar ? "طلبات الشركة" : "Company Requests"}
                        </AppText>
                      </Pressable>

                      <View style={[styles.openHint, { flexDirection: rowDirection }]}>
                        <AppText
                          variant="caption"
                          tone="secondary"
                          locale={locale}
                          resolvedTheme={resolvedTheme}
                          style={{ fontWeight: "600" }}
                        >
                          {ar ? "ملف الشركة" : "Profile"}
                        </AppText>
                        <AppIcon
                          name={rtl ? "chevron-left" : "chevron-right"}
                          size={15}
                          color={palette.textTertiary}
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
        activeTab="staff_customers"
        capabilities={capabilities}
        locale={locale}
        resolvedTheme={resolvedTheme}
        onSelectTab={onSelectBottomTab}
      />

      {/* Company Context Detail BottomSheet (strict separation of Company vs Primary Admin vs Sub-Accounts) */}
      <BottomSheet
        visible={selectedSummary !== null}
        title={selectedSummary?.companyName ?? ""}
        subtitle={selectedSummary ? buildCompanyDisambiguator(selectedSummary) : undefined}
        onClose={() => {
          setSelectedSummary(null)
          setDetailBundle(null)
          setDetailError(null)
        }}
        locale={locale}
        resolvedTheme={resolvedTheme}
        footer={
          selectedSummary ? (
            <View style={[styles.sheetFooterRow, { flexDirection: rowDirection }]}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  const chosen = selectedSummary
                  setSelectedSummary(null)
                  onOpenCompanyRequests(chosen)
                }}
                style={[styles.sheetPrimaryBtn, { backgroundColor: palette.accent }]}
              >
                <AppIcon name="send" size={16} color="#ffffff" />
                <AppText variant="bodyStrong" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff" }}>
                  {ar ? "فتح طلبات هذه الشركة فقط" : "Open Company Requests"}
                </AppText>
              </Pressable>
              {onOpenPrepareQuote && !capabilities.readOnly ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    const chosen = selectedSummary
                    setSelectedSummary(null)
                    onOpenPrepareQuote(chosen)
                  }}
                  style={[
                    styles.sheetSecondaryBtn,
                    { backgroundColor: palette.surface, borderColor: palette.borderStrong },
                  ]}
                >
                  <AppIcon name="quotes" size={16} color={palette.accent} />
                </Pressable>
              ) : null}
            </View>
          ) : null
        }
      >
        {detailLoading ? (
          <LoadingSkeletonState variant="list" resolvedTheme={resolvedTheme} rows={2} />
        ) : detailError ? (
          <StateBanner
            tone="danger"
            message={detailError}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        ) : detailBundle ? (
          <View style={{ gap: 14 }}>
            {/* Official Company Contact Info (strictly separated from user sub-accounts!) */}
            <View
              style={[
                styles.sectionBox,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign} style={{ fontWeight: "700" }}>
                {ar ? "بيانات تواصل الشركة الرسمية" : "OFFICIAL COMPANY CONTACTS"}
              </AppText>
              <AppText variant="body" tone="primary" locale="en" resolvedTheme={resolvedTheme} align={textAlign} latinDigits>
                {`${ar ? "هاتف الشركة:" : "Company Phone:"} ${detailBundle.customer.contactPhone ?? "—"}`}
              </AppText>
              <AppText variant="body" tone="primary" locale="en" resolvedTheme={resolvedTheme} align={textAlign}>
                {`${ar ? "بريد الشركة:" : "Company Email:"} ${detailBundle.customer.contactEmail ?? "—"}`}
              </AppText>
              {detailBundle.customer.taxCardNumber ? (
                <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme} align={textAlign} latinDigits>
                  {`${ar ? "البطاقة الضريبية:" : "Tax Card:"} ${detailBundle.customer.taxCardNumber}`}
                </AppText>
              ) : null}
            </View>

            {/* Primary Admins */}
            {detailBundle.primaryAdmins.length > 0 ? (
              <View style={{ gap: 6 }}>
                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign} style={{ fontWeight: "700" }}>
                  {ar ? "صاحب الحساب الرئيسي (مدير الشركة)" : "PRIMARY ACCOUNT ADMIN"}
                </AppText>
                {detailBundle.primaryAdmins.map((member) => (
                  <View
                    key={member.id}
                    style={[
                      styles.memberBox,
                      { backgroundColor: palette.card, borderColor: palette.border },
                    ]}
                  >
                    <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                      {member.name}
                    </AppText>
                    <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme} align={textAlign} latinDigits>
                      {`${member.email} · ${member.phone ?? (ar ? "بدون هاتف شخصي" : "No personal phone")}`}
                    </AppText>
                  </View>
                ))}
              </View>
            ) : null}

            {/* Sub-Accounts (strictly separated, NEVER showing company phone!) */}
            <View style={{ gap: 6 }}>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign} style={{ fontWeight: "700" }}>
                {ar
                  ? `الحسابات الفرعية (${detailBundle.subAccounts.length})`
                  : `SUB-ACCOUNTS (${detailBundle.subAccounts.length})`}
              </AppText>
              {detailBundle.subAccounts.length === 0 ? (
                <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                  {ar ? "لا توجد حسابات فرعية مسجلة لهذه الشركة." : "No sub-accounts registered for this company."}
                </AppText>
              ) : (
                detailBundle.subAccounts.map((sub) => (
                  <View
                    key={sub.id}
                    style={[
                      styles.memberBox,
                      { backgroundColor: palette.card, borderColor: palette.border },
                    ]}
                  >
                    <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                      {`${sub.name}${sub.jobTitle ? ` · ${sub.jobTitle}` : ""}`}
                    </AppText>
                    <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme} align={textAlign} latinDigits>
                      {`${sub.email} · ${sub.phone ?? (ar ? "هاتف شخصي غير مضاف" : "Personal phone not set")}`}
                    </AppText>
                  </View>
                ))
              )}
            </View>

            {/* Recent Invoices — strictly visible ONLY when canViewFinancials === true! */}
            {detailBundle.recentInvoices.length > 0 && capabilities.canViewFinancials ? (
              <View style={{ gap: 6 }}>
                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign} style={{ fontWeight: "700" }}>
                  {ar ? "أحدث الفواتير (للمخولين ماليًا)" : "RECENT INVOICES (FINANCE ACCESS)"}
                </AppText>
                {detailBundle.recentInvoices.slice(0, 3).map((inv) => (
                  <View
                    key={inv.id}
                    style={[
                      styles.invoiceRow,
                      {
                        flexDirection: rowDirection,
                        backgroundColor: palette.card,
                        borderColor: palette.border,
                      },
                    ]}
                  >
                    <AppText variant="mono" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                      {inv.invoiceNumber}
                    </AppText>
                    <AppText variant="bodyStrong" tone="accent" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                      {formatCurrencyAmount(inv.amount, inv.currency, locale)}
                    </AppText>
                  </View>
                ))}
              </View>
            ) : null}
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
  chipsRow: {
    gap: 8,
    alignItems: "center",
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  clientCard: {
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
  codePill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: RADIUS.sm,
  },
  metaRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  cardFooter: {
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 10,
    borderTopWidth: 1,
    gap: 8,
  },
  inlineActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
  },
  openHint: {
    alignItems: "center",
    gap: 2,
  },
  sectionBox: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: 12,
    gap: 5,
  },
  memberBox: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: 10,
    gap: 3,
  },
  invoiceRow: {
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: RADIUS.md,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  sheetFooterRow: {
    gap: 10,
    alignItems: "center",
  },
  sheetPrimaryBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 13,
    borderRadius: RADIUS.md,
  },
  sheetSecondaryBtn: {
    width: 48,
    height: 48,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
})
