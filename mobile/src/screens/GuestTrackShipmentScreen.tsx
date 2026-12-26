/**
 * MOB-010 — Guest · Track a Shipment Screen (Aligned to NileLink Figma Design System).
 *
 * Implements public limited shipment tracking without exposing portal endpoints or private data:
 * - Clean `GuestHeader` + persistent 5-tab `GuestBottomNav` (`guest_track` active).
 * - Requires BOTH an exact tracking reference (`NL-...` / `UCR`) AND proof of right-to-view
 *   (last 4 digits of registered phone OR company code) — rejects broad/wildcard queries.
 * - Handles all 4 states cleanly: Search/Idle, Loading Skeleton, Live Tracking Result
 *   (Hero summary + vertical per-service milestone timeline + pull-to-refresh),
 *   Unified Not Found (identical message whether missing or unauthorized), and Offline/Error.
 * - Strictly hides prices, invoices, documents, customer/company names, and internal staff notes.
 */

import React, { useCallback, useEffect, useState } from "react"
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
import { GuestBottomNav, type GuestTabKey } from "../components/navigation/GuestBottomNav"
import { GuestHeader } from "../components/navigation/GuestHeader"
import { FigmaActionButton } from "../components/navigation/StickyActionBar"
import {
  ErrorStateView,
  LoadingSkeletonState,
  OfflineStateView,
} from "../components/states/SharedStates"
import { AppIcon, type AppIconName } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import { StateBanner } from "../components/ui/StateBanner"
import {
  getIsolatedWebPreviewTracking,
  getOperationTypeLabel,
  getPublicRequestStatusLabel,
  normalizeTrackingReference,
  normalizeTrackingVerification,
  PREVIEW_TRACKING_SAMPLE,
  sanitizePublicTrackingPayload,
  validatePublicTrackingInput,
  type PublicTrackedService,
  type PublicTrackedShipment,
  type PublicTrackingFieldError,
} from "../guest/publicTrackingCore"
import { getServiceByKey, NILELINK_PUBLIC_CONTACT } from "../guest/servicesCatalogCore"
import { isRtlLocale, type AppLocale } from "../i18n/translations"
import { NileLinkApiError, type NileLinkMobileApiClient } from "../services/apiClient"
import { formatDateDMY } from "../theme/formatting"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  type ResolvedTheme,
  type ThemeMode,
} from "../theme/tokens"

export interface GuestTrackShipmentScreenProps {
  apiClient: NileLinkMobileApiClient
  initialReference?: string
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onBackToHome: () => void
  onOpenServices: () => void
  onOpenQuote: () => void
  onGoToSignIn: () => void
}

type TrackViewState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "result"; data: PublicTrackedShipment }
  | { kind: "not_found" }
  | { kind: "offline" }
  | { kind: "error"; message: string }

function formatTimestampShort(iso: string): string {
  const datePart = formatDateDMY(iso)
  const timePart = iso.length >= 16 ? iso.slice(11, 16) : ""
  return timePart ? `${datePart} · ${timePart}` : datePart
}

function getServiceDisplayMeta(serviceKey: string, locale: AppLocale): {
  title: string
  icon: AppIconName
} {
  const match = getServiceByKey(serviceKey)
  if (match) {
    return {
      title: locale === "ar" ? match.ar.title : match.en.title,
      icon: match.iconName,
    }
  }
  return {
    title: locale === "ar" ? "خدمة لوجستية" : "Logistics service",
    icon: "container",
  }
}

