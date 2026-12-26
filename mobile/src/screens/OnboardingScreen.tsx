/**
 * MOB-004 — 3-Slide Onboarding Screen (100% Pixel-Faithful to Figma `4:53616`, `4:53828`, `4:54028`).
 *
 * Exact Figma structure:
 * - Top `تخطي / Skip` text button (hidden on slide 3)
 * - 330px tall `rounded-[28px]` `accent-soft` illustration stage with floating top badge,
 *   132x132 `bg-card` icon circle (64px Lucide icon), and floating bottom status badge
 * - Active capsule Page Dots (`22x8` accent + `8x8` muted, RTL-mirrored)
 * - 32px Headline + 16px Subtitle matching Figma copy
 * - Sticky bottom bar: Primary (`التالي →` / `ابدأ الآن`) + Ghost (`لدي حساب بالفعل`)
 */

import React, { useState } from "react"
import { Pressable, StyleSheet, View } from "react-native"
import { FigmaActionButton, StickyActionBar } from "../components/navigation/StickyActionBar"
import { AppIcon, type AppIconName } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import { isRtlLocale, type AppLocale } from "../i18n/translations"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  type ResolvedTheme,
  type ThemeMode,
} from "../theme/tokens"

interface SlideSpec {
  id: string
  topBadgeIcon: AppIconName
  topBadgeText: string
  heroIcon: AppIconName
  bottomBadgeIcon: AppIconName
  bottomBadgeTone: "positive" | "accent" | "warning"
  ar: { title: string; subtitle: string; bottomBadge: string }
  en: { title: string; subtitle: string; bottomBadge: string }
}

const SLIDES: readonly SlideSpec[] = [
  {
    id: "track",
    topBadgeIcon: "container",
    topBadgeText: "NL-20261107-0246",
    heroIcon: "ship",
    bottomBadgeIcon: "check-circle",
    bottomBadgeTone: "positive",
    ar: {
      title: "تابع كل شحنة لحظة بلحظة",
      subtitle: "مراحل كل عملية عبر كل الموانئ المصرية، بتتحدّث أول بأول.",
      bottomBadge: "تم التحميل على السفينة",
    },
    en: {
      title: "Track every shipment live",
      subtitle: "Milestones across all Egyptian ports, updated as each step clears.",
      bottomBadge: "Loaded on vessel",
    },
  },
  {
    id: "quotes",
    topBadgeIcon: "quotes",
    topBadgeText: "NL-QT-2026-000010",
    heroIcon: "quotes",
    bottomBadgeIcon: "invoice",
    bottomBadgeTone: "accent",
    ar: {
      title: "عروض الأسعار والفواتير في جيبك",
      subtitle: "راجع واقبل العروض بضغطة، وحمّل الفواتير وكشف الحساب في أي وقت.",
      bottomBadge: "46,000 ج.م · العرض جاهز",
    },
    en: {
      title: "Quotes & invoices in your pocket",
      subtitle: "Review and accept quotes in one tap, and download invoices anytime.",
      bottomBadge: "EGP 46,000 · Quote ready",
    },
  },
  {
    id: "documents",
    topBadgeIcon: "legal-documents",
    topBadgeText: "Commercial Register.pdf",
    heroIcon: "camera",
    bottomBadgeIcon: "clock",
    bottomBadgeTone: "warning",
    ar: {
      title: "ارفع مستنداتك في ثواني",
      subtitle: "صوّر السجل والبطاقة الضريبية والرخص بالكاميرا — وهنفكّرك قبل ما تنتهي.",
      bottomBadge: "تم الرفع · قيد المراجعة",
    },
    en: {
      title: "Upload documents in seconds",
      subtitle: "Scan your register, tax card, and permits — we remind you before expiry.",
      bottomBadge: "Uploaded · Under review",
    },
  },
]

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

