/**
 * MOB-053 — Email Compose, Full Reply & Reply All Modal Sheet.
 *
 * - Supports New Message, Full Reply (with attachments), and Reply All (with `To` & `CC`).
 * - Excludes employee's own email & deduplicates recipients, displaying a live pre-send
 *   Recipient Review box so the employee verifies exact `To` & `CC` targets before sending!
 * - Preserves saved IMAP message reference (`reply: { folder, uid, uidValidity }`) and locks
 *   sending under a stable UUID `requestId` whenever an outcome is uncertain (ZERO auto-retry!).
 * - Supports up to 5 attachments / 5 MiB total with instant size & count validation.
 */

import React, { useMemo, useRef, useState } from "react"
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"
import { AppIcon } from "../ui/AppIcon"
import { AppText } from "../ui/AppText"
import { StateBanner } from "../ui"
import { IsolatedEmailBody } from "./MailboxEmailViewerComponents"
import { MailboxPersonalDetailsControls } from "./MailboxPersonalDetailsModal"
import { isRtlLocale, type AppLocale } from "../../i18n/translations"
import type { MailboxPersonalDetails } from "../../staff/mailboxCore"
import {
  buildRecipientReviewSummary,
  MAILBOX_MAX_ATTACHMENTS,
  MAILBOX_MAX_ATTACHMENTS_TOTAL_BYTES,
  MAILBOX_MAX_BODY_LENGTH,
  MAILBOX_MAX_SUBJECT_LENGTH,
  validateMailboxDraftAttachments,
  type MailboxComposeDraft,
  type MailboxDraftAttachment,
} from "../../staff/mailboxComposeCore"
import {
  getNileLinkMailboxSignature,
  type PersonalDetailsInput,
} from "../../staff/mailboxSignatureCore"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  type ResolvedTheme,
} from "../../theme/tokens"

export interface MailboxComposeSheetProps {
  visible: boolean
  draft: MailboxComposeDraft | null
  ownEmail: string | null
  employeeName: string | null
  personal?: MailboxPersonalDetails | null
  personalActive?: boolean
  initialSigPreviewOpen?: boolean
  initialEditPersonalOpen?: boolean
  sending: boolean
  uncertainLocked: boolean
  errorMessage: string | null
  locale: AppLocale
  resolvedTheme: ResolvedTheme
  onChangeDraft: (next: MailboxComposeDraft) => void
  onTogglePersonal?: (nextActive: boolean) => void
  onSavePersonal?: (values: PersonalDetailsInput) => Promise<void>
  onSubmit: () => void
  onClose: () => void
}

const SAMPLE_PREVIEW_PDF_BASE64 =
  "JVBERi0xLjQKMSAwIG9iaiA8PCAvVHlwZSAvQ2F0YWxvZyA+PiBlbmRvYmoKdHJhaWxlciA8PCAvUm9vdCAxIDAgUiA+Pg=="

