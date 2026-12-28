/**
 * MOB-039 — Apple App Store Readiness Dashboard (`?screen=app_store_readiness`).
 *
 * Interactive bilingual (AR RTL / EN LTR, Light / Dark) sign-off board covering all 10
 * Apple App Store criteria (`AS01`–`AS10`), Xcode 26 / iOS 26 SDK target decoupled from
 * iOS 15.1 min deployment, `PrivacyInfo.xcprivacy` Required Reason APIs, No-ATT rationale,
 * bilingual Camera/Face ID descriptions, Export Compliance, and Guideline 3.1.3(e).
 */

import React, { useState } from "react"
import { Pressable, ScrollView, StyleSheet, View } from "react-native"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import { StateBanner, StatusBadge } from "../components/ui"
import { isRtlLocale, type AppLocale } from "../i18n/translations"
import { getPalette, LAYOUT, RADIUS, type ResolvedTheme, type ThemeMode } from "../theme/tokens"

export interface AppStoreReadinessScreenProps {
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onBack?: () => void
}

const AS_GATES = [
  {
    id: "AS01",
    ar: "Xcode 26+ وiOS 26 SDK مفصول عن الحد الأدنى iOS 15.1 + APNs",
    en: "Xcode 26+ / iOS 26 SDK decoupled from min iOS 15.1 + APNs",
    badge: "iOS 26",
    tone: "positive" as const,
  },
  {
    id: "AS02",
    ar: "اكتمال المنتج (2.1): مسارات A–H وقائمة اختبار TestFlight الفعلية",
    en: "App Completeness (2.1): A–H E2E + TestFlight physical QA gate",
    badge: "TESTFLIGHT",
    tone: "warning" as const,
  },
  {
    id: "AS03",
    ar: "دليل المراجعة (2.1): حسابات عميل وموظف في App Review Information فقط",
    en: "App Review Access (2.1): Demo Client & Staff notes (0 repo secrets)",
    badge: "READY",
    tone: "positive" as const,
  },
  {
    id: "AS04",
    ar: "فائدة الهاتف (4.2): مسح وقص الوثائق + استئناف الرفع + الروابط العميقة",
    en: "Native Utility (4.2): Doc Scan/Crop + Offline Resume + Deep Links",
    badge: "NATIVE",
    tone: "positive" as const,
  },
  {
    id: "AS05",
    ar: "الخصوصية (5.1): App Privacy مطابق لـ MOB-040 ولا تتبّع (بدون ATT)",
    en: "Privacy (5.1): App Privacy aligned with MOB-040 & zero tracking (No ATT)",
    badge: "NO ATT",
    tone: "positive" as const,
  },
  {
    id: "AS06",
    ar: "ملف PrivacyInfo.xcprivacy وأكواد الواجهات المقيدة ومراجعة SDKs",
    en: "PrivacyInfo.xcprivacy (CA92.1, C617.1, 35F9.1, E174.1) & SDK audit",
    badge: "MANIFEST",
    tone: "positive" as const,
  },
  {
    id: "AS07",
    ar: "حذف الحساب داخل الإعدادات (5.1.1v) مع أثر الويب ورابط /delete-account",
    en: "In-App Permanent Account Deletion (5.1.1v) + Shared Web Disclosure",
    badge: "MOB-040",
    tone: "positive" as const,
  },
  {
    id: "AS08",
    ar: "أوصاف الكاميرا وFace ID باللغتين مع بديل File Picker وكلمة المرور",
    en: "Bilingual Camera & Face ID strings + File Picker / Password fallbacks",
    badge: "AR + EN",
    tone: "positive" as const,
  },
  {
    id: "AS09",
    ar: "تنبيهات اختيارية (4.5.4) دون بيانات سرية ودون criticalAlert + صوت الختم",
    en: "Optional Alerts (4.5.4), zero sensitive payload, no criticalAlert",
    badge: "MOB-041",
    tone: "positive" as const,
  },
  {
    id: "AS10",
    ar: "دقة العرض والحقوق (2.3/5.2): إقرار التشفير + لقطات 6.7\" + بند 3.1.3(e)",
    en: "Listing & Rights (2.3/5.2): Export=false, 6.7\" Shots & 3.1.3(e) Freight",
    badge: "3.1.3(e)",
    tone: "positive" as const,
  },
] as const

const REQUIRED_APIS = [
  { code: "CA92.1", api: "NSPrivacyAccessedAPICategoryUserDefaults", ar: "تفضيلات اللغة والمظهر وصوت الإشعار داخل التطبيق فقط", en: "Local locale, theme & notification sound preference only" },
  { code: "C617.1", api: "NSPrivacyAccessedAPICategoryFileTimestamp", ar: "إدارة طوابع وقت ملفات الوثائق الممسوحة داخل حاوية التطبيق", en: "Scanned documents & cached PDFs inside app container" },
  { code: "35F9.1", api: "NSPrivacyAccessedAPICategorySystemBootTime", ar: "حساب نافذة 1000ms لمنع تكرار صوت الإشعارات المتلاحقة", en: "Monotonic 1000ms debounce timer for batched alerts" },
  { code: "E174.1", api: "NSPrivacyAccessedAPICategoryDiskSpace", ar: "فحص المساحة المتاحة قبل حفظ طابور الرفع أو ملفات PDF", en: "Available storage check before offline queue / PDF save" },
] as const

