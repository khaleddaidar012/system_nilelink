/**
 * MOB-008 — Guest · Services Screen (100% Pixel-Faithful to Figma `4:49437`).
 *
 * Exact Figma structure:
 * - `Header · Guest` (`الخدمات` / `Services` + language pill)
 * - 24px Headline: `كل خدمة محتاجها شحنتك — من جهة واحدة.`
 * - Clean vertical stack of 6 service list rows (`rounded-[14px]`, `px: 14, py: 12`,
 *   `40x40` `accent-soft` icon tile + 16px title + 12px concise subtitle + chevron)
 * - Highlights `selectedServiceKey` softly when returning from Service Detail
 * - Persistent 5-tab `GuestBottomNav` (`Services` active)
 */

import React from "react"
import { Pressable, ScrollView, StyleSheet, View } from "react-native"
import { GuestBottomNav, type GuestTabKey } from "../components/navigation/GuestBottomNav"
import { GuestHeader } from "../components/navigation/GuestHeader"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import {
  getPublishedServicesCatalog,
  type PortalRequestServiceKey,
} from "../guest/servicesCatalogCore"
import { isRtlLocale, type AppLocale } from "../i18n/translations"
import {
  getPalette,
  LAYOUT,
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
  onRequestQuoteForService: (serviceKey?: PortalRequestServiceKey) => void
  onOpenTrackShipment: () => void
  onGoToSignIn: () => void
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
  onOpenTrackShipment,
  onGoToSignIn,
}: GuestServicesScreenProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"

  // Show the 6 primary published service rows matching Figma `4:49437`
  const services = getPublishedServicesCatalog().filter(
    (s) => s.serviceKey !== "general_inquiry",
  )

  const handleSelectTab = (tab: GuestTabKey) => {
    if (tab === "guest_services") return
    if (tab === "guest_home") onBackToHome()
    else if (tab === "guest_track") onOpenTrackShipment()
    else if (tab === "guest_quote") onRequestQuoteForService(selectedServiceKey ?? undefined)
    else if (tab === "auth_signin") onGoToSignIn()
  }

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      <GuestHeader
        variant="title"
        title={locale === "ar" ? "الخدمات" : "Services"}
        locale={locale}
        themeMode={themeMode}
        resolvedTheme={resolvedTheme}
        onChangeLocale={onChangeLocale}
        onChangeThemeMode={onChangeThemeMode}
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <AppText
          variant="h1"
          tone="primary"
          locale={locale}
          resolvedTheme={resolvedTheme}
          style={styles.headline}
        >
          {locale === "ar"
            ? "كل خدمة محتاجها شحنتك — من جهة واحدة."
            : "Every service your cargo needs — one contact."}
        </AppText>

        {services.map((service) => {
          const copy = locale === "ar" ? service.ar : service.en
          const isSelected = selectedServiceKey === service.serviceKey
          return (
            <Pressable
              key={service.serviceKey}
              accessibilityRole="button"
              accessibilityLabel={copy.title}
              onPress={() => onOpenServiceDetail(service.serviceKey)}
              style={({ pressed }) => [
                styles.serviceRow,
                {
                  flexDirection: rowDirection,
                  backgroundColor: palette.card,
                  borderColor: isSelected ? palette.accent : palette.border,
                  opacity: pressed ? 0.88 : 1,
                },
              ]}
            >
              <View style={[styles.iconTile, { backgroundColor: palette.accentSoft }]}>
                <AppIcon name={service.iconName} size={22} color={palette.accent} />
              </View>

              <View style={[styles.copyCol, { alignItems: rtl ? "flex-end" : "flex-start" }]}>
                <AppText
                  variant="title"
                  tone="primary"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  style={styles.rowTitle}
                >
                  {copy.title}
                </AppText>
                <AppText
                  variant="caption"
                  tone="secondary"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  style={styles.rowSub}
                >
                  {copy.shortDescription}
                </AppText>
              </View>

              <AppIcon
                name={rtl ? "chevron-left" : "chevron-right"}
                size={18}
                color={palette.textTertiary}
              />
            </Pressable>
          )
        })}
      </ScrollView>

      <GuestBottomNav
        activeTab="guest_services"
        locale={locale}
        resolvedTheme={resolvedTheme}
        onSelectTab={handleSelectTab}
      />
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
    gap: 14,
  },
  headline: {
    fontSize: 24,
    lineHeight: 34,
    fontWeight: "600",
    marginBottom: 2,
  },
  serviceRow: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    alignItems: "center",
    gap: 12,
  },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  copyCol: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontSize: 16,
    lineHeight: 26,
    fontWeight: "600",
  },
  rowSub: {
    fontSize: 12,
    lineHeight: 20,
  },
})
