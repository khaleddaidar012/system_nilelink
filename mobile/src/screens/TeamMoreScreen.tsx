/**
 * MOB-030 — NileLink Team More Menu Screen (`Team · More` · Figma `4:72177..72657`).
 *
 * Guarantees:
 * - Displays the staff member's live identity, category, read-only status, and active
 *   server permissions fetched via `GET /api/auth/me` + `GET /api/admin/overview`.
 * - Renders ONLY destinations authorized by `getVisibleTeamMoreDestinations(...)`.
 * - Strictly includes the Accounting (`الحسابات والخزينة`) entry ONLY when
 *   `capabilities.canAccessAccounts === true` (MOB-030 + MOB-042).
 * - Pull-to-refresh re-validates live permissions so mid-session permission revocation
 *   immediately removes revoked menu entries.
 * - Includes Notifications, Messages, Settings, and Sign Out + `TeamBottomNav`.
 */

import React, { useCallback, useEffect, useMemo, useState } from "react"
import {
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native"
import {
  TeamBottomNav,
  type TeamTabKey,
} from "../components/navigation/TeamBottomNav"
import { ErrorStateView } from "../components/states/SharedStates"
import { BottomSheet, StatusBadge } from "../components/ui"
import { AppIcon, type AppIconName } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import {
  canStaffAccessDestination,
  createIsolatedWebPreviewStaffOverview,
  getVisibleTeamMoreDestinations,
  parseStaffOverviewResponse,
  resolveStaffCapabilities,
  type StaffCapabilities,
  type StaffOverviewSnapshot,
  type TeamDestinationKey,
  type TeamMenuDestination,
  type TeamPreviewRolePreset,
} from "../staff/teamOverviewCore"
import { isStaffRole, type SessionBootstrapSnapshot } from "../navigation/routingCore"
import { isRtlLocale, type AppLocale } from "../i18n/translations"
import type { NileLinkMobileApiClient } from "../services/apiClient"
import { NileLinkApiError } from "../services/apiContract"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  type ResolvedTheme,
  type ThemeMode,
} from "../theme/tokens"

export interface TeamMoreScreenProps {
  apiClient: NileLinkMobileApiClient
  session: SessionBootstrapSnapshot
  initialOverview?: StaffOverviewSnapshot | null
  previewRolePreset?: TeamPreviewRolePreset
  onChangePreviewRolePreset?: (preset: TeamPreviewRolePreset) => void
  onOverviewUpdated?: (snapshot: StaffOverviewSnapshot) => void
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onOpenOverview: () => void
  onOpenRequests?: () => void
  onOpenDocuments?: () => void
  onOpenCustomers?: () => void
  onOpenAccounting?: () => void
  onOpenWhatsAppInbox?: () => void
  whatsAppUnreadCount?: number | null
  onOpenMailbox?: () => void
  mailboxUnreadCount?: number | null
  onOpenExternalQuotations?: () => void
  externalQuotesUnreadCount?: number | null
  onOpenPermissionsAccess?: () => void
  onOpenMessages: () => void
  onOpenNotifications: () => void
  onOpenSettings: () => void
  onSignOut: () => void
  onSessionExpired?: () => void
  onUnauthorizedAccess?: () => void
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return "NL"
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase()
}

function iconForDestination(key: TeamDestinationKey): AppIconName {
  switch (key) {
    case "staff_accounting":
      return "wallet"
    case "staff_whatsapp_inbox":
      return "whatsapp"
    case "staff_mailbox":
      return "mail"
    case "staff_external_quotations":
      return "quotes"
    case "staff_requests":
      return "send"
    case "staff_documents":
      return "legal-documents"
    case "staff_customers":
      return "users"
    case "staff_messages":
      return "message-square"
    case "staff_permissions_access":
      return "shield-check"
    case "settings":
      return "settings"
    default:
      return "dashboard"
  }
}

