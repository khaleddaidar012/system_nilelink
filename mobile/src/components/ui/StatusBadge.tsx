import React from "react"
import { StyleSheet, View } from "react-native"
import { isRtlLocale, type AppLocale } from "../../i18n/translations"
import { getPalette, RADIUS, type ResolvedTheme } from "../../theme/tokens"
import { AppText } from "./AppText"

export type BadgeTone = "neutral" | "accent" | "positive" | "warning" | "danger" | "info"

export interface StatusBadgeProps {
  label: string
  tone?: BadgeTone
  locale: AppLocale
  resolvedTheme: ResolvedTheme
  showDot?: boolean
}

export function StatusBadge({
  label,
  tone = "neutral",
  locale,
  resolvedTheme,
  showDot = true,
}: StatusBadgeProps) {
  const palette = getPalette(resolvedTheme)
  const rowDirection = isRtlLocale(locale) ? "row-reverse" : "row"

  const colors = (() => {
    switch (tone) {
      case "accent":
        return { fg: palette.accent, bg: palette.accentSoft, border: palette.accent }
      case "positive":
        return { fg: palette.positive, bg: palette.positiveSoft, border: palette.positive }
      case "warning":
        return { fg: palette.warning, bg: palette.warningSoft, border: palette.warning }
      case "danger":
        return { fg: palette.danger, bg: palette.dangerSoft, border: palette.danger }
      case "info":
        return { fg: palette.info, bg: palette.infoSoft, border: palette.info }
      default:
        return { fg: palette.textSecondary, bg: palette.surface, border: palette.borderStrong }
    }
  })()

  return (
    <View
      accessibilityRole="text"
      accessibilityLabel={label}
      style={[
        styles.pill,
        {
          flexDirection: rowDirection,
          backgroundColor: colors.bg,
          borderColor: colors.border,
        },
      ]}
    >
      {showDot && <View style={[styles.dot, { backgroundColor: colors.fg }]} />}
      <AppText
        variant="label"
        locale={locale}
        resolvedTheme={resolvedTheme}
        style={{ color: colors.fg }}
      >
        {label}
      </AppText>
    </View>
  )
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: "flex-start",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
})
