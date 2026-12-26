/**
 * Official NileLink Logistics Brand Lockup (Mobile).
 *
 * Uses the exact official NileLink stencil `N` mark and geometric wordmark lockups
 * from `public/brand/nilelink/logos/` (Light & Dark variants), matching
 * `components/internal-brand/NileLinkBrandLockup.tsx` on the main website.
 */

import React from "react"
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native"
import type { ResolvedTheme } from "../../theme/tokens"

import markPrimary from "../../../assets/brand/mark-primary.png"
import lockupEnOnLight from "../../../assets/brand/lockup-en-on-light.png"
import lockupEnOnDark from "../../../assets/brand/lockup-en-on-dark.png"

export interface NileLinkBrandLockupProps {
  resolvedTheme: ResolvedTheme
  size?: "sm" | "md" | "lg"
  compact?: boolean
  style?: StyleProp<ViewStyle>
}

// Natural aspect ratio of official full lockup PNGs (~4.1:1)
const FULL_LOCKUP_DIMENSIONS = {
  sm: { width: 152, height: 38 },
  md: { width: 196, height: 48 },
  lg: { width: 256, height: 64 },
} as const

const COMPACT_MARK_SIZES = {
  sm: 34,
  md: 42,
  lg: 58,
} as const

export function NileLinkBrandLockup({
  resolvedTheme,
  size = "md",
  compact = false,
  style,
}: NileLinkBrandLockupProps) {
  if (compact) {
    const dim = COMPACT_MARK_SIZES[size]
    return (
      <View style={[styles.container, style]} accessible accessibilityLabel="NileLink Logistics">
        <Image
          source={markPrimary}
          style={{ width: dim, height: dim }}
          resizeMode="contain"
          accessibilityIgnoresInvertColors
        />
      </View>
    )
  }

  const dims = FULL_LOCKUP_DIMENSIONS[size]
  const source = resolvedTheme === "dark" ? lockupEnOnDark : lockupEnOnLight

  return (
    <View style={[styles.container, style]} accessible accessibilityLabel="NileLink Logistics">
      <Image
        source={source}
        style={{ width: dims.width, height: dims.height }}
        resizeMode="contain"
        accessibilityIgnoresInvertColors
      />
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    justifyContent: "center",
  },
})
