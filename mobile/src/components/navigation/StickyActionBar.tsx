/**
 * Figma-Matched Sticky Action Bar (`Sticky actions`) & Primary/Ghost Icon Buttons.
 */

import React from "react"
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native"
import { AppIcon, type AppIconName } from "../ui/AppIcon"
import { AppText } from "../ui/AppText"
import { isRtlLocale, type AppLocale } from "../../i18n/translations"
import { getPalette, LAYOUT, RADIUS, type ResolvedTheme } from "../../theme/tokens"

export interface FigmaActionButtonProps {
  label: string
  variant?: "primary" | "light" | "secondary" | "ghost"
  icon?: AppIconName
  iconPosition?: "start" | "end"
  disabled?: boolean
  loading?: boolean
  locale: AppLocale
  resolvedTheme: ResolvedTheme
  onPress: () => void
}

export function FigmaActionButton({
  label,
  variant = "primary",
  icon,
  iconPosition = "start",
  disabled = false,
  loading = false,
  locale,
  resolvedTheme,
  onPress,
}: FigmaActionButtonProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const isDisabled = disabled || loading

  const bg =
    variant === "primary"
      ? palette.accent
      : variant === "light"
        ? "#f2eee6"
        : variant === "secondary"
          ? palette.card
          : "transparent"

  const borderColor =
    variant === "secondary" ? palette.borderStrong : "transparent"

  const textColor =
    variant === "primary"
      ? resolvedTheme === "dark"
        ? "#121110"
        : "#ffffff"
      : variant === "light"
        ? "#161616"
        : variant === "secondary"
          ? palette.textPrimary
          : palette.textSecondary

  // In Figma AR, icon sits on the right (visual start in RTL), and text to its left; in EN, icon on left
  const flexDirection =
    iconPosition === "start"
      ? rtl
        ? "row-reverse"
        : "row"
      : rtl
        ? "row"
        : "row-reverse"

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.btn,
        {
          backgroundColor: bg,
          borderColor,
          borderWidth: variant === "secondary" ? 1 : 0,
          opacity: isDisabled ? 0.5 : pressed ? 0.86 : 1,
          flexDirection,
        },
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={textColor} />
      ) : (
        <>
          {icon ? <AppIcon name={icon} size={18} color={textColor} /> : null}
          <AppText
            variant="bodyStrong"
            locale={locale}
            resolvedTheme={resolvedTheme}
            style={[styles.btnText, { color: textColor }]}
          >
            {label}
          </AppText>
        </>
      )}
    </Pressable>
  )
}

export function StickyActionBar({
  resolvedTheme,
  children,
}: {
  resolvedTheme: ResolvedTheme
  children: React.ReactNode
}) {
  const palette = getPalette(resolvedTheme)
  return (
    <View
      style={[
        styles.stickyWrap,
        {
          backgroundColor: palette.surface,
          borderTopColor: palette.border,
        },
      ]}
    >
      {children}
    </View>
  )
}

const styles = StyleSheet.create({
  stickyWrap: {
    borderTopWidth: 1,
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 12,
    gap: 10,
  },
  btn: {
    minHeight: 50,
    borderRadius: RADIUS.md,
    paddingHorizontal: 18,
    paddingVertical: 13,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    width: "100%",
  },
  btnText: {
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "600",
  },
})
