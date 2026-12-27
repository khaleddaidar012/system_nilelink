/**
 * MOB-012 — Account Channel Verification, Setup Checklist, Under Review & Verified Screen
 * (Aligned to Official NileLink Figma:
 *  - `Register · Verify email & WhatsApp`
 *  - `New account · Setup checklist`
 *  - `New account · Under review`
 *  - `New account · Verified`)
 *
 * Security & backend guarantees:
 * - Email (`POST /api/auth/send-otp` + `/api/auth/verify-otp`) and WhatsApp are strictly
 *   independent — verifying one never updates the other, and cross-channel codes fail.
 * - Stage transitions are driven STRICTLY by server truth (`GET /api/auth/me`,
 *   `GET /api/auth/verification-status`, `GET /api/portal/documents`); customers can NEVER
 *   bypass staff compliance review locally, and restarting the app resumes the exact stage.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native"
import { GuestHeader } from "../components/navigation/GuestHeader"
import { FigmaActionButton, StickyActionBar } from "../components/navigation/StickyActionBar"
import { LoadingSkeletonState } from "../components/states/SharedStates"
import { BottomSheet, StateBanner } from "../components/ui"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import {
  buildIsolatedWebPreviewOnboardingSnapshot,
  buildOnboardingDocumentChecklist,
  computeOnboardingProgress,
  IndependentChannelVerificationGuard,
  PREVIEW_EMAIL_OTP_CODE,
  PREVIEW_WHATSAPP_OTP_CODE,
  resolveAccountOnboardingStage,
  type AccountOnboardingStage,
  type ChecklistDocumentRow,
  type OnboardingDocumentRecord,
  type ServerOnboardingSnapshot,
  type VerificationChannel,
} from "../auth/accountOnboardingCore"
import { normalizeOtpCodeInput } from "../auth/authSessionCore"
import { NILELINK_PUBLIC_CONTACT } from "../guest/servicesCatalogCore"
import { isRtlLocale, type AppLocale } from "../i18n/translations"
import { NileLinkApiError, type NileLinkMobileApiClient } from "../services/apiClient"
import { formatDateDMY } from "../theme/formatting"
import type { DocumentUploadContext } from "../portal/documentsCore"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  type ResolvedTheme,
  type ThemeMode,
} from "../theme/tokens"

export interface AccountOnboardingScreenProps {
  apiClient: NileLinkMobileApiClient
  initialPreviewStage?: AccountOnboardingStage | null
  companyNameFallback?: string | null
  emailFallback?: string | null
  recentUploadedDocs?: OnboardingDocumentRecord[]
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onLaunchDocumentUpload?: (context: DocumentUploadContext) => void
  onApprovedEnterPortal: () => void
  onSignOut: () => void
}

function mapRawDocumentsToOnboarding(raw: Record<string, unknown>): OnboardingDocumentRecord[] {
  const list = Array.isArray(raw.documents)
    ? raw.documents
    : Array.isArray(raw.data)
      ? raw.data
      : []
  const allowed = new Set(["pending_review", "approved", "expiring_soon", "rejected", "expired"])
  return list
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item) => ({
      id: String(item.id ?? item._id ?? ""),
      category: String(item.category ?? "other"),
      title: typeof item.title === "string" ? item.title : undefined,
      fileName: typeof item.fileName === "string" ? item.fileName : undefined,
      status: allowed.has(String(item.status ?? ""))
        ? (String(item.status) as OnboardingDocumentRecord["status"])
        : "pending_review",
      rejectionReason: typeof item.rejectionReason === "string" ? item.rejectionReason : null,
      expiryDate: typeof item.expiryDate === "string" ? item.expiryDate : null,
    }))
    .filter((d) => Boolean(d.id))
}

export function AccountOnboardingScreen({
  apiClient,
  initialPreviewStage = null,
  companyNameFallback = null,
  emailFallback = null,
  recentUploadedDocs = [],
  locale,
  themeMode,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onLaunchDocumentUpload,
  onApprovedEnterPortal,
  onSignOut,
}: AccountOnboardingScreenProps) {
  const palette = getPalette(resolvedTheme)
  const heroBg = resolvedTheme === "dark" ? "#1e1c1a" : "#161616"
  const heroText = "#f2eee6"
  const heroMuted = "#b8b0a4"
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"

  const [snapshot, setSnapshot] = useState<ServerOnboardingSnapshot | null>(() => {
    if (Platform.OS === "web") {
      return buildIsolatedWebPreviewOnboardingSnapshot(initialPreviewStage ?? "verify_contact")
    }
    return null
  })
  const [loading, setLoading] = useState(Platform.OS !== "web")
  const [refreshing, setRefreshing] = useState(false)
  const [globalError, setGlobalError] = useState<string | null>(null)
  const [globalInfo, setGlobalInfo] = useState<string | null>(null)

  // Independent Email & WhatsApp OTP states
  const [emailCode, setEmailCode] = useState("")
  const [whatsappCode, setWhatsappCode] = useState("")
  const [emailSent, setEmailSent] = useState(false)
  const [whatsappRequested, setWhatsappRequested] = useState(false)
  const [emailBusy, setEmailBusy] = useState(false)
  const [whatsappBusy, setWhatsappBusy] = useState(false)
  const [emailError, setEmailError] = useState<string | null>(null)
  const [whatsappError, setWhatsappError] = useState<string | null>(null)
  const [emailCooldown, setEmailCooldown] = useState(0)

  // Document upload / re-upload sheet
  const [uploadRow, setUploadRow] = useState<ChecklistDocumentRow | null>(null)
  const [uploadFileName, setUploadFileName] = useState("")

  const previewGuardRef = useRef(
    new IndependentChannelVerificationGuard({
      emailCode: PREVIEW_EMAIL_OTP_CODE,
      whatsappCode: PREVIEW_WHATSAPP_OTP_CODE,
      emailVerified: initialPreviewStage !== null && initialPreviewStage !== "verify_contact",
      whatsappVerified: initialPreviewStage !== null && initialPreviewStage !== "verify_contact",
    }),
  )

  useEffect(() => {
    if (emailCooldown <= 0) return
    const timer = setInterval(() => {
      setEmailCooldown((prev) => Math.max(0, prev - 1))
    }, 1000)
    return () => clearInterval(timer)
  }, [emailCooldown])

  const loadServerState = useCallback(
    async (opts: { isRefresh?: boolean } = {}) => {
      setGlobalError(null)
      if (Platform.OS === "web") {
        if (opts.isRefresh) {
          setRefreshing(true)
          await new Promise((r) => setTimeout(r, 250))
          setRefreshing(false)
          setGlobalInfo(
            locale === "ar"
              ? "تم تحديث الحالة من الخادم."
              : "Status refreshed from server.",
          )
        }
        return
      }

      if (opts.isRefresh) setRefreshing(true)
      else setLoading(true)

      try {
        const [me, ver, docsRes] = await Promise.all([
          apiClient.getAuthMe(),
          apiClient.getVerificationStatus(),
          apiClient.listPortalDocuments().catch(() => ({ documents: [] })),
        ])

        const rawStatus = String(me.customer?.accountStatus ?? "unverified")
        const allowedStatuses = new Set([
          "unverified",
          "under_review",
          "active",
          "warning",
          "inactive",
        ])
        const accountStatus = (
          allowedStatuses.has(rawStatus) ? rawStatus : "unverified"
        ) as ServerOnboardingSnapshot["accountStatus"]

        const customerRecord = me.customer as unknown as Record<string, unknown> | null | undefined
        setSnapshot({
          companyName: me.customer?.companyName ?? companyNameFallback ?? "NileLink Client",
          customerCode:
            typeof customerRecord?.customerCode === "string"
              ? String(customerRecord.customerCode)
              : null,
          accountStatus,
          statusReason:
            typeof customerRecord?.statusReason === "string"
              ? String(customerRecord.statusReason)
              : null,
          verification: {
            email: ver.email || me.user?.email || emailFallback || "",
            phone: ver.phone || "",
            emailVerified: Boolean(ver.emailVerified),
            whatsappVerified: Boolean(ver.whatsappVerified),
            firstName: ver.firstName || me.user?.firstName || "",
            lastName: ver.lastName || me.user?.lastName || "",
          },
          documents: mapRawDocumentsToOnboarding(docsRes),
        })
      } catch (err) {
        if (err instanceof NileLinkApiError && err.code === "network_offline") {
          setGlobalError(
            locale === "ar"
              ? "تعذر الاتصال بالخادم للتحقق من حالة الحساب. أعد المحاولة عند عودة الشبكة."
              : "Unable to reach server for account status. Retry when back online.",
          )
        } else {
          setGlobalError(
            locale === "ar"
              ? "تعذر تحميل حالة التفعيل حاليًا. اسحب للتحديث وأعد المحاولة."
              : "Could not load account verification status. Pull to refresh and retry.",
          )
        }
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [apiClient, companyNameFallback, emailFallback, locale],
  )

  useEffect(() => {
    if (Platform.OS !== "web") {
      void loadServerState()
    }
  }, [loadServerState])

  // MOB-025: Reflect newly server-confirmed checklist uploads returned from Review & Upload screen
  useEffect(() => {
    if (recentUploadedDocs.length === 0) return
    setSnapshot((prev) => {
      if (!prev) return prev
      const merged = [
        ...prev.documents.filter(
          (existing) => !recentUploadedDocs.some((u) => u.category === existing.category),
        ),
        ...recentUploadedDocs,
      ]
      const mandatoryDone = buildOnboardingDocumentChecklist(merged)
        .filter((r) => r.spec.mandatory)
        .every((r) => r.status === "pending_review" || r.status === "approved")
      return {
        ...prev,
        accountStatus:
          prev.accountStatus === "active"
            ? "active"
            : mandatoryDone
              ? "under_review"
              : prev.accountStatus,
        documents: merged,
      }
    })
    if (Platform.OS !== "web") {
      void loadServerState({ isRefresh: true })
    }
  }, [loadServerState, recentUploadedDocs])

  const stage: AccountOnboardingStage = useMemo(() => {
    if (!snapshot) return "verify_contact"
    return resolveAccountOnboardingStage(snapshot)
  }, [snapshot])

  const checklist = useMemo(
    () => (snapshot ? buildOnboardingDocumentChecklist(snapshot.documents) : []),
    [snapshot],
  )

  const progress = useMemo(
    () => (snapshot ? computeOnboardingProgress(snapshot) : { completedSteps: 0, totalSteps: 4, percent: 0 }),
    [snapshot],
  )

  const rejectedMandatory = useMemo(
    () =>
      checklist.filter(
        (row) => row.spec.mandatory && (row.status === "rejected" || row.status === "expired"),
      ),
    [checklist],
  )

  const handleSendOtp = async (channel: VerificationChannel) => {
    setGlobalError(null)
    setGlobalInfo(null)
    if (channel === "email") {
      setEmailError(null)
      setEmailBusy(true)
    } else {
      setWhatsappError(null)
      setWhatsappBusy(true)
    }

    try {
      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 220))
        if (channel === "email") {
          setEmailSent(true)
          setEmailCooldown(60)
          setGlobalInfo(
            locale === "ar"
              ? `تم إرسال رمز تحقق إلى بريدك الإلكتروني (كود المعاينة: ${PREVIEW_EMAIL_OTP_CODE}).`
              : `Verification code sent to your email (preview code: ${PREVIEW_EMAIL_OTP_CODE}).`,
          )
        } else {
          setWhatsappRequested(true)
          setGlobalInfo(
            locale === "ar"
              ? `رمز تأكيد الواتساب جاهز للإدخال (كود المعاينة: ${PREVIEW_WHATSAPP_OTP_CODE}).`
              : `WhatsApp verification code ready (preview code: ${PREVIEW_WHATSAPP_OTP_CODE}).`,
          )
        }
        return
      }

      await apiClient.sendVerificationOtp(channel)
      if (channel === "email") {
        setEmailSent(true)
        setEmailCooldown(60)
        setGlobalInfo(
          locale === "ar"
            ? "تم إرسال رمز تحقق من 6 أرقام إلى بريد شركتك."
            : "A 6-digit verification code has been sent to your business email.",
        )
      } else {
        setWhatsappRequested(true)
        setGlobalInfo(
          locale === "ar"
            ? "أدخل رمز التفعيل المرسل عبر واتساب نايل لينك."
            : "Enter the 6-digit verification code sent via NileLink WhatsApp.",
        )
      }
    } catch (err) {
      const msg =
        err instanceof NileLinkApiError && err.serverMessage
          ? err.serverMessage
          : locale === "ar"
            ? "تعذر إرسال رمز التحقق الآن. حاول مرة أخرى."
            : "Could not dispatch verification code right now. Please try again."
      if (channel === "email") setEmailError(msg)
      else setWhatsappError(msg)
    } finally {
      if (channel === "email") setEmailBusy(false)
      else setWhatsappBusy(false)
    }
  }

  const handleVerifyChannel = async (channel: VerificationChannel) => {
    const raw = channel === "email" ? emailCode : whatsappCode
    const clean = normalizeOtpCodeInput(raw)
    if (clean.length !== 6) {
      const msg =
        locale === "ar"
          ? "أدخل الرمز الكامل المكوّن من 6 أرقام."
          : "Enter the complete 6-digit code."
      if (channel === "email") setEmailError(msg)
      else setWhatsappError(msg)
      return
    }

    setGlobalError(null)
    setGlobalInfo(null)
    if (channel === "email") {
      setEmailError(null)
      setEmailBusy(true)
    } else {
      setWhatsappError(null)
      setWhatsappBusy(true)
    }

    try {
      if (Platform.OS === "web") {
        await new Promise((r) => setTimeout(r, 220))
        const result = previewGuardRef.current.verify(channel, clean)
        if (!result.ok) {
          const errMsg =
            result.reason === "cross_channel_code"
              ? locale === "ar"
                ? "هذا الرمز يخص القناة الأخرى ولا يمكن استخدامه هنا."
                : "This code belongs to the other channel and cannot verify this channel."
              : locale === "ar"
                ? "رمز التحقق غير صحيح أو منتهي الصلاحية."
                : "Invalid or expired verification code."
          if (channel === "email") setEmailError(errMsg)
          else setWhatsappError(errMsg)
          return
        }

        // Update ONLY the verified channel independently!
        setSnapshot((prev) =>
          prev
            ? {
                ...prev,
                verification: {
                  ...prev.verification,
                  emailVerified: result.emailVerified,
                  whatsappVerified: result.whatsappVerified,
                },
              }
            : prev,
        )
        if (channel === "email") setEmailCode("")
        else setWhatsappCode("")
        return
      }

      const res = await apiClient.verifyChannelOtp({ channel, code: clean })
      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              verification: {
                ...prev.verification,
                emailVerified: Boolean(res.emailVerified),
                whatsappVerified: Boolean(res.whatsappVerified),
              },
            }
          : prev,
      )
      if (channel === "email") setEmailCode("")
      else setWhatsappCode("")
      // Re-fetch authoritative server status after verification
      await loadServerState({ isRefresh: true })
    } catch (err) {
      const msg =
        err instanceof NileLinkApiError && err.serverMessage
          ? err.serverMessage
          : locale === "ar"
            ? "رمز التحقق غير صحيح أو منتهي الصلاحية."
            : "Invalid or expired verification code."
      if (channel === "email") setEmailError(msg)
      else setWhatsappError(msg)
    } finally {
      if (channel === "email") setEmailBusy(false)
      else setWhatsappBusy(false)
    }
  }

  const handleOpenWhatsappSupport = () => {
    const clean = NILELINK_PUBLIC_CONTACT.phone.replace(/[^\d]/g, "")
    void Linking.openURL(`https://wa.me/${clean}`)
  }

  const handleConfirmPreviewUpload = () => {
    if (!uploadRow || !snapshot) return
    const nextFile =
      uploadFileName.trim() || `${uploadRow.spec.category}_${new Date().getFullYear()}.pdf`
    // In local browser preview, marks document as `pending_review` (NEVER `approved` — only staff approves!)
    const updatedDocs: OnboardingDocumentRecord[] = [
      ...snapshot.documents.filter((d) => d.category !== uploadRow.spec.category),
      {
        id: `doc_preview_${Date.now()}`,
        category: uploadRow.spec.category,
        title: locale === "ar" ? uploadRow.spec.arTitle : uploadRow.spec.enTitle,
        fileName: nextFile,
        status: "pending_review",
      },
    ]
    const mandatoryDone = buildOnboardingDocumentChecklist(updatedDocs)
      .filter((r) => r.spec.mandatory)
      .every((r) => r.status === "pending_review" || r.status === "approved")

    setSnapshot({
      ...snapshot,
      accountStatus: mandatoryDone ? "under_review" : "unverified",
      statusReason: mandatoryDone
        ? locale === "ar"
          ? "تم استلام جميع المستندات الإلزامية وهي الآن قيد مراجعة فريق الامتثال."
          : "All mandatory documents submitted and now under compliance review."
        : snapshot.statusReason,
      documents: updatedDocs,
    })
    setUploadRow(null)
    setUploadFileName("")
  }

  const headerTitle =
    stage === "verify_contact"
      ? locale === "ar"
        ? "توثيق القنوات"
        : "Verify contact"
      : stage === "setup_checklist"
        ? locale === "ar"
          ? "استكمال تفعيل الحساب"
          : "Setup checklist"
        : stage === "under_review"
          ? locale === "ar"
            ? "حسابك قيد المراجعة"
            : "Under review"
          : locale === "ar"
            ? "تم اعتماد الحساب"
            : "Account verified"

  // ── STAGE 4: NEW ACCOUNT · VERIFIED (Exact Figma celebration layout) ────
  if (!loading && snapshot && stage === "approved") {
    return (
      <View style={[styles.root, { backgroundColor: palette.canvas }]}>
        <GuestHeader
          variant="title"
          title={headerTitle}
          locale={locale}
          themeMode={themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={onChangeLocale}
          onChangeThemeMode={onChangeThemeMode}
        />

        <View style={styles.celebrationCenter}>
          <View style={[styles.celebrationCircle, { backgroundColor: palette.positiveSoft }]}>
            <AppIcon name="check-circle" size={56} color={palette.positive} strokeWidth={1.75} />
          </View>
          <AppText
            variant="h1"
            tone="primary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            align="center"
            style={styles.celebrationTitle}
          >
            {locale === "ar" ? "تم اعتماد حساب شركتك!" : "Your company is verified!"}
          </AppText>
          <AppText
            variant="body"
            tone="secondary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            align="center"
            style={styles.celebrationBody}
          >
            {locale === "ar"
              ? `تمت مراجعة واعتماد مستندات ${snapshot.companyName}. يمكنك الآن إنشاء الطلبات واستلام عروض الأسعار ومتابعة شحناتك بالكامل.`
              : `${snapshot.companyName} is now fully approved. You can submit service requests, review quotes, and track every shipment live.`}
          </AppText>
          {snapshot.customerCode ? (
            <View
              style={[
                styles.codePill,
                { backgroundColor: palette.card, borderColor: palette.border },
              ]}
            >
              <AppText
                variant="mono"
                tone="accent"
                locale="en"
                resolvedTheme={resolvedTheme}
                latinDigits
              >
                {snapshot.customerCode}
              </AppText>
            </View>
          ) : null}
        </View>

        <StickyActionBar resolvedTheme={resolvedTheme}>
          <FigmaActionButton
            label={locale === "ar" ? "الدخول إلى الرئيسية" : "Go to Home"}
            variant="primary"
            icon={rtl ? "arrow-left" : "arrow-right"}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={onApprovedEnterPortal}
          />
        </StickyActionBar>
      </View>
    )
  }

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      <GuestHeader
        variant="title"
        title={headerTitle}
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
            onRefresh={() => void loadServerState({ isRefresh: true })}
            tintColor={palette.accent}
          />
        }
      >
        {loading || !snapshot ? (
          <LoadingSkeletonState resolvedTheme={resolvedTheme} variant="list" rows={4} />
        ) : (
          <>
            {globalError ? (
              <StateBanner
                tone="danger"
                message={globalError}
                locale={locale}
                resolvedTheme={resolvedTheme}
              />
            ) : null}

            {globalInfo ? (
              <StateBanner
                tone="info"
                message={globalInfo}
                locale={locale}
                resolvedTheme={resolvedTheme}
              />
            ) : null}

            {/* ── STAGE 1: REGISTER · VERIFY EMAIL & WHATSAPP ───────────── */}
            {stage === "verify_contact" && (
              <>
                <View
                  style={[
                    styles.iconTile,
                    {
                      backgroundColor: palette.accentSoft,
                      alignSelf: rtl ? "flex-end" : "flex-start",
                    },
                  ]}
                >
                  <AppIcon name="smartphone" size={24} color={palette.accent} />
                </View>

                <View style={styles.headingBlock}>
                  <AppText
                    variant="display"
                    tone="primary"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    style={styles.headline}
                  >
                    {locale === "ar" ? "وثّق البريد والواتساب" : "Verify email & WhatsApp"}
                  </AppText>
                  <AppText
                    variant="body"
                    tone="secondary"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                  >
                    {locale === "ar"
                      ? "كل قناة يتم توثيقها برمز مستقل خاص بها لحماية حساب شركتك."
                      : "Each channel is verified independently with its own dedicated 6-digit code."}
                  </AppText>
                </View>

                {/* Channel A: Business Email Card */}
                <View
                  style={[
                    styles.channelCard,
                    {
                      backgroundColor: palette.card,
                      borderColor: snapshot.verification.emailVerified
                        ? palette.positive
                        : palette.border,
                    },
                  ]}
                >
                  <View style={[styles.channelHeader, { flexDirection: rowDirection }]}>
                    <View
                      style={[
                        styles.smallTile,
                        {
                          backgroundColor: snapshot.verification.emailVerified
                            ? palette.positiveSoft
                            : palette.accentSoft,
                        },
                      ]}
                    >
                      <AppIcon
                        name={snapshot.verification.emailVerified ? "check-circle" : "send"}
                        size={18}
                        color={
                          snapshot.verification.emailVerified ? palette.positive : palette.accent
                        }
                      />
                    </View>
                    <View style={styles.flexOne}>
                      <AppText
                        variant="bodyStrong"
                        tone="primary"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                      >
                        {locale === "ar" ? "البريد الإلكتروني للشركة" : "Business email"}
                      </AppText>
                      <AppText
                        variant="caption"
                        tone="secondary"
                        locale="en"
                        resolvedTheme={resolvedTheme}
                        latinDigits
                        style={{ textAlign }}
                      >
                        {snapshot.verification.email}
                      </AppText>
                    </View>
                    <View
                      style={[
                        styles.statusPill,
                        {
                          backgroundColor: snapshot.verification.emailVerified
                            ? palette.positiveSoft
                            : palette.warningSoft,
                        },
                      ]}
                    >
                      <AppText
                        variant="caption"
                        tone={snapshot.verification.emailVerified ? "positive" : "warning"}
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                      >
                        {snapshot.verification.emailVerified
                          ? locale === "ar"
                            ? "موثّق"
                            : "Verified"
                          : locale === "ar"
                            ? "مطلوب"
                            : "Pending"}
                      </AppText>
                    </View>
                  </View>

                  {!snapshot.verification.emailVerified ? (
                    <View style={styles.channelBody}>
                      {emailError ? (
                        <AppText
                          variant="caption"
                          tone="danger"
                          locale={locale}
                          resolvedTheme={resolvedTheme}
                        >
                          {emailError}
                        </AppText>
                      ) : null}

                      <View style={[styles.otpActionRow, { flexDirection: rowDirection }]}>
                        <View
                          style={[
                            styles.inputBox,
                            styles.flexOne,
                            {
                              backgroundColor: palette.surface,
                              borderColor: emailError ? palette.danger : palette.borderStrong,
                            },
                          ]}
                        >
                          <TextInput
                            value={emailCode}
                            onChangeText={(val) => {
                              setEmailCode(normalizeOtpCodeInput(val))
                              if (emailError) setEmailError(null)
                            }}
                            placeholder={locale === "ar" ? "رمز من 6 أرقام" : "6-digit code"}
                            placeholderTextColor={palette.textTertiary}
                            keyboardType="number-pad"
                            maxLength={6}
                            style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
                          />
                        </View>
                        <Pressable
                          accessibilityRole="button"
                          disabled={emailBusy || emailCooldown > 0}
                          onPress={() => void handleSendOtp("email")}
                          style={[
                            styles.sendChip,
                            {
                              backgroundColor: palette.surface,
                              borderColor: palette.borderStrong,
                              opacity: emailBusy || emailCooldown > 0 ? 0.5 : 1,
                            },
                          ]}
                        >
                          <AppText
                            variant="caption"
                            tone="accent"
                            locale={locale}
                            resolvedTheme={resolvedTheme}
                            latinDigits
                          >
                            {emailCooldown > 0
                              ? `${emailCooldown}s`
                              : emailSent
                                ? locale === "ar"
                                  ? "إعادة الإرسال"
                                  : "Resend"
                                : locale === "ar"
                                  ? "إرسال الرمز"
                                  : "Send code"}
                          </AppText>
                        </Pressable>
                      </View>

                      <FigmaActionButton
                        label={locale === "ar" ? "تأكيد البريد الإلكتروني" : "Verify email"}
                        variant="primary"
                        loading={emailBusy}
                        disabled={emailCode.length !== 6}
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                        onPress={() => void handleVerifyChannel("email")}
                      />
                    </View>
                  ) : null}
                </View>

                {/* Channel B: WhatsApp Card */}
                <View
                  style={[
                    styles.channelCard,
                    {
                      backgroundColor: palette.card,
                      borderColor: snapshot.verification.whatsappVerified
                        ? palette.positive
                        : palette.border,
                    },
                  ]}
                >
                  <View style={[styles.channelHeader, { flexDirection: rowDirection }]}>
                    <View
                      style={[
                        styles.smallTile,
                        {
                          backgroundColor: snapshot.verification.whatsappVerified
                            ? palette.positiveSoft
                            : palette.accentSoft,
                        },
                      ]}
                    >
                      <AppIcon
                        name={snapshot.verification.whatsappVerified ? "check-circle" : "whatsapp"}
                        size={18}
                        color={
                          snapshot.verification.whatsappVerified ? palette.positive : palette.accent
                        }
                      />
                    </View>
                    <View style={styles.flexOne}>
                      <AppText
                        variant="bodyStrong"
                        tone="primary"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                      >
                        {locale === "ar" ? "رقم الواتساب المسجل" : "Registered WhatsApp"}
                      </AppText>
                      <AppText
                        variant="caption"
                        tone="secondary"
                        locale="en"
                        resolvedTheme={resolvedTheme}
                        latinDigits
                        style={{ textAlign }}
                      >
                        {snapshot.verification.phone || "—"}
                      </AppText>
                    </View>
                    <View
                      style={[
                        styles.statusPill,
                        {
                          backgroundColor: snapshot.verification.whatsappVerified
                            ? palette.positiveSoft
                            : palette.warningSoft,
                        },
                      ]}
                    >
                      <AppText
                        variant="caption"
                        tone={snapshot.verification.whatsappVerified ? "positive" : "warning"}
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                      >
                        {snapshot.verification.whatsappVerified
                          ? locale === "ar"
                            ? "موثّق"
                            : "Verified"
                          : locale === "ar"
                            ? "مطلوب"
                            : "Pending"}
                      </AppText>
                    </View>
                  </View>

                  {!snapshot.verification.whatsappVerified ? (
                    <View style={styles.channelBody}>
                      {whatsappError ? (
                        <AppText
                          variant="caption"
                          tone="danger"
                          locale={locale}
                          resolvedTheme={resolvedTheme}
                        >
                          {whatsappError}
                        </AppText>
                      ) : null}

                      <View style={[styles.otpActionRow, { flexDirection: rowDirection }]}>
                        <View
                          style={[
                            styles.inputBox,
                            styles.flexOne,
                            {
                              backgroundColor: palette.surface,
                              borderColor: whatsappError ? palette.danger : palette.borderStrong,
                            },
                          ]}
                        >
                          <TextInput
                            value={whatsappCode}
                            onChangeText={(val) => {
                              setWhatsappCode(normalizeOtpCodeInput(val))
                              if (whatsappError) setWhatsappError(null)
                            }}
                            placeholder={locale === "ar" ? "رمز الواتساب (6 أرقام)" : "6-digit WhatsApp code"}
                            placeholderTextColor={palette.textTertiary}
                            keyboardType="number-pad"
                            maxLength={6}
                            style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
                          />
                        </View>
                        <Pressable
                          accessibilityRole="button"
                          disabled={whatsappBusy}
                          onPress={() => void handleSendOtp("whatsapp")}
                          style={[
                            styles.sendChip,
                            {
                              backgroundColor: palette.surface,
                              borderColor: palette.borderStrong,
                            },
                          ]}
                        >
                          <AppText
                            variant="caption"
                            tone="accent"
                            locale={locale}
                            resolvedTheme={resolvedTheme}
                          >
                            {whatsappRequested
                              ? locale === "ar"
                                ? "إعادة الطلب"
                                : "Request again"
                              : locale === "ar"
                                ? "طلب الرمز"
                                : "Get code"}
                          </AppText>
                        </Pressable>
                      </View>

                      <FigmaActionButton
                        label={locale === "ar" ? "تأكيد الواتساب" : "Verify WhatsApp"}
                        variant="secondary"
                        icon="whatsapp"
                        loading={whatsappBusy}
                        disabled={whatsappCode.length !== 6}
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                        onPress={() => void handleVerifyChannel("whatsapp")}
                      />
                    </View>
                  ) : null}
                </View>
              </>
            )}

            {/* ── STAGE 2: NEW ACCOUNT · SETUP CHECKLIST ────────────────── */}
            {stage === "setup_checklist" && (
              <>
                {/* Dark Hero Setup Progress Card */}
                <View style={[styles.heroCard, { backgroundColor: heroBg }]}>
                  <View style={[styles.heroRow, { flexDirection: rowDirection }]}>
                    <View style={styles.flexOne}>
                      <AppText
                        variant="caption"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                        style={{ color: heroMuted }}
                      >
                        {snapshot.companyName}
                      </AppText>
                      <AppText
                        variant="h2"
                        locale={locale}
                        resolvedTheme={resolvedTheme}
                        style={{ color: heroText }}
                      >
                        {locale === "ar" ? "قائمة تفعيل الحساب" : "Account setup checklist"}
                      </AppText>
                    </View>
                    <AppText
                      variant="h2"
                      locale="en"
                      resolvedTheme={resolvedTheme}
                      latinDigits
                      style={{ color: "#df7b4f" }}
                    >
                      {progress.percent}%
                    </AppText>
                  </View>

                  <View style={styles.progressTrack}>
                    <View
                      style={[
                        styles.progressFill,
                        { width: `${progress.percent}%`, backgroundColor: "#df7b4f" },
                      ]}
                    />
                  </View>

                  <AppText
                    variant="caption"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    latinDigits
                    style={{ color: heroMuted }}
                  >
                    {locale === "ar"
                      ? `اكتمل ${progress.completedSteps} من ${progress.totalSteps} متطلبات أساسية قبل مراجعة الامتثال.`
                      : `${progress.completedSteps} of ${progress.totalSteps} mandatory items completed before compliance review.`}
                  </AppText>
                </View>

                {/* Explicit Rejection / Correction Reason Banner */}
                {rejectedMandatory.length > 0 ? (
                  <StateBanner
                    tone="danger"
                    title={
                      locale === "ar"
                        ? "مطلوب تصحيح وإعادة رفع مستند"
                        : "Document correction required"
                    }
                    message={
                      rejectedMandatory[0]?.rejectionReason ||
                      snapshot.statusReason ||
                      (locale === "ar"
                        ? "أحد المستندات الإلزامية يحتاج إلى إعادة رفع بنسخة واضحة وسارية."
                        : "One of your mandatory documents needs to be re-uploaded clearly.")
                    }
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                  />
                ) : null}

                {/* Verified Channels Summary Row */}
                <View
                  style={[
                    styles.checkRow,
                    {
                      flexDirection: rowDirection,
                      backgroundColor: palette.card,
                      borderColor: palette.border,
                    },
                  ]}
                >
                  <View style={[styles.smallTile, { backgroundColor: palette.positiveSoft }]}>
                    <AppIcon name="check-circle" size={18} color={palette.positive} />
                  </View>
                  <View style={styles.flexOne}>
                    <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                      {locale === "ar" ? "البريد الإلكتروني والواتساب" : "Email & WhatsApp channels"}
                    </AppText>
                    <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                      {locale === "ar" ? "تم توثيق القناتين بنجاح" : "Both communication channels verified"}
                    </AppText>
                  </View>
                  <View style={[styles.statusPill, { backgroundColor: palette.positiveSoft }]}>
                    <AppText variant="caption" tone="positive" locale={locale} resolvedTheme={resolvedTheme}>
                      {locale === "ar" ? "مكتمل" : "Done"}
                    </AppText>
                  </View>
                </View>

                {/* Mandatory & Optional Documents Checklist */}
                <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme}>
                  {locale === "ar" ? "مستندات اعتماد الشركة" : "Company verification documents"}
                </AppText>

                {checklist.map((row) => {
                  const isRejected = row.status === "rejected" || row.status === "expired"
                  const isApproved = row.status === "approved" || row.status === "expiring_soon"
                  const isPending = row.status === "pending_review"
                  const tileBg = isApproved
                    ? palette.positiveSoft
                    : isRejected
                      ? palette.dangerSoft
                      : isPending
                        ? palette.infoSoft
                        : palette.accentSoft
                  const tileColor = isApproved
                    ? palette.positive
                    : isRejected
                      ? palette.danger
                      : isPending
                        ? palette.info
                        : palette.accent

                  const badgeText = isApproved
                    ? locale === "ar"
                      ? "معتمد"
                      : "Approved"
                    : isPending
                      ? locale === "ar"
                        ? "قيد المراجعة"
                        : "In review"
                      : isRejected
                        ? locale === "ar"
                          ? "إعادة رفع"
                          : "Re-upload"
                        : row.spec.mandatory
                          ? locale === "ar"
                            ? "مطلوب"
                            : "Required"
                          : locale === "ar"
                            ? "اختياري"
                            : "Optional"

                  return (
                    <Pressable
                      key={row.spec.category}
                      accessibilityRole="button"
                      onPress={() => {
                        if (row.actionNeeded !== "none") {
                          if (onLaunchDocumentUpload) {
                            onLaunchDocumentUpload({
                              scope: "account",
                              entityId: null,
                              category: row.spec.category,
                              titleHint: locale === "ar" ? row.spec.arTitle : row.spec.enTitle,
                            })
                          } else {
                            setUploadRow(row)
                            setUploadFileName("")
                          }
                        }
                      }}
                      style={[
                        styles.docChecklistCard,
                        {
                          backgroundColor: palette.card,
                          borderColor: isRejected ? palette.danger : palette.border,
                        },
                      ]}
                    >
                      <View style={[styles.channelHeader, { flexDirection: rowDirection }]}>
                        <View style={[styles.smallTile, { backgroundColor: tileBg }]}>
                          <AppIcon
                            name={isApproved ? "check-circle" : isPending ? "clock" : "legal-documents"}
                            size={18}
                            color={tileColor}
                          />
                        </View>
                        <View style={styles.flexOne}>
                          <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                            {locale === "ar" ? row.spec.arTitle : row.spec.enTitle}
                          </AppText>
                          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                            {row.fileName
                              ? row.fileName
                              : locale === "ar"
                                ? row.spec.arSubtitle
                                : row.spec.enSubtitle}
                          </AppText>
                        </View>
                        <View style={[styles.statusPill, { backgroundColor: tileBg }]}>
                          <AppText
                            variant="caption"
                            tone={
                              isApproved
                                ? "positive"
                                : isRejected
                                  ? "danger"
                                  : isPending
                                    ? "info"
                                    : "accent"
                            }
                            locale={locale}
                            resolvedTheme={resolvedTheme}
                          >
                            {badgeText}
                          </AppText>
                        </View>
                      </View>

                      {row.rejectionReason ? (
                        <View
                          style={[
                            styles.rejectionBox,
                            { backgroundColor: palette.dangerSoft },
                          ]}
                        >
                          <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
                            {row.rejectionReason}
                          </AppText>
                        </View>
                      ) : null}

                      {row.expiryDate ? (
                        <AppText
                          variant="caption"
                          tone="tertiary"
                          locale="en"
                          resolvedTheme={resolvedTheme}
                          latinDigits
                          style={{ textAlign }}
                        >
                          {locale === "ar" ? "ينتهي في: " : "Expires: "}
                          {formatDateDMY(row.expiryDate)}
                        </AppText>
                      ) : null}
                    </Pressable>
                  )
                })}
              </>
            )}

            {/* ── STAGE 3: NEW ACCOUNT · UNDER REVIEW ───────────────────── */}
            {stage === "under_review" && (
              <>
                <View style={styles.reviewHeroCenter}>
                  <View style={[styles.reviewIconTile, { backgroundColor: palette.accentSoft }]}>
                    <AppIcon name="clock" size={40} color={palette.accent} />
                  </View>
                  <AppText
                    variant="h1"
                    tone="primary"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    align="center"
                    style={styles.celebrationTitle}
                  >
                    {locale === "ar" ? "حساب شركتك قيد المراجعة" : "Your company is under review"}
                  </AppText>
                  <AppText
                    variant="body"
                    tone="secondary"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    align="center"
                    style={styles.celebrationBody}
                  >
                    {snapshot.statusReason ||
                      (locale === "ar"
                        ? "استلمنا مستنداتك بنجاح. يراجع فريق الامتثال بيانات شركتك وسنرسل لك إشعارًا فور الاعتماد."
                        : "We received your company documents. Our compliance team is reviewing them and will notify you once approved.")}
                  </AppText>
                </View>

                <View
                  style={[
                    styles.channelCard,
                    { backgroundColor: palette.card, borderColor: palette.border },
                  ]}
                >
                  <View style={[styles.summaryPair, { flexDirection: rowDirection }]}>
                    <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                      {locale === "ar" ? "الشركة" : "Company"}
                    </AppText>
                    <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                      {snapshot.companyName}
                    </AppText>
                  </View>
                  <View style={[styles.summaryPair, { flexDirection: rowDirection }]}>
                    <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                      {locale === "ar" ? "القنوات الموثّقة" : "Verified channels"}
                    </AppText>
                    <AppText variant="bodyStrong" tone="positive" locale={locale} resolvedTheme={resolvedTheme}>
                      {locale === "ar" ? "البريد والواتساب ✓" : "Email & WhatsApp ✓"}
                    </AppText>
                  </View>
                  <View style={[styles.summaryPair, { flexDirection: rowDirection }]}>
                    <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                      {locale === "ar" ? "المستندات المرفوعة" : "Submitted documents"}
                    </AppText>
                    <AppText variant="bodyStrong" tone="primary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                      {snapshot.documents.length}
                    </AppText>
                  </View>
                </View>

                <Pressable
                  accessibilityRole="button"
                  onPress={handleOpenWhatsappSupport}
                  style={[
                    styles.checkRow,
                    {
                      flexDirection: rowDirection,
                      backgroundColor: palette.card,
                      borderColor: palette.border,
                    },
                  ]}
                >
                  <View style={[styles.smallTile, { backgroundColor: palette.positiveSoft }]}>
                    <AppIcon name="whatsapp" size={18} color={palette.positive} />
                  </View>
                  <View style={styles.flexOne}>
                    <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                      {locale === "ar" ? "تواصل مع فريق الاعتماد" : "Contact verification team"}
                    </AppText>
                    <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme} latinDigits style={{ textAlign }}>
                      +20 100 001 8549
                    </AppText>
                  </View>
                  <AppIcon
                    name={rtl ? "chevron-left" : "chevron-right"}
                    size={18}
                    color={palette.textTertiary}
                  />
                </Pressable>
              </>
            )}
          </>
        )}
      </ScrollView>

      {/* Sticky Bottom Bar — Always Server-Driven (NEVER Bypasses Review Locally) */}
      <StickyActionBar resolvedTheme={resolvedTheme}>
        <FigmaActionButton
          label={
            refreshing
              ? locale === "ar"
                ? "جارٍ تحديث الحالة..."
                : "Refreshing status..."
              : locale === "ar"
                ? "تحديث حالة الحساب من الخادم"
                : "Refresh account status"
          }
          variant={stage === "under_review" ? "primary" : "secondary"}
          loading={refreshing}
          locale={locale}
          resolvedTheme={resolvedTheme}
          onPress={() => void loadServerState({ isRefresh: true })}
        />
        <FigmaActionButton
          label={locale === "ar" ? "تسجيل الخروج" : "Sign out"}
          variant="ghost"
          locale={locale}
          resolvedTheme={resolvedTheme}
          onPress={onSignOut}
        />
      </StickyActionBar>

      {/* Document Upload / Re-upload Sheet */}
      <BottomSheet
        visible={uploadRow !== null}
        title={
          uploadRow
            ? uploadRow.actionNeeded === "reupload"
              ? locale === "ar"
                ? `إعادة رفع: ${uploadRow.spec.arTitle}`
                : `Re-upload: ${uploadRow.spec.enTitle}`
              : locale === "ar"
                ? `رفع: ${uploadRow.spec.arTitle}`
                : `Upload: ${uploadRow.spec.enTitle}`
            : ""
        }
        subtitle={
          uploadRow?.rejectionReason ??
          (locale === "ar"
            ? "سيتم إرسال الملف لمراجعة فريق الامتثال وتحديث حالة حسابك فور الاعتماد."
            : "Your file will be sent to compliance review and your status updates upon staff approval.")
        }
        locale={locale}
        resolvedTheme={resolvedTheme}
        onClose={() => setUploadRow(null)}
        footer={
          <FigmaActionButton
            label={
              Platform.OS === "web"
                ? locale === "ar"
                  ? "تأكيد الرفع للمراجعة"
                  : "Submit for compliance review"
                : locale === "ar"
                  ? "حسناً · متابعة من شاشة المستندات"
                  : "Continue in Documents"
            }
            variant="primary"
            icon="camera"
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => {
              if (Platform.OS === "web") {
                handleConfirmPreviewUpload()
              } else {
                setUploadRow(null)
              }
            }}
          />
        }
      >
        <View style={styles.field}>
          <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
            {locale === "ar" ? "اسم الملف (PDF أو صورة واضحة)" : "Document filename (PDF or clear photo)"}
          </AppText>
          <View
            style={[
              styles.inputBox,
              { backgroundColor: palette.surface, borderColor: palette.borderStrong },
            ]}
          >
            <TextInput
              value={uploadFileName}
              onChangeText={setUploadFileName}
              placeholder={
                uploadRow ? `${uploadRow.spec.category}_2026.pdf` : "company_document.pdf"
              }
              placeholderTextColor={palette.textTertiary}
              style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
            />
          </View>
        </View>
      </BottomSheet>
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: LAYOUT.screenPadding,
    paddingTop: 12,
    paddingBottom: 24,
    gap: 16,
  },
  iconTile: {
    width: 56,
    height: 56,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  headingBlock: {
    gap: 6,
  },
  headline: {
    fontSize: 28,
    lineHeight: 38,
    fontWeight: "600",
  },
  channelCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  channelHeader: {
    alignItems: "center",
    gap: 12,
  },
  smallTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
  channelBody: {
    gap: 10,
    paddingTop: 4,
  },
  otpActionRow: {
    gap: 8,
    alignItems: "center",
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
  sendChip: {
    minHeight: 46,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  heroCard: {
    borderRadius: 24,
    padding: 20,
    gap: 12,
  },
  heroRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  progressTrack: {
    height: 7,
    borderRadius: RADIUS.pill,
    backgroundColor: "rgba(255, 255, 255, 0.12)",
    overflow: "hidden",
  },
  progressFill: {
    height: 7,
    borderRadius: RADIUS.pill,
  },
  checkRow: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    alignItems: "center",
    gap: 12,
  },
  docChecklistCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  rejectionBox: {
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  reviewHeroCenter: {
    alignItems: "center",
    paddingVertical: 14,
    gap: 12,
  },
  reviewIconTile: {
    width: 88,
    height: 88,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  summaryPair: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  celebrationCenter: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
    gap: 14,
  },
  celebrationCircle: {
    width: 120,
    height: 120,
    borderRadius: 60,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  celebrationTitle: {
    fontSize: 28,
    lineHeight: 38,
    fontWeight: "600",
  },
  celebrationBody: {
    fontSize: 15,
    lineHeight: 24,
  },
  codePill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  field: {
    gap: 6,
  },
  flexOne: {
    flex: 1,
  },
})