function getPermissionChips(
  capabilities: StaffCapabilities,
  locale: AppLocale,
): Array<{ id: string; label: string; tone: "positive" | "info" | "warning" }> {
  const ar = locale === "ar"
  const chips: Array<{ id: string; label: string; tone: "positive" | "info" | "warning" }> = []
  if (capabilities.readOnly) {
    chips.push({
      id: "ro",
      label: ar ? "قراءة فقط" : "Read-Only",
      tone: "warning",
    })
  }
  if (capabilities.canAccessAccounts) {
    chips.push({
      id: "acc",
      label: ar ? "الحسابات" : "Accounting",
      tone: "info",
    })
  }
  if (capabilities.canReviewDocuments) {
    chips.push({
      id: "docs",
      label: ar ? "مراجعة الوثائق" : "Docs Review",
      tone: "positive",
    })
  }
  if (capabilities.canViewRequests) {
    chips.push({
      id: "req",
      label: ar ? "الطلبات" : "Requests",
      tone: "positive",
    })
  }
  if (capabilities.canManageCustomers) {
    chips.push({
      id: "cust",
      label: ar ? "العملاء" : "Customers",
      tone: "positive",
    })
  }
  return chips
}

function getPreviewStaffIdentity(preset: TeamPreviewRolePreset, locale: AppLocale): {
  name: string
  email: string
} {
  const ar = locale === "ar"
  if (preset === "docs_staff") {
    return { name: ar ? "نورهان سمير" : "Nourhan Samir", email: "docs@nilelinklogistics.com" }
  }
  if (preset === "accounts_staff") {
    return { name: ar ? "كريم عادل" : "Karim Adel", email: "accounts@nilelinklogistics.com" }
  }
  if (preset === "designer") {
    return { name: ar ? "يوسف حسام" : "Youssef Hossam", email: "design@nilelinklogistics.com" }
  }
  return { name: ar ? "محمد الزناتي" : "Mohamed El-Zanaty", email: "admin@nilelinklogistics.com" }
}

