import React from "react"
import { Pressable, StyleSheet, View } from "react-native"
import { isRtlLocale, type AppLocale } from "../../i18n/translations"
import { getDirectionalSymbol } from "../../theme/formatting"
import { getPalette, LAYOUT, RADIUS, SPACING, type ResolvedTheme } from "../../theme/tokens"
import { AppText } from "./AppText"

export interface AppHeaderProps {
  title: string
  subtitle?: string
  locale: AppLocale
  resolvedTheme: ResolvedTheme
  onBackPress?: () => void
  backAccessibilityLabel?: string
  trailing?: React.ReactNode
}

export function AppHeader({
  title,
  subtitle,
  locale,
  resolvedTheme,
  onBackPress,
  backAccessibilityLabel,
  trailing,
}: AppHeaderProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"

  return (
    <View
      style={[
        styles.container,
        {
          flexDirection: rowDirection,
          borderBottomColor: palette.border,
          backgroundColor: palette.canvas,
        },
      ]}
    >
      {onBackPress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={backAccessibilityLabel ?? (rtl ? "رجوع" : "Back")}
          onPress={onBackPress}
          style={({ pressed }) => [
            styles.iconButton,
            {
              backgroundColor: palette.surface,
              borderColor: palette.border,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <AppText variant="h2" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align="center">
            {getDirectionalSymbol("back", locale)}
          </AppText>
        </Pressable>
      ) : null}

      <View style={styles.titleBlock}>
        <AppText variant="h2" tone="primary" locale={locale} resolvedTheme={resolvedTheme} numberOfLines={2}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} numberOfLines={2}>
            {subtitle}
          </AppText>
        ) : null}
      </View>

      {trailing ? <View style={styles.trailingSlot}>{trailing}</View> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    gap: SPACING.md,
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: SPACING.md,
    borderBottomWidth: 1,
  },
  iconButton: {
    width: LAYOUT.minTouchTarget,
    height: LAYOUT.minTouchTarget,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  titleBlock: {
    flex: 1,
    gap: 2,
  },
  trailingSlot: {
    alignItems: "center",
    justifyContent: "center",
  },
})
