/**
 * MOB-038 — Google Play Readiness Dashboard (`?screen=google_play_readiness`).
 *
 * Interactive bilingual (AR RTL / EN LTR, Light / Dark) checklist covering all 10
 * Google Play submission gates (`GP01`–`GP10`), SDK 36 / 16 KB page-size config,
 * minimal permissions vs blocked broad permissions, and Data Safety parity.
 */

import React, { useState } from "react"
import { Pressable, ScrollView, StyleSheet, View } from "react-native"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import { StateBanner, StatusBadge } from "../components/ui"
import { isRtlLocale, type AppLocale } from "../i18n/translations"
import { getPalette, LAYOUT, RADIUS, type ResolvedTheme, type ThemeMode } from "../theme/tokens"

export interface GooglePlayReadinessScreenProps {
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onBack?: () => void
}

const GP_GATES = [
  {
    id: "GP01",
    ar: "هوية الناشر ومسار الاختبار المغلق (12+ مختبر × 14 يومًا)",
    en: "Publisher Identity & Closed Track Gate (12+ testers × 14d)",
    badge: "INTERNAL",
    tone: "warning" as const,
  },
  {
    id: "GP02",
    ar: "الإصدار المستهدف targetSdk 36 (Android 16) مفصول عن minSdk 24",
    en: "Target SDK 36 (Android 16) decoupled from minSdk 24",
    badge: "API 36",
    tone: "positive" as const,
  },
  {
    id: "GP03",
    ar: "حزمة AAB الموقّعة عبر Play App Signing ومعرّف com.nilelink.logistics",
    en: "Signed .aab + Play App Signing + com.nilelink.logistics",
    badge: "AAB",
    tone: "positive" as const,
  },
  {
    id: "GP04",
    ar: "توافق صفحات الذاكرة 16 KB (NDK r27 + extractNativeLibs=false)",
    en: "16 KB Memory Page Sizes (NDK r27 + extractNativeLibs=false)",
    badge: "16 KB",
    tone: "positive" as const,
  },
  {
    id: "GP05",
    ar: "نموذج Data Safety مطابق لجرد MOB-040 ومنع HTTP غير المشفر",
    en: "Data Safety JSON aligned with MOB-040 & zero cleartext HTTP",
    badge: "PASS",
    tone: "positive" as const,
  },
  {
    id: "GP06",
    ar: "حذف الحساب داخل التطبيق ومن الرابط العام بعد إزالة التطبيق",
    en: "In-App + Public Web Account Deletion (after uninstall)",
    badge: "MOB-040",
    tone: "positive" as const,
  },
  {
    id: "GP07",
    ar: "أقل صلاحيات ممكنة (منع المعرض والرسائل وجهات الاتصال وAD_ID)",
    en: "Minimal Permissions (Gallery, SMS, Contacts, AD_ID stripped)",
    badge: "MINIMAL",
    tone: "positive" as const,
  },
  {
    id: "GP08",
    ar: "إذن POST_NOTIFICATIONS على Android 13+ وصوت Stamp-362622.wav",
    en: "Android 13+ POST_NOTIFICATIONS & Stamp-362622.wav channels",
    badge: "MOB-041",
    tone: "positive" as const,
  },
  {
    id: "GP09",
    ar: "دليل وصول المراجعين بالإنجليزية (زائر + عميل + موظف معزول)",
    en: "English App Access Guide (Guest + Customer + Staff sandbox)",
    badge: "READY",
    tone: "positive" as const,
  },
  {
    id: "GP10",
    ar: "صفحة المتجر باللغتين ولقطات MOB-036 ولا إعلانات (Everyone / 18+)",
    en: "Bilingual Listing, MOB-036 Assets, No Ads & IARC Rating",
    badge: "MOB-036",
    tone: "positive" as const,
  },
] as const

const ALLOWED_PERMISSIONS = [
  { name: "INTERNET", ar: "اتصال HTTPS حصري بـ nilelinklogistics.com", en: "HTTPS-only transport to nilelinklogistics.com" },
  { name: "POST_NOTIFICATIONS", ar: "إشعارات الشحنات والعروض والفواتير (Android 13+)", en: "Shipment, quote & invoice alerts (Android 13+)" },
  { name: "VIBRATE", ar: "اهتزاز التنبيهات القياسي", en: "Standard notification vibration" },
  { name: "USE_BIOMETRIC", ar: "البصمة الاختيارية لاستئناف الجلسة", en: "Optional biometric quick resume" },
  { name: "CAMERA (optional)", ar: "مسح مستندات الجمارك عند الطلب مع بديل File Picker", en: "In-context document scan with File Picker fallback" },
] as const

