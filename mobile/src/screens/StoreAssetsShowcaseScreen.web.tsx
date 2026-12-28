/**
 * MOB-036 — NileLink Store Assets & Visual Delivery Showcase (`?screen=store_assets`).
 *
 * Lets QA & product stakeholders inspect in a single live mobile/web preview:
 * 1. App Icons across all iOS & Android masks (iOS Superellipse, Android Circle,
 *    Squircle, Rounded Square, Teardrop, and Material You Monochrome).
 * 2. Zero-Jump OS Launch Splash vs In-App Splash alignment (Light `#fbf9f5` & Dark `#0d0c0b`).
 * 3. Google Play Feature Graphic (`1024×500`).
 * 4. All 12 Store Marketing Screenshots (`6 EN` + `6 AR`, `1290×2796` canonical boards).
 */

import React, { useState } from "react"
import { Image, Pressable, ScrollView, StyleSheet, View } from "react-native"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import { StatusBadge } from "../components/ui"
import { isRtlLocale, type AppLocale } from "../i18n/translations"
import { getPalette, LAYOUT, RADIUS, type ResolvedTheme, type ThemeMode } from "../theme/tokens"

import iosIcon from "../../assets/store/icons/ios-app-icon-1024.png"
import adaptiveFg from "../../assets/store/icons/android-adaptive-foreground.png"
import adaptiveMono from "../../assets/store/icons/android-adaptive-monochrome.png"
import splashLight from "../../assets/splash-light.png"
import splashDark from "../../assets/splash-dark.png"
import featureGraphic from "../../assets/store/feature-graphic-1024x500.png"

import en01 from "../../assets/store/screenshots/en/store_ios_6.7_1290x2796_en_01_home.png"
import en02 from "../../assets/store/screenshots/en/store_ios_6.7_1290x2796_en_02_tracking.png"
import en03 from "../../assets/store/screenshots/en/store_ios_6.7_1290x2796_en_03_quotes.png"
import en04 from "../../assets/store/screenshots/en/store_ios_6.7_1290x2796_en_04_invoices.png"
import en05 from "../../assets/store/screenshots/en/store_ios_6.7_1290x2796_en_05_documents.png"
import en06 from "../../assets/store/screenshots/en/store_ios_6.7_1290x2796_en_06_chat.png"

import ar01 from "../../assets/store/screenshots/ar/store_ios_6.7_1290x2796_ar_01_home.png"
import ar02 from "../../assets/store/screenshots/ar/store_ios_6.7_1290x2796_ar_02_tracking.png"
import ar03 from "../../assets/store/screenshots/ar/store_ios_6.7_1290x2796_ar_03_quotes.png"
import ar04 from "../../assets/store/screenshots/ar/store_ios_6.7_1290x2796_ar_04_invoices.png"
import ar05 from "../../assets/store/screenshots/ar/store_ios_6.7_1290x2796_ar_05_documents.png"
import ar06 from "../../assets/store/screenshots/ar/store_ios_6.7_1290x2796_ar_06_chat.png"

export interface StoreAssetsShowcaseScreenProps {
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onBack?: () => void
}

const STORE_SLIDES = {
  en: [
    { order: "01", name: "store_ios_6.7_1290x2796_en_01_home.png", label: "01 · Customer Home (MOB-014)", src: en01 },
    { order: "02", name: "store_ios_6.7_1290x2796_en_02_tracking.png", label: "02 · Live Timeline (MOB-018)", src: en02 },
    { order: "03", name: "store_ios_6.7_1290x2796_en_03_quotes.png", label: "03 · Itemized Quotes (MOB-020)", src: en03 },
    { order: "04", name: "store_ios_6.7_1290x2796_en_04_invoices.png", label: "04 · Invoices & PDF (MOB-022)", src: en04 },
    { order: "05", name: "store_ios_6.7_1290x2796_en_05_documents.png", label: "05 · Scan & Upload (MOB-025)", src: en05 },
    { order: "06", name: "store_ios_6.7_1290x2796_en_06_chat.png", label: "06 · Operations Chat (MOB-026)", src: en06 },
  ],
  ar: [
    { order: "01", name: "store_ios_6.7_1290x2796_ar_01_home.png", label: "01 · لوحة العميل (MOB-014)", src: ar01 },
    { order: "02", name: "store_ios_6.7_1290x2796_ar_02_tracking.png", label: "02 · تفاصيل الطلب (MOB-018)", src: ar02 },
    { order: "03", name: "store_ios_6.7_1290x2796_ar_03_quotes.png", label: "03 · عروض الأسعار (MOB-020)", src: ar03 },
    { order: "04", name: "store_ios_6.7_1290x2796_ar_04_invoices.png", label: "04 · الفواتير وPDF (MOB-022)", src: ar04 },
    { order: "05", name: "store_ios_6.7_1290x2796_ar_05_documents.png", label: "05 · مسح ورفع الوثائق (MOB-025)", src: ar05 },
    { order: "06", name: "store_ios_6.7_1290x2796_ar_06_chat.png", label: "06 · محادثات الفريق (MOB-026)", src: ar06 },
  ],
}

