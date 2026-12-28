/**
 * MOB-036 — NileLink Store Assets & Visual Delivery Showcase (Native Android/iOS).
 *
 * Web preview (`StoreAssetsShowcaseScreen.web.tsx`) renders all 12 1290x2796 store marketing
 * boards inline. Native builds intentionally omit bundling those 5.2 MB marketing PNGs inside
 * the production `.aab`/`.ipa` binary while keeping icons, splash screens, feature graphic,
 * and the verified 12-board manifest visible here.
 */

import React from "react"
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

export interface StoreAssetsShowcaseScreenProps {
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onBack?: () => void
}

const VERIFIED_BOARDS = [
  { order: "01", ar: "لوحة العميل (MOB-014)", en: "Customer Home (MOB-014)" },
  { order: "02", ar: "تفاصيل الطلب والخط الزمني (MOB-018)", en: "Live Timeline (MOB-018)" },
  { order: "03", ar: "عروض الأسعار المفصّلة (MOB-020)", en: "Itemized Quotes (MOB-020)" },
  { order: "04", ar: "الفواتير وPDF (MOB-022)", en: "Invoices & PDF (MOB-022)" },
  { order: "05", ar: "مسح ورفع الوثائق (MOB-025)", en: "Scan & Upload (MOB-025)" },
  { order: "06", ar: "محادثات التشغيل (MOB-026)", en: "Operations Chat (MOB-026)" },
] as const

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

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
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
          <AppText variant="title" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
            {ar ? "أصول المتجر والتسليم البصري" : "Store Assets & Visual Delivery"}
          </AppText>
          <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme} align={textAlign}>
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
        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border, gap: 12 }]}>
          <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
            <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
              {ar ? "1. الأيقونات على الأقنعة المختلفة" : "1. App Icons Across Platform Masks"}
            </AppText>
            <StatusBadge label="1024×1024" tone="positive" locale="en" resolvedTheme={resolvedTheme} />
          </View>
          <View style={[styles.maskGrid, { flexDirection: rowDirection }]}>
            <View style={styles.maskItem}>
              <View style={styles.maskIos}>
                <Image source={iosIcon} style={styles.maskImg} resizeMode="cover" />
              </View>
              <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme}>iOS</AppText>
            </View>
            <View style={styles.maskItem}>
              <View style={[styles.maskCircle, { backgroundColor: "#A4492A" }]}>
                <Image source={adaptiveFg} style={styles.maskImg} resizeMode="contain" />
              </View>
              <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme}>Circle</AppText>
            </View>
            <View style={styles.maskItem}>
              <View style={[styles.maskCircle, { backgroundColor: "#3a2419" }]}>
                <Image source={adaptiveMono} style={styles.maskImg} resizeMode="contain" />
              </View>
              <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme}>Themed</AppText>
            </View>
          </View>
        </View>

        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border, gap: 12 }]}>
          <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
            <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
              {ar ? "2. شاشة الإقلاع (بدون قفزة مرئية)" : "2. Zero-Jump System Splash"}
            </AppText>
            <StatusBadge label="1284×2778" tone="info" locale="en" resolvedTheme={resolvedTheme} />
          </View>
          <View style={[styles.splashRow, { flexDirection: rowDirection }]}>
            <View style={styles.splashCard}>
              <Image source={splashLight} style={styles.splashPreview} resizeMode="cover" />
              <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme}>Light · #fbf9f5</AppText>
            </View>
            <View style={styles.splashCard}>
              <Image source={splashDark} style={styles.splashPreview} resizeMode="cover" />
              <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme}>Dark · #0d0c0b</AppText>
            </View>
          </View>
        </View>

        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border, gap: 10 }]}>
          <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
            <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
              {ar ? "3. الصورة الدعائية لـ Google Play" : "3. Google Play Feature Graphic"}
            </AppText>
            <StatusBadge label="1024×500" tone="positive" locale="en" resolvedTheme={resolvedTheme} />
          </View>
          <Image source={featureGraphic} style={styles.featureImg} resizeMode="cover" />
        </View>

        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border, gap: 8 }]}>
          <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
            <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
              {ar ? "4. لقطات المتجر (12 لقطة · EN + AR)" : "4. Verified Store Screenshots (12 Boards)"}
            </AppText>
            <StatusBadge label="1290×2796" tone="info" locale="en" resolvedTheme={resolvedTheme} />
          </View>
          {VERIFIED_BOARDS.map((b) => (
            <View key={b.order} style={[styles.rowBetween, { flexDirection: rowDirection, paddingVertical: 4 }]}>
              <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                {`${b.order} · ${ar ? b.ar : b.en}`}
              </AppText>
              <StatusBadge label="AR + EN" tone="positive" locale="en" resolvedTheme={resolvedTheme} />
            </View>
          ))}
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
  maskGrid: { flexWrap: "wrap", justifyContent: "space-around", gap: 10 },
  maskItem: { alignItems: "center", gap: 6, width: 64 },
  maskIos: { width: 58, height: 58, borderRadius: 14, overflow: "hidden" },
  maskCircle: { width: 58, height: 58, borderRadius: 29, overflow: "hidden" },
  maskImg: { width: "100%", height: "100%" },
  splashRow: { gap: 12 },
  splashCard: { flex: 1, alignItems: "center", gap: 6 },
  splashPreview: { width: "100%", aspectRatio: 1284 / 2778, borderRadius: 14, borderWidth: 1, borderColor: "#d8d0c3" },
  featureImg: { width: "100%", aspectRatio: 1024 / 500, borderRadius: 12 },
})