const BLOCKED_PERMISSIONS = [
  "READ_MEDIA_IMAGES / VIDEO / AUDIO",
  "READ_EXTERNAL_STORAGE / WRITE_EXTERNAL_STORAGE",
  "READ_SMS / RECEIVE_SMS / SEND_SMS",
  "READ_CONTACTS / READ_CALL_LOG",
  "ACCESS_FINE_LOCATION / COARSE_LOCATION",
  "ACCESS_NOTIFICATION_POLICY (No DND bypass)",
  "com.google.android.gms.permission.AD_ID (No ads)",
] as const

export function GooglePlayReadinessScreen({
  locale,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onBack,
}: GooglePlayReadinessScreenProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const ar = locale === "ar"
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"

  const [tab, setTab] = useState<"gates" | "permissions" | "safety">("gates")

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      <View
        style={[
          styles.header,
          { flexDirection: rowDirection, borderBottomColor: palette.border, backgroundColor: palette.card },
        ]}
      >
        {onBack ? (
          <Pressable
            onPress={onBack}
            style={[styles.iconBtn, { backgroundColor: palette.surface, borderColor: palette.borderStrong }]}
          >
            <AppIcon name={rtl ? "arrow-right" : "arrow-left"} size={18} color={palette.textPrimary} />
          </Pressable>
        ) : null}
        <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start" }}>
          <AppText variant="title" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
            {ar ? "جاهزية Google Play (GP01–GP10)" : "Google Play Readiness (GP01–GP10)"}
          </AppText>
          <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme} align={textAlign}>
            MOB-038 · com.nilelink.logistics · API 36 · 16 KB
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
        <StateBanner
          tone="positive"
          message={
            ar
              ? "حزمة Android مهيأة على targetSdk 36 وminSdk 24 وتوافق 16 KB وأقل صلاحيات وData Safety مطابق لـ MOB-040."
              : "Android build targets API 36 (minSdk 24), enforces 16 KB page alignment, strips broad permissions & aligns Data Safety with MOB-040."
          }
          locale={locale}
          resolvedTheme={resolvedTheme}
        />

        <View style={[styles.kpiRow, { flexDirection: rowDirection }]}>
          {[
            { label: "targetSdk", value: "36" },
            { label: "minSdk", value: "24" },
            { label: "Page Size", value: "16 KB" },
            { label: "Ads / AD_ID", value: "0" },
          ].map((kpi) => (
            <View
              key={kpi.label}
              style={[styles.kpiCard, { backgroundColor: palette.card, borderColor: palette.border }]}
            >
              <AppText variant="title" locale="en" resolvedTheme={resolvedTheme} style={{ color: palette.accent }}>
                {kpi.value}
              </AppText>
              <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme}>
                {kpi.label}
              </AppText>
            </View>
          ))}
        </View>

        <View style={[styles.tabRow, { flexDirection: rowDirection }]}>
          {(
            [
              { id: "gates", ar: "المعايير GP01–10", en: "GP01–GP10" },
              { id: "permissions", ar: "الصلاحيات", en: "Permissions" },
              { id: "safety", ar: "سلامة البيانات", en: "Data Safety" },
            ] as const
          ).map((item) => {
            const active = tab === item.id
            return (
              <Pressable
                key={item.id}
                onPress={() => setTab(item.id)}
                style={[
                  styles.tabBtn,
                  {
                    backgroundColor: active ? palette.accent : palette.card,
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
                  {ar ? item.ar : item.en}
                </AppText>
              </Pressable>
            )
          })}
        </View>

        {tab === "gates" ? (
          <View style={{ gap: 10 }}>
            {GP_GATES.map((gate) => (
              <View
                key={gate.id}
                style={[
                  styles.card,
                  {
                    flexDirection: rowDirection,
                    backgroundColor: palette.card,
                    borderColor: palette.border,
                    alignItems: "center",
                    gap: 10,
                  },
                ]}
              >
                <View style={[styles.codeBadge, { backgroundColor: palette.surface, borderColor: palette.borderStrong }]}>
                  <AppText variant="caption" locale="en" resolvedTheme={resolvedTheme} style={{ fontWeight: "700", color: palette.accent }}>
                    {gate.id}
                  </AppText>
                </View>
                <AppText
                  variant="caption"
                  tone="primary"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  style={{ flex: 1, fontWeight: "600" }}
                  align={textAlign}
                >
                  {ar ? gate.ar : gate.en}
                </AppText>
                <StatusBadge label={gate.badge} tone={gate.tone} locale="en" resolvedTheme={resolvedTheme} />
              </View>
            ))}
          </View>
        ) : null}

        {tab === "permissions" ? (
          <View style={{ gap: 12 }}>
            <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border, gap: 8 }]}>
              <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                {ar ? "الصلاحيات المسموح بها فقط (5)" : "Allowed Minimal Permissions Only (5)"}
              </AppText>
              {ALLOWED_PERMISSIONS.map((perm) => (
                <View key={perm.name} style={[styles.rowBox, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                  <AppText variant="caption" locale="en" resolvedTheme={resolvedTheme} style={{ fontWeight: "700", color: palette.positive }}>
                    {perm.name}
                  </AppText>
                  <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                    {ar ? perm.ar : perm.en}
                  </AppText>
                </View>
              ))}
            </View>

            <View style={[styles.card, { backgroundColor: palette.dangerSoft, borderColor: palette.danger, gap: 8 }]}>
              <AppText variant="bodyStrong" locale={locale} resolvedTheme={resolvedTheme} align={textAlign} style={{ color: palette.danger }}>
                {ar ? "صلاحيات محظورة ومزالة تلقائيًا (tools:node=\"remove\")" : "Explicitly Blocked & Stripped Permissions"}
              </AppText>
              {BLOCKED_PERMISSIONS.map((item) => (
                <AppText key={item} variant="caption" tone="primary" locale="en" resolvedTheme={resolvedTheme}>
                  {`✕ ${item}`}
                </AppText>
              ))}
            </View>
          </View>
        ) : null}

        {tab === "safety" ? (
          <View style={{ gap: 10 }}>
            {[
              {
                ar: "تشفير كامل أثناء النقل (HTTPS/TLS فقط · usesCleartextTraffic=false)",
                en: "Encrypted in transit (HTTPS/TLS only · usesCleartextTraffic=false)",
                tag: "TLS",
              },
              {
                ar: "لا مشاركة مع أطراف ثالثة ولا إعلانات ولا تتبّع Advertising ID",
                en: "Zero third-party sharing, zero ads & zero Advertising ID",
                tag: "0 ADS",
              },
              {
                ar: "رابط سياسة الخصوصية العام: nilelinklogistics.com/ar/privacy و/en/privacy",
                en: "Public Privacy Policy: nilelinklogistics.com/en/privacy & /ar/privacy",
                tag: "LIVE",
              },
              {
                ar: "رابط حذف الحساب العام (يعمل بعد مسح التطبيق): /en/delete-account و/ar/delete-account",
                en: "Public Account Deletion (works after uninstall): /en/delete-account",
                tag: "GP06",
              },
              {
                ar: "دليل المراجعين بالإنجليزية مع حسابات معزولة بدون هاتف موظف أو رمز OTP شخصي",
                en: "English App Access Guide with isolated demo accounts (no personal phone/OTP)",
                tag: "GP09",
              },
            ].map((row) => (
              <View
                key={row.en}
                style={[
                  styles.card,
                  {
                    flexDirection: rowDirection,
                    backgroundColor: palette.card,
                    borderColor: palette.border,
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                  },
                ]}
              >
                <AppText
                  variant="caption"
                  tone="primary"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  style={{ flex: 1, fontWeight: "600" }}
                  align={textAlign}
                >
                  {ar ? row.ar : row.en}
                </AppText>
                <StatusBadge label={row.tag} tone="positive" locale="en" resolvedTheme={resolvedTheme} />
              </View>
            ))}
          </View>
        ) : null}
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
  scrollContent: { padding: LAYOUT.screenPadding, paddingBottom: 40, gap: 14 },
  kpiRow: { gap: 8 },
  kpiCard: {
    flex: 1,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: "center",
    gap: 2,
  },
  tabRow: { gap: 8 },
  tabBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  card: { borderRadius: RADIUS.lg, borderWidth: 1, padding: 14 },
  codeBadge: {
    minWidth: 46,
    height: 30,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
  },
  rowBox: { borderRadius: RADIUS.md, borderWidth: 1, padding: 10, gap: 2 },
})
