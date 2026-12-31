/**
 * MOB-049 — Company WhatsApp Images & Documents Components:
 * - `WhatsAppMediaBubble`: Authorized image thumbnail + document card with Preview, Download, and Open.
 *   Strictly blocks rendering/URL exposure when unauthorized or hidden!
 * - `WhatsAppStagedAttachmentBar`: Staged photo/document preview chip above composer with Cancel (`x`).
 * - `WhatsAppAttachmentPickerSheet`: Photo & Document picker matching exact `v1.0` formats & size caps.
 * - `WhatsAppMediaPreviewSheet`: Full preview modal with Download, Open, and Close actions.
 */

import React, { useState } from "react"
import { Image, Linking, Platform, Pressable, StyleSheet, View } from "react-native"
import { BottomSheet, StateBanner } from "../ui"
import { AppIcon } from "../ui/AppIcon"
import { AppText } from "../ui/AppText"
import { isRtlLocale, type AppLocale } from "../../i18n/translations"
import {
  WHATSAPP_BRAND_GREEN,
  WHATSAPP_BRAND_GREEN_DARK,
  type WhatsAppMessageItem,
} from "../../staff/whatsappInboxCore"
import {
  createSampleValidPdfBytes,
  createSampleValidPngBytes,
  formatAttachmentBytes,
  getWhatsAppAttachmentErrorMessage,
  resolveAuthorizedWhatsAppMediaAccess,
  validateWhatsAppAttachment,
  WHATSAPP_ATTACHMENT_ACCEPT_STRING,
  type WhatsAppSelectedAttachment,
} from "../../staff/whatsappAttachmentCore"
import { getPalette, RADIUS, type ResolvedTheme } from "../../theme/tokens"

export interface WhatsAppMediaBubbleProps {
  baseUrl: string
  isAuthorizedStaff: boolean
  denied: boolean
  conversationId: string
  message: WhatsAppMessageItem
  outgoing: boolean
  locale: AppLocale
  resolvedTheme: ResolvedTheme
  onOpenPreview: (msg: WhatsAppMessageItem, url: string) => void
  onDownloadOrOpen: (msg: WhatsAppMessageItem, url: string, action: "download" | "open") => void
}

