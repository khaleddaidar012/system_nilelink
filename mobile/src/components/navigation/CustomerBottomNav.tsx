/**
 * Official Figma Customer 6-Tab Bottom Navigation (`Bottom navigation` from `4:67533`).
 *
 * Exact Figma tab order & styling:
 * - Tabs (RTL right-to-left / LTR left-to-right):
 *   Home (`dashboard`), Docs (`legal-documents`), Requests (`send`),
 *   Quotes (`quotes`), Invoices (`invoice`), Account (`users`).
 * - Active icon sits inside an `accentSoft` pill capsule (`px: 14, py: 4, rounded-full`)
 *   with accent stroke and accent 11–12px label.
 */

import React from "react"
import { Pressable, StyleSheet, View } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"
import { AppIcon, type AppIconName } from "../ui/AppIcon"
import { AppText } from "../ui/AppText"
import { isRtlLocale, type AppLocale } from "../../i18n/translations"
import { getPalette, RADIUS, type ResolvedTheme } from "../../theme/tokens"

export type CustomerTabKey =
  | "customer_home"
  | "portal_documents"
  | "portal_requests"
  | "portal_quotes"
  | "portal_invoices"
  | "portal_account"

interface TabItem {
  key: CustomerTabKey
  icon: AppIconName
  ar: string
  en: string
}

const CUSTOMER_TABS: readonly TabItem[] = [
  { key: "customer_home", icon: "dashboard", ar: "الرئيسية", en: "Home" },
  { key: "portal_documents", icon: "legal-documents", ar: "المستندات", en: "Docs" },
  { key: "portal_requests", icon: "send", ar: "الطلبات", en: "Requests" },
  { key: "portal_quotes", icon: "quotes", ar: "العروض", en: "Quotes" },
  { key: "portal_invoices", icon: "invoice", ar: "الفواتير", en: "Invoices" },
  { key: "portal_account", icon: "users", ar: "حسابي", en: "Account" },
]

export interface CustomerBottomNavProps {
  activeTab: CustomerTabKey
  locale: AppLocale
  resolvedTheme: ResolvedTheme
  onSelectTab: (tab: CustomerTabKey) => void
}

export function CustomerBottomNav({
  activeTab,
  locale,
  resolvedTheme,
  onSelectTab,
}: CustomerBottomNavProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)

  return (
    <SafeAreaView
      edges={["bottom"]}
      style={[
        styles.bar,
        {
          backgroundColor: palette.surface,
          borderTopColor: palette.border,
        },
      ]}
    >
      <View style={[styles.row, { flexDirection: rtl ? "row-reverse" : "row" }]}>
        {CUSTOMER_TABS.map((tab) => {
          const active = tab.key === activeTab
          const color = active ? palette.accent : palette.textTertiary
          return (
            <Pressable
              key={tab.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => onSelectTab(tab.key)}
              style={styles.tabItem}
            >
              <View
                style={[
                  styles.iconCapsule,
                  active ? { backgroundColor: palette.accentSoft } : null,
                ]}
              >
                <AppIcon name={tab.icon} size={21} color={color} />
              </View>
              <AppText
                variant="caption"
                locale={locale}
                resolvedTheme={resolvedTheme}
                align="center"
                numberOfLines={1}
                style={[styles.tabLabel, { color }]}
              >
                {locale === "ar" ? tab.ar : tab.en}
              </AppText>
            </Pressable>
          )
        })}
      </View>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  bar: {
    borderTopWidth: 1,
  },
  row: {
    alignItems: "center",
    paddingHorizontal: 4,
    paddingVertical: 8,
  },
  tabItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    minHeight: 48,
  },
  iconCapsule: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  tabLabel: {
    fontSize: 11,
    lineHeight: 16,
    fontWeight: "500",
  },
})
