/**
 * MOB-013 — Shared States & Offline Resilience Interactive Screen.
 *
 * Demonstrates and verifies every MOB-013 requirement using the real production
 * state components, ScopedOfflineCache, and ResumableUploadQueue:
 * - Loading Skeleton, Empty (distinct from Error), Offline First Run, Offline Dated Cache
 *   (explicit non-live balance warning), and Error states.
 * - Airplane-mode resumable document upload queue with fixed Idempotency-Key (uploads once),
 *   user cancellation, strict rejection of offline financial decisions, and logout cleanup.
 */

import React, { useMemo, useRef, useState } from "react"
import { Pressable, StyleSheet, View } from "react-native"
import {
  EmptyStateView,
  ErrorStateView,
  LoadingSkeletonState,
  OfflineStateView,
  OfflineStatusBar,
} from "../components/states"
import {
  AppButton,
  AppCard,
  AppText,
  ScreenContainer,
  StateBanner,
  StatusBadge,
} from "../components/ui"
import { isRtlLocale, TRANSLATIONS, type AppLocale } from "../i18n/translations"
import {
  InMemoryKeyValueStore,
  ResumableUploadQueue,
  ScopedOfflineCache,
  type QueuedUploadItem,
} from "../offline/offlineEngineCore"
import { useConnectivityRefresh } from "../offline/useConnectivityRefresh"
import { formatCurrencyAmount } from "../theme/formatting"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  SPACING,
  type ResolvedTheme,
  type ThemeMode,
} from "../theme/tokens"

export interface SharedStatesScreenProps {
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
}

type PreviewStateTab = "loading" | "empty" | "offline_first" | "offline_cached" | "error"
const PREVIEW_USER_ID = "usr_mob013_preview"

