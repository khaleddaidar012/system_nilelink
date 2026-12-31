/**
 * MOB-043 — Company Employee Sub-Accounts Management Screen (`/api/portal/sub-accounts`).
 *
 * Strictly enforces `v1.0` sub-account isolation rules:
 * - ONLY the main company account (`isSubAccount !== true`) can view, create, verify,
 *   unverify, activate, or suspend employee sub-accounts for its own `customerId`.
 * - Sub-accounts (`isSubAccount === true`) are strictly blocked with a clear 403 explanation
 *   and ZERO sub-account records loaded or rendered.
 * - Never alters OTP configuration or staff permissions.
 */

import React, { useCallback, useEffect, useState } from "react"
import {
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from "react-native"
import {
  EmptyStateView,
  ErrorStateView,
  LoadingSkeletonState,
} from "../components/states/SharedStates"
import { BottomSheet, StateBanner, StatusBadge } from "../components/ui"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import {
  createIsolatedWebPreviewSubAccounts,
  parseSubAccountsResponse,
  validateCreateSubAccountDraft,
  type CompanySubAccountRecord,
  type CreateSubAccountDraft,
  type SubAccountFieldErrors,
  type SubAccountPreviewSim,
} from "../staff/teamPermissionsCore"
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

export interface CompanySubAccountsScreenProps {
  apiClient: NileLinkMobileApiClient
  companyName?: string | null
  actorIsSubAccount?: boolean
  initialPreviewSim?: SubAccountPreviewSim
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onBack: () => void
  onSessionExpired?: () => void
}

const EMPTY_DRAFT: CreateSubAccountDraft = {
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  jobTitle: "",
  password: "",
  verifyNow: true,
}

export function CompanySubAccountsScreen({
  apiClient,
  companyName: initialCompanyName = null,
  actorIsSubAccount = false,
  initialPreviewSim = "main",
  locale,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onBack,
  onSessionExpired,
}: CompanySubAccountsScreenProps) {
  const palette = getPalette(resolvedTheme)
  const heroBg = resolvedTheme === "dark" ? "#1e1c1a" : "#161616"
  const heroText = "#f2eee6"
  const heroMuted = "#b8b0a4"
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"
  const ar = locale === "ar"

  const [previewSim, setPreviewSim] = useState<SubAccountPreviewSim>(initialPreviewSim)
  const [companyName, setCompanyName] = useState<string>(
    initialCompanyName || (ar ? "شركة الزناتي للاستيراد والتصدير" : "El-Zanaty Import & Export Co."),
  )
  const [items, setItems] = useState<CompanySubAccountRecord[]>(() =>
    Platform.OS === "web"
      ? createIsolatedWebPreviewSubAccounts(initialPreviewSim, locale).subAccounts
      : [],
  )
  const [forbiddenSubAccount, setForbiddenSubAccount] = useState<boolean>(
    Platform.OS === "web" ? initialPreviewSim === "sub_account" : actorIsSubAccount,
  )
  const [loading, setLoading] = useState<boolean>(Platform.OS !== "web" && !actorIsSubAccount)
  const [refreshing, setRefreshing] = useState<boolean>(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ tone: "positive" | "danger"; message: string } | null>(
    null,
  )
  const [busyId, setBusyId] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState<boolean>(false)
  const [draft, setDraft] = useState<CreateSubAccountDraft>(EMPTY_DRAFT)
  const [fieldErrors, setFieldErrors] = useState<SubAccountFieldErrors>({})
  const [submitting, setSubmitting] = useState<boolean>(false)

  useEffect(() => {
    if (Platform.OS === "web") {
      const next = createIsolatedWebPreviewSubAccounts(previewSim, locale)
      setCompanyName(next.companyName)
      setItems(next.subAccounts)
      setForbiddenSubAccount(next.actorIsSubAccount)
      setLoadError(null)
      setLoading(false)
    }
  }, [locale, previewSim])

  const loadSubAccounts = useCallback(
    async (opts: { isRefresh?: boolean } = {}) => {
      if (Platform.OS === "web") {
        if (opts.isRefresh) setRefreshing(true)
        await new Promise((r) => setTimeout(r, 100))
        const next = createIsolatedWebPreviewSubAccounts(previewSim, locale)
        setCompanyName(next.companyName)
        setItems(next.subAccounts)
        setForbiddenSubAccount(next.actorIsSubAccount)
        setRefreshing(false)
        setLoading(false)
        return
      }

      if (actorIsSubAccount) {
        setForbiddenSubAccount(true)
        setItems([])
        setLoading(false)
        return
      }

      if (opts.isRefresh) setRefreshing(true)
      else setLoading(true)
      setLoadError(null)

      try {
        const res = await apiClient.listPortalSubAccounts()
        setItems(parseSubAccountsResponse(res))
        setForbiddenSubAccount(false)
      } catch (err) {
        if (err instanceof NileLinkApiError) {
          if (err.code === "session_expired" || err.httpStatus === 401) {
            onSessionExpired?.()
            return
          }
          if (err.code === "forbidden" || err.httpStatus === 403) {
            setForbiddenSubAccount(true)
            setItems([])
            return
          }
        }
        setLoadError(
          ar
            ? "تعذر تحميل الحسابات الفرعية حاليًا. تحقق من الاتصال وأعد المحاولة."
            : "Could not load sub-accounts right now. Check connection and retry.",
        )
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [actorIsSubAccount, apiClient, ar, locale, onSessionExpired, previewSim],
  )

  useEffect(() => {
    if (Platform.OS !== "web") {
      void loadSubAccounts()
    }
  }, [loadSubAccounts])

  const handleAction = async (
    sub: CompanySubAccountRecord,
    action: "verify" | "unverify" | "activate" | "suspend",
  ) => {
    setBusyId(sub.id)
    setNotice(null)
    try {
      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 150))
        const now = new Date().toISOString()
        setItems((prev) =>
          prev.map((row) => {
            if (row.id !== sub.id) return row
            if (action === "verify") {
              return {
                ...row,
                emailVerified: true,
                verifiedByCompany: true,
                verifiedByCompanyAt: now,
                status: row.status === "pending_verification" ? "active" : row.status,
              }
            }
            if (action === "unverify") {
              return {
                ...row,
                emailVerified: false,
                verifiedByCompany: false,
                verifiedByCompanyAt: null,
                status: "pending_verification",
              }
            }
            if (action === "activate") {
              return {
                ...row,
                status: "active",
                emailVerified: true,
                verifiedByCompany: true,
                verifiedByCompanyAt: row.verifiedByCompanyAt || now,
              }
            }
            return { ...row, status: "suspended" }
          }),
        )
        setNotice({
          tone: "positive",
          message: ar ? "تم تحديث حالة الحساب الفرعي بنجاح." : "Sub-account status updated successfully.",
        })
        return
      }

      const res = await apiClient.updatePortalSubAccount({ subAccountId: sub.id, action })
      const updated = res.subAccount ? parseSubAccountsResponse({ subAccounts: [res.subAccount] })[0] : null
      if (updated) {
        setItems((prev) => prev.map((row) => (row.id === sub.id ? updated : row)))
      } else {
        await loadSubAccounts({ isRefresh: true })
      }
      setNotice({
        tone: "positive",
        message: ar ? "تم تحديث حالة الحساب الفرعي بنجاح." : "Sub-account status updated successfully.",
      })
    } catch (err) {
      setNotice({
        tone: "danger",
        message:
          err instanceof NileLinkApiError && err.serverMessage
            ? err.serverMessage
            : ar
              ? "تعذر تنفيذ الإجراء على الحساب الفرعي."
              : "Could not update the sub-account right now.",
      })
    } finally {
      setBusyId(null)
    }
  }

  const handleCreate = async () => {
    const errors = validateCreateSubAccountDraft(draft, locale)
    setFieldErrors(errors)
    if (Object.keys(errors).length > 0) return

    setSubmitting(true)
    setNotice(null)
    try {
      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 180))
        const now = new Date().toISOString()
        const created: CompanySubAccountRecord = {
          id: `sub_prev_${Date.now()}`,
          firstName: draft.firstName.trim(),
          lastName: draft.lastName.trim(),
          name: `${draft.firstName.trim()} ${draft.lastName.trim()}`,
          email: draft.email.trim().toLowerCase(),
          phone: draft.phone.trim(),
          jobTitle: draft.jobTitle.trim(),
          role: "customer",
          status: draft.verifyNow ? "active" : "pending_verification",
          customerId: "cust_prev_zanaty_01",
          emailVerified: draft.verifyNow,
          verifiedByCompany: draft.verifyNow,
          verifiedByCompanyAt: draft.verifyNow ? now : null,
          parentUserId: "usr_prev_main_01",
          lastLoginAt: null,
          createdAt: now,
        }
        setItems((prev) => [created, ...prev])
        setDraft(EMPTY_DRAFT)
        setFieldErrors({})
        setCreateOpen(false)
        setNotice({
          tone: "positive",
          message: ar ? "تم إنشاء الحساب الفرعي للشركة بنجاح." : "Employee sub-account created successfully.",
        })
        return
      }

      const res = await apiClient.createPortalSubAccount({
        firstName: draft.firstName.trim(),
        lastName: draft.lastName.trim(),
        email: draft.email.trim().toLowerCase(),
        phone: draft.phone.trim(),
        jobTitle: draft.jobTitle.trim(),
        password: draft.password,
        verifyNow: draft.verifyNow,
      })
      const created = res.subAccount ? parseSubAccountsResponse({ subAccounts: [res.subAccount] })[0] : null
      if (created) {
        setItems((prev) => [created, ...prev])
      } else {
        await loadSubAccounts({ isRefresh: true })
      }
      setDraft(EMPTY_DRAFT)
      setFieldErrors({})
      setCreateOpen(false)
      setNotice({
        tone: "positive",
        message: ar ? "تم إنشاء الحساب الفرعي بنجاح." : "Employee sub-account created successfully.",
      })
    } catch (err) {
      setNotice({
        tone: "danger",
        message:
          err instanceof NileLinkApiError && err.serverMessage
            ? err.serverMessage
            : ar
              ? "تعذر إنشاء الحساب الفرعي (قد يكون البريد مستخدمًا بالفعل)."
              : "Could not create sub-account (email may already exist).",
      })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      {/* Header */}
      <View style={[styles.header, { flexDirection: rowDirection, borderBottomColor: palette.border }]}>
        <Pressable
          accessibilityRole="button"
          onPress={onBack}
          style={[styles.iconBtn, { backgroundColor: palette.card, borderColor: palette.borderStrong }]}
        >
          <AppIcon name={rtl ? "arrow-right" : "arrow-left"} size={18} color={palette.textPrimary} />
        </Pressable>
        <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start" }}>
          <AppText variant="h2" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
            {ar ? "الحسابات الفرعية للشركة" : "Employee Sub-Accounts"}
          </AppText>
          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} numberOfLines={1}>
            {companyName}
          </AppText>
        </View>
        <View style={[styles.headerActions, { flexDirection: rowDirection }]}>
          <Pressable
            accessibilityRole="button"
            onPress={() => onChangeLocale(ar ? "en" : "ar")}
            style={[styles.iconBtn, { backgroundColor: palette.card, borderColor: palette.borderStrong }]}
          >
            <AppText variant="caption" tone="primary" locale="en" resolvedTheme={resolvedTheme}>
              {ar ? "EN" : "AR"}
            </AppText>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => onChangeThemeMode(resolvedTheme === "dark" ? "light" : "dark")}
            style={[styles.iconBtn, { backgroundColor: palette.card, borderColor: palette.borderStrong }]}
          >
            <AppIcon name={resolvedTheme === "dark" ? "sun" : "moon"} size={18} color={palette.textPrimary} />
          </Pressable>
        </View>
      </View>

      {/* Web Preview Simulation Strip */}
      {Platform.OS === "web" ? (
        <View
          style={[
            styles.simBar,
            { flexDirection: rowDirection, backgroundColor: palette.surface, borderBottomColor: palette.border },
          ]}
        >
          {(
            [
              { id: "main", ar: "الحساب الرئيسي", en: "Main Company" },
              { id: "sub_account", ar: "حساب فرعي (403)", en: "Sub-Account (403)" },
              { id: "empty", ar: "قائمة فارغة", en: "Empty" },
            ] as const
          ).map((opt) => {
            const active = previewSim === opt.id
            return (
              <Pressable
                key={opt.id}
                onPress={() => setPreviewSim(opt.id)}
                style={[
                  styles.simChip,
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
                  style={{ color: active ? "#ffffff" : palette.textSecondary, fontWeight: active ? "700" : "500" }}
                >
                  {ar ? opt.ar : opt.en}
                </AppText>
              </Pressable>
            )
          })}
        </View>
      ) : null}

      {loading ? (
        <View style={styles.stateWrap}>
          <LoadingSkeletonState resolvedTheme={resolvedTheme} variant="list" rows={3} />
        </View>
      ) : forbiddenSubAccount ? (
        <View style={styles.stateWrap}>
          <ErrorStateView
            title={ar ? "إدارة الحسابات الفرعية للحساب الرئيسي فقط" : "Main Company Account Required"}
            description={
              ar
                ? "أنت مسجّل الدخول بحساب فرعي تابع للشركة. صلاحية إضافة أو توثيق أو تعليق الحسابات الفرعية مقتصرة على الحساب الرئيسي للشركة فقط."
                : "You are signed in as an employee sub-account. Creating, verifying, or suspending sub-accounts is strictly restricted to the main company account."
            }
            retryLabel={ar ? "العودة للحساب" : "Back to Account"}
            onRetry={onBack}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        </View>
      ) : loadError ? (
        <View style={styles.stateWrap}>
          <ErrorStateView
            title={ar ? "تعذر تحميل الحسابات الفرعية" : "Could Not Load Sub-Accounts"}
            description={loadError}
            retryLabel={ar ? "إعادة المحاولة" : "Retry"}
            onRetry={() => void loadSubAccounts()}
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
              onRefresh={() => void loadSubAccounts({ isRefresh: true })}
              tintColor={palette.accent}
            />
          }
        >
          {/* Obsidian Hero */}
          <View style={[styles.heroCard, { backgroundColor: heroBg }]}>
            <View style={[styles.heroTopRow, { flexDirection: rowDirection }]}>
              <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start", gap: 4 }}>
                <AppText variant="title" locale={locale} resolvedTheme="dark" style={{ color: heroText }}>
                  {ar ? "فريق الشركة المفوّض" : "Authorized Company Team"}
                </AppText>
                <AppText variant="caption" locale={locale} resolvedTheme="dark" style={{ color: heroMuted }}>
                  {ar
                    ? "كل حساب فرعي يرى بيانات شركتك فقط ولا يملك تعديل السجل القانوني أو إدارة الحسابات الفرعية."
                    : "Each sub-account is scoped strictly to your company and cannot edit legal records or manage other sub-accounts."}
                </AppText>
              </View>
            </View>

            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setDraft(EMPTY_DRAFT)
                setFieldErrors({})
                setCreateOpen(true)
              }}
              style={[styles.addBtn, { flexDirection: rowDirection, backgroundColor: palette.accent }]}
            >
              <AppIcon name="plus" size={18} color="#ffffff" />
              <AppText variant="bodyStrong" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff" }}>
                {ar ? "إضافة حساب فرعي لموظف" : "Add Employee Sub-Account"}
              </AppText>
            </Pressable>
          </View>

          {notice ? (
            <StateBanner
              tone={notice.tone}
              message={notice.message}
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          ) : null}

          {items.length === 0 ? (
            <EmptyStateView
              title={ar ? "لا توجد حسابات فرعية بعد" : "No Employee Sub-Accounts Yet"}
              description={
                ar
                  ? "يمكنك إضافة موظفي شركتك لمتابعة الشحنات والمستندات بصلاحيات معزولة تحت إشراف حسابك الرئيسي."
                  : "Invite company employees to track shipments and documents with isolated access under your main company account."
              }
              actionLabel={ar ? "إضافة أول حساب فرعي" : "Add First Sub-Account"}
              onActionPress={() => setCreateOpen(true)}
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          ) : (
            <View style={{ gap: 12 }}>
              {items.map((sub) => {
                const isBusy = busyId === sub.id
                const statusTone =
                  sub.status === "active"
                    ? "positive"
                    : sub.status === "suspended"
                      ? "danger"
                      : "warning"
                const statusLabel =
                  sub.status === "active"
                    ? ar
                      ? "نشط"
                      : "Active"
                    : sub.status === "suspended"
                      ? ar
                        ? "معلّق"
                        : "Suspended"
                      : ar
                        ? "بانتظار التوثيق"
                        : "Pending"

                return (
                  <View
                    key={sub.id}
                    style={[styles.subCard, { backgroundColor: palette.card, borderColor: palette.border }]}
                  >
                    <View style={[styles.subHeader, { flexDirection: rowDirection }]}>
                      <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start", gap: 2 }}>
                        <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                          {sub.name}
                        </AppText>
                        <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme}>
                          {sub.email}
                        </AppText>
                        {sub.jobTitle ? (
                          <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
                            {sub.jobTitle}
                          </AppText>
                        ) : null}
                      </View>
                      <View style={{ alignItems: rtl ? "flex-start" : "flex-end", gap: 6 }}>
                        <StatusBadge label={statusLabel} tone={statusTone} locale={locale} resolvedTheme={resolvedTheme} />
                        {sub.verifiedByCompany ? (
                          <StatusBadge
                            label={ar ? "موثّق من الشركة" : "Company Verified"}
                            tone="info"
                            locale={locale}
                            resolvedTheme={resolvedTheme}
                          />
                        ) : null}
                      </View>
                    </View>

                    <View style={[styles.subActions, { flexDirection: rowDirection, borderTopColor: palette.border }]}>
                      {sub.status !== "suspended" ? (
                        <Pressable
                          disabled={isBusy}
                          onPress={() => void handleAction(sub, sub.verifiedByCompany ? "unverify" : "verify")}
                          style={[
                            styles.actionChip,
                            { borderColor: palette.borderStrong, backgroundColor: palette.surface },
                          ]}
                        >
                          <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                            {sub.verifiedByCompany
                              ? ar
                                ? "إلغاء التوثيق"
                                : "Unverify"
                              : ar
                                ? "توثيق الآن"
                                : "Verify Now"}
                          </AppText>
                        </Pressable>
                      ) : null}

                      <Pressable
                        disabled={isBusy}
                        onPress={() => void handleAction(sub, sub.status === "suspended" ? "activate" : "suspend")}
                        style={[
                          styles.actionChip,
                          {
                            borderColor: sub.status === "suspended" ? palette.positive : palette.danger,
                            backgroundColor: palette.surface,
                          },
                        ]}
                      >
                        <AppText
                          variant="caption"
                          locale={locale}
                          resolvedTheme={resolvedTheme}
                          style={{ color: sub.status === "suspended" ? palette.positive : palette.danger, fontWeight: "600" }}
                        >
                          {sub.status === "suspended"
                            ? ar
                              ? "إعادة تفعيل"
                              : "Activate"
                            : ar
                              ? "تعليق الحساب"
                              : "Suspend"}
                        </AppText>
                      </Pressable>
                    </View>
                  </View>
                )
              })}
            </View>
          )}
        </ScrollView>
      )}

      {/* Create Sub-Account Bottom Sheet */}
      <BottomSheet
        visible={createOpen}
        title={ar ? "إضافة حساب فرعي جديد" : "Create Employee Sub-Account"}
        onClose={() => setCreateOpen(false)}
        locale={locale}
        resolvedTheme={resolvedTheme}
      >
        <View style={{ gap: 12 }}>
          <View style={{ gap: 4 }}>
            <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
              {ar ? "الاسم الأول" : "First Name"}
            </AppText>
            <TextInput
              value={draft.firstName}
              onChangeText={(v) => setDraft((d) => ({ ...d, firstName: v }))}
              placeholder={ar ? "مثال: سلمى" : "e.g. Salma"}
              placeholderTextColor={palette.textTertiary}
              style={[
                styles.input,
                { color: palette.textPrimary, borderColor: fieldErrors.firstName ? palette.danger : palette.borderStrong, textAlign },
              ]}
            />
            {fieldErrors.firstName ? (
              <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                {fieldErrors.firstName}
              </AppText>
            ) : null}
          </View>

          <View style={{ gap: 4 }}>
            <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
              {ar ? "الاسم الأخير" : "Last Name"}
            </AppText>
            <TextInput
              value={draft.lastName}
              onChangeText={(v) => setDraft((d) => ({ ...d, lastName: v }))}
              placeholder={ar ? "مثال: محمود" : "e.g. Mahmoud"}
              placeholderTextColor={palette.textTertiary}
              style={[
                styles.input,
                { color: palette.textPrimary, borderColor: fieldErrors.lastName ? palette.danger : palette.borderStrong, textAlign },
              ]}
            />
            {fieldErrors.lastName ? (
              <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                {fieldErrors.lastName}
              </AppText>
            ) : null}
          </View>

          <View style={{ gap: 4 }}>
            <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
              {ar ? "البريد الإلكتروني" : "Email Address"}
            </AppText>
            <TextInput
              value={draft.email}
              onChangeText={(v) => setDraft((d) => ({ ...d, email: v }))}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="employee@company.com"
              placeholderTextColor={palette.textTertiary}
              style={[
                styles.input,
                { color: palette.textPrimary, borderColor: fieldErrors.email ? palette.danger : palette.borderStrong, textAlign: "left" },
              ]}
            />
            {fieldErrors.email ? (
              <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                {fieldErrors.email}
              </AppText>
            ) : null}
          </View>

          <View style={{ gap: 4 }}>
            <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
              {ar ? "المسمى الوظيفي (اختياري)" : "Job Title (Optional)"}
            </AppText>
            <TextInput
              value={draft.jobTitle}
              onChangeText={(v) => setDraft((d) => ({ ...d, jobTitle: v }))}
              placeholder={ar ? "منسّق شحن" : "Logistics Coordinator"}
              placeholderTextColor={palette.textTertiary}
              style={[
                styles.input,
                { color: palette.textPrimary, borderColor: palette.borderStrong, textAlign },
              ]}
            />
          </View>

          <View style={{ gap: 4 }}>
            <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
              {ar ? "كلمة المرور المؤقتة (8 أحرف فأكثر)" : "Initial Password (8+ chars)"}
            </AppText>
            <TextInput
              value={draft.password}
              onChangeText={(v) => setDraft((d) => ({ ...d, password: v }))}
              secureTextEntry
              placeholder="••••••••"
              placeholderTextColor={palette.textTertiary}
              style={[
                styles.input,
                { color: palette.textPrimary, borderColor: fieldErrors.password ? palette.danger : palette.borderStrong, textAlign: "left" },
              ]}
            />
            {fieldErrors.password ? (
              <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                {fieldErrors.password}
              </AppText>
            ) : null}
          </View>

          <View style={[styles.switchRow, { flexDirection: rowDirection }]}>
            <AppText variant="body" tone="primary" locale={locale} resolvedTheme={resolvedTheme} style={{ flex: 1 }} align={textAlign}>
              {ar ? "توثيق وتفعيل الحساب فورًا من الشركة" : "Verify & activate immediately by company"}
            </AppText>
            <Switch
              value={draft.verifyNow}
              onValueChange={(v) => setDraft((d) => ({ ...d, verifyNow: v }))}
              trackColor={{ false: palette.borderStrong, true: palette.accent }}
            />
          </View>

          <Pressable
            disabled={submitting}
            onPress={() => void handleCreate()}
            style={[styles.submitBtn, { backgroundColor: palette.accent, opacity: submitting ? 0.65 : 1 }]}
          >
            <AppText variant="bodyStrong" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff" }}>
              {submitting ? (ar ? "جارٍ الإنشاء..." : "Creating...") : ar ? "إنشاء الحساب الفرعي" : "Create Sub-Account"}
            </AppText>
          </Pressable>
        </View>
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
  simBar: {
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 8,
    gap: 8,
    borderBottomWidth: 1,
  },
  simChip: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  stateWrap: { flex: 1, padding: LAYOUT.screenPadding, justifyContent: "center" },
  scrollContent: { padding: LAYOUT.screenPadding, gap: 14, paddingBottom: 32 },
  heroCard: { borderRadius: 20, padding: 18, gap: 14 },
  heroTopRow: { alignItems: "center", gap: 12 },
  addBtn: {
    height: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  subCard: { borderRadius: 16, borderWidth: 1, overflow: "hidden" },
  subHeader: { padding: 14, gap: 10, alignItems: "flex-start" },
  subActions: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: 1,
    gap: 8,
    flexWrap: "wrap",
  },
  actionChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  input: {
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 15,
  },
  switchRow: { alignItems: "center", gap: 12, paddingVertical: 4 },
  submitBtn: {
    height: 46,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
})
