/**
 * MOB-004 — Role-Separated Entry Workspaces (Guest, Auth, Customer, Staff).
 *
 * Enforces strict separation between Public Guest, Customer Portal, and Staff/Admin
 * spaces, displays deferred deep-link restoration or blocked unauthorized role links,
 * and provides strictly local browser-preview role-simulation controls.
 */

import React from "react"
import { Platform, Pressable, StyleSheet, View } from "react-native"
import {
  AppButton,
  AppCard,
  AppText,
  ScreenContainer,
  StateBanner,
  StatusBadge,
} from "../components/ui"
import type { GuestRegistrationPrefill } from "../guest/quickQuoteCore"
import { isRtlLocale, TRANSLATIONS, type AppLocale } from "../i18n/translations"
import type {
  AppRouteId,
  ParsedDeepLinkDestination,
  SessionBootstrapSnapshot,
} from "../navigation/routingCore"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  SPACING,
  type ResolvedTheme,
  type ThemeMode,
} from "../theme/tokens"

export type WorkspaceAreaRoute =
  | "guest_home"
  | "auth_signin"
  | "auth_register"
  | "customer_home"
  | "staff_home"

export interface WorkspaceShellScreenProps {
  route: WorkspaceAreaRoute
  session: SessionBootstrapSnapshot
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  deniedReason: "unauthorized_role_link" | null
  restoredDestination: ParsedDeepLinkDestination | null
  pendingDestination: ParsedDeepLinkDestination | null
  registrationPrefill?: GuestRegistrationPrefill | null
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onNavigate: (route: AppRouteId) => void
  onReplaySplash: () => void
  onReplayOnboarding: () => void
  onSimulateSession: (mode: "guest" | "customer" | "staff") => void
  onTestBlockedAdminLink: () => void
}

