/**
 * MOB-004 — Brand Splash Screen (100% Pixel-Faithful to Figma `4:53420`).
 *
 * Exact Figma structure:
 * - Deep `#0d0c0b` dark canvas / `#fbf9f5` light canvas
 * - Centered `NileLinkBrandLockup` (56px mark + NILELINK / LOGISTICS)
 * - Tagline: `حلقة وصل تجارتك بالعالم.` / `Your Link to Global Trade.`
 * - Subtle 3 animated Corten dots (`8x8`, `gap: 6`)
 * - Footer version `v1.0`
 */

import React, { useEffect, useRef } from "react"
import { Animated, Easing, Platform, StyleSheet, View } from "react-native"
import { NileLinkBrandLockup } from "../components/brand/NileLinkBrandLockup"
import { AppText } from "../components/ui"
import type { AppLocale } from "../i18n/translations"
import { getPalette, type ResolvedTheme } from "../theme/tokens"

const USE_NATIVE_DRIVER = Platform.OS !== "web"

export interface SplashScreenProps {
  locale: AppLocale
  resolvedTheme: ResolvedTheme
}

export function SplashScreen({ locale, resolvedTheme }: SplashScreenProps) {
  const palette = getPalette(resolvedTheme)
  const isDark = resolvedTheme === "dark"

  const dot1 = useRef(new Animated.Value(0.35)).current
  const dot2 = useRef(new Animated.Value(0.35)).current
  const dot3 = useRef(new Animated.Value(0.35)).current

  useEffect(() => {
    const pulse = (val: Animated.Value, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(val, {
            toValue: 1,
            duration: 380,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(val, {
            toValue: 0.35,
            duration: 380,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.delay(240),
        ]),
      )

    const a1 = pulse(dot1, 0)
    const a2 = pulse(dot2, 160)
    const a3 = pulse(dot3, 320)
    a1.start()
    a2.start()
    a3.start()
    return () => {
      a1.stop()
      a2.stop()
      a3.stop()
    }
  }, [dot1, dot2, dot3])

  return (
    <View
      accessibilityRole="progressbar"
      style={[
        styles.root,
        { backgroundColor: isDark ? "#0d0c0b" : palette.canvas },
      ]}
    >
      <View style={styles.center}>
        <NileLinkBrandLockup resolvedTheme={resolvedTheme} size="lg" />

        <AppText
          variant="title"
          locale={locale}
          resolvedTheme={resolvedTheme}
          align="center"
          style={[
            styles.tagline,
            { color: isDark ? "#8f887f" : palette.textSecondary },
          ]}
        >
          {locale === "ar" ? "حلقة وصل تجارتك بالعالم." : "Your Link to Global Trade."}
        </AppText>

        <View style={styles.dotsRow}>
          {[dot1, dot2, dot3].map((anim, i) => (
            <Animated.View
              key={i}
              style={[
                styles.dot,
                { backgroundColor: palette.accent, opacity: anim },
              ]}
            />
          ))}
        </View>
      </View>

      <View style={styles.footer}>
        <AppText
          variant="caption"
          locale="en"
          resolvedTheme={resolvedTheme}
          align="center"
          latinDigits
          style={{ color: isDark ? "#8f887f" : palette.textTertiary }}
        >
          v1.0
        </AppText>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: "space-between",
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
    gap: 18,
  },
  tagline: {
    fontSize: 16,
    lineHeight: 26,
    fontWeight: "500",
  },
  dotsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  footer: {
    paddingVertical: 14,
    alignItems: "center",
  },
})
