/**
 * MOB-023 — Documents Vault & Review Status Screen
 * (Matched to Official Figma `Documents` `4:63150..63588`).
 *
 * Guarantees:
 * - Strictly separates Account Documents (`وثائق الشركة`) from Request Documents (`وثائق الطلبات`),
 *   grouped by exact `entityId` so two different requests NEVER mix.
 * - Displays file name, type, size, expiry date countdown, and customer-facing `rejectionReason`
 *   ONLY (NEVER exposes internal staff `reviewNotes` or archived documents).
 * - Respects company document quota (`used / max`) and preserves exact upload/re-upload context.
 * - Direct deep links (`nilelink://documents/{id}`) focus and open that exact document.
 * - Expired sessions (`401`) stop document downloads immediately and NEVER open another account's copy.
 */

import React, { useCallback, useEffect, useMemo, useState } from "react"
import {
  AppState,
  Linking,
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
import { FigmaActionButton } from "../components/navigation/StickyActionBar"
import {
  EmptyStateView,
  ErrorStateView,
  LoadingSkeletonState,
} from "../components/states/SharedStates"
import { BottomSheet, StateBanner, StatusBadge } from "../components/ui"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import { useConnectivityRefresh } from "../offline/useConnectivityRefresh"
import { mobileOfflineCache } from "../offline/offlineStorage"
import { subscribePortalLiveEvents } from "../notifications/portalEventsClient"
import {
  createIsolatedWebPreviewDocuments,
  filterDocumentsByStatus,
  formatFileSizeLabel,
  getDocumentCategoryLabel,
  parsePortalDocumentsResponse,
  type CustomerDocumentView,
  type DocumentEffectiveStatus,
  type DocumentScopeKind,
  type DocumentsStatusFilter,
  type DocumentsVaultData,
  type DocumentUploadContext,
} from "../portal/documentsCore"
import { formatCachedSnapshotTimestamp } from "../portal/invoicesCore"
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

export type DocumentsPreviewSim = "normal" | "session_expired" | "empty"

export interface DocumentsVaultScreenProps {
  apiClient: NileLinkMobileApiClient
  accountScopeUserId?: string | null
  initialScopeTab?: DocumentScopeKind
  focusedDocumentId?: string | null
  readyCandidateBanner?: string | null
  previewSim?: DocumentsPreviewSim
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onSelectBottomTab: (tab: CustomerTabKey) => void
  onOpenLinkedRequest?: (requestId: string) => void
  onRequestUploadDocument?: (context: DocumentUploadContext) => void
  onSessionExpired?: () => void
}

export function getDocumentStatusMeta(
  doc: CustomerDocumentView,
  locale: AppLocale,
): { label: string; tone: "positive" | "warning" | "danger" | "info" | "neutral" } {
  const ar = locale === "ar"
  switch (doc.effectiveStatus) {
    case "approved":
      return { label: ar ? "مقبول وسارٍ" : "Approved", tone: "positive" }
    case "expiring_soon":
      return {
        label:
          doc.daysUntilExpiry !== null
            ? ar
              ? `ينتهي خلال ${doc.daysUntilExpiry} يوم`
              : `Expires in ${doc.daysUntilExpiry}d`
            : ar
              ? "قريب الانتهاء"
              : "Expiring soon",
        tone: "warning",
      }
    case "expired":
      return { label: ar ? "منتهي الصلاحية" : "Expired", tone: "danger" }
    case "rejected":
      return { label: ar ? "مرفوض — مطلوب تعديل" : "Rejected", tone: "danger" }
    default:
      return { label: ar ? "قيد المراجعة" : "Pending review", tone: "info" }
  }
}

export function DocumentsVaultScreen({
  apiClient,
  accountScopeUserId = null,
  initialScopeTab = "account",
  focusedDocumentId = null,
  readyCandidateBanner = null,
  previewSim = "normal",
  locale,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onSelectBottomTab,
  onOpenLinkedRequest,
  onRequestUploadDocument,
  onSessionExpired,
}: DocumentsVaultScreenProps) {
  const palette = getPalette(resolvedTheme)
  const heroBg = resolvedTheme === "dark" ? "#1e1c1a" : "#161616"
  const heroText = "#f2eee6"
  const heroMuted = "#b8b0a4"
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"

  const buildPreviewData = useCallback(
    (sim: DocumentsPreviewSim): DocumentsVaultData => {
      if (sim === "empty") {
        return {
          accountDocuments: [],
          requestDocumentGroups: [],
          allDocuments: [],
          quota: { used: 0, max: 20, remaining: 20, isFull: false },
          counts: {
            total: 0,
            accountCount: 0,
            requestCount: 0,
            approved: 0,
            pending: 0,
            rejected: 0,
            expiringSoon: 0,
            expired: 0,
          },
        }
      }
      return createIsolatedWebPreviewDocuments(locale)
    },
    [locale],
  )

  const [data, setData] = useState<DocumentsVaultData>(() =>
    Platform.OS === "web" ? buildPreviewData(previewSim) : buildPreviewData("empty"),
  )
  const [scopeTab, setScopeTab] = useState<DocumentScopeKind>(initialScopeTab)
  const [statusFilter, setStatusFilter] = useState<DocumentsStatusFilter>("all")
  const [cachedAtIso, setCachedAtIso] = useState<string | null>(null)
  const [loading, setLoading] = useState(Platform.OS !== "web")
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const [actionBanner, setActionBanner] = useState<{
    tone: "positive" | "warning" | "danger" | "info"
    message: string
    retryDoc?: CustomerDocumentView
  } | null>(null)
  const [selectedDoc, setSelectedDoc] = useState<CustomerDocumentView | null>(null)
  const [uploadHandoffCtx, setUploadHandoffCtx] = useState<DocumentUploadContext | null>(null)

  useEffect(() => {
    if (Platform.OS === "web") {
      setData(buildPreviewData(previewSim))
    }
  }, [buildPreviewData, previewSim])

  useEffect(() => {
    setScopeTab(initialScopeTab)
  }, [initialScopeTab])

  // Auto-focus exact document when opened via expiry/rejection deep link (`nilelink://documents/{id}`)
  useEffect(() => {
    if (!focusedDocumentId || data.allDocuments.length === 0) return
    const match = data.allDocuments.find((d) => d.id === focusedDocumentId)
    if (match) {
      setScopeTab(match.scope)
      setStatusFilter("all")
      setSelectedDoc(match)
    }
  }, [data.allDocuments, focusedDocumentId])

  const fetchDocuments = useCallback(
    async (opts: { isRefresh?: boolean } = {}) => {
      if (opts.isRefresh) setRefreshing(true)
      setLoadError(null)

      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 140))
        setData(buildPreviewData(previewSim))
        setCachedAtIso(null)
        setLoading(false)
        setRefreshing(false)
        return
      }

      const scopeId = accountScopeUserId ?? apiClient.scopeGuard.getScope()?.userId ?? null
      try {
        const raw = await apiClient.listPortalDocuments({ scope: "all", limit: 100 })
        const parsed = parsePortalDocumentsResponse(raw, Date.now())
        setData(parsed)
        setCachedAtIso(null)
        if (scopeId) {
          await mobileOfflineCache
            .write({
              userId: scopeId,
              resource: "documents",
              data: parsed,
              containsFinancialBalances: false,
            })
            .catch(() => undefined)
        }
      } catch (err) {
        if (err instanceof NileLinkApiError && err.code === "session_expired") {
          onSessionExpired?.()
          setLoadError(
            locale === "ar"
              ? "انتهت الجلسة — يرجى تسجيل الدخول مجددًا لعرض مستندات شركتك."
              : "Session expired — please sign in again to view your company documents.",
          )
          return
        }
        if (scopeId) {
          const cached = await mobileOfflineCache.read<DocumentsVaultData>(scopeId, "documents")
          if (cached.source === "cache" && cached.snapshot) {
            setData(cached.snapshot.data)
            setCachedAtIso(cached.snapshot.cachedAtIso)
            setLoadError(null)
            return
          }
        }
        setLoadError(
          err instanceof Error
            ? err.message
            : locale === "ar"
              ? "تعذر تحميل المستندات حاليًا."
              : "Could not load documents right now.",
        )
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [accountScopeUserId, apiClient, buildPreviewData, locale, onSessionExpired, previewSim],
  )

  useEffect(() => {
    if (Platform.OS !== "web") {
      void fetchDocuments()
    }
  }, [fetchDocuments])

  // Refresh reviewer approvals/rejections on foreground resume
  useEffect(() => {
    if (Platform.OS === "web") return
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") void fetchDocuments({ isRefresh: true })
    })
    return () => sub.remove()
  }, [fetchDocuments])

  // Live SSE refresh when staff approves/rejects a document
  useEffect(() => {
    if (Platform.OS === "web") return
    return subscribePortalLiveEvents({
      url: apiClient.getPortalEventsUrl(),
      onEvent: (ev) => {
        if (ev === "document_updated" || ev === "notification" || ev === "account_updated") {
          void fetchDocuments({ isRefresh: true })
        }
      },
      onReconnectRefetch: () => {
        void fetchDocuments({ isRefresh: true })
      },
    })
  }, [apiClient, fetchDocuments])

  useConnectivityRefresh({
    onReconnectOrForeground: () => {
      if (Platform.OS !== "web") void fetchDocuments({ isRefresh: true })
    },
  })

  const handleDownloadDocument = async (doc: CustomerDocumentView) => {
    if (downloadingId) return
    setDownloadingId(doc.id)
    setActionBanner(null)

    try {
      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 220))
        if (previewSim === "session_expired") {
          setActionBanner({
            tone: "danger",
            message:
              locale === "ar"
                ? "تم إيقاف التنزيل فورًا لانتهاء الجلسة (401) — لا يمكن تنزيل أو فتح ملفات أي حساب آخر."
                : "Download blocked immediately: session expired (401) — no cached or cross-account copy is opened.",
          })
          return
        }
        setActionBanner({
          tone: "positive",
          message:
            locale === "ar"
              ? `تم التحقق من صلاحية تنزيل "${doc.fileName}" عبر ${doc.downloadPath}.`
              : `Authorized download verified for "${doc.fileName}" via ${doc.downloadPath}.`,
        })
        return
      }

      const result = await apiClient.downloadPortalDocument(doc.id)
      const canOpen = await Linking.canOpenURL(result.url).catch(() => true)
      if (canOpen) {
        await Linking.openURL(result.url)
      }
      setActionBanner({
        tone: "positive",
        message:
          locale === "ar"
            ? `تم فتح الملف (${result.filename}) بنجاح.`
            : `Opened "${result.filename}" successfully.`,
      })
    } catch (err) {
      if (err instanceof NileLinkApiError && err.code === "session_expired") {
        setActionBanner({
          tone: "danger",
          message:
            locale === "ar"
              ? "انتهت الجلسة وتوقف التنزيل لحماية مستنداتك — سجّل الدخول مجددًا."
              : "Session expired; download stopped to protect your files — please sign in again.",
        })
        onSessionExpired?.()
        return
      }
      setActionBanner({
        tone: "danger",
        retryDoc: doc,
        message:
          err instanceof Error
            ? err.message
            : locale === "ar"
              ? "تعذر تنزيل الوثيقة حاليًا."
              : "Could not download this document right now.",
      })
    } finally {
      setDownloadingId(null)
    }
  }

  const triggerUploadContext = (ctx: DocumentUploadContext) => {
    if (ctx.scope === "account" && !ctx.replaceDocumentId && data.quota.isFull) {
      setActionBanner({
        tone: "warning",
        message:
          locale === "ar"
            ? `وصلت للحد الأقصى لحصة وثائق الشركة (${data.quota.used}/${data.quota.max}).`
            : `Company document quota reached (${data.quota.used}/${data.quota.max}).`,
      })
      return
    }
    if (onRequestUploadDocument) {
      onRequestUploadDocument(ctx)
      return
    }
    setUploadHandoffCtx(ctx)
  }

  const filteredAccountDocs = useMemo(
    () => filterDocumentsByStatus(data.accountDocuments, statusFilter),
    [data.accountDocuments, statusFilter],
  )

  const filteredRequestGroups = useMemo(
    () =>
      data.requestDocumentGroups
        .map((grp) => ({
          ...grp,
          documents: filterDocumentsByStatus(grp.documents, statusFilter),
        }))
        .filter((grp) => grp.documents.length > 0),
    [data.requestDocumentGroups, statusFilter],
  )

  const attentionCount = data.counts.rejected + data.counts.expiringSoon + data.counts.expired
  const quotaPct = Math.min(100, Math.round((data.quota.used / data.quota.max) * 100))

  const filterChips: Array<{ key: DocumentsStatusFilter; ar: string; en: string }> = [
    { key: "all", ar: "الكل", en: "All" },
    { key: "approved", ar: "مقبول", en: "Approved" },
    { key: "pending_review", ar: "قيد المراجعة", en: "Pending" },
    {
      key: "rejected",
      ar: data.counts.rejected > 0 ? `مرفوض (${data.counts.rejected})` : "مرفوض",
      en: data.counts.rejected > 0 ? `Rejected (${data.counts.rejected})` : "Rejected",
    },
    {
      key: "expiring",
      ar:
        data.counts.expiringSoon + data.counts.expired > 0
          ? `قريب الانتهاء (${data.counts.expiringSoon + data.counts.expired})`
          : "قريب الانتهاء",
      en:
        data.counts.expiringSoon + data.counts.expired > 0
          ? `Expiring (${data.counts.expiringSoon + data.counts.expired})`
          : "Expiring",
    },
  ]

  const renderDocCard = (doc: CustomerDocumentView) => {
    const statusMeta = getDocumentStatusMeta(doc, locale)
    const isFocused = focusedDocumentId === doc.id
    const isPdf = doc.mimeType.toLowerCase().includes("pdf")
    const isBusy = downloadingId === doc.id

    return (
      <Pressable
        key={doc.id}
        accessibilityRole="button"
        onPress={() => setSelectedDoc(doc)}
        style={[
          styles.docCard,
          {
            backgroundColor: palette.card,
            borderColor: isFocused
              ? palette.accent
              : doc.effectiveStatus === "rejected" || doc.effectiveStatus === "expired"
                ? palette.danger
                : doc.effectiveStatus === "expiring_soon"
                  ? palette.warning
                  : palette.border,
            borderWidth: isFocused ? 2 : 1,
          },
        ]}
      >
        <View style={[styles.docTopRow, { flexDirection: rowDirection }]}>
          <View
            style={[
              styles.fileBadge,
              { backgroundColor: isPdf ? palette.accentSoft : palette.surface },
            ]}
          >
            <AppIcon
              name={isPdf ? "legal-documents" : "camera"}
              size={18}
              color={isPdf ? palette.accent : palette.textSecondary}
            />
          </View>
          <View style={styles.flexOne}>
            <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} numberOfLines={2}>
              {doc.title}
            </AppText>
            <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
              {getDocumentCategoryLabel(doc.category, locale)}
            </AppText>
          </View>
          <StatusBadge
            label={statusMeta.label}
            tone={statusMeta.tone}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        </View>

        {/* File metadata row */}
        <View style={[styles.fileMetaRow, { flexDirection: rowDirection }]}>
          <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme} numberOfLines={1} style={styles.flexOne}>
            {doc.fileName}
          </AppText>
          <AppText variant="caption" tone="tertiary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
            {formatFileSizeLabel(doc.fileSize)}
          </AppText>
        </View>

        {/* Expiry date line (when present) */}
        {doc.expiryDate ? (
          <View style={[styles.expiryRow, { flexDirection: rowDirection }]}>
            <AppIcon
              name="calendar"
              size={14}
              color={
                doc.effectiveStatus === "expired"
                  ? palette.danger
                  : doc.effectiveStatus === "expiring_soon"
                    ? palette.warning
                    : palette.textTertiary
              }
            />
            <AppText
              variant="caption"
              tone={
                doc.effectiveStatus === "expired"
                  ? "danger"
                  : doc.effectiveStatus === "expiring_soon"
                    ? "warning"
                    : "secondary"
              }
              locale={locale}
              resolvedTheme={resolvedTheme}
              latinDigits
            >
              {doc.effectiveStatus === "expired"
                ? locale === "ar"
                  ? `انتهت الصلاحية في ${formatDateDMY(doc.expiryDate)}`
                  : `Expired on ${formatDateDMY(doc.expiryDate)}`
                : locale === "ar"
                  ? `صالح حتى ${formatDateDMY(doc.expiryDate)}`
                  : `Valid until ${formatDateDMY(doc.expiryDate)}`}
            </AppText>
          </View>
        ) : null}

        {/* Customer-visible rejection reason ONLY (NEVER internal reviewNotes) */}
        {doc.rejectionReason ? (
          <View style={[styles.rejectionBox, { backgroundColor: palette.dangerSoft, borderColor: palette.danger }]}>
            <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
              {`${locale === "ar" ? "سبب الرفض: " : "Rejection reason: "}${doc.rejectionReason}`}
            </AppText>
          </View>
        ) : null}

        {/* Card Action Strip: Download + Contextual Re-upload / Renew */}
        <View style={[styles.cardActions, { flexDirection: rowDirection, borderTopColor: palette.border }]}>
          <Pressable
            accessibilityRole="button"
            disabled={Boolean(downloadingId)}
            onPress={() => void handleDownloadDocument(doc)}
            style={[
              styles.smallBtn,
              { backgroundColor: palette.surface, borderColor: palette.borderStrong },
            ]}
          >
            <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
              {isBusy
                ? locale === "ar"
                  ? "جارٍ التنزيل..."
                  : "Downloading..."
                : locale === "ar"
                  ? "تنزيل الملف"
                  : "Download"}
            </AppText>
          </Pressable>

          {doc.canReupload ? (
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                triggerUploadContext({
                  scope: doc.scope,
                  entityId: doc.entityId,
                  category: doc.category,
                  replaceDocumentId: doc.id,
                  titleHint: doc.title,
                  requestTrackingNumber: doc.requestTrackingNumber,
                })
              }
              style={[
                styles.smallBtn,
                { backgroundColor: palette.accentSoft, borderColor: palette.accent },
              ]}
            >
              <AppText variant="caption" tone="accent" locale={locale} resolvedTheme={resolvedTheme}>
                {doc.effectiveStatus === "rejected"
                  ? locale === "ar"
                    ? "إعادة الرفع"
                    : "Re-upload"
                  : locale === "ar"
                    ? "تجديد الوثيقة"
                    : "Renew"}
              </AppText>
            </Pressable>
          ) : null}
        </View>
      </Pressable>
    )
  }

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
            {locale === "ar" ? "المستندات" : "Documents"}
          </AppText>
          <View style={[styles.countPill, { backgroundColor: palette.accentSoft }]}>
            <AppText variant="caption" tone="accent" locale="en" resolvedTheme={resolvedTheme} latinDigits>
              {data.counts.total}
            </AppText>
          </View>
        </View>

        <View style={[styles.headerControls, { flexDirection: rowDirection }]}>
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              triggerUploadContext({
                scope: scopeTab,
                entityId: scopeTab === "request" ? data.requestDocumentGroups[0]?.requestId ?? null : null,
                category: scopeTab === "account" ? "commercial_register" : "bill_of_lading",
              })
            }
            style={[styles.uploadMiniBtn, { backgroundColor: palette.accent }]}
          >
            <AppIcon name="plus" size={16} color={palette.accentOnFill} />
          </Pressable>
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
            onRefresh={() => void fetchDocuments({ isRefresh: true })}
            tintColor={palette.accent}
          />
        }
      >
        {cachedAtIso ? (
          <StateBanner
            tone="warning"
            message={formatCachedSnapshotTimestamp(cachedAtIso, locale)}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        ) : null}

        {readyCandidateBanner ? (
          <StateBanner
            tone="positive"
            message={readyCandidateBanner}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        ) : null}

        {actionBanner ? (
          <View style={styles.bannerWrap}>
            <StateBanner
              tone={actionBanner.tone}
              message={actionBanner.message}
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
            {actionBanner.retryDoc ? (
              <FigmaActionButton
                label={locale === "ar" ? "إعادة محاولة التنزيل" : "Retry download"}
                variant="secondary"
                icon="refresh-cw"
                locale={locale}
                resolvedTheme={resolvedTheme}
                onPress={() => void handleDownloadDocument(actionBanner.retryDoc!)}
              />
            ) : null}
          </View>
        ) : null}

        {loading ? (
          <LoadingSkeletonState resolvedTheme={resolvedTheme} variant="list" rows={4} />
        ) : loadError ? (
          <ErrorStateView
            title={locale === "ar" ? "تعذر تحميل المستندات" : "Could not load documents"}
            description={loadError}
            retryLabel={locale === "ar" ? "إعادة المحاولة" : "Retry"}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onRetry={() => void fetchDocuments({ isRefresh: true })}
          />
        ) : (
          <>
            {/* Dark Obsidian Compliance & Company Quota Summary Card */}
            <View style={[styles.summaryHero, { backgroundColor: heroBg }]}>
              <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
                <View style={styles.flexOne}>
                  <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} style={{ color: heroMuted }}>
                    {locale === "ar" ? "حصة مستندات الشركة السارية" : "Company active document quota"}
                  </AppText>
                  <AppText variant="h2" locale="en" resolvedTheme={resolvedTheme} latinDigits style={{ color: heroText }}>
                    {`${data.quota.used} / ${data.quota.max}`}
                  </AppText>
                </View>
                {attentionCount > 0 ? (
                  <View style={styles.alertPill}>
                    <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} latinDigits style={styles.alertPillText}>
                      {locale === "ar" ? `${attentionCount} تحتاج إجراء` : `${attentionCount} need action`}
                    </AppText>
                  </View>
                ) : (
                  <View style={styles.okPill}>
                    <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} style={styles.okPillText}>
                      {locale === "ar" ? "جميعها سارية" : "All up to date"}
                    </AppText>
                  </View>
                )}
              </View>

              <View style={styles.quotaTrack}>
                <View
                  style={[
                    styles.quotaFill,
                    {
                      width: `${quotaPct}%`,
                      backgroundColor: data.quota.isFull ? "#e05252" : "#df7b4f",
                    },
                  ]}
                />
              </View>

              <View style={[styles.statsRow, { flexDirection: rowDirection }]}>
                <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} latinDigits style={{ color: "#4fb477" }}>
                  {locale === "ar" ? `مقبول: ${data.counts.approved}` : `Approved: ${data.counts.approved}`}
                </AppText>
                <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} latinDigits style={{ color: heroMuted }}>
                  {locale === "ar" ? `مراجعة: ${data.counts.pending}` : `Pending: ${data.counts.pending}`}
                </AppText>
                <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} latinDigits style={{ color: "#f08585" }}>
                  {locale === "ar" ? `مرفوض: ${data.counts.rejected}` : `Rejected: ${data.counts.rejected}`}
                </AppText>
              </View>
            </View>

            {/* Strict Scope Switcher: Account Docs vs Request Docs */}
            <View style={[styles.scopeBar, { flexDirection: rowDirection, backgroundColor: palette.card, borderColor: palette.border }]}>
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: scopeTab === "account" }}
                onPress={() => setScopeTab("account")}
                style={[
                  styles.scopeSegment,
                  scopeTab === "account" ? { backgroundColor: palette.accent } : null,
                ]}
              >
                <AppText
                  variant="bodyStrong"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  latinDigits
                  style={{
                    color: scopeTab === "account" ? palette.accentOnFill : palette.textSecondary,
                    fontSize: 13,
                  }}
                >
                  {locale === "ar"
                    ? `وثائق الشركة (${data.counts.accountCount})`
                    : `Account (${data.counts.accountCount})`}
                </AppText>
              </Pressable>

              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: scopeTab === "request" }}
                onPress={() => setScopeTab("request")}
                style={[
                  styles.scopeSegment,
                  scopeTab === "request" ? { backgroundColor: palette.accent } : null,
                ]}
              >
                <AppText
                  variant="bodyStrong"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  latinDigits
                  style={{
                    color: scopeTab === "request" ? palette.accentOnFill : palette.textSecondary,
                    fontSize: 13,
                  }}
                >
                  {locale === "ar"
                    ? `وثائق الطلبات (${data.counts.requestCount})`
                    : `Requests (${data.counts.requestCount})`}
                </AppText>
              </Pressable>
            </View>

            {/* Status Filter Chips */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={[styles.chipsRow, { flexDirection: rowDirection }]}
            >
              {filterChips.map((chip) => {
                const active = statusFilter === chip.key
                return (
                  <Pressable
                    key={chip.key}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    onPress={() => setStatusFilter(chip.key)}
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
                      {locale === "ar" ? chip.ar : chip.en}
                    </AppText>
                  </Pressable>
                )
              })}
            </ScrollView>

            {/* Scope 1: Account Documents */}
            {scopeTab === "account" ? (
              filteredAccountDocs.length === 0 ? (
                <EmptyStateView
                  title={locale === "ar" ? "لا توجد وثائق حساب هنا" : "No account documents here"}
                  description={
                    statusFilter === "all"
                      ? locale === "ar"
                        ? "ارفع مستندات شركتك الرسمية (السجل التجاري، البطاقة الضريبية...) لبدء المراجعة."
                        : "Upload your official company compliance documents to start verification."
                      : locale === "ar"
                        ? "لا توجد مستندات مطابقة لهذا التصنيف حاليًا."
                        : "No account documents match this status filter."
                  }
                  actionLabel={
                    statusFilter !== "all"
                      ? locale === "ar"
                        ? "عرض الكل"
                        : "Show all"
                      : locale === "ar"
                        ? "رفع وثيقة حساب"
                        : "Upload account document"
                  }
                  onActionPress={() => {
                    if (statusFilter !== "all") {
                      setStatusFilter("all")
                    } else {
                      triggerUploadContext({
                        scope: "account",
                        entityId: null,
                        category: "commercial_register",
                      })
                    }
                  }}
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                />
              ) : (
                <View style={styles.listCol}>{filteredAccountDocs.map(renderDocCard)}</View>
              )
            ) : /* Scope 2: Request Documents — STRICTLY grouped by exact Request ID (zero cross-request mixing!) */
            filteredRequestGroups.length === 0 ? (
              <EmptyStateView
                title={locale === "ar" ? "لا توجد وثائق مرتبطة بطلبات" : "No request documents found"}
                description={
                  statusFilter === "all"
                    ? locale === "ar"
                      ? "المستندات المرفوعة لكل طلب شحن (البوالص، قوائم التعبئة، UCR) تظهر هنا مجمّعة برقم الطلب."
                      : "Shipment documents uploaded for each request appear here grouped strictly by request ID."
                    : locale === "ar"
                      ? "لا توجد مستندات طلبات مطابقة لهذا التصنيف."
                      : "No request documents match this status filter."
                }
                actionLabel={
                  statusFilter !== "all" ? (locale === "ar" ? "عرض الكل" : "Show all") : undefined
                }
                onActionPress={statusFilter !== "all" ? () => setStatusFilter("all") : undefined}
                locale={locale}
                resolvedTheme={resolvedTheme}
              />
            ) : (
              <View style={styles.groupsCol}>
                {filteredRequestGroups.map((grp) => (
                  <View key={grp.requestId} style={styles.requestGroupBlock}>
                    <Pressable
                      accessibilityRole="button"
                      disabled={!onOpenLinkedRequest}
                      onPress={() => onOpenLinkedRequest?.(grp.requestId)}
                      style={[
                        styles.groupHeader,
                        { flexDirection: rowDirection, backgroundColor: palette.surface, borderColor: palette.border },
                      ]}
                    >
                      <View style={[styles.groupIcon, { backgroundColor: palette.accentSoft }]}>
                        <AppIcon name="ship" size={16} color={palette.accent} />
                      </View>
                      <View style={styles.flexOne}>
                        <AppText variant="bodyStrong" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                          {grp.trackingNumber}
                        </AppText>
                        {grp.subject ? (
                          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} numberOfLines={1}>
                            {grp.subject}
                          </AppText>
                        ) : null}
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() =>
                          triggerUploadContext({
                            scope: "request",
                            entityId: grp.requestId,
                            category: "bill_of_lading",
                            requestTrackingNumber: grp.trackingNumber,
                          })
                        }
                        style={[styles.groupAddBtn, { borderColor: palette.accent }]}
                      >
                        <AppText variant="caption" tone="accent" locale={locale} resolvedTheme={resolvedTheme}>
                          {locale === "ar" ? "+ رفع للطلب" : "+ Upload"}
                        </AppText>
                      </Pressable>
                    </Pressable>
                    <View style={styles.listCol}>{grp.documents.map(renderDocCard)}</View>
                  </View>
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>

      {/* Focused Document Detail / Expiry Deep-Link Sheet */}
      <BottomSheet
        visible={selectedDoc !== null}
        title={selectedDoc?.title ?? ""}
        onClose={() => setSelectedDoc(null)}
        locale={locale}
        resolvedTheme={resolvedTheme}
      >
        {selectedDoc ? (
          <View style={styles.sheetBody}>
            <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {selectedDoc.scope === "request"
                  ? locale === "ar"
                    ? `وثيقة طلب (${selectedDoc.requestTrackingNumber ?? selectedDoc.entityId})`
                    : `Request doc (${selectedDoc.requestTrackingNumber ?? selectedDoc.entityId})`
                  : locale === "ar"
                    ? "وثيقة حساب الشركة"
                    : "Company account document"}
              </AppText>
              <StatusBadge
                label={getDocumentStatusMeta(selectedDoc, locale).label}
                tone={getDocumentStatusMeta(selectedDoc, locale).tone}
                locale={locale}
                resolvedTheme={resolvedTheme}
              />
            </View>

            <View style={[styles.detailCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
              <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme}>
                {`${selectedDoc.fileName} · ${formatFileSizeLabel(selectedDoc.fileSize)}`}
              </AppText>
              {selectedDoc.expiryDate ? (
                <AppText variant="caption" tone={selectedDoc.effectiveStatus === "expired" ? "danger" : "warning"} locale={locale} resolvedTheme={resolvedTheme} latinDigits>
                  {locale === "ar"
                    ? `تاريخ الانتهاء: ${formatDateDMY(selectedDoc.expiryDate)}`
                    : `Expiry date: ${formatDateDMY(selectedDoc.expiryDate)}`}
                </AppText>
              ) : null}
            </View>

            {selectedDoc.rejectionReason ? (
              <StateBanner
                tone="danger"
                message={selectedDoc.rejectionReason}
                locale={locale}
                resolvedTheme={resolvedTheme}
              />
            ) : null}

            <FigmaActionButton
              label={
                downloadingId === selectedDoc.id
                  ? locale === "ar"
                    ? "جارٍ التنزيل..."
                    : "Downloading..."
                  : locale === "ar"
                    ? "تنزيل / فتح الوثيقة"
                    : "Download / Open document"
              }
              variant="primary"
              icon="legal-documents"
              loading={downloadingId === selectedDoc.id}
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={() => void handleDownloadDocument(selectedDoc)}
            />

            {selectedDoc.canReupload ? (
              <FigmaActionButton
                label={
                  selectedDoc.effectiveStatus === "rejected"
                    ? locale === "ar"
                      ? "إعادة رفع نسخة مصححة"
                      : "Re-upload corrected copy"
                    : locale === "ar"
                      ? "رفع نسخة مجددة"
                      : "Upload renewed copy"
                }
                variant="secondary"
                icon="camera"
                locale={locale}
                resolvedTheme={resolvedTheme}
                onPress={() => {
                  const ctx: DocumentUploadContext = {
                    scope: selectedDoc.scope,
                    entityId: selectedDoc.entityId,
                    category: selectedDoc.category,
                    replaceDocumentId: selectedDoc.id,
                    titleHint: selectedDoc.title,
                    requestTrackingNumber: selectedDoc.requestTrackingNumber,
                  }
                  setSelectedDoc(null)
                  triggerUploadContext(ctx)
                }}
              />
            ) : null}
          </View>
        ) : null}
      </BottomSheet>

      {/* Contextual Upload / Scanner Handoff Sheet (connects directly to MOB-024 / MOB-025) */}
      <BottomSheet
        visible={uploadHandoffCtx !== null}
        title={
          uploadHandoffCtx?.replaceDocumentId
            ? locale === "ar"
              ? "إعادة رفع / تجديد الوثيقة"
              : "Re-upload / Renew document"
            : locale === "ar"
              ? "رفع وثيقة جديدة"
              : "Upload new document"
        }
        onClose={() => setUploadHandoffCtx(null)}
        locale={locale}
        resolvedTheme={resolvedTheme}
      >
        {uploadHandoffCtx ? (
          <View style={styles.sheetBody}>
            <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
              {uploadHandoffCtx.scope === "request"
                ? locale === "ar"
                  ? `السياق المحفوظ: رفع لوثيقة الطلب ${uploadHandoffCtx.requestTrackingNumber ?? uploadHandoffCtx.entityId} (${getDocumentCategoryLabel(uploadHandoffCtx.category, locale)}).`
                  : `Preserved context: upload for request ${uploadHandoffCtx.requestTrackingNumber ?? uploadHandoffCtx.entityId} (${getDocumentCategoryLabel(uploadHandoffCtx.category, locale)}).`
                : locale === "ar"
                  ? `السياق المحفوظ: وثيقة حساب الشركة (${getDocumentCategoryLabel(uploadHandoffCtx.category, locale)}). الحصة المتبقية: ${data.quota.remaining}.`
                  : `Preserved context: company account document (${getDocumentCategoryLabel(uploadHandoffCtx.category, locale)}). Remaining quota: ${data.quota.remaining}.`}
            </AppText>
            <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
              {locale === "ar"
                ? "ماسح الكاميرا وشاشة المراجعة والرفع القابل للاستئناف تُربط هنا مباشرة في MOB-024 وMOB-025."
                : "Camera document scanner and resumable upload review connect directly to this exact context in MOB-024 & MOB-025."}
            </AppText>
            <FigmaActionButton
              label={locale === "ar" ? "حسنًا" : "Got it"}
              variant="primary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={() => setUploadHandoffCtx(null)}
            />
          </View>
        ) : null}
      </BottomSheet>

      <CustomerBottomNav
        activeTab="portal_documents"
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
  uploadMiniBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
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
  scrollContent: {
    padding: LAYOUT.screenPadding,
    gap: 14,
    paddingBottom: 24,
  },
  bannerWrap: { gap: 8 },
  summaryHero: {
    borderRadius: 20,
    padding: 16,
    gap: 10,
  },
  rowBetween: { alignItems: "center", justifyContent: "space-between", gap: 8 },
  alertPill: {
    backgroundColor: "rgba(224, 82, 82, 0.2)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
  alertPillText: { color: "#f08585", fontWeight: "700" },
  okPill: {
    backgroundColor: "rgba(79, 180, 119, 0.2)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
  okPillText: { color: "#4fb477", fontWeight: "700" },
  quotaTrack: {
    height: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: "rgba(255,255,255,0.14)",
    overflow: "hidden",
  },
  quotaFill: { height: "100%", borderRadius: RADIUS.pill },
  statsRow: { justifyContent: "space-between", gap: 8 },
  scopeBar: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  scopeSegment: {
    flex: 1,
    height: 40,
    borderRadius: RADIUS.md,
    alignItems: "center",
    justifyContent: "center",
  },
  chipsRow: { gap: 8 },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  listCol: { gap: 12 },
  groupsCol: { gap: 16 },
  requestGroupBlock: { gap: 10 },
  groupHeader: {
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
  },
  groupIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  groupAddBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  docCard: {
    borderRadius: RADIUS.lg,
    padding: 14,
    gap: 10,
  },
  docTopRow: { alignItems: "center", gap: 10 },
  fileBadge: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  fileMetaRow: { alignItems: "center", justifyContent: "space-between", gap: 8 },
  expiryRow: { alignItems: "center", gap: 6 },
  rejectionBox: {
    borderRadius: RADIUS.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 10,
  },
  cardActions: {
    alignItems: "center",
    gap: 8,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  smallBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  sheetBody: { gap: 12 },
  detailCard: {
    borderRadius: RADIUS.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    gap: 4,
  },
  flexOne: { flex: 1 },
})