export function TeamMoreScreen({
  apiClient,
  session,
  initialOverview = null,
  previewRolePreset = "super_admin",
  onChangePreviewRolePreset,
  onOverviewUpdated,
  locale,
  themeMode,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onOpenOverview,
  onOpenRequests,
  onOpenDocuments,
  onOpenCustomers,
  onOpenAccounting,
  onOpenWhatsAppInbox,
  whatsAppUnreadCount = null,
  onOpenMailbox,
  mailboxUnreadCount = null,
  onOpenExternalQuotations,
  externalQuotesUnreadCount = null,
  onOpenPermissionsAccess,
  onOpenMessages,
  onOpenNotifications,
  onOpenSettings,
  onSignOut,
  onSessionExpired,
  onUnauthorizedAccess,
}: TeamMoreScreenProps) {
  const palette = getPalette(resolvedTheme)
  const heroBg = resolvedTheme === "dark" ? "#1e1c1a" : "#161616"
  const heroText = "#f2eee6"
  const heroMuted = "#b8b0a4"
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"
  const ar = locale === "ar"

  const isAuthorizedSession =
    Platform.OS === "web" || isStaffRole(session.role)

  const [snapshot, setSnapshot] = useState<StaffOverviewSnapshot | null>(() => {
    if (Platform.OS === "web") {
      return createIsolatedWebPreviewStaffOverview(previewRolePreset, locale)
    }
    return initialOverview
  })
  const [staffName, setStaffName] = useState<string>(
    session.userName || getPreviewStaffIdentity(previewRolePreset, locale).name,
  )
  const [staffEmail, setStaffEmail] = useState<string>(
    getPreviewStaffIdentity(previewRolePreset, locale).email,
  )
  const [refreshing, setRefreshing] = useState<boolean>(false)
  const [forbidden, setForbidden] = useState<boolean>(!isAuthorizedSession)
  const [upcomingSheet, setUpcomingSheet] = useState<TeamMenuDestination | null>(null)

  useEffect(() => {
    if (Platform.OS === "web") {
      const next = createIsolatedWebPreviewStaffOverview(previewRolePreset, locale)
      setSnapshot(next)
      const id = getPreviewStaffIdentity(previewRolePreset, locale)
      setStaffName(id.name)
      setStaffEmail(id.email)
      onOverviewUpdated?.(next)
    }
  }, [locale, onOverviewUpdated, previewRolePreset])

  const refreshLivePermissions = useCallback(async () => {
    if (!isAuthorizedSession) {
      setForbidden(true)
      return
    }
    setRefreshing(true)
    if (Platform.OS === "web") {
      await new Promise((r) => setTimeout(r, 120))
      const next = createIsolatedWebPreviewStaffOverview(previewRolePreset, locale)
      setSnapshot(next)
      onOverviewUpdated?.(next)
      setRefreshing(false)
      return
    }
    try {
      const [meRes, ovRes] = await Promise.all([
        apiClient.getAuthMe(),
        apiClient.getAdminOverview(),
      ])
      const meUser =
        meRes.user && typeof meRes.user === "object"
          ? (meRes.user as unknown as Record<string, unknown>)
          : null
      const meRole =
        meUser && typeof meUser.role === "string"
          ? (meUser.role as SessionBootstrapSnapshot["role"])
          : session.role
      if (!isStaffRole(meRole)) {
        setForbidden(true)
        onUnauthorizedAccess?.()
        return
      }
      if (meUser) {
        const full = `${String(meUser.firstName ?? "")} ${String(meUser.lastName ?? "")}`.trim()
        if (full) setStaffName(full)
        if (typeof meUser.email === "string" && meUser.email) setStaffEmail(meUser.email)
      }
      const parsed = parseStaffOverviewResponse(ovRes, meRole)
      setSnapshot(parsed)
      onOverviewUpdated?.(parsed)
      setForbidden(false)
    } catch (err) {
      if (err instanceof NileLinkApiError) {
        if (err.code === "session_expired" || err.httpStatus === 401) {
          onSessionExpired?.()
          return
        }
        if (err.code === "forbidden" || err.httpStatus === 403) {
          setForbidden(true)
          onUnauthorizedAccess?.()
          return
        }
      }
    } finally {
      setRefreshing(false)
    }
  }, [
    apiClient,
    isAuthorizedSession,
    locale,
    onOverviewUpdated,
    onSessionExpired,
    onUnauthorizedAccess,
    previewRolePreset,
    session.role,
  ])

  useEffect(() => {
    if (Platform.OS !== "web" && !snapshot) {
      void refreshLivePermissions()
    }
  }, [refreshLivePermissions, snapshot])

  const capabilities = useMemo(
    () =>
      snapshot?.capabilities ??
      resolveStaffCapabilities({ role: isAuthorizedSession ? session.role : null }),
    [isAuthorizedSession, session.role, snapshot?.capabilities],
  )

  const destinations = useMemo(
    () =>
      getVisibleTeamMoreDestinations(
        capabilities,
        snapshot?.workQueues,
        whatsAppUnreadCount,
        mailboxUnreadCount,
        externalQuotesUnreadCount,
      ),
    [
      capabilities,
      externalQuotesUnreadCount,
      mailboxUnreadCount,
      snapshot?.workQueues,
      whatsAppUnreadCount,
    ],
  )

  const financeItems = useMemo(
    () => destinations.filter((d) => d.section === "finance"),
    [destinations],
  )
  const workspaceItems = useMemo(
    () => destinations.filter((d) => d.section === "workspace"),
    [destinations],
  )
  const accountItems = useMemo(
    () => destinations.filter((d) => d.section === "account"),
    [destinations],
  )

  const permissionChips = useMemo(
    () => getPermissionChips(capabilities, locale),
    [capabilities, locale],
  )

  const handlePressItem = (item: TeamMenuDestination) => {
    if (!canStaffAccessDestination(item.key, capabilities)) return
    if (item.key === "staff_requests" && onOpenRequests) {
      onOpenRequests()
      return
    }
    if (item.key === "staff_documents" && onOpenDocuments) {
      onOpenDocuments()
      return
    }
    if (item.key === "staff_customers" && onOpenCustomers) {
      onOpenCustomers()
      return
    }
    if (item.key === "staff_accounting" && onOpenAccounting) {
      onOpenAccounting()
      return
    }
    if (item.key === "staff_whatsapp_inbox" && onOpenWhatsAppInbox) {
      onOpenWhatsAppInbox()
      return
    }
    if (item.key === "staff_mailbox" && onOpenMailbox) {
      onOpenMailbox()
      return
    }
    if (item.key === "staff_external_quotations" && onOpenExternalQuotations) {
      onOpenExternalQuotations()
      return
    }
    if (item.key === "staff_permissions_access" && onOpenPermissionsAccess) {
      onOpenPermissionsAccess()
      return
    }
    if (item.key === "staff_messages") {
      onOpenMessages()
      return
    }
    if (item.key === "settings") {
      onOpenSettings()
      return
    }
    setUpcomingSheet(item)
  }

  const handleSelectBottomTab = (tab: TeamTabKey) => {
    if (tab === "staff_more") return
    if (tab === "staff_home") {
      onOpenOverview()
      return
    }
    const found = destinations.find((d) => d.key === tab)
    if (found) handlePressItem(found)
  }

  const renderSection = (
    titleAr: string,
    titleEn: string,
    items: TeamMenuDestination[],
    accentBorder = false,
  ) => {
    if (items.length === 0) return null
    return (
      <View style={{ gap: 8 }}>
        <AppText
          variant="caption"
          tone="secondary"
          locale={locale}
          resolvedTheme={resolvedTheme}
          align={textAlign}
          style={{ fontWeight: "700", paddingHorizontal: 4 }}
        >
          {ar ? titleAr : titleEn}
        </AppText>
        <View
          style={[
            styles.groupCard,
            {
              backgroundColor: palette.card,
              borderColor: accentBorder ? palette.accent : palette.border,
            },
          ]}
        >
          {items.map((item, idx) => (
            <Pressable
              key={item.key}
              accessibilityRole="button"
              onPress={() => handlePressItem(item)}
              style={[
                styles.menuRow,
                {
                  flexDirection: rowDirection,
                  borderTopWidth: idx === 0 ? 0 : 1,
                  borderTopColor: palette.border,
                },
              ]}
            >
              <View
                style={[
                  styles.menuIconWrap,
                  {
                    backgroundColor:
                      item.key === "staff_accounting"
                        ? palette.accent
                        : item.key === "staff_whatsapp_inbox"
                          ? "rgba(22, 163, 108, 0.16)"
                          : palette.accentSoft,
                  },
                ]}
              >
                <AppIcon
                  name={iconForDestination(item.key)}
                  size={19}
                  color={
                    item.key === "staff_accounting"
                      ? "#ffffff"
                      : item.key === "staff_whatsapp_inbox"
                        ? "#16a36c"
                        : palette.accent
                  }
                />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <AppText
                  variant="bodyStrong"
                  tone="primary"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  align={textAlign}
                >
                  {ar ? item.arTitle : item.enTitle}
                </AppText>
                <AppText
                  variant="caption"
                  tone="secondary"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  align={textAlign}
                  numberOfLines={2}
                >
                  {ar ? item.arSubtitle : item.enSubtitle}
                </AppText>
              </View>
              {typeof item.badgeCount === "number" && item.badgeCount > 0 ? (
                <View style={[styles.countPill, { backgroundColor: palette.accentSoft }]}>
                  <AppText
                    variant="caption"
                    tone="accent"
                    locale="en"
                    resolvedTheme={resolvedTheme}
                    latinDigits
                    style={{ fontWeight: "700" }}
                  >
                    {String(item.badgeCount)}
                  </AppText>
                </View>
              ) : null}
              <AppIcon
                name={rtl ? "chevron-left" : "chevron-right"}
                size={18}
                color={palette.textTertiary}
              />
            </Pressable>
          ))}
        </View>
      </View>
    )
  }

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      {/* Top Bar */}
      <View
        style={[
          styles.header,
          {
            flexDirection: rowDirection,
            borderBottomColor: palette.border,
          },
        ]}
      >
        <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start" }}>
          <AppText variant="h2" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
            {ar ? "المزيد" : "More"}
          </AppText>
          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
            {ar ? "أدوات فريق نايل لينك والصلاحيات" : "NileLink Team Tools & Access"}
          </AppText>
        </View>

        <View style={[styles.headerActions, { flexDirection: rowDirection }]}>
          <Pressable
            accessibilityRole="button"
            onPress={() => onChangeLocale(ar ? "en" : "ar")}
            style={[
              styles.iconButton,
              { backgroundColor: palette.card, borderColor: palette.borderStrong },
            ]}
          >
            <AppText variant="caption" tone="primary" locale="en" resolvedTheme={resolvedTheme}>
              {ar ? "EN" : "AR"}
            </AppText>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => onChangeThemeMode(resolvedTheme === "dark" ? "light" : "dark")}
            style={[
              styles.iconButton,
              { backgroundColor: palette.card, borderColor: palette.borderStrong },
            ]}
          >
            <AppIcon
              name={resolvedTheme === "dark" ? "sun" : "moon"}
              size={18}
              color={palette.textPrimary}
            />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={onOpenNotifications}
            style={[
              styles.iconButton,
              { backgroundColor: palette.card, borderColor: palette.borderStrong },
            ]}
          >
            <AppIcon name="bell" size={18} color={palette.textPrimary} />
          </Pressable>
        </View>
      </View>

      {/* Isolated Web Preview Role Switcher */}
      {Platform.OS === "web" && onChangePreviewRolePreset ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[
            styles.previewRoleStrip,
            { flexDirection: rowDirection },
          ]}
          style={[
            styles.previewRoleBar,
            { backgroundColor: palette.surface, borderBottomColor: palette.border },
          ]}
        >
          {(
            [
              { id: "super_admin", ar: "مدير عام", en: "Super Admin" },
              { id: "docs_staff", ar: "موظف وثائق فقط", en: "Docs Staff Only" },
              { id: "accounts_staff", ar: "موظف حسابات", en: "Accounts Staff" },
              { id: "designer", ar: "مصمم (قراءة فقط)", en: "Designer (RO)" },
            ] as const
          ).map((item) => {
            const selected = previewRolePreset === item.id
            return (
              <Pressable
                key={item.id}
                onPress={() => onChangePreviewRolePreset(item.id)}
                style={[
                  styles.roleChip,
                  {
                    backgroundColor: selected ? palette.accent : palette.card,
                    borderColor: selected ? palette.accent : palette.borderStrong,
                  },
                ]}
              >
                <AppText
                  variant="caption"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  style={{
                    color: selected ? "#ffffff" : palette.textSecondary,
                    fontWeight: selected ? "700" : "500",
                  }}
                >
                  {ar ? item.ar : item.en}
                </AppText>
              </Pressable>
            )
          })}
        </ScrollView>
      ) : null}

      {forbidden ? (
        <View style={styles.stateWrap}>
          <ErrorStateView
            title={ar ? "غير مصرح بالوصول" : "Access Restricted"}
            description={
              ar
                ? "قائمة فريق نايل لينك متاحة للموظفين المصرّح لهم فقط."
                : "The NileLink Team menu is restricted to authorized staff only."
            }
            retryLabel={ar ? "العودة" : "Go Back"}
            onRetry={() => onUnauthorizedAccess?.()}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void refreshLivePermissions()}
              tintColor={palette.accent}
            />
          }
        >
          {/* Obsidian Staff Identity Card */}
          <View style={[styles.profileHero, { backgroundColor: heroBg }]}>
            <View style={[styles.profileTopRow, { flexDirection: rowDirection }]}>
              <View style={[styles.heroAvatar, { backgroundColor: palette.accent }]}>
                <AppText
                  variant="title"
                  locale="en"
                  resolvedTheme="dark"
                  style={{ color: "#ffffff", fontWeight: "700" }}
                >
                  {getInitials(staffName)}
                </AppText>
              </View>
              <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start", gap: 2 }}>
                <AppText variant="title" locale={locale} resolvedTheme="dark" style={{ color: heroText }}>
                  {staffName}
                </AppText>
                <AppText variant="caption" locale="en" resolvedTheme="dark" style={{ color: heroMuted }}>
                  {staffEmail}
                </AppText>
              </View>
            </View>

            {/* Live Server Permission Chips */}
            <View style={[styles.chipsRow, { flexDirection: rowDirection }]}>
              {permissionChips.map((chip) => (
                <StatusBadge
                  key={chip.id}
                  label={chip.label}
                  tone={chip.tone}
                  locale={locale}
                  resolvedTheme="dark"
                />
              ))}
            </View>
          </View>

          {/* Finance / Accounting Section — Strictly visible ONLY when canAccessAccounts === true! */}
          {renderSection(
            "الحسابات والخزينة",
            "ACCOUNTING & FINANCE",
            financeItems,
            true,
          )}

          {/* Workspace Modules Section */}
          {renderSection(
            "أقسام العمل المصرّح بها",
            "AUTHORIZED WORKSPACE",
            workspaceItems,
          )}

          {/* Communication & Account Preferences */}
          {renderSection(
            "التواصل والإعدادات",
            "COMMUNICATION & PREFERENCES",
            accountItems,
          )}

          {/* Sign Out Card */}
          <Pressable
            accessibilityRole="button"
            onPress={onSignOut}
            style={[
              styles.signOutBtn,
              {
                flexDirection: rowDirection,
                backgroundColor: palette.card,
                borderColor: palette.danger,
              },
            ]}
          >
            <AppIcon name="log-out" size={19} color={palette.danger} />
            <AppText
              variant="bodyStrong"
              locale={locale}
              resolvedTheme={resolvedTheme}
              style={{ color: palette.danger }}
            >
              {ar ? "تسجيل الخروج" : "Sign Out"}
            </AppText>
          </Pressable>
        </ScrollView>
      )}

      <TeamBottomNav
        activeTab="staff_more"
        capabilities={capabilities}
        locale={locale}
        resolvedTheme={resolvedTheme}
        pendingDocsBadge={snapshot?.workQueues.documents?.pendingReviewDocs ?? null}
        pendingRequestsBadge={snapshot?.workQueues.requests?.pendingServiceRequests ?? null}
        whatsAppUnreadBadge={whatsAppUnreadCount}
        onSelectTab={handleSelectBottomTab}
      />

      <BottomSheet
        visible={upcomingSheet !== null}
        title={upcomingSheet ? (ar ? upcomingSheet.arTitle : upcomingSheet.enTitle) : ""}
        onClose={() => setUpcomingSheet(null)}
        locale={locale}
        resolvedTheme={resolvedTheme}
      >
        {upcomingSheet ? (
          <View style={{ gap: 14 }}>
            <AppText
              variant="body"
              tone="secondary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              align={textAlign}
            >
              {ar ? upcomingSheet.arSubtitle : upcomingSheet.enSubtitle}
            </AppText>
            <AppText
              variant="caption"
              tone="tertiary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              align={textAlign}
            >
              {upcomingSheet.key === "staff_accounting"
                ? ar
                  ? "صلاحية الحسابات مفعّلة لحسابك — سيتم استكمال شاشات الحسابات الأربعة التفصيلية ضمن MOB-042."
                  : "Accounting access is verified for your role — full Accounting modules follow in MOB-042."
                : ar
                  ? "هذه الوجهة مصرّح بها لحسابك وسيتم فتح شاشتها التفصيلية في المهمة المخصصة التالية."
                  : "This destination is authorized for your role and its detailed screen follows in the upcoming task."}
            </AppText>
            <Pressable
              accessibilityRole="button"
              onPress={() => setUpcomingSheet(null)}
              style={[styles.modalCloseBtn, { backgroundColor: palette.accent }]}
            >
              <AppText variant="bodyStrong" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff" }}>
                {ar ? "إغلاق" : "Close"}
              </AppText>
            </Pressable>
          </View>
        ) : null}
      </BottomSheet>
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 10,
  },
  headerActions: {
    alignItems: "center",
    gap: 8,
  },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  previewRoleBar: {
    maxHeight: 46,
    borderBottomWidth: 1,
  },
  previewRoleStrip: {
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 8,
    gap: 8,
    alignItems: "center",
  },
  roleChip: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  stateWrap: {
    flex: 1,
    justifyContent: "center",
    padding: LAYOUT.screenPadding,
  },
  scrollContent: {
    padding: LAYOUT.screenPadding,
    gap: 18,
    paddingBottom: 28,
  },
  profileHero: {
    borderRadius: RADIUS.xl,
    padding: 18,
    gap: 14,
  },
  profileTopRow: {
    alignItems: "center",
    gap: 12,
  },
  heroAvatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: "center",
    justifyContent: "center",
  },
  chipsRow: {
    flexWrap: "wrap",
    gap: 8,
  },
  groupCard: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    overflow: "hidden",
  },
  menuRow: {
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  menuIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  countPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
  },
  signOutBtn: {
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
  },
  modalCloseBtn: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    borderRadius: RADIUS.pill,
  },
})