export function AppStoreReadinessScreen({
  locale,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onBack,
}: AppStoreReadinessScreenProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const ar = locale === "ar"
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"

  const [tab, setTab] = useState<"gates" | "privacy" | "compliance">("gates")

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
            {ar ? "جاهزية Apple App Store (AS01–AS10)" : "Apple App Store Readiness (AS01–AS10)"}
          </AppText>
          <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme} align={textAlign}>
            MOB-039 · com.nilelink.logistics · Xcode 26 / iOS 26 SDK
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
              ? "حزمة iOS مهيأة لـ Xcode 26 / iOS 26 SDK مع PrivacyInfo.xcprivacy وأوصاف الكاميرا وFace ID باللغتين وإقرار تشفير قياسي."
              : "iOS release targets Xcode 26 / iOS 26 SDK (min iOS 15.1) with PrivacyInfo.xcprivacy, bilingual Camera/Face ID strings & standard TLS."
          }
          locale={locale}
          resolvedTheme={resolvedTheme}
        />

        <View style={[styles.kpiRow, { flexDirection: rowDirection }]}>
          {[
            { label: "iOS SDK", value: "26+" },
            { label: "Min iOS", value: "15.1" },
            { label: "Tracking", value: "0" },
            { label: "Rating", value: "4+" },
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
              { id: "gates", ar: "المعايير AS01–10", en: "AS01–AS10" },
              { id: "privacy", ar: "PrivacyInfo", en: "PrivacyInfo" },
              { id: "compliance", ar: "الحقوق والتشفير", en: "Compliance" },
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
            {AS_GATES.map((gate) => (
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

        {tab === "privacy" ? (
          <View style={{ gap: 12 }}>
            <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border, gap: 8 }]}>
              <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                {ar ? "الواجهات المقيدة في PrivacyInfo.xcprivacy (4)" : "Required Reason APIs in PrivacyInfo.xcprivacy (4)"}
              </AppText>
              {REQUIRED_APIS.map((item) => (
                <View key={item.code} style={[styles.rowBox, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                  <AppText variant="caption" locale="en" resolvedTheme={resolvedTheme} style={{ fontWeight: "700", color: palette.accent }}>
                    {`${item.code} · ${item.api}`}
                  </AppText>
                  <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                    {ar ? item.ar : item.en}
                  </AppText>
                </View>
              ))}
            </View>
            <View style={[styles.card, { backgroundColor: palette.positiveSoft, borderColor: palette.positive, gap: 4 }]}>
              <AppText variant="bodyStrong" locale={locale} resolvedTheme={resolvedTheme} align={textAlign} style={{ color: palette.positive }}>
                {ar ? "لا تتبّع ولا ATT (NSPrivacyTracking = false)" : "Zero Tracking & No ATT Required"}
              </AppText>
              <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                {ar
                  ? "لا يجمع التطبيق IDFA ولا يتتبع المستخدم عبر التطبيقات أو المواقع؛ لذلك لم يُضف مفتاح NSUserTrackingUsageDescription."
                  : "App collects zero IDFA and performs zero cross-app tracking; NSUserTrackingUsageDescription is intentionally omitted per Guideline 5.1.2."}
              </AppText>
            </View>
          </View>
        ) : null}

        {tab === "compliance" ? (
          <View style={{ gap: 10 }}>
            {[
              {
                ar: "إقرار التشفير: ITSAppUsesNonExemptEncryption = false + منع HTTP غير المشفّر (ATS)",
                en: "Export Compliance: ITSAppUsesNonExemptEncryption = false + ATS HTTPS-only",
                tag: "TLS",
              },
              {
                ar: "أوصاف الكاميرا وFace ID والمكتبة مترجمة في ar.json وen.json وInfo.plist",
                en: "Bilingual Camera, Face ID & Photo Library purpose strings (ar.json / en.json)",
                tag: "AS08",
              },
              {
                ar: "البند 3.1.3(e): الفواتير تخص خدمات شحن وتخليص جمركي فعلية خارج التطبيق (لا سلع رقمية)",
                en: "Guideline 3.1.3(e): Invoices represent physical freight & customs services only",
                tag: "3.1.3(e)",
              },
              {
                ar: "الحقوق: خطوط Noto Kufi Arabic / Plus Jakarta Sans (OFL) وصوت الختم (CC0 1.0)",
                en: "Rights: Noto Kufi Arabic / Plus Jakarta Sans (OFL 1.1) & Stamp sound (CC0 1.0)",
                tag: "5.2 OK",
              },
              {
                ar: "توزيع عام مناسب لخدمة شركات الاستيراد والتصدير الخارجية مع حسابات مراجعة معزولة",
                en: "Public App Store distribution fits external B2B shippers + isolated Review accounts",
                tag: "PUBLIC",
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