export function MailboxComposeSheet({
  visible,
  draft,
  ownEmail,
  employeeName,
  personal = null,
  personalActive = false,
  initialSigPreviewOpen = false,
  initialEditPersonalOpen = false,
  sending,
  uncertainLocked,
  errorMessage,
  locale,
  resolvedTheme,
  onChangeDraft,
  onTogglePersonal,
  onSavePersonal,
  onSubmit,
  onClose,
}: MailboxComposeSheetProps) {
  const palette = getPalette(resolvedTheme)
  const ar = locale === "ar"
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"

  const [attaching, setAttaching] = useState(false)
  const [localAttachError, setLocalAttachError] = useState<string | null>(null)
  const [showSigPreview, setShowSigPreview] = useState<boolean>(initialSigPreviewOpen)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const review = useMemo(() => {
    if (!draft) {
      return {
        to: [],
        cc: [],
        invalidAddresses: [],
        excludedSelfCount: 0,
        deduplicatedCount: 0,
        exceedsLimit: false,
      }
    }
    return buildRecipientReviewSummary({
      toInput: draft.to,
      ccInput: draft.cc,
      ownEmail,
      excludeOwnEmail: draft.mode !== "new",
    })
  }, [draft, ownEmail])

  const effectivePersonalActive = Boolean(personalActive && draft?.includeSignature)

  const previewSig = useMemo(
    () =>
      getNileLinkMailboxSignature({
        preview: true,
        employee: effectivePersonalActive ? personal : null,
        fallbackEmail: ownEmail,
      }),
    [effectivePersonalActive, ownEmail, personal],
  )

  const totalAttachBytes = useMemo(
    () => (draft?.attachments || []).reduce((sum, a) => sum + a.sizeBytes, 0),
    [draft?.attachments],
  )

  const canSend = Boolean(
    draft &&
      !sending &&
      !attaching &&
      !uncertainLocked &&
      review.to.length > 0 &&
      review.invalidAddresses.length === 0 &&
      !review.exceedsLimit &&
      (draft.text.trim().length > 0 ||
        Boolean(draft.quote?.trim()) ||
        draft.includeSignature),
  )

  const handleWebFileSelection = async (files: FileList | null) => {
    if (!files || files.length === 0 || !draft) return
    setLocalAttachError(null)
    setAttaching(true)
    try {
      const readAll = await Promise.all(
        Array.from(files).map(
          (file) =>
            new Promise<{ name: string; contentType: string; base64: string; sizeBytes: number }>(
              (resolve, reject) => {
                const reader = new FileReader()
                reader.onerror = () => reject(new Error("READ_FAILED"))
                reader.onload = () => {
                  const dataUrl = String(reader.result || "")
                  const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] || "" : ""
                  resolve({
                    name: file.name,
                    contentType: file.type || "application/octet-stream",
                    base64,
                    sizeBytes: file.size,
                  })
                }
                reader.readAsDataURL(file)
              },
            ),
        ),
      )
      const check = validateMailboxDraftAttachments(draft.attachments, readAll)
      if (!check.ok) {
        setLocalAttachError(
          check.code === "TOO_MANY_FILES"
            ? ar
              ? `الحد الأقصى للمرفقات هو ${MAILBOX_MAX_ATTACHMENTS} ملفات.`
              : `Maximum ${MAILBOX_MAX_ATTACHMENTS} attachments allowed.`
            : check.code === "ATTACHMENTS_TOO_LARGE"
              ? ar
                ? "إجمالي حجم المرفقات يتجاوز 5 ميجابايت."
                : "Total attachments exceed the 5 MB limit."
              : ar
                ? "تعذر قراءة الملف المحدد."
                : "Could not read the selected file.",
        )
        return
      }
      onChangeDraft({ ...draft, attachments: check.next })
    } catch {
      setLocalAttachError(ar ? "تعذر قراءة المرفق." : "Could not read attachment.")
    } finally {
      setAttaching(false)
    }
  }

  const handleAttachSamplePreview = () => {
    if (!draft) return
    setLocalAttachError(null)
    const sample: MailboxDraftAttachment = {
      name: `Customs_Packing_List_${draft.attachments.length + 1}.pdf`,
      contentType: "application/pdf",
      base64: SAMPLE_PREVIEW_PDF_BASE64,
      sizeBytes: 148 * 1024,
    }
    const check = validateMailboxDraftAttachments(draft.attachments, [sample])
    if (!check.ok) {
      setLocalAttachError(
        ar
          ? `الحد الأقصى للمرفقات ${MAILBOX_MAX_ATTACHMENTS} ملفات (5 ميجابايت إجمالًا).`
          : `Limit is ${MAILBOX_MAX_ATTACHMENTS} files (5 MB total).`,
      )
      return
    }
    onChangeDraft({ ...draft, attachments: check.next })
  }

  const handleRemoveAttachment = (index: number) => {
    if (!draft || sending || uncertainLocked) return
    onChangeDraft({
      ...draft,
      attachments: draft.attachments.filter((_, i) => i !== index),
    })
  }

  const sheetTitle =
    draft?.mode === "reply_all"
      ? ar
        ? "الرد على الكل (Reply All)"
        : "Reply All"
      : draft?.mode === "reply"
        ? ar
          ? "الرد على الرسالة"
          : "Reply"
        : ar
          ? "رسالة بريد جديدة"
          : "New Message"

  const disabledFields = sending || attaching || uncertainLocked

  return (
    <Modal
      visible={visible && Boolean(draft)}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={() => {
        if (!sending && !attaching) onClose()
      }}
    >
      <SafeAreaView style={[styles.root, { backgroundColor: palette.canvas }]}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          {/* Header */}
          <View
            style={[
              styles.header,
              {
                flexDirection: rowDirection,
                backgroundColor: palette.surface,
                borderBottomColor: palette.border,
              },
            ]}
          >
            <Pressable
              accessibilityRole="button"
              disabled={sending || attaching}
              onPress={onClose}
              style={[
                styles.headerBtn,
                {
                  flexDirection: rowDirection,
                  backgroundColor: palette.card,
                  borderColor: palette.borderStrong,
                  opacity: sending || attaching ? 0.5 : 1,
                },
              ]}
            >
              <AppIcon name="x" size={15} color={palette.textPrimary} />
              <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} style={{ fontWeight: "700" }}>
                {ar ? "إغلاق" : "Close"}
              </AppText>
            </Pressable>

            <AppText
              variant="bodyStrong"
              tone="primary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              numberOfLines={1}
              style={{ flex: 1, textAlign: "center" }}
            >
              {sheetTitle}
            </AppText>

            <Pressable
              accessibilityRole="button"
              disabled={!canSend}
              onPress={onSubmit}
              style={[
                styles.sendHeaderBtn,
                {
                  flexDirection: rowDirection,
                  backgroundColor: palette.accent,
                  opacity: canSend ? 1 : 0.45,
                },
              ]}
            >
              <AppIcon name="send" size={14} color="#ffffff" />
              <AppText variant="caption" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff", fontWeight: "700" }}>
                {sending ? (ar ? "جارٍ..." : "Sending...") : ar ? "إرسال" : "Send"}
              </AppText>
            </Pressable>
          </View>

          {draft ? (
            <ScrollView
              contentContainerStyle={styles.scrollBody}
              keyboardShouldPersistTaps="handled"
            >
              {/* From + Saved IMAP Reply Reference */}
              <View
                style={[
                  styles.metaStrip,
                  { backgroundColor: palette.surface, borderColor: palette.border },
                ]}
              >
                <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme} align={textAlign}>
                  {`${ar ? "من: " : "From: "}${ownEmail || "—"}`}
                </AppText>
                {draft.reply ? (
                  <AppText variant="caption" tone="tertiary" locale="en" resolvedTheme={resolvedTheme} latinDigits align={textAlign}>
                    {`${ar ? "مرجع رسالة محفوظة:" : "Saved ref:"} ${draft.reply.folder} · #${draft.reply.uid}`}
                  </AppText>
                ) : null}
              </View>

              {/* Uncertain Outcome Lock Banner (Stable Attempt ID — Zero Auto-Retry!) */}
              {uncertainLocked ? (
                <View
                  style={[
                    styles.uncertainBox,
                    { backgroundColor: palette.warningSoft, borderColor: palette.warning },
                  ]}
                >
                  <AppText variant="bodyStrong" tone="warning" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                    {ar ? "تم قفل إعادة الإرسال لحماية العميل من التكرار" : "Resend locked to prevent duplicate email"}
                  </AppText>
                  <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                    {ar
                      ? "تعذر تأكيد نتيجة الإرسال. راجع مجلد «عناصر المرسل» أولًا قبل إنشاء رسالة جديدة؛ معرّف المحاولة محفوظ ولن نعيد الإرسال تلقائيًا."
                      : "The send outcome could not be confirmed. Check Sent Items first before composing a new message; the attempt ID is preserved and will never auto-retry."}
                  </AppText>
                  <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme} latinDigits align={textAlign}>
                    {`Attempt ID: ${draft.requestId}`}
                  </AppText>
                </View>
              ) : null}

              {errorMessage ? (
                <StateBanner tone="danger" message={errorMessage} locale={locale} resolvedTheme={resolvedTheme} />
              ) : null}
              {localAttachError ? (
                <StateBanner tone="warning" message={localAttachError} locale={locale} resolvedTheme={resolvedTheme} />
              ) : null}

              {/* To Input */}
              <View style={styles.fieldGroup}>
                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign} style={{ fontWeight: "700" }}>
                  {ar ? "إلى (To — افصل العناوين بفاصلة)" : "To (comma-separated)"}
                </AppText>
                <TextInput
                  value={draft.to}
                  editable={!disabledFields}
                  onChangeText={(to) => onChangeDraft({ ...draft, to })}
                  placeholder="client@company.com"
                  placeholderTextColor={palette.textTertiary}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  style={[
                    styles.input,
                    {
                      backgroundColor: palette.card,
                      borderColor: palette.borderStrong,
                      color: palette.textPrimary,
                      opacity: disabledFields ? 0.6 : 1,
                    },
                  ]}
                />
              </View>

              {/* CC Input */}
              <View style={styles.fieldGroup}>
                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign} style={{ fontWeight: "700" }}>
                  {ar ? "نسخة (CC — اختياري)" : "CC (optional)"}
                </AppText>
                <TextInput
                  value={draft.cc}
                  editable={!disabledFields}
                  onChangeText={(cc) => onChangeDraft({ ...draft, cc })}
                  placeholder="docs@company.com, ops@partner.com"
                  placeholderTextColor={palette.textTertiary}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  style={[
                    styles.input,
                    {
                      backgroundColor: palette.card,
                      borderColor: palette.borderStrong,
                      color: palette.textPrimary,
                      opacity: disabledFields ? 0.6 : 1,
                    },
                  ]}
                />
              </View>

              {/* Pre-Send Recipient Review Box (Shows Exact Deduplicated To & CC + Self Exclusion!) */}
              <View
                style={[
                  styles.reviewCard,
                  {
                    backgroundColor: palette.surface,
                    borderColor:
                      review.invalidAddresses.length > 0 || review.exceedsLimit
                        ? palette.danger
                        : palette.borderStrong,
                  },
                ]}
              >
                <View style={[styles.reviewHead, { flexDirection: rowDirection }]}>
                  <AppIcon name="users" size={14} color={palette.accent} />
                  <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} style={{ fontWeight: "700" }}>
                    {ar ? "مراجعة المستلمين قبل الإرسال" : "Recipient Review Before Sending"}
                  </AppText>
                </View>

                {review.to.length > 0 ? (
                  <View style={[styles.reviewChipsWrap, { flexDirection: rowDirection }]}>
                    <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme} style={{ fontWeight: "700" }}>
                      {ar ? "إلى:" : "To:"}
                    </AppText>
                    {review.to.map((addr) => (
                      <View
                        key={`to-${addr}`}
                        style={[
                          styles.recipientChip,
                          { backgroundColor: palette.accentSoft, borderColor: palette.accent },
                        ]}
                      >
                        <AppText variant="caption" locale="en" resolvedTheme={resolvedTheme} style={{ color: palette.accent, fontWeight: "600", fontSize: 11 }}>
                          {addr}
                        </AppText>
                      </View>
                    ))}
                  </View>
                ) : (
                  <AppText variant="caption" tone="warning" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                    {ar ? "أضف مستلمًا صالحًا واحدًا على الأقل في حقل «إلى»." : "Add at least one valid recipient in To."}
                  </AppText>
                )}

                {review.cc.length > 0 ? (
                  <View style={[styles.reviewChipsWrap, { flexDirection: rowDirection }]}>
                    <AppText variant="caption" tone="tertiary" locale="en" resolvedTheme={resolvedTheme} style={{ fontWeight: "700" }}>
                      CC:
                    </AppText>
                    {review.cc.map((addr) => (
                      <View
                        key={`cc-${addr}`}
                        style={[
                          styles.recipientChip,
                          { backgroundColor: palette.card, borderColor: palette.borderStrong },
                        ]}
                      >
                        <AppText variant="caption" tone="primary" locale="en" resolvedTheme={resolvedTheme} style={{ fontSize: 11 }}>
                          {addr}
                        </AppText>
                      </View>
                    ))}
                  </View>
                ) : null}

                {review.excludedSelfCount > 0 || review.deduplicatedCount > 0 ? (
                  <AppText variant="caption" tone="positive" locale={locale} resolvedTheme={resolvedTheme} align={textAlign} style={{ fontSize: 11 }}>
                    {ar
                      ? `تم التنقية تلقائيًا: ${
                          review.excludedSelfCount > 0 ? "استبعاد بريدك الشخصي" : ""
                        }${review.excludedSelfCount > 0 && review.deduplicatedCount > 0 ? " · " : ""}${
                          review.deduplicatedCount > 0
                            ? `دمج ${review.deduplicatedCount} عنوان مكرر`
                            : ""
                        }.`
                      : `Auto-cleaned: ${
                          review.excludedSelfCount > 0 ? "excluded your own email" : ""
                        }${review.excludedSelfCount > 0 && review.deduplicatedCount > 0 ? " · " : ""}${
                          review.deduplicatedCount > 0
                            ? `removed ${review.deduplicatedCount} duplicate(s)`
                            : ""
                        }.`}
                  </AppText>
                ) : null}

                {review.invalidAddresses.length > 0 ? (
                  <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                    {ar
                      ? `عناوين غير صالحة: ${review.invalidAddresses.join("، ")}`
                      : `Invalid email address(es): ${review.invalidAddresses.join(", ")}`}
                  </AppText>
                ) : null}

                {review.exceedsLimit ? (
                  <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                    {ar ? "الحد الأقصى 20 مستلمًا لكل حقل." : "Maximum 20 recipients per field."}
                  </AppText>
                ) : null}
              </View>

              {/* Subject Input */}
              <View style={styles.fieldGroup}>
                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign} style={{ fontWeight: "700" }}>
                  {ar ? "الموضوع" : "Subject"}
                </AppText>
                <TextInput
                  value={draft.subject}
                  editable={!disabledFields}
                  maxLength={MAILBOX_MAX_SUBJECT_LENGTH}
                  onChangeText={(subject) => onChangeDraft({ ...draft, subject })}
                  placeholder={ar ? "موضوع الرسالة" : "Email subject"}
                  placeholderTextColor={palette.textTertiary}
                  style={[
                    styles.input,
                    {
                      backgroundColor: palette.card,
                      borderColor: palette.borderStrong,
                      color: palette.textPrimary,
                      textAlign,
                      opacity: disabledFields ? 0.6 : 1,
                    },
                  ]}
                />
              </View>

              {/* Message Body */}
              <View style={styles.fieldGroup}>
                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign} style={{ fontWeight: "700" }}>
                  {ar ? "نص الرسالة" : "Message"}
                </AppText>
                <TextInput
                  value={draft.text}
                  editable={!disabledFields}
                  multiline
                  numberOfLines={6}
                  maxLength={MAILBOX_MAX_BODY_LENGTH}
                  onChangeText={(text) => onChangeDraft({ ...draft, text })}
                  placeholder={ar ? "اكتب رسالتك هنا..." : "Write your message here..."}
                  placeholderTextColor={palette.textTertiary}
                  textAlignVertical="top"
                  style={[
                    styles.textArea,
                    {
                      backgroundColor: palette.card,
                      borderColor: palette.borderStrong,
                      color: palette.textPrimary,
                      textAlign,
                      opacity: disabledFields ? 0.6 : 1,
                    },
                  ]}
                />
              </View>

              {/* Signature Toggle + My Details (`بياناتي` / `تعديل`) + Live Light English Preview */}
              <View style={[styles.sigRow, { flexDirection: rowDirection }]}>
                <Pressable
                  accessibilityRole="button"
                  disabled={disabledFields}
                  onPress={() =>
                    onChangeDraft({ ...draft, includeSignature: !draft.includeSignature })
                  }
                  style={[
                    styles.toggleChip,
                    {
                      flexDirection: rowDirection,
                      backgroundColor: draft.includeSignature ? palette.accentSoft : palette.card,
                      borderColor: draft.includeSignature ? palette.accent : palette.borderStrong,
                    },
                  ]}
                >
                  <AppIcon
                    name="pencil"
                    size={13}
                    color={draft.includeSignature ? palette.accent : palette.textSecondary}
                  />
                  <AppText
                    variant="caption"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    style={{
                      color: draft.includeSignature ? palette.accent : palette.textPrimary,
                      fontWeight: "700",
                    }}
                  >
                    {draft.includeSignature
                      ? ar
                        ? "التوقيع الإلكتروني مفعّل"
                        : "Signature included"
                      : ar
                        ? "إدراج التوقيع الإلكتروني"
                        : "Include signature"}
                  </AppText>
                </Pressable>

                {onTogglePersonal && onSavePersonal ? (
                  <MailboxPersonalDetailsControls
                    personal={personal}
                    employeeName={employeeName}
                    workEmail={ownEmail}
                    active={effectivePersonalActive}
                    disabled={disabledFields}
                    initialEditorOpen={initialEditPersonalOpen}
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    onToggleActive={(nextOn) => {
                      onTogglePersonal(nextOn)
                      if (nextOn && !draft.includeSignature) {
                        onChangeDraft({ ...draft, includeSignature: true, includePersonal: true })
                      } else {
                        onChangeDraft({ ...draft, includePersonal: nextOn })
                      }
                    }}
                    onSavePersonal={onSavePersonal}
                  />
                ) : null}

                {draft.includeSignature ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setShowSigPreview((v) => !v)}
                    style={[
                      styles.toggleChip,
                      {
                        backgroundColor: palette.card,
                        borderColor: palette.borderStrong,
                      },
                    ]}
                  >
                    <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                      {showSigPreview
                        ? ar
                          ? "إخفاء المعاينة"
                          : "Hide preview"
                        : ar
                          ? "معاينة التوقيع"
                          : "Preview signature"}
                    </AppText>
                  </Pressable>
                ) : null}
              </View>

              {draft.includeSignature && showSigPreview ? (
                <View style={styles.sigPreviewBox}>
                  <IsolatedEmailBody
                    html={previewSig.html}
                    text={previewSig.text}
                    title={ar ? "معاينة التوقيع الاحترافي" : "Professional signature preview"}
                    emptyText=""
                    mode="inline"
                    locale="en"
                    resolvedTheme="light"
                  />
                </View>
              ) : null}

              {/* Attachments Section (up to 5 files / 5 MiB total) */}
              <View style={styles.fieldGroup}>
                <View style={[styles.attachHeadRow, { flexDirection: rowDirection }]}>
                  <Pressable
                    accessibilityRole="button"
                    disabled={disabledFields || draft.attachments.length >= MAILBOX_MAX_ATTACHMENTS}
                    onPress={() => {
                      if (Platform.OS === "web") {
                        fileInputRef.current?.click()
                      } else {
                        setLocalAttachError(
                          ar
                            ? "على الجهاز الحقيقي اختر ملفًا حتى 5 ميجابايت إجمالًا (أو أرسل من الويب ميل)."
                            : "On native device pick files up to 5 MB total.",
                        )
                      }
                    }}
                    style={[
                      styles.toggleChip,
                      {
                        flexDirection: rowDirection,
                        backgroundColor: palette.card,
                        borderColor: palette.borderStrong,
                        opacity:
                          disabledFields || draft.attachments.length >= MAILBOX_MAX_ATTACHMENTS
                            ? 0.5
                            : 1,
                      },
                    ]}
                  >
                    <AppIcon name="paperclip" size={14} color={palette.accent} />
                    <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} style={{ fontWeight: "700" }}>
                      {ar ? "إرفاق ملفات (حتى 5 م.ب)" : "Attach files (5 MB max)"}
                    </AppText>
                  </Pressable>

                  {Platform.OS === "web" ? (
                    <>
                      {React.createElement("input", {
                        ref: fileInputRef,
                        type: "file",
                        multiple: true,
                        style: { display: "none" },
                        onChange: (e: { target: { files: FileList | null; value: string } }) => {
                          void handleWebFileSelection(e.target.files)
                          e.target.value = ""
                        },
                      })}
                      <Pressable
                        accessibilityRole="button"
                        disabled={disabledFields || draft.attachments.length >= MAILBOX_MAX_ATTACHMENTS}
                        onPress={handleAttachSamplePreview}
                        style={[
                          styles.toggleChip,
                          {
                            backgroundColor: palette.surface,
                            borderColor: palette.borderStrong,
                          },
                        ]}
                      >
                        <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                          {ar ? "+ مرفق تجريبي" : "+ Sample PDF"}
                        </AppText>
                      </Pressable>
                    </>
                  ) : null}
                </View>

                {draft.attachments.length > 0 ? (
                  <View style={[styles.attachList, { flexDirection: rowDirection }]}>
                    {draft.attachments.map((att, idx) => (
                      <View
                        key={`${att.name}-${idx}`}
                        style={[
                          styles.attachChip,
                          {
                            flexDirection: rowDirection,
                            backgroundColor: palette.card,
                            borderColor: palette.borderStrong,
                          },
                        ]}
                      >
                        <AppIcon name="file-text" size={12} color={palette.accent} />
                        <AppText
                          variant="caption"
                          tone="primary"
                          locale="en"
                          resolvedTheme={resolvedTheme}
                          latinDigits
                          numberOfLines={1}
                          style={{ maxWidth: 180 }}
                        >
                          {`${att.name} (${Math.max(1, Math.ceil(att.sizeBytes / 1024))} KB)`}
                        </AppText>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={ar ? "إزالة المرفق" : "Remove attachment"}
                          onPress={() => handleRemoveAttachment(idx)}
                          hitSlop={6}
                        >
                          <AppIcon name="x" size={12} color={palette.textSecondary} />
                        </Pressable>
                      </View>
                    ))}
                    <AppText variant="caption" tone="tertiary" locale="en" resolvedTheme={resolvedTheme} latinDigits>
                      {`${draft.attachments.length}/${MAILBOX_MAX_ATTACHMENTS} · ${(
                        totalAttachBytes /
                        (1024 * 1024)
                      ).toFixed(2)} / ${(MAILBOX_MAX_ATTACHMENTS_TOTAL_BYTES / (1024 * 1024)).toFixed(0)} MB`}
                    </AppText>
                  </View>
                ) : null}
              </View>

              {/* Quoted Original Preview (when replying) */}
              {draft.quote ? (
                <View
                  style={[
                    styles.quoteBox,
                    {
                      backgroundColor: palette.surface,
                      borderColor: palette.border,
                      borderRightWidth: rtl ? 3 : 1,
                      borderLeftWidth: rtl ? 1 : 3,
                      borderRightColor: rtl ? palette.accent : palette.border,
                      borderLeftColor: rtl ? palette.border : palette.accent,
                    },
                  ]}
                >
                  <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign} style={{ fontWeight: "700" }}>
                    {ar ? "الرسالة المقتبسة:" : "Quoted original:"}
                  </AppText>
                  <AppText
                    variant="caption"
                    tone="secondary"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    align={textAlign}
                    numberOfLines={5}
                  >
                    {draft.quote}
                  </AppText>
                </View>
              ) : null}

              {/* Honest Delivery Disclosure (Never promises inbox delivery!) */}
              <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                {ar
                  ? "ملاحظة: قبول خادم البريد للإرسال لا يضمن وصول الرسالة إلى صندوق الوارد لدى المستلم."
                  : "Note: Server acceptance for sending does not guarantee inbox delivery."}
              </AppText>
            </ScrollView>
          ) : null}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 8,
  },
  headerBtn: {
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  sendHeaderBtn: {
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  scrollBody: {
    padding: LAYOUT.screenPadding,
    gap: 12,
    paddingBottom: 36,
  },
  metaStrip: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 2,
  },
  uncertainBox: {
    borderRadius: 12,
    borderWidth: 1.25,
    padding: 12,
    gap: 4,
  },
  fieldGroup: {
    gap: 5,
  },
  input: {
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  textArea: {
    minHeight: 128,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  reviewCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    gap: 8,
  },
  reviewHead: {
    alignItems: "center",
    gap: 6,
  },
  reviewChipsWrap: {
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
  },
  recipientChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  sigRow: {
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
  },
  sigPreviewBox: {
    borderRadius: 12,
    overflow: "hidden",
  },
  toggleChip: {
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  attachHeadRow: {
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
  },
  attachList: {
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
    marginTop: 4,
  },
  attachChip: {
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  quoteBox: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
    gap: 4,
  },
})
