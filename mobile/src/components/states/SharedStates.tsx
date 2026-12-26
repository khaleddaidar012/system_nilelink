/**
 * MOB-013 — Shared State Components (`Loading`, `Empty`, `Offline`, `Error`, `OfflineStatusBar`).
 *
 * Reusable across all Customer, Staff, and Accounting screens (`MOB-014`..`MOB-042`):
 * - Strictly distinguishes Empty from Error states.
 * - Never renders cached balances as live; always labels cached data with last-updated timestamp.
 * - Full Arabic RTL / English LTR and Light / Dark NileLink palette support.
 */

import React, { useEffect, useRef } from "react"
import { Animated, Easing, Platform, StyleSheet, View } from "react-native"
import { AppButton, AppCard, AppText, StateBanner, StatusBadge } from "../ui"
import { isRtlLocale, TRANSLATIONS, type AppLocale } from "../../i18n/translations"
import { formatDateDMY } from "../../theme/formatting"
import { getPalette, LAYOUT, RADIUS, SPACING, type ResolvedTheme } from "../../theme/tokens"

const USE_NATIVE_DRIVER = Platform.OS !== "web"

export function LoadingSkeletonState({
  resolvedTheme,
  rows = 3,
}: {
  resolvedTheme: ResolvedTheme
  rows?: number
}) {
  const palette = getPalette(resolvedTheme)
  const shimmer = useRef(new Animated.Value(0.45)).current

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(shimmer, {
          toValue: 0.9,
          duration: 750,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(shimmer, {
          toValue: 0.45,
          duration: 750,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]),
    )
    anim.start()
    return () => anim.stop()
  }, [shimmer])

  return (
    <View accessibilityRole="progressbar" style={styles.skeletonList}>
      {Array.from({ length: rows }, (_, idx) => (
        <AppCard key={idx} resolvedTheme={resolvedTheme}>
          <Animated.View
            style={[
              styles.skelBar,
              { width: "42%", height: 12, backgroundColor: palette.subtle, opacity: shimmer },
            ]}
          />
          <Animated.View
            style={[
              styles.skelBar,
              { width: "86%", height: 16, backgroundColor: palette.subtle, opacity: shimmer },
            ]}
          />
          <Animated.View
            style={[
              styles.skelBar,
              { width: "64%", height: 12, backgroundColor: palette.subtle, opacity: shimmer },
            ]}
          />
        </AppCard>
      ))}
    </View>
  )
}

export function EmptyStateView({
  title,
  description,
  actionLabel,
  onActionPress,
  locale,
  resolvedTheme,
}: {
  title: string
  description: string
  actionLabel?: string
  onActionPress?: () => void
  locale: AppLocale
  resolvedTheme: ResolvedTheme
}) {
  const palette = getPalette(resolvedTheme)
  return (
    <AppCard resolvedTheme={resolvedTheme} variant="elevated" style={styles.centeredCard}>
      <View style={[styles.iconCircle, { backgroundColor: palette.surface, borderColor: palette.borderStrong }]}>
        <AppText variant="h1" tone="tertiary" locale="en" resolvedTheme={resolvedTheme} align="center">
          ○
        </AppText>
      </View>
      <AppText variant="h2" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align="center">
        {title}
      </AppText>
      <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align="center">
        {description}
      </AppText>
      {actionLabel && onActionPress ? (
        <AppButton
          label={actionLabel}
          variant="primary"
          trailingGlyph="forward"
          locale={locale}
          resolvedTheme={resolvedTheme}
          onPress={onActionPress}
        />
      ) : null}
    </AppCard>
  )
}

