/**
 * MOB-004 — 3-Slide Interactive Onboarding Experience (1/3, 2/3, 3/3).
 *
 * Shown once to new users after Splash:
 * - Skip -> persists completion & routes to Guest Home.
 * - "I have an account" -> persists completion & routes to Sign In.
 * - "Register company" -> persists completion & routes to Registration.
 * - Supports AR (RTL) / EN (LTR), Light & Dark themes, Latin numerals, and >= 44px touch targets.
 */

import React, { useState } from "react"
import { Pressable, StyleSheet, View } from "react-native"
import { NileLinkBrandLockup } from "../components/brand/NileLinkBrandLockup"
import {
  AppButton,
  AppCard,
  AppText,
  ScreenContainer,
  StatusBadge,
} from "../components/ui"
import { isRtlLocale, TRANSLATIONS, type AppLocale } from "../i18n/translations"
import { ONBOARDING_SLIDE_COUNT } from "../navigation/routingCore"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  SPACING,
  type ResolvedTheme,
  type ThemeMode,
} from "../theme/tokens"

export interface OnboardingScreenProps {
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onSkipToGuest: () => void
  onGoToSignIn: () => void
  onGoToRegister: () => void
}

interface SlideContent {
  index: number
  code: string
  eyebrow: string
  title: string
  body: string
  points: [string, string]
  tone: "accent" | "info" | "positive"
}

export function OnboardingScreen({
  locale,
  themeMode,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onSkipToGuest,
  onGoToSignIn,
  onGoToRegister,
}: OnboardingScreenProps) {
  const [slideIndex, setSlideIndex] = useState(0)
  const palette = getPalette(resolvedTheme)
  const t = TRANSLATIONS[locale]
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"

  const slides: SlideContent[] = [
    {
      index: 0,
      code: "01",
      eyebrow: t.onboardingSlide1Eyebrow,
      title: t.onboardingSlide1Title,
      body: t.onboardingSlide1Body,
      points: [t.onboardingSlide1Point1, t.onboardingSlide1Point2],
      tone: "accent",
    },
    {
      index: 1,
      code: "02",
      eyebrow: t.onboardingSlide2Eyebrow,
      title: t.onboardingSlide2Title,
      body: t.onboardingSlide2Body,
      points: [t.onboardingSlide2Point1, t.onboardingSlide2Point2],
      tone: "info",
    },
    {
      index: 2,
      code: "03",
      eyebrow: t.onboardingSlide3Eyebrow,
      title: t.onboardingSlide3Title,
      body: t.onboardingSlide3Body,
      points: [t.onboardingSlide3Point1, t.onboardingSlide3Point2],
      tone: "positive",
    },
  ]

  const current = slides[slideIndex]
  const isLastSlide = slideIndex === ONBOARDING_SLIDE_COUNT - 1

  const accentBg =
    current.tone === "info"
      ? palette.infoSoft
      : current.tone === "positive"
        ? palette.positiveSoft
        : palette.accentSoft
  const accentFg =
    current.tone === "info"
      ? palette.info
      : current.tone === "positive"
        ? palette.positive
        : palette.accent

  const footer = (
    <View style={styles.footerStack}>
      {isLastSlide ? (
        <>
          <AppButton
            label={t.onboardingRegisterCompany}
            variant="primary"
            trailingGlyph="forward"
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={onGoToRegister}
          />
          <View style={[styles.footerPair, { flexDirection: rowDirection }]}>
            <AppButton
              label={t.onboardingHaveAccount}
              variant="secondary"
              fullWidth={false}
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={onGoToSignIn}
              style={styles.flexOne}
            />
            <AppButton
              label={t.onboardingStartGuest}
              variant="outline"
              fullWidth={false}
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={onSkipToGuest}
              style={styles.flexOne}
            />
          </View>
        </>
      ) : (
        <>
          <View style={[styles.footerPair, { flexDirection: rowDirection }]}>
            {slideIndex > 0 ? (
              <AppButton
                label={t.onboardingBack}
                variant="outline"
                trailingGlyph="back"
                fullWidth={false}
                locale={locale}
                resolvedTheme={resolvedTheme}
                onPress={() => setSlideIndex((i) => Math.max(0, i - 1))}
                style={styles.backBtn}
              />
            ) : null}
            <AppButton
              label={t.onboardingNext}
              variant="primary"
              trailingGlyph="forward"
              fullWidth={false}
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={() => setSlideIndex((i) => Math.min(ONBOARDING_SLIDE_COUNT - 1, i + 1))}
              style={styles.flexOne}
            />
          </View>
          <AppButton
            label={t.onboardingHaveAccount}
            variant="ghost"
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={onGoToSignIn}
          />
        </>
      )}
    </View>
  )

  return (
    <ScreenContainer resolvedTheme={resolvedTheme} footer={footer}>
      {/* Top Bar: Step Indicator, Quick Language/Theme, and Skip */}
      <View style={[styles.topBar, { flexDirection: rowDirection }]}>
        <View style={[styles.topLeftGroup, { flexDirection: rowDirection }]}>
          <StatusBadge
            label={`${slideIndex + 1} / ${ONBOARDING_SLIDE_COUNT}`}
            tone={current.tone}
            locale={locale}
            resolvedTheme={resolvedTheme}
            showDot={false}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={locale === "ar" ? "Switch to English" : "التبديل إلى العربية"}
            onPress={() => onChangeLocale(locale === "ar" ? "en" : "ar")}
            style={[
              styles.miniPill,
              { backgroundColor: palette.card, borderColor: palette.borderStrong },
            ]}
          >
            <AppText variant="label" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align="center">
              {locale === "ar" ? "EN" : "عربي"}
            </AppText>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.themeLabel}
            onPress={() =>
              onChangeThemeMode(
                themeMode === "light" ? "dark" : themeMode === "dark" ? "system" : "light",
              )
            }
            style={[
              styles.miniPill,
              { backgroundColor: palette.card, borderColor: palette.borderStrong },
            ]}
          >
            <AppText variant="label" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align="center">
              {themeMode === "system"
                ? t.themeSystem
                : themeMode === "dark"
                  ? t.themeDark
                  : t.themeLight}
            </AppText>
          </Pressable>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.onboardingSkip}
          onPress={onSkipToGuest}
          style={styles.skipButton}
        >
          <AppText variant="bodyStrong" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
            {t.onboardingSkip}
          </AppText>
        </Pressable>
      </View>

      {/* Visual Hero Card */}
      <AppCard
        resolvedTheme={resolvedTheme}
        variant="elevated"
        style={[styles.heroCard, { backgroundColor: accentBg, borderColor: accentFg }]}
      >
        <View style={[styles.heroTopRow, { flexDirection: rowDirection }]}>
          <View style={[styles.stepBadge, { backgroundColor: accentFg }]}>
            <AppText variant="h2" tone="onAccent" locale="en" resolvedTheme={resolvedTheme} align="center">
              {current.code}
            </AppText>
          </View>
          <View style={[styles.brandPill, { backgroundColor: palette.card, borderColor: palette.border }]}>
            <NileLinkBrandLockup resolvedTheme={resolvedTheme} size="sm" />
          </View>
        </View>

        <View style={styles.heroIllustrationLines}>
          <View style={[styles.lineBar, { width: "78%", backgroundColor: accentFg, opacity: 0.28 }]} />
          <View style={[styles.lineBar, { width: "54%", backgroundColor: accentFg, opacity: 0.18 }]} />
        </View>
      </AppCard>

      {/* Slide Copy */}
      <View style={styles.copyBlock}>
        <AppText variant="label" locale={locale} resolvedTheme={resolvedTheme} style={{ color: accentFg }}>
          {current.eyebrow}
        </AppText>
        <AppText variant="h1" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
          {current.title}
        </AppText>
        <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
          {current.body}
        </AppText>
      </View>

      {/* Structured Feature Points */}
      <AppCard resolvedTheme={resolvedTheme}>
        {current.points.map((point, idx) => (
          <View key={idx} style={[styles.pointRow, { flexDirection: rowDirection }]}>
            <View style={[styles.pointDot, { backgroundColor: accentFg }]} />
            <AppText
              variant="bodyStrong"
              tone="primary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              style={styles.flexOne}
            >
              {point}
            </AppText>
          </View>
        ))}
      </AppCard>

      {/* Interactive Progress Dots (1/3, 2/3, 3/3) */}
      <View style={[styles.dotsRow, { flexDirection: rowDirection }]}>
        {slides.map((s) => {
          const active = s.index === slideIndex
          return (
            <Pressable
              key={s.code}
              accessibilityRole="button"
              accessibilityLabel={`${s.index + 1} / ${ONBOARDING_SLIDE_COUNT}`}
              accessibilityState={{ selected: active }}
              onPress={() => setSlideIndex(s.index)}
              style={styles.dotHitArea}
            >
              <View
                style={[
                  styles.dot,
                  {
                    width: active ? 28 : 8,
                    backgroundColor: active ? palette.accent : palette.muted,
                  },
                ]}
              />
            </Pressable>
          )
        })}
      </View>
    </ScreenContainer>
  )
}