export function WorkspaceShellScreen({
  route,
  session,
  locale,
  themeMode,
  resolvedTheme,
  deniedReason,
  restoredDestination,
  pendingDestination,
  registrationPrefill = null,
  onChangeLocale,
  onChangeThemeMode,
  onNavigate,
  onReplaySplash,
  onReplayOnboarding,
  onSimulateSession,
  onTestBlockedAdminLink,
}: WorkspaceShellScreenProps) {
  const palette = getPalette(resolvedTheme)
  const t = TRANSLATIONS[locale]
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"

  const meta = (() => {
    switch (route) {
      case "customer_home":
        return {
          badge: t.workspaceCustomerBadge,
          title: t.workspaceCustomerTitle,
          subtitle: t.workspaceCustomerSubtitle,
          tone: "positive" as const,
        }
      case "staff_home":
        return {
          badge: t.workspaceStaffBadge,
          title: t.workspaceStaffTitle,
          subtitle: t.workspaceStaffSubtitle,
          tone: "info" as const,
        }
      case "auth_signin":
        return {
          badge: t.workspaceAuthSignInBadge,
          title: t.workspaceAuthSignInTitle,
          subtitle: t.workspaceAuthSignInSubtitle,
          tone: "accent" as const,
        }
      case "auth_register":
        return {
          badge: t.workspaceAuthRegisterBadge,
          title: t.workspaceAuthRegisterTitle,
          subtitle: t.workspaceAuthRegisterSubtitle,
          tone: "accent" as const,
        }
      default:
        return {
          badge: t.workspaceGuestBadge,
          title: t.workspaceGuestTitle,
          subtitle: t.workspaceGuestSubtitle,
          tone: "neutral" as const,
        }
    }
  })()

  return (
    <ScreenContainer resolvedTheme={resolvedTheme}>
      {/* Top Role Badge & Quick Language/Theme Controls */}
      <View style={[styles.topRow, { flexDirection: rowDirection }]}>
        <StatusBadge label={meta.badge} tone={meta.tone} locale={locale} resolvedTheme={resolvedTheme} />
        <View style={[styles.quickGroup, { flexDirection: rowDirection }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={locale === "ar" ? "Switch to English" : "التبديل إلى العربية"}
            onPress={() => onChangeLocale(locale === "ar" ? "en" : "ar")}
            style={[
              styles.quickPill,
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
              styles.quickPill,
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
      </View>

      <View style={styles.heroCopy}>
        <AppText variant="h1" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
          {meta.title}
        </AppText>
        <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
          {meta.subtitle}
        </AppText>
      </View>

      {/* Security Alert when an Admin/Accounting Link Was Blocked for a Customer */}
      {deniedReason === "unauthorized_role_link" && (
        <StateBanner
          tone="danger"
          title={t.workspaceUnauthorizedLinkTitle}
          message={t.workspaceUnauthorizedLinkBody}
          locale={locale}
          resolvedTheme={resolvedTheme}
        />
      )}

      {/* Restored Deferred Deep-Link Banner */}
      {restoredDestination && (
        <StateBanner
          tone="positive"
          title={t.workspaceRestoredLinkTitle}
          message={`${t.workspaceRestoredLinkBody} ${restoredDestination.rawUrl}`}
          locale={locale}
          resolvedTheme={resolvedTheme}
        />
      )}

      {/* Pending Deep-Link Waiting for Sign-In */}
      {pendingDestination && route === "auth_signin" && (
        <StateBanner
          tone="info"
          message={`${t.workspacePendingLinkNotice} ${pendingDestination.rawUrl}`}
          locale={locale}
          resolvedTheme={resolvedTheme}
        />
      )}

      {/* MOB-009 Safe Registration Step 1 Prefill (Allowed Contact Fields Only — Never Auto-Links Quotes) */}
      {route === "auth_register" && registrationPrefill && (
        <AppCard resolvedTheme={resolvedTheme} variant="subtle">
          <StateBanner
            tone="positive"
            title={t.registerPrefillBannerTitle}
            message={t.registerPrefillBannerBody}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
          {registrationPrefill.firstName || registrationPrefill.lastName ? (
            <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
              {`${registrationPrefill.firstName} ${registrationPrefill.lastName}`.trim()}
            </AppText>
          ) : null}
          {registrationPrefill.e164Phone ? (
            <AppText variant="mono" tone="accent" locale="en" resolvedTheme={resolvedTheme} latinDigits>
              {registrationPrefill.e164Phone}
            </AppText>
          ) : null}
          {registrationPrefill.email ? (
            <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme}>
              {registrationPrefill.email}
            </AppText>
          ) : null}
          {registrationPrefill.selectedServiceKey ? (
            <StatusBadge
              label={`serviceKey: ${registrationPrefill.selectedServiceKey}`}
              tone="info"
              locale="en"
              resolvedTheme={resolvedTheme}
              showDot={false}
            />
          ) : null}
        </AppCard>
      )}

      {/* Active Workspace Actions */}
      <AppCard resolvedTheme={resolvedTheme} variant="elevated">
        {session.status === "authenticated" && session.companyName ? (
          <StatusBadge
            label={`${session.userName ?? ""} · ${session.companyName}`}
            tone={meta.tone}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        ) : null}

        {route === "guest_home" && (
          <>
            <AppButton
              label={t.workspaceGoToSignIn}
              variant="primary"
              trailingGlyph="forward"
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={() => onNavigate("auth_signin")}
            />
            <AppButton
              label={t.workspaceGoToRegister}
              variant="secondary"
              trailingGlyph="forward"
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={() => onNavigate("auth_register")}
            />
          </>
        )}

        {(route === "auth_signin" || route === "auth_register") && (
          <>
            <AppButton
              label={t.workspaceExploreGuest}
              variant="outline"
              trailingGlyph="back"
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={() => onNavigate("guest_home")}
            />
          </>
        )}

        {(route === "customer_home" || route === "staff_home") && (
          <AppButton
            label={t.workspaceSignOut}
            variant="outline"
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => onSimulateSession("guest")}
          />
        )}

        <View style={[styles.pairRow, { flexDirection: rowDirection }]}>
          <AppButton
            label={t.workspaceOpenSettings}
            variant="secondary"
            fullWidth={false}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => onNavigate("settings")}
            style={styles.flexOne}
          />
          <AppButton
            label={t.workspaceOpenDiagnostics}
            variant="outline"
            fullWidth={false}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => onNavigate("diagnostics")}
            style={styles.flexOne}
          />
        </View>
      </AppCard>

      {/* Strictly Local Browser Preview Controls (Never Rendered on Native Production Builds) */}
      {Platform.OS === "web" && (
        <AppCard resolvedTheme={resolvedTheme} variant="subtle">
          <AppText variant="bodyStrong" tone="accent" locale={locale} resolvedTheme={resolvedTheme}>
            {t.workspacePreviewControlsTitle}
          </AppText>
          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
            {t.workspacePreviewControlsBody}
          </AppText>

          <View style={[styles.pairRow, { flexDirection: rowDirection }]}>
            <AppButton
              label={t.workspaceReplaySplash}
              variant="outline"
              fullWidth={false}
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={onReplaySplash}
              style={styles.flexOne}
            />
            <AppButton
              label={t.workspaceReplayOnboarding}
              variant="outline"
              fullWidth={false}
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={onReplayOnboarding}
              style={styles.flexOne}
            />
          </View>

          <View style={[styles.pairRow, { flexDirection: rowDirection }]}>
            <AppButton
              label={t.workspaceSimulateCustomer}
              variant="secondary"
              fullWidth={false}
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={() => onSimulateSession("customer")}
              style={styles.flexOne}
            />
            <AppButton
              label={t.workspaceSimulateStaff}
              variant="secondary"
              fullWidth={false}
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={() => onSimulateSession("staff")}
              style={styles.flexOne}
            />
          </View>

          <AppButton
            label={t.workspaceTestBlockedAdminLink}
            variant="danger"
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={onTestBlockedAdminLink}
          />
        </AppCard>
      )}
    </ScreenContainer>
  )
}

const styles = StyleSheet.create({
  topRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
  },
  quickGroup: {
    alignItems: "center",
    gap: SPACING.xs,
  },
  quickPill: {
    minHeight: LAYOUT.minTouchTarget,
    minWidth: LAYOUT.minTouchTarget,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  heroCopy: {
    gap: SPACING.xs,
  },
  pairRow: {
    gap: SPACING.sm,
  },
  flexOne: {
    flex: 1,
  },
})