export function ErrorStateView({
  title,
  description,
  retryLabel,
  onRetry,
  locale,
  resolvedTheme,
}: {
  title: string
  description: string
  retryLabel: string
  onRetry: () => void
  locale: AppLocale
  resolvedTheme: ResolvedTheme
}) {
  const palette = getPalette(resolvedTheme)
  return (
    <AppCard resolvedTheme={resolvedTheme} variant="elevated" style={styles.centeredCard}>
      <View style={[styles.iconCircle, { backgroundColor: palette.dangerSoft, borderColor: palette.danger }]}>
        <AppText variant="h1" tone="danger" locale="en" resolvedTheme={resolvedTheme} align="center">
          !
        </AppText>
      </View>
      <AppText variant="h2" tone="danger" locale={locale} resolvedTheme={resolvedTheme} align="center">
        {title}
      </AppText>
      <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align="center">
        {description}
      </AppText>
      <AppButton
        label={retryLabel}
        variant="primary"
        locale={locale}
        resolvedTheme={resolvedTheme}
        onPress={onRetry}
      />
    </AppCard>
  )
}

export function OfflineStateView({
  hasCachedData,
  cachedAtIso,
  containsFinancialBalances = false,
  onRetry,
  locale,
  resolvedTheme,
}: {
  hasCachedData: boolean
  cachedAtIso?: string | null
  containsFinancialBalances?: boolean
  onRetry: () => void
  locale: AppLocale
  resolvedTheme: ResolvedTheme
}) {
  const palette = getPalette(resolvedTheme)
  const t = TRANSLATIONS[locale]
  const formattedDate = cachedAtIso ? formatDateDMY(cachedAtIso) : ""
  const formattedTime = cachedAtIso ? cachedAtIso.slice(11, 16) : ""

  if (hasCachedData) {
    const datedNote = containsFinancialBalances
      ? `${t.offlineCachedBalancesWarning} (${formattedDate} ${formattedTime})`
      : `${t.offlineCachedSubtitle} (${formattedDate} ${formattedTime})`
    return (
      <StateBanner
        tone="warning"
        title={t.offlineCachedTitle}
        message={datedNote}
        locale={locale}
        resolvedTheme={resolvedTheme}
      />
    )
  }

  return (
    <AppCard resolvedTheme={resolvedTheme} variant="elevated" style={styles.centeredCard}>
      <View style={[styles.iconCircle, { backgroundColor: palette.warningSoft, borderColor: palette.warning }]}>
        <AppText variant="h2" tone="warning" locale="en" resolvedTheme={resolvedTheme} align="center">
          ✕
        </AppText>
      </View>
      <AppText variant="h2" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align="center">
        {t.offlineFirstRunTitle}
      </AppText>
      <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align="center">
        {t.offlineFirstRunBody}
      </AppText>
      <AppButton
        label={t.stateRetryButton}
        variant="primary"
        locale={locale}
        resolvedTheme={resolvedTheme}
        onPress={onRetry}
      />
    </AppCard>
  )
}

export function OfflineStatusBar({
  isOffline,
  pendingUploadsCount,
  locale,
  resolvedTheme,
}: {
  isOffline: boolean
  pendingUploadsCount: number
  locale: AppLocale
  resolvedTheme: ResolvedTheme
}) {
  if (!isOffline && pendingUploadsCount === 0) return null
  const palette = getPalette(resolvedTheme)
  const t = TRANSLATIONS[locale]
  const rowDirection = isRtlLocale(locale) ? "row-reverse" : "row"

  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.statusBar,
        {
          flexDirection: rowDirection,
          backgroundColor: isOffline ? palette.warningSoft : palette.infoSoft,
          borderColor: isOffline ? palette.warning : palette.info,
        },
      ]}
    >
      <StatusBadge
        label={isOffline ? t.offlineBarBadge : t.offlineSyncingBadge}
        tone={isOffline ? "warning" : "info"}
        locale={locale}
        resolvedTheme={resolvedTheme}
      />
      {pendingUploadsCount > 0 && (
        <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} latinDigits>
          {t.offlineQueuedCountLabel}: {pendingUploadsCount}
        </AppText>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  skeletonList: {
    gap: SPACING.md,
  },
  skelBar: {
    borderRadius: RADIUS.sm,
  },
  centeredCard: {
    alignItems: "center",
    paddingVertical: SPACING.xxl,
    gap: SPACING.md,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  statusBar: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
})