export function WhatsAppMediaBubble({
  baseUrl,
  isAuthorizedStaff,
  denied,
  conversationId,
  message,
  outgoing,
  locale,
  resolvedTheme,
  onOpenPreview,
  onDownloadOrOpen,
}: WhatsAppMediaBubbleProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"
  const ar = locale === "ar"
  const [imageLoadError, setImageLoadError] = useState(false)

  const access = resolveAuthorizedWhatsAppMediaAccess({
    baseUrl,
    isAuthorizedStaff,
    denied,
    conversationId,
    message,
  })

  if (!access.allowed) {
    return (
      <View
        style={[
          styles.blockedMediaBox,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        <AppIcon name="lock" size={14} color={palette.textTertiary} />
        <AppText
          variant="caption"
          tone="secondary"
          locale={locale}
          resolvedTheme={resolvedTheme}
          align={textAlign}
          style={{ flex: 1 }}
        >
          {getWhatsAppAttachmentErrorMessage("unauthorized", locale)}
        </AppText>
      </View>
    )
  }

  if (access.mediaKind === "image") {
    const label =
      message.body && message.body !== "[Media]"
        ? message.body
        : ar
          ? "صورة مرفقة"
          : "Attached image"

    return (
      <View style={styles.imageBubbleWrap}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={ar ? "معاينة الصورة" : "Preview image"}
          onPress={() => onOpenPreview(message, access.url)}
          style={[
            styles.imageFrame,
            {
              backgroundColor:
                resolvedTheme === "dark" ? "#1e2a25" : "#eef4f1",
              borderColor: palette.borderStrong,
            },
          ]}
        >
          {Platform.OS !== "web" && !imageLoadError ? (
            <Image
              source={{ uri: access.url }}
              style={styles.nativeThumb}
              resizeMode="cover"
              onError={() => setImageLoadError(true)}
            />
          ) : (
            <View style={styles.webImageMock}>
              <View
                style={[
                  styles.imageIconCircle,
                  { backgroundColor: "rgba(22, 163, 108, 0.16)" },
                ]}
              >
                <AppIcon name="image" size={26} color={WHATSAPP_BRAND_GREEN} />
              </View>
              <AppText
                variant="caption"
                tone="primary"
                locale={locale}
                resolvedTheme={resolvedTheme}
                align="center"
                numberOfLines={1}
                style={{ fontWeight: "700" }}
              >
                {imageLoadError
                  ? getWhatsAppAttachmentErrorMessage("download_failed", locale)
                  : label}
              </AppText>
              <AppText
                variant="caption"
                tone="tertiary"
                locale={locale}
                resolvedTheme={resolvedTheme}
                align="center"
                style={{ fontSize: 11 }}
              >
                {ar ? "اضغط للمعاينة أو التنزيل" : "Tap to preview or download"}
              </AppText>
            </View>
          )}
        </Pressable>

        <View style={[styles.mediaActionsBar, { flexDirection: rowDirection }]}>
          <Pressable
            accessibilityRole="button"
            onPress={() => onOpenPreview(message, access.url)}
            style={[styles.mediaChipBtn, { borderColor: palette.borderStrong }]}
          >
            <AppIcon name="eye" size={12} color={WHATSAPP_BRAND_GREEN} />
            <AppText
              variant="caption"
              locale={locale}
              resolvedTheme={resolvedTheme}
              style={{ fontSize: 11, color: WHATSAPP_BRAND_GREEN, fontWeight: "700" }}
            >
              {ar ? "معاينة" : "Preview"}
            </AppText>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => onDownloadOrOpen(message, access.url, "download")}
            style={[styles.mediaChipBtn, { borderColor: palette.borderStrong }]}
          >
            <AppIcon name="download" size={12} color={palette.textSecondary} />
            <AppText
              variant="caption"
              tone="secondary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              style={{ fontSize: 11, fontWeight: "600" }}
            >
              {ar ? "تنزيل" : "Download"}
            </AppText>
          </Pressable>
        </View>
      </View>
    )
  }

  // Document card (`PDF`, `DOCX`, `XLSX`, `PPTX`, `TXT`)
  const docName =
    message.body && message.body !== "[Media]" && message.body !== "[Attachment]"
      ? message.body
      : ar
        ? "مستند مرفق"
        : "Attached document"
  const extMatch = /\.([a-z0-9]{2,5})$/i.exec(docName)
  const badge = extMatch ? extMatch[1]!.toUpperCase() : "PDF"

  return (
    <View style={styles.docBubbleWrap}>
      <View
        style={[
          styles.docCard,
          {
            flexDirection: rowDirection,
            backgroundColor: outgoing
              ? resolvedTheme === "dark"
                ? "rgba(255,255,255,0.06)"
                : "rgba(255,255,255,0.72)"
              : palette.surface,
            borderColor: palette.borderStrong,
          },
        ]}
      >
        <View style={[styles.docBadgeBox, { backgroundColor: "rgba(164, 73, 42, 0.14)" }]}>
          <AppIcon name="file-text" size={18} color={palette.accent} />
          <AppText
            variant="caption"
            locale="en"
            resolvedTheme={resolvedTheme}
            style={{ fontSize: 9, color: palette.accent, fontWeight: "800" }}
          >
            {badge}
          </AppText>
        </View>

        <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start", gap: 2 }}>
          <AppText
            variant="bodyStrong"
            tone="primary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            numberOfLines={2}
            align={textAlign}
            style={{ fontSize: 13 }}
          >
            {docName}
          </AppText>
          <AppText
            variant="caption"
            tone="tertiary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            align={textAlign}
            style={{ fontSize: 11 }}
          >
            {ar ? "مستند واتساب مؤمّن" : "Authorized WhatsApp document"}
          </AppText>
        </View>
      </View>

      <View style={[styles.mediaActionsBar, { flexDirection: rowDirection }]}>
        <Pressable
          accessibilityRole="button"
          onPress={() => onDownloadOrOpen(message, access.url, "download")}
          style={[styles.mediaChipBtn, { borderColor: WHATSAPP_BRAND_GREEN }]}
        >
          <AppIcon name="download" size={12} color={WHATSAPP_BRAND_GREEN} />
          <AppText
            variant="caption"
            locale={locale}
            resolvedTheme={resolvedTheme}
            style={{ fontSize: 11, color: WHATSAPP_BRAND_GREEN, fontWeight: "700" }}
          >
            {ar ? "تنزيل الملف" : "Download"}
          </AppText>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() => onDownloadOrOpen(message, access.url, "open")}
          style={[styles.mediaChipBtn, { borderColor: palette.borderStrong }]}
        >
          <AppIcon name="external-link" size={12} color={palette.textSecondary} />
          <AppText
            variant="caption"
            tone="secondary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            style={{ fontSize: 11, fontWeight: "600" }}
          >
            {ar ? "فتح" : "Open"}
          </AppText>
        </Pressable>
      </View>
    </View>
  )
}

