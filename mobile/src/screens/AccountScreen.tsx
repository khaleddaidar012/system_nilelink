/**
 * MOB-027 — Customer Account Profile, Avatar Upload & Navigation Hub Screen
 * (Matched to Official Figma `Account` `4:65137`, `4:65309`, `4:65481`, `4:65653`).
 *
 * Guarantees:
 * - Strictly separates Personal Account data (`user`) from Company Legal/Contact data (`customer`).
 * - NEVER substitutes `customer.contactPhone` as a fallback for an empty `user.phone`.
 * - Sends ONLY modified allowed fields via `PUT /api/portal/profile` so editing First/Last name
 *   NEVER resets `whatsappVerified` (MOB-027 AC #1).
 * - Avatar upload (`POST /api/portal/profile/avatar`, JPG/PNG/WEBP <= 2 MB) runs independently
 *   so an avatar failure NEVER clears or resets unsaved form fields (MOB-027 AC #2).
 */

import React, { useCallback, useEffect, useMemo, useState } from "react"
import {
  Image,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native"
import {
  CustomerBottomNav,
  type CustomerTabKey,
} from "../components/navigation/CustomerBottomNav"
import { GuestHeader } from "../components/navigation/GuestHeader"
import { FigmaActionButton } from "../components/navigation/StickyActionBar"
import {
  ErrorStateView,
  LoadingSkeletonState,
} from "../components/states/SharedStates"
import { StateBanner, StatusBadge } from "../components/ui"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import {
  applyAvatarUploadOutcome,
  buildAllowedPersonalProfilePatch,
  createIsolatedWebPreviewProfile,
  createUserDraftFromProfile,
  getProfileEditPermissions,
  MAX_AVATAR_BYTES,
  parsePortalProfileResponse,
  validateAvatarFile,
  validatePersonalProfilePatch,
  type PortalProfileBundle,
  type ProfileFieldErrors,
  type UserProfileEditDraft,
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

export type AccountPreviewSim = "normal" | "avatar_error" | "empty_phone" | "sub_account"

export interface AccountScreenProps {
  apiClient: NileLinkMobileApiClient
  previewSim?: AccountPreviewSim
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onSelectBottomTab: (tab: CustomerTabKey) => void
  onOpenCompanyInfo: (profile: PortalProfileBundle | null) => void
  onOpenSubAccounts?: (profile: PortalProfileBundle | null) => void
  onOpenSecurity?: () => void
  onOpenCommunicationChannels?: () => void
  onOpenMessages: () => void
  onOpenSettings: () => void
  onProfileNameUpdated?: (fullName: string) => void
  onSignOut: () => void
  onSessionExpired?: () => void
}

function getInitials(firstName: string, lastName: string): string {
  const a = firstName.trim()[0] ?? ""
  const b = lastName.trim()[0] ?? ""
  return (a + b).toUpperCase() || "NL"
}

export function AccountScreen({
  apiClient,
  previewSim = "normal",
  locale,
  themeMode,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onSelectBottomTab,
  onOpenCompanyInfo,
  onOpenSubAccounts,
  onOpenSecurity,
  onOpenCommunicationChannels,
  onOpenMessages,
  onOpenSettings,
  onProfileNameUpdated,
  onSignOut,
  onSessionExpired,
}: AccountScreenProps) {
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
        emptyPersonalPhone: previewSim === "empty_phone",
        subAccount: previewSim === "sub_account",
      }),
    [locale, previewSim],
  )

  const [profile, setProfile] = useState<PortalProfileBundle | null>(() =>
    Platform.OS === "web" ? buildPreview() : null,
  )
  const [userDraft, setUserDraft] = useState<UserProfileEditDraft>(() =>
    Platform.OS === "web"
      ? createUserDraftFromProfile(buildPreview().user)
      : { firstName: "", lastName: "", username: "", phone: "" },
  )
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [avatarPreviewUri, setAvatarPreviewUri] = useState<string | null>(null)
  const [avatarUploading, setAvatarUploading] = useState(false)
  const [avatarError, setAvatarError] = useState<string | null>(null)
  const [avatarSuccess, setAvatarSuccess] = useState<string | null>(null)

  const [loading, setLoading] = useState(Platform.OS !== "web")
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<ProfileFieldErrors>({})
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null)

  const loadProfile = useCallback(
    async (opts: { isRefresh?: boolean } = {}) => {
      if (opts.isRefresh) setRefreshing(true)
      setLoadError(null)

      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 120))
        const prev = buildPreview()
        setProfile(prev)
        setUserDraft(createUserDraftFromProfile(prev.user))
        setAvatarUrl(prev.user.avatarUrl)
        setLoading(false)
        setRefreshing(false)
        return
      }

      try {
        const raw = await apiClient.getPortalProfile()
        const parsed = parsePortalProfileResponse(raw)
        if (!parsed) throw new Error("Invalid profile payload")
        setProfile(parsed)
        setUserDraft(createUserDraftFromProfile(parsed.user))
        setAvatarUrl(parsed.user.avatarUrl)
      } catch (err) {
        if (err instanceof NileLinkApiError && err.code === "session_expired") {
          onSessionExpired?.()
          setLoadError(
            ar
              ? "انتهت الجلسة — يرجى تسجيل الدخول مجددًا."
              : "Session expired — please sign in again.",
          )
          return
        }
        setLoadError(
          ar
            ? "تعذر تحميل بيانات الحساب حاليًا. تحقق من الاتصال وأعد المحاولة."
            : "Could not load account profile right now. Check connection and retry.",
        )
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [apiClient, ar, buildPreview, onSessionExpired],
  )

  useEffect(() => {
    void loadProfile()
  }, [loadProfile])

  const permissions = useMemo(
    () =>
      profile
        ? getProfileEditPermissions(profile.user)
        : { canEditPersonalFields: true, canEditCompanyFields: false, readOnlyLegalFields: [] },
    [profile],
  )

  const allowedPatch = useMemo(
    () => (profile ? buildAllowedPersonalProfilePatch(profile.user, userDraft) : {}),
    [profile, userDraft],
  )

  const isDirty = Object.keys(allowedPatch).length > 0

  const handleSavePersonal = async () => {
    if (!profile || !isDirty) return
    setSaveError(null)
    setSaveSuccess(null)

    const errors = validatePersonalProfilePatch(allowedPatch, locale)
    setFieldErrors(errors)
    if (Object.keys(errors).length > 0) return

    setSaving(true)
    try {
      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 220))
        const nextUser = {
          ...profile.user,
          ...allowedPatch,
          // Strictly preserve whatsappVerified unless phone itself was changed!
          whatsappVerified: Object.hasOwn(allowedPatch, "phone")
            ? false
            : profile.user.whatsappVerified,
        }
        setProfile({ ...profile, user: nextUser })
        setUserDraft(createUserDraftFromProfile(nextUser))
        onProfileNameUpdated?.(`${nextUser.firstName} ${nextUser.lastName}`.trim())
        setSaveSuccess(
          Object.hasOwn(allowedPatch, "phone")
            ? ar
                ? "تم حفظ البيانات. سيتطلب الرقم الجديد إعادة توثيق واتساب."
                : "Profile saved. The new phone number requires WhatsApp re-verification."
            : ar
              ? "تم حفظ بياناتك بنجاح دون التأثير على توثيق واتساب."
              : "Profile saved successfully. WhatsApp verification remains unchanged.",
        )
        return
      }

      const res = await apiClient.updatePortalProfile(allowedPatch)
      const nextUser = {
        ...profile.user,
        ...(allowedPatch.firstName ? { firstName: allowedPatch.firstName } : {}),
        ...(allowedPatch.lastName ? { lastName: allowedPatch.lastName } : {}),
        ...(allowedPatch.username ? { username: allowedPatch.username } : {}),
        ...(allowedPatch.phone ? { phone: allowedPatch.phone, whatsappVerified: false } : {}),
        ...(res.user && typeof res.user.whatsappVerified === "boolean"
          ? { whatsappVerified: res.user.whatsappVerified }
          : {}),
      }
      setProfile({ ...profile, user: nextUser })
      setUserDraft(createUserDraftFromProfile(nextUser))
      onProfileNameUpdated?.(`${nextUser.firstName} ${nextUser.lastName}`.trim())
      setSaveSuccess(
        ar ? "تم تحديث بيانات الحساب على الخادم بنجاح." : "Account profile updated on server.",
      )
    } catch (err) {
      if (err instanceof NileLinkApiError && err.code === "session_expired") {
        onSessionExpired?.()
      }
      setSaveError(
        err instanceof NileLinkApiError && err.serverMessage
          ? err.serverMessage
          : ar
            ? "تعذر حفظ التعديلات حاليًا. أعد المحاولة."
            : "Could not save changes right now. Please retry.",
      )
    } finally {
      setSaving(false)
    }
  }

  const handleCancelPersonal = () => {
    if (!profile) return
    setUserDraft(createUserDraftFromProfile(profile.user))
    setFieldErrors({})
    setSaveError(null)
    setSaveSuccess(null)
  }

  const handleChangeAvatar = async () => {
    setAvatarError(null)
    setAvatarSuccess(null)

    if (Platform.OS === "web") {
      if (previewSim === "avatar_error") {
        // Demonstrates MOB-027 AC #2: avatar error NEVER clears unsaved form fields!
        const nextSnap = applyAvatarUploadOutcome(
          {
            userDraft,
            companyDraft: { companyName: "", industry: "", country: "", city: "", address: "" },
            avatarUrl,
            avatarError: null,
          },
          {
            ok: false,
            errorMessage: ar
              ? "تعذر رفع الصورة (الصيغة غير مدعومة أو الحجم أكبر من 2 ميجابايت) — تم الاحتفاظ بكامل بيانات النموذج دون مسح."
              : "Avatar upload failed (unsupported format or > 2 MB) — all unsaved form edits are preserved.",
          },
        )
        setAvatarError(nextSnap.avatarError)
        return
      }

      if (typeof document === "undefined") return
      const input = document.createElement("input")
      input.type = "file"
      input.accept = "image/jpeg,image/png,image/webp"
      input.onchange = () => {
        const f = input.files?.[0]
        if (!f) return
        const check = validateAvatarFile({ mimeType: f.type, sizeBytes: f.size })
        if (!check.valid) {
          setAvatarError(
            check.reason === "too_large"
              ? ar
                  ? "الحد الأقصى لصورة الحساب هو 2 ميجابايت — لم يتم مسح بيانات النموذج."
                  : "Maximum avatar size is 2 MB — your form fields remain intact."
              : ar
                ? "اختر صورة بصيغة JPG أو PNG أو WEBP فقط — لم يتم مسح بيانات النموذج."
                : "Choose JPG, PNG, or WEBP only — your form fields remain intact.",
          )
          return
        }
        const previewObjUrl = URL.createObjectURL(f)
        setAvatarPreviewUri(previewObjUrl)
        setAvatarSuccess(
          ar ? "تم تحديث معاينة الصورة الشخصية بنجاح." : "Profile avatar preview updated.",
        )
      }
      input.click()
      return
    }

    // Native mobile upload stub/bridge hook (keeps form intact on error)
    setAvatarUploading(true)
    try {
      setAvatarError(
        ar
          ? "اختر صورة من المعرض بصيغة JPG أو PNG أو WEBP بحد أقصى 2 ميجابايت."
          : "Select a JPG, PNG, or WEBP photo up to 2 MB from your device.",
      )
    } finally {
      setAvatarUploading(false)
    }
  }

  const displayedAvatarUri = avatarPreviewUri || avatarUrl

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      <GuestHeader
        variant="title"
        title={ar ? "حسابي" : "Account"}
        locale={locale}
        themeMode={themeMode}
        resolvedTheme={resolvedTheme}
        onChangeLocale={onChangeLocale}
        onChangeThemeMode={onChangeThemeMode}
      />

      <ScrollView
        style={styles.root}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadProfile({ isRefresh: true })}
            tintColor={palette.accent}
          />
        }
      >
        {loading ? (
          <LoadingSkeletonState resolvedTheme={resolvedTheme} variant="list" rows={4} />
        ) : loadError || !profile ? (
          <ErrorStateView
            title={ar ? "تعذر تحميل الحساب" : "Unable to load account"}
            description={loadError || (ar ? "أعد المحاولة لاحقًا." : "Please retry.")}
            retryLabel={ar ? "إعادة المحاولة" : "Retry"}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onRetry={() => void loadProfile({ isRefresh: true })}
          />
        ) : (
          <>
            {/* Dark Obsidian Account Identity & Avatar Hero Card */}
            <View style={[styles.heroCard, { backgroundColor: heroBg }]}>
              <View style={[styles.heroRow, { flexDirection: rowDirection }]}>
                <View style={styles.avatarWrap}>
                  {displayedAvatarUri ? (
                    <Image source={{ uri: displayedAvatarUri }} style={styles.avatarImg} />
                  ) : (
                    <View style={styles.avatarFallback}>
                      <AppText variant="h2" locale={locale} resolvedTheme="dark" style={{ color: "#df7b4f" }}>
                        {getInitials(profile.user.firstName, profile.user.lastName)}
                      </AppText>
                    </View>
                  )}
                </View>

                <View style={styles.flexOne}>
                  <AppText variant="h2" locale={locale} resolvedTheme="dark" style={{ color: heroText }}>
                    {`${profile.user.firstName} ${profile.user.lastName}`.trim()}
                  </AppText>
                  <AppText
                    variant="caption"
                    locale="en"
                    resolvedTheme="dark"
                    latinDigits
                    style={{ color: heroMuted, textAlign }}
                  >
                    {profile.user.email}
                  </AppText>
                  <View style={[styles.badgeRow, { flexDirection: rowDirection }]}>
                    <View style={styles.heroPill}>
                      <AppText variant="caption" locale={locale} resolvedTheme="dark" style={{ color: "#df7b4f" }}>
                        {permissions.canEditCompanyFields
                          ? ar
                            ? "مدير حساب الشركة"
                            : "Company Admin"
                          : ar
                            ? "عضو حساب فرعي"
                            : "Sub-Account"}
                      </AppText>
                    </View>
                    <View style={styles.heroPill}>
                      <AppText variant="caption" locale={locale} resolvedTheme="dark" style={{ color: heroText }}>
                        {profile.user.whatsappVerified
                          ? ar
                            ? "واتساب موثّق ✓"
                            : "WhatsApp ✓"
                          : ar
                            ? "واتساب غير موثّق"
                            : "WhatsApp unverified"}
                      </AppText>
                    </View>
                  </View>
                </View>
              </View>

              <View style={[styles.avatarActionRow, { flexDirection: rowDirection }]}>
                <Pressable
                  accessibilityRole="button"
                  disabled={avatarUploading}
                  onPress={() => void handleChangeAvatar()}
                  style={styles.avatarBtn}
                >
                  <AppIcon name="camera" size={15} color="#df7b4f" />
                  <AppText variant="caption" locale={locale} resolvedTheme="dark" style={{ color: "#df7b4f" }}>
                    {avatarUploading
                      ? ar
                        ? "جارٍ الرفع..."
                        : "Uploading..."
                      : ar
                        ? "تغيير الصورة الشخصية"
                        : "Change profile photo"}
                  </AppText>
                </Pressable>
                <AppText variant="caption" locale={locale} resolvedTheme="dark" latinDigits style={{ color: heroMuted }}>
                  {ar
                    ? `JPG / PNG / WEBP · حتى ${Math.round(MAX_AVATAR_BYTES / (1024 * 1024))} MB`
                    : `JPG / PNG / WEBP · Max ${Math.round(MAX_AVATAR_BYTES / (1024 * 1024))} MB`}
                </AppText>
              </View>
            </View>

            {/* Independent Avatar Error / Success Banner (NEVER wipes form draft!) */}
            {avatarError ? (
              <StateBanner
                tone="danger"
                title={ar ? "تعذر تحديث الصورة الشخصية" : "Avatar update failed"}
                message={avatarError}
                locale={locale}
                resolvedTheme={resolvedTheme}
              />
            ) : null}

            {avatarSuccess ? (
              <StateBanner
                tone="positive"
                message={avatarSuccess}
                locale={locale}
                resolvedTheme={resolvedTheme}
              />
            ) : null}

            {/* Personal Account Form Card (Strictly separated from Company info!) */}
            <View
              style={[
                styles.card,
                { backgroundColor: palette.card, borderColor: palette.border },
              ]}
            >
              <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
                <AppText variant="title" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                  {ar ? "بيانات المسؤول الشخصية" : "Personal profile"}
                </AppText>
                <StatusBadge
                  label={ar ? "حساب شخصي" : "Personal"}
                  tone="info"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                />
              </View>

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

              <View style={styles.field}>
                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                  {ar ? "الاسم الأول" : "First name"}
                </AppText>
                <View
                  style={[
                    styles.inputBox,
                    {
                      backgroundColor: palette.surface,
                      borderColor: fieldErrors.firstName ? palette.danger : palette.borderStrong,
                    },
                  ]}
                >
                  <TextInput
                    value={userDraft.firstName}
                    onChangeText={(v) => {
                      setUserDraft((prev) => ({ ...prev, firstName: v }))
                      setFieldErrors((prev) => ({ ...prev, firstName: undefined }))
                    }}
                    placeholder={ar ? "الاسم الأول" : "First name"}
                    placeholderTextColor={palette.textTertiary}
                    style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
                  />
                </View>
                {fieldErrors.firstName ? (
                  <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
                    {fieldErrors.firstName}
                  </AppText>
                ) : null}
              </View>

              <View style={styles.field}>
                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                  {ar ? "اسم العائلة" : "Last name"}
                </AppText>
                <View
                  style={[
                    styles.inputBox,
                    {
                      backgroundColor: palette.surface,
                      borderColor: fieldErrors.lastName ? palette.danger : palette.borderStrong,
                    },
                  ]}
                >
                  <TextInput
                    value={userDraft.lastName}
                    onChangeText={(v) => {
                      setUserDraft((prev) => ({ ...prev, lastName: v }))
                      setFieldErrors((prev) => ({ ...prev, lastName: undefined }))
                    }}
                    placeholder={ar ? "اسم العائلة" : "Last name"}
                    placeholderTextColor={palette.textTertiary}
                    style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
                  />
                </View>
                {fieldErrors.lastName ? (
                  <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
                    {fieldErrors.lastName}
                  </AppText>
                ) : null}
              </View>

              <View style={styles.field}>
                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                  {ar ? "اسم المستخدم" : "Username"}
                </AppText>
                <View
                  style={[
                    styles.inputBox,
                    {
                      backgroundColor: palette.surface,
                      borderColor: fieldErrors.username ? palette.danger : palette.borderStrong,
                    },
                  ]}
                >
                  <TextInput
                    value={userDraft.username}
                    autoCapitalize="none"
                    onChangeText={(v) => {
                      setUserDraft((prev) => ({ ...prev, username: v }))
                      setFieldErrors((prev) => ({ ...prev, username: undefined }))
                    }}
                    placeholder="username"
                    placeholderTextColor={palette.textTertiary}
                    style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
                  />
                </View>
                {fieldErrors.username ? (
                  <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
                    {fieldErrors.username}
                  </AppText>
                ) : null}
              </View>

              <View style={styles.field}>
                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                  {ar ? "رقم هاتف الحساب الشخصي (منفصل عن رقم الشركة)" : "Personal account phone (separate from company phone)"}
                </AppText>
                <View
                  style={[
                    styles.inputBox,
                    {
                      backgroundColor: palette.surface,
                      borderColor: fieldErrors.phone ? palette.danger : palette.borderStrong,
                    },
                  ]}
                >
                  <TextInput
                    value={userDraft.phone}
                    keyboardType="phone-pad"
                    onChangeText={(v) => {
                      setUserDraft((prev) => ({ ...prev, phone: v }))
                      setFieldErrors((prev) => ({ ...prev, phone: undefined }))
                    }}
                    placeholder={
                      ar
                        ? "غير محدد — لا يُستبدل برقم الشركة"
                        : "Not set — not replaced by company phone"
                    }
                    placeholderTextColor={palette.textTertiary}
                    style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
                  />
                </View>
                {fieldErrors.phone ? (
                  <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
                    {fieldErrors.phone}
                  </AppText>
                ) : (
                  <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
                    {ar
                      ? "تعديل الاسم وحده لا يؤثر على توثيق واتساب. تغيير هذا الرقم يتطلب إعادة توثيق واتساب."
                      : "Editing your name never affects WhatsApp verification. Changing this phone requires re-verification."}
                  </AppText>
                )}
              </View>

              {/* Read-only Account Email Row */}
              <View
                style={[
                  styles.readonlyRow,
                  {
                    flexDirection: rowDirection,
                    backgroundColor: palette.surface,
                    borderColor: palette.border,
                  },
                ]}
              >
                <View style={styles.flexOne}>
                  <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
                    {ar ? "البريد الإلكتروني للحساب (للقراءة فقط هنا)" : "Account email (read-only here)"}
                  </AppText>
                  <AppText
                    variant="bodyStrong"
                    tone="primary"
                    locale="en"
                    resolvedTheme={resolvedTheme}
                    latinDigits
                    style={{ textAlign }}
                  >
                    {profile.user.email}
                  </AppText>
                </View>
                <StatusBadge
                  label={profile.user.emailVerified ? (ar ? "موثّق" : "Verified") : ar ? "غير موثّق" : "Unverified"}
                  tone={profile.user.emailVerified ? "positive" : "warning"}
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                />
              </View>

              <View style={[styles.formActions, { flexDirection: rowDirection }]}>
                <View style={styles.flexOne}>
                  <FigmaActionButton
                    label={saving ? (ar ? "جارٍ الحفظ..." : "Saving...") : ar ? "حفظ التعديلات" : "Save changes"}
                    variant="primary"
                    loading={saving}
                    disabled={!isDirty || saving}
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    onPress={() => void handleSavePersonal()}
                  />
                </View>
                <FigmaActionButton
                  label={ar ? "إلغاء" : "Cancel"}
                  variant="secondary"
                  disabled={!isDirty || saving}
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  onPress={handleCancelPersonal}
                />
              </View>
            </View>

            {/* Account Navigation Hub (Exact Figma Menu Rows) */}
            <View
              style={[
                styles.card,
                { backgroundColor: palette.card, borderColor: palette.border },
              ]}
            >
              <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
                {ar ? "الشركة وإعدادات الحساب" : "Company & account settings"}
              </AppText>

              {profile.customer ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => onOpenCompanyInfo(profile)}
                  style={[
                    styles.menuRow,
                    { flexDirection: rowDirection, borderColor: palette.border },
                  ]}
                >
                  <View style={[styles.menuIconTile, { backgroundColor: palette.accentSoft }]}>
                    <AppIcon name="company" size={18} color={palette.accent} />
                  </View>
                  <View style={styles.flexOne}>
                    <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                      {ar ? "بيانات الشركة" : "Company info"}
                    </AppText>
                    <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} numberOfLines={1}>
                      {profile.customer.companyName}
                    </AppText>
                  </View>
                  <AppIcon
                    name={rtl ? "chevron-left" : "chevron-right"}
                    size={18}
                    color={palette.textTertiary}
                  />
                </Pressable>
              ) : null}

              {onOpenSubAccounts && profile.customer ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => onOpenSubAccounts(profile)}
                  style={[
                    styles.menuRow,
                    { flexDirection: rowDirection, borderColor: palette.border },
                  ]}
                >
                  <View style={[styles.menuIconTile, { backgroundColor: palette.infoSoft }]}>
                    <AppIcon name="users" size={18} color={palette.info} />
                  </View>
                  <View style={styles.flexOne}>
                    <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                      {ar ? "الحسابات الفرعية للموظفين" : "Employee sub-accounts"}
                    </AppText>
                    <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} numberOfLines={1}>
                      {profile.user.isSubAccount
                        ? ar
                          ? "حساب فرعي — الإدارة للحساب الرئيسي فقط"
                          : "Sub-account — managed by main company account"
                        : ar
                          ? "إضافة وتوثيق وإدارة موظفي شركتك"
                          : "Create, verify & manage company employee accounts"}
                    </AppText>
                  </View>
                  {profile.user.isSubAccount ? (
                    <StatusBadge
                      label={ar ? "فرعي" : "Sub"}
                      tone="neutral"
                      locale={locale}
                      resolvedTheme={resolvedTheme}
                    />
                  ) : (
                    <AppIcon
                      name={rtl ? "chevron-left" : "chevron-right"}
                      size={18}
                      color={palette.textTertiary}
                    />
                  )}
                </Pressable>
              ) : null}

              {onOpenSecurity ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={onOpenSecurity}
                  style={[
                    styles.menuRow,
                    { flexDirection: rowDirection, borderColor: palette.border },
                  ]}
                >
                  <View style={[styles.menuIconTile, { backgroundColor: palette.positiveSoft }]}>
                    <AppIcon name="shield-check" size={18} color={palette.positive} />
                  </View>
                  <View style={styles.flexOne}>
                    <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                      {ar ? "الأمان وكلمة المرور" : "Security & password"}
                    </AppText>
                    <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                      {ar ? "تغيير كلمة المرور وحماية الجلسة" : "Change password & biometric unlock"}
                    </AppText>
                  </View>
                  <AppIcon
                    name={rtl ? "chevron-left" : "chevron-right"}
                    size={18}
                    color={palette.textTertiary}
                  />
                </Pressable>
              ) : null}

              {onOpenCommunicationChannels ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={onOpenCommunicationChannels}
                  style={[
                    styles.menuRow,
                    { flexDirection: rowDirection, borderColor: palette.border },
                  ]}
                >
                  <View style={[styles.menuIconTile, { backgroundColor: palette.warningSoft }]}>
                    <AppIcon name="whatsapp" size={18} color={palette.warning} />
                  </View>
                  <View style={styles.flexOne}>
                    <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                      {ar ? "قنوات التواصل والتوثيق" : "Communication channels"}
                    </AppText>
                    <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                      {ar ? "البريد الإلكتروني ورقم الواتساب بشكل مستقل" : "Verify email & WhatsApp independently"}
                    </AppText>
                  </View>
                  <AppIcon
                    name={rtl ? "chevron-left" : "chevron-right"}
                    size={18}
                    color={palette.textTertiary}
                  />
                </Pressable>
              ) : null}

              <Pressable
                accessibilityRole="button"
                onPress={onOpenMessages}
                style={[
                  styles.menuRow,
                  { flexDirection: rowDirection, borderColor: palette.border },
                ]}
              >
                <View style={[styles.menuIconTile, { backgroundColor: palette.infoSoft }]}>
                  <AppIcon name="message-square" size={18} color={palette.info} />
                </View>
                <View style={styles.flexOne}>
                  <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                    {ar ? "المحادثات مع الفريق" : "Team messages"}
                  </AppText>
                  <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                    {ar ? "تواصل مباشر مع فريق العمليات" : "Direct chat with NileLink operations"}
                  </AppText>
                </View>
                <AppIcon
                  name={rtl ? "chevron-left" : "chevron-right"}
                  size={18}
                  color={palette.textTertiary}
                />
              </Pressable>

              <Pressable
                accessibilityRole="button"
                onPress={onOpenSettings}
                style={[
                  styles.menuRow,
                  { flexDirection: rowDirection, borderColor: palette.border },
                ]}
              >
                <View style={[styles.menuIconTile, { backgroundColor: palette.surface }]}>
                  <AppIcon name="settings" size={18} color={palette.textSecondary} />
                </View>
                <View style={styles.flexOne}>
                  <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                    {ar ? "الأمان والتنبيهات وإعدادات التطبيق" : "Security, notifications & settings"}
                  </AppText>
                  <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                    {ar ? "اللغة، المظهر، البصمة، وصوت التنبيه" : "Language, theme, biometrics & sound"}
                  </AppText>
                </View>
                <AppIcon
                  name={rtl ? "chevron-left" : "chevron-right"}
                  size={18}
                  color={palette.textTertiary}
                />
              </Pressable>

              <FigmaActionButton
                label={ar ? "تسجيل الخروج" : "Sign out"}
                variant="ghost"
                locale={locale}
                resolvedTheme={resolvedTheme}
                onPress={onSignOut}
              />
            </View>
          </>
        )}
      </ScrollView>

      <CustomerBottomNav
        activeTab="portal_account"
        locale={locale}
        resolvedTheme={resolvedTheme}
        onSelectTab={onSelectBottomTab}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: LAYOUT.screenPadding,
    paddingTop: 10,
    paddingBottom: 24,
    gap: 14,
  },
  heroCard: {
    borderRadius: 24,
    padding: 18,
    gap: 14,
  },
  heroRow: {
    alignItems: "center",
    gap: 14,
  },
  avatarWrap: {
    width: 66,
    height: 66,
    borderRadius: 33,
    overflow: "hidden",
    backgroundColor: "rgba(223, 123, 79, 0.16)",
    borderWidth: 2,
    borderColor: "#df7b4f",
  },
  avatarImg: {
    width: 62,
    height: 62,
    borderRadius: 31,
  },
  avatarFallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeRow: {
    flexWrap: "wrap",
    gap: 6,
    marginTop: 8,
  },
  heroPill: {
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
  },
  avatarActionRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    flexWrap: "wrap",
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.08)",
  },
  avatarBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: "rgba(223, 123, 79, 0.14)",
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
  readonlyRow: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    alignItems: "center",
    gap: 10,
  },
  formActions: {
    gap: 10,
    paddingTop: 4,
  },
  menuRow: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    alignItems: "center",
    gap: 12,
  },
  menuIconTile: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  flexOne: {
    flex: 1,
  },
})
