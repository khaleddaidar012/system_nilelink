import React from "react"
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native"
import { getPalette, LAYOUT, SPACING, type ResolvedTheme } from "../../theme/tokens"

export interface AppCardProps {
  resolvedTheme: ResolvedTheme
  variant?: "default" | "elevated" | "subtle"
  onPress?: () => void
  accessibilityLabel?: string
  children: React.ReactNode
  style?: StyleProp<ViewStyle>
}

export function AppCard({
  resolvedTheme,
  variant = "default",
  onPress,
  accessibilityLabel,
  children,
  style,
}: AppCardProps) {
  const palette = getPalette(resolvedTheme)
  const backgroundColor =
    variant === "subtle" ? palette.surface : palette.card
  const borderRadius =
    variant === "elevated" ? LAYOUT.cardRadiusLarge : LAYOUT.cardRadius

  const baseStyle: StyleProp<ViewStyle> = [
    styles.card,
    {
      backgroundColor,
      borderColor: variant === "elevated" ? palette.borderStrong : palette.border,
      borderRadius,
    },
    style,
  ]

  if (onPress) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={onPress}
        style={({ pressed }) => [baseStyle, { opacity: pressed ? 0.9 : 1 }]}
      >
        {children}
      </Pressable>
    )
  }

  return <View style={baseStyle}>{children}</View>
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.sm,
    minHeight: LAYOUT.minTouchTarget,
  },
})