export interface WhatsAppStagedAttachmentBarProps {
  attachment: WhatsAppSelectedAttachment
  disabled: boolean
  locale: AppLocale
  resolvedTheme: ResolvedTheme
  onCancel: () => void
}

export function WhatsAppStagedAttachmentBar({
  attachment,
  disabled,
  locale,
  resolvedTheme,
  onCancel,
}: WhatsAppStagedAttachmentBarProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"
  const ar = locale === "ar"

  return (
    <View
      style={[
        styles.stagedBar,
        {
          flexDirection: rowDirection,
          backgroundColor: palette.card,
          borderColor: WHATSAPP_BRAND_GREEN,
        },
      ]}
    >
      <View
        style={[
          styles.stagedBadge,
          {
            backgroundColor:
              attachment.kind === "image"
                ? "rgba(22, 163, 108, 0.14)"
                : "rgba(164, 73, 42, 0.14)",
          },
        ]}
      >
        <AppIcon
          name={attachment.kind === "image" ? "image" : "file-text"}
          size={18}
          color={attachment.kind === "image" ? WHATSAPP_BRAND_GREEN : palette.accent}
        />
      </View>

      <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start", gap: 2 }}>
        <AppText
          variant="bodyStrong"
          tone="primary"
          locale={locale}
          resolvedTheme={resolvedTheme}
          numberOfLines={1}
          align={textAlign}
          style={{ fontSize: 13 }}
        >
          {attachment.sanitizedName}
        </AppText>
        <AppText
          variant="caption"
          tone="secondary"
          locale={locale}
          resolvedTheme={resolvedTheme}
          latinDigits
          align={textAlign}
          style={{ fontSize: 11 }}
        >
          {`${attachment.badge} · ${formatAttachmentBytes(attachment.sizeBytes, locale)}`}
        </AppText>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={ar ? "إلغاء المرفق" : "Cancel attachment"}
        disabled={disabled}
        onPress={onCancel}
        style={[
          styles.cancelAttachBtn,
          { backgroundColor: palette.surface, borderColor: palette.borderStrong },
        ]}
      >
        <AppIcon name="x" size={16} color={palette.textSecondary} />
      </Pressable>
    </View>
  )
}

export interface WhatsAppAttachmentPickerSheetProps {
  visible: boolean
  locale: AppLocale
  resolvedTheme: ResolvedTheme
  onClose: () => void
  onSelectValidated: (attachment: WhatsAppSelectedAttachment) => void
  onValidationError: (message: string) => void
}