const styles = StyleSheet.create({
  topBar: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
  },
  topLeftGroup: {
    alignItems: "center",
    gap: SPACING.xs,
  },
  miniPill: {
    minHeight: LAYOUT.minTouchTarget,
    minWidth: LAYOUT.minTouchTarget,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  skipButton: {
    minHeight: LAYOUT.minTouchTarget,
    minWidth: LAYOUT.minTouchTarget,
    paddingHorizontal: SPACING.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  heroCard: {
    minHeight: 168,
    justifyContent: "space-between",
  },
  heroTopRow: {
    alignItems: "center",
    justifyContent: "space-between",
  },
  stepBadge: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  brandPill: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  heroIllustrationLines: {
    gap: SPACING.sm,
    marginTop: SPACING.lg,
  },
  lineBar: {
    height: 10,
    borderRadius: RADIUS.pill,
  },
  copyBlock: {
    gap: SPACING.xs,
  },
  pointRow: {
    alignItems: "center",
    gap: SPACING.sm,
    minHeight: 28,
  },
  pointDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  flexOne: {
    flex: 1,
  },
  dotsRow: {
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  dotHitArea: {
    minWidth: LAYOUT.minTouchTarget,
    minHeight: LAYOUT.minTouchTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  dot: {
    height: 8,
    borderRadius: RADIUS.pill,
  },
  footerStack: {
    gap: SPACING.sm,
  },
  footerPair: {
    gap: SPACING.sm,
  },
  backBtn: {
    minWidth: 112,
  },
})
