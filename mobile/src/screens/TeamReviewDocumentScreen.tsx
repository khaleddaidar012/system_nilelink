/**
 * MOB-033 — NileLink Team Review Document Screen (`Team · Review document` · Figma `4:71072..71261`).
 *
 * Guarantees:
 * - Shows company & request context + secure authenticated inline preview (`/api/portal/documents/{id}/download?view=inline`).
 * - Strictly separates customer-visible `rejectionReason` (mandatory on reject, shown to customer
 *   with re-upload path) from staff-only `reviewNotes` (NEVER leaked to customer).
 * - Enforces approval date sequence (`startDate <= expiryDate`) and mandatory expiry for company docs.
 * - Detects `409 Conflict` when a colleague already processed the document and blocks silent overwrite
 *   with an explicit Reload Queue recovery button (MOB-033 AC #2).
 */

import React, { useMemo, useRef, useState } from "react"
import {
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native"
import { ErrorStateView } from "../components/states/SharedStates"
import { StateBanner, StatusBadge } from "../components/ui"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import {
  buildAuthorizedDocumentPreviewPath,
  DocumentReviewCoordinator,
  formatReviewFileSize,
  getReviewDocumentCategoryLabel,
  validateDocumentReviewDecision,
  type DocumentReviewDecisionDraft,
  type ReviewQueueDocumentItem,
} from "../staff/documentReviewCore"
import type { StaffCapabilities } from "../staff/teamOverviewCore"
import { isRtlLocale, type AppLocale } from "../i18n/translations"
import type { NileLinkMobileApiClient } from "../services/apiClient"
import { formatDateDMY } from "../theme/formatting"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  type ResolvedTheme,
  type ThemeMode,
} from "../theme/tokens"

export type ReviewDocumentPreviewSim = "normal" | "conflict"

export interface TeamReviewDocumentScreenProps {
  apiClient: NileLinkMobileApiClient
  document: ReviewQueueDocumentItem | null
  capabilities: StaffCapabilities
  previewSim?: ReviewDocumentPreviewSim
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onBack: () => void
  onDecisionCommitted: (info: {
    documentId: string
    decision: "approved" | "rejected"
    title: string
  }) => void
  onReloadQueueAfterConflict: () => void
}

function addYearsIso(years: number): string {
  const d = new Date()
  d.setUTCFullYear(d.getUTCFullYear() + years)
  return d.toISOString().slice(0, 10)
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10)
}