export function SharedStatesScreen({
  locale,
  themeMode,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
}: SharedStatesScreenProps) {
  const palette = getPalette(resolvedTheme)
  const t = TRANSLATIONS[locale]
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"

  const storeRef = useRef(new InMemoryKeyValueStore())
  const removedTempFilesRef = useRef<string[]>([])
  const cacheRef = useRef(new ScopedOfflineCache(storeRef.current))
  const queueRef = useRef(
    new ResumableUploadQueue({
      store: storeRef.current,
      removeTempFile: (uri) => {
        removedTempFilesRef.current.push(uri)
      },
    }),
  )

  const [selectedTab, setSelectedTab] = useState<PreviewStateTab>("offline_cached")
  const [isOffline, setIsOffline] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [queueItems, setQueueItems] = useState<QueuedUploadItem[]>([])
  const [docCounter, setDocCounter] = useState(1)
  const [feedback, setFeedback] = useState<{ tone: "info" | "positive" | "warning" | "danger"; message: string } | null>(null)
  const [serverUploadCount, setServerUploadCount] = useState(0)

  const cachedIso = useMemo(() => "2026-12-26T12:15:00.000Z", [])

  const pendingActiveCount = queueItems.filter(
    (item) => item.status === "queued" || item.status === "uploading" || item.status === "failed",
  ).length

  const refreshQueueList = async () => {
    const list = await queueRef.current.listForAccount(PREVIEW_USER_ID)
    setQueueItems(list)
  }

  useConnectivityRefresh({
    onReconnectOrForeground: async () => {
      await refreshQueueList()
    },
  })

  const handlePullRefresh = async () => {
    setRefreshing(true)
    await refreshQueueList()
    setRefreshing(false)
  }

  const handleEnqueueDocument = async () => {
    setFeedback(null)
    const num = docCounter
    setDocCounter((n) => n + 1)
    const item = await queueRef.current.enqueueDocumentUpload({
      operationKind: "document_upload",
      userId: PREVIEW_USER_ID,
      category: "bill_of_lading",
      requestId: "req_demo_101",
      fileName: `Bill_of_Lading_${num}.pdf`,
      tempFileUri: `file:///tmp/mob013_doc_${num}.pdf`,
      sizeBytes: 245_760 + num * 1024,
    })
    await cacheRef.current.write({
      userId: PREVIEW_USER_ID,
      resource: "invoices",
      data: { invoiceNumber: "INV-2026-0041", remainingAmount: 14500, currency: "EGP" },
      containsFinancialBalances: true,
    })
    await refreshQueueList()
    setFeedback({
      tone: "info",
      message: `${item.fileName} · ${item.idempotencyKey}`,
    })
  }

  const handleTryDeferFinancial = async () => {
    try {
      await queueRef.current.enqueueDocumentUpload({
        operationKind: "financial_decision",
        userId: PREVIEW_USER_ID,
        category: "quote_accept",
        fileName: "quote.json",
        tempFileUri: "file:///tmp/quote.json",
        sizeBytes: 128,
      })
    } catch {
      setFeedback({
        tone: "danger",
        message: t.statesFinancialBlockedNotice,
      })
    }
  }

  const handleResumeUploads = async () => {
    if (isOffline) {
      setIsOffline(false)
    }
    const res = await queueRef.current.flushForAccount(PREVIEW_USER_ID, async () => {
      setServerUploadCount((c) => c + 1)
      return { ok: true }
    })
    await refreshQueueList()
    setFeedback({
      tone: "positive",
      message: `Uploaded: ${res.uploaded} · Skipped duplicates: ${res.skippedAlreadyUploaded}`,
    })
  }

  const handleCancelItem = async (attemptId: string) => {
    await queueRef.current.cancelItem(PREVIEW_USER_ID, attemptId)
    await refreshQueueList()
  }

  const handleLogoutCleanup = async () => {
    const purgedCache = await cacheRef.current.purgeAccount(PREVIEW_USER_ID)
    const purgedQueue = await queueRef.current.purgeAccountOnLogout(PREVIEW_USER_ID)
    await refreshQueueList()
    setFeedback({
      tone: "warning",
      message: `${t.statesLogoutPurgedNotice} (cache=${purgedCache}, queue=${purgedQueue.removedItems}, tempFiles=${purgedQueue.removedTempFiles})`,
    })
  }

  const tabs: Array<{ key: PreviewStateTab; label: string }> = [
    { key: "loading", label: t.statesTabLoading },
    { key: "empty", label: t.statesTabEmpty },
    { key: "offline_first", label: t.statesTabOfflineFirst },
    { key: "offline_cached", label: t.statesTabOfflineCached },
    { key: "error", label: t.statesTabError },
  ]

  return (
    <ScreenContainer
      resolvedTheme={resolvedTheme}
      refreshing={refreshing}
      onRefresh={() => void handlePullRefresh()}
    >
      {/* Header & Quick Locale/Theme Controls */}
      <View style={styles.heroBlock}>
        <View style={[styles.topRow, { flexDirection: rowDirection }]}>
          <StatusBadge label="MOB-013 · Offline & States" tone="accent" locale={locale} resolvedTheme={resolvedTheme} />
          <View style={[styles.quickGroup, { flexDirection: rowDirection }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={locale === "ar" ? "Switch to English" : "التبديل إلى العربية"}
              onPress={() => onChangeLocale(locale === "ar" ? "en" : "ar")}
              style={[
                styles.quickPill,
                { backgroundColor: palette.card, borderColor: palette.borderStrong },
              ]}
            >
              <AppText variant="label" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align="center">
                {locale === "ar" ? "EN" : "عربي"}
              </AppText>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.themeLabel}
              onPress={() =>
                onChangeThemeMode(
                  themeMode === "light" ? "dark" : themeMode === "dark" ? "system" : "light",
                )
              }
              style={[
                styles.quickPill,
                { backgroundColor: palette.card, borderColor: palette.borderStrong },
              ]}
            >
              <AppText variant="label" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align="center">
                {themeMode === "system"
                  ? t.themeSystem
                  : themeMode === "dark"
                    ? t.themeDark
                    : t.themeLight}
              </AppText>
            </Pressable>
          </View>
        </View>

        <AppText variant="h1" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
          {t.statesScreenTitle}
        </AppText>
        <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
          {t.statesScreenSubtitle}
        </AppText>
      </View>

      <OfflineStatusBar
        isOffline={isOffline}
        pendingUploadsCount={pendingActiveCount}
        locale={locale}
        resolvedTheme={resolvedTheme}
      />

      {/* State Selector Pills */}
      <View style={[styles.chipWrap, { flexDirection: rowDirection }]}>
        {tabs.map((tab) => {
          const active = tab.key === selectedTab
          return (
            <Pressable
              key={tab.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => setSelectedTab(tab.key)}
              style={[
                styles.filterChip,
                {
                  backgroundColor: active ? palette.accent : palette.card,
                  borderColor: active ? palette.accent : palette.borderStrong,
                },
              ]}
            >
              <AppText
                variant="label"
                tone={active ? "onAccent" : "primary"}
                locale={locale}
                resolvedTheme={resolvedTheme}
              >
                {tab.label}
              </AppText>
            </Pressable>
          )
        })}
      </View>

      {/* Live Shared State Preview Area */}
      {selectedTab === "loading" && <LoadingSkeletonState resolvedTheme={resolvedTheme} rows={3} />}

      {selectedTab === "empty" && (
        <EmptyStateView
          title={t.statesEmptySampleTitle}
          description={t.statesEmptySampleBody}
          actionLabel={t.statesEmptySampleAction}
          onActionPress={() => setSelectedTab("loading")}
          locale={locale}
          resolvedTheme={resolvedTheme}
        />
      )}

      {selectedTab === "offline_first" && (
        <OfflineStateView
          hasCachedData={false}
          onRetry={() => setSelectedTab("loading")}
          locale={locale}
          resolvedTheme={resolvedTheme}
        />
      )}

      {selectedTab === "offline_cached" && (
        <View style={styles.cachedBlock}>
          <OfflineStateView
            hasCachedData
            cachedAtIso={cachedIso}
            containsFinancialBalances
            onRetry={() => setSelectedTab("loading")}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
          <AppCard resolvedTheme={resolvedTheme}>
            <View style={[styles.topRow, { flexDirection: rowDirection }]}>
              <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                {t.statesCachedSampleInvoiceTitle}
              </AppText>
              <StatusBadge label="Cached" tone="warning" locale={locale} resolvedTheme={resolvedTheme} />
            </View>
            <View style={[styles.topRow, { flexDirection: rowDirection }]}>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {t.statesCachedSampleInvoiceNote}
              </AppText>
              <AppText variant="mono" tone="accent" locale={locale} resolvedTheme={resolvedTheme} latinDigits>
                {formatCurrencyAmount(14500, "EGP", locale)}
              </AppText>
            </View>
          </AppCard>
        </View>
      )}

      {selectedTab === "error" && (
        <ErrorStateView
          title={t.statesErrorSampleTitle}
          description={t.statesErrorSampleBody}
          retryLabel={t.stateRetryButton}
          onRetry={() => setSelectedTab("loading")}
          locale={locale}
          resolvedTheme={resolvedTheme}
        />
      )}

      {/* Resumable Upload Queue Section */}
      <AppText variant="label" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
        {t.statesQueueSectionTitle}
      </AppText>

      <AppCard resolvedTheme={resolvedTheme} variant="elevated">
        <View style={[styles.topRow, { flexDirection: rowDirection }]}>
          <StatusBadge
            label={isOffline ? t.statesNetworkOffline : t.statesNetworkOnline}
            tone={isOffline ? "warning" : "positive"}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
          <AppText variant="mono" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} latinDigits>
            Uploads sent: {serverUploadCount}
          </AppText>
        </View>

        {feedback && (
          <StateBanner
            tone={feedback.tone}
            message={feedback.message}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        )}

        <View style={[styles.pairRow, { flexDirection: rowDirection }]}>
          <AppButton
            label={t.statesToggleAirplaneBtn}
            variant="outline"
            fullWidth={false}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => setIsOffline((prev) => !prev)}
            style={styles.flexOne}
          />
          <AppButton
            label={t.statesEnqueueDocBtn}
            variant="primary"
            fullWidth={false}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => void handleEnqueueDocument()}
            style={styles.flexOne}
          />
        </View>

        <View style={[styles.pairRow, { flexDirection: rowDirection }]}>
          <AppButton
            label={t.statesResumeUploadBtn}
            variant="secondary"
            fullWidth={false}
            disabled={pendingActiveCount === 0}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => void handleResumeUploads()}
            style={styles.flexOne}
          />
          <AppButton
            label={t.statesTryDeferFinancialBtn}
            variant="danger"
            fullWidth={false}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => void handleTryDeferFinancial()}
            style={styles.flexOne}
          />
        </View>

        {queueItems.length === 0 ? (
          <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
            {t.statesQueueEmptyNote}
          </AppText>
        ) : (
          <View style={styles.queueList}>
            {queueItems.map((item) => (
              <View
                key={item.attemptId}
                style={[
                  styles.queueItem,
                  { backgroundColor: palette.surface, borderColor: palette.border },
                ]}
              >
                <View style={[styles.topRow, { flexDirection: rowDirection }]}>
                  <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} latinDigits>
                    {item.fileName}
                  </AppText>
                  <StatusBadge
                    label={item.status}
                    tone={
                      item.status === "uploaded"
                        ? "positive"
                        : item.status === "cancelled"
                          ? "neutral"
                          : item.status === "failed"
                            ? "danger"
                            : "warning"
                    }
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    showDot={false}
                  />
                </View>
                <AppText variant="caption" tone="tertiary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                  {item.attemptId} · {item.idempotencyKey}
                </AppText>
                {(item.status === "queued" || item.status === "failed") && (
                  <AppButton
                    label={t.statesCancelUploadBtn}
                    variant="outline"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    onPress={() => void handleCancelItem(item.attemptId)}
                  />
                )}
              </View>
            ))}
          </View>
        )}

        <AppButton
          label={t.statesLogoutPurgeBtn}
          variant="outline"
          locale={locale}
          resolvedTheme={resolvedTheme}
          onPress={() => void handleLogoutCleanup()}
        />
      </AppCard>
    </ScreenContainer>
  )
}

const styles = StyleSheet.create({
  heroBlock: {
    gap: SPACING.xs,
  },
  topRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
    flexWrap: "wrap",
  },
  quickGroup: {
    alignItems: "center",
    gap: SPACING.xs,
  },
  quickPill: {
    minHeight: LAYOUT.minTouchTarget,
    minWidth: LAYOUT.minTouchTarget,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  chipWrap: {
    flexWrap: "wrap",
    gap: SPACING.sm,
  },
  filterChip: {
    minHeight: LAYOUT.minTouchTarget,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  cachedBlock: {
    gap: SPACING.md,
  },
  pairRow: {
    gap: SPACING.sm,
  },
  flexOne: {
    flex: 1,
  },
  queueList: {
    gap: SPACING.sm,
  },
  queueItem: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: SPACING.md,
    gap: SPACING.xs,
  },
})
