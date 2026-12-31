/**
 * MOB-008 — Guest · Home Screen (100% Pixel-Faithful to Figma `4:48873` & `4:48396`).
 *
 * Exact Figma structure:
 * - `Header · Guest` (NileLink logo + language select pill)
 * - Dark `Hero` card (`rounded-[24px]`, `p: 22`): Headline, subtitle, Primary Quote CTA, Light Register CTA
 * - Inline `Track a shipment` card with search input + circular `42x42` arrow button
 * - `Every service, one contact` section header + `All` link + 2x2 Service Icon Tile grid
 * - `Trade lanes from Egypt` pill chips (`Europe`, `Gulf`, `Asia`, `Africa & Americas`)
 * - `Talk to us on WhatsApp` contact row (`+20 100 001 8549`)
 * - Persistent 5-tab `GuestBottomNav` (`Home` active)
 */

import React, { useState } from "react"
import { Linking, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native"
import { GuestBottomNav, type GuestTabKey } from "../components/navigation/GuestBottomNav"
import { GuestHeader } from "../components/navigation/GuestHeader"
import { FigmaActionButton } from "../components/navigation/StickyActionBar"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import { LegalLinksFooter } from "../components/ui/LegalLinksFooter"
import type { LegalPageKey } from "../portal/legalPagesCore"
import {
  getPublishedServicesCatalog,
  type PortalRequestServiceKey,
  type PublishedServiceItem,
} from "../guest/servicesCatalogCore"
import { isRtlLocale, type AppLocale } from "../i18n/translations"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  type ResolvedTheme,
  type ThemeMode,
} from "../theme/tokens"

