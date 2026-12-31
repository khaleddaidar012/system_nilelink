/**
 * MOB-029 & MOB-041 — NileLink Logistics Settings Screen
 * (Matched to Official Figma `Settings` `4:66884`, `4:66970`, `4:67056`, `4:67142`).
 *
 * Guarantees:
 * - Language switcher (`العربية RTL` / `English LTR`) applies RTL immediately with Latin numerals
 *   and strictly separates display language from commercial/business data (invoices, amounts, currencies).
 * - Theme switcher defaults to `System` (auto), with explicit `Light` and `Dark` overrides;
 *   OS theme changes affect the app ONLY while in `System` mode.
 * - Reflects actual OS notification permission state (`granted` / `denied` / `undetermined`),
 *   re-checks on return from Device Settings, and provides a direct OS Settings link +
 *   all MOB-041 approved `Stamp-362622.wav` sound & preview controls.
 * - Preserves biometric unlock toggles and per-user local preference scope clarity.
 */

import React, { useState, useCallback, useEffect } from "react"
import {
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from "react-native"
import { StatusBadge, StateBanner } from "../components/ui"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  SPACING,
  type ResolvedTheme,
  type ThemeMode,
} from "../theme/tokens"
import {
  isRtlLocale,
  TRANSLATIONS,
  type AppLocale,
} from "../i18n/translations"
import { formatCurrencyAmount } from "../theme/formatting"
import type { BiometricBindingRecord } from "../auth/biometricUnlockCore"
import type { SoundChoice } from "../notifications/soundConfig"
import type { PermissionState } from "../notifications/expoNotificationsRuntime"
import { playApprovedStampPreview, stopSoundPreview } from "../notifications/soundPreview"
import { openDeviceNotificationSettings } from "../notifications/deviceSettings"
import { DeviceLink } from "./DeviceLink"
import {
  buildPublicLegalPagePath,
  describeDataDeletionSeparation,
  type LegalPageKey,
} from "../portal/legalPagesCore"
import type { NileLinkMobileApiClient } from "../services/apiClient"

export interface SettingsScreenProps {
  api: NileLinkMobileApiClient
  setSyncWarning: (value: boolean) => void
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  permissionState: PermissionState
  soundEnabled: boolean
  soundChoice: SoundChoice
  syncWarning?: boolean
  preferenceScopeLabel?: string
  biometricBinding?: BiometricBindingRecord | null
  canEnableBiometrics?: boolean
  onEnableBiometrics?: () => void
  onDisableBiometrics?: () => void
  onOpenSecurity?: () => void
  onOpenLegalPage?: (page: LegalPageKey) => void
  onOpenDeleteAccount?: () => void
  onRefreshPermissionStatus?: () => Promise<void> | void
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onRequestPermission: () => Promise<void>
  onToggleSoundEnabled: (enabled: boolean) => void
  onSelectSoundChoice: (choice: SoundChoice) => void
}

