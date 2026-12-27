/**
 * MOB-033 — NileLink Team Document Review Queue (`Team · Document review queue` · Figma `4:70545..70944`).
 *
 * Guarantees:
 * - Strictly gated by `capabilities.canReviewDocuments` on client & server (`403` otherwise).
 * - Displays company context (name, commercial register #), scope (`Customer` vs `CustomerRequest`),
 *   file metadata, and revision counter for every pending document.
 * - Immediately updates queue when returning after approving or rejecting a document (MOB-033 AC #1).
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
import { StateBanner, StatusBadge } from "../components/ui"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import { useConnectivityRefresh } from "../offline/useConnectivityRefresh"
import {
  createIsolatedWebPreviewReviewQueue,
  filterReviewQueueItems,
  formatReviewFileSize,
  getReviewDocumentCategoryLabel,
  parseAdminReviewQueueResponse,
  type DocumentReviewFilterState,
  type ReviewQueueDocumentItem,
} from "../staff/documentReviewCore"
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

export interface TeamDocumentReviewQueueScreenProps {
  apiClient: NileLinkMobileApiClient
  session: SessionBootstrapSnapshot
  capabilities: StaffCapabilities
  processedDocumentIds?: readonly string[]
  lastDecisionBanner?: { tone: "positive" | "warning"; message: string } | null
  refreshNonce?: number
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onOpenReviewDocument: (doc: ReviewQueueDocumentItem) => void
  onSelectBottomTab: (tab: TeamTabKey) => void
  onSessionExpired?: () => void
  onUnauthorizedAccess?: () => void
}

export function TeamDocumentReviewQueueScreen({
  apiClient,
  session,
  capabilities,
  processedDocumentIds = [],
  lastDecisionBanner = null,
  refreshNonce = 0,
  locale,
  themeMode,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onOpenReviewDocument,
  onSelectBottomTab,
  onSessionExpired,
  onUnauthorizedAccess,
}: TeamDocumentReviewQueueScreenProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"
  const ar = locale === "ar"

  const isAuthorized =
    (Platform.OS === "web" || isStaffRole(session.role)) &&
    capabilities.canReviewDocuments

  const [filters, setFilters] = useState<DocumentReviewFilterState>({
    q: "",
    scope: "all",
    category: "all",
  })
  const [queue, setQueue] = useState<ReviewQueueDocumentItem[]>(() =>
    Platform.OS === "web" ? createIsolatedWebPreviewReviewQueue(locale) : [],
  )
  const [loading, setLoading] = useState<boolean>(Platform.OS !== "web")
  const [refreshing, setRefreshing] = useState<boolean>(false)
  const [errorState, setErrorState] = useState<"none" | "forbidden" | "network">(
    isAuthorized ? "none" : "forbidden",
  )
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!isAuthorized) {
      setErrorState("forbidden")
      return
    }
    setErrorState("none")
    if (Platform.OS === "web") {
      setQueue(createIsolatedWebPreviewReviewQueue(locale))
      setLoading(false)
    }
  }, [isAuthorized, locale])

  const loadQueue = useCallback(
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
        setQueue(createIsolatedWebPreviewReviewQueue(locale))
        setLoading(false)
        setRefreshing(false)
        return
      }

      try {
        const raw = await apiClient.listAdminReviewDocuments()
        const parsed = parseAdminReviewQueueResponse(raw)
        setQueue(parsed.documents)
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
            ? "تعذر تحميل طابور مراجعة الوثائق حاليًا. تحقق من الاتصال وأعد المحاولة."
            : "Could not load document review queue right now. Check connection and retry.",
        )
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [apiClient, ar, isAuthorized, locale, onSessionExpired, onUnauthorizedAccess],
  )

  useEffect(() => {
    if (Platform.OS !== "web" && isAuthorized) {
      void loadQueue()
    }
  }, [isAuthorized, loadQueue, refreshNonce])

  useConnectivityRefresh({
    onReconnectOrForeground: () => {
      if (Platform.OS !== "web" && isAuthorized) {
        void loadQueue({ isRefresh: true })
      }
    },
  })

  const activeQueue = useMemo(() => {
    if (processedDocumentIds.length === 0) return queue
    const doneSet = new Set(processedDocumentIds)
    return queue.filter((item) => !doneSet.has(item.id))
  }, [processedDocumentIds, queue])

  const filteredDocs = useMemo(
    () => filterReviewQueueItems(activeQueue, filters),
    [activeQueue, filters],
  )

  const counts = useMemo(() => {
    let account = 0
    let request = 0
    for (const d of activeQueue) {
      if (d.entityType === "CustomerRequest") request += 1
      else account += 1
    }
    return { total: activeQueue.length, account, request }
  }, [activeQueue])

  const hasFilters =
    filters.q.trim().length > 0 || filters.scope !== "all" || filters.category !== "all"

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
            {ar ? "مراجعة الوثائق" : "Document Review"}
          </AppText>
          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
            {ar
              ? `${counts.total} وثيقة بانتظار المراجعة`
              : `${counts.total} documents pending review`}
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
            accessibilityLabel={ar ? "تحديث الطابور" : "Refresh queue"}
            onPress={() => void loadQueue({ isRefresh: true })}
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
            title={ar ? "غير مصرح بمراجعة الوثائق" : "Review Access Restricted"}
            description={
              ar
                ? "لا يملك حسابك صلاحية مراجعة واعتماد المستندات (canReviewDocuments)."
                : "Your account does not hold the canReviewDocuments permission."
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
              onRefresh={() => void loadQueue({ isRefresh: true })}
              tintColor={palette.accent}
            />
          }
        >
          {lastDecisionBanner ? (
            <StateBanner
              tone={lastDecisionBanner.tone}
              message={lastDecisionBanner.message}
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          ) : null}

          {capabilities.readOnly ? (
            <StateBanner
              tone="warning"
              title={ar ? "وضع القراءة فقط" : "Read-Only Preview"}
              message={
                ar
                  ? "يمكنك فحص طابور الوثائق فقط — إجراءات الاعتماد والرفض معطلة لحساب المصمم."
                  : "You can inspect the review queue only — approve and reject actions are disabled for Designer accounts."
              }
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          ) : null}

          {/* Search */}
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
              onChangeText={(q) => setFilters((prev) => ({ ...prev, q }))}
              placeholder={
                ar
                  ? "ابحث باسم الشركة، السجل التجاري، اسم الملف أو رقم الطلب..."
                  : "Search company, CR #, file name, or request tracking #..."
              }
              placeholderTextColor={palette.textTertiary}
              style={[styles.searchInput, { color: palette.textPrimary, textAlign }]}
            />
            {filters.q.length > 0 ? (
              <Pressable onPress={() => setFilters((prev) => ({ ...prev, q: "" }))}>
                <AppIcon name="x" size={16} color={palette.textTertiary} />
              </Pressable>
            ) : null}
          </View>

          {/* Scope Filters */}
          <View style={[styles.scopeRow, { flexDirection: rowDirection }]}>
            {(
              [
                { key: "all", ar: `الكل (${counts.total})`, en: `All (${counts.total})` },
                {
                  key: "account",
                  ar: `وثائق الشركات (${counts.account})`,
                  en: `Company (${counts.account})`,
                },
                {
                  key: "request",
                  ar: `مرفقات الطلبات (${counts.request})`,
                  en: `Requests (${counts.request})`,
                },
              ] as const
            ).map((sc) => {
              const selected = filters.scope === sc.key
              return (
                <Pressable
                  key={sc.key}
                  onPress={() => setFilters((prev) => ({ ...prev, scope: sc.key }))}
                  style={[
                    styles.scopeChip,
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
                    {ar ? sc.ar : sc.en}
                  </AppText>
                </Pressable>
              )
            })}
          </View>

          {/* Queue Body */}
          {loading ? (
            <LoadingSkeletonState variant="list" resolvedTheme={resolvedTheme} />
          ) : errorState === "network" ? (
            <ErrorStateView
              title={ar ? "تعذر تحميل الطابور" : "Could Not Load Queue"}
              description={errorMessage ?? ""}
              retryLabel={ar ? "إعادة المحاولة" : "Retry"}
              onRetry={() => void loadQueue()}
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          ) : filteredDocs.length === 0 ? (
            <EmptyStateView
              title={
                hasFilters
                  ? ar
                    ? "لا توجد مستندات مطابقة للبحث"
                    : "No Matching Documents"
                  : ar
                    ? "الطابور فارغ — كل الوثائق تمت مراجعتها"
                    : "Queue Clear — All Documents Reviewed"
              }
              description={
                hasFilters
                  ? ar
                    ? "جرّب تغيير البحث أو عرض جميع الأنواع."
                    : "Adjust your search or clear filters to see pending documents."
                  : ar
                    ? "ستظهر هنا أي مستندات جديدة يرفعها العملاء فور وصولها."
                    : "New documents uploaded by customers will appear here automatically."
              }
              actionLabel={hasFilters ? (ar ? "مسح الفلاتر" : "Clear Filters") : undefined}
              onActionPress={
                hasFilters
                  ? () => setFilters({ q: "", scope: "all", category: "all" })
                  : undefined
              }
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          ) : (
            <View style={{ gap: 12 }}>
              {filteredDocs.map((doc) => {
                const isRequestDoc = doc.entityType === "CustomerRequest"
                return (
                  <Pressable
                    key={doc.id}
                    accessibilityRole="button"
                    onPress={() => onOpenReviewDocument(doc)}
                    style={[
                      styles.docCard,
                      { backgroundColor: palette.card, borderColor: palette.border },
                    ]}
                  >
                    <View style={[styles.cardTopRow, { flexDirection: rowDirection }]}>
                      <StatusBadge
                        label={
                          isRequestDoc
                            ? `${ar ? "طلب" : "Req"} ${doc.requestTrackingNumber ?? ""}`
                            : ar
                              ? "وثيقة حساب شركة"
                              : "Company Document"
                        }
                        tone={isRequestDoc ? "info" : "warning"}
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                      />
                      <AppText
                        variant="caption"
                        tone="tertiary"
                        locale="en"
                        resolvedTheme={resolvedTheme}
                        latinDigits
                      >
                        {`${doc.mimeType.includes("pdf") ? "PDF" : "IMG"} · ${formatReviewFileSize(doc.fileSize)}`}
                      </AppText>
                    </View>

                    <AppText
                      variant="title"
                      tone="primary"
                      locale={locale}
                      resolvedTheme={resolvedTheme}
                      align={textAlign}
                    >
                      {doc.title}
                    </AppText>

                    <View style={[styles.companyRow, { flexDirection: rowDirection }]}>
                      <AppIcon name="company" size={14} color={palette.textTertiary} />
                      <AppText
                        variant="caption"
                        tone="primary"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                        style={{ fontWeight: "600", flex: 1 }}
                        align={textAlign}
                        numberOfLines={1}
                      >
                        {`${doc.companyName} · ${doc.commercialRegisterNumber}`}
                      </AppText>
                    </View>

                    <View
                      style={[
                        styles.cardFooter,
                        { flexDirection: rowDirection, borderTopColor: palette.border },
                      ]}
                    >
                      <AppText
                        variant="caption"
                        tone="secondary"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                      >
                        {`${getReviewDocumentCategoryLabel(doc.category, locale)} · ${formatDateDMY(doc.createdAt)}`}
                      </AppText>
                      <View style={[styles.ctaGroup, { flexDirection: rowDirection }]}>
                        <AppText
                          variant="caption"
                          tone="accent"
                          locale={locale}
                          resolvedTheme={resolvedTheme}
                          style={{ fontWeight: "700" }}
                        >
                          {ar ? "فحص واتخاذ قرار" : "Review"}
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
        activeTab="staff_documents"
        capabilities={capabilities}
        locale={locale}
        resolvedTheme={resolvedTheme}
        pendingDocsBadge={counts.total > 0 ? counts.total : null}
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
  scopeRow: {
    flexWrap: "wrap",
    gap: 8,
  },
  scopeChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  docCard: {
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
  companyRow: {
    alignItems: "center",
    gap: 6,
  },
  cardFooter: {
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 10,
    borderTopWidth: 1,
    gap: 8,
  },
  ctaGroup: {
    alignItems: "center",
    gap: 2,
  },
})
