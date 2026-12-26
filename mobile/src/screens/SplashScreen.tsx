/**
 * MOB-004 — NileLink Brand-Matched Splash Screen (Light & Dark, AR & EN).
 *
 * Strictly aligned with NileLink's official website identity (`app/globals.css`,
 * `components/public-brand/public-brand.module.css`, `corrugation.svg`):
 * - Dark mode: Steel Obsidian `#121110` canvas + Ember `#DF7B4F` + Chalk `#F2EEE6` + `lockup-en-on-dark.png`.
 * - Light mode: Warm Paper `#FBF9F5` canvas + Corten `#A4492A` + Steel `#161616` + `lockup-en-on-light.png`.
 * - Signature bottom industrial container-corrugation ribbon (`#A4492A` / `#8E3E23` from `corrugation.svg`).
 * - Instant Frame-1 canvas match (zero off-brand teal flash, zero image decode jump).
 * - Respects OS Reduce Motion and never renders protected data while resolving session.
 */

import React, { useEffect, useRef } from "react"
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, Text, View } from "react-native"
import { StatusBar } from "expo-status-bar"
import { NileLinkBrandLockup } from "../components/brand/NileLinkBrandLockup"
import { TRANSLATIONS, type AppLocale } from "../i18n/translations"
import { getPalette, LAYOUT, RADIUS, SPACING, type ResolvedTheme } from "../theme/tokens"

export interface SplashScreenProps {
  locale: AppLocale
  resolvedTheme: ResolvedTheme
}

const USE_NATIVE_DRIVER = Platform.OS !== "web"
const RAIL_WIDTH = 148
const SWEEP_WIDTH = 54
const CORRUGATION_BARS = Array.from({ length: 18 }, (_, i) => i)

export function SplashScreen({ locale, resolvedTheme }: SplashScreenProps) {
  const palette = getPalette(resolvedTheme)
  const t = TRANSLATIONS[locale]
  const isDark = resolvedTheme === "dark"

  const reveal = useRef(new Animated.Value(0)).current
  const sweepX = useRef(new Animated.Value(-SWEEP_WIDTH)).current

  useEffect(() => {
    let active = true
    let sweepAnim: Animated.CompositeAnimation | null = null

    const enterAnim = Animated.timing(reveal, {
      toValue: 1,
      duration: 460,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: USE_NATIVE_DRIVER,
    })

    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (!active) return
        if (reduced) {
          reveal.setValue(1)
          sweepX.setValue(RAIL_WIDTH * 0.32)
          return
        }
        enterAnim.start()
        sweepAnim = Animated.loop(
          Animated.sequence([
            Animated.timing(sweepX, {
              toValue: RAIL_WIDTH,
              duration: 1100,
              easing: Easing.inOut(Easing.cubic),
              useNativeDriver: USE_NATIVE_DRIVER,
            }),
            Animated.timing(sweepX, {
              toValue: -SWEEP_WIDTH,
              duration: 0,
              useNativeDriver: USE_NATIVE_DRIVER,
            }),
            Animated.delay(140),
          ]),
        )
        sweepAnim.start()
      })
      .catch(() => {
        if (active) reveal.setValue(1)
      })

    return () => {
      active = false
      enterAnim.stop()
      sweepAnim?.stop()
    }
  }, [reveal, sweepX])

  const cortenPrimary = isDark ? "#DF7B4F" : "#A4492A"
  const railTrackColor = isDark ? "rgba(242, 238, 230, 0.12)" : "rgba(22, 22, 22, 0.10)"
  const dividerColor = isDark ? "rgba(223, 123, 79, 0.45)" : "rgba(164, 73, 42, 0.40)"
  const ribPrimary = "#A4492A"
  const ribShadow = "#8E3E23"

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`NileLink Logistics. ${t.splashTagline}. ${t.splashCheckingSession}`}
      style={[styles.root, { backgroundColor: palette.canvas }]}
    >
      <StatusBar style={isDark ? "light" : "dark"} />

      {/* Top Architectural Corten Edge Accent */}
      <View style={[styles.topAccentBar, { backgroundColor: cortenPrimary }]} />

      {/* Center Official Identity Lockup & Tagline */}
      <Animated.View
        style={[
          styles.centerBlock,
          {
            opacity: reveal.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }),
            transform: [{ translateY: reveal.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }],
          },
        ]}
      >
        <NileLinkBrandLockup resolvedTheme={resolvedTheme} size="lg" />

        <View style={styles.captionRow}>
          <View style={[styles.rule, { backgroundColor: dividerColor }]} />
          <Text
            style={[
              styles.tagline,
              locale === "ar" && styles.arabicTagline,
              { color: palette.textPrimary },
            ]}
          >
            {t.splashTagline}
          </Text>
          <View style={[styles.rule, { backgroundColor: dividerColor }]} />
        </View>

        {/* Precision 2px Corten Progress Sweep Rail */}
        <View style={[styles.railTrack, { backgroundColor: railTrackColor }]}>
          <Animated.View
            style={[
              styles.railSweep,
              {
                backgroundColor: cortenPrimary,
                transform: [{ translateX: sweepX }],
              },
            ]}
          />
        </View>
      </Animated.View>

      {/* Bottom Status + Official NileLink Container Corrugation Ribbon */}
      <View style={styles.footerWrap}>
        <Text style={[styles.statusText, { color: palette.textTertiary }]}>
          {t.splashCheckingSession}
        </Text>

        {/* Mirrors public/brand/nilelink/patterns/corrugation.svg (#A4492A / #8E3E23) */}
        <View pointerEvents="none" style={styles.corrugationRibbon}>
          {CORRUGATION_BARS.map((idx) => (
            <View
              key={idx}
              style={[
                styles.corrugationRib,
                { backgroundColor: idx % 2 === 0 ? ribPrimary : ribShadow },
              ]}
            />
          ))}
        </View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: "space-between",
    overflow: "hidden",
  },
  topAccentBar: {
    height: 3,
    width: "100%",
  },
  centerBlock: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: LAYOUT.screenPadding + 8,
    gap: SPACING.xl,
  },
  captionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: SPACING.md,
  },
  rule: {
    width: 24,
    height: 1.5,
    borderRadius: RADIUS.pill,
  },
  tagline: {
    fontSize: 15,
    lineHeight: 24,
    fontWeight: "600",
    textAlign: "center",
  },
  arabicTagline: {
    fontSize: 17,
    lineHeight: 28,
    writingDirection: "rtl",
  },
  railTrack: {
    width: RAIL_WIDTH,
    height: 2.5,
    borderRadius: RADIUS.pill,
    overflow: "hidden",
    marginTop: SPACING.xs,
  },
  railSweep: {
    width: SWEEP_WIDTH,
    height: "100%",
    borderRadius: RADIUS.pill,
  },
  footerWrap: {
    alignItems: "center",
    gap: SPACING.md,
  },
  statusText: {
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
    paddingHorizontal: LAYOUT.screenPadding,
  },
  corrugationRibbon: {
    width: "100%",
    height: 8,
    flexDirection: "row",
  },
  corrugationRib: {
    flex: 1,
    height: "100%",
  },
})
