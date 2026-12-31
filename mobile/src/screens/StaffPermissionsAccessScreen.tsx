/**
 * MOB-043 — Staff Permissions, Read/Reply Access Matrix & Mobile Session/Origin Compatibility Screen.
 *
 * Strictly aligned with NileLink Figma visual identity (`#fbf9f5` / `#0d0c0b` canvas,
 * `#161616` / `#1e1c1a` obsidian hero, `#a4492a` terracotta accent, Lucide icons, RTL/LTR):
 * - Fetches live `/api/auth/me` plus read-only capability probes (`/api/admin/whatsapp/conversations?summary=1`,
 *   `/api/admin/mailbox?action=status`, `/api/admin/external-quotations?count=1`) — NEVER sends real messages
 *   to customers and NEVER modifies OTP settings or server permissions.
 * - Strictly isolates accounts: non-staff / customer / sub-account sessions see a 403 Access Restricted view
 *   with ZERO staff data rendered.
 * - Surfaces exact Read vs Reply status per v1.0 module and documents native Mobile Origin compatibility
 *   while preserving Web Same-Origin CSRF protection.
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
import {
  ErrorStateView,
  LoadingSkeletonState,
} from "../components/states/SharedStates"
import { BottomSheet, StateBanner, StatusBadge } from "../components/ui"
import { AppIcon, type AppIconName } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import {
  createIsolatedWebPreviewAccessMatrix,
  getAccessReasonLabel,
  resolveTeamAccessMatrix,
  type EndpointCompatibilityCheck,
  type LiveChannelAccessContext,
  type ModulePermissionDecision,
  type PermissionsPreviewRolePreset,
  type TeamAccessMatrixSnapshot,
  type TeamModuleKey,
} from "../staff/teamPermissionsCore"
import {
  resolveStaffCapabilities,
  type StaffCapabilities,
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

export interface StaffPermissionsAccessScreenProps {
  apiClient: NileLinkMobileApiClient
  session: SessionBootstrapSnapshot
  initialPreviewRole?: PermissionsPreviewRolePreset
  whatsAppUnreadBadge?: number | null
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onBack: () => void
  onSelectBottomTab: (tab: TeamTabKey) => void
  onOpenSubAccountsPreview?: () => void
  onSessionExpired?: () => void
  onUnauthorizedAccess?: () => void
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return "NL"
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase()
}

function iconForModule(key: TeamModuleKey): AppIconName {
  switch (key) {
    case "whatsapp_inbox":
      return "whatsapp"
    case "employee_mailbox":
      return "message-square"
    case "external_quotations":
      return "quotes"
    case "accounting":
      return "wallet"
    case "service_requests":
      return "send"
    case "document_review":
      return "legal-documents"
    case "customers_directory":
      return "users"
    case "staff_management":
      return "shield-check"
  }
}

function categoryBadgeText(cat: TeamAccessMatrixSnapshot["staffCategory"], locale: AppLocale): string {
  const ar = locale === "ar"
  if (cat === "admin") return ar ? "مدير عام" : "Super Admin"
  if (cat === "accounts") return ar ? "فريق الحسابات" : "Accounts Team"
  if (cat === "designer") return ar ? "مصمم · قراءة فقط" : "Designer · Read-Only"
  return ar ? "فريق العمليات" : "Operations Team"
}

const PREVIEW_ROLE_OPTIONS: readonly {
  id: PermissionsPreviewRolePreset
  ar: string
  en: string
}[] = [
  { id: "super_admin", ar: "مدير عام", en: "Super Admin" },
  { id: "ops_wa_agent", ar: "عمليات + واتساب", en: "Ops + WA" },
  { id: "accounts_staff", ar: "حسابات", en: "Accounts" },
  { id: "external_quotes_staff", ar: "عروض خارجية", en: "Ext. Quotes" },
  { id: "designer_ro", ar: "مصمم (قراءة فقط)", en: "Designer RO" },
  { id: "customer_sub", ar: "عميل فرعي (403)", en: "Sub-Account (403)" },
]

export function StaffPermissionsAccessScreen({
  apiClient,
  session,
  initialPreviewRole = "ops_wa_agent",
  whatsAppUnreadBadge = null,
  locale,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onBack,
  onSelectBottomTab,
  onOpenSubAccountsPreview,
  onSessionExpired,
  onUnauthorizedAccess,
}: StaffPermissionsAccessScreenProps) {
  const palette = getPalette(resolvedTheme)
  const heroBg = resolvedTheme === "dark" ? "#1e1c1a" : "#161616"
  const heroText = "#f2eee6"
  const heroMuted = "#b8b0a4"
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"
  const ar = locale === "ar"

  const [previewRole, setPreviewRole] = useState<PermissionsPreviewRolePreset>(initialPreviewRole)
  const [matrix, setMatrix] = useState<TeamAccessMatrixSnapshot | null>(() =>
    Platform.OS === "web"
      ? createIsolatedWebPreviewAccessMatrix(initialPreviewRole, locale).matrix
      : null,
  )
  const [probes, setProbes] = useState<EndpointCompatibilityCheck[]>(() =>
    Platform.OS === "web"
      ? createIsolatedWebPreviewAccessMatrix(initialPreviewRole, locale).probes
      : [],
  )
  const [loading, setLoading] = useState<boolean>(Platform.OS !== "web")
  const [refreshing, setRefreshing] = useState<boolean>(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [forbidden, setForbidden] = useState<boolean>(
    Platform.OS === "web" ? initialPreviewRole === "customer_sub" : !isStaffRole(session.role),
  )
  const [selectedModule, setSelectedModule] = useState<ModulePermissionDecision | null>(null)

  useEffect(() => {
    if (Platform.OS === "web") {
      const next = createIsolatedWebPreviewAccessMatrix(previewRole, locale)
      setMatrix(next.matrix)
      setProbes(next.probes)
      setForbidden(previewRole === "customer_sub")
      setLoadError(null)
      setLoading(false)
    }
  }, [locale, previewRole])

  const loadLiveAccess = useCallback(
    async (opts: { isRefresh?: boolean } = {}) => {
      if (Platform.OS === "web") {
        if (opts.isRefresh) setRefreshing(true)
        await new Promise((r) => setTimeout(r, 120))
        const next = createIsolatedWebPreviewAccessMatrix(previewRole, locale)
        setMatrix(next.matrix)
        setProbes(next.probes)
        setForbidden(previewRole === "customer_sub")
        setRefreshing(false)
        setLoading(false)
        return
      }

      if (opts.isRefresh) setRefreshing(true)
      else setLoading(true)
      setLoadError(null)

      try {
        const me = await apiClient.getAuthMe()
        if (!me.authenticated || !me.user) {
          onSessionExpired?.()
          setLoadError(ar ? "انتهت الجلسة — يرجى تسجيل الدخول مجددًا." : "Session expired — please sign in again.")
          return
        }

        if (!isStaffRole(me.user.role)) {
          setForbidden(true)
          setMatrix(null)
          setProbes([])
          onUnauthorizedAccess?.()
          return
        }

        const liveChecks: EndpointCompatibilityCheck[] = [
          {
            id: "me",
            endpoint: "/api/auth/me",
            method: "GET",
            arLabel: "جلسة الحساب والصلاحيات الحية",
            enLabel: "Live Session & Permissions (/api/auth/me)",
            requiresOriginHeader: false,
            status: "accessible",
            httpStatus: 200,
            detailAr: "جلسة موثّقة وصلاحيات فعلية محمّلة من الخادم",
            detailEn: "Authenticated session and live permissions loaded",
          },
        ]

        const channels: LiveChannelAccessContext = {}

        // Read-only WhatsApp summary probe (zero side effects)
        try {
          const wa = await apiClient.getWhatsAppInboxSummary()
          channels.whatsappConnected = Boolean(wa.connected)
          channels.whatsappHasMembership = true
          channels.whatsappUnread = typeof wa.unread === "number" ? wa.unread : 0
          liveChecks.push({
            id: "wa",
            endpoint: "/api/admin/whatsapp/conversations?summary=1",
            method: "GET",
            arLabel: "صندوق واتساب الشركة",
            enLabel: "Company WhatsApp Summary",
            requiresOriginHeader: false,
            status: "accessible",
            httpStatus: 200,
            detailAr: `مصرّح بالوصول · غير مقروء: ${channels.whatsappUnread}`,
            detailEn: `Authorized · Unread: ${channels.whatsappUnread}`,
          })
        } catch (err) {
          const status = err instanceof NileLinkApiError ? (err.httpStatus ?? null) : null
          channels.whatsappHasMembership = false
          liveChecks.push({
            id: "wa",
            endpoint: "/api/admin/whatsapp/conversations?summary=1",
            method: "GET",
            arLabel: "صندوق واتساب الشركة",
            enLabel: "Company WhatsApp Summary",
            requiresOriginHeader: false,
            status: status === 403 || status === 404 ? "forbidden_for_role" : "error",
            httpStatus: status,
            detailAr:
              status === 403 || status === 404
                ? "محجوب لهذا الحساب (لا توجد عضوية واتساب أو المسار غير متاح للدور)"
                : "تعذر فحص حالة صندوق واتساب حاليًا",
            detailEn:
              status === 403 || status === 404
                ? "Restricted for this account (no WhatsApp membership or route unavailable)"
                : "Could not reach WhatsApp summary endpoint right now",
          })
        }

        // Read-only Mailbox status probe
        try {
          const mail = await apiClient.getMailboxStatus()
          channels.mailboxAvailable = mail.available !== false
          channels.mailboxConnected = mail.connected === true
          channels.mailboxEmail = typeof mail.email === "string" ? mail.email : null
          channels.mailboxUnread = typeof mail.unread === "number" ? mail.unread : 0
          liveChecks.push({
            id: "mail",
            endpoint: "/api/admin/mailbox?action=status",
            method: "GET",
            arLabel: "صندوق بريد الموظف",
            enLabel: "Employee Mailbox Status",
            requiresOriginHeader: false,
            status: channels.mailboxConnected ? "accessible" : "not_connected",
            httpStatus: 200,
            detailAr: channels.mailboxConnected
              ? `مربوط (${channels.mailboxEmail ?? ""}) · غير مقروء: ${channels.mailboxUnread}`
              : "المسار متاح لكن بريد الموظف غير مربوط بعد",
            detailEn: channels.mailboxConnected
              ? `Connected (${channels.mailboxEmail ?? ""}) · Unread: ${channels.mailboxUnread}`
              : "Endpoint reachable; employee mailbox not connected yet",
          })
        } catch (err) {
          const status = err instanceof NileLinkApiError ? (err.httpStatus ?? null) : null
          liveChecks.push({
            id: "mail",
            endpoint: "/api/admin/mailbox?action=status",
            method: "GET",
            arLabel: "صندوق بريد الموظف",
            enLabel: "Employee Mailbox Status",
            requiresOriginHeader: false,
            status: status === 403 || status === 404 ? "forbidden_for_role" : "error",
            httpStatus: status,
            detailAr:
              status === 403 || status === 404
                ? "غير متاح أو محجوب لهذا الحساب"
                : "تعذر فحص حالة صندوق البريد حاليًا",
            detailEn:
              status === 403 || status === 404
                ? "Unavailable or forbidden for this account"
                : "Could not reach mailbox status endpoint right now",
          })
        }

        // Read-only External Quotations count probe
        try {
          const ext = await apiClient.getExternalQuotationsCount()
          channels.externalQuotesEndpointAllowed = true
          channels.externalQuotesUnread = typeof ext.unread === "number" ? ext.unread : 0
          liveChecks.push({
            id: "ext_quotes",
            endpoint: "/api/admin/external-quotations?count=1",
            method: "GET",
            arLabel: "عروض الأسعار الخارجية",
            enLabel: "External Quotations Count",
            requiresOriginHeader: false,
            status: "accessible",
            httpStatus: 200,
            detailAr: `مصرّح بالاطلاع والرد · جديدة: ${channels.externalQuotesUnread}`,
            detailEn: `Authorized to read & reply · Unseen: ${channels.externalQuotesUnread}`,
          })
        } catch (err) {
          const status = err instanceof NileLinkApiError ? (err.httpStatus ?? null) : null
          channels.externalQuotesEndpointAllowed = false
          liveChecks.push({
            id: "ext_quotes",
            endpoint: "/api/admin/external-quotations?count=1",
            method: "GET",
            arLabel: "عروض الأسعار الخارجية",
            enLabel: "External Quotations Count",
            requiresOriginHeader: false,
            status: status === 403 || status === 404 ? "forbidden_for_role" : "error",
            httpStatus: status,
            detailAr:
              status === 403 || status === 404
                ? "محجوب (403) — الحساب لا يملك صلاحية الرد على العروض الخارجية"
                : "تعذر فحص عداد العروض الخارجية حاليًا",
            detailEn:
              status === 403 || status === 404
                ? "Blocked (403) — account lacks canReplyExternalQuotes permission"
                : "Could not reach external quotations count endpoint",
          })
        }

        const fullName = `${me.user.firstName ?? ""} ${me.user.lastName ?? ""}`.trim() || me.user.email
        const built = resolveTeamAccessMatrix({
          userId: me.user.id,
          fullName,
          email: me.user.email,
          role: me.user.role,
          status: me.user.status ?? "active",
          isSubAccount: me.user.isSubAccount,
          verifiedByCompany: me.user.verifiedByCompany,
          rawPermissions: me.user.staffPermissions ?? null,
          channels,
          isNativeClient: true,
        })

        setMatrix(built)
        setProbes(liveChecks)
        setForbidden(false)
      } catch (err) {
        if (err instanceof NileLinkApiError && err.code === "session_expired") {
          onSessionExpired?.()
          setLoadError(ar ? "انتهت الجلسة — يرجى تسجيل الدخول مجددًا." : "Session expired — please sign in again.")
        } else {
          setLoadError(
            ar
              ? "تعذر التحقق من صلاحيات الحساب حاليًا. تحقق من الاتصال وأعد المحاولة."
              : "Could not verify live permissions right now. Check connection and retry.",
          )
        }
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [apiClient, ar, locale, onSessionExpired, onUnauthorizedAccess, previewRole],
  )

  useEffect(() => {
    if (Platform.OS !== "web") {
      void loadLiveAccess()
    }
  }, [loadLiveAccess])

  const capabilities: StaffCapabilities = useMemo(
    () =>
      resolveStaffCapabilities({
        role: matrix?.role ?? session.role,
        rawPermissions: matrix
          ? (matrix.sanitizedPermissions as unknown as Record<string, unknown>)
          : null,
      }),
    [matrix, session.role],
  )

  const summaryCounts = useMemo(() => {
    if (!matrix) return { readable: 0, replyable: 0, restricted: 0 }
    const readable = matrix.modules.filter((m) => m.canRead).length
    const replyable = matrix.modules.filter((m) => m.canReply).length
    const restricted = matrix.modules.filter((m) => !m.canRead).length
    return { readable, replyable, restricted }
  }, [matrix])

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      {/* Top Bar */}
      <View
        style={[
          styles.header,
          { flexDirection: rowDirection, borderBottomColor: palette.border },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          onPress={onBack}
          style={[
            styles.iconBtn,
            { backgroundColor: palette.card, borderColor: palette.borderStrong },
          ]}
        >
          <AppIcon
            name={rtl ? "arrow-right" : "arrow-left"}
            size={18}
            color={palette.textPrimary}
          />
        </Pressable>

        <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start" }}>
          <AppText variant="h2" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
            {ar ? "الصلاحيات وحالة الربط" : "Permissions & Access"}
          </AppText>
          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
            {ar ? "جلسة الموبايل · القراءة والرد · حماية Origin" : "Mobile session · Read/Reply · Origin guard"}
          </AppText>
        </View>

        <View style={[styles.headerActions, { flexDirection: rowDirection }]}>
          <Pressable
            accessibilityRole="button"
            onPress={() => onChangeLocale(ar ? "en" : "ar")}
            style={[
              styles.iconBtn,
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
              styles.iconBtn,
              { backgroundColor: palette.card, borderColor: palette.borderStrong },
            ]}
          >
            <AppIcon
              name={resolvedTheme === "dark" ? "sun" : "moon"}
              size={18}
              color={palette.textPrimary}
            />
          </Pressable>
        </View>
      </View>

      {/* Isolated Web Preview Role Switcher */}
      {Platform.OS === "web" ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[
            styles.roleStripContent,
            { flexDirection: rowDirection },
          ]}
          style={[
            styles.roleStrip,
            { backgroundColor: palette.surface, borderBottomColor: palette.border },
          ]}
        >
          {PREVIEW_ROLE_OPTIONS.map((item) => {
            const active = previewRole === item.id
            return (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                onPress={() => setPreviewRole(item.id)}
                style={[
                  styles.roleChip,
                  {
                    backgroundColor: active ? palette.accent : palette.card,
                    borderColor: active ? palette.accent : palette.borderStrong,
                  },
                ]}
              >
                <AppText
                  variant="caption"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  style={{
                    color: active ? "#ffffff" : palette.textSecondary,
                    fontWeight: active ? "700" : "500",
                  }}
                >
                  {ar ? item.ar : item.en}
                </AppText>
              </Pressable>
            )
          })}
        </ScrollView>
      ) : null}

      {/* Main Content */}
      {loading ? (
        <View style={styles.stateWrap}>
          <LoadingSkeletonState resolvedTheme={resolvedTheme} variant="list" rows={5} />
        </View>
      ) : forbidden ? (
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <ErrorStateView
            title={ar ? "غير مصرح بالوصول — عزل الحسابات مفعّل" : "Access Restricted — Account Isolation Active"}
            description={
              ar
                ? "هذا الحساب (حساب عميل / حساب فرعي) معزول تمامًا عن صلاحيات فريق نايل لينك وصناديق واتساب والبريد والعروض الخارجية، ولا يمكنه رؤية أي بيانات لحساب آخر."
                : "This customer or sub-account session is strictly isolated from NileLink staff permissions, Company WhatsApp, Employee Mailbox, and External Quotations — zero cross-account data is exposed."
            }
            retryLabel={ar ? "العودة" : "Go Back"}
            onRetry={onBack}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
          {Platform.OS === "web" && onOpenSubAccountsPreview ? (
            <Pressable
              accessibilityRole="button"
              onPress={onOpenSubAccountsPreview}
              style={[styles.secondaryCta, { backgroundColor: palette.card, borderColor: palette.accent }]}
            >
              <AppIcon name="users" size={18} color={palette.accent} />
              <AppText variant="bodyStrong" tone="accent" locale={locale} resolvedTheme={resolvedTheme}>
                {ar ? "معاينة شاشة الحسابات الفرعية للشركة" : "Preview Company Sub-Accounts Screen"}
              </AppText>
            </Pressable>
          ) : null}
        </ScrollView>
      ) : loadError || !matrix ? (
        <View style={styles.stateWrap}>
          <ErrorStateView
            title={ar ? "تعذر تحميل الصلاحيات" : "Could Not Load Permissions"}
            description={
              loadError ||
              (ar ? "تحقق من اتصال الإنترنت وأعد المحاولة." : "Check your internet connection and retry.")
            }
            retryLabel={ar ? "إعادة المحاولة" : "Retry"}
            onRetry={() => void loadLiveAccess()}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadLiveAccess({ isRefresh: true })}
              tintColor={palette.accent}
            />
          }
        >
          {/* Obsidian Identity & Session Security Hero */}
          <View style={[styles.heroCard, { backgroundColor: heroBg }]}>
            <View style={[styles.heroTopRow, { flexDirection: rowDirection }]}>
              <View style={[styles.heroAvatar, { backgroundColor: palette.accent }]}>
                <AppText
                  variant="title"
                  locale="en"
                  resolvedTheme="dark"
                  style={{ color: "#ffffff", fontWeight: "700" }}
                >
                  {getInitials(matrix.fullName)}
                </AppText>
              </View>
              <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start", gap: 3 }}>
                <AppText variant="title" locale={locale} resolvedTheme="dark" style={{ color: heroText }}>
                  {matrix.fullName}
                </AppText>
                <AppText variant="caption" locale="en" resolvedTheme="dark" style={{ color: heroMuted }}>
                  {matrix.email}
                </AppText>
              </View>
            </View>

            <View style={[styles.badgesRow, { flexDirection: rowDirection }]}>
              <StatusBadge
                label={categoryBadgeText(matrix.staffCategory, locale)}
                tone={matrix.readOnly ? "warning" : "positive"}
                locale={locale}
                resolvedTheme="dark"
              />
              <StatusBadge
                label={
                  matrix.originPolicyMode === "native_approved_origin"
                    ? ar
                      ? "Origin للموبايل مفعّل"
                      : "Native Origin Ready"
                    : ar
                      ? "فحص Origin للويب محفوظ"
                      : "Web Origin Guard Preserved"
                }
                tone="info"
                locale={locale}
                resolvedTheme="dark"
              />
            </View>

            {/* 3 KPI Counters (Latin Digits) */}
            <View style={[styles.kpiRow, { flexDirection: rowDirection }]}>
              <View style={styles.kpiBox}>
                <AppText variant="h2" locale="en" resolvedTheme="dark" latinDigits style={{ color: "#ffffff" }}>
                  {String(summaryCounts.readable)}
                </AppText>
                <AppText variant="caption" locale={locale} resolvedTheme="dark" style={{ color: heroMuted }}>
                  {ar ? "أقسام للقراءة" : "Readable"}
                </AppText>
              </View>
              <View style={styles.kpiDivider} />
              <View style={styles.kpiBox}>
                <AppText variant="h2" locale="en" resolvedTheme="dark" latinDigits style={{ color: "#d6815e" }}>
                  {String(summaryCounts.replyable)}
                </AppText>
                <AppText variant="caption" locale={locale} resolvedTheme="dark" style={{ color: heroMuted }}>
                  {ar ? "مسموح بالرد" : "Can Reply"}
                </AppText>
              </View>
              <View style={styles.kpiDivider} />
              <View style={styles.kpiBox}>
                <AppText variant="h2" locale="en" resolvedTheme="dark" latinDigits style={{ color: heroMuted }}>
                  {String(summaryCounts.restricted)}
                </AppText>
                <AppText variant="caption" locale={locale} resolvedTheme="dark" style={{ color: heroMuted }}>
                  {ar ? "معزول / محجوب" : "Isolated"}
                </AppText>
              </View>
            </View>
          </View>

          {/* Safety Confirmation Banner (OTP & Permissions Untouched) */}
          <StateBanner
            tone="info"
            message={
              ar
                ? "تم التحقق من الجلسة والصلاحيات من الخادم فقط — لا يتم تعديل أكواد OTP أو صلاحيات الحسابات أو إرسال أي رسائل حقيقية للعملاء."
                : "Session and permissions are verified read-only from the server — OTP settings, account roles, and live customer messaging are never modified."
            }
            locale={locale}
            resolvedTheme={resolvedTheme}
          />

          {/* Section 1: Read vs Reply Permission Matrix (v1.0 Modules) */}
          <View style={{ gap: 8 }}>
            <AppText
              variant="caption"
              tone="secondary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              align={textAlign}
              style={styles.sectionLabel}
            >
              {ar ? "مصفوفة القراءة والرد لكل قسم (v1.0)" : "PER-MODULE READ VS REPLY MATRIX (V1.0)"}
            </AppText>

            <View
              style={[
                styles.cardGroup,
                { backgroundColor: palette.card, borderColor: palette.border },
              ]}
            >
              {matrix.modules.map((mod, idx) => (
                <Pressable
                  key={mod.moduleKey}
                  accessibilityRole="button"
                  onPress={() => setSelectedModule(mod)}
                  style={[
                    styles.moduleRow,
                    {
                      flexDirection: rowDirection,
                      borderTopWidth: idx === 0 ? 0 : 1,
                      borderTopColor: palette.border,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.moduleIcon,
                      {
                        backgroundColor: mod.canRead ? palette.accentSoft : palette.surface,
                      },
                    ]}
                  >
                    <AppIcon
                      name={iconForModule(mod.moduleKey)}
                      size={18}
                      color={mod.canRead ? palette.accent : palette.textTertiary}
                    />
                  </View>

                  <View style={{ flex: 1, gap: 4 }}>
                    <View
                      style={[
                        styles.moduleTitleRow,
                        { flexDirection: rowDirection },
                      ]}
                    >
                      <AppText
                        variant="bodyStrong"
                        tone={mod.canRead ? "primary" : "tertiary"}
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                        align={textAlign}
                        style={{ flex: 1 }}
                      >
                        {ar ? mod.arTitle : mod.enTitle}
                      </AppText>
                      {typeof mod.badgeCount === "number" && mod.badgeCount > 0 ? (
                        <View style={[styles.countPill, { backgroundColor: palette.accentSoft }]}>
                          <AppText
                            variant="caption"
                            tone="accent"
                            locale="en"
                            resolvedTheme={resolvedTheme}
                            latinDigits
                            style={{ fontWeight: "700" }}
                          >
                            {String(mod.badgeCount)}
                          </AppText>
                        </View>
                      ) : null}
                    </View>

                    <AppText
                      variant="caption"
                      tone="secondary"
                      locale={locale}
                      resolvedTheme={resolvedTheme}
                      align={textAlign}
                      numberOfLines={2}
                    >
                      {ar ? mod.arSummary : mod.enSummary}
                    </AppText>

                    <View style={[styles.permPillsRow, { flexDirection: rowDirection }]}>
                      <StatusBadge
                        label={
                          mod.canRead
                            ? ar
                              ? "قراءة: متاحة"
                              : "Read: Allowed"
                            : ar
                              ? "قراءة: محجوبة"
                              : "Read: Hidden"
                        }
                        tone={mod.canRead ? "positive" : "neutral"}
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                      />
                      <StatusBadge
                        label={
                          mod.canReply
                            ? ar
                              ? "رد / تنفيذ: مسموح"
                              : "Reply: Allowed"
                            : mod.canRead && matrix.readOnly
                              ? ar
                                ? "قراءة فقط"
                                : "Read-Only"
                              : ar
                                ? "رد: ممنوع"
                                : "Reply: Blocked"
                        }
                        tone={mod.canReply ? "info" : mod.canRead ? "warning" : "danger"}
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                      />
                    </View>
                  </View>

                  <AppIcon
                    name={rtl ? "chevron-left" : "chevron-right"}
                    size={16}
                    color={palette.textTertiary}
                  />
                </Pressable>
              ))}
            </View>
          </View>

          {/* Section 2: Website v1.0 API & Origin Compatibility Probes */}
          <View style={{ gap: 8 }}>
            <AppText
              variant="caption"
              tone="secondary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              align={textAlign}
              style={styles.sectionLabel}
            >
              {ar ? "توافق واجهات الموقع وفحص المصدر (Origin)" : "WEBSITE V1.0 API & ORIGIN COMPATIBILITY"}
            </AppText>

            <View
              style={[
                styles.cardGroup,
                { backgroundColor: palette.card, borderColor: palette.border },
              ]}
            >
              {probes.map((probe, idx) => (
                <View
                  key={probe.id}
                  style={[
                    styles.probeRow,
                    {
                      borderTopWidth: idx === 0 ? 0 : 1,
                      borderTopColor: palette.border,
                    },
                  ]}
                >
                  <View style={[styles.probeTopRow, { flexDirection: rowDirection }]}>
                    <AppText
                      variant="bodyStrong"
                      tone="primary"
                      locale={locale}
                      resolvedTheme={resolvedTheme}
                      align={textAlign}
                      style={{ flex: 1 }}
                    >
                      {ar ? probe.arLabel : probe.enLabel}
                    </AppText>
                    <StatusBadge
                      label={
                        probe.status === "accessible"
                          ? `${probe.method} ${probe.httpStatus ?? 200}`
                          : probe.status === "not_connected"
                            ? ar
                              ? "غير مربوط"
                              : "Unlinked"
                            : probe.status === "forbidden_for_role"
                              ? `${probe.httpStatus ?? 403}`
                              : ar
                                ? "خطأ اتصال"
                                : "Error"
                      }
                      tone={
                        probe.status === "accessible"
                          ? "positive"
                          : probe.status === "not_connected"
                            ? "warning"
                            : "danger"
                      }
                      locale="en"
                      resolvedTheme={resolvedTheme}
                    />
                  </View>

                  <AppText
                    variant="caption"
                    tone="tertiary"
                    locale="en"
                    resolvedTheme={resolvedTheme}
                    latinDigits
                    align={textAlign}
                  >
                    {`${probe.method} ${probe.endpoint}${probe.requiresOriginHeader ? " · Origin verified" : ""}`}
                  </AppText>

                  <AppText
                    variant="caption"
                    tone="secondary"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    align={textAlign}
                  >
                    {ar ? probe.detailAr : probe.detailEn}
                  </AppText>
                </View>
              ))}
            </View>
          </View>

          {/* Company Sub-Accounts Shortcut on Web Preview */}
          {Platform.OS === "web" && onOpenSubAccountsPreview ? (
            <Pressable
              accessibilityRole="button"
              onPress={onOpenSubAccountsPreview}
              style={[
                styles.secondaryCta,
                { backgroundColor: palette.card, borderColor: palette.borderStrong },
              ]}
            >
              <AppIcon name="users" size={18} color={palette.accent} />
              <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                {ar ? "فتح معاينة الحسابات الفرعية للشركة (/api/portal/sub-accounts)" : "Open Company Sub-Accounts Preview"}
              </AppText>
            </Pressable>
          ) : null}
        </ScrollView>
      )}

      <TeamBottomNav
        activeTab="staff_more"
        capabilities={capabilities}
        locale={locale}
        resolvedTheme={resolvedTheme}
        whatsAppUnreadBadge={whatsAppUnreadBadge}
        onSelectTab={onSelectBottomTab}
      />

      {/* Module Rule Details Bottom Sheet */}
      <BottomSheet
        visible={selectedModule !== null}
        title={selectedModule ? (ar ? selectedModule.arTitle : selectedModule.enTitle) : ""}
        onClose={() => setSelectedModule(null)}
        locale={locale}
        resolvedTheme={resolvedTheme}
      >
        {selectedModule ? (
          <View style={{ gap: 12 }}>
            <AppText
              variant="body"
              tone="secondary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              align={textAlign}
            >
              {ar ? selectedModule.arSummary : selectedModule.enSummary}
            </AppText>

            <View style={[styles.detailCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
              <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                {ar ? "مسار الواجهة البرمجية (API)" : "API Endpoint"}
              </AppText>
              <AppText variant="bodyStrong" tone="primary" locale="en" resolvedTheme={resolvedTheme} align={textAlign}>
                {selectedModule.endpointPath}
              </AppText>
            </View>

            <View style={[styles.detailCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
              <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                {ar ? "حالة القراءة والسبب" : "Read Status & Server Rule"}
              </AppText>
              <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                {getAccessReasonLabel(selectedModule.readReason, locale)}
              </AppText>
            </View>

            <View style={[styles.detailCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
              <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                {ar ? "حالة الرد / التنفيذ والسبب" : "Reply / Write Status & Rule"}
              </AppText>
              <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                {getAccessReasonLabel(selectedModule.replyReason, locale)}
              </AppText>
            </View>

            {selectedModule.requiresOriginOnWrite ? (
              <StateBanner
                tone="info"
                message={
                  ar
                    ? "تتطلب عمليات POST/PATCH على هذا المسار تطابق ترويسة Origin — تطبيق الموبايل يرسلها تلقائيًا على Android/iOS للنطاق المعتمد فقط دون تعطيل فحص الويب."
                    : "Write requests (POST/PATCH) require matching Origin header — native iOS/Android automatically sends the approved Origin while preserving Web CSRF."
                }
                locale={locale}
                resolvedTheme={resolvedTheme}
              />
            ) : null}

            <Pressable
              accessibilityRole="button"
              onPress={() => setSelectedModule(null)}
              style={[styles.closeSheetBtn, { backgroundColor: palette.accent }]}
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
  root: { flex: 1 },
  header: {
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 10,
  },
  headerActions: { alignItems: "center", gap: 8 },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  roleStrip: { flexGrow: 0, minHeight: 50, maxHeight: 56, borderBottomWidth: 1 },
  roleStripContent: {
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 10,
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
    padding: LAYOUT.screenPadding,
    justifyContent: "center",
  },
  scrollContent: {
    padding: LAYOUT.screenPadding,
    gap: 16,
    paddingBottom: 32,
  },
  heroCard: {
    borderRadius: 20,
    padding: 18,
    gap: 14,
  },
  heroTopRow: { alignItems: "center", gap: 12 },
  heroAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  badgesRow: { flexWrap: "wrap", gap: 8 },
  kpiRow: {
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.12)",
  },
  kpiBox: { flex: 1, alignItems: "center", gap: 2 },
  kpiDivider: { width: 1, height: 28, backgroundColor: "rgba(255,255,255,0.12)" },
  sectionLabel: { fontWeight: "700", paddingHorizontal: 4 },
  cardGroup: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: "hidden",
  },
  moduleRow: {
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 12,
  },
  moduleIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  moduleTitleRow: { alignItems: "center", gap: 8 },
  countPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
  },
  permPillsRow: { flexWrap: "wrap", gap: 6, marginTop: 2 },
  probeRow: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 4,
  },
  probeTopRow: { alignItems: "center", gap: 8 },
  secondaryCta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderRadius: 14,
    borderWidth: 1,
  },
  detailCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
  closeSheetBtn: {
    height: 46,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
})
