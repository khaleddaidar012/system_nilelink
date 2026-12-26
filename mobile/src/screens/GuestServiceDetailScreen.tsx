/**
 * MOB-008 — Guest · Service Detail Screen (plus Guest Quote/Track Handoff Shells).
 *
 * - Displays complete Arabic & English details for a selected published service.
 * - Sticky bottom action button validates availability via `resolveQuoteServiceHandoff`
 *   before passing the canonical `serviceKey` to the Quote form (never forwards stale IDs).
 * - Returning back preserves `selectedServiceKey` in Guest Home / Guest Services.
 */

import React from "react"
import { Pressable, StyleSheet, View } from "react-native"
import {
  AppButton,
  AppCard,
  AppHeader,
  AppText,
  ScreenContainer,
  StateBanner,
  StatusBadge,
} from "../components/ui"
import {
  getServiceByKey,
  resolveQuoteServiceHandoff,
  type PortalRequestServiceKey,
  type PublishedServiceItem,
} from "../guest/servicesCatalogCore"
import { isRtlLocale, TRANSLATIONS, type AppLocale } from "../i18n/translations"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  SPACING,
  type ResolvedTheme,
  type ThemeMode,
} from "../theme/tokens"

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
  themeMode,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onBack,
  onProceedToQuote,
}: GuestServiceDetailScreenProps) {
  const palette = getPalette(resolvedTheme)
  const t = TRANSLATIONS[locale]
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"

  const service: PublishedServiceItem | null = getServiceByKey(serviceKey)
  const handoff = resolveQuoteServiceHandoff(serviceKey)
  const copy = service ? (locale === "ar" ? service.ar : service.en) : null

  const headerTrailing = (
    <View style={[styles.quickGroup, { flexDirection: rowDirection }]}>
      <Pressable
        accessibilityRole="button"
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
  )

  return (
    <ScreenContainer
      resolvedTheme={resolvedTheme}
      header={
        <AppHeader
          title={copy?.title ?? t.guestDetailTitle}
          locale={locale}
          resolvedTheme={resolvedTheme}
          onBackPress={onBack}
          trailing={headerTrailing}
        />
      }
      footer={
        handoff.allowed && handoff.sanitizedServiceKey ? (
          <AppButton
            label={t.guestDetailQuoteCta}
            variant="primary"
            trailingGlyph="forward"
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => onProceedToQuote(handoff.sanitizedServiceKey!)}
          />
        ) : (
          <AppButton
            label={t.guestServicesResetFiltersBtn}
            variant="outline"
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={onBack}
          />
        )
      }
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
          {/* Hero Summary Card */}
          <AppCard resolvedTheme={resolvedTheme} variant="elevated">
            <View style={[styles.metaRow, { flexDirection: rowDirection }]}>
              <StatusBadge
                label={service.codeBadge}
                tone="accent"
                locale="en"
                resolvedTheme={resolvedTheme}
              />
              <StatusBadge
                label={`${t.guestDetailServiceKeyLabel}: ${service.serviceKey}`}
                tone="info"
                locale={locale}
                resolvedTheme={resolvedTheme}
                showDot={false}
              />
            </View>

            <AppText variant="h1" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
              {copy.title}
            </AppText>
            <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
              {copy.detailedDescription}
            </AppText>
          </AppCard>

          {/* Service Features */}
          <AppCard resolvedTheme={resolvedTheme}>
            <AppText variant="h2" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
              {t.guestDetailFeaturesTitle}
            </AppText>
            <View style={styles.listGap}>
              {copy.features.map((feat) => (
                <View key={feat} style={[styles.bulletRow, { flexDirection: rowDirection }]}>
                  <View style={[styles.checkBadge, { backgroundColor: palette.accentSoft }]}>
                    <AppText variant="label" tone="accent" locale="en" resolvedTheme={resolvedTheme} align="center">
                      ✓
                    </AppText>
                  </View>
                  <View style={styles.flexOne}>
                    <AppText variant="body" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                      {feat}
                    </AppText>
                  </View>
                </View>
              ))}
            </View>
          </AppCard>

          {/* Required Documents & Operational Highlights */}
          <AppCard resolvedTheme={resolvedTheme}>
            <AppText variant="h2" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
              {t.guestDetailDocumentsTitle}
            </AppText>
            <View style={styles.listGap}>
              {copy.requiredDocuments.map((doc) => (
                <View key={doc} style={[styles.bulletRow, { flexDirection: rowDirection }]}>
                  <View style={[styles.dot, { backgroundColor: palette.accent }]} />
                  <View style={styles.flexOne}>
                    <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                      {doc}
                    </AppText>
                  </View>
                </View>
              ))}
            </View>
          </AppCard>

          <AppCard resolvedTheme={resolvedTheme} variant="subtle">
            <View style={styles.highlightBlock}>
              <AppText variant="label" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
                {t.guestDetailBestForLabel}
              </AppText>
              <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                {copy.bestFor}
              </AppText>
            </View>
            <View style={styles.highlightBlock}>
              <AppText variant="label" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
                {t.guestDetailTransitLabel}
              </AppText>
              <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {copy.transitNote}
              </AppText>
            </View>
          </AppCard>
        </>
      )}
    </ScreenContainer>
  )
}

