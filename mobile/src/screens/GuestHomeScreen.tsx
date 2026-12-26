/**
 * MOB-008 — Guest · Home Screen.
 *
 * Public visitor entry matching NileLink Logistics' official brand identity
 * (Paper/Steel/Corten/Ember) with zero customer leakage and zero admin API calls:
 * - Official NileLink brand lockup + Language & Theme quick pills.
 * - Hero card with Request Quote & Track Shipment CTAs.
 * - Featured published services cards (opening exact Service Detail or Quote with serviceKey).
 * - Preserves & highlights `lastViewedServiceKey` when returning from Service Detail.
 * - Portal Sign In / Register entry + direct Damietta operations contact strip.
 */

import React from "react"
import { Pressable, StyleSheet, View } from "react-native"
import { NileLinkBrandLockup } from "../components/brand/NileLinkBrandLockup"
import {
  AppButton,
  AppCard,
  AppText,
  ScreenContainer,
  StatusBadge,
} from "../components/ui"
import {
  getPublishedServicesCatalog,
  NILELINK_PUBLIC_CONTACT,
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

export interface GuestHomeScreenProps {
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  lastViewedServiceKey: PortalRequestServiceKey | null
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onOpenAllServices: () => void
  onOpenServiceDetail: (serviceKey: PortalRequestServiceKey) => void
  onRequestQuoteForService: (serviceKey?: PortalRequestServiceKey) => void
  onOpenTrackShipment: () => void
  onGoToSignIn: () => void
  onGoToRegister: () => void
  onOpenSettings: () => void
}

export function GuestHomeScreen({
  locale,
  themeMode,
  resolvedTheme,
  lastViewedServiceKey,
  onChangeLocale,
  onChangeThemeMode,
  onOpenAllServices,
  onOpenServiceDetail,
  onRequestQuoteForService,
  onOpenTrackShipment,
  onGoToSignIn,
  onGoToRegister,
  onOpenSettings,
}: GuestHomeScreenProps) {
  const palette = getPalette(resolvedTheme)
  const t = TRANSLATIONS[locale]
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"

  const featuredServices: PublishedServiceItem[] = getPublishedServicesCatalog().filter(
    (item) => item.featured,
  )

  return (
    <ScreenContainer resolvedTheme={resolvedTheme}>
      {/* Top Brand Bar & Quick Controls */}
      <View style={[styles.topBar, { flexDirection: rowDirection }]}>
        <NileLinkBrandLockup resolvedTheme={resolvedTheme} size="sm" />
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

      {/* Hero Card with NileLink Corten Top Accent Rail */}
      <View
        style={[
          styles.heroCard,
          {
            backgroundColor: resolvedTheme === "dark" ? "#1A1918" : "#161616",
            borderColor: palette.borderStrong,
          },
        ]}
      >
        <View style={[styles.heroAccentBar, { backgroundColor: palette.accent }]} />
        <View style={styles.heroBody}>
          <View style={[styles.badgeRow, { flexDirection: rowDirection }]}>
            <StatusBadge
              label={t.guestHeroBadge}
              tone="accent"
              locale={locale}
              resolvedTheme="dark"
            />
          </View>
          <AppText variant="display" tone="primary" locale={locale} resolvedTheme="dark">
            {t.guestHeroTitle}
          </AppText>
          <AppText variant="body" tone="secondary" locale={locale} resolvedTheme="dark">
            {t.guestHeroSubtitle}
          </AppText>
          <View style={[styles.pairRow, { flexDirection: rowDirection }]}>
            <AppButton
              label={t.guestQuickQuoteCta}
              variant="primary"
              fullWidth={false}
              trailingGlyph="forward"
              locale={locale}
              resolvedTheme="dark"
              onPress={() => onRequestQuoteForService(lastViewedServiceKey ?? undefined)}
              style={styles.flexOne}
            />
            <AppButton
              label={t.guestTrackShipmentCta}
              variant="outline"
              fullWidth={false}
              locale={locale}
              resolvedTheme="dark"
              onPress={onOpenTrackShipment}
              style={styles.flexOne}
            />
          </View>
        </View>
      </View>

      {/* Featured Published Services Header */}
      <View style={[styles.sectionHeader, { flexDirection: rowDirection }]}>
        <AppText variant="h2" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
          {t.guestFeaturedTitle}
        </AppText>
        <Pressable
          accessibilityRole="button"
          onPress={onOpenAllServices}
          style={styles.inlineLink}
        >
          <AppText variant="bodyStrong" tone="accent" locale={locale} resolvedTheme={resolvedTheme}>
            {t.guestBrowseAllServicesBtn}
          </AppText>
        </Pressable>
      </View>

      {/* Featured Services Cards */}
      <View style={styles.cardsStack}>
        {featuredServices.map((service) => {
          const copy = locale === "ar" ? service.ar : service.en
          const isLastViewed = lastViewedServiceKey === service.serviceKey
          return (
            <Pressable
              key={service.serviceKey}
              accessibilityRole="button"
              onPress={() => onOpenServiceDetail(service.serviceKey)}
            >
              <AppCard
                resolvedTheme={resolvedTheme}
                variant="elevated"
                style={
                  isLastViewed
                    ? { borderColor: palette.accent, borderWidth: 1.5 }
                    : undefined
                }
              >
                <View style={[styles.cardTopRow, { flexDirection: rowDirection }]}>
                  <StatusBadge
                    label={service.codeBadge}
                    tone={isLastViewed ? "accent" : "neutral"}
                    locale="en"
                    resolvedTheme={resolvedTheme}
                    showDot={false}
                  />
                  {isLastViewed ? (
                    <StatusBadge
                      label={t.guestLastViewedBadge}
                      tone="positive"
                      locale={locale}
                      resolvedTheme={resolvedTheme}
                    />
                  ) : null}
                </View>

                <AppText variant="h2" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                  {copy.title}
                </AppText>
                <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                  {copy.shortDescription}
                </AppText>

                <View style={[styles.pairRow, { flexDirection: rowDirection }]}>
                  <AppButton
                    label={t.guestViewDetailsBtn}
                    variant="secondary"
                    fullWidth={false}
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    onPress={() => onOpenServiceDetail(service.serviceKey)}
                    style={styles.flexOne}
                  />
                  <AppButton
                    label={t.guestRequestServiceQuoteBtn}
                    variant="primary"
                    fullWidth={false}
                    trailingGlyph="forward"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    onPress={() => onRequestQuoteForService(service.serviceKey)}
                    style={styles.flexOne}
                  />
                </View>
              </AppCard>
            </Pressable>
          )
        })}
      </View>

      <AppButton
        label={t.guestBrowseAllServicesBtn}
        variant="outline"
        trailingGlyph="forward"
        locale={locale}
        resolvedTheme={resolvedTheme}
        onPress={onOpenAllServices}
      />

      {/* Portal Sign In / Register Card */}
      <AppCard resolvedTheme={resolvedTheme} variant="subtle">
        <AppText variant="h2" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
          {t.guestPortalAccessTitle}
        </AppText>
        <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
          {t.guestPortalAccessSubtitle}
        </AppText>
        <View style={[styles.pairRow, { flexDirection: rowDirection }]}>
          <AppButton
            label={t.workspaceGoToSignIn}
            variant="primary"
            fullWidth={false}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={onGoToSignIn}
            style={styles.flexOne}
          />
          <AppButton
            label={t.workspaceGoToRegister}
            variant="secondary"
            fullWidth={false}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={onGoToRegister}
            style={styles.flexOne}
          />
        </View>
      </AppCard>

      {/* Public Damietta Contact & Settings Footer */}
      <AppCard resolvedTheme={resolvedTheme}>
        <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
          {t.guestContactTitle}
        </AppText>
        <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
          {t.guestContactSubtitle}
        </AppText>
        <View style={[styles.contactMetaRow, { flexDirection: rowDirection }]}>
          <AppText variant="mono" tone="accent" locale="en" resolvedTheme={resolvedTheme} latinDigits>
            {NILELINK_PUBLIC_CONTACT.phone}
          </AppText>
          <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme}>
            {NILELINK_PUBLIC_CONTACT.email}
          </AppText>
        </View>
        <AppButton
          label={t.workspaceOpenSettings}
          variant="outline"
          locale={locale}
          resolvedTheme={resolvedTheme}
          onPress={onOpenSettings}
        />
      </AppCard>
    </ScreenContainer>
  )
}

const styles = StyleSheet.create({
  topBar: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
  },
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
  heroCard: {
    borderRadius: LAYOUT.cardRadiusLarge,
    borderWidth: 1,
    overflow: "hidden",
  },
  heroAccentBar: {
    height: 4,
    width: "100%",
  },
  heroBody: {
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  badgeRow: {
    alignItems: "center",
  },
  sectionHeader: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
  },
  inlineLink: {
    minHeight: LAYOUT.minTouchTarget,
    justifyContent: "center",
    paddingHorizontal: SPACING.xs,
  },
  cardsStack: {
    gap: SPACING.md,
  },
  cardTopRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
    flexWrap: "wrap",
  },
  pairRow: {
    gap: SPACING.sm,
  },
  flexOne: {
    flex: 1,
  },
  contactMetaRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
    flexWrap: "wrap",
  },
})
