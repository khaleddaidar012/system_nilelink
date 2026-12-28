/**
 * MOB-037 — Release Acceptance & Two-Way Integration Gate Screen (`?screen=release_acceptance`).
 *
 * Visual QA sign-off summary for Journeys A–H, Cross-Company Isolation Matrix,
 * Mobile-Service Degradation Compatibility, and Staged Rollout / Rollback Plan
 * in AR RTL / EN LTR and Light / Dark themes.
 */

import React, { useState } from "react"
import { Pressable, ScrollView, StyleSheet, View } from "react-native"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import { StateBanner, StatusBadge } from "../components/ui"
import { isRtlLocale, type AppLocale } from "../i18n/translations"
import { getPalette, LAYOUT, RADIUS, type ResolvedTheme, type ThemeMode } from "../theme/tokens"

export interface ReleaseAcceptanceScreenProps {
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onBack?: () => void
}

const JOURNEYS = [
  { id: "A", ar: "الإقلاع ← الدخول ← البصمة ← الإشعارات ← الرئيسية", en: "Boot → Sign In → Biometric → Notifs → Home", task: "MOB-005" },
  { id: "B", ar: "طلب جديد (خطوتان) ← عدم التكرار ← لوحة الموظف", en: "New Request (2-step) → Dedupe → Staff Queue", task: "MOB-019" },
  { id: "C", ar: "إشعار عرض ← التفاصيل ← قبول ← تطابق الموقع", en: "Quote Alert → Accept → Web/Mobile Parity", task: "MOB-021" },
  { id: "D", ar: "الوثائق ← مسح ورفع مستأنف ← اعتماد الموظف", en: "Docs → Resumable Upload → Staff Approval", task: "MOB-025" },
  { id: "E", ar: "رفض عرض آخر + منع قبول عرض منتهي الصلاحية", en: "Decline Quote + Expired Quote Guard", task: "MOB-021" },
  { id: "F", ar: "تسجيل شركة جديدة ← تدرج الخادم ← استئناف", en: "Guest Registration → Server-Driven Resume", task: "MOB-012" },
  { id: "G", ar: "طلب عرض سعر للزائر ← سجل واحد للموظف", en: "Guest Quick-Quote → Single Staff Record", task: "MOB-009" },
  { id: "H", ar: "تحديث مرحلة ← إشعار العميل + حماية تعارض 409", en: "Milestone Update → Alert + 409 Conflict Guard", task: "MOB-032" },
] as const

const ROLLOUT_STAGES = [
  { stage: "0", ar: "اختبار داخلي (Staging + أجهزة QA الحقيقية · 48 ساعة)", en: "Internal Testing (Staging + Physical QA Devices · 48h)" },
  { stage: "1", ar: "طرح مغلق (10% / 12+ مختبر · 14 يوم لـ Google Play)", en: "Closed Beta (10% / 12+ Testers · 14d Play Track)" },
  { stage: "2", ar: "طرح تدريجي (25% ← 50% · مراقبة أخطاء < 0.5%)", en: "Staged Production (25% → 50% · Error Rate < 0.5%)" },
  { stage: "3", ar: "إطلاق كامل 100% بموافقة مسؤول قرار الإطلاق يدويًا", en: "Full 100% Release (Explicit Manual Owner Sign-Off)" },
] as const