const TRADE_LANES = [
  { id: "europe", ar: "أوروبا", en: "Europe" },
  { id: "gulf", ar: "الخليج", en: "Gulf" },
  { id: "asia", ar: "آسيا", en: "Asia" },
  { id: "africa_americas", ar: "أفريقيا والأمريكتين", en: "Africa & Americas" },
] as const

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
  onOpenTrackShipment: (initialQuery?: string) => void
  onGoToSignIn: () => void
  onGoToRegister: () => void
  onOpenSettings: () => void
  onOpenLegalPage?: (page: LegalPageKey) => void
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
  onOpenLegalPage,
}: GuestHomeScreenProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"

  const [trackQuery, setTrackQuery] = useState("")

  const featuredServices: PublishedServiceItem[] = getPublishedServicesCatalog().filter(
    (item) => item.featured,
  )

  const handleSelectTab = (tab: GuestTabKey) => {
    if (tab === "guest_home") return
    if (tab === "guest_services") onOpenAllServices()
    else if (tab === "guest_track") onOpenTrackShipment(trackQuery.trim() || undefined)
    else if (tab === "guest_quote") onRequestQuoteForService(lastViewedServiceKey ?? undefined)
    else if (tab === "auth_signin") onGoToSignIn()
  }

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      <GuestHeader
        variant="logo"
        locale={locale}
        themeMode={themeMode}
        resolvedTheme={resolvedTheme}
        onChangeLocale={onChangeLocale}
        onChangeThemeMode={onChangeThemeMode}
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Dark Hero Card (`rounded-[24px]`, `p: 22`) */}
        <View
          style={[
            styles.heroCard,
            {
              backgroundColor: resolvedTheme === "dark" ? "#1e1c1a" : "#141413",
              borderColor: resolvedTheme === "dark" ? palette.borderStrong : "transparent",
              borderWidth: resolvedTheme === "dark" ? 1 : 0,
            },
          ]}
        >
          <AppText
            variant="display"
            locale={locale}
            resolvedTheme="dark"
            style={[styles.heroHeadline, { color: "#f2eee6", textAlign }]}
          >
            {locale === "ar" ? "حلقة وصل تجارتك بالعالم." : "Your Link to Global Trade."}
          </AppText>
          <AppText
            variant="body"
            locale={locale}
            resolvedTheme="dark"
            style={[styles.heroSub, { color: "#f2eee6", textAlign }]}
          >
            {locale === "ar"
              ? "بننقل بضاعتك من مصر بحرًا وجوًا وبرًا — وكل تكلفة مكتوبة في سطر لوحدها قبل أي خطوة."
              : "We move cargo out of Egypt by sea, air and land — and write every cost on its own line before anything moves."}
          </AppText>

          <FigmaActionButton
            label={locale === "ar" ? "اطلب عرض سعر مفصّل" : "Get an itemised quote"}
            variant="primary"
            icon="quotes"
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => onRequestQuoteForService(lastViewedServiceKey ?? undefined)}
          />
          <FigmaActionButton
            label={locale === "ar" ? "سجّل شركتك" : "Register your company"}
            variant="light"
            icon="company"
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={onGoToRegister}
          />
        </View>

        {/* Inline Track Shipment Card */}
        <View
          style={[
            styles.trackCard,
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}
        >
          <AppText
            variant="title"
            tone="primary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            style={styles.cardHeading}
          >
            {locale === "ar" ? "تتبع شحنة" : "Track a shipment"}
          </AppText>
          <View style={[styles.trackRow, { flexDirection: rowDirection }]}>
            <View
              style={[
                styles.trackSearchBox,
                {
                  flexDirection: rowDirection,
                  backgroundColor: palette.card,
                  borderColor: palette.borderStrong,
                },
              ]}
            >
              <AppIcon name="search" size={18} color={palette.textTertiary} />
              <TextInput
                value={trackQuery}
                onChangeText={setTrackQuery}
                placeholder={locale === "ar" ? "رقم الحجز أو الطلب" : "Booking or request number"}
                placeholderTextColor={palette.textTertiary}
                returnKeyType="search"
                onSubmitEditing={() => onOpenTrackShipment(trackQuery.trim() || undefined)}
                style={[styles.trackInput, { color: palette.textPrimary, textAlign }]}
              />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={locale === "ar" ? "تتبع" : "Track"}
              onPress={() => onOpenTrackShipment(trackQuery.trim() || undefined)}
              style={[
                styles.trackGoBtn,
                { backgroundColor: palette.card, borderColor: palette.borderStrong },
              ]}
            >
              <AppIcon
                name="arrow-right"
                size={20}
                color={palette.textPrimary}
              />
            </Pressable>
          </View>
        </View>

        {/* Services 2x2 Section Header */}
        <View style={[styles.sectionHeader, { flexDirection: rowDirection }]}>
          <AppText
            variant="title"
            tone="primary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            style={styles.cardHeading}
          >
            {locale === "ar" ? "كل الخدمات من جهة واحدة" : "Every service, one contact"}
          </AppText>
          <Pressable
            accessibilityRole="button"
            onPress={onOpenAllServices}
            style={styles.allLinkBtn}
          >
            <AppText variant="bodyStrong" tone="accent" locale={locale} resolvedTheme={resolvedTheme}>
              {locale === "ar" ? "الكل" : "All"}
            </AppText>
          </Pressable>
        </View>

        {/* 2x2 Services Grid */}
        <View style={[styles.gridWrap, { flexDirection: rowDirection }]}>
          {featuredServices.map((service) => {
            const copy = locale === "ar" ? service.ar : service.en
            const isHighlighted = lastViewedServiceKey === service.serviceKey
            return (
              <Pressable
                key={service.serviceKey}
                accessibilityRole="button"
                accessibilityLabel={copy.title}
                onPress={() => onOpenServiceDetail(service.serviceKey)}
                style={[
                  styles.serviceTile,
                  {
                    backgroundColor: palette.card,
                    borderColor: isHighlighted ? palette.accent : palette.border,
                    alignItems: rtl ? "flex-end" : "flex-start",
                  },
                ]}
              >
                <View style={[styles.iconTile, { backgroundColor: palette.accentSoft }]}>
                  <AppIcon name={service.iconName} size={22} color={palette.accent} />
                </View>
                <AppText
                  variant="bodyStrong"
                  tone="primary"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  numberOfLines={1}
                  style={styles.tileLabel}
                >
                  {copy.title}
                </AppText>
              </Pressable>
            )
          })}
        </View>

        {/* Trade Lanes Section */}
        <View style={[styles.sectionHeader, { flexDirection: rowDirection }]}>
          <AppText
            variant="title"
            tone="primary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            style={styles.cardHeading}
          >
            {locale === "ar" ? "خطوط التجارة من مصر" : "Trade lanes from Egypt"}
          </AppText>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[
            styles.lanesRow,
            { flexDirection: rowDirection },
          ]}
        >
          {TRADE_LANES.map((lane) => (
            <View
              key={lane.id}
              style={[
                styles.laneChip,
                { backgroundColor: palette.card, borderColor: palette.borderStrong },
              ]}
            >
              <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {locale === "ar" ? lane.ar : lane.en}
              </AppText>
            </View>
          ))}
        </ScrollView>

        {/* WhatsApp Contact Row */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={locale === "ar" ? "كلّمنا على واتساب" : "Talk to us on WhatsApp"}
          onPress={() => void Linking.openURL("https://wa.me/201000018549").catch(() => undefined)}
          style={[
            styles.whatsappRow,
            {
              flexDirection: rowDirection,
              backgroundColor: palette.card,
              borderColor: palette.border,
            },
          ]}
        >
          <View
            style={[
              styles.iconTile,
              { backgroundColor: resolvedTheme === "dark" ? "#1b2a20" : "#e4efe7" },
            ]}
          >
            <AppIcon name="whatsapp" size={22} color={palette.positive} />
          </View>
          <View style={[styles.waCopy, { alignItems: rtl ? "flex-end" : "flex-start" }]}>
            <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
              {locale === "ar" ? "كلّمنا على واتساب" : "Talk to us on WhatsApp"}
            </AppText>
            <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
              +20 100 001 8549
            </AppText>
          </View>
          <AppIcon
            name={rtl ? "chevron-left" : "chevron-right"}
            size={18}
            color={palette.textTertiary}
          />
        </Pressable>

        {onOpenLegalPage ? (
          <LegalLinksFooter
            locale={locale}
            resolvedTheme={resolvedTheme}
            onOpenLegalPage={onOpenLegalPage}
          />
        ) : null}
      </ScrollView>

      <GuestBottomNav
        activeTab="guest_home"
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
    gap: 16,
  },
  heroCard: {
    borderRadius: 24,
    padding: 22,
    gap: 12,
  },
  heroHeadline: {
    fontSize: 32,
    lineHeight: 42,
    fontWeight: "600",
    letterSpacing: -0.6,
  },
  heroSub: {
    fontSize: 14,
    lineHeight: 22,
    opacity: 0.9,
  },
  trackCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  cardHeading: {
    fontSize: 16,
    lineHeight: 26,
    fontWeight: "600",
  },
  trackRow: {
    alignItems: "center",
    gap: 8,
  },
  trackSearchBox: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    alignItems: "center",
    gap: 8,
  },
  trackInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 10,
  },
  trackGoBtn: {
    width: 42,
    height: 42,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  sectionHeader: {
    alignItems: "center",
    justifyContent: "space-between",
  },
  allLinkBtn: {
    minHeight: 36,
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  gridWrap: {
    flexWrap: "wrap",
    gap: 10,
    justifyContent: "space-between",
  },
  serviceTile: {
    width: "48.4%",
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  tileLabel: {
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "500",
  },
  lanesRow: {
    gap: 8,
  },
  laneChip: {
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  whatsappRow: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    alignItems: "center",
    gap: 12,
  },
  waCopy: {
    flex: 1,
    gap: 2,
  },
})