export function WhatsAppAttachmentPickerSheet({
  visible,
  locale,
  resolvedTheme,
  onClose,
  onSelectValidated,
  onValidationError,
}: WhatsAppAttachmentPickerSheetProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"
  const ar = locale === "ar"

  const triggerWebFilePicker = (accept: string) => {
    if (Platform.OS !== "web" || typeof document === "undefined") {
      onValidationError(
        ar
          ? "اختر صورة (PNG/JPEG حتى 5 ميجا) أو مستندًا (PDF/TXT/DOCX/XLSX/PPTX حتى 10 ميجا)."
          : "Choose a photo (PNG/JPEG up to 5 MB) or document (PDF/TXT/DOCX/XLSX/PPTX up to 10 MB).",
      )
      onClose()
      return
    }
    const input = document.createElement("input")
    input.type = "file"
    input.accept = accept
    input.onchange = async () => {
      const f = input.files?.[0]
      if (!f) return
      try {
        const ab = await f.arrayBuffer()
        const bytes = new Uint8Array(ab)
        const previewUri = f.type.startsWith("image/") ? URL.createObjectURL(f) : null
        const res = validateWhatsAppAttachment({
          name: f.name,
          mimeType: f.type,
          bytes,
          previewUri,
        })
        if (!res.valid) {
          onValidationError(getWhatsAppAttachmentErrorMessage(res.reason, locale))
        } else {
          onSelectValidated(res.attachment)
        }
      } catch {
        onValidationError(getWhatsAppAttachmentErrorMessage("unsupported_type", locale))
      } finally {
        onClose()
      }
    }
    input.click()
  }

  const pickSimulatedSample = (kind: "valid_pdf" | "valid_png" | "rejected_exe") => {
    if (kind === "rejected_exe") {
      const res = validateWhatsAppAttachment({
        name: "invoice_macro.exe",
        mimeType: "application/x-msdownload",
        bytes: new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]),
      })
      if (!res.valid) {
        onValidationError(getWhatsAppAttachmentErrorMessage(res.reason, locale))
      }
      onClose()
      return
    }
    if (kind === "valid_png") {
      const res = validateWhatsAppAttachment({
        name: "container_seal_photo.png",
        mimeType: "image/png",
        bytes: createSampleValidPngBytes(384 * 1024),
      })
      if (res.valid) onSelectValidated(res.attachment)
      onClose()
      return
    }
    const res = validateWhatsAppAttachment({
      name: "Customs_Release_NL20260049.pdf",
      mimeType: "application/pdf",
      bytes: createSampleValidPdfBytes(1420 * 1024),
    })
    if (res.valid) onSelectValidated(res.attachment)
    onClose()
  }

  return (
    <BottomSheet
      visible={visible}
      title={ar ? "إرفاق صورة أو ملف" : "Attach Photo or File"}
      onClose={onClose}
      locale={locale}
      resolvedTheme={resolvedTheme}
    >
      <View style={{ gap: 12 }}>
        <StateBanner
          tone="info"
          message={
            ar
              ? "الصيغ المدعومة: صور PNG وJPEG حتى 5 ميجا، أو ملفات PDF وTXT وDOCX وXLSX وPPTX حتى 10 ميجا."
              : "Supported formats: PNG & JPEG images up to 5 MB; PDF, TXT, DOCX, XLSX & PPTX documents up to 10 MB."
          }
          locale={locale}
          resolvedTheme={resolvedTheme}
        />

        <Pressable
          accessibilityRole="button"
          onPress={() => triggerWebFilePicker(".jpg,.jpeg,.png")}
          style={[
            styles.pickerOptionCard,
            {
              flexDirection: rowDirection,
              backgroundColor: palette.surface,
              borderColor: palette.borderStrong,
            },
          ]}
        >
          <View style={[styles.pickerIconWrap, { backgroundColor: "rgba(22, 163, 108, 0.14)" }]}>
            <AppIcon name="image" size={20} color={WHATSAPP_BRAND_GREEN} />
          </View>
          <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start", gap: 2 }}>
            <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
              {ar ? "اختيار صورة (PNG / JPEG)" : "Choose Photo (PNG / JPEG)"}
            </AppText>
            <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
              {ar ? "الحد الأقصى 5 ميجابايت" : "Maximum size 5 MB"}
            </AppText>
          </View>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() => triggerWebFilePicker(WHATSAPP_ATTACHMENT_ACCEPT_STRING)}
          style={[
            styles.pickerOptionCard,
            {
              flexDirection: rowDirection,
              backgroundColor: palette.surface,
              borderColor: palette.borderStrong,
            },
          ]}
        >
          <View style={[styles.pickerIconWrap, { backgroundColor: "rgba(164, 73, 42, 0.14)" }]}>
            <AppIcon name="file-text" size={20} color={palette.accent} />
          </View>
          <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start", gap: 2 }}>
            <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
              {ar ? "اختيار مستند (PDF / Office / TXT)" : "Choose Document (PDF / Office / TXT)"}
            </AppText>
            <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
              {ar ? "PDF, TXT, DOCX, XLSX, PPTX — حتى 10 ميجابايت" : "PDF, TXT, DOCX, XLSX, PPTX — up to 10 MB"}
            </AppText>
          </View>
        </Pressable>

        {Platform.OS === "web" ? (
          <View style={[styles.simSampleBox, { borderTopColor: palette.border }]}>
            <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
              {ar ? "عينات اختبار سريع للمعاينة المحلية:" : "Quick local preview test samples:"}
            </AppText>
            <View style={[styles.simSampleRow, { flexDirection: rowDirection }]}>
              <Pressable
                onPress={() => pickSimulatedSample("valid_pdf")}
                style={[styles.simPill, { borderColor: WHATSAPP_BRAND_GREEN }]}
              >
                <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} style={{ color: WHATSAPP_BRAND_GREEN, fontWeight: "700" }}>
                  {ar ? "PDF صالح" : "Valid PDF"}
                </AppText>
              </Pressable>
              <Pressable
                onPress={() => pickSimulatedSample("valid_png")}
                style={[styles.simPill, { borderColor: WHATSAPP_BRAND_GREEN }]}
              >
                <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} style={{ color: WHATSAPP_BRAND_GREEN, fontWeight: "700" }}>
                  {ar ? "صورة PNG" : "Valid PNG"}
                </AppText>
              </Pressable>
              <Pressable
                onPress={() => pickSimulatedSample("rejected_exe")}
                style={[styles.simPill, { borderColor: palette.danger }]}
              >
                <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme} style={{ fontWeight: "700" }}>
                  {ar ? "ملف مرفوض (.exe)" : "Rejected (.exe)"}
                </AppText>
              </Pressable>
            </View>
          </View>
        ) : null}
      </View>
    </BottomSheet>
  )
}

