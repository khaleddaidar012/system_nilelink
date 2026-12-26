/**
 * MOB-003 — NileLink Mobile Design System Interactive Specimen Screen.
 *
 * Showcases every unified Arabic RTL / English LTR and Light / Dark component:
 * tokens, palette, typography scale, Latin numeral formatting, directional arrows,
 * 52px/12px buttons, status badges, banners, keyboard-safe inputs, and BottomSheet.
 */

import React, { useState } from "react"
import { Pressable, StyleSheet, View } from "react-native"
import {
  AppButton,
  AppCard,
  AppInput,
  AppText,
  BottomSheet,
  ScreenContainer,
  StateBanner,
  StatusBadge,
} from "../components/ui"
import { isRtlLocale, TRANSLATIONS, type AppLocale } from "../i18n/translations"
import {
  formatCurrencyAmount,
  formatDateDMY,
  getDirectionalSymbol,
} from "../theme/formatting"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  SPACING,
  type ResolvedTheme,
  type ThemeMode,
} from "../theme/tokens"

export interface DesignSystemScreenProps {
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
}

export function DesignSystemScreen({
  locale,
  themeMode,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
}: DesignSystemScreenProps) {
  const palette = getPalette(resolvedTheme)
  const t = TRANSLATIONS[locale]
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"

  const [sampleLoading, setSampleLoading] = useState(false)
  const [refCode, setRefCode] = useState("NL-REQ-2026-0148")
  const [forceInputError, setForceInputError] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [sheetConfirmed, setSheetConfirmed] = useState(false)

  const inputError =
    forceInputError || refCode.trim().length < 4 ? t.dsInputRefError : undefined

  const swatches: Array<{ name: string; hex: string }> = [
    { name: "Canvas", hex: palette.canvas },
    { name: "Surface", hex: palette.surface },
    { name: "Card", hex: palette.card },
    { name: "Accent", hex: palette.accent },
    { name: "Positive", hex: palette.positive },
    { name: "Warning", hex: palette.warning },
    { name: "Danger", hex: palette.danger },
    { name: "Info", hex: palette.info },
  ]

  return (
    <ScreenContainer resolvedTheme={resolvedTheme}>
      {/* Hero Header & Live Language / Theme Controls */}
      <View style={styles.heroBlock}>
        <View style={[styles.controlRow, { flexDirection: rowDirection }]}>
          <StatusBadge label="MOB-003 · 390×844" tone="accent" locale={locale} resolvedTheme={resolvedTheme} />

          <View style={[styles.quickGroup, { flexDirection: rowDirection }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={locale === "ar" ? "Switch to English" : "التبديل إلى العربية"}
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
              accessibilityLabel={t.themeLabel}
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
        </View>

        <AppText variant="h1" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
          {t.dsTitle}
        </AppText>
        <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
          {t.dsSubtitle}
        </AppText>
        <AppText variant="caption" tone="accent" locale={locale} resolvedTheme={resolvedTheme} latinDigits>
          {t.dsGeometryNote}
        </AppText>
      </View>

      {/* 1. Semantic Palette Swatches */}
      <AppText variant="label" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
        {t.dsSectionColors}
      </AppText>
      <AppCard resolvedTheme={resolvedTheme} variant="elevated">
        <View style={[styles.swatchGrid, { flexDirection: rowDirection }]}>
          {swatches.map((swatch) => (
            <View
              key={swatch.name}
              style={[
                styles.swatchTile,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <View
                style={[
                  styles.swatchColor,
                  { backgroundColor: swatch.hex, borderColor: palette.borderStrong },
                ]}
              />
              <AppText variant="label" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                {swatch.name}
              </AppText>
              <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme} latinDigits>
                {swatch.hex}
              </AppText>
            </View>
          ))}
        </View>
      </AppCard>

      {/* 2. Typography Scale */}
      <AppText variant="label" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
        {t.dsSectionTypography}
      </AppText>
      <AppCard resolvedTheme={resolvedTheme}>
        <AppText variant="display" tone="primary" locale={locale} resolvedTheme={resolvedTheme} latinDigits>
          NileLink 2026
        </AppText>
        <AppText variant="h2" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
          {t.dsSampleHeading}
        </AppText>
        <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
          {t.dsSampleBody}
        </AppText>
        <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme} latinDigits>
          Display 28 · H1 22 · H2 18 · Title 16 · Body 14 · Caption 12
        </AppText>
      </AppCard>

      {/* 3. Latin Numerals & RTL Mirroring */}
      <AppText variant="label" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
        {t.dsSectionFormatting}
      </AppText>
      <AppCard resolvedTheme={resolvedTheme}>
        <MetricRow
          label={t.dsSampleShipmentLabel}
          value="NL-REQ-2026-0148"
          locale={locale}
          resolvedTheme={resolvedTheme}
          rowDirection={rowDirection}
        />
        <MetricRow
          label={t.dsSampleWholeAmountLabel}
          value={formatCurrencyAmount(14500, "EGP", locale)}
          locale={locale}
          resolvedTheme={resolvedTheme}
          rowDirection={rowDirection}
        />
        <MetricRow
          label={t.dsSampleDecimalAmountLabel}
          value={formatCurrencyAmount(2450.5, "USD", locale)}
          locale={locale}
          resolvedTheme={resolvedTheme}
          rowDirection={rowDirection}
        />
        <MetricRow
          label={t.dsSampleDateLabel}
          value={formatDateDMY("2026-12-26T00:00:00.000Z")}
          locale={locale}
          resolvedTheme={resolvedTheme}
          rowDirection={rowDirection}
        />
        <MetricRow
          label={t.dsSampleDirectionLabel}
          value={`${getDirectionalSymbol("back", locale)}  ${getDirectionalSymbol("chevron", locale)}  ${getDirectionalSymbol("forward", locale)}`}
          locale={locale}
          resolvedTheme={resolvedTheme}
          rowDirection={rowDirection}
        />
      </AppCard>

      {/* 4. Buttons (Height 52, Radius 12, Min Touch 44) */}
      <AppText variant="label" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
        {t.dsSectionButtons}
      </AppText>
      <AppCard resolvedTheme={resolvedTheme}>
        <AppButton
          label={t.dsBtnPrimary}
          variant="primary"
          loading={sampleLoading}
          trailingGlyph="forward"
          locale={locale}
          resolvedTheme={resolvedTheme}
          onPress={() => setSampleLoading((prev) => !prev)}
        />
        <AppButton
          label={t.dsBtnSecondary}
          variant="secondary"
          trailingGlyph="chevron"
          locale={locale}
          resolvedTheme={resolvedTheme}
          onPress={() => setSampleLoading(false)}
        />
        <AppButton
          label={t.dsBtnOutline}
          variant="outline"
          trailingGlyph="back"
          locale={locale}
          resolvedTheme={resolvedTheme}
          onPress={() => setSampleLoading(false)}
        />
        <AppButton
          label={t.dsBtnDanger}
          variant="danger"
          locale={locale}
          resolvedTheme={resolvedTheme}
          onPress={() => setSampleLoading(false)}
        />
        <View style={[styles.inlineButtonRow, { flexDirection: rowDirection }]}>
          <AppButton
            label={t.dsBtnToggleLoading}
            variant="ghost"
            fullWidth={false}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => setSampleLoading((prev) => !prev)}
            style={styles.flexOne}
          />
          <AppButton
            label={t.dsBtnDisabled}
            variant="primary"
            disabled
            fullWidth={false}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => {}}
            style={styles.flexOne}
          />
        </View>
      </AppCard>

      {/* 5. Status Badges & State Banners */}
      <AppText variant="label" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
        {t.dsSectionBadges}
      </AppText>
      <AppCard resolvedTheme={resolvedTheme}>
        <View style={[styles.badgeWrap, { flexDirection: rowDirection }]}>
          <StatusBadge label={t.dsBadgeApproved} tone="positive" locale={locale} resolvedTheme={resolvedTheme} />
          <StatusBadge label={t.dsBadgePending} tone="warning" locale={locale} resolvedTheme={resolvedTheme} />
          <StatusBadge label={t.dsBadgeRejected} tone="danger" locale={locale} resolvedTheme={resolvedTheme} />
          <StatusBadge label={t.dsBadgeInTransit} tone="info" locale={locale} resolvedTheme={resolvedTheme} />
          <StatusBadge label={t.dsBadgeAccent} tone="accent" locale={locale} resolvedTheme={resolvedTheme} />
        </View>
        {sheetConfirmed && (
          <StateBanner
            tone="positive"
            message={t.dsSheetConfirmedBanner}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        )}
      </AppCard>

      {/* 6. Inputs & Keyboard Protection */}
      <AppText variant="label" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
        {t.dsSectionInputs}
      </AppText>
      <AppCard resolvedTheme={resolvedTheme}>
        <AppInput
          label={t.dsInputRefLabel}
          value={refCode}
          onChangeText={setRefCode}
          placeholder={t.dsInputRefPlaceholder}
          helperText={t.dsInputRefHelper}
          errorText={inputError}
          latinDigitsOnly
          trailingActionLabel={refCode ? t.dsInputClear : undefined}
          onTrailingActionPress={() => setRefCode("")}
          locale={locale}
          resolvedTheme={resolvedTheme}
        />
        <AppButton
          label={t.dsToggleErrorBtn}
          variant="outline"
          locale={locale}
          resolvedTheme={resolvedTheme}
          onPress={() => setForceInputError((prev) => !prev)}
        />
      </AppCard>

      {/* 7. Bottom Sheet */}
      <AppText variant="label" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
        {t.dsSectionSheet}
      </AppText>
      <AppCard resolvedTheme={resolvedTheme}>
        <AppButton
          label={t.dsOpenSheetBtn}
          variant="secondary"
          trailingGlyph="forward"
          locale={locale}
          resolvedTheme={resolvedTheme}
          onPress={() => {
            setSheetConfirmed(false)
            setSheetOpen(true)
          }}
        />
      </AppCard>

      {/* 8. Font Licensing Record */}
      <AppText variant="label" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
        {t.dsSectionFonts}
      </AppText>
      <StateBanner
        tone="info"
        title={t.dsFontLicenseTitle}
        message={t.dsFontLicenseBody}
        locale={locale}
        resolvedTheme={resolvedTheme}
      />

      <BottomSheet
        visible={sheetOpen}
        title={t.dsSheetTitle}
        subtitle={t.dsSheetSubtitle}
        locale={locale}
        resolvedTheme={resolvedTheme}
        onClose={() => setSheetOpen(false)}
        footer={
          <AppButton
            label={t.dsSheetConfirmBtn}
            variant="primary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => {
              setSheetConfirmed(true)
              setSheetOpen(false)
            }}
          />
        }
      >
        <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
          {t.dsSheetBody}
        </AppText>
        <AppCard resolvedTheme={resolvedTheme} variant="subtle">
          <MetricRow
            label={t.dsSampleShipmentLabel}
            value={refCode || "NL-REQ-2026-0148"}
            locale={locale}
            resolvedTheme={resolvedTheme}
            rowDirection={rowDirection}
          />
          <MetricRow
            label={t.dsSampleWholeAmountLabel}
            value={formatCurrencyAmount(14500, "EGP", locale)}
            locale={locale}
            resolvedTheme={resolvedTheme}
            rowDirection={rowDirection}
          />
        </AppCard>
      </BottomSheet>
    </ScreenContainer>
  )
}

