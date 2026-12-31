/**
 * MOB-040 — In-App Shared Account Deletion Screen (`Account -> Settings -> Delete Account`).
 *
 * Guarantees:
 * - Bilingual AR (RTL) & EN (LTR), Light & Dark NileLink design tokens.
 * - Explains exact cross-platform impact (Website + iOS + Android) and statutory 5-year
 *   anonymized invoice retention BEFORE confirmation.
 * - Handles Sub-Account isolation (preserves company & peers), Sole Company Admin transfer
 *   to an eligible same-company member, and non-blocking Sole Admin closure confirmation.
 * - Re-verifies account owner (`currentPassword`), sends stable `Idempotency-Key`, wipes ALL
 *   local device storage on success, and displays a non-sensitive tracking reference (`NL-DEL-...`).
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native"
import { ErrorStateView, LoadingSkeletonState } from "../components/states/SharedStates"
import { StateBanner, StatusBadge } from "../components/ui"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import { isRtlLocale, type AppLocale } from "../i18n/translations"
import {
  buildDeletionIdempotencyKey,
  createIsolatedDeletionPreflight,
  validateAccountDeletionDraft,
  type AccountDeletionDraft,
  type AccountDeletionPreflight,
  type AccountDeletionReceipt,
  type DeleteAccountPreviewSim,
} from "../portal/accountDeletionCore"
import type { LegalPageKey } from "../portal/legalPagesCore"
import type { NileLinkMobileApiClient } from "../services/apiClient"
import { NileLinkApiError } from "../services/apiContract"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  type ResolvedTheme,
  type ThemeMode,
} from "../theme/tokens"

export interface DeleteAccountScreenProps {
  apiClient: NileLinkMobileApiClient
  userScopeId: string
  previewSim?: DeleteAccountPreviewSim
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onBack: () => void
  onOpenLegalPage?: (page: LegalPageKey) => void
  onAccountDeletedAndWiped: (receipt: AccountDeletionReceipt) => Promise<void> | void
  onSessionExpired?: () => void
}

export function DeleteAccountScreen({
  apiClient,
  userScopeId,
  previewSim = "sub_account",
  locale,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onBack,
  onOpenLegalPage,
  onAccountDeletedAndWiped,
  onSessionExpired,
}: DeleteAccountScreenProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const ar = locale === "ar"
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"
  const isWebPreview = Platform.OS === "web"

  const [activePreviewSim, setActivePreviewSim] = useState<DeleteAccountPreviewSim>(previewSim)
  const [preflight, setPreflight] = useState<AccountDeletionPreflight | null>(() =>
    isWebPreview ? createIsolatedDeletionPreflight(previewSim, locale) : null,
  )
  const [loading, setLoading] = useState<boolean>(!isWebPreview)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState<boolean>(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [receipt, setReceipt] = useState<AccountDeletionReceipt | null>(() =>
    isWebPreview && previewSim === "completed"
      ? {
          trackingReference: "NL-DEL-20261228-7A4C9E",
          status: "completed",
          sourceChannel: "ios",
          accountKind: "sub_account",
          transferredAdmin: false,
          expectedCompletionDays: 0,
          requestedAt: new Date().toISOString(),
          completedAt: new Date().toISOString(),
          replayed: false,
        }
      : null,
  )

  const [draft, setDraft] = useState<AccountDeletionDraft>({
    currentPassword: "",
    impactAcknowledged: false,
    transferAdminToUserId: "",
    soleAdminClosureConfirmed: false,
    nominatedSuccessorEmail: "",
  })

  // Stable per-attempt nonce so retrying after network drop reuses the EXACT same Idempotency-Key!
  const attemptNonceRef = useRef<string>(String(Date.now()).slice(-10))

  useEffect(() => {
    if (isWebPreview) {
      setPreflight(createIsolatedDeletionPreflight(activePreviewSim, locale))
      if (activePreviewSim === "completed") {
        setReceipt({
          trackingReference: "NL-DEL-20261228-7A4C9E",
          status: "completed",
          sourceChannel: "ios",
          accountKind: "sub_account",
          transferredAdmin: false,
          expectedCompletionDays: 0,
          requestedAt: new Date().toISOString(),
          completedAt: new Date().toISOString(),
          replayed: false,
        })
      } else {
        setReceipt(null)
      }
      setSubmitError(null)
    }
  }, [activePreviewSim, isWebPreview, locale])

  const loadPreflight = useCallback(async () => {
    if (isWebPreview) return
    setLoading(true)
    setLoadError(null)
    try {
      const res = await apiClient.getAccountDeletionPreflight()
      const acc = (res.account ?? {}) as Record<string, unknown>
      const impact = (res.impact ?? {}) as Record<string, unknown>
      setPreflight({
        role: String(acc.role ?? "customer"),
        companyName: typeof acc.companyName === "string" ? acc.companyName : null,
        accountKind: (acc.accountKind as AccountDeletionPreflight["accountKind"]) ?? "sub_account",
        isSubAccount: Boolean(acc.isSubAccount),
        isSoleCompanyAdmin: Boolean(acc.isSoleCompanyAdmin),
        eligibleSuccessors: Array.isArray(acc.eligibleSuccessors)
          ? (acc.eligibleSuccessors as AccountDeletionPreflight["eligibleSuccessors"])
          : [],
        activePushDevicesCount: Number(acc.activePushDevicesCount ?? 0),
        appliesToWebAndMobile: impact.appliesToWebAndMobile !== false,
        companyRecordsPreserved: Boolean(impact.companyRecordsPreserved),
        expectedCompletionDays: Number(impact.expectedCompletionDays ?? 0),
        privacyPolicyUrl: String(impact.privacyPolicyUrl ?? "/en/privacy"),
        publicDeletionUrl: String(impact.publicDeletionUrl ?? "/en/delete-account"),
        retentionSummary: Array.isArray(res.retentionSummary)
          ? (res.retentionSummary as AccountDeletionPreflight["retentionSummary"])
          : [],
      })
    } catch (err) {
      if (err instanceof NileLinkApiError && (err.httpStatus === 401 || err.code === "session_expired")) {
        onSessionExpired?.()
        return
      }
      setLoadError(
        ar
          ? "تعذر تحميل بيانات حذف الحساب حاليًا. تحقق من الاتصال وأعد المحاولة."
          : "Could not load account deletion details. Check your connection and retry.",
      )
    } finally {
      setLoading(false)
    }
  }, [apiClient, ar, isWebPreview, onSessionExpired])

  useEffect(() => {
    if (!isWebPreview) void loadPreflight()
  }, [isWebPreview, loadPreflight])

  const validation = useMemo(() => {
    if (!preflight) {
      return { valid: false, errorCode: "PASSWORD_REQUIRED" as const, errorAr: null, errorEn: null }
    }
    return validateAccountDeletionDraft(draft, preflight)
  }, [draft, preflight])

  const handleConfirmDelete = async () => {
    setSubmitError(null)
    if (!preflight) return
    if (!validation.valid) {
      setSubmitError(ar ? validation.errorAr : validation.errorEn)
      return
    }
    setSubmitting(true)
    const sourceChannel: "ios" | "android" | "web" =
      Platform.OS === "ios" ? "ios" : Platform.OS === "android" ? "android" : "web"
    const idempotencyKey = buildDeletionIdempotencyKey(
      userScopeId,
      sourceChannel,
      attemptNonceRef.current,
    )
    try {
      let committedReceipt: AccountDeletionReceipt
      if (isWebPreview) {
        await new Promise((r) => setTimeout(r, 250))
        committedReceipt = {
          trackingReference: "NL-DEL-20261228-7A4C9E",
          status: "completed",
          sourceChannel,
          accountKind: preflight.accountKind,
          transferredAdmin: Boolean(draft.transferAdminToUserId),
          expectedCompletionDays: 0,
          requestedAt: new Date().toISOString(),
          completedAt: new Date().toISOString(),
          replayed: false,
        }
      } else {
        const res = await apiClient.submitAccountDeletion(
          {
            currentPassword: draft.currentPassword,
            sourceChannel,
            transferAdminToUserId: draft.transferAdminToUserId || undefined,
            nominatedSuccessorEmail: draft.nominatedSuccessorEmail.trim() || undefined,
            soleAdminClosureConfirmed: draft.soleAdminClosureConfirmed,
          },
          idempotencyKey,
        )
        committedReceipt = {
          trackingReference: String(res.trackingReference ?? ""),
          status: String(res.status ?? "completed"),
          sourceChannel: (res.sourceChannel as "ios" | "android" | "web") ?? sourceChannel,
          accountKind: (res.accountKind as AccountDeletionPreflight["accountKind"]) ?? preflight.accountKind,
          transferredAdmin: Boolean(res.transferredAdmin),
          expectedCompletionDays: Number(res.expectedCompletionDays ?? 0),
          requestedAt: String(res.requestedAt ?? new Date().toISOString()),
          completedAt: typeof res.completedAt === "string" ? res.completedAt : null,
          replayed: Boolean(res.replayed),
        }
      }
      setDraft((p) => ({ ...p, currentPassword: "" }))
      setReceipt(committedReceipt)
      await onAccountDeletedAndWiped(committedReceipt)
    } catch (err) {
      if (err instanceof NileLinkApiError) {
        setSubmitError(err.serverMessage || err.message)
      } else {
        setSubmitError(
          ar
            ? "انقطع الاتصال أثناء تنفيذ الطلب. أعد المحاولة بأمان دون تكرار الحذف."
            : "Connection interrupted. You can retry safely without duplicating the request.",
        )
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      {/* Top Bar */}
      <View style={[styles.header, { flexDirection: rowDirection, borderBottomColor: palette.border, backgroundColor: palette.card }]}>
        <Pressable
          accessibilityRole="button"
          onPress={onBack}
          style={[styles.iconBtn, { backgroundColor: palette.surface, borderColor: palette.borderStrong }]}
        >
          <AppIcon name={rtl ? "arrow-right" : "arrow-left"} size={18} color={palette.textPrimary} />
        </Pressable>
        <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start" }}>
          <AppText variant="title" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
            {ar ? "حذف الحساب المشترك" : "Delete Account"}
          </AppText>
          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
            {ar ? "يسري على تطبيق الهاتف والموقع معًا" : "Applies to both Mobile App & Website"}
          </AppText>
        </View>
        <View style={[styles.headerActions, { flexDirection: rowDirection }]}>
          <Pressable
            onPress={() => onChangeLocale(ar ? "en" : "ar")}
            style={[styles.iconBtn, { backgroundColor: palette.surface, borderColor: palette.borderStrong }]}
          >
            <AppText variant="caption" tone="primary" locale="en" resolvedTheme={resolvedTheme}>
              {ar ? "EN" : "AR"}
            </AppText>
          </Pressable>
          <Pressable
            onPress={() => onChangeThemeMode(resolvedTheme === "dark" ? "light" : "dark")}
            style={[styles.iconBtn, { backgroundColor: palette.surface, borderColor: palette.borderStrong }]}
          >
            <AppIcon name={resolvedTheme === "dark" ? "sun" : "moon"} size={18} color={palette.textPrimary} />
          </Pressable>
        </View>
      </View>

      {/* Web preview scenario bar */}
      {isWebPreview ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.simStrip, { flexDirection: rowDirection }]}
          style={[styles.simBar, { backgroundColor: palette.surface, borderBottomColor: palette.border }]}
        >
          {(
            [
              { id: "sub_account", ar: "حساب فرعي", en: "Sub-Account" },
              { id: "company_admin_transfer", ar: "مسؤول + نقل إدارة", en: "Admin Transfer" },
              { id: "sole_admin", ar: "مسؤول وحيد", en: "Sole Admin" },
              { id: "completed", ar: "إيصال مكتمل", en: "Completed Receipt" },
            ] as const
          ).map((item) => {
            const active = activePreviewSim === item.id
            return (
              <Pressable
                key={item.id}
                onPress={() => setActivePreviewSim(item.id)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? palette.accent : palette.card,
                    borderColor: active ? palette.accent : palette.borderStrong,
                  },
                ]}
              >
                <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} style={{ color: active ? "#ffffff" : palette.textSecondary, fontWeight: active ? "700" : "500" }}>
                  {ar ? item.ar : item.en}
                </AppText>
              </Pressable>
            )
          })}
        </ScrollView>
      ) : null}

      {loading ? (
        <View style={styles.scrollContent}>
          <LoadingSkeletonState variant="list" resolvedTheme={resolvedTheme} />
        </View>
      ) : loadError ? (
        <View style={styles.centerWrap}>
          <ErrorStateView
            title={ar ? "تعذر تحميل الصفحة" : "Could Not Load"}
            description={loadError}
            retryLabel={ar ? "إعادة المحاولة" : "Retry"}
            onRetry={() => void loadPreflight()}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        </View>
      ) : receipt ? (
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.positive, gap: 12 }]}>
            <StatusBadge
              label={ar ? "تم تنفيذ الحذف ومسح بيانات الجهاز" : "Deleted & Local Device Wiped"}
              tone="positive"
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
            <AppText variant="h2" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
              {ar ? "تم حذف حسابك بنجاح" : "Your Account Has Been Deleted"}
            </AppText>
            <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
              {ar
                ? "تم إبطال جميع جلساتك على الموقع والهاتف وإلغاء اشتراكات الإشعارات ومسح الذاكرة المحلية والملفات المعلّقة. احتفظ برقم المتابعة غير الحساس:"
                : "All web & mobile sessions and push subscriptions were revoked and local files wiped. Keep this non-sensitive tracking reference:"}
            </AppText>
            <View style={[styles.refBox, { backgroundColor: palette.surface, borderColor: palette.borderStrong }]}>
              <AppText variant="title" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits align="center">
                {receipt.trackingReference}
              </AppText>
            </View>
            <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
              {ar
                ? `المدة المتوقعة للاكتمال: فوري (0 أيام) · لمتابعة الحالة بدون تسجيل دخول: nilelinklogistics.com/ar/delete-account`
                : `Expected completion: Immediate (0 days) · Check status anytime without sign-in: nilelinklogistics.com/en/delete-account`}
            </AppText>
            <Pressable
              accessibilityRole="button"
              onPress={onBack}
              style={[styles.primaryBtn, { backgroundColor: palette.accent }]}
            >
              <AppText variant="bodyStrong" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff" }}>
                {ar ? "العودة للشاشة الرئيسية" : "Return to Home"}
              </AppText>
            </Pressable>
          </View>
        </ScrollView>
      ) : preflight ? (
        <ScrollView contentContainerStyle={styles.scrollContent}>
          {/* Shared Impact Card */}
          <View style={[styles.card, { backgroundColor: palette.dangerSoft, borderColor: palette.danger, gap: 8 }]}>
            <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
              <AppText variant="bodyStrong" locale={locale} resolvedTheme={resolvedTheme} style={{ color: palette.danger }}>
                {ar ? "تنبيه هام قبل التأكيد" : "Important Impact Summary"}
              </AppText>
              <StatusBadge
                label={
                  preflight.isSubAccount
                    ? ar ? "حساب فرعي" : "Sub-Account"
                    : preflight.isSoleCompanyAdmin
                      ? ar ? "مسؤول وحيد" : "Sole Admin"
                      : ar ? "مسؤول شركة" : "Company Admin"
                }
                tone="danger"
                locale={locale}
                resolvedTheme={resolvedTheme}
              />
            </View>
            <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
              {ar
                ? "• هذا الإجراء يحذف حسابك نهائيًا من الموقع الإلكتروني وتطبيق iOS وAndroid معًا، وليس مجرد تسجيل خروج."
                : "• Permanently deletes your shared Website, iOS & Android account — this is not a temporary logout."}
            </AppText>
            <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
              {preflight.isSubAccount
                ? ar
                  ? `• سيُحذف حسابك الفرعي فقط وتبقى بيانات «${preflight.companyName ?? "الشركة"}» وحقوق باقي الأعضاء سليمة تمامًا.`
                  : `• Only your sub-account is erased; "${preflight.companyName ?? "Company"}" records and other members remain untouched.`
                : ar
                  ? "• تُمحى بياناتك الشخصية وتُبطل الجلسات والإشعارات فورًا، مع حفظ الفواتير الضريبية مجهولة الهوية 5 سنوات قانونيًا."
                  : "• Personal data, sessions & push devices are revoked immediately; statutory tax invoices remain anonymized for 5 years."}
            </AppText>
          </View>

          {/* Retention Schedule */}
          <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border, gap: 8 }]}>
            <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
              {ar ? "ماذا يُحذف فورًا وماذا يُحفظ قانونيًا؟" : "What Is Erased vs. Legally Retained"}
            </AppText>
            {preflight.retentionSummary.map((rule) => (
              <View key={rule.category} style={[styles.ruleRow, { borderColor: palette.border, backgroundColor: palette.surface }]}>
                <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                  {ar ? rule.legalBasisAr : rule.legalBasisEn}
                </AppText>
              </View>
            ))}
          </View>

          {/* Sole Admin Handoff OR Closure Section */}
          {preflight.isSoleCompanyAdmin ? (
            <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.warning, gap: 10 }]}>
              <AppText variant="bodyStrong" locale={locale} resolvedTheme={resolvedTheme} align={textAlign} style={{ color: palette.warning }}>
                {preflight.eligibleSuccessors.length > 0
                  ? ar ? "نقل إدارة الشركة قبل الحذف" : "Transfer Company Administration Before Deleting"
                  : ar ? "حالة المسؤول الوحيد في الشركة" : "Sole Company Administrator Confirmation"}
              </AppText>

              {preflight.eligibleSuccessors.length > 0 ? (
                <View style={{ gap: 8 }}>
                  {preflight.eligibleSuccessors.map((peer) => {
                    const selected = draft.transferAdminToUserId === peer.id
                    return (
                      <Pressable
                        key={peer.id}
                        accessibilityRole="button"
                        onPress={() => setDraft((p) => ({ ...p, transferAdminToUserId: peer.id }))}
                        style={[
                          styles.peerRow,
                          {
                            flexDirection: rowDirection,
                            backgroundColor: selected ? palette.accentSoft : palette.surface,
                            borderColor: selected ? palette.accent : palette.borderStrong,
                          },
                        ]}
                      >
                        <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} style={{ flex: 1 }} align={textAlign}>
                          {peer.displayName}
                        </AppText>
                        <StatusBadge
                          label={selected ? (ar ? "مُختار" : "Selected") : peer.role}
                          tone={selected ? "positive" : "info"}
                          locale={locale}
                          resolvedTheme={resolvedTheme}
                        />
                      </Pressable>
                    )
                  })}
                </View>
              ) : (
                <View style={{ gap: 10 }}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setDraft((p) => ({ ...p, soleAdminClosureConfirmed: !p.soleAdminClosureConfirmed }))}
                    style={[
                      styles.peerRow,
                      {
                        flexDirection: rowDirection,
                        backgroundColor: draft.soleAdminClosureConfirmed ? palette.positiveSoft : palette.surface,
                        borderColor: draft.soleAdminClosureConfirmed ? palette.positive : palette.borderStrong,
                      },
                    ]}
                  >
                    <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} style={{ flex: 1 }} align={textAlign}>
                      {ar
                        ? "أؤكد أنني المسؤول الوحيد وأوافق على إتمام الحذف دون تعطيل مع تعليق حساب الشركة وحفظ الفواتير قانونيًا."
                        : "I confirm I am the sole admin and authorize non-blocking account deletion with statutory record retention."}
                    </AppText>
                    <AppIcon
                      name={draft.soleAdminClosureConfirmed ? "check-circle" : "clock"}
                      size={18}
                      color={draft.soleAdminClosureConfirmed ? palette.positive : palette.warning}
                    />
                  </Pressable>
                  <TextInput
                    value={draft.nominatedSuccessorEmail}
                    onChangeText={(v) => setDraft((p) => ({ ...p, nominatedSuccessorEmail: v }))}
                    placeholder={ar ? "بريد إلكتروني لمسؤول بديل (اختياري)" : "Optional nominated successor email"}
                    placeholderTextColor={palette.textTertiary}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    style={[styles.input, { backgroundColor: palette.surface, borderColor: palette.borderStrong, color: palette.textPrimary, textAlign: "left" }]}
                  />
                </View>
              )}
            </View>
          ) : null}

          {/* Owner Re-verification & Final Confirm */}
          <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border, gap: 12 }]}>
            {submitError ? (
              <StateBanner tone="danger" message={submitError} locale={locale} resolvedTheme={resolvedTheme} />
            ) : null}

            <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
              {ar ? "إعادة التحقق من كلمة المرور *" : "Re-Verify Current Password *"}
            </AppText>
            <TextInput
              value={draft.currentPassword}
              onChangeText={(v) => setDraft((p) => ({ ...p, currentPassword: v }))}
              secureTextEntry
              placeholder={ar ? "أدخل كلمة المرور الحالية" : "Enter current password"}
              placeholderTextColor={palette.textTertiary}
              style={[styles.input, { backgroundColor: palette.surface, borderColor: palette.borderStrong, color: palette.textPrimary, textAlign }]}
            />

            <Pressable
              accessibilityRole="button"
              onPress={() => setDraft((p) => ({ ...p, impactAcknowledged: !p.impactAcknowledged }))}
              style={[
                styles.peerRow,
                {
                  flexDirection: rowDirection,
                  backgroundColor: draft.impactAcknowledged ? palette.accentSoft : palette.surface,
                  borderColor: draft.impactAcknowledged ? palette.accent : palette.borderStrong,
                },
              ]}
            >
              <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} style={{ flex: 1 }} align={textAlign}>
                {ar
                  ? "أقرّ أن حذف الحساب نهائي على الموقع والتطبيق وسيتم مسح الجلسات والملفات المحلية فورًا."
                  : "I acknowledge permanent deletion across web and mobile and immediate local device wipe."}
              </AppText>
              <AppIcon
                name={draft.impactAcknowledged ? "check-circle" : "lock"}
                size={18}
                color={draft.impactAcknowledged ? palette.accent : palette.textTertiary}
              />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              disabled={submitting || !validation.valid}
              onPress={() => void handleConfirmDelete()}
              style={[
                styles.primaryBtn,
                { backgroundColor: validation.valid && !submitting ? palette.danger : palette.muted },
              ]}
            >
              <AppText variant="bodyStrong" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff" }}>
                {submitting
                  ? ar ? "جاري الحذف ومسح الجهاز..." : "Deleting & Wiping Device..."
                  : ar ? "تأكيد حذف حسابي نهائيًا" : "Permanently Delete My Account"}
              </AppText>
            </Pressable>
          </View>

          {/* Public Web Privacy, Terms & Data Deletion Instructions (distinct from this execution screen) */}
          <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border, gap: 10 }]}>
            <Pressable
              onPress={() =>
                onOpenLegalPage
                  ? onOpenLegalPage("privacy-policy")
                  : void Linking.openURL(apiClient.getPublicPrivacyPolicyUrl(locale)).catch(() => {})
              }
              style={[styles.rowBetween, { flexDirection: rowDirection }]}
            >
              <AppText variant="caption" tone="accent" locale={locale} resolvedTheme={resolvedTheme} style={{ fontWeight: "700" }}>
                {ar ? "قراءة سياسة الخصوصية الكاملة (/ar/privacy-policy)" : "Read Full Privacy Policy (/en/privacy-policy)"}
              </AppText>
              <AppIcon name={rtl ? "chevron-left" : "chevron-right"} size={16} color={palette.accent} />
            </Pressable>
            <Pressable
              onPress={() =>
                onOpenLegalPage
                  ? onOpenLegalPage("terms")
                  : void Linking.openURL(apiClient.getPublicTermsUrl(locale)).catch(() => {})
              }
              style={[styles.rowBetween, { flexDirection: rowDirection }]}
            >
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {ar ? "شروط الاستخدام (/ar/terms)" : "Terms of Use (/en/terms)"}
              </AppText>
              <AppIcon name={rtl ? "chevron-left" : "chevron-right"} size={16} color={palette.textSecondary} />
            </Pressable>
            <Pressable
              onPress={() =>
                onOpenLegalPage
                  ? onOpenLegalPage("data-deletion")
                  : void Linking.openURL(apiClient.getPublicDataDeletionInstructionsUrl(locale)).catch(() => {})
              }
              style={[styles.rowBetween, { flexDirection: rowDirection }]}
            >
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                {ar
                  ? "تعليمات طلب حذف البيانات بالبريد (للمحادثات دون تسجيل دخول)"
                  : "Data Deletion Email Instructions (for chats/enquiries without sign-in)"}
              </AppText>
              <AppIcon name={rtl ? "chevron-left" : "chevron-right"} size={16} color={palette.textSecondary} />
            </Pressable>
          </View>
        </ScrollView>
      ) : null}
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
    minWidth: 42,
    minHeight: 42,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  simBar: { maxHeight: 48, borderBottomWidth: 1 },
  simStrip: { paddingHorizontal: LAYOUT.screenPadding, paddingVertical: 8, gap: 8, alignItems: "center" },
  chip: {
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  centerWrap: { flex: 1, justifyContent: "center", padding: LAYOUT.screenPadding },
  scrollContent: { padding: LAYOUT.screenPadding, paddingBottom: 40, gap: 14 },
  card: { borderRadius: RADIUS.lg, borderWidth: 1, padding: 14 },
  rowBetween: { alignItems: "center", justifyContent: "space-between", gap: 10 },
  ruleRow: { borderRadius: RADIUS.md, borderWidth: 1, padding: 10 },
  peerRow: {
    minHeight: 48,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    alignItems: "center",
    gap: 10,
  },
  input: {
    minHeight: 48,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  refBox: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: 12,
  },
  primaryBtn: {
    minHeight: LAYOUT.buttonHeight,
    borderRadius: LAYOUT.buttonRadius,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
})