/**
 * Clean public handoff view for `guest_quote` and `guest_track` routes until
 * MOB-009 (Quick Quote) and MOB-010 (Guest Tracking) expand them into full interactive flows.
 */
export function GuestHandoffPlaceholderScreen({
  kind,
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
  const t = TRANSLATIONS[locale]
  const service = getServiceByKey(selectedServiceKey)
  const copy = service ? (locale === "ar" ? service.ar : service.en) : null

  return (
    <ScreenContainer
      resolvedTheme={resolvedTheme}
      header={
        <AppHeader
          title={kind === "quote" ? t.guestQuoteHandoffTitle : t.guestTrackHandoffTitle}
          locale={locale}
          resolvedTheme={resolvedTheme}
          onBackPress={onBack}
        />
      }
    >
      <AppCard resolvedTheme={resolvedTheme} variant="elevated">
        <AppText variant="h1" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
          {kind === "quote" ? t.guestQuoteHandoffTitle : t.guestTrackHandoffTitle}
        </AppText>
        <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
          {kind === "quote" ? t.guestQuoteHandoffSubtitle : t.guestTrackHandoffSubtitle}
        </AppText>

        {kind === "quote" ? (
          service && copy ? (
            <StateBanner
              tone="positive"
              title={t.guestQuoteSelectedServiceLabel}
              message={`${copy.title} (${service.serviceKey})`}
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          ) : (
            <StateBanner
              tone="info"
              message={t.guestQuoteNoServiceSelected}
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          )
        ) : null}

        <StateBanner
          tone="info"
          message={kind === "quote" ? t.guestQuoteMob009Notice : t.guestTrackMob010Notice}
          locale={locale}
          resolvedTheme={resolvedTheme}
        />

        <AppButton
          label={t.guestBrowseAllServicesBtn}
          variant="secondary"
          locale={locale}
          resolvedTheme={resolvedTheme}
          onPress={onBrowseServices}
        />
      </AppCard>
    </ScreenContainer>
  )
}

const styles = StyleSheet.create({
  quickGroup: {
    alignItems: "center",
    gap: SPACING.xs,
  },
  quickPill: {
    minHeight: LAYOUT.minTouchTarget,
    minWidth: LAYOUT.minTouchTarget,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  metaRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
    flexWrap: "wrap",
  },
  listGap: {
    gap: SPACING.sm,
  },
  bulletRow: {
    alignItems: "center",
    gap: SPACING.sm,
  },
  checkBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  flexOne: {
    flex: 1,
  },
  highlightBlock: {
    gap: 4,
  },
})
