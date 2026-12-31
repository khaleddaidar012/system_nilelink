/**
 * MOB-030 — Official Figma NileLink Team Bottom Navigation (`Team · Overview` & `Team · More`).
 *
 * Permission-aware bottom navigation bar for NileLink staff & managers:
 * - Always renders `Overview` (`staff_home`) and `More` (`staff_more`).
 * - Shows `Requests`, `Docs`, `Customers`, or `Accounting` ONLY when live server
 *   `StaffCapabilities` authorize that workspace — unauthorized tabs are completely
 *   hidden rather than rendered disabled or leaking restricted sections.
 * - Matches `CustomerBottomNav` pixel styling: `accentSoft` pill capsule + terracotta
 *   accent stroke and RTL/LTR directional ordering.
 */

import React, { useMemo } from "react"
import { Pressable, StyleSheet, View } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"
import { AppIcon, type AppIconName } from "../ui/AppIcon"
import { AppText } from "../ui/AppText"
import { isRtlLocale, type AppLocale } from "../../i18n/translations"
import {
  canStaffAccessDestination,
  type StaffCapabilities,
  type TeamDestinationKey,
} from "../../staff/teamOverviewCore"
import { getPalette, RADIUS, type ResolvedTheme } from "../../theme/tokens"

export type TeamTabKey =
  | "staff_home"
  | "staff_requests"
  | "staff_documents"
  | "staff_customers"
  | "staff_accounting"
  | "staff_more"

interface TeamTabConfig {
  key: TeamTabKey
  icon: AppIconName
  ar: string
  en: string
}

const CANDIDATE_TABS: readonly TeamTabConfig[] = [
  { key: "staff_home", icon: "dashboard", ar: "الرئيسية", en: "Overview" },
  { key: "staff_requests", icon: "send", ar: "الطلبات", en: "Requests" },
  { key: "staff_documents", icon: "legal-documents", ar: "الوثائق", en: "Docs" },
  { key: "staff_customers", icon: "users", ar: "العملاء", en: "Customers" },
  { key: "staff_accounting", icon: "wallet", ar: "الحسابات", en: "Accounting" },
  { key: "staff_more", icon: "menu", ar: "المزيد", en: "More" },
]

export function getVisibleTeamBottomTabs(
  capabilities: StaffCapabilities,
): readonly TeamTabConfig[] {
  const authorized = CANDIDATE_TABS.filter((tab) =>
    canStaffAccessDestination(tab.key as TeamDestinationKey, capabilities),
  )
  // Keep bottom bar ergonomic (max 5 primary tabs): if all 6 are authorized (e.g. super_admin),
  // Accounting stays prominent in Team Overview + Team More while bottom bar holds Overview, Requests, Docs, Customers, More.
  if (authorized.length > 5) {
    return authorized.filter((tab) => tab.key !== "staff_accounting")
  }
  return authorized
}

export interface TeamBottomNavProps {
  activeTab: TeamTabKey
  capabilities: StaffCapabilities
  locale: AppLocale
  resolvedTheme: ResolvedTheme
  pendingDocsBadge?: number | null
  pendingRequestsBadge?: number | null
  /** MOB-045: Live per-user unread WhatsApp count shown on the Team app bar. */
  whatsAppUnreadBadge?: number | null
  onSelectTab: (tab: TeamTabKey) => void
}

export function TeamBottomNav({
  activeTab,
  capabilities,
  locale,
  resolvedTheme,
  pendingDocsBadge = null,
  pendingRequestsBadge = null,
  whatsAppUnreadBadge = null,
  onSelectTab,
}: TeamBottomNavProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)

  const tabs = useMemo(() => getVisibleTeamBottomTabs(capabilities), [capabilities])
  const canUseWhatsApp = canStaffAccessDestination("staff_whatsapp_inbox", capabilities)

  const badgeForTab = (key: TeamTabKey): { count: number; color: string } | null => {
    if (key === "staff_documents" && pendingDocsBadge && pendingDocsBadge > 0) {
      return { count: pendingDocsBadge, color: palette.accent }
    }
    if (key === "staff_requests" && pendingRequestsBadge && pendingRequestsBadge > 0) {
      return { count: pendingRequestsBadge, color: palette.accent }
    }
    if (key === "staff_more" && canUseWhatsApp && whatsAppUnreadBadge && whatsAppUnreadBadge > 0) {
      return { count: whatsAppUnreadBadge, color: "#087754" }
    }
    return null
  }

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
        {tabs.map((tab) => {
          const active = tab.key === activeTab
          const color = active ? palette.accent : palette.textTertiary
          const badge = badgeForTab(tab.key)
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
                {badge !== null ? (
                  <View
                    style={[
                      styles.badgeDot,
                      {
                        backgroundColor: badge.color,
                        borderColor: palette.surface,
                      },
                    ]}
                  >
                    <AppText
                      variant="caption"
                      locale="en"
                      resolvedTheme={resolvedTheme}
                      style={styles.badgeText}
                    >
                      {badge.count > 99 ? "99+" : String(badge.count)}
                    </AppText>
                  </View>
                ) : null}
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
    paddingHorizontal: 6,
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
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  badgeDot: {
    position: "absolute",
    top: -4,
    right: 2,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    borderRadius: RADIUS.pill,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: {
    fontSize: 9,
    lineHeight: 11,
    fontWeight: "700",
    color: "#ffffff",
  },
  tabLabel: {
    fontSize: 11,
    lineHeight: 16,
    fontWeight: "500",
  },
})
