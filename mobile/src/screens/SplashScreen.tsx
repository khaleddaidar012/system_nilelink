import React, { useEffect, useRef } from "react"
import { AccessibilityInfo, Animated, Easing, Image, Platform, StyleSheet, Text, View } from "react-native"
import { StatusBar } from "expo-status-bar"
import { NileLinkBrandLockup } from "../components/brand/NileLinkBrandLockup"
import { TRANSLATIONS, type AppLocale } from "../i18n/translations"
import type { ResolvedTheme } from "../theme/tokens"

export interface SplashScreenProps {
  locale: AppLocale
  resolvedTheme: ResolvedTheme
}

export function SplashScreen({ locale, resolvedTheme }: SplashScreenProps) {
  const t = TRANSLATIONS[locale]
  const reveal = useRef(new Animated.Value(0)).current
  useEffect(() => {
    let active = true
    const animation = Animated.timing(reveal, {
      toValue: 1,
      duration: 560,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== "web",
    })
    AccessibilityInfo.isReduceMotionEnabled().then(reduced => {
      if (!active) return
      if (reduced) reveal.setValue(1)
      else animation.start()
    }).catch(() => { if (active) reveal.setValue(1) })
    return () => {
      active = false
      animation.stop()
    }
  }, [reveal])

  return (
    <View style={styles.root} accessible accessibilityRole="progressbar"
      accessibilityLabel={`NileLink Logistics. ${t.splashTagline}. ${t.splashCheckingSession}`}>
      <StatusBar style="light" />
      <Image
        source={require("../../assets/brand/splash-vessel.jpg")}
        accessible={false}
        accessibilityIgnoresInvertColors
        fadeDuration={0}
        resizeMode="cover"
        style={[StyleSheet.absoluteFill, styles.ocean, { opacity: resolvedTheme === "dark" ? 0.85 : 1 }]}
      />
      <Animated.View style={[styles.identity, {
        opacity: reveal.interpolate({inputRange:[0,1],outputRange:[0.72,1]}),
        transform: [{translateY: reveal.interpolate({inputRange:[0,1],outputRange:[7,0]})}],
      }]}>
        <NileLinkBrandLockup resolvedTheme="dark" size="lg" />
        <View style={styles.caption}>
          <View style={styles.rule} />
          <Text style={[styles.tagline, locale === "ar" && styles.arabic]}>{t.splashTagline}</Text>
          <View style={styles.rule} />
        </View>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#02181E", overflow: "hidden" },
  ocean: { width: "100%", height: "100%" },
  identity: { height: "46%", justifyContent: "center", alignItems: "center", paddingTop: 14 },
  caption: { marginTop: 20, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 20 },
  rule: { width: 24, height: 1, backgroundColor: "#E48A56" },
  tagline: { color: "#FFF6EA", fontWeight: "500", fontSize: 15, lineHeight: 26, textAlign: "center", flexShrink: 1 },
  arabic: { fontSize: 18, lineHeight: 30, writingDirection: "rtl" },
})