function MetricRow({
  label,
  value,
  locale,
  resolvedTheme,
  rowDirection,
}: {
  label: string
  value: string
  locale: AppLocale
  resolvedTheme: ResolvedTheme
  rowDirection: "row" | "row-reverse"
}) {
  return (
    <View style={[styles.metricRow, { flexDirection: rowDirection }]}>
      <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
        {label}
      </AppText>
      <AppText variant="mono" tone="primary" locale={locale} resolvedTheme={resolvedTheme} latinDigits>
        {value}
      </AppText>
    </View>
  )
}

const styles = StyleSheet.create({
  heroBlock: {
    gap: SPACING.xs,
  },
  controlRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
    marginBottom: SPACING.xs,
  },
  quickGroup: {
    alignItems: "center",
    gap: SPACING.xs,
  },
  quickPill: {
    minHeight: LAYOUT.minTouchTarget,
    minWidth: LAYOUT.minTouchTarget,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  swatchGrid: {
    flexWrap: "wrap",
    gap: SPACING.sm,
  },
  swatchTile: {
    width: "48%",
    borderRadius: RADIUS.md,
    borderWidth: 1,
    padding: SPACING.sm,
    gap: 4,
  },
  swatchColor: {
    height: 28,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
  },
  metricRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
    minHeight: 24,
  },
  inlineButtonRow: {
    gap: SPACING.sm,
  },
  flexOne: {
    flex: 1,
  },
  badgeWrap: {
    flexWrap: "wrap",
    gap: SPACING.sm,
  },
})
