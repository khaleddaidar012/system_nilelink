/**
 * MOB-013 — Shared State Components (`Loading`, `Empty`, `Offline`, `Error`, `OfflineStatusBar`)
 * aligned 100% to Figma `4:67508` (`State · Loading`) and Lucide `1.75` stroke iconography.
 *
 * - Strictly distinguishes Empty from Error states.
 * - Never renders cached balances as live; always labels cached data with last-updated timestamp.
 * - Full Arabic RTL / English LTR and Light / Dark NileLink palette support.
 */

import React, { useEffect, useRef } from "react"
import { Animated, Easing, Platform, StyleSheet, View } from "react-native"
import { FigmaActionButton } from "../navigation/StickyActionBar"
import { AppCard, AppText, StateBanner, StatusBadge } from "../ui"
import { AppIcon } from "../ui/AppIcon"
import { isRtlLocale, TRANSLATIONS, type AppLocale } from "../../i18n/translations"
import { formatDateDMY } from "../../theme/formatting"
import { getPalette, LAYOUT, RADIUS, SPACING, type ResolvedTheme } from "../../theme/tokens"

const USE_NATIVE_DRIVER = Platform.OS !== "web"

export function LoadingSkeletonState({
  resolvedTheme,
  rows = 3,
  variant = "dashboard",
}: {
  resolvedTheme: ResolvedTheme
  rows?: number
  variant?: "dashboard" | "list"
}) {
  const palette = getPalette(resolvedTheme)
  const shimmer = useRef(new Animated.Value(0.45)).current

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(shimmer, {
          toValue: 0.92,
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

  // Exact Figma `4:67508` State · Loading skeleton geometry
  if (variant === "dashboard") {
    return (
      <View accessibilityRole="progressbar" style={styles.figmaSkeletonStack}>
        <Animated.View
          style={[
            styles.skelTopBar,
            { backgroundColor: palette.subtle, opacity: shimmer },
          ]}
        />
        <Animated.View
          style={[
            styles.skelHeroCard,
            { backgroundColor: palette.subtle, opacity: shimmer },
          ]}
        />
        <View style={styles.skelFourRow}>
          {[0, 1, 2, 3].map((i) => (
            <Animated.View
              key={i}
              style={[
                styles.skelQuickTile,
                { backgroundColor: palette.subtle, opacity: shimmer },
              ]}
            />
          ))}
        </View>
        <View style={styles.skelGridTwo}>
          {[0, 1, 2, 3].map((i) => (
            <Animated.View
              key={i}
              style={[
                styles.skelGridCard,
                { backgroundColor: palette.subtle, opacity: shimmer },
              ]}
            />
          ))}
        </View>
      </View>
    )
  }

  return (
    <View accessibilityRole="progressbar" style={styles.skeletonList}>
      {Array.from({ length: rows }, (_, idx) => (
        <Animated.View
          key={idx}
          style={[
            styles.skelRowBlock,
            { backgroundColor: palette.subtle, opacity: shimmer },
          ]}
        />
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
      <View style={[styles.iconTile, { backgroundColor: palette.surface, borderColor: palette.borderStrong }]}>
        <AppIcon name="container" size={28} color={palette.textSecondary} />
      </View>
      <AppText variant="h2" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align="center">
        {title}
      </AppText>
      <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align="center">
        {description}
      </AppText>
      {actionLabel && onActionPress ? (
        <View style={styles.actionWrap}>
          <FigmaActionButton
            label={actionLabel}
            variant="primary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={onActionPress}
          />
        </View>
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
      <View style={[styles.iconTile, { backgroundColor: palette.dangerSoft, borderColor: palette.danger }]}>
        <AppIcon name="info" size={28} color={palette.danger} />
      </View>
      <AppText variant="h2" tone="danger" locale={locale} resolvedTheme={resolvedTheme} align="center">
        {title}
      </AppText>
      <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align="center">
        {description}
      </AppText>
      <View style={styles.actionWrap}>
        <FigmaActionButton
          label={retryLabel}
          variant="primary"
          locale={locale}
          resolvedTheme={resolvedTheme}
          onPress={onRetry}
        />
      </View>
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
      <View style={[styles.iconTile, { backgroundColor: palette.warningSoft, borderColor: palette.warning }]}>
        <AppIcon name="wifi-off" size={28} color={palette.warning} />
      </View>
      <AppText variant="h2" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align="center">
        {t.offlineFirstRunTitle}
      </AppText>
      <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align="center">
        {t.offlineFirstRunBody}
      </AppText>
      <View style={styles.actionWrap}>
        <FigmaActionButton
          label={t.stateRetryButton}
          variant="primary"
          locale={locale}
          resolvedTheme={resolvedTheme}
          onPress={onRetry}
        />
      </View>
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
      <View style={[styles.statusLeft, { flexDirection: rowDirection }]}>
        <AppIcon
          name={isOffline ? "wifi-off" : "clock"}
          size={16}
          color={isOffline ? palette.warning : palette.info}
        />
        <StatusBadge
          label={isOffline ? t.offlineBarBadge : t.offlineSyncingBadge}
          tone={isOffline ? "warning" : "info"}
          locale={locale}
          resolvedTheme={resolvedTheme}
          showDot={false}
        />
      </View>
      {pendingUploadsCount > 0 && (
        <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} latinDigits>
          {t.offlineQueuedCountLabel}: {pendingUploadsCount}
        </AppText>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  figmaSkeletonStack: {
    gap: 16,
  },
  skelTopBar: {
    height: 64,
    borderRadius: 16,
    width: "100%",
  },
  skelHeroCard: {
    height: 190,
    borderRadius: 20,
    width: "100%",
  },
  skelFourRow: {
    flexDirection: "row",
    gap: 8,
  },
  skelQuickTile: {
    flex: 1,
    height: 84,
    borderRadius: 16,
  },
  skelGridTwo: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  skelGridCard: {
    width: "48%",
    height: 120,
    borderRadius: 16,
  },
  skeletonList: {
    gap: 12,
  },
  skelRowBlock: {
    height: 76,
    borderRadius: 14,
    width: "100%",
  },
  centeredCard: {
    alignItems: "center",
    paddingVertical: SPACING.xxl,
    gap: SPACING.md,
  },
  iconTile: {
    width: 68,
    height: 68,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  actionWrap: {
    width: "100%",
    marginTop: 4,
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
  statusLeft: {
    alignItems: "center",
    gap: 8,
  },
})