export interface WhatsAppMediaPreviewSheetProps {
  visible: boolean
  message: WhatsAppMessageItem | null
  mediaUrl: string | null
  locale: AppLocale
  resolvedTheme: ResolvedTheme
  onClose: () => void
  onDownloadOrOpen: (msg: WhatsAppMessageItem, url: string, action: "download" | "open") => void
}

export function WhatsAppMediaPreviewSheet({
  visible,
  message,
  mediaUrl,
  locale,
  resolvedTheme,
  onClose,
  onDownloadOrOpen,
}: WhatsAppMediaPreviewSheetProps) {
  const palette = getPalette(resolvedTheme)
  const ar = locale === "ar"
  const title =
    message?.body && message.body !== "[Media]"
      ? message.body
      : ar
        ? "معاينة الصورة"
        : "Image Preview"

  return (
    <BottomSheet
      visible={visible && Boolean(message && mediaUrl)}
      title={ar ? "معاينة المرفق" : "Attachment Preview"}
      onClose={onClose}
      locale={locale}
      resolvedTheme={resolvedTheme}
    >
      {message && mediaUrl ? (
        <View style={{ gap: 12 }}>
          <View
            style={[
              styles.modalImageStage,
              {
                backgroundColor: resolvedTheme === "dark" ? "#1a221f" : "#eef4f1",
                borderColor: palette.borderStrong,
              },
            ]}
          >
            {Platform.OS !== "web" ? (
              <Image
                source={{ uri: mediaUrl }}
                style={styles.modalNativeImage}
                resizeMode="contain"
              />
            ) : (
              <View style={styles.modalImagePlaceholder}>
                <AppIcon name="image" size={44} color={WHATSAPP_BRAND_GREEN} />
                <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align="center">
                  {title}
                </AppText>
                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align="center">
                  {ar
                    ? "معاينة مؤمّنة عبر الخادم للموظفين المصرح لهم فقط"
                    : "Authorized staff-only server media preview"}
                </AppText>
              </View>
            )}
          </View>

          <View style={styles.modalActionsRow}>
            <Pressable
              accessibilityRole="button"
              onPress={() => onDownloadOrOpen(message, mediaUrl, "download")}
              style={[
                styles.modalActionBtn,
                { backgroundColor: WHATSAPP_BRAND_GREEN_DARK, borderColor: WHATSAPP_BRAND_GREEN_DARK },
              ]}
            >
              <AppIcon name="download" size={15} color="#ffffff" />
              <AppText variant="caption" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff", fontWeight: "700" }}>
                {ar ? "تنزيل" : "Download"}
              </AppText>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={() => {
                if (Platform.OS !== "web") {
                  void Linking.openURL(mediaUrl).catch(() => {})
                }
                onDownloadOrOpen(message, mediaUrl, "open")
              }}
              style={[
                styles.modalActionBtn,
                { backgroundColor: palette.card, borderColor: palette.borderStrong },
              ]}
            >
              <AppIcon name="external-link" size={15} color={palette.textPrimary} />
              <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} style={{ fontWeight: "700" }}>
                {ar ? "فتح" : "Open"}
              </AppText>
            </Pressable>
          </View>
        </View>
      ) : null}
    </BottomSheet>
  )
}