export function SettingsScreen({
  api,
  setSyncWarning,
  locale,
  themeMode,
  resolvedTheme,
  permissionState,
  soundEnabled,
  soundChoice,
  syncWarning = false,
  preferenceScopeLabel,
  biometricBinding = null,
  canEnableBiometrics = false,
  onEnableBiometrics,
  onDisableBiometrics,
  onOpenSecurity,
  onOpenLegalPage,
  onOpenDeleteAccount,
  onRefreshPermissionStatus,
  onChangeLocale,
  onChangeThemeMode,
  onRequestPermission,
  onToggleSoundEnabled,
  onSelectSoundChoice,
}: SettingsScreenProps) {
  const palette = getPalette(resolvedTheme)
  const heroBg = resolvedTheme === "dark" ? "#1e1c1a" : "#161616"
  const heroText = "#f2eee6"
  const heroMuted = "#b8b0a4"
  const t = TRANSLATIONS[locale]
  const ar = locale === "ar"
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"

  const [isPlayingPreview, setIsPlayingPreview] = useState(false)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [savedBannerVisible, setSavedBannerVisible] = useState(false)

  useEffect(() => {
    return () => {
      void stopSoundPreview()
    }
  }, [])

  const flashSaved = useCallback(() => {
    setSavedBannerVisible(true)
    setTimeout(() => setSavedBannerVisible(false), 1800)
  }, [])

  const handleSelectLocale = useCallback(
    (next: AppLocale) => {
      onChangeLocale(next)
      flashSaved()
    },
    [flashSaved, onChangeLocale],
  )

  const handleSelectTheme = useCallback(
    (next: ThemeMode) => {
      onChangeThemeMode(next)
      flashSaved()
    },
    [flashSaved, onChangeThemeMode],
  )

  const handleToggleSound = useCallback(
    (next: boolean) => {
      onToggleSoundEnabled(next)
      flashSaved()
    },
    [onToggleSoundEnabled, flashSaved],
  )

  const handleSelectChoice = useCallback(
    (choice: SoundChoice) => {
      onSelectSoundChoice(choice)
      flashSaved()
    },
    [onSelectSoundChoice, flashSaved],
  )

  const handlePreviewPress = useCallback(async () => {
    setPreviewError(null)
    if (isPlayingPreview) {
      await stopSoundPreview()
      setIsPlayingPreview(false)
      return
    }
    try {
      setIsPlayingPreview(true)
      await playApprovedStampPreview(() => {
        setIsPlayingPreview(false)
      })
    } catch {
      setIsPlayingPreview(false)
      setPreviewError(t.previewSoundError)
    }
  }, [isPlayingPreview, t.previewSoundError])

  const permissionTone =
    permissionState === "granted"
      ? "positive"
      : permissionState === "denied"
        ? "danger"
        : "warning"

  const permissionLabel =
    permissionState === "granted"
      ? t.permissionGranted
      : permissionState === "denied"
        ? t.permissionDenied
        : t.permissionUndetermined

  const effectiveChoice: SoundChoice = soundEnabled
    ? soundChoice === "silent"
      ? "nilelink_stamp"
      : soundChoice
    : "silent"

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <DeviceLink
          {...{ api, locale, palette, permissionState, soundEnabled, soundChoice, setSyncWarning }}
        />

        {/* Dark Obsidian Summary Card (Active Locale, Theme Mode & Local Scope) */}
        <View style={[styles.heroCard, { backgroundColor: heroBg }]}>
          <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
            <View style={styles.flexOne}>
              <AppText variant="h2" locale={locale} resolvedTheme="dark" style={{ color: heroText }}>
                {t.settingsTitle}
              </AppText>
              <AppText variant="caption" locale={locale} resolvedTheme="dark" style={{ color: heroMuted }}>
                {t.settingsSubtitle}
              </AppText>
            </View>
            <View style={styles.heroIconWrap}>
              <AppIcon name="settings" size={22} color="#df7b4f" />
            </View>
          </View>

          <View style={[styles.heroPills, { flexDirection: rowDirection }]}>
            <StatusBadge
              label={ar ? "العربية (RTL · 0-9)" : "English (LTR · 0-9)"}
              tone="info"
              locale={locale}
              resolvedTheme="dark"
            />
            <StatusBadge
              label={
                themeMode === "system"
                  ? ar
                    ? `تلقائي (${resolvedTheme === "dark" ? "داكن" : "فاتح"})`
                    : `System (${resolvedTheme})`
                  : themeMode === "dark"
                    ? ar
                      ? "داكن (ثابت)"
                      : "Dark (locked)"
                    : ar
                      ? "فاتح (ثابت)"
                      : "Light (locked)"
              }
              tone="neutral"
              locale={locale}
              resolvedTheme="dark"
            />
          </View>

          <AppText variant="caption" locale={locale} resolvedTheme="dark" style={{ color: heroMuted }}>
            {preferenceScopeLabel
              ? ar
                ? `نطاق الحفظ المحلي: ${preferenceScopeLabel} (لا يغيّر إعدادات الموقع أو البيانات التجارية)`
                : `Local device scope: ${preferenceScopeLabel} (display only — never alters business data or web prefs)`
              : ar
                ? "تُحفظ تفضيلات اللغة والمظهر محليًا ضمن نطاق حسابك على هذا الجهاز فقط."
                : "Display preferences are saved locally per account on this device only."}
          </AppText>
        </View>

        {savedBannerVisible ? (
          <StateBanner
            tone="positive"
            message={t.savedIndicator}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        ) : null}

        {syncWarning ? (
          <StateBanner
            tone="warning"
            message={t.syncErrorBanner}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        ) : null}

        {/* Section 1: Display Language & Theme Mode (MOB-029 Primary Controls) */}
        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
          <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
            <View style={[styles.inlineRow, { flexDirection: rowDirection }]}>
              <AppIcon name="globe" size={18} color={palette.accent} />
              <AppText variant="title" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                {t.sectionAppearance}
              </AppText>
            </View>
          </View>

          {/* Language Segmented Control */}
          <View style={styles.block}>
            <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
              {t.languageLabel}
            </AppText>
            <View
              style={[
                styles.segmentRow,
                {
                  flexDirection: rowDirection,
                  backgroundColor: palette.surface,
                  borderColor: palette.border,
                },
              ]}
            >
              {(["ar", "en"] as const).map((code) => {
                const active = locale === code
                return (
                  <Pressable
                    key={code}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => handleSelectLocale(code)}
                    style={[
                      styles.segmentItem,
                      active && { backgroundColor: palette.accent },
                    ]}
                  >
                    <AppText
                      variant="bodyStrong"
                      locale={code}
                      resolvedTheme={resolvedTheme}
                      align="center"
                      style={{ color: active ? palette.accentOnFill : palette.textPrimary }}
                    >
                      {code === "ar" ? t.languageArabic : t.languageEnglish}
                    </AppText>
                  </Pressable>
                )
              })}
            </View>

            {/* Latin numerals + commercial data separation sample */}
            <View
              style={[
                styles.sampleStrip,
                {
                  flexDirection: rowDirection,
                  backgroundColor: palette.surface,
                  borderColor: palette.border,
                },
              ]}
            >
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} style={styles.flexOne}>
                {ar
                  ? "الأرقام والعملات التجارية تبقى لاتينية ودقيقة في كل اللغات:"
                  : "Business amounts & currencies stay Latin & unchanged across locales:"}
              </AppText>
              <AppText variant="mono" tone="accent" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                {formatCurrencyAmount(48500, "EGP", locale)}
              </AppText>
            </View>
          </View>

          {/* Theme Segmented Control (System default, Light, Dark) */}
          <View style={styles.block}>
            <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
              {t.themeLabel}
            </AppText>
            <View
              style={[
                styles.segmentRow,
                {
                  flexDirection: rowDirection,
                  backgroundColor: palette.surface,
                  borderColor: palette.border,
                },
              ]}
            >
              {(
                [
                  { mode: "system" as const, icon: "smartphone" as const, label: t.themeSystem },
                  { mode: "light" as const, icon: "sun" as const, label: t.themeLight },
                  { mode: "dark" as const, icon: "moon" as const, label: t.themeDark },
                ] as const
              ).map((item) => {
                const active = themeMode === item.mode
                return (
                  <Pressable
                    key={item.mode}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => handleSelectTheme(item.mode)}
                    style={[
                      styles.segmentItem,
                      styles.themeSegmentBtn,
                      active && { backgroundColor: palette.accent },
                    ]}
                  >
                    <AppIcon
                      name={item.icon}
                      size={14}
                      color={active ? palette.accentOnFill : palette.textSecondary}
                    />
                    <AppText
                      variant="caption"
                      locale={locale}
                      resolvedTheme={resolvedTheme}
                      style={{
                        color: active ? palette.accentOnFill : palette.textPrimary,
                        fontWeight: "600",
                      }}
                    >
                      {item.label}
                    </AppText>
                  </Pressable>
                )
              })}
            </View>
            <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
              {themeMode === "system"
                ? ar
                  ? "الوضع التلقائي مفعّل: سيتبع التطبيق سمة نظام الجهاز فور تغيّرها."
                  : "Auto mode active: follows device OS light/dark changes automatically."
                : ar
                  ? "مظهر ثابت مفعّل: لن يؤثر تغيير سمة النظام على اختيارك الحالي."
                  : "Manual theme locked: OS system theme changes will not override your choice."}
            </AppText>
          </View>
        </View>

        {/* Section 2: Notifications & Approved Sound (MOB-029 + MOB-041) */}
        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
          <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
            <View style={[styles.inlineRow, { flexDirection: rowDirection }]}>
              <AppIcon name="bell" size={18} color={palette.accent} />
              <AppText variant="title" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                {t.sectionNotifications}
              </AppText>
            </View>
            <StatusBadge
              label={permissionLabel}
              tone={permissionTone}
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          </View>

          {/* OS Permission Row + Refresh */}
          <View
            style={[
              styles.row,
              {
                flexDirection: rowDirection,
                borderBottomColor: palette.border,
                borderBottomWidth: StyleSheet.hairlineWidth,
                paddingBottom: SPACING.md,
              },
            ]}
          >
            <View style={styles.flexOne}>
              <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                {t.permissionStatusLabel}
              </AppText>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {permissionState === "denied"
                  ? ar
                    ? "تم رفض الإذن من نظام الجهاز — افتح إعدادات الجهاز لتفعيله وسيُعاد الفحص فور العودة."
                    : "Denied at OS level — open Device Settings to enable; status re-checks automatically on return."
                  : permissionState === "granted"
                    ? ar
                      ? "الإذن مفعّل فعليًا على مستوى نظام التشغيل."
                      : "OS notification permission is actively granted."
                    : ar
                      ? "لم يُطلب إذن الإشعارات بعد."
                      : "Notification permission has not been granted yet."}
              </AppText>
            </View>
            {permissionState !== "granted" ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  if (permissionState === "denied") {
                    void openDeviceNotificationSettings()
                  } else {
                    void onRequestPermission()
                  }
                }}
                style={[styles.pillButton, { backgroundColor: palette.accent }]}
              >
                <AppText variant="caption" locale={locale} resolvedTheme="dark" style={{ color: palette.accentOnFill, fontWeight: "700" }}>
                  {permissionState === "denied" ? t.deviceSettingsButton : t.enableNotificationsAction}
                </AppText>
              </Pressable>
            ) : onRefreshPermissionStatus ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => void onRefreshPermissionStatus()}
                style={[styles.iconRefreshBtn, { borderColor: palette.borderStrong, backgroundColor: palette.surface }]}
              >
                <AppIcon name="refresh-cw" size={16} color={palette.textSecondary} />
              </Pressable>
            ) : null}
          </View>

          {/* Sound Enable / Disable Switch */}
          <View style={[styles.row, { flexDirection: rowDirection, paddingTop: SPACING.xs }]}>
            <View style={styles.flexOne}>
              <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                {t.soundEnabledTitle}
              </AppText>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {t.soundEnabledSubtitle}
              </AppText>
            </View>
            <Switch
              accessibilityLabel={t.soundEnabledTitle}
              value={soundEnabled}
              onValueChange={handleToggleSound}
              trackColor={{ false: palette.muted, true: palette.accent }}
              thumbColor={palette.card}
            />
          </View>

          {/* Sound Tone Selector: NileLink Default Stamp vs System Default */}
          <View style={styles.block}>
            <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
              {t.soundChoiceLabel}
            </AppText>

            {(
              [
                {
                  key: "nilelink_stamp" as const,
                  title: t.soundNileLinkTitle,
                  desc: t.soundNileLinkDesc,
                },
                {
                  key: "system_default" as const,
                  title: t.soundSystemTitle,
                  desc: t.soundSystemDesc,
                },
              ] as const
            ).map((opt) => {
              const selected = effectiveChoice === opt.key
              return (
                <Pressable
                  key={opt.key}
                  accessibilityRole="radio"
                  accessibilityState={{ selected, disabled: !soundEnabled }}
                  disabled={!soundEnabled}
                  onPress={() => handleSelectChoice(opt.key)}
                  style={[
                    styles.optionCard,
                    {
                      flexDirection: rowDirection,
                      borderColor: selected ? palette.accent : palette.border,
                      backgroundColor: selected ? palette.accentSoft : palette.surface,
                      opacity: soundEnabled ? 1 : 0.55,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.radioOuter,
                      { borderColor: selected ? palette.accent : palette.textTertiary },
                    ]}
                  >
                    {selected ? (
                      <View style={[styles.radioInner, { backgroundColor: palette.accent }]} />
                    ) : null}
                  </View>
                  <View style={styles.flexOne}>
                    <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                      {opt.title}
                    </AppText>
                    <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                      {opt.desc}
                    </AppText>
                  </View>
                </Pressable>
              )
            })}

            {Platform.OS === "android" ? (
              <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
                {t.soundSystemUnavailableNote}
              </AppText>
            ) : null}
          </View>

          {/* User-Initiated Sound Preview Button + Device Settings Shortcut */}
          <View style={[styles.actionGroup, { flexDirection: rowDirection }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.previewSoundButton}
              onPress={() => void handlePreviewPress()}
              style={[styles.primaryActionButton, { backgroundColor: palette.accent, flex: 1 }]}
            >
              <AppText variant="caption" locale={locale} resolvedTheme="dark" style={{ color: palette.accentOnFill, fontWeight: "700" }}>
                {isPlayingPreview ? t.previewSoundPlaying : t.previewSoundButton}
              </AppText>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.deviceSettingsButton}
              onPress={() => void openDeviceNotificationSettings()}
              style={[
                styles.secondaryActionButton,
                { borderColor: palette.borderStrong, backgroundColor: palette.surface, flex: 1 },
              ]}
            >
              <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} style={{ fontWeight: "600" }}>
                {t.deviceSettingsButton}
              </AppText>
            </Pressable>
          </View>

          {!soundEnabled ? (
            <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
              {t.previewSoundMutedHint}
            </AppText>
          ) : null}

          {previewError ? (
            <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
              {previewError}
            </AppText>
          ) : null}

          {/* Smart Grouping & Preview Privacy Info Card (MOB-041 + MOB-058) */}
          <View style={[styles.infoBox, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} style={{ fontWeight: "700" }}>
              {t.smartGroupingTitle}
            </AppText>
            <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
              {t.smartGroupingBody}
            </AppText>
            <View
              style={[
                styles.rowBetween,
                {
                  flexDirection: rowDirection,
                  paddingTop: SPACING.xs,
                  marginTop: SPACING.xs,
                  borderTopWidth: StyleSheet.hairlineWidth,
                  borderTopColor: palette.border,
                },
              ]}
            >
              <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} style={{ fontWeight: "700", flex: 1 }}>
                {ar ? "حماية معاينة الرسائل على شاشة القفل" : "Lock-Screen Message Preview Privacy"}
              </AppText>
              <StatusBadge
                label={ar ? "محمي · PRIVATE" : "PROTECTED · PRIVATE"}
                tone="positive"
                locale={locale}
                resolvedTheme={resolvedTheme}
              />
            </View>
            <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
              {ar
                ? "تُخفى نصوص واتساب ومحتوى الإيميل ورموز OTP والمبالغ المالية من شاشة القفل تلقائيًا، وتُمسح إشعارات الحساب السابق فور تبديل الحساب."
                : "WhatsApp text, email bodies, OTP codes, and amounts stay hidden on locked screens, and stale alerts clear automatically on account switch."}
            </AppText>
            <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
              {t.licenseLabel}: {t.licenseValue}
            </AppText>
          </View>
        </View>

        {/* Section 3: Biometric Unlock & Security Shortcut (MOB-006 + MOB-028 + MOB-029) */}
        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
          <View style={[styles.inlineRow, { flexDirection: rowDirection }]}>
            <AppIcon name="scan-face" size={18} color={palette.accent} />
            <AppText variant="title" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
              {t.biometricSettingsTitle}
            </AppText>
          </View>

          <View style={[styles.row, { flexDirection: rowDirection }]}>
            <View style={styles.flexOne}>
              <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                {biometricBinding ? biometricBinding.maskedEmail : t.biometricSettingsTitle}
              </AppText>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {biometricBinding ? t.biometricSettingsEnabledDesc : t.biometricSettingsDisabledDesc}
              </AppText>
            </View>
            {biometricBinding && onDisableBiometrics ? (
              <Pressable
                accessibilityRole="button"
                onPress={onDisableBiometrics}
                style={[
                  styles.secondaryActionButton,
                  { borderColor: palette.danger, backgroundColor: palette.surface },
                ]}
              >
                <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme} style={{ fontWeight: "600" }}>
                  {t.biometricSettingsDisableBtn}
                </AppText>
              </Pressable>
            ) : canEnableBiometrics && onEnableBiometrics ? (
              <Pressable
                accessibilityRole="button"
                onPress={onEnableBiometrics}
                style={[styles.pillButton, { backgroundColor: palette.accent }]}
              >
                <AppText variant="caption" locale={locale} resolvedTheme="dark" style={{ color: palette.accentOnFill, fontWeight: "700" }}>
                  {t.biometricSettingsEnableBtn}
                </AppText>
              </Pressable>
            ) : null}
          </View>

          {onOpenSecurity ? (
            <Pressable
              accessibilityRole="button"
              onPress={onOpenSecurity}
              style={[
                styles.linkRow,
                { flexDirection: rowDirection, borderColor: palette.border, backgroundColor: palette.surface },
              ]}
            >
              <AppIcon name="shield-check" size={16} color={palette.accent} />
              <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} style={styles.flexOne}>
                {ar ? "كلمة المرور وقنوات التواصل" : "Password & communication channels"}
              </AppText>
              <AppIcon
                name={rtl ? "chevron-left" : "chevron-right"}
                size={16}
                color={palette.textTertiary}
              />
            </Pressable>
          ) : null}
        </View>

        {/* MOB-057: Privacy Policy, Terms & Data Deletion Instructions (distinct from Account Deletion Execution!) */}
        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
          <View style={[styles.inlineRow, { flexDirection: rowDirection }]}>
            <AppIcon name="legal-documents" size={18} color={palette.accent} />
            <View style={styles.flexOne}>
              <AppText variant="title" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                {ar ? "الخصوصية والشروط وحذف البيانات" : "Privacy, Terms & Data Deletion"}
              </AppText>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {ar
                  ? "المستندات القانونية الرسمية للموقع بمسار العربية أو الإنجليزية حسب لغتك"
                  : "Official localized website legal pages (/ar or /en matching your language)"}
              </AppText>
            </View>
          </View>

          {(
            [
              {
                page: "privacy-policy" as LegalPageKey,
                icon: "shield-check" as const,
                arTitle: "سياسة الخصوصية",
                enTitle: "Privacy Policy",
                arSub: "كيف نجمع ونستخدم ونحمي بياناتك ومحادثات واتساب",
                enSub: "How we collect, use, and protect your data and WhatsApp chats",
              },
              {
                page: "terms" as LegalPageKey,
                icon: "file-text" as const,
                arTitle: "شروط الاستخدام",
                enTitle: "Terms of Use",
                arSub: "ضوابط البوابة وعروض الأسعار والتتبع والفواتير",
                enSub: "Portal terms, quotations, tracking, and billing guidelines",
              },
              {
                page: "data-deletion" as LegalPageKey,
                icon: "info" as const,
                arTitle: "تعليمات طلب حذف البيانات",
                enTitle: "Data Deletion Instructions",
                arSub: "إرشادات طلب حذف محادثة أو سجل بالبريد (لا ينفّذ حذفًا فوريًا للحساب)",
                enSub: "Guide to request record removal by email (does not delete account immediately)",
              },
            ] as const
          ).map((item) => (
            <Pressable
              key={item.page}
              accessibilityRole="button"
              onPress={() => {
                if (onOpenLegalPage) {
                  onOpenLegalPage(item.page)
                } else {
                  void Linking.openURL(api.getPublicLegalPageUrl(locale, item.page)).catch(() => {})
                }
              }}
              style={[
                styles.linkRow,
                { flexDirection: rowDirection, borderColor: palette.border, backgroundColor: palette.surface },
              ]}
            >
              <AppIcon name={item.icon} size={16} color={palette.accent} />
              <View style={styles.flexOne}>
                <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                  {ar ? item.arTitle : item.enTitle}
                </AppText>
                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                  {ar ? item.arSub : item.enSub}
                </AppText>
                <AppText variant="caption" tone="tertiary" locale="en" resolvedTheme={resolvedTheme} style={{ fontSize: 11 }}>
                  {buildPublicLegalPagePath(locale, item.page)}
                </AppText>
              </View>
              <AppIcon
                name={rtl ? "chevron-left" : "chevron-right"}
                size={16}
                color={palette.textTertiary}
              />
            </Pressable>
          ))}
        </View>

        {/* MOB-040: Preserved In-App Account Deletion Execution (Strictly Separate from Instructions Above!) */}
        {onOpenDeleteAccount ? (
          <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.danger }]}>
            <View style={[styles.inlineRow, { flexDirection: rowDirection }]}>
              <AppIcon name="log-out" size={18} color={palette.danger} />
              <View style={styles.flexOne}>
                <AppText variant="bodyStrong" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
                  {describeDataDeletionSeparation(locale).executionTitle}
                </AppText>
                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                  {describeDataDeletionSeparation(locale).executionSummary}
                </AppText>
              </View>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={onOpenDeleteAccount}
              style={[
                styles.linkRow,
                { flexDirection: rowDirection, borderColor: palette.danger, backgroundColor: palette.dangerSoft },
              ]}
            >
              <AppIcon name="log-out" size={16} color={palette.danger} />
              <AppText variant="bodyStrong" tone="danger" locale={locale} resolvedTheme={resolvedTheme} style={styles.flexOne}>
                {ar ? "حذف الحساب نهائيًا (الهاتف والموقع)" : "Delete Account Permanently (Mobile & Web)"}
              </AppText>
              <AppIcon
                name={rtl ? "chevron-left" : "chevron-right"}
                size={16}
                color={palette.danger}
              />
            </Pressable>
          </View>
        ) : null}
      </ScrollView>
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
    paddingBottom: 28,
    gap: 14,
  },
  heroCard: {
    borderRadius: 24,
    padding: 18,
    gap: 12,
  },
  heroIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "rgba(223, 123, 79, 0.16)",
    alignItems: "center",
    justifyContent: "center",
  },
  heroPills: {
    flexWrap: "wrap",
    gap: 8,
  },
  card: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
    gap: 12,
  },
  rowBetween: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  inlineRow: {
    alignItems: "center",
    gap: 8,
  },
  row: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  flexOne: {
    flex: 1,
    gap: 2,
  },
  pillButton: {
    borderRadius: RADIUS.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  iconRefreshBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  block: {
    gap: 8,
  },
  segmentRow: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 4,
    gap: 4,
  },
  segmentItem: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  themeSegmentBtn: {
    flexDirection: "row",
    gap: 5,
  },
  sampleStrip: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignItems: "center",
    gap: 8,
  },
  optionCard: {
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
  },
  radioOuter: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  actionGroup: {
    gap: 8,
    marginTop: 2,
  },
  primaryActionButton: {
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryActionButton: {
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  infoBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  linkRow: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    alignItems: "center",
    gap: 10,
  },
})
