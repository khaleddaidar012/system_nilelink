/**
 * MOB-027 — Company Legal & Editable Profile Info Screen
 * (Matched to Official Figma `Company info` `4:65829`, `4:65932`, `4:66035`, `4:66138`).
 *
 * Guarantees:
 * - Clearly separates Legal Read-Only Compliance fields (`commercialRegisterNumber`,
 *   `taxCardNumber`, `customerCode`, `accountStatus`, `contactEmail`, `contactPhone`)
 *   from Admin-Editable company fields (`companyName`, `industry`, `country`, `city`, `address`).
 * - Gates editable company fields strictly by `customer_admin` role (sub-accounts see
 *   read-only fields + explicit notice, and the server enforces 403 independently).
 * - Sends ONLY modified allowed company fields via `PUT /api/portal/profile`.
 */

import React, { useCallback, useEffect, useMemo, useState } from "react"
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native"
import { FigmaBackHeader } from "../components/navigation/GuestHeader"
import { FigmaActionButton, StickyActionBar } from "../components/navigation/StickyActionBar"
import {
  ErrorStateView,
  LoadingSkeletonState,
} from "../components/states/SharedStates"
import { StateBanner, StatusBadge } from "../components/ui"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import {
  buildAllowedCompanyProfilePatch,
  createCompanyDraftFromProfile,
  createIsolatedWebPreviewProfile,
  getProfileEditPermissions,
  parsePortalProfileResponse,
  validateCompanyProfilePatch,
  type CompanyProfileEditDraft,
  type PortalProfileBundle,
  type ProfileFieldErrors,
} from "../portal/profileCore"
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

export type CompanyInfoPreviewSim = "admin" | "sub_account"

export interface CompanyInfoScreenProps {
  apiClient: NileLinkMobileApiClient
  initialProfile?: PortalProfileBundle | null
  previewSim?: CompanyInfoPreviewSim
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onBack: () => void
  onCompanyNameUpdated?: (companyName: string) => void
  onSessionExpired?: () => void
}