const styles = StyleSheet.create({
  blockedMediaBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  imageBubbleWrap: {
    gap: 8,
    minWidth: 210,
  },
  imageFrame: {
    width: "100%",
    height: 146,
    borderRadius: 12,
    borderWidth: 1,
    overflow: "hidden",
    justifyContent: "center",
    alignItems: "center",
  },
  nativeThumb: {
    width: "100%",
    height: "100%",
  },
  webImageMock: {
    alignItems: "center",
    justifyContent: "center",
    padding: 12,
    gap: 6,
  },
  imageIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  docBubbleWrap: {
    gap: 8,
    minWidth: 220,
  },
  docCard: {
    alignItems: "center",
    gap: 10,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  docBadgeBox: {
    width: 42,
    height: 42,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    gap: 1,
  },
  mediaActionsBar: {
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
  },
  mediaChipBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  stagedBar: {
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1.25,
  },
  stagedBadge: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  cancelAttachBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  pickerOptionCard: {
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  pickerIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  simSampleBox: {
    paddingTop: 10,
    borderTopWidth: 1,
    gap: 8,
  },
  simSampleRow: {
    flexWrap: "wrap",
    gap: 8,
  },
  simPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  modalImageStage: {
    height: 220,
    borderRadius: 14,
    borderWidth: 1,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  modalNativeImage: {
    width: "100%",
    height: "100%",
  },
  modalImagePlaceholder: {
    alignItems: "center",
    justifyContent: "center",
    padding: 18,
    gap: 8,
  },
  modalActionsRow: {
    flexDirection: "row",
    gap: 8,
  },
  modalActionBtn: {
    flex: 1,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
})