export function TeamReviewDocumentScreen({
  apiClient,
  document,
  capabilities,
  previewSim = "normal",
  locale,
  themeMode,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onBack,
  onDecisionCommitted,
  onReloadQueueAfterConflict,
}: TeamReviewDocumentScreenProps) {
  const palette = getPalette(resolvedTheme)
  const heroBg = resolvedTheme === "dark" ? "#1e1c1a" : "#161616"
  const heroText = "#f2eee6"
  const heroMuted = "#b8b0a4"
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"
  const ar = locale === "ar"

  const coordinatorRef = useRef<DocumentReviewCoordinator>(new DocumentReviewCoordinator())

  const [decision, setDecision] = useState<"approved" | "rejected">("approved")
  const [title, setTitle] = useState<string>(document?.title ?? "")
  const [startDate, setStartDate] = useState<string>(
    document?.startDate ? document.startDate.slice(0, 10) : todayIso(),
  )
  const [expiryDate, setExpiryDate] = useState<string>(
    document?.expiryDate
      ? document.expiryDate.slice(0, 10)
      : document?.entityType === "CustomerRequest"
        ? ""
        : addYearsIso(1),
  )
  const [rejectionReason, setRejectionReason] = useState<string>("")
  const [reviewNotes, setReviewNotes] = useState<string>(document?.reviewNotes ?? "")
  const [submitting, setSubmitting] = useState<boolean>(false)
  const [previewNotice, setPreviewNotice] = useState<string | null>(null)
  const [conflictMessage, setConflictMessage] = useState<string | null>(null)
  const [errorBanner, setErrorBanner] = useState<string | null>(null)
  const [webSimMode, setWebSimMode] = useState<ReviewDocumentPreviewSim>(previewSim)

  const draft: DocumentReviewDecisionDraft | null = useMemo(() => {
    if (!document) return null
    return {
      documentId: document.id,
      revision: document.revision,
      decision,
      title,
      category: document.category,
      startDate,
      expiryDate,
      rejectionReason,
      reviewNotes,
    }
  }, [decision, document, expiryDate, rejectionReason, reviewNotes, startDate, title])

  const liveValidation = useMemo(() => {
    if (!document || !draft) return null
    return validateDocumentReviewDecision({
      document,
      capabilities,
      draft,
    })
  }, [capabilities, document, draft])

  if (!document || !draft) {
    return (
      <View style={[styles.root, { backgroundColor: palette.canvas, justifyContent: "center", padding: 16 }]}>
        <ErrorStateView
          title={ar ? "المستند غير متاح" : "Document Unavailable"}
          description={ar ? "اختر وثيقة من طابور المراجعة." : "Select a document from the review queue."}
          retryLabel={ar ? "العودة للطابور" : "Back to Queue"}
          onRetry={onBack}
          locale={locale}
          resolvedTheme={resolvedTheme}
        />
      </View>
    )
  }

  const isCompanyDoc = document.entityType !== "CustomerRequest"
  const authorizedPreviewPath = buildAuthorizedDocumentPreviewPath(document.id)

  const handleOpenSecurePreview = async () => {
    if (Platform.OS === "web") {
      setPreviewNotice(
        ar
          ? `معاينة آمنة مهيأة عبر المسار المصرّح (${authorizedPreviewPath}) برأس private, no-store دون تعريض رابط مفتوح.`
          : `Authorized inline preview ready via ${authorizedPreviewPath} (private, no-store — no public unsigned URL).`,
      )
      return
    }
    try {
      const fullUrl = apiClient.getAuthorizedDocumentPreviewUrl(document.id)
      await Linking.openURL(fullUrl)
    } catch {
      setErrorBanner(
        ar
          ? "تعذر فتح معاينة الملف حاليًا."
          : "Could not open document preview right now.",
      )
    }
  }

  const handleSubmit = async () => {
    if (submitting) return
    setErrorBanner(null)
    setConflictMessage(null)

    if (Platform.OS === "web" && webSimMode === "conflict") {
      setConflictMessage(
        ar
          ? "قام زميل آخر بمراجعة هذه الوثيقة بالفعل (409). تم منع استبدال قراره الصامت — اضغط «إعادة تحميل الطابور»."
          : "A colleague already reviewed this document (409). Silent overwrite prevented — tap Reload Queue.",
      )
      return
    }

    setSubmitting(true)
    const outcome = await coordinatorRef.current.submitDecision({
      document,
      capabilities,
      draft,
      verifyOnServer: async (d) => {
        if (Platform.OS === "web") {
          await new Promise((r) => setTimeout(r, 150))
          return {
            success: true,
            document: { revision: d.revision + 1 },
            customerHealth: { status: d.decision === "approved" ? "active" : "warning" },
          }
        }
        return apiClient.verifyAdminDocument(d.documentId, {
          status: d.decision,
          title: d.title.trim(),
          category: d.category,
          startDate: d.decision === "approved" && d.startDate.trim() ? d.startDate.trim() : null,
          expiryDate:
            d.decision === "approved" && d.expiryDate.trim() ? d.expiryDate.trim() : null,
          rejectionReason: d.decision === "rejected" ? d.rejectionReason.trim() : null,
          reviewNotes: d.reviewNotes.trim() || null,
          revision: d.revision,
        })
      },
    })
    setSubmitting(false)

    if (outcome.status === "ignored_in_flight") return
    if (outcome.status === "validation_failed") {
      setErrorBanner(ar ? outcome.messageAr : outcome.messageEn)
      return
    }
    if (outcome.status === "conflict") {
      setConflictMessage(ar ? outcome.messageAr : outcome.messageEn)
      return
    }
    if (outcome.status === "error") {
      setErrorBanner(ar ? outcome.messageAr : outcome.messageEn)
      return
    }

    onDecisionCommitted({
      documentId: document.id,
      decision: draft.decision,
      title: draft.title.trim() || document.title,
    })
  }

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
            styles.iconButton,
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
          <AppText variant="title" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
            {ar ? "مراجعة الوثيقة" : "Review Document"}
          </AppText>
          <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
            {`${document.fileName} · rev #${document.revision}`}
          </AppText>
        </View>

        <View style={[styles.headerActions, { flexDirection: rowDirection }]}>
          <Pressable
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
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Obsidian Company & Document Context Card */}
        <View style={[styles.heroCard, { backgroundColor: heroBg }]}>
          <View style={[styles.heroTopRow, { flexDirection: rowDirection }]}>
            <StatusBadge
              label={
                isCompanyDoc
                  ? ar
                    ? "وثيقة حساب شركة"
                    : "Company Account Doc"
                  : `${ar ? "مرفق طلب" : "Request Doc"} · ${document.requestTrackingNumber ?? ""}`
              }
              tone={isCompanyDoc ? "warning" : "info"}
              locale={locale}
              resolvedTheme="dark"
            />
            <AppText variant="caption" locale="en" resolvedTheme="dark" latinDigits style={{ color: heroMuted }}>
              {formatDateDMY(document.createdAt)}
            </AppText>
          </View>

          <AppText variant="h2" locale={locale} resolvedTheme="dark" align={textAlign} style={{ color: heroText }}>
            {document.companyName}
          </AppText>
          <AppText variant="caption" locale={locale} resolvedTheme="dark" align={textAlign} style={{ color: heroMuted }}>
            {ar
              ? `السجل التجاري: ${document.commercialRegisterNumber} · رافع الملف: ${document.uploadedByName}`
              : `CR: ${document.commercialRegisterNumber} · Uploaded by: ${document.uploadedByName}`}
          </AppText>
          {document.requestSubject ? (
            <AppText variant="caption" locale={locale} resolvedTheme="dark" align={textAlign} style={{ color: palette.accent }}>
              {`${document.requestTrackingNumber}: ${document.requestSubject}`}
            </AppText>
          ) : null}
        </View>

        {/* Secure Authorized File Preview Card */}
        <View
          style={[
            styles.card,
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}
        >
          <View style={[styles.previewRow, { flexDirection: rowDirection }]}>
            <View style={[styles.fileIconBox, { backgroundColor: palette.accentSoft }]}>
              <AppIcon name="legal-documents" size={22} color={palette.accent} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <AppText
                variant="bodyStrong"
                tone="primary"
                locale="en"
                resolvedTheme={resolvedTheme}
                align={textAlign}
                numberOfLines={1}
              >
                {document.fileName}
              </AppText>
              <AppText
                variant="caption"
                tone="secondary"
                locale={locale}
                resolvedTheme={resolvedTheme}
                align={textAlign}
              >
                {`${getReviewDocumentCategoryLabel(document.category, locale)} · ${formatReviewFileSize(document.fileSize)}`}
              </AppText>
            </View>
          </View>

          <Pressable
            accessibilityRole="button"
            onPress={() => void handleOpenSecurePreview()}
            style={[
              styles.previewBtn,
              { backgroundColor: palette.surface, borderColor: palette.borderStrong },
            ]}
          >
            <AppIcon name="eye" size={16} color={palette.accent} />
            <AppText variant="bodyStrong" tone="accent" locale={locale} resolvedTheme={resolvedTheme}>
              {ar ? "معاينة آمنة للمستند" : "Open Secure Preview"}
            </AppText>
          </Pressable>

          {previewNotice ? (
            <StateBanner
              tone="info"
              message={previewNotice}
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
          ) : null}
        </View>

        {/* Web Preview Sim Toggle */}
        {Platform.OS === "web" ? (
          <View style={[styles.simRow, { flexDirection: rowDirection }]}>
            {(
              [
                { id: "normal", ar: "مراجعة طبيعية", en: "Normal Review" },
                { id: "conflict", ar: "محاكاة معالجة زميل (409)", en: "Sim Colleague 409" },
              ] as const
            ).map((opt) => {
              const active = webSimMode === opt.id
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => {
                    setWebSimMode(opt.id)
                    setConflictMessage(null)
                    setErrorBanner(null)
                  }}
                  style={[
                    styles.simChip,
                    {
                      backgroundColor: active ? palette.accentSoft : palette.surface,
                      borderColor: active ? palette.accent : palette.border,
                    },
                  ]}
                >
                  <AppText
                    variant="caption"
                    tone={active ? "accent" : "secondary"}
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    style={{ fontWeight: active ? "700" : "500" }}
                  >
                    {ar ? opt.ar : opt.en}
                  </AppText>
                </Pressable>
              )
            })}
          </View>
        ) : null}

        {/* Colleague Conflict 409 Recovery Card */}
        {conflictMessage ? (
          <View style={{ gap: 10 }}>
            <StateBanner
              tone="warning"
              title={ar ? "تمت مراجعة الوثيقة بواسطة زميل (409)" : "Already Reviewed by Colleague (409)"}
              message={conflictMessage}
              locale={locale}
              resolvedTheme={resolvedTheme}
            />
            <Pressable
              accessibilityRole="button"
              onPress={onReloadQueueAfterConflict}
              style={[styles.submitBtn, { backgroundColor: palette.warning }]}
            >
              <AppIcon name="refresh-cw" size={17} color="#ffffff" />
              <AppText variant="bodyStrong" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff" }}>
                {ar ? "إعادة تحميل طابور الوثائق" : "Reload Review Queue"}
              </AppText>
            </Pressable>
          </View>
        ) : null}

        {/* Validation / Error Banner */}
        {errorBanner ? (
          <StateBanner
            tone="danger"
            title={ar ? "تعذر حفظ القرار" : "Decision Failed"}
            message={errorBanner}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        ) : liveValidation && !liveValidation.valid && !conflictMessage ? (
          <StateBanner
            tone="warning"
            message={ar ? liveValidation.messageAr : liveValidation.messageEn}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        ) : null}

        {/* Decision Form Card */}
        <View
          style={[
            styles.card,
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}
        >
          <AppText variant="title" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
            {ar ? "قرار المراجعة" : "Review Decision"}
          </AppText>

          {/* Approve vs Reject Segmented Toggle */}
          <View style={[styles.decisionToggleRow, { flexDirection: rowDirection }]}>
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ checked: decision === "approved" }}
              onPress={() => setDecision("approved")}
              style={[
                styles.decisionPill,
                {
                  backgroundColor:
                    decision === "approved" ? palette.positiveSoft : palette.surface,
                  borderColor:
                    decision === "approved" ? palette.positive : palette.borderStrong,
                },
              ]}
            >
              <AppIcon
                name="check-circle"
                size={17}
                color={decision === "approved" ? palette.positive : palette.textTertiary}
              />
              <AppText
                variant="bodyStrong"
                tone={decision === "approved" ? "positive" : "secondary"}
                locale={locale}
                resolvedTheme={resolvedTheme}
              >
                {ar ? "اعتماد الوثيقة" : "Approve"}
              </AppText>
            </Pressable>

            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ checked: decision === "rejected" }}
              onPress={() => setDecision("rejected")}
              style={[
                styles.decisionPill,
                {
                  backgroundColor:
                    decision === "rejected" ? palette.dangerSoft : palette.surface,
                  borderColor:
                    decision === "rejected" ? palette.danger : palette.borderStrong,
                },
              ]}
            >
              <AppIcon
                name="x"
                size={17}
                color={decision === "rejected" ? palette.danger : palette.textTertiary}
              />
              <AppText
                variant="bodyStrong"
                tone={decision === "rejected" ? "danger" : "secondary"}
                locale={locale}
                resolvedTheme={resolvedTheme}
              >
                {ar ? "رفض الوثيقة" : "Reject"}
              </AppText>
            </Pressable>
          </View>

          {decision === "approved" ? (
            <View style={{ gap: 12 }}>
              <View style={{ gap: 6 }}>
                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign} style={{ fontWeight: "700" }}>
                  {ar ? "عنوان المستند المعتمد *" : "VERIFIED TITLE *"}
                </AppText>
                <TextInput
                  value={title}
                  onChangeText={setTitle}
                  placeholder={ar ? "أدخل اسم المستند المعتمد" : "Enter verified document title"}
                  placeholderTextColor={palette.textTertiary}
                  style={[
                    styles.input,
                    { backgroundColor: palette.surface, borderColor: palette.borderStrong, color: palette.textPrimary, textAlign },
                  ]}
                />
              </View>

              <View style={[styles.datePairRow, { flexDirection: rowDirection }]}>
                <View style={{ flex: 1, gap: 6 }}>
                  <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign} style={{ fontWeight: "700" }}>
                    {ar ? "تاريخ الإصدار" : "START DATE"}
                  </AppText>
                  <TextInput
                    value={startDate}
                    onChangeText={setStartDate}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor={palette.textTertiary}
                    style={[
                      styles.input,
                      { backgroundColor: palette.surface, borderColor: palette.borderStrong, color: palette.textPrimary },
                    ]}
                  />
                </View>

                <View style={{ flex: 1, gap: 6 }}>
                  <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign} style={{ fontWeight: "700" }}>
                    {isCompanyDoc
                      ? ar
                        ? "تاريخ الانتهاء *"
                        : "EXPIRY DATE *"
                      : ar
                        ? "تاريخ الانتهاء (اختياري)"
                        : "EXPIRY (OPTIONAL)"}
                  </AppText>
                  <TextInput
                    value={expiryDate}
                    onChangeText={setExpiryDate}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor={palette.textTertiary}
                    style={[
                      styles.input,
                      { backgroundColor: palette.surface, borderColor: palette.borderStrong, color: palette.textPrimary },
                    ]}
                  />
                </View>
              </View>

              {isCompanyDoc ? (
                <View style={[styles.quickDatesRow, { flexDirection: rowDirection }]}>
                  {[1, 2, 5].map((yr) => (
                    <Pressable
                      key={yr}
                      onPress={() => setExpiryDate(addYearsIso(yr))}
                      style={[
                        styles.quickDateChip,
                        { backgroundColor: palette.surface, borderColor: palette.border },
                      ]}
                    >
                      <AppText variant="caption" tone="accent" locale={locale} resolvedTheme={resolvedTheme} style={{ fontWeight: "600" }}>
                        {ar ? `+${yr} سنة` : `+${yr}y`}
                      </AppText>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>
          ) : (
            <View style={{ gap: 10 }}>
              <View style={[styles.labelRow, { flexDirection: rowDirection }]}>
                <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                  {ar ? "سبب الرفض *" : "Rejection Reason *"}
                </AppText>
                <StatusBadge
                  label={ar ? "يظهر للعميل مع إعادة الرفع" : "Visible to client"}
                  tone="danger"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  showDot={false}
                />
              </View>
              <TextInput
                value={rejectionReason}
                onChangeText={setRejectionReason}
                multiline
                numberOfLines={3}
                placeholder={
                  ar
                    ? "اكتب سببًا واضحًا ومفهومًا للعميل حتى يعيد رفع النسخة الصحيحة..."
                    : "Explain clearly what is missing or invalid so the customer can re-upload..."
                }
                placeholderTextColor={palette.textTertiary}
                style={[
                  styles.textArea,
                  {
                    backgroundColor: palette.surface,
                    borderColor: palette.danger,
                    color: palette.textPrimary,
                    textAlign,
                  },
                ]}
              />

              {/* Quick Reason Suggestions */}
              <View style={[styles.quickDatesRow, { flexDirection: rowDirection }]}>
                {(
                  [
                    { ar: "الصورة غير واضحة أو مقصوصة", en: "Image is blurry or cropped" },
                    { ar: "المستند منتهي الصلاحية", en: "Document is expired" },
                    { ar: "البيانات غير مطابقة لبيانات الشركة", en: "Details do not match company info" },
                  ] as const
                ).map((preset) => (
                  <Pressable
                    key={preset.en}
                    onPress={() => setRejectionReason(ar ? preset.ar : preset.en)}
                    style={[
                      styles.quickDateChip,
                      { backgroundColor: palette.surface, borderColor: palette.borderStrong },
                    ]}
                  >
                    <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                      {ar ? preset.ar : preset.en}
                    </AppText>
                  </Pressable>
                ))}
              </View>
            </View>
          )}

          {/* STRICTLY SEPARATED Internal Review Notes (NEVER leaked to customer!) */}
          <View style={[styles.internalSection, { borderTopColor: palette.border }]}>
            <View style={[styles.labelRow, { flexDirection: rowDirection }]}>
              <View style={[styles.internalTitleRow, { flexDirection: rowDirection }]}>
                <AppIcon name="lock" size={14} color={palette.textSecondary} />
                <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                  {ar ? "ملاحظات المراجعة الداخلية" : "Internal Review Notes"}
                </AppText>
              </View>
              <StatusBadge
                label={ar ? "سرية — لا تتسرب للعميل" : "Staff only · hidden"}
                tone="neutral"
                locale={locale}
                resolvedTheme={resolvedTheme}
                showDot={false}
              />
            </View>
            <TextInput
              value={reviewNotes}
              onChangeText={setReviewNotes}
              multiline
              numberOfLines={2}
              placeholder={
                ar
                  ? "ملاحظات داخلية لفريق الامتثال فقط (لا تظهر للعميل في التطبيق أو الإشعارات)..."
                  : "Internal compliance notes for staff only (never exposed to customer)..."
              }
              placeholderTextColor={palette.textTertiary}
              style={[
                styles.textArea,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.border,
                  color: palette.textPrimary,
                  textAlign,
                  minHeight: 68,
                },
              ]}
            />
          </View>

          {!conflictMessage ? (
            <Pressable
              accessibilityRole="button"
              disabled={submitting || (liveValidation !== null && !liveValidation.valid)}
              onPress={() => void handleSubmit()}
              style={[
                styles.submitBtn,
                {
                  backgroundColor:
                    submitting || (liveValidation !== null && !liveValidation.valid)
                      ? palette.muted
                      : decision === "approved"
                        ? palette.positive
                        : palette.danger,
                },
              ]}
            >
              <AppIcon
                name={decision === "approved" ? "check-circle" : "x"}
                size={18}
                color="#ffffff"
              />
              <AppText variant="bodyStrong" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff" }}>
                {submitting
                  ? ar
                    ? "جارٍ حفظ القرار..."
                    : "Saving decision..."
                  : decision === "approved"
                    ? ar
                      ? "تأكيد اعتماد الوثيقة"
                      : "Confirm Document Approval"
                    : ar
                      ? "تأكيد رفض الوثيقة وإبلاغ العميل"
                      : "Confirm Rejection & Notify Client"}
              </AppText>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>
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
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 10,
  },
  headerActions: {
    alignItems: "center",
    gap: 6,
  },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  scrollContent: {
    padding: LAYOUT.screenPadding,
    gap: 14,
    paddingBottom: 32,
  },
  heroCard: {
    borderRadius: RADIUS.xl,
    padding: 18,
    gap: 8,
  },
  heroTopRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  card: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  previewRow: {
    alignItems: "center",
    gap: 12,
  },
  fileIconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  previewBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 11,
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  simRow: {
    flexWrap: "wrap",
    gap: 8,
  },
  simChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  decisionToggleRow: {
    gap: 10,
  },
  decisionPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    paddingVertical: 12,
    borderRadius: RADIUS.md,
    borderWidth: 1.5,
  },
  datePairRow: {
    gap: 10,
  },
  input: {
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    height: 44,
    fontSize: 14,
  },
  quickDatesRow: {
    flexWrap: "wrap",
    gap: 8,
  },
  quickDateChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  labelRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  internalSection: {
    paddingTop: 12,
    borderTopWidth: 1,
    gap: 8,
  },
  internalTitleRow: {
    alignItems: "center",
    gap: 5,
  },
  textArea: {
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 82,
    fontSize: 14,
    textAlignVertical: "top",
  },
  submitBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    borderRadius: RADIUS.md,
  },
})