export function OnboardingScreen({
  locale,
  resolvedTheme,
  onSkipToGuest,
  onGoToSignIn,
}: OnboardingScreenProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const [slideIndex, setSlideIndex] = useState(0)

  const slide = SLIDES[slideIndex]!
  const copy = locale === "ar" ? slide.ar : slide.en
  const isLast = slideIndex === SLIDES.length - 1

  const bottomBadgeColor =
    slide.bottomBadgeTone === "positive"
      ? palette.positive
      : slide.bottomBadgeTone === "warning"
        ? palette.warning
        : palette.accent

  const handlePrimary = () => {
    if (!isLast) {
      setSlideIndex((i) => Math.min(SLIDES.length - 1, i + 1))
      return
    }
    onSkipToGuest()
  }

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      <View style={styles.content}>
        {/* Top Skip Row (blank height on Slide 3 matching Figma `4:54041`) */}
        <View style={[styles.topRow, { flexDirection: rowDirection }]}>
          <View style={styles.flexOne} />
          {!isLast ? (
            <Pressable
              accessibilityRole="button"
              onPress={onSkipToGuest}
              style={styles.skipBtn}
            >
              <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {locale === "ar" ? "تخطي" : "Skip"}
              </AppText>
            </Pressable>
          ) : (
            <View style={styles.skipBtn} />
          )}
        </View>

        {/* 330px Rounded-28 Illustration Stage */}
        <View style={[styles.illustrationCard, { backgroundColor: palette.accentSoft }]}>
          <View
            style={[
              styles.floatingPill,
              { flexDirection: rowDirection, backgroundColor: palette.card },
            ]}
          >
            <AppIcon name={slide.topBadgeIcon} size={14} color={palette.textSecondary} />
            <AppText variant="caption" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
              {slide.topBadgeText}
            </AppText>
          </View>

          <View style={[styles.heroCircle, { backgroundColor: palette.card }]}>
            <AppIcon name={slide.heroIcon} size={56} color={palette.accent} />
          </View>

          <View
            style={[
              styles.floatingPill,
              { flexDirection: rowDirection, backgroundColor: palette.card },
            ]}
          >
            <AppIcon name={slide.bottomBadgeIcon} size={14} color={bottomBadgeColor} />
            <AppText
              variant="caption"
              locale={locale}
              resolvedTheme={resolvedTheme}
              latinDigits
              style={{ color: bottomBadgeColor, fontWeight: "500" }}
            >
              {copy.bottomBadge}
            </AppText>
          </View>
        </View>

        {/* Page Dots */}
        <View
          style={[
            styles.dotsRow,
            {
              flexDirection: rtl ? "row-reverse" : "row",
              alignSelf: rtl ? "flex-end" : "flex-start",
            },
          ]}
        >
          {SLIDES.map((item, idx) => {
            const active = idx === slideIndex
            return (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                onPress={() => setSlideIndex(idx)}
                style={[
                  styles.dot,
                  {
                    width: active ? 22 : 8,
                    backgroundColor: active ? palette.accent : palette.muted,
                  },
                ]}
              />
            )
          })}
        </View>

        {/* Copy */}
        <AppText
          variant="display"
          tone="primary"
          locale={locale}
          resolvedTheme={resolvedTheme}
          style={styles.headline}
        >
          {copy.title}
        </AppText>
        <AppText
          variant="body"
          tone="secondary"
          locale={locale}
          resolvedTheme={resolvedTheme}
          style={styles.subtitle}
        >
          {copy.subtitle}
        </AppText>
      </View>

      {/* Sticky Actions */}
      <StickyActionBar resolvedTheme={resolvedTheme}>
        <FigmaActionButton
          label={
            isLast
              ? locale === "ar"
                ? "ابدأ الآن"
                : "Get started"
              : locale === "ar"
                ? "التالي"
                : "Next"
          }
          variant="primary"
          icon={isLast ? undefined : "arrow-right"}
          iconPosition="start"
          locale={locale}
          resolvedTheme={resolvedTheme}
          onPress={handlePrimary}
        />
        <FigmaActionButton
          label={locale === "ar" ? "لدي حساب بالفعل" : "I already have an account"}
          variant="ghost"
          locale={locale}
          resolvedTheme={resolvedTheme}
          onPress={onGoToSignIn}
        />
      </StickyActionBar>
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    flex: 1,
    paddingHorizontal: LAYOUT.screenPadding,
    paddingTop: 12,
    paddingBottom: 20,
    gap: 16,
  },
  topRow: {
    alignItems: "center",
    width: "100%",
  },
  flexOne: {
    flex: 1,
  },
  skipBtn: {
    minHeight: 36,
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  illustrationCard: {
    height: 330,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
    paddingHorizontal: 16,
  },
  floatingPill: {
    borderRadius: RADIUS.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
    alignItems: "center",
    gap: 6,
  },
  heroCircle: {
    width: 132,
    height: 132,
    borderRadius: 66,
    alignItems: "center",
    justifyContent: "center",
  },
  dotsRow: {
    gap: 6,
    alignItems: "center",
  },
  dot: {
    height: 8,
    borderRadius: 4,
  },
  headline: {
    fontSize: 32,
    lineHeight: 42,
    fontWeight: "600",
  },
  subtitle: {
    fontSize: 16,
    lineHeight: 26,
  },
})
