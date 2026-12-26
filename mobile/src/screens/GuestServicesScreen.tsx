/**
 * MOB-008 — Guest · Services Directory Screen.
 *
 * Displays the complete published NileLink Logistics catalog with:
 * - Search + category filter chips (All / Freight / Clearance / Storage & Insurance).
 * - Preserved highlight on the service last opened in Service Detail.
 * - Direct navigation to Service Detail or Quick Quote carrying the exact `serviceKey`.
 * - EmptyStateView (reused from MOB-013) when no service matches the search query.
 */

import React, { useMemo, useState } from "react"
import { Pressable, StyleSheet, View } from "react-native"
import { EmptyStateView } from "../components/states"
import {
  AppButton,
  AppCard,
  AppHeader,
  AppInput,
  AppText,
  ScreenContainer,
  StatusBadge,
} from "../components/ui"
import {
  filterPublishedServices,
  type GuestServiceCategory,
  type PortalRequestServiceKey,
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

export interface GuestServicesScreenProps {
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  selectedServiceKey: PortalRequestServiceKey | null
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onBackToHome: () => void
  onOpenServiceDetail: (serviceKey: PortalRequestServiceKey) => void
  onRequestQuoteForService: (serviceKey: PortalRequestServiceKey) => void
}

export function GuestServicesScreen({
  locale,
  themeMode,
  resolvedTheme,
  selectedServiceKey,
  onChangeLocale,
  onChangeThemeMode,
  onBackToHome,
  onOpenServiceDetail,
  onRequestQuoteForService,
}: GuestServicesScreenProps) {
  const palette = getPalette(resolvedTheme)
  const t = TRANSLATIONS[locale]
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"

  const [category, setCategory] = useState<GuestServiceCategory | "all">("all")
  const [query, setQuery] = useState("")

  const visibleServices = useMemo(
    () => filterPublishedServices({ category, query }),
    [category, query],
  )

  const categories: Array<{ key: GuestServiceCategory | "all"; label: string }> = [
    { key: "all", label: t.guestCatAll },
    { key: "freight", label: t.guestCatFreight },
    { key: "clearance", label: t.guestCatClearance },
    { key: "storage_special", label: t.guestCatStorageSpecial },
  ]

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
          title={t.guestServicesTitle}
          locale={locale}
          resolvedTheme={resolvedTheme}
          onBackPress={onBackToHome}
          trailing={headerTrailing}
        />
      }
    >
      <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
        {t.guestServicesSubtitle}
      </AppText>

      <AppInput
        label={t.guestServicesSearchLabel}
        value={query}
        onChangeText={setQuery}
        placeholder={t.guestServicesSearchPlaceholder}
        trailingActionLabel={query ? t.dsInputClear : undefined}
        onTrailingActionPress={query ? () => setQuery("") : undefined}
        locale={locale}
        resolvedTheme={resolvedTheme}
      />

      {/* Category Filter Chips */}
      <View style={[styles.chipRow, { flexDirection: rowDirection }]}>
        {categories.map((cat) => {
          const active = cat.key === category
          return (
            <Pressable
              key={cat.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => setCategory(cat.key)}
              style={[
                styles.chip,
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
                {cat.label}
              </AppText>
            </Pressable>
          )
        })}
      </View>

      {visibleServices.length === 0 ? (
        <EmptyStateView
          title={t.guestServicesEmptyTitle}
          description={t.guestServicesEmptyBody}
          actionLabel={t.guestServicesResetFiltersBtn}
          onActionPress={() => {
            setCategory("all")
            setQuery("")
          }}
          locale={locale}
          resolvedTheme={resolvedTheme}
        />
      ) : (
        <View style={styles.listStack}>
          {visibleServices.map((service) => {
            const copy = locale === "ar" ? service.ar : service.en
            const retained = selectedServiceKey === service.serviceKey
            return (
              <AppCard
                key={service.serviceKey}
                resolvedTheme={resolvedTheme}
                variant="elevated"
                style={retained ? { borderColor: palette.accent, borderWidth: 1.5 } : undefined}
              >
                <View style={[styles.metaRow, { flexDirection: rowDirection }]}>
                  <StatusBadge
                    label={service.codeBadge}
                    tone={retained ? "accent" : "neutral"}
                    locale="en"
                    resolvedTheme={resolvedTheme}
                    showDot={false}
                  />
                  {retained ? (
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

                {/* First 2 capabilities preview */}
                <View style={styles.previewBullets}>
                  {copy.features.slice(0, 2).map((feat) => (
                    <View key={feat} style={[styles.bulletRow, { flexDirection: rowDirection }]}>
                      <View style={[styles.bulletDot, { backgroundColor: palette.accent }]} />
                      <View style={styles.flexOne}>
                        <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                          {feat}
                        </AppText>
                      </View>
                    </View>
                  ))}
                </View>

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
            )
          })}
        </View>
      )}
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
  chipRow: {
    flexWrap: "wrap",
    gap: SPACING.sm,
  },
  chip: {
    minHeight: LAYOUT.minTouchTarget,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  listStack: {
    gap: SPACING.md,
  },
  metaRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
    flexWrap: "wrap",
  },
  previewBullets: {
    gap: 6,
  },
  bulletRow: {
    alignItems: "center",
    gap: SPACING.sm,
  },
  bulletDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  flexOne: {
    flex: 1,
  },
  pairRow: {
    gap: SPACING.sm,
  },
})
