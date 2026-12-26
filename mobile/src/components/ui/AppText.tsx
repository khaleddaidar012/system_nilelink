import React from "react"
import { Text, type StyleProp, type TextProps, type TextStyle } from "react-native"
import { isRtlLocale, type AppLocale } from "../../i18n/translations"
import { enforceLatinNumerals } from "../../theme/formatting"
import {
  getPalette,
  TYPOGRAPHY,
  type ResolvedTheme,
  type TypographyVariant,
} from "../../theme/tokens"

export type AppTextTone =
  | "primary"
  | "secondary"
  | "tertiary"
  | "accent"
  | "onAccent"
  | "positive"
  | "warning"
  | "danger"
  | "info"

export interface AppTextProps extends Omit<TextProps, "style"> {
  variant?: TypographyVariant
  tone?: AppTextTone
  locale: AppLocale
  resolvedTheme: ResolvedTheme
  align?: "auto" | "left" | "right" | "center"
  latinDigits?: boolean
  style?: StyleProp<TextStyle>
}

export function AppText({
  variant = "body",
  tone = "primary",
  locale,
  resolvedTheme,
  align = "auto",
  latinDigits = false,
  children,
  style,
  maxFontSizeMultiplier = 1.4,
  ...rest
}: AppTextProps) {
  const palette = getPalette(resolvedTheme)
  const spec = TYPOGRAPHY[variant]
  const colorMap: Record<AppTextTone, string> = {
    primary: palette.textPrimary,
    secondary: palette.textSecondary,
    tertiary: palette.textTertiary,
    accent: palette.accent,
    onAccent: palette.accentOnFill,
    positive: palette.positive,
    warning: palette.warning,
    danger: palette.danger,
    info: palette.info,
  }

  const textAlign =
    align === "auto" ? (isRtlLocale(locale) ? "right" : "left") : align

  const renderedChildren =
    latinDigits && typeof children === "string"
      ? enforceLatinNumerals(children)
      : children

  return (
    <Text
      allowFontScaling
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      style={[
        {
          fontSize: spec.fontSize,
          lineHeight: spec.lineHeight,
          fontWeight: spec.fontWeight,
          ...(spec.letterSpacing !== undefined ? { letterSpacing: spec.letterSpacing } : {}),
          ...(variant === "mono" ? { fontVariant: ["tabular-nums"] } : {}),
          color: colorMap[tone],
          textAlign,
        },
        style,
      ]}
      {...rest}
    >
      {renderedChildren}
    </Text>
  )
}