export function CompanyInfoScreen({
  apiClient,
  initialProfile = null,
  previewSim = "admin",
  locale,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onBack,
  onCompanyNameUpdated,
  onSessionExpired,
}: CompanyInfoScreenProps) {
  const palette = getPalette(resolvedTheme)
  const heroBg = resolvedTheme === "dark" ? "#1e1c1a" : "#161616"
  const heroText = "#f2eee6"
  const heroMuted = "#b8b0a4"
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"
  const ar = locale === "ar"

  const buildPreview = useCallback(
    () =>
      createIsolatedWebPreviewProfile(locale, {
        subAccount: previewSim === "sub_account",
      }),
    [locale, previewSim],
  )

  const [profile, setProfile] = useState<PortalProfileBundle | null>(() => {
    if (initialProfile) return initialProfile
    if (Platform.OS === "web") return buildPreview()
    return null
  })
  const [companyDraft, setCompanyDraft] = useState<CompanyProfileEditDraft>(() => {
    const src = initialProfile ?? (Platform.OS === "web" ? buildPreview() : null)
    return createCompanyDraftFromProfile(src?.customer ?? null)
  })
  const [loading, setLoading] = useState(!initialProfile && Platform.OS !== "web")
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<ProfileFieldErrors>({})
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null)

  const loadFromServer = useCallback(async () => {
    if (Platform.OS === "web") {
      const prev = initialProfile ?? buildPreview()
      setProfile(prev)
      setCompanyDraft(createCompanyDraftFromProfile(prev.customer))
      setLoading(false)
      return
    }
    setLoading(true)
    setLoadError(null)
    try {
      const raw = await apiClient.getPortalProfile()
      const parsed = parsePortalProfileResponse(raw)
      if (!parsed) throw new Error("Invalid company profile response")
      setProfile(parsed)
      setCompanyDraft(createCompanyDraftFromProfile(parsed.customer))
    } catch (err) {
      if (err instanceof NileLinkApiError && err.code === "session_expired") {
        onSessionExpired?.()
      }
      setLoadError(
        ar
          ? "تعذر تحميل بيانات الشركة حاليًا."
          : "Could not load company information right now.",
      )
    } finally {
      setLoading(false)
    }
  }, [apiClient, ar, buildPreview, initialProfile, onSessionExpired])

  useEffect(() => {
    if (!initialProfile || Platform.OS === "web") {
      void loadFromServer()
    }
  }, [initialProfile, loadFromServer])

  const permissions = useMemo(
    () =>
      profile
        ? getProfileEditPermissions(profile.user)
        : { canEditPersonalFields: true, canEditCompanyFields: false, readOnlyLegalFields: [] },
    [profile],
  )

  const allowedCompanyPatch = useMemo(
    () =>
      profile
        ? buildAllowedCompanyProfilePatch(profile.user, profile.customer, companyDraft)
        : {},
    [companyDraft, profile],
  )

  const isDirty = Object.keys(allowedCompanyPatch).length > 0

  const handleSaveCompany = async () => {
    if (!profile?.customer || !permissions.canEditCompanyFields || !isDirty) return
    setSaveError(null)
    setSaveSuccess(null)

    const errors = validateCompanyProfilePatch(allowedCompanyPatch, locale)
    setFieldErrors(errors)
    if (Object.keys(errors).length > 0) return

    setSaving(true)
    try {
      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 200))
        const nextCustomer = { ...profile.customer, ...allowedCompanyPatch }
        setProfile({ ...profile, customer: nextCustomer })
        setCompanyDraft(createCompanyDraftFromProfile(nextCustomer))
        if (allowedCompanyPatch.companyName) {
          onCompanyNameUpdated?.(allowedCompanyPatch.companyName)
        }
        setSaveSuccess(
          ar ? "تم حفظ بيانات الشركة المسموح بتعديلها بنجاح." : "Company details updated successfully.",
        )
        return
      }

      await apiClient.updatePortalProfile(allowedCompanyPatch)
      const nextCustomer = { ...profile.customer, ...allowedCompanyPatch }
      setProfile({ ...profile, customer: nextCustomer })
      setCompanyDraft(createCompanyDraftFromProfile(nextCustomer))
      if (allowedCompanyPatch.companyName) {
        onCompanyNameUpdated?.(allowedCompanyPatch.companyName)
      }
      setSaveSuccess(
        ar ? "تم حفظ تعديلات الشركة على الخادم بنجاح." : "Company profile saved on server.",
      )
    } catch (err) {
      if (err instanceof NileLinkApiError && err.code === "session_expired") {
        onSessionExpired?.()
      }
      setSaveError(
        err instanceof NileLinkApiError && err.serverMessage
          ? err.serverMessage
          : ar
            ? "تعذر حفظ بيانات الشركة. تأكد من صلاحية الحساب."
            : "Could not save company info. Verify your permissions.",
      )
    } finally {
      setSaving(false)
    }
  }

  const handleCancelCompany = () => {
    if (!profile?.customer) return
    setCompanyDraft(createCompanyDraftFromProfile(profile.customer))
    setFieldErrors({})
    setSaveError(null)
    setSaveSuccess(null)
  }

  const statusTone =
    profile?.customer?.accountStatus === "active"
      ? "positive"
      : profile?.customer?.accountStatus === "warning"
        ? "warning"
        : profile?.customer?.accountStatus === "inactive"
          ? "danger"
          : "info"

  const statusLabel =
    profile?.customer?.accountStatus === "active"
      ? ar
        ? "حساب معتمد"
        : "Active"
      : profile?.customer?.accountStatus === "warning"
        ? ar
          ? "تنبيه مستندات"
          : "Warning"
        : profile?.customer?.accountStatus === "under_review"
          ? ar
            ? "قيد المراجعة"
            : "Under review"
          : ar
            ? "غير موثّق"
            : "Unverified"

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      <FigmaBackHeader
        title={ar ? "بيانات الشركة" : "Company info"}
        locale={locale}
        resolvedTheme={resolvedTheme}
        onBackPress={onBack}
        trailingIcon={resolvedTheme === "dark" ? "sun" : "moon"}
        trailingLabel={resolvedTheme === "dark" ? "Light theme" : "Dark theme"}
        onTrailingPress={() => onChangeThemeMode(resolvedTheme === "dark" ? "light" : "dark")}
      />

      <View
        style={[
          styles.subToolbar,
          { flexDirection: rowDirection, borderBottomColor: palette.border },
        ]}
      >
        <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} style={styles.flexOne}>
          {permissions.canEditCompanyFields
            ? ar
              ? "الحقول القانونية للقراءة فقط · يمكنك تعديل بيانات التعريف والعنوان"
              : "Legal fields are read-only · Editable business details enabled"
            : ar
              ? "حساب فرعي — عرض بيانات الشركة فقط (التعديل متاح لمدير الحساب)"
              : "Sub-account — view-only mode (Company Admin required to edit)"}
        </AppText>
        <Pressable
          accessibilityRole="button"
          onPress={() => onChangeLocale(ar ? "en" : "ar")}
          style={[
            styles.langPill,
            { backgroundColor: palette.card, borderColor: palette.borderStrong },
          ]}
        >
          <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
            {ar ? "EN" : "ع"}
          </AppText>
        </Pressable>
      </View>

      <ScrollView
        style={styles.root}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {loading ? (
          <LoadingSkeletonState resolvedTheme={resolvedTheme} variant="list" rows={4} />
        ) : loadError || !profile?.customer ? (
          <ErrorStateView
            title={ar ? "تعذر تحميل بيانات الشركة" : "Company info unavailable"}
            description={loadError || (ar ? "أعد المحاولة لاحقًا." : "Please retry.")}
            retryLabel={ar ? "إعادة المحاولة" : "Retry"}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onRetry={() => void loadFromServer()}
          />
        ) : (
          <>
            {/* Dark Obsidian Company Hero Card */}
            <View style={[styles.heroCard, { backgroundColor: heroBg }]}>
              <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
                <View style={styles.flexOne}>
                  {profile.customer.customerCode ? (
                    <AppText variant="mono" locale="en" resolvedTheme="dark" latinDigits style={{ color: "#df7b4f", textAlign }}>
                      {profile.customer.customerCode}
                    </AppText>
                  ) : null}
                  <AppText variant="h2" locale={locale} resolvedTheme="dark" style={{ color: heroText }}>
                    {profile.customer.companyName}
                  </AppText>
                </View>
                <StatusBadge
                  label={statusLabel}
                  tone={statusTone}
                  locale={locale}
                  resolvedTheme="dark"
                />
              </View>

              <View style={[styles.opsGrid, { flexDirection: rowDirection }]}>
                <View style={styles.opsTile}>
                  <AppText variant="h2" locale="en" resolvedTheme="dark" latinDigits style={{ color: heroText }}>
                    {profile.operations.totalShipments}
                  </AppText>
                  <AppText variant="caption" locale={locale} resolvedTheme="dark" style={{ color: heroMuted }}>
                    {ar ? "إجمالي الطلبات" : "Total"}
                  </AppText>
                </View>
                <View style={styles.opsTile}>
                  <AppText variant="h2" locale="en" resolvedTheme="dark" latinDigits style={{ color: "#df7b4f" }}>
                    {profile.operations.activeShipments}
                  </AppText>
                  <AppText variant="caption" locale={locale} resolvedTheme="dark" style={{ color: heroMuted }}>
                    {ar ? "النشطة" : "Active"}
                  </AppText>
                </View>
                <View style={styles.opsTile}>
                  <AppText variant="h2" locale="en" resolvedTheme="dark" latinDigits style={{ color: heroText }}>
                    {profile.operations.deliveredShipments}
                  </AppText>
                  <AppText variant="caption" locale={locale} resolvedTheme="dark" style={{ color: heroMuted }}>
                    {ar ? "المكتملة" : "Completed"}
                  </AppText>
                </View>
              </View>
            </View>

            {/* Legal & Compliance Read-Only Fields Card */}
            <View
              style={[
                styles.card,
                { backgroundColor: palette.card, borderColor: palette.border },
              ]}
            >
              <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
                <View style={[styles.inlineRow, { flexDirection: rowDirection }]}>
                  <AppIcon name="shield-check" size={18} color={palette.accent} />
                  <AppText variant="title" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                    {ar ? "البيانات القانونية" : "Legal & compliance"}
                  </AppText>
                </View>
                <StatusBadge
                  label={ar ? "للقراءة فقط" : "Read-only"}
                  tone="neutral"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                />
              </View>

              {[
                {
                  arLabel: "رقم السجل التجاري",
                  enLabel: "Commercial Register No.",
                  value: profile.customer.commercialRegisterNumber || "—",
                },
                {
                  arLabel: "رقم البطاقة الضريبية",
                  enLabel: "Tax Card No.",
                  value: profile.customer.taxCardNumber || "—",
                },
                {
                  arLabel: "البريد الرسمي للشركة",
                  enLabel: "Official Company Email",
                  value: profile.customer.contactEmail || "—",
                },
                {
                  arLabel: "هاتف الشركة الرسمي",
                  enLabel: "Official Company Phone",
                  value: profile.customer.contactPhone || "—",
                },
                {
                  arLabel: "الحد الأقصى لمستندات الشركة",
                  enLabel: "Account Document Quota",
                  value: `${profile.customer.maxAllowedDocuments}`,
                },
              ].map((row) => (
                <View
                  key={row.enLabel}
                  style={[
                    styles.legalRow,
                    {
                      flexDirection: rowDirection,
                      backgroundColor: palette.surface,
                      borderColor: palette.border,
                    },
                  ]}
                >
                  <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                    {ar ? row.arLabel : row.enLabel}
                  </AppText>
                  <AppText variant="mono" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                    {row.value}
                  </AppText>
                </View>
              ))}

              <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
                {ar
                  ? "لتعديل السجل التجاري أو البطاقة الضريبية، ارفع المستند المحدّث من قسم المستندات ليراجعه فريق الامتثال."
                  : "To update legal registration numbers, upload updated documents for NileLink compliance review."}
              </AppText>
            </View>

            {/* Editable Business Details Card (Admin-only) */}
            <View
              style={[
                styles.card,
                { backgroundColor: palette.card, borderColor: palette.border },
              ]}
            >
              <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
                <AppText variant="title" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                  {ar ? "بيانات الشركة" : "Business details"}
                </AppText>
                <StatusBadge
                  label={
                    permissions.canEditCompanyFields
                      ? ar
                        ? "قابل للتعديل"
                        : "Editable"
                      : ar
                        ? "للعرض فقط"
                        : "View only"
                  }
                  tone={permissions.canEditCompanyFields ? "info" : "warning"}
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                />
              </View>

              {!permissions.canEditCompanyFields ? (
                <StateBanner
                  tone="warning"
                  message={
                    ar
                      ? "تعديل بيانات الشركة متاح لمدير حساب الشركة فقط. أي محاولة تعديل غير مصرح بها يرفضها الخادم (403)."
                      : "Only the Company Admin can edit company details. Unauthorized updates are rejected by the server (403)."
                  }
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                />
              ) : null}

              {saveError ? (
                <StateBanner
                  tone="danger"
                  message={saveError}
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                />
              ) : null}

              {saveSuccess ? (
                <StateBanner
                  tone="positive"
                  message={saveSuccess}
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                />
              ) : null}

              {(
                [
                  { key: "companyName", arLabel: "اسم الشركة", enLabel: "Company name" },
                  { key: "industry", arLabel: "النشاط التجاري", enLabel: "Industry" },
                  { key: "country", arLabel: "الدولة", enLabel: "Country" },
                  { key: "city", arLabel: "المدينة", enLabel: "City" },
                  { key: "address", arLabel: "العنوان", enLabel: "Address" },
                ] as Array<{ key: keyof CompanyProfileEditDraft; arLabel: string; enLabel: string }>
              ).map((field) => {
                const err = fieldErrors[field.key]
                return (
                  <View key={field.key} style={styles.field}>
                    <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                      {ar ? field.arLabel : field.enLabel}
                    </AppText>
                    <View
                      style={[
                        styles.inputBox,
                        {
                          backgroundColor: permissions.canEditCompanyFields
                            ? palette.surface
                            : palette.canvas,
                          borderColor: err ? palette.danger : palette.borderStrong,
                          opacity: permissions.canEditCompanyFields ? 1 : 0.72,
                        },
                      ]}
                    >
                      <TextInput
                        value={companyDraft[field.key]}
                        editable={permissions.canEditCompanyFields && !saving}
                        onChangeText={(val) => {
                          setCompanyDraft((prev) => ({ ...prev, [field.key]: val }))
                          setFieldErrors((prev) => ({ ...prev, [field.key]: undefined }))
                        }}
                        placeholder={ar ? field.arLabel : field.enLabel}
                        placeholderTextColor={palette.textTertiary}
                        style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
                      />
                    </View>
                    {err ? (
                      <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
                        {err}
                      </AppText>
                    ) : null}
                  </View>
                )
              })}
            </View>
          </>
        )}
      </ScrollView>

      {permissions.canEditCompanyFields && profile?.customer ? (
        <StickyActionBar resolvedTheme={resolvedTheme}>
          <FigmaActionButton
            label={saving ? (ar ? "جارٍ الحفظ..." : "Saving...") : ar ? "حفظ بيانات الشركة" : "Save company info"}
            variant="primary"
            loading={saving}
            disabled={!isDirty || saving}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => void handleSaveCompany()}
          />
          <FigmaActionButton
            label={ar ? "إلغاء التعديلات" : "Discard changes"}
            variant="ghost"
            disabled={!isDirty || saving}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={handleCancelCompany}
          />
        </StickyActionBar>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  subToolbar: {
    paddingHorizontal: LAYOUT.screenPadding,
    paddingBottom: 10,
    alignItems: "center",
    gap: 10,
    borderBottomWidth: 1,
  },
  langPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  scrollContent: {
    paddingHorizontal: LAYOUT.screenPadding,
    paddingTop: 12,
    paddingBottom: 28,
    gap: 14,
  },
  heroCard: {
    borderRadius: 24,
    padding: 18,
    gap: 14,
  },
  opsGrid: {
    gap: 10,
  },
  opsTile: {
    flex: 1,
    borderRadius: 14,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    paddingVertical: 10,
    alignItems: "center",
    gap: 2,
  },
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 15,
    gap: 12,
  },
  rowBetween: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  inlineRow: {
    alignItems: "center",
    gap: 8,
  },
  legalRow: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  field: {
    gap: 5,
  },
  inputBox: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    justifyContent: "center",
  },
  textInput: {
    fontSize: 14,
    paddingVertical: 10,
  },
  flexOne: {
    flex: 1,
  },
})
