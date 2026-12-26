/**
 * Official Figma Customer Home Header (`Header · Home` from `4:67492`).
 *
 * Exact Figma structure:
 * - `44x44` circular `accentSoft` company avatar monogram (`ZC`)
 * - Greeting (`13px` secondary: `صباح الخير يا ...`) + Company name (`20px` primary)
 * - Spacer
 * - `42x42` circular Messages button (`bg-card`, `border-strong`)
 * - `42x42` circular Notifications button (`bg-card`, `border-strong`) with `#ff4d7a` badge (`9+`)
 */

import React from "react"
import { Pressable, StyleSheet, View } from "react-native"
import { AppIcon } from "../ui/AppIcon"
import { AppText } from "../ui/AppText"
import {
  extractCompanyInitials,
  formatUnreadBadge,
} from "../../portal/customerHomeCore"
import { isRtlLocale, type AppLocale } from "../../i18n/translations"
import { getPalette, RADIUS, type ResolvedTheme } from "../../theme/tokens"

export interface CustomerHomeHeaderProps {
  userName: string
  companyName: string
  unreadNotificationsCount: number
  locale: AppLocale
  resolvedTheme: ResolvedTheme
  onPressMessages: () => void
  onPressNotifications: () => void
  onPressAvatar?: () => void
}

function getGreetingPrefix(locale: AppLocale): string {
  const hour = new Date().getHours()
  if (locale === "ar") {
    return hour < 12 ? "صباح الخير يا" : "أهلًا يا"
  }
  return hour < 12 ? "Good morning," : "Welcome back,"
}

export function CustomerHomeHeader({
  userName,
  companyName,
  unreadNotificationsCount,
  locale,
  resolvedTheme,
  onPressMessages,
  onPressNotifications,
  onPressAvatar,
}: CustomerHomeHeaderProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const firstName = userName.trim().split(/\s+/)[0] || (locale === "ar" ? "عميلنا" : "there")
  const initials = extractCompanyInitials(companyName)
  const badgeText = formatUnreadBadge(unreadNotificationsCount)

  return (
    <View style={[styles.header, { flexDirection: rowDirection }]}>
      {/* Avatar + Greeting + Company Name */}
      <Pressable
        accessibilityRole="button"
        onPress={onPressAvatar}
        style={[styles.identityGroup, { flexDirection: rowDirection }]}
      >
        <View style={[styles.avatarCircle, { backgroundColor: palette.accentSoft }]}>
          <AppText
            variant="bodyStrong"
            tone="accent"
            locale="en"
            resolvedTheme={resolvedTheme}
            align="center"
          >
            {initials}
          </AppText>
        </View>
        <View style={[styles.textGroup, { alignItems: rtl ? "flex-end" : "flex-start" }]}>
          <AppText
            variant="caption"
            tone="secondary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            numberOfLines={1}
          >
            {`${getGreetingPrefix(locale)} ${firstName}`}
          </AppText>
          <AppText
            variant="h2"
            tone="primary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            numberOfLines={1}
            style={styles.companyName}
          >
            {companyName}
          </AppText>
        </View>
      </Pressable>

      {/* Circular Messages + Notifications Buttons */}
      <View style={[styles.actionsGroup, { flexDirection: rowDirection }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={locale === "ar" ? "الرسائل" : "Messages"}
          onPress={onPressMessages}
          style={[
            styles.iconButton,
            { backgroundColor: palette.card, borderColor: palette.borderStrong },
          ]}
        >
          <AppIcon name="message-square" size={20} color={palette.textPrimary} />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={locale === "ar" ? "الإشعارات" : "Notifications"}
          onPress={onPressNotifications}
          style={[
            styles.iconButton,
            { backgroundColor: palette.card, borderColor: palette.borderStrong },
          ]}
        >
          <AppIcon name="bell" size={20} color={palette.textPrimary} />
          {badgeText ? (
            <View style={[styles.badgePill, rtl ? styles.badgeLeft : styles.badgeRight]}>
              <AppText
                variant="caption"
                locale="en"
                resolvedTheme={resolvedTheme}
                latinDigits
                style={styles.badgeText}
              >
                {badgeText}
              </AppText>
            </View>
          ) : null}
        </Pressable>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  header: {
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 12,
  },
  identityGroup: {
    flex: 1,
    alignItems: "center",
    gap: 12,
  },
  avatarCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  textGroup: {
    flex: 1,
    gap: 1,
  },
  companyName: {
    fontSize: 19,
    lineHeight: 26,
    fontWeight: "600",
  },
  actionsGroup: {
    alignItems: "center",
    gap: 10,
  },
  iconButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  badgePill: {
    position: "absolute",
    top: -6,
    backgroundColor: "#ff4d7a",
    minWidth: 20,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: RADIUS.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeLeft: {
    left: -6,
  },
  badgeRight: {
    right: -6,
  },
  badgeText: {
    color: "#ffffff",
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "700",
  },
})