export function StoreAssetsShowcaseScreen({
  locale,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onBack,
}: StoreAssetsShowcaseScreenProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const ar = locale === "ar"
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"

  const [galleryLocale, setGalleryLocale] = useState<"ar" | "en">(locale)

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      {/* Top Bar */}
      <View style={[styles.header, { flexDirection: rowDirection, borderBottomColor: palette.border, backgroundColor: palette.card }]}>
        {onBack ? (
          <Pressable
            accessibilityRole="button"
            onPress={onBack}
            style={[styles.iconBtn, { backgroundColor: palette.surface, borderColor: palette.borderStrong }]}
          >
            <AppIcon name={rtl ? "arrow-right" : "arrow-left"} size={18} color={palette.textPrimary} />
          </Pressable>
        ) : null}
        <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start" }}>
          <AppText variant="title" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
            {ar ? "أصول المتجر والتسليم البصري" : "Store Assets & Visual Delivery"}
          </AppText>
          <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme}>
            MOB-036 · iOS · Android · Splash · 1290×2796 (12)
          </AppText>
        </View>
        <View style={[styles.headerActions, { flexDirection: rowDirection }]}>
          <Pressable
            onPress={() => onChangeLocale(ar ? "en" : "ar")}
            style={[styles.iconBtn, { backgroundColor: palette.surface, borderColor: palette.borderStrong }]}
          >
            <AppText variant="caption" tone="primary" locale="en" resolvedTheme={resolvedTheme}>
              {ar ? "EN" : "AR"}
            </AppText>
          </Pressable>
          <Pressable
            onPress={() => onChangeThemeMode(resolvedTheme === "dark" ? "light" : "dark")}
            style={[styles.iconBtn, { backgroundColor: palette.surface, borderColor: palette.borderStrong }]}
          >
            <AppIcon name={resolvedTheme === "dark" ? "sun" : "moon"} size={18} color={palette.textPrimary} />
          </Pressable>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Section 1: App Icons Across Masks */}
        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border, gap: 12 }]}>
          <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
            <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
              {ar ? "1. الأيقونات على الأقنعة المختلفة" : "1. App Icons Across Platform Masks"}
            </AppText>
            <StatusBadge label="1024×1024" tone="positive" locale="en" resolvedTheme={resolvedTheme} />
          </View>
          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
            {ar
              ? "أيقونة iOS بدون شفافية (Opaque RGB) + طبقات Android التكيفية داخل المنطقة الآمنة 66% + أيقونة Monochrome لـ Android 13+."
              : "Opaque RGB iOS icon + Android Adaptive foreground/background strictly inside 66% safe circle + Android 13+ Monochrome."}
          </AppText>

          <View style={[styles.maskGrid, { flexDirection: rowDirection }]}>
            {/* iOS Superellipse */}
            <View style={styles.maskItem}>
              <View style={styles.maskIos}>
                <Image source={iosIcon} style={styles.maskImg} resizeMode="cover" />
              </View>
              <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme}>
                iOS
              </AppText>
            </View>

            {/* Android Circle */}
            <View style={styles.maskItem}>
              <View style={[styles.maskCircle, { backgroundColor: "#A4492A" }]}>
                <Image source={adaptiveFg} style={styles.maskImg} resizeMode="contain" />
              </View>
              <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme}>
                Circle
              </AppText>
            </View>

            {/* Android Rounded Square */}
            <View style={styles.maskItem}>
              <View style={[styles.maskSquircle, { backgroundColor: "#A4492A" }]}>
                <Image source={adaptiveFg} style={styles.maskImg} resizeMode="contain" />
              </View>
              <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme}>
                Squircle
              </AppText>
            </View>

            {/* Android Teardrop */}
            <View style={styles.maskItem}>
              <View style={[styles.maskTeardrop, { backgroundColor: "#A4492A" }]}>
                <Image source={adaptiveFg} style={styles.maskImg} resizeMode="contain" />
              </View>
              <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme}>
                Teardrop
              </AppText>
            </View>

            {/* Android 13+ Material You Monochrome */}
            <View style={styles.maskItem}>
              <View style={[styles.maskCircle, { backgroundColor: "#3a2419" }]}>
                <Image source={adaptiveMono} style={styles.maskImg} resizeMode="contain" />
              </View>
              <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme}>
                Themed
              </AppText>
            </View>
          </View>
        </View>

        {/* Section 2: Zero-Jump Splash Light & Dark */}
        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border, gap: 12 }]}>
          <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
            <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
              {ar ? "2. شاشة الإقلاع (بدون قفزة مرئية)" : "2. Zero-Jump System Splash"}
            </AppText>
            <StatusBadge label="1284×2778" tone="info" locale="en" resolvedTheme={resolvedTheme} />
          </View>
          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
            {ar
              ? "مضبوطة بنفس ألوان وموضع SplashScreen.tsx (#fbf9f5 للفاتح و#0d0c0b للداكن) ومربوطة مباشرة في app.config.ts."
              : "Exact #fbf9f5 light and #0d0c0b dark launch canvases wired directly into app.config.ts to match SplashScreen.tsx."}
          </AppText>
          <View style={[styles.splashRow, { flexDirection: rowDirection }]}>
            <View style={styles.splashCard}>
              <Image source={splashLight} style={styles.splashPreview} resizeMode="cover" />
              <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme}>
                Light · #fbf9f5
              </AppText>
            </View>
            <View style={styles.splashCard}>
              <Image source={splashDark} style={styles.splashPreview} resizeMode="cover" />
              <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme}>
                Dark · #0d0c0b
              </AppText>
            </View>
          </View>
        </View>

        {/* Section 3: Google Play Feature Graphic */}
        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border, gap: 10 }]}>
          <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
            <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
              {ar ? "3. الصورة الدعائية لـ Google Play" : "3. Google Play Feature Graphic"}
            </AppText>
            <StatusBadge label="1024×500" tone="positive" locale="en" resolvedTheme={resolvedTheme} />
          </View>
          <Image source={featureGraphic} style={styles.featureImg} resizeMode="cover" />
        </View>

        {/* Section 4: 12 Store Marketing Screenshots (6 EN + 6 AR at 1290×2796) */}
        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border, gap: 12 }]}>
          <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
            <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
              {ar ? "4. لقطات المتجر (12 لقطة · 1290×2796)" : "4. Store Screenshots (12 Boards · 1290×2796)"}
            </AppText>
            <StatusBadge label="6 AR + 6 EN" tone="info" locale="en" resolvedTheme={resolvedTheme} />
          </View>

          <View style={[styles.toggleRow, { flexDirection: rowDirection }]}>
            {(["ar", "en"] as const).map((lang) => {
              const active = galleryLocale === lang
              return (
                <Pressable
                  key={lang}
                  onPress={() => setGalleryLocale(lang)}
                  style={[
                    styles.toggleBtn,
                    {
                      backgroundColor: active ? palette.accent : palette.surface,
                      borderColor: active ? palette.accent : palette.borderStrong,
                    },
                  ]}
                >
                  <AppText
                    variant="caption"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    style={{ color: active ? "#ffffff" : palette.textPrimary, fontWeight: "700" }}
                  >
                    {lang === "ar" ? (ar ? "النسخة العربية (6)" : "Arabic Store (6)") : ar ? "النسخة الإنجليزية (6)" : "English Store (6)"}
                  </AppText>
                </Pressable>
              )
            })}
          </View>

          <View style={styles.shotsGrid}>
            {STORE_SLIDES[galleryLocale].map((slide) => (
              <View key={slide.name} style={[styles.shotCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                <Image source={slide.src} style={styles.shotImg} resizeMode="cover" />
                <View style={{ padding: 8, gap: 2 }}>
                  <AppText variant="caption" tone="primary" locale={galleryLocale} resolvedTheme={resolvedTheme} style={{ fontWeight: "700" }}>
                    {slide.label}
                  </AppText>
                  <AppText variant="caption" tone="tertiary" locale="en" resolvedTheme={resolvedTheme} numberOfLines={1} style={{ fontSize: 10 }}>
                    {slide.name}
                  </AppText>
                </View>
              </View>
            ))}
          </View>
        </View>
      </ScrollView>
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
    borderBottomWidth: 1,
    gap: 10,
  },
  headerActions: { alignItems: "center", gap: 8 },
  iconBtn: {
    minWidth: 40,
    minHeight: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  scrollContent: { padding: LAYOUT.screenPadding, paddingBottom: 40, gap: 16 },
  card: { borderRadius: RADIUS.lg, borderWidth: 1, padding: 14 },
  rowBetween: { alignItems: "center", justifyContent: "space-between", gap: 8 },
  maskGrid: { flexWrap: "wrap", justifyContent: "space-between", gap: 10 },
  maskItem: { alignItems: "center", gap: 6, width: 64 },
  maskIos: { width: 58, height: 58, borderRadius: 14, overflow: "hidden" },
  maskCircle: { width: 58, height: 58, borderRadius: 29, overflow: "hidden" },
  maskSquircle: { width: 58, height: 58, borderRadius: 18, overflow: "hidden" },
  maskTeardrop: {
    width: 58,
    height: 58,
    borderTopLeftRadius: 29,
    borderTopRightRadius: 29,
    borderBottomLeftRadius: 29,
    borderBottomRightRadius: 8,
    overflow: "hidden",
  },
  maskImg: { width: "100%", height: "100%" },
  splashRow: { gap: 12 },
  splashCard: { flex: 1, alignItems: "center", gap: 6 },
  splashPreview: { width: "100%", aspectRatio: 1284 / 2778, borderRadius: 14, borderWidth: 1, borderColor: "#d8d0c3" },
  featureImg: { width: "100%", aspectRatio: 1024 / 500, borderRadius: 12 },
  toggleRow: { gap: 8 },
  toggleBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  shotsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  shotCard: { width: "48%", borderRadius: RADIUS.md, borderWidth: 1, overflow: "hidden" },
  shotImg: { width: "100%", aspectRatio: 1290 / 2796 },
})
