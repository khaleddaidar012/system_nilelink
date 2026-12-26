/**
 * Figma-Matched Guest & Back Headers (`Header · Guest` & `Header · Back`).
 */

import React from "react"
import { Pressable, StyleSheet, View } from "react-native"
import { NileLinkBrandLockup } from "../brand/NileLinkBrandLockup"
import { AppIcon, type AppIconName } from "../ui/AppIcon"
import { AppText } from "../ui/AppText"
import { isRtlLocale, type AppLocale } from "../../i18n/translations"
import { getPalette, LAYOUT, RADIUS, SPACING, type ResolvedTheme, type ThemeMode } from "../../theme/tokens"

export function GuestHeader({
  variant,
  title,
  locale,
  themeMode,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
}: {
  variant: "logo" | "title"
  title?: string
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
}) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"

  return (
    <View style={[styles.guestHeader, { flexDirection: rowDirection, backgroundColor: palette.canvas }]}>
      <View style={styles.startSlot}>
        {variant === "logo" ? (
          <NileLinkBrandLockup resolvedTheme={resolvedTheme} size="sm" />
        ) : (
          <AppText
            variant="h2"
            tone="primary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            style={styles.headerTitle}
          >
            {title ?? ""}
          </AppText>
        )}
      </View>

      <View style={[styles.controlsRow, { flexDirection: rowDirection }]}>
        {/* Minimal Light/Dark Icon Toggle */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={resolvedTheme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
          onPress={() => onChangeThemeMode(resolvedTheme === "dark" ? "light" : "dark")}
          style={[
            styles.themeBtn,
            { backgroundColor: palette.card, borderColor: palette.borderStrong },
          ]}
        >
          <AppIcon
            name={resolvedTheme === "dark" ? "sun" : "moon"}
            size={16}
            color={palette.textSecondary}
          />
        </Pressable>

        {/* Exact Figma Select Pill: [Globe 16] EN/ع [ChevronDown 16] */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={locale === "ar" ? "Switch to English" : "التبديل إلى العربية"}
          onPress={() => onChangeLocale(locale === "ar" ? "en" : "ar")}
          style={[
            styles.langSelect,
            {
              flexDirection: rowDirection,
              backgroundColor: palette.card,
              borderColor: palette.borderStrong,
            },
          ]}
        >
          <AppIcon name="globe" size={16} color={palette.textSecondary} />
          <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
            {locale === "ar" ? "EN" : "ع"}
          </AppText>
          <AppIcon name="chevron-down" size={16} color={palette.textSecondary} />
        </Pressable>
      </View>
    </View>
  )
}

export function FigmaBackHeader({
  title,
  locale,
  resolvedTheme,
  onBackPress,
  trailingIcon,
  trailingLabel,
  onTrailingPress,
}: {
  title?: string
  locale: AppLocale
  resolvedTheme: ResolvedTheme
  onBackPress: () => void
  trailingIcon?: AppIconName
  trailingLabel?: string
  onTrailingPress?: () => void
}) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"

  return (
    <View style={[styles.backHeader, { flexDirection: rowDirection, backgroundColor: palette.canvas }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={rtl ? "رجوع" : "Back"}
        onPress={onBackPress}
        style={styles.iconCircleBtn}
      >
        <AppIcon
          name={rtl ? "chevron-right" : "chevron-left"}
          size={20}
          color={palette.textPrimary}
        />
      </Pressable>

      <View style={styles.backTitleWrap}>
        {title ? (
          <AppText
            variant="title"
            tone="primary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            align="center"
            numberOfLines={1}
          >
            {title}
          </AppText>
        ) : null}
      </View>

      {trailingIcon && onTrailingPress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={trailingLabel ?? "Action"}
          onPress={onTrailingPress}
          style={styles.iconCircleBtn}
        >
          <AppIcon name={trailingIcon} size={20} color={palette.textPrimary} />
        </Pressable>
      ) : (
        <View style={styles.iconCircleBtn} />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  guestHeader: {
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 8,
    gap: 10,
  },
  startSlot: {
    flexShrink: 1,
  },
  headerTitle: {
    fontSize: 20,
    lineHeight: 30,
    fontWeight: "600",
  },
  controlsRow: {
    alignItems: "center",
    gap: 8,
  },
  themeBtn: {
    width: 38,
    height: 38,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  langSelect: {
    minHeight: 38,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    alignItems: "center",
    gap: 8,
  },
  backHeader: {
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 6,
    gap: 8,
  },
  iconCircleBtn: {
    width: 42,
    height: 42,
    borderRadius: RADIUS.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  backTitleWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
})
