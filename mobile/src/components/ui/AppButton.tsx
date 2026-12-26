import React from "react"
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native"
import { isRtlLocale, type AppLocale } from "../../i18n/translations"
import { getDirectionalSymbol, type DirectionalGlyphKind } from "../../theme/formatting"
import { getPalette, LAYOUT, SPACING, type ResolvedTheme } from "../../theme/tokens"

export type AppButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger"

export interface AppButtonProps {
  label: string
  onPress: () => void
  locale: AppLocale
  resolvedTheme: ResolvedTheme
  variant?: AppButtonVariant
  loading?: boolean
  disabled?: boolean
  fullWidth?: boolean
  trailingGlyph?: DirectionalGlyphKind
  accessibilityHint?: string
  style?: StyleProp<ViewStyle>
}

export function AppButton({
  label,
  onPress,
  locale,
  resolvedTheme,
  variant = "primary",
  loading = false,
  disabled = false,
  fullWidth = true,
  trailingGlyph,
  accessibilityHint,
  style,
}: AppButtonProps) {
  const palette = getPalette(resolvedTheme)
  const isDisabled = disabled || loading
  const rowDirection = isRtlLocale(locale) ? "row-reverse" : "row"

  const colors = (() => {
    switch (variant) {
      case "primary":
        return { bg: palette.accent, fg: palette.accentOnFill, border: palette.accent }
      case "secondary":
        return { bg: palette.accentSoft, fg: palette.accent, border: palette.accentSoft }
      case "outline":
        return { bg: "transparent", fg: palette.textPrimary, border: palette.borderStrong }
      case "ghost":
        return { bg: "transparent", fg: palette.accent, border: "transparent" }
      case "danger":
        return { bg: palette.danger, fg: "#ffffff", border: palette.danger }
    }
  })()

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        fullWidth && styles.fullWidth,
        {
          backgroundColor: colors.bg,
          borderColor: colors.border,
          opacity: isDisabled ? 0.55 : pressed ? 0.86 : 1,
        },
        style,
      ]}
    >
      <View style={[styles.contentRow, { flexDirection: rowDirection }]}>
        {loading && <ActivityIndicator size="small" color={colors.fg} />}
        <Text
          allowFontScaling
          maxFontSizeMultiplier={1.35}
          numberOfLines={2}
          style={[styles.label, { color: colors.fg }]}
        >
          {label}
        </Text>
        {!loading && trailingGlyph && (
          <Text style={[styles.glyph, { color: colors.fg }]}>
            {getDirectionalSymbol(trailingGlyph, locale)}
          </Text>
        )}
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  base: {
    minHeight: LAYOUT.buttonHeight,
    minWidth: LAYOUT.minTouchTarget,
    borderRadius: LAYOUT.buttonRadius,
    borderWidth: 1,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    alignItems: "center",
    justifyContent: "center",
  },
  fullWidth: {
    width: "100%",
  },
  contentRow: {
    alignItems: "center",
    justifyContent: "center",
    gap: SPACING.sm,
  },
  label: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "700",
    textAlign: "center",
    flexShrink: 1,
  },
  glyph: {
    fontSize: 16,
    lineHeight: 20,
    fontWeight: "700",
  },
})
