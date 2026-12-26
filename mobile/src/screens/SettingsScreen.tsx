/**
 * MOB-029 & MOB-041 — NileLink Logistics Settings Screen (Android & iOS).
 *
 * Includes:
 * - Language switcher (Arabic RTL / English LTR) with immediate layout alignment & Latin numerals.
 * - Theme switcher (System / Light / Dark) using official NileLink semantic palette.
 * - Device OS notification permission status with Enable / Open Device Settings controls.
 * - Notification Sound Enable/Disable toggle.
 * - Sound choice selector: NileLink Default Stamp (`Stamp-362622.wav`) vs System Default Sound.
 * - User-initiated Sound Preview button (plays `Stamp-362622.wav`, never fires automatically).
 * - Shortcut to Device OS Notification Settings.
 * - Smart batch grouping summary & CC0 1.0 sound attribution record.
 */

import React, { useState, useCallback, useEffect } from "react"
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"
import {
  getPalette,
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
import type { BiometricBindingRecord } from "../auth/biometricUnlockCore"
import type { SoundChoice } from "../notifications/soundConfig"
import type { PermissionState } from "../notifications/expoNotificationsRuntime"
import { playApprovedStampPreview, stopSoundPreview } from "../notifications/soundPreview"
import { openDeviceNotificationSettings } from "../notifications/deviceSettings"

import { DeviceLink } from "./DeviceLink"
import type { NileLinkMobileApiClient } from "../services/apiClient"

export interface SettingsScreenProps {
  api: NileLinkMobileApiClient
  setSyncWarning: (value:boolean)=>void
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  permissionState: PermissionState
  soundEnabled: boolean
  soundChoice: SoundChoice
  syncWarning?: boolean
  biometricBinding?: BiometricBindingRecord | null
  canEnableBiometrics?: boolean
  onEnableBiometrics?: () => void
  onDisableBiometrics?: () => void
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onRequestPermission: () => Promise<void>
  onToggleSoundEnabled: (enabled: boolean) => void
  onSelectSoundChoice: (choice: SoundChoice) => void
}

export function SettingsScreen({
  api, setSyncWarning,
  locale,
  themeMode,
  resolvedTheme,
  permissionState,
  soundEnabled,
  soundChoice,
  syncWarning = false,
  biometricBinding = null,
  canEnableBiometrics = false,
  onEnableBiometrics,
  onDisableBiometrics,
  onChangeLocale,
  onChangeThemeMode,
  onRequestPermission,
  onToggleSoundEnabled,
  onSelectSoundChoice,
}: SettingsScreenProps) {
  const palette = getPalette(resolvedTheme)
  const t = TRANSLATIONS[locale]
  const rtl = isRtlLocale(locale)
  const textAlign = rtl ? "right" : "left"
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

  const permissionBadgeColor =
    permissionState === "granted"
      ? palette.positive
      : permissionState === "denied"
        ? palette.danger
        : palette.warning

  const permissionLabel =
    permissionState === "granted"
      ? t.permissionGranted
      : permissionState === "denied"
        ? t.permissionDenied
        : t.permissionUndetermined

  const effectiveChoice: SoundChoice = soundEnabled ? (soundChoice === "silent" ? "nilelink_stamp" : soundChoice) : "silent"

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: palette.canvas }]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <DeviceLink {...{api,locale,palette,permissionState,soundEnabled,soundChoice,setSyncWarning}} />
        {/* Header */}
        <View style={styles.header}>
          <Text style={[styles.title, { color: palette.textPrimary, textAlign }]}>
            {t.settingsTitle}
          </Text>
          <Text style={[styles.subtitle, { color: palette.textSecondary, textAlign }]}>
            {t.settingsSubtitle}
          </Text>
        </View>

        {savedBannerVisible && (
          <View
            accessibilityRole="alert"
            style={[styles.banner, { backgroundColor: palette.accentSoft, borderColor: palette.accent }]}
          >
            <Text style={[styles.bannerText, { color: palette.accent, textAlign }]}>
              {t.savedIndicator}
            </Text>
          </View>
        )}

        {syncWarning && (
          <View
            accessibilityRole="alert"
            style={[styles.banner, { backgroundColor: palette.surface, borderColor: palette.warning }]}
          >
            <Text style={[styles.bannerText, { color: palette.warning, textAlign }]}>
              {t.syncErrorBanner}
            </Text>
          </View>
        )}

        {/* Section 1: Notifications & Sound (MOB-041) */}
        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
          <Text style={[styles.sectionTitle, { color: palette.textPrimary, textAlign }]}>
            {t.sectionNotifications}
          </Text>

          {/* OS Permission Row */}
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
              <Text style={[styles.rowLabel, { color: palette.textPrimary, textAlign }]}>
                {t.permissionStatusLabel}
              </Text>
              <Text style={[styles.statusText, { color: permissionBadgeColor, textAlign }]}>
                {permissionLabel}
              </Text>
            </View>
            {permissionState !== "granted" && (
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
                <Text style={[styles.pillButtonText, { color: palette.accentOnFill }]}>
                  {permissionState === "denied" ? t.deviceSettingsButton : t.enableNotificationsAction}
                </Text>
              </Pressable>
            )}
          </View>

          {/* Sound Enable / Disable Switch */}
          <View style={[styles.row, { flexDirection: rowDirection, paddingTop: SPACING.md }]}>
            <View style={styles.flexOne}>
              <Text style={[styles.rowLabel, { color: palette.textPrimary, textAlign }]}>
                {t.soundEnabledTitle}
              </Text>
              <Text style={[styles.rowDescription, { color: palette.textSecondary, textAlign }]}>
                {t.soundEnabledSubtitle}
              </Text>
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
            <Text style={[styles.subLabel, { color: palette.textSecondary, textAlign }]}>
              {t.soundChoiceLabel}
            </Text>

            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ selected: effectiveChoice === "nilelink_stamp", disabled: !soundEnabled }}
              disabled={!soundEnabled}
              onPress={() => handleSelectChoice("nilelink_stamp")}
              style={[
                styles.optionCard,
                {
                  flexDirection: rowDirection,
                  borderColor: effectiveChoice === "nilelink_stamp" ? palette.accent : palette.border,
                  backgroundColor:
                    effectiveChoice === "nilelink_stamp" ? palette.accentSoft : palette.surface,
                  opacity: soundEnabled ? 1 : 0.55,
                },
              ]}
            >
              <View
                style={[
                  styles.radioOuter,
                  { borderColor: effectiveChoice === "nilelink_stamp" ? palette.accent : palette.textTertiary },
                ]}
              >
                {effectiveChoice === "nilelink_stamp" && (
                  <View style={[styles.radioInner, { backgroundColor: palette.accent }]} />
                )}
              </View>
              <View style={styles.flexOne}>
                <Text style={[styles.optionTitle, { color: palette.textPrimary, textAlign }]}>
                  {t.soundNileLinkTitle}
                </Text>
                <Text style={[styles.optionDesc, { color: palette.textSecondary, textAlign }]}>
                  {t.soundNileLinkDesc}
                </Text>
              </View>
            </Pressable>

            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ selected: effectiveChoice === "system_default", disabled: !soundEnabled }}
              disabled={!soundEnabled}
              onPress={() => handleSelectChoice("system_default")}
              style={[
                styles.optionCard,
                {
                  flexDirection: rowDirection,
                  borderColor: effectiveChoice === "system_default" ? palette.accent : palette.border,
                  backgroundColor:
                    effectiveChoice === "system_default" ? palette.accentSoft : palette.surface,
                  opacity: soundEnabled ? 1 : 0.55,
                },
              ]}
            >
              <View
                style={[
                  styles.radioOuter,
                  { borderColor: effectiveChoice === "system_default" ? palette.accent : palette.textTertiary },
                ]}
              >
                {effectiveChoice === "system_default" && (
                  <View style={[styles.radioInner, { backgroundColor: palette.accent }]} />
                )}
              </View>
              <View style={styles.flexOne}>
                <Text style={[styles.optionTitle, { color: palette.textPrimary, textAlign }]}>
                  {t.soundSystemTitle}
                </Text>
                <Text style={[styles.optionDesc, { color: palette.textSecondary, textAlign }]}>
                  {t.soundSystemDesc}
                </Text>
              </View>
            </Pressable>

            {Platform.OS === "android" && (
              <Text style={[styles.helperText, { color: palette.textTertiary, textAlign }]}>
                {t.soundSystemUnavailableNote}
              </Text>
            )}
          </View>

          {/* User-Initiated Sound Preview Button + Device Settings Shortcut */}
          <View style={[styles.actionGroup, { flexDirection: rowDirection }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.previewSoundButton}
              onPress={() => void handlePreviewPress()}
              style={[
                styles.primaryActionButton,
                { backgroundColor: palette.accent, flex: 1 },
              ]}
            >
              <Text style={[styles.primaryActionText, { color: palette.accentOnFill }]}>
                {isPlayingPreview ? t.previewSoundPlaying : t.previewSoundButton}
              </Text>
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
              <Text style={[styles.secondaryActionText, { color: palette.textPrimary }]}>
                {t.deviceSettingsButton}
              </Text>
            </Pressable>
          </View>

          {!soundEnabled && (
            <Text style={[styles.helperText, { color: palette.textSecondary, textAlign }]}>
              {t.previewSoundMutedHint}
            </Text>
          )}

          {previewError && (
            <Text
              accessibilityRole="alert"
              style={[styles.helperText, { color: palette.danger, textAlign }]}
            >
              {previewError}
            </Text>
          )}

          <Text style={[styles.helperText, { color: palette.textTertiary, textAlign }]}>
            {t.deviceSettingsHint}
          </Text>

          {/* Smart Grouping Info Card */}
          <View style={[styles.infoBox, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <Text style={[styles.infoTitle, { color: palette.textPrimary, textAlign }]}>
              {t.smartGroupingTitle}
            </Text>
            <Text style={[styles.infoBody, { color: palette.textSecondary, textAlign }]}>
              {t.smartGroupingBody}
            </Text>
            <Text style={[styles.licenseText, { color: palette.textTertiary, textAlign }]}>
              {t.licenseLabel}: {t.licenseValue}
            </Text>
          </View>
        </View>

        {/* Section 2: Biometric App Unlock (MOB-006) */}
        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
          <Text style={[styles.sectionTitle, { color: palette.textPrimary, textAlign }]}>
            {t.biometricSettingsTitle}
          </Text>
          <View style={[styles.row, { flexDirection: rowDirection }]}>
            <View style={styles.flexOne}>
              <Text style={[styles.rowLabel, { color: palette.textPrimary, textAlign }]}>
                {biometricBinding
                  ? `${biometricBinding.maskedEmail}`
                  : t.biometricSettingsTitle}
              </Text>
              <Text style={[styles.rowDescription, { color: palette.textSecondary, textAlign }]}>
                {biometricBinding
                  ? t.biometricSettingsEnabledDesc
                  : t.biometricSettingsDisabledDesc}
              </Text>
            </View>
            {biometricBinding && onDisableBiometrics ? (
              <Pressable
                accessibilityRole="button"
                onPress={onDisableBiometrics}
                style={[styles.secondaryActionButton, { borderColor: palette.danger, backgroundColor: palette.surface }]}
              >
                <Text style={[styles.secondaryActionText, { color: palette.danger }]}>
                  {t.biometricSettingsDisableBtn}
                </Text>
              </Pressable>
            ) : canEnableBiometrics && onEnableBiometrics ? (
              <Pressable
                accessibilityRole="button"
                onPress={onEnableBiometrics}
                style={[styles.pillButton, { backgroundColor: palette.accent }]}
              >
                <Text style={[styles.pillButtonText, { color: palette.accentOnFill }]}>
                  {t.biometricSettingsEnableBtn}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        {/* Section 3: Appearance & Language (MOB-029) */}
        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
          <Text style={[styles.sectionTitle, { color: palette.textPrimary, textAlign }]}>
            {t.sectionAppearance}
          </Text>

          {/* Language Segmented Control */}
          <View style={styles.block}>
            <Text style={[styles.subLabel, { color: palette.textSecondary, textAlign }]}>
              {t.languageLabel}
            </Text>
            <View style={[styles.segmentRow, { flexDirection: rowDirection, backgroundColor: palette.surface, borderColor: palette.border }]}>
              {(["ar", "en"] as const).map((code) => {
                const active = locale === code
                return (
                  <Pressable
                    key={code}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => onChangeLocale(code)}
                    style={[
                      styles.segmentItem,
                      active && { backgroundColor: palette.accent },
                    ]}
                  >
                    <Text
                      style={[
                        styles.segmentText,
                        { color: active ? palette.accentOnFill : palette.textPrimary },
                      ]}
                    >
                      {code === "ar" ? t.languageArabic : t.languageEnglish}
                    </Text>
                  </Pressable>
                )
              })}
            </View>
          </View>

          {/* Theme Segmented Control */}
          <View style={styles.block}>
            <Text style={[styles.subLabel, { color: palette.textSecondary, textAlign }]}>
              {t.themeLabel}
            </Text>
            <View style={[styles.segmentRow, { flexDirection: rowDirection, backgroundColor: palette.surface, borderColor: palette.border }]}>
              {(["system", "light", "dark"] as const).map((mode) => {
                const active = themeMode === mode
                const label =
                  mode === "system" ? t.themeSystem : mode === "light" ? t.themeLight : t.themeDark
                return (
                  <Pressable
                    key={mode}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => onChangeThemeMode(mode)}
                    style={[
                      styles.segmentItem,
                      active && { backgroundColor: palette.accent },
                    ]}
                  >
                    <Text
                      style={[
                        styles.segmentText,
                        { color: active ? palette.accentOnFill : palette.textPrimary },
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                )
              })}
            </View>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  scrollContent: {
    padding: SPACING.lg,
    gap: SPACING.lg,
  },
  header: {
    gap: SPACING.xs,
  },
  title: {
    fontSize: 24,
    fontWeight: "800",
  },
  subtitle: {
    fontSize: 14,
  },
  banner: {
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  bannerText: {
    fontSize: 13,
    fontWeight: "600",
  },
  card: {
    borderWidth: 1,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "700",
  },
  row: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.md,
  },
  flexOne: {
    flex: 1,
    gap: 2,
  },
  rowLabel: {
    fontSize: 15,
    fontWeight: "600",
  },
  rowDescription: {
    fontSize: 13,
    lineHeight: 18,
  },
  statusText: {
    fontSize: 13,
    fontWeight: "700",
  },
  pillButton: {
    borderRadius: RADIUS.pill,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  pillButtonText: {
    fontSize: 12,
    fontWeight: "700",
  },
  block: {
    gap: SPACING.sm,
  },
  subLabel: {
    fontSize: 13,
    fontWeight: "600",
  },
  optionCard: {
    alignItems: "center",
    gap: SPACING.md,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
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
  optionTitle: {
    fontSize: 14,
    fontWeight: "700",
  },
  optionDesc: {
    fontSize: 12,
    lineHeight: 17,
  },
  actionGroup: {
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
  primaryActionButton: {
    borderRadius: RADIUS.md,
    paddingVertical: 12,
    paddingHorizontal: SPACING.md,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryActionText: {
    fontSize: 13,
    fontWeight: "700",
  },
  secondaryActionButton: {
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingVertical: 12,
    paddingHorizontal: SPACING.md,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryActionText: {
    fontSize: 13,
    fontWeight: "600",
  },
  helperText: {
    fontSize: 12,
    lineHeight: 17,
  },
  infoBox: {
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    gap: SPACING.xs,
  },
  infoTitle: {
    fontSize: 13,
    fontWeight: "700",
  },
  infoBody: {
    fontSize: 12,
    lineHeight: 18,
  },
  licenseText: {
    fontSize: 11,
    marginTop: SPACING.xs,
  },
  segmentRow: {
    borderWidth: 1,
    borderRadius: RADIUS.md,
    padding: 4,
    gap: 4,
  },
  segmentItem: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: RADIUS.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  segmentText: {
    fontSize: 13,
    fontWeight: "700",
  },
})