export function ReleaseAcceptanceScreen({
  locale,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onBack,
}: ReleaseAcceptanceScreenProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const ar = locale === "ar"
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"

  const [tab, setTab] = useState<"journeys" | "matrix" | "rollout">("journeys")

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      <View style={[styles.header, { flexDirection: rowDirection, borderBottomColor: palette.border, backgroundColor: palette.card }]}>
        {onBack ? (
          <Pressable
            onPress={onBack}
            style={[styles.iconBtn, { backgroundColor: palette.surface, borderColor: palette.borderStrong }]}
          >
            <AppIcon name={rtl ? "arrow-right" : "arrow-left"} size={18} color={palette.textPrimary} />
          </Pressable>
        ) : null}
        <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start" }}>
          <AppText variant="title" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
            {ar ? "بوابة قبول الإصدار (A–H)" : "Release Acceptance Gate (A–H)"}
          </AppText>
          <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme}>
            MOB-037 · Shared D1 Two-Way Verification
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
              ? "اجتازت المسارات الثمانية A–H وعزل الشركات A↔B وإيقاف خدمة الإشعارات الإضافية دون المساس بالويب."
              : "All 8 journeys (A–H), A↔B tenant isolation, and graceful mobile add-on shutdown passed on shared D1."
          }
          locale={locale}
          resolvedTheme={resolvedTheme}
        />

        {/* Tabs */}
        <View style={[styles.tabRow, { flexDirection: rowDirection }]}>
          {(
            [
              { id: "journeys", ar: "المسارات A–H", en: "Journeys A–H" },
              { id: "matrix", ar: "العزل والتوافق", en: "Isolation" },
              { id: "rollout", ar: "الإطلاق والتراجع", en: "Rollout" },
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
                <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} style={{ color: active ? "#ffffff" : palette.textPrimary, fontWeight: "700" }}>
                  {ar ? item.ar : item.en}
                </AppText>
              </Pressable>
            )
          })}
        </View>

        {tab === "journeys" ? (
          <View style={{ gap: 10 }}>
            {JOURNEYS.map((j) => (
              <View key={j.id} style={[styles.card, { flexDirection: rowDirection, backgroundColor: palette.card, borderColor: palette.border, alignItems: "center", gap: 12 }]}>
                <View style={[styles.badgeCircle, { backgroundColor: palette.positiveSoft }]}>
                  <AppText variant="bodyStrong" locale="en" resolvedTheme={resolvedTheme} style={{ color: palette.positive }}>
                    {j.id}
                  </AppText>
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                    {ar ? j.ar : j.en}
                  </AppText>
                  <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme} align={textAlign}>
                    {`${j.task} · Verified on shared Cloudflare D1`}
                  </AppText>
                </View>
                <StatusBadge label="PASS" tone="positive" locale="en" resolvedTheme={resolvedTheme} />
              </View>
            ))}
          </View>
        ) : null}

        {tab === "matrix" ? (
          <View style={{ gap: 10 }}>
            {[
              { ar: "عزل الشركات A ↔ B (طلبات، عروض، فواتير، وثائق)", en: "Company A ↔ B Isolation (Requests, Quotes, Invoices, Docs)", tag: "403/404 PASS" },
              { ar: "تطابق الأموال (فاتورة مدفوعة جزئيًا 40,500 / 15,000 / 25,500)", en: "Financial Parity (Partially-Paid 40,500 / 15,000 / 25,500)", tag: "EXACT MATCH" },
              { ar: "صلاحيات الموظفين (موظف الوثائق ممنوع من الحسابات 403)", en: "Staff Role Isolation (Docs-only blocked from Accounting 403)", tag: "403 PASS" },
              { ar: "إيقاف خدمة إشعارات الموبايل لا يعطّل عمليات الموقع", en: "Stopping Mobile Push Service Never Breaks Website Workflows", tag: "201 PASS" },
              { ar: "حذف الحساب المشترك وحماية استعادة النسخ الاحتياطية", en: "Shared Account Deletion & Backup Tombstone Guard (MOB-040)", tag: "3/3 D1 PASS" },
              { ar: "عدم النشر التلقائي وعدم المساس ببيانات الإنتاج", en: "Zero Auto-Publish & Zero Production D1 Mutation", tag: "ENFORCED" },
            ].map((row) => (
              <View key={row.en} style={[styles.card, { flexDirection: rowDirection, backgroundColor: palette.card, borderColor: palette.border, alignItems: "center", justifyContent: "space-between", gap: 10 }]}>
                <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} style={{ flex: 1, fontWeight: "600" }} align={textAlign}>
                  {ar ? row.ar : row.en}
                </AppText>
                <StatusBadge label={row.tag} tone="positive" locale="en" resolvedTheme={resolvedTheme} />
              </View>
            ))}
          </View>
        ) : null}

        {tab === "rollout" ? (
          <View style={{ gap: 12 }}>
            <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border, gap: 10 }]}>
              <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                {ar ? "خطة التدرّج (4 مراحل)" : "Staged Rollout Plan (4 Stages)"}
              </AppText>
              {ROLLOUT_STAGES.map((s) => (
                <View key={s.stage} style={[styles.stageBox, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                  <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                    {ar ? `المرحلة ${s.stage}: ${s.ar}` : `Stage ${s.stage}: ${s.en}`}
                  </AppText>
                </View>
              ))}
            </View>
            <View style={[styles.card, { backgroundColor: palette.warningSoft, borderColor: palette.warning, gap: 6 }]}>
              <AppText variant="bodyStrong" locale={locale} resolvedTheme={resolvedTheme} align={textAlign} style={{ color: palette.warning }}>
                {ar ? "خطة التراجع الفوري (Rollback SOP)" : "Instant Rollback SOP"}
              </AppText>
              <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                {ar
                  ? "1) إيقاف الطرح التدريجي على Play وApp Store فورًا. 2) إيقاف Cron الإشعارات الإضافية دون تعطيل الموقع. 3) wrangler rollback على العامل؛ هجرات D1 (0017–0019) إضافية 100% ولا تعدّل جداول الويب."
                  : "1) Pause Play/App Store phased rollout immediately. 2) Disable mobile push Cron without impacting Web. 3) Run wrangler rollback; D1 migrations 0017–0019 are 100% additive."}
              </AppText>
            </View>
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
  badgeCircle: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  stageBox: { borderRadius: RADIUS.md, borderWidth: 1, padding: 10 },
})