export function GuestTrackShipmentScreen({
  apiClient,
  initialReference = "",
  locale,
  themeMode,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onBackToHome,
  onOpenServices,
  onOpenQuote,
  onGoToSignIn,
}: GuestTrackShipmentScreenProps) {
  const palette = getPalette(resolvedTheme)
  const heroBg = resolvedTheme === "dark" ? "#1e1c1a" : "#161616"
  const heroText = "#f2eee6"
  const heroMuted = "#b8b0a4"
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"

  const [reference, setReference] = useState(initialReference)
  const [verification, setVerification] = useState("")
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<"reference" | "verification", PublicTrackingFieldError>>
  >({})
  const [viewState, setViewState] = useState<TrackViewState>({ kind: "idle" })
  const [refreshing, setRefreshing] = useState(false)

  useEffect(() => {
    if (initialReference && initialReference !== reference) {
      setReference(initialReference)
    }
  }, [initialReference])

  const mapFieldError = (code?: PublicTrackingFieldError): string | null => {
    if (!code) return null
    const ar: Record<PublicTrackingFieldError, string> = {
      reference_required: "أدخل رقم التتبع أو المرجع الكامل.",
      reference_invalid:
        "أدخل المرجع الكامل بدقة (6 أحرف/أرقام على الأقل بدون رموز بحث عام).",
      verification_required: "أدخل آخر 4 أرقام من الهاتف المسجل أو كود الشركة.",
      verification_invalid: "كود التحقق يجب أن يكون 4 أحرف أو أرقام على الأقل.",
    }
    const en: Record<PublicTrackingFieldError, string> = {
      reference_required: "Enter the full tracking reference.",
      reference_invalid:
        "Enter the exact reference (at least 6 characters, no wildcard search).",
      verification_required: "Enter the last 4 phone digits or company code.",
      verification_invalid: "Verification code must be at least 4 letters or digits.",
    }
    return locale === "ar" ? ar[code] : en[code]
  }

  const executeLookup = useCallback(
    async (
      rawRef: string,
      rawVer: string,
      opts: { isRefresh?: boolean } = {},
    ) => {
      const validated = validatePublicTrackingInput({
        reference: rawRef,
        verification: rawVer,
      })
      if (!validated.valid || !validated.payload) {
        setFieldErrors(validated.errors)
        return
      }

      setFieldErrors({})
      setReference(validated.payload.reference)
      setVerification(validated.payload.verification)

      if (opts.isRefresh) {
        setRefreshing(true)
      } else {
        setViewState({ kind: "loading" })
      }

      // Isolated local web preview — never queries production customer records from browser preview
      if (Platform.OS === "web") {
        await new Promise((resolve) => setTimeout(resolve, 260))
        const sample = getIsolatedWebPreviewTracking(validated.payload)
        const safe = sanitizePublicTrackingPayload(sample)
        setRefreshing(false)
        if (!safe) {
          setViewState({ kind: "not_found" })
          return
        }
        setViewState({ kind: "result", data: safe })
        return
      }

      try {
        const res = await apiClient.trackPublicShipment(validated.payload)
        const safe = res.ok ? sanitizePublicTrackingPayload(res.tracking) : null
        if (!safe) {
          setViewState({ kind: "not_found" })
          return
        }
        setViewState({ kind: "result", data: safe })
      } catch (err) {
        if (err instanceof NileLinkApiError) {
          if (err.code === "not_found" || err.httpStatus === 404) {
            setViewState({ kind: "not_found" })
            return
          }
          if (err.code === "network_offline") {
            setViewState({ kind: "offline" })
            return
          }
          if (err.code === "rate_limited") {
            const waitLabel = err.retryAfterSeconds
              ? locale === "ar"
                ? `تم تجاوز الحد المسموح لمحاولات البحث. حاول مرة أخرى بعد ${err.retryAfterSeconds} ثانية.`
                : `Too many lookup attempts. Please wait ${err.retryAfterSeconds}s and try again.`
              : locale === "ar"
                ? "تم تجاوز الحد المسموح لمحاولات البحث. حاول مرة أخرى بعد قليل."
                : "Too many lookup attempts. Please try again shortly."
            setViewState({ kind: "error", message: waitLabel })
            return
          }
        }
        setViewState({
          kind: "error",
          message:
            locale === "ar"
              ? "تعذر الوصول إلى حالة التتبع حاليًا. تحقق من اتصالك وأعد المحاولة."
              : "Could not reach tracking status right now. Please check your connection and retry.",
        })
      } finally {
        setRefreshing(false)
      }
    },
    [apiClient, locale],
  )

  const handleSelectTab = (tab: GuestTabKey) => {
    if (tab === "guest_track") return
    if (tab === "guest_home") onBackToHome()
    else if (tab === "guest_services") onOpenServices()
    else if (tab === "guest_quote") onOpenQuote()
    else if (tab === "auth_signin") onGoToSignIn()
  }

  const handleOpenWhatsapp = () => {
    const clean = NILELINK_PUBLIC_CONTACT.phone.replace(/[^\d]/g, "")
    void Linking.openURL(`https://wa.me/${clean}`)
  }

  const renderServiceTimeline = (service: PublicTrackedService) => {
    const meta = getServiceDisplayMeta(service.serviceKey, locale)
    return (
      <View
        key={`${service.serviceKey}-${service.executionOrder}`}
        style={[
          styles.timelineCard,
          { backgroundColor: palette.card, borderColor: palette.border },
        ]}
      >
        {/* Service Card Header */}
        <View style={[styles.serviceHeaderRow, { flexDirection: rowDirection }]}>
          <View style={[styles.serviceIconTile, { backgroundColor: palette.accentSoft }]}>
            <AppIcon name={meta.icon} size={20} color={palette.accent} />
          </View>
          <View style={styles.flexOne}>
            <AppText
              variant="bodyStrong"
              tone="primary"
              locale={locale}
              resolvedTheme={resolvedTheme}
            >
              {meta.title}
            </AppText>
            <AppText
              variant="caption"
              tone="secondary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              latinDigits
            >
              {locale === "ar"
                ? `${service.completedStages} من ${service.totalStages} مراحل مكتملة`
                : `${service.completedStages} of ${service.totalStages} stages completed`}
            </AppText>
          </View>
          <View
            style={[
              styles.countPill,
              {
                backgroundColor: service.isCompleted
                  ? palette.positiveSoft
                  : service.status === "active"
                    ? palette.accentSoft
                    : palette.surface,
              },
            ]}
          >
            <AppText
              variant="caption"
              tone={
                service.isCompleted
                  ? "positive"
                  : service.status === "active"
                    ? "accent"
                    : "tertiary"
              }
              locale={locale}
              resolvedTheme={resolvedTheme}
            >
              {service.isCompleted
                ? locale === "ar"
                  ? "مكتمل"
                  : "Done"
                : service.status === "active"
                  ? locale === "ar"
                    ? "جاري"
                    : "Active"
                  : locale === "ar"
                    ? "قادم"
                    : "Upcoming"}
            </AppText>
          </View>
        </View>

        {/* Vertical Milestones */}
        <View style={styles.stagesList}>
          {service.stages.map((stage, idx) => {
            const isLast = idx === service.stages.length - 1
            const isDone = stage.status === "completed"
            const isCurrent = stage.status === "in_progress"
            const label = locale === "ar" ? stage.labelAr : stage.labelEn
            return (
              <View
                key={stage.stageKey}
                style={[styles.stageRow, { flexDirection: rowDirection }]}
              >
                {/* Step indicator + vertical rail */}
                <View style={styles.railCol}>
                  <View
                    style={[
                      styles.stageNode,
                      isDone
                        ? { backgroundColor: palette.positive, borderColor: palette.positive }
                        : isCurrent
                          ? {
                              backgroundColor: palette.accentSoft,
                              borderColor: palette.accent,
                              borderWidth: 2,
                            }
                          : {
                              backgroundColor: palette.surface,
                              borderColor: palette.borderStrong,
                              borderWidth: 1.5,
                            },
                    ]}
                  >
                    {isDone ? (
                      <AppIcon name="check-circle" size={14} color="#ffffff" strokeWidth={2.2} />
                    ) : isCurrent ? (
                      <View style={[styles.activeInnerDot, { backgroundColor: palette.accent }]} />
                    ) : null}
                  </View>
                  {!isLast ? (
                    <View
                      style={[
                        styles.railLine,
                        {
                          backgroundColor: isDone ? palette.positive : palette.border,
                        },
                      ]}
                    />
                  ) : null}
                </View>

                {/* Stage text + completion date */}
                <View style={[styles.stageBody, !isLast ? styles.stageBodySpaced : null]}>
                  <View style={[styles.stageTitleRow, { flexDirection: rowDirection }]}>
                    <AppText
                      variant={isCurrent || isDone ? "bodyStrong" : "body"}
                      tone={isDone || isCurrent ? "primary" : "tertiary"}
                      locale={locale}
                      resolvedTheme={resolvedTheme}
                      style={styles.flexOne}
                    >
                      {label}
                    </AppText>
                    {isCurrent ? (
                      <View style={[styles.liveBadge, { backgroundColor: palette.accentSoft }]}>
                        <AppText
                          variant="caption"
                          tone="accent"
                          locale={locale}
                          resolvedTheme={resolvedTheme}
                        >
                          {locale === "ar" ? "المرحلة الحالية" : "Current"}
                        </AppText>
                      </View>
                    ) : null}
                  </View>

                  {stage.completedAt ? (
                    <AppText
                      variant="caption"
                      tone="tertiary"
                      locale="en"
                      resolvedTheme={resolvedTheme}
                      latinDigits
                      style={{ textAlign }}
                    >
                      {formatTimestampShort(stage.completedAt)}
                    </AppText>
                  ) : null}
                </View>
              </View>
            )
          })}
        </View>
      </View>
    )
  }

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      <GuestHeader
        variant="title"
        title={locale === "ar" ? "تتبع شحنة" : "Track shipment"}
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
          viewState.kind === "result" ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void executeLookup(reference, verification, { isRefresh: true })}
              tintColor={palette.accent}
            />
          ) : undefined
        }
      >
        {/* Heading */}
        <View style={styles.headingBlock}>
          <AppText
            variant="h1"
            tone="primary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            style={styles.pageTitle}
          >
            {locale === "ar" ? "تابع شحنتك برقم المرجع" : "Track by shipment reference"}
          </AppText>
          <AppText
            variant="body"
            tone="secondary"
            locale={locale}
            resolvedTheme={resolvedTheme}
          >
            {locale === "ar"
              ? "أدخل رقم التتبع وكود التحقق لعرض مراحل الشحنة العامة فقط."
              : "Enter your tracking reference and verification proof to view public milestones only."}
          </AppText>
        </View>

        {/* Search & Proof Card */}
        <View
          style={[
            styles.searchCard,
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}
        >
          {/* Reference Field */}
          <View style={styles.field}>
            <AppText
              variant="caption"
              tone="secondary"
              locale={locale}
              resolvedTheme={resolvedTheme}
            >
              {locale === "ar" ? "رقم التتبع أو المرجع (مثال: NL-20261107-0246)" : "Tracking reference"}
            </AppText>
            <View
              style={[
                styles.inputBox,
                {
                  flexDirection: rowDirection,
                  backgroundColor: palette.surface,
                  borderColor: fieldErrors.reference ? palette.danger : palette.borderStrong,
                },
              ]}
            >
              <AppIcon name="search" size={18} color={palette.textTertiary} />
              <TextInput
                value={reference}
                onChangeText={(val) => {
                  setReference(val)
                  if (fieldErrors.reference) {
                    setFieldErrors((prev) => ({ ...prev, reference: undefined }))
                  }
                }}
                placeholder="NL-20261107-0246"
                placeholderTextColor={palette.textTertiary}
                autoCapitalize="characters"
                autoCorrect={false}
                returnKeyType="next"
                style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
              />
              {reference.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={locale === "ar" ? "مسح المرجع" : "Clear reference"}
                  onPress={() => {
                    setReference("")
                    setFieldErrors((prev) => ({ ...prev, reference: undefined }))
                  }}
                  style={styles.clearBtn}
                >
                  <AppIcon name="x" size={16} color={palette.textTertiary} />
                </Pressable>
              ) : null}
            </View>
            {fieldErrors.reference ? (
              <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
                {mapFieldError(fieldErrors.reference)}
              </AppText>
            ) : null}
          </View>

          {/* Proof of Ownership Field */}
          <View style={styles.field}>
            <AppText
              variant="caption"
              tone="secondary"
              locale={locale}
              resolvedTheme={resolvedTheme}
            >
              {locale === "ar"
                ? "إثبات الحق في المشاهدة (آخر 4 أرقام للهاتف أو كود الشركة)"
                : "Verification proof (last 4 phone digits or client code)"}
            </AppText>
            <View
              style={[
                styles.inputBox,
                {
                  flexDirection: rowDirection,
                  backgroundColor: palette.surface,
                  borderColor: fieldErrors.verification ? palette.danger : palette.borderStrong,
                },
              ]}
            >
              <AppIcon name="shield-check" size={18} color={palette.textTertiary} />
              <TextInput
                value={verification}
                onChangeText={(val) => {
                  setVerification(val)
                  if (fieldErrors.verification) {
                    setFieldErrors((prev) => ({ ...prev, verification: undefined }))
                  }
                }}
                placeholder={locale === "ar" ? "مثال: 8549 أو NL20260001" : "e.g. 8549 or NL20260001"}
                placeholderTextColor={palette.textTertiary}
                autoCapitalize="characters"
                autoCorrect={false}
                returnKeyType="search"
                onSubmitEditing={() => void executeLookup(reference, verification)}
                style={[styles.textInput, { color: palette.textPrimary, textAlign }]}
              />
            </View>
            {fieldErrors.verification ? (
              <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme}>
                {mapFieldError(fieldErrors.verification)}
              </AppText>
            ) : null}
          </View>

          <FigmaActionButton
            label={
              viewState.kind === "loading"
                ? locale === "ar"
                  ? "جارٍ البحث..."
                  : "Searching..."
                : locale === "ar"
                  ? "تتبع الشحنة"
                  : "Track shipment"
            }
            variant="primary"
            icon="search"
            loading={viewState.kind === "loading"}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => void executeLookup(reference, verification)}
          />

          {/* Compact one-tap sample pill strictly for local browser preview */}
          {Platform.OS === "web" ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                const sampleRef = normalizeTrackingReference(PREVIEW_TRACKING_SAMPLE.reference)
                const sampleVer = normalizeTrackingVerification(PREVIEW_TRACKING_SAMPLE.verification)
                setReference(sampleRef)
                setVerification(sampleVer)
                void executeLookup(sampleRef, sampleVer)
              }}
              style={[
                styles.sampleChip,
                {
                  flexDirection: rowDirection,
                  backgroundColor: palette.accentSoft,
                },
              ]}
            >
              <AppIcon name="ship" size={15} color={palette.accent} />
              <AppText
                variant="caption"
                tone="accent"
                locale={locale}
                resolvedTheme={resolvedTheme}
                latinDigits
              >
                {locale === "ar"
                  ? `جرّب مثال المعاينة: ${PREVIEW_TRACKING_SAMPLE.reference} · ${PREVIEW_TRACKING_SAMPLE.verification}`
                  : `Try preview sample: ${PREVIEW_TRACKING_SAMPLE.reference} · ${PREVIEW_TRACKING_SAMPLE.verification}`}
              </AppText>
            </Pressable>
          ) : null}
        </View>

        {/* STATE 1: IDLE / PUBLIC PRIVACY GUIDE */}
        {viewState.kind === "idle" && (
          <View
            style={[
              styles.infoCard,
              {
                flexDirection: rowDirection,
                backgroundColor: palette.card,
                borderColor: palette.border,
              },
            ]}
          >
            <View style={[styles.infoTile, { backgroundColor: palette.infoSoft }]}>
              <AppIcon name="shield-check" size={20} color={palette.info} />
            </View>
            <View style={styles.flexOne}>
              <AppText
                variant="bodyStrong"
                tone="primary"
                locale={locale}
                resolvedTheme={resolvedTheme}
              >
                {locale === "ar" ? "تتبع عام ببيانات محدودة" : "Limited public tracking"}
              </AppText>
              <AppText
                variant="caption"
                tone="secondary"
                locale={locale}
                resolvedTheme={resolvedTheme}
              >
                {locale === "ar"
                  ? "نعرض حالة الشحنة ومراحل التنفيذ والمسار فقط. الأسعار والمستندات وبيانات الشركة محجوبة ولا تظهر إلا بعد تسجيل الدخول."
                  : "Only shipment status, milestones, and route ports are displayed here. Prices, documents, and client details remain private behind Sign in."}
              </AppText>
            </View>
          </View>
        )}

        {/* STATE 2: LOADING SKELETON */}
        {viewState.kind === "loading" && (
          <LoadingSkeletonState resolvedTheme={resolvedTheme} variant="list" rows={3} />
        )}

        {/* STATE 3: UNIFIED NOT FOUND / UNAUTHORIZED (ZERO EXISTENCE LEAK) */}
        {viewState.kind === "not_found" && (
          <View
            style={[
              styles.stateCard,
              { backgroundColor: palette.card, borderColor: palette.border },
            ]}
          >
            <View
              style={[
                styles.stateIconTile,
                { backgroundColor: palette.surface, borderColor: palette.borderStrong },
              ]}
            >
              <AppIcon name="search" size={26} color={palette.textSecondary} />
            </View>
            <AppText
              variant="h2"
              tone="primary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              align="center"
            >
              {locale === "ar" ? "لم نعثر على شحنة مطابقة" : "No matching shipment found"}
            </AppText>
            <AppText
              variant="body"
              tone="secondary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              align="center"
            >
              {locale === "ar"
                ? "تحقق من رقم المرجع الكامل وكود التحقق (آخر 4 أرقام من الهاتف المسجل أو كود الشركة)، أو تواصل مع فريق نايل لينك."
                : "Check the exact tracking reference and verification code (last 4 phone digits or client code), or contact NileLink operations."}
            </AppText>
            <View style={[styles.helpActionsRow, { flexDirection: rowDirection }]}>
              <View style={styles.flexOne}>
                <FigmaActionButton
                  label={locale === "ar" ? "تواصل واتساب" : "WhatsApp us"}
                  variant="secondary"
                  icon="whatsapp"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  onPress={handleOpenWhatsapp}
                />
              </View>
              <View style={styles.flexOne}>
                <FigmaActionButton
                  label={locale === "ar" ? "تسجيل الدخول" : "Sign in"}
                  variant="ghost"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  onPress={onGoToSignIn}
                />
              </View>
            </View>
          </View>
        )}

        {/* STATE 4: OFFLINE */}
        {viewState.kind === "offline" && (
          <OfflineStateView
            hasCachedData={false}
            onRetry={() => void executeLookup(reference, verification)}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        )}

        {/* STATE 5: RATE LIMIT OR SERVER ERROR */}
        {viewState.kind === "error" && (
          <ErrorStateView
            title={locale === "ar" ? "تعذر إتمام التتبع" : "Tracking lookup failed"}
            description={viewState.message}
            retryLabel={locale === "ar" ? "إعادة المحاولة" : "Try again"}
            onRetry={() => void executeLookup(reference, verification)}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        )}

        {/* STATE 6: LIVE TRACKING RESULT */}
        {viewState.kind === "result" && (
          <>
            {/* Dark Hero Shipment Status Summary Card */}
            <View style={[styles.heroStatusCard, { backgroundColor: heroBg }]}>
              <View style={[styles.heroTopRow, { flexDirection: rowDirection }]}>
                <View style={styles.flexOne}>
                  <AppText
                    variant="caption"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    style={{ color: heroMuted }}
                  >
                    {locale === "ar" ? "مرجع الشحنة" : "Shipment reference"}
                  </AppText>
                  <AppText
                    variant="h2"
                    locale="en"
                    resolvedTheme={resolvedTheme}
                    latinDigits
                    style={{ color: heroText, textAlign }}
                  >
                    {viewState.data.trackingNumber}
                  </AppText>
                </View>

                <View
                  style={[
                    styles.heroStatusPill,
                    {
                      backgroundColor:
                        viewState.data.requestStatus === "completed"
                          ? "rgba(63, 194, 128, 0.18)"
                          : "rgba(223, 123, 79, 0.22)",
                    },
                  ]}
                >
                  <AppText
                    variant="caption"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    style={{
                      color:
                        viewState.data.requestStatus === "completed"
                          ? "#3fc280"
                          : "#df7b4f",
                      fontWeight: "600",
                    }}
                  >
                    {getPublicRequestStatusLabel(viewState.data.requestStatus, locale)}
                  </AppText>
                </View>
              </View>

              {/* Route Row (if safe origin/destination ports exist) */}
              {(viewState.data.origin || viewState.data.destination) ? (
                <View style={[styles.routeRow, { flexDirection: rowDirection }]}>
                  <AppIcon name="map-pin" size={16} color="#df7b4f" />
                  <AppText
                    variant="bodyStrong"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    style={{ color: heroText, flexShrink: 1 }}
                  >
                    {viewState.data.origin ?? "—"}
                  </AppText>
                  <AppIcon
                    name={rtl ? "arrow-left" : "arrow-right"}
                    size={16}
                    color={heroMuted}
                  />
                  <AppText
                    variant="bodyStrong"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    style={{ color: heroText, flexShrink: 1 }}
                  >
                    {viewState.data.destination ?? "—"}
                  </AppText>
                </View>
              ) : null}

              {/* Active Milestone Highlight */}
              {viewState.data.currentStage ? (
                <View style={styles.currentStageBox}>
                  <AppText
                    variant="caption"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    style={{ color: heroMuted }}
                  >
                    {locale === "ar" ? "المرحلة الحالية" : "Current milestone"}
                  </AppText>
                  <AppText
                    variant="h2"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    style={{ color: heroText }}
                  >
                    {locale === "ar"
                      ? viewState.data.currentStage.labelAr
                      : viewState.data.currentStage.labelEn}
                  </AppText>
                </View>
              ) : null}

              {/* Progress Bar */}
              <View style={styles.progressBlock}>
                <View style={[styles.progressMetaRow, { flexDirection: rowDirection }]}>
                  <AppText
                    variant="caption"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    latinDigits
                    style={{ color: heroMuted }}
                  >
                    {locale === "ar"
                      ? `الإنجاز: ${viewState.data.completedStagesCount}/${viewState.data.totalStagesCount}`
                      : `Progress: ${viewState.data.completedStagesCount}/${viewState.data.totalStagesCount}`}
                    {getOperationTypeLabel(viewState.data.operationType, locale)
                      ? ` · ${getOperationTypeLabel(viewState.data.operationType, locale)}`
                      : ""}
                  </AppText>
                  <AppText
                    variant="caption"
                    locale="en"
                    resolvedTheme={resolvedTheme}
                    latinDigits
                    style={{ color: "#df7b4f", fontWeight: "700" }}
                  >
                    {viewState.data.progressPercent}%
                  </AppText>
                </View>
                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${viewState.data.progressPercent}%`,
                        backgroundColor:
                          viewState.data.progressPercent === 100 ? "#3fc280" : "#df7b4f",
                      },
                    ]}
                  />
                </View>
              </View>

              {/* Last Updated & Manual Refresh */}
              <View style={[styles.heroFooterRow, { flexDirection: rowDirection }]}>
                <View style={[styles.updatedLeft, { flexDirection: rowDirection }]}>
                  <AppIcon name="clock" size={14} color={heroMuted} />
                  <AppText
                    variant="caption"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    latinDigits
                    style={{ color: heroMuted }}
                  >
                    {locale === "ar"
                      ? `آخر تحديث: ${formatTimestampShort(viewState.data.updatedAt)}`
                      : `Updated: ${formatTimestampShort(viewState.data.updatedAt)}`}
                  </AppText>
                </View>

                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    void executeLookup(reference, verification, { isRefresh: true })
                  }
                  style={styles.refreshChip}
                >
                  <AppText
                    variant="caption"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    style={{ color: "#f2eee6", fontWeight: "600" }}
                  >
                    {refreshing
                      ? locale === "ar"
                        ? "جارٍ التحديث..."
                        : "Refreshing..."
                      : locale === "ar"
                        ? "تحديث الحالة"
                        : "Refresh"}
                  </AppText>
                </Pressable>
              </View>
            </View>

            {/* Per-service Milestone Timelines */}
            {viewState.data.services.length > 0 ? (
              viewState.data.services.map(renderServiceTimeline)
            ) : (
              <StateBanner
                tone="info"
                message={
                  locale === "ar"
                    ? "تم تسجيل الطلب وجارٍ تجهيز مراحل التنفيذ من فريق العمليات."
                    : "Your shipment request is registered; execution milestones are being prepared."
                }
                locale={locale}
                resolvedTheme={resolvedTheme}
              />
            )}

            {/* Privacy Boundary + Sign-in CTA Row */}
            <Pressable
              accessibilityRole="button"
              onPress={onGoToSignIn}
              style={[
                styles.infoCard,
                {
                  flexDirection: rowDirection,
                  backgroundColor: palette.card,
                  borderColor: palette.border,
                },
              ]}
            >
              <View style={[styles.infoTile, { backgroundColor: palette.accentSoft }]}>
                <AppIcon name="legal-documents" size={20} color={palette.accent} />
              </View>
              <View style={styles.flexOne}>
                <AppText
                  variant="bodyStrong"
                  tone="primary"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                >
                  {locale === "ar" ? "هل تحتاج المستندات أو الفواتير؟" : "Need documents or invoices?"}
                </AppText>
                <AppText
                  variant="caption"
                  tone="secondary"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                >
                  {locale === "ar"
                    ? "سجّل الدخول لحساب شركتك للوصول إلى عروض الأسعار والفواتير والمستندات الكاملة."
                    : "Sign in to your company account for full quotes, invoices, and verified documents."}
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
      </ScrollView>

      <GuestBottomNav
        activeTab="guest_track"
        locale={locale}
        resolvedTheme={resolvedTheme}
        onSelectTab={handleSelectTab}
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
    paddingTop: 12,
    paddingBottom: 24,
    gap: 16,
  },
  headingBlock: {
    gap: 6,
  },
  pageTitle: {
    fontSize: 24,
    lineHeight: 34,
    fontWeight: "600",
  },
  searchCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  field: {
    gap: 6,
  },
  inputBox: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    alignItems: "center",
    gap: 8,
  },
  textInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 11,
  },
  clearBtn: {
    width: 30,
    height: 30,
    alignItems: "center",
    justifyContent: "center",
  },
  sampleChip: {
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  infoCard: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
    alignItems: "center",
  },
  infoTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  stateCard: {
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 20,
    paddingVertical: 28,
    alignItems: "center",
    gap: 12,
  },
  stateIconTile: {
    width: 64,
    height: 64,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  helpActionsRow: {
    width: "100%",
    gap: 10,
    marginTop: 6,
  },
  heroStatusCard: {
    borderRadius: 24,
    padding: 20,
    gap: 14,
  },
  heroTopRow: {
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  heroStatusPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
  },
  routeRow: {
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
  },
  currentStageBox: {
    gap: 2,
  },
  progressBlock: {
    gap: 8,
  },
  progressMetaRow: {
    alignItems: "center",
    justifyContent: "space-between",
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
  heroFooterRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.08)",
  },
  updatedLeft: {
    alignItems: "center",
    gap: 6,
  },
  refreshChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: "rgba(255, 255, 255, 0.10)",
  },
  timelineCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 14,
  },
  serviceHeaderRow: {
    alignItems: "center",
    gap: 12,
  },
  serviceIconTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  countPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
  stagesList: {
    paddingTop: 2,
  },
  stageRow: {
    alignItems: "stretch",
    gap: 12,
  },
  railCol: {
    width: 24,
    alignItems: "center",
  },
  stageNode: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  activeInnerDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  railLine: {
    width: 2,
    flex: 1,
    minHeight: 20,
    marginVertical: 3,
  },
  stageBody: {
    flex: 1,
    gap: 2,
  },
  stageBodySpaced: {
    paddingBottom: 16,
  },
  stageTitleRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  liveBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
  },
  flexOne: {
    flex: 1,
  },
})
