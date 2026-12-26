/**
 * Figma-Matched Persistent 5-Tab Guest Bottom Navigation (`Bottom navigation`).
 *
 * Matches `4:48972` (AR Dark) & `4:48495` (EN Light):
 * Home / Services / Track / Get a quote / Sign in
 * with active `accent-soft` capsule around the active tab icon.
 */

import React from "react"
import { Pressable, StyleSheet, View } from "react-native"
import { AppIcon, type AppIconName } from "../ui/AppIcon"
import { AppText } from "../ui/AppText"
import { isRtlLocale, type AppLocale } from "../../i18n/translations"
import { getPalette, RADIUS, type ResolvedTheme } from "../../theme/tokens"

export type GuestTabKey = "guest_home" | "guest_services" | "guest_track" | "guest_quote" | "auth_signin"

interface GuestTabItem {
  key: GuestTabKey
  icon: AppIconName
  ar: string
  en: string
}

const GUEST_TABS: readonly GuestTabItem[] = [
  { key: "guest_home", icon: "dashboard", ar: "الرئيسية", en: "Home" },
  { key: "guest_services", icon: "ship", ar: "الخدمات", en: "Services" },
  { key: "guest_track", icon: "map-pin", ar: "تتبع", en: "Track" },
  { key: "guest_quote", icon: "quotes", ar: "عرض سعر", en: "Get a quote" },
  { key: "auth_signin", icon: "users", ar: "دخول", en: "Sign in" },
]

export interface GuestBottomNavProps {
  activeTab: GuestTabKey
  locale: AppLocale
  resolvedTheme: ResolvedTheme
  onSelectTab: (tab: GuestTabKey) => void
}

export function GuestBottomNav({
  activeTab,
  locale,
  resolvedTheme,
  onSelectTab,
}: GuestBottomNavProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)

  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.bar,
        {
          backgroundColor: palette.surface,
          borderTopColor: palette.border,
        },
      ]}
    >
      <View style={[styles.row, { flexDirection: rtl ? "row-reverse" : "row" }]}>
        {GUEST_TABS.map((tab) => {
          const active = tab.key === activeTab
          const label = locale === "ar" ? tab.ar : tab.en
          return (
            <Pressable
              key={tab.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={label}
              onPress={() => onSelectTab(tab.key)}
              style={styles.tabBtn}
            >
              <View
                style={[
                  styles.iconCapsule,
                  active && { backgroundColor: palette.accentSoft },
                ]}
              >
                <AppIcon
                  name={tab.icon}
                  size={22}
                  color={active ? palette.accent : palette.textTertiary}
                />
              </View>
              <AppText
                variant="caption"
                tone={active ? "accent" : "tertiary"}
                locale={locale}
                resolvedTheme={resolvedTheme}
                align="center"
                numberOfLines={1}
                style={styles.tabLabel}
              >
                {label}
              </AppText>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  bar: {
    borderTopWidth: 1,
    paddingHorizontal: 6,
    paddingTop: 8,
    paddingBottom: 10,
  },
  row: {
    alignItems: "center",
    justifyContent: "space-between",
  },
  tabBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    minHeight: 48,
  },
  iconCapsule: {
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  tabLabel: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "500",
  },
})
