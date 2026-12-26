/**
 * MOB-008 — Guest · Service Detail Screen (100% Pixel-Faithful to Figma `4:49789`).
 *
 * Exact Figma structure:
 * - `Header · Back` with centered service name + Share icon button
 * - Large `accent-soft` `rounded-[24px]` banner (`p: 28`) with centered `72x72` icon tile
 * - 32px Headline (`FCL وLCL من كل الموانئ المصرية`) + 16px Description
 * - 4 crisp icon rows (`check-circle`, `map-pin`, `shield-check`, `container`)
 * - Sticky bottom action bar (`اطلب عرض سعر مفصّل` + `quotes` icon) validating availability
 *   via `resolveQuoteServiceHandoff` (never forwards unavailable or stale service keys)
 */

import React from "react"
import { ScrollView, Share, StyleSheet, View } from "react-native"
import { FigmaBackHeader } from "../components/navigation/GuestHeader"
import { FigmaActionButton, StickyActionBar } from "../components/navigation/StickyActionBar"
import { AppIcon, type AppIconName } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import { StateBanner } from "../components/ui/StateBanner"
import {
  getServiceByKey,
  resolveQuoteServiceHandoff,
  type PortalRequestServiceKey,
} from "../guest/servicesCatalogCore"
import { isRtlLocale, TRANSLATIONS, type AppLocale } from "../i18n/translations"
import { getPalette, LAYOUT, type ResolvedTheme, type ThemeMode } from "../theme/tokens"

const FEATURE_ROW_ICONS: readonly AppIconName[] = [
  "check-circle",
  "map-pin",
  "shield-check",
  "container",
]

export interface GuestServiceDetailScreenProps {
  serviceKey: string | null
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onBack: () => void
  onProceedToQuote: (serviceKey: PortalRequestServiceKey) => void
}

export function GuestServiceDetailScreen({
  serviceKey,
  locale,
  resolvedTheme,
  onBack,
  onProceedToQuote,
}: GuestServiceDetailScreenProps) {
  const palette = getPalette(resolvedTheme)
  const t = TRANSLATIONS[locale]
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"

  const service = getServiceByKey(serviceKey)
  const handoff = resolveQuoteServiceHandoff(serviceKey)
  const copy = service ? (locale === "ar" ? service.ar : service.en) : null

  const handleShare = () => {
    if (!copy || !service) return
    void Share.share({
      message: `${copy.title} — NileLink Logistics\nhttps://nilelinklogistics.com/${locale}/services#${service.publicSlug}`,
    }).catch(() => undefined)
  }

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      <FigmaBackHeader
        title={copy?.title ?? t.guestDetailTitle}
        locale={locale}
        resolvedTheme={resolvedTheme}
        onBackPress={onBack}
        trailingIcon="share"
        trailingLabel={locale === "ar" ? "مشاركة" : "Share"}
        onTrailingPress={handleShare}
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {!service || !copy || !handoff.allowed ? (
          <StateBanner
            tone="warning"
            title={t.guestDetailTitle}
            message={t.guestDetailUnavailableBanner}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        ) : (
          <>
            {/* Rounded 24px Accent-Soft Visual Banner */}
            <View style={[styles.heroBanner, { backgroundColor: palette.accentSoft }]}>
              <View style={[styles.heroIconTile, { backgroundColor: palette.accentSoft }]}>
                <AppIcon name={service.iconName} size={32} color={palette.accent} />
              </View>
            </View>

            <AppText
              variant="display"
              tone="primary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              style={styles.detailHeadline}
            >
              {copy.detailHeadline}
            </AppText>

            <AppText
              variant="body"
              tone="secondary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              style={styles.detailDesc}
            >
              {copy.detailedDescription}
            </AppText>

            {/* 4 Clean Figma Feature Rows */}
            <View style={styles.rowsStack}>
              {copy.features.map((feat, idx) => (
                <View
                  key={feat}
                  style={[styles.featureRow, { flexDirection: rowDirection }]}
                >
                  <AppIcon
                    name={FEATURE_ROW_ICONS[idx] ?? "check-circle"}
                    size={22}
                    color={palette.textSecondary}
                  />
                  <View style={styles.flexOne}>
                    <AppText
                      variant="body"
                      tone="primary"
                      locale={locale}
                      resolvedTheme={resolvedTheme}
                      style={styles.featureText}
                    >
                      {feat}
                    </AppText>
                  </View>
                </View>
              ))}
            </View>
          </>
        )}
      </ScrollView>

      <StickyActionBar resolvedTheme={resolvedTheme}>
        {handoff.allowed && handoff.sanitizedServiceKey ? (
          <FigmaActionButton
            label={locale === "ar" ? "اطلب عرض سعر مفصّل" : "Get an itemised quote"}
            variant="primary"
            icon="quotes"
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => onProceedToQuote(handoff.sanitizedServiceKey!)}
          />
        ) : (
          <FigmaActionButton
            label={t.guestServicesResetFiltersBtn}
            variant="secondary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={onBack}
          />
        )}
      </StickyActionBar>
    </View>
  )
}

/**
 * Clean public handoff placeholder for `guest_track` until MOB-010 implements full tracking.
 */
export function GuestHandoffPlaceholderScreen({
  selectedServiceKey,
  locale,
  resolvedTheme,
  onBack,
  onBrowseServices,
}: {
  kind: "quote" | "track"
  selectedServiceKey: PortalRequestServiceKey | null
  locale: AppLocale
  resolvedTheme: ResolvedTheme
  onBack: () => void
  onBrowseServices: () => void
}) {
  const palette = getPalette(resolvedTheme)
  const t = TRANSLATIONS[locale]
  void selectedServiceKey

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      <FigmaBackHeader
        title={t.guestTrackHandoffTitle}
        locale={locale}
        resolvedTheme={resolvedTheme}
        onBackPress={onBack}
      />
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <StateBanner
          tone="info"
          title={t.guestTrackHandoffTitle}
          message={t.guestTrackMob010Notice}
          locale={locale}
          resolvedTheme={resolvedTheme}
        />
        <FigmaActionButton
          label={t.guestBrowseAllServicesBtn}
          variant="secondary"
          locale={locale}
          resolvedTheme={resolvedTheme}
          onPress={onBrowseServices}
        />
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: LAYOUT.screenPadding,
    paddingTop: 12,
    paddingBottom: 24,
    gap: 16,
  },
  heroBanner: {
    borderRadius: 24,
    padding: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  heroIconTile: {
    width: 72,
    height: 72,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  detailHeadline: {
    fontSize: 32,
    lineHeight: 42,
    fontWeight: "600",
  },
  detailDesc: {
    fontSize: 16,
    lineHeight: 26,
  },
  rowsStack: {
    gap: 4,
    marginTop: 4,
  },
  featureRow: {
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
  },
  flexOne: {
    flex: 1,
  },
  featureText: {
    fontSize: 14,
    lineHeight: 24,
  },
})
