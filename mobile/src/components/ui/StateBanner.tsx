import React from "react"
import { StyleSheet, View } from "react-native"
import type { AppLocale } from "../../i18n/translations"
import { getPalette, LAYOUT, SPACING, type ResolvedTheme } from "../../theme/tokens"
import { AppText } from "./AppText"
import type { BadgeTone } from "./StatusBadge"

export interface StateBannerProps {
  title?: string
  message: string
  tone?: Exclude<BadgeTone, "neutral">
  locale: AppLocale
  resolvedTheme: ResolvedTheme
}

export function StateBanner({
  title,
  message,
  tone = "info",
  locale,
  resolvedTheme,
}: StateBannerProps) {
  const palette = getPalette(resolvedTheme)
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
      default:
        return { fg: palette.info, bg: palette.infoSoft, border: palette.info }
    }
  })()

  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.banner,
        {
          backgroundColor: colors.bg,
          borderColor: colors.border,
        },
      ]}
    >
      {title && (
        <AppText
          variant="bodyStrong"
          locale={locale}
          resolvedTheme={resolvedTheme}
          style={{ color: colors.fg }}
        >
          {title}
        </AppText>
      )}
      <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
        {message}
      </AppText>
    </View>
  )
}

const styles = StyleSheet.create({
  banner: {
    borderRadius: LAYOUT.buttonRadius,
    borderWidth: 1,
    padding: SPACING.md,
    gap: 4,
  },
})
