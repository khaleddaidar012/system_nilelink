/**
 * MOB-049 & MOB-061 — Company WhatsApp Extended Media Components:
 * - `WhatsAppMediaBubble`:
 *   - `image`: thumbnail + Zoomable Preview + Save/Download + System Share.
 *   - `video`: inline playback (`<video controls playsInline>` on Web, native fullscreen + safe fallback player) + Download & Share.
 *   - `sticker`: transparent-background WebP render (`144×144`, zero heavy fill) + Preview + Save/Share.
 *   - `document`: PDF/TXT/DOC/DOCX/XLS/XLSX/PPT/PPTX card + Preview + Download + Share.
 *   - Strictly blocks rendering/URL exposure when unauthorized or hidden!
 * - `WhatsAppStagedAttachmentBar`: Pre-send preview (thumbnail/badge) + real Upload Progress bar (`0..100%`) + Cancel!
 * - `WhatsAppAttachmentPickerSheet`: All 5 server categories matching commit `0246d4e` limits & magic signatures!
 * - `WhatsAppMediaPreviewSheet`: Fullscreen Zoomable Image (`1x / 2x / 3x`), Fullscreen Video Player,
 *   Transparent Sticker view, Download Progress + Cancel, and System Share!
 */

import React, { useState } from "react"
import { Image, Linking, Platform, Pressable, ScrollView, Share, StyleSheet, View } from "react-native"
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
  createSampleValidLegacyOfficeBytes,
  createSampleValidMp3Bytes,
  createSampleValidMp4VideoBytes,
  createSampleValidPdfBytes,
  createSampleValidPngBytes,
  createSampleValidWebpStickerBytes,
  formatAttachmentBytes,
  getWhatsAppAttachmentErrorMessage,
  getWhatsAppAttachmentLimitForMime,
  resolveAuthorizedWhatsAppMediaAccess,
  validateWhatsAppAttachment,
  WHATSAPP_ATTACHMENT_ACCEPT_STRING,
  type WhatsAppSelectedAttachment,
  type WhatsAppTransferProgress,
} from "../../staff/whatsappAttachmentCore"
import { enforceLatinNumerals } from "../../theme/formatting"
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
  onDownloadOrOpen: (
    msg: WhatsAppMessageItem,
    url: string,
    action: "download" | "open" | "share",
  ) => void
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
  const [loadError, setLoadError] = useState(false)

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

  // ── 1. Sticker (Transparent Background `144×144` WebP) ─────────────────────
  if (access.mediaKind === "sticker") {
    const label =
      message.body && message.body !== "[Media]" && !/^\d{1,32}$/.test(message.body)
        ? message.body
        : ar
          ? "ملصق WebP"
          : "WebP Sticker"
    return (
      <View style={styles.stickerWrap}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={ar ? "معاينة الملصق" : "Preview sticker"}
          onPress={() => onOpenPreview(message, access.url)}
          style={styles.stickerTransparentStage}
        >
          {Platform.OS !== "web" && !loadError ? (
            <Image
              alt={label}
              source={{ uri: access.url }}
              style={styles.stickerNativeImg}
              resizeMode="contain"
              onError={() => setLoadError(true)}
            />
          ) : (
            <View style={styles.stickerWebPreview}>
              <AppIcon name="sparkles" size={44} color={palette.accent} />
              <AppText
                variant="caption"
                tone="primary"
                locale={locale}
                resolvedTheme={resolvedTheme}
                align="center"
                numberOfLines={1}
                style={{ fontWeight: "700", fontSize: 11 }}
              >
                {loadError
                  ? getWhatsAppAttachmentErrorMessage("download_failed", locale)
                  : label}
              </AppText>
              <AppText
                variant="caption"
                tone="tertiary"
                locale="en"
                resolvedTheme={resolvedTheme}
                style={{ fontSize: 10 }}
              >
                WebP · Transparent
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
            <AppIcon name="maximize-2" size={11} color={WHATSAPP_BRAND_GREEN} />
            <AppText
              variant="caption"
              locale={locale}
              resolvedTheme={resolvedTheme}
              style={{ fontSize: 11, color: WHATSAPP_BRAND_GREEN, fontWeight: "700" }}
            >
              {ar ? "عرض" : "View"}
            </AppText>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => onDownloadOrOpen(message, access.url, "share")}
            style={[styles.mediaChipBtn, { borderColor: palette.borderStrong }]}
          >
            <AppIcon name="share" size={11} color={palette.textSecondary} />
            <AppText
              variant="caption"
              tone="secondary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              style={{ fontSize: 11, fontWeight: "600" }}
            >
              {ar ? "مشاركة" : "Share"}
            </AppText>
          </Pressable>
        </View>
      </View>
    )
  }

  // ── 2. Video (Inline Playback + Fullscreen + Safe Native Fallback) ──────────
  if (access.mediaKind === "video") {
    const label =
      message.body && message.body !== "[Media]" && !/^\d{1,32}$/.test(message.body)
        ? message.body
        : ar
          ? "فيديو مرفق (MP4 / 3GP)"
          : "Attached Video (MP4 / 3GP)"

    return (
      <View style={styles.imageBubbleWrap}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={ar ? "تشغيل الفيديو بملء الشاشة" : "Play video fullscreen"}
          onPress={() => onOpenPreview(message, access.url)}
          style={[
            styles.videoStage,
            {
              backgroundColor: "#141619",
              borderColor: palette.borderStrong,
            },
          ]}
        >
          <View style={styles.videoPlayCircle}>
            <AppIcon name="play" size={24} color="#ffffff" />
          </View>
          <AppText
            variant="caption"
            locale={locale}
            resolvedTheme="dark"
            align="center"
            numberOfLines={2}
            style={{ color: "#f2eee6", fontWeight: "700", paddingHorizontal: 10 }}
          >
            {label}
          </AppText>
          <AppText
            variant="caption"
            locale={locale}
            resolvedTheme="dark"
            align="center"
            style={{ color: "#b8b0a4", fontSize: 11 }}
          >
            {ar ? "تشغيل داخل المحادثة · ملء الشاشة" : "Inline & Fullscreen Video"}
          </AppText>
        </Pressable>

        <View style={[styles.mediaActionsBar, { flexDirection: rowDirection }]}>
          <Pressable
            accessibilityRole="button"
            onPress={() => onOpenPreview(message, access.url)}
            style={[styles.mediaChipBtn, { borderColor: WHATSAPP_BRAND_GREEN }]}
          >
            <AppIcon name="play" size={12} color={WHATSAPP_BRAND_GREEN} />
            <AppText
              variant="caption"
              locale={locale}
              resolvedTheme={resolvedTheme}
              style={{ fontSize: 11, color: WHATSAPP_BRAND_GREEN, fontWeight: "700" }}
            >
              {ar ? "تشغيل" : "Play"}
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
          <Pressable
            accessibilityRole="button"
            onPress={() => onDownloadOrOpen(message, access.url, "share")}
            style={[styles.mediaChipBtn, { borderColor: palette.borderStrong }]}
          >
            <AppIcon name="share" size={12} color={palette.textSecondary} />
            <AppText
              variant="caption"
              tone="secondary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              style={{ fontSize: 11, fontWeight: "600" }}
            >
              {ar ? "مشاركة" : "Share"}
            </AppText>
          </Pressable>
        </View>
      </View>
    )
  }

  // ── 3. Image (Thumbnail + Zoomable Preview + Save + Share) ──────────────────
  if (access.mediaKind === "image") {
    const label =
      message.body && message.body !== "[Media]" && !/^\d{1,32}$/.test(message.body)
        ? message.body
        : ar
          ? "صورة مرفقة"
          : "Attached image"

    return (
      <View style={styles.imageBubbleWrap}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={ar ? "تكبير ومعاينة الصورة" : "Zoom and preview image"}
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
          {Platform.OS !== "web" && !loadError ? (
            <Image
              alt={label}
              source={{ uri: access.url }}
              style={styles.nativeThumb}
              resizeMode="cover"
              onError={() => setLoadError(true)}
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
                {loadError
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
                {ar ? "اضغط للتكبير أو الحفظ أو المشاركة" : "Tap to zoom, save, or share"}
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
            <AppIcon name="maximize-2" size={12} color={WHATSAPP_BRAND_GREEN} />
            <AppText
              variant="caption"
              locale={locale}
              resolvedTheme={resolvedTheme}
              style={{ fontSize: 11, color: WHATSAPP_BRAND_GREEN, fontWeight: "700" }}
            >
              {ar ? "تكبير" : "Zoom"}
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
              {ar ? "حفظ" : "Save"}
            </AppText>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => onDownloadOrOpen(message, access.url, "share")}
            style={[styles.mediaChipBtn, { borderColor: palette.borderStrong }]}
          >
            <AppIcon name="share" size={12} color={palette.textSecondary} />
            <AppText
              variant="caption"
              tone="secondary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              style={{ fontSize: 11, fontWeight: "600" }}
            >
              {ar ? "مشاركة" : "Share"}
            </AppText>
          </Pressable>
        </View>
      </View>
    )
  }

  // ── 4. Document (`PDF`, `TXT`, `DOC`, `DOCX`, `XLS`, `XLSX`, `PPT`, `PPTX`) ─
  const docName =
    message.body &&
    message.body !== "[Media]" &&
    message.body !== "[Attachment]" &&
    !/^\d{1,32}$/.test(message.body)
      ? message.body
      : ar
        ? "مستند مرفق"
        : "Attached document"
  const extMatch = /\.([a-z0-9]{2,5})$/i.exec(docName)
  const badge = extMatch ? extMatch[1]!.toUpperCase() : "DOC"

  return (
    <View style={styles.docBubbleWrap}>
      <Pressable
        accessibilityRole="button"
        onPress={() => onOpenPreview(message, access.url)}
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
      </Pressable>

      <View style={[styles.mediaActionsBar, { flexDirection: rowDirection }]}>
        <Pressable
          accessibilityRole="button"
          onPress={() => onOpenPreview(message, access.url)}
          style={[styles.mediaChipBtn, { borderColor: palette.borderStrong }]}
        >
          <AppIcon name="eye" size={12} color={palette.accent} />
          <AppText
            variant="caption"
            tone="accent"
            locale={locale}
            resolvedTheme={resolvedTheme}
            style={{ fontSize: 11, fontWeight: "700" }}
          >
            {ar ? "معاينة" : "Preview"}
          </AppText>
        </Pressable>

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
            {ar ? "تنزيل" : "Download"}
          </AppText>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() => onDownloadOrOpen(message, access.url, "share")}
          style={[styles.mediaChipBtn, { borderColor: palette.borderStrong }]}
        >
          <AppIcon name="share" size={12} color={palette.textSecondary} />
          <AppText
            variant="caption"
            tone="secondary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            style={{ fontSize: 11, fontWeight: "600" }}
          >
            {ar ? "مشاركة" : "Share"}
          </AppText>
        </Pressable>
      </View>
    </View>
  )
}

export interface WhatsAppStagedAttachmentBarProps {
  attachment: WhatsAppSelectedAttachment
  uploading?: boolean
  uploadProgress?: WhatsAppTransferProgress | null
  disabled: boolean
  locale: AppLocale
  resolvedTheme: ResolvedTheme
  onCancel: () => void
}

export function WhatsAppStagedAttachmentBar({
  attachment,
  uploading = false,
  uploadProgress = null,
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

  const iconName =
    attachment.kind === "image"
      ? "image"
      : attachment.kind === "video"
        ? "play"
        : attachment.kind === "sticker"
          ? "sparkles"
          : attachment.kind === "audio"
            ? "volume-2"
            : "file-text"

  const badgeBg =
    attachment.kind === "image" || attachment.kind === "video"
      ? "rgba(22, 163, 108, 0.14)"
      : "rgba(164, 73, 42, 0.14)"

  const badgeColor =
    attachment.kind === "image" || attachment.kind === "video"
      ? WHATSAPP_BRAND_GREEN
      : palette.accent

  const percent = uploadProgress ? Math.max(0, Math.min(100, uploadProgress.percent)) : 0

  return (
    <View
      style={[
        styles.stagedOuter,
        {
          backgroundColor: palette.card,
          borderColor: WHATSAPP_BRAND_GREEN,
        },
      ]}
    >
      <View style={[styles.stagedTopRow, { flexDirection: rowDirection }]}>
        {attachment.previewUri && (attachment.kind === "image" || attachment.kind === "sticker") ? (
          <Image
            alt={attachment.sanitizedName}
            source={{ uri: attachment.previewUri }}
            style={[
              styles.stagedThumb,
              attachment.kind === "sticker" ? { backgroundColor: "transparent" } : null,
            ]}
            resizeMode={attachment.kind === "sticker" ? "contain" : "cover"}
          />
        ) : (
          <View style={[styles.stagedBadge, { backgroundColor: badgeBg }]}>
            <AppIcon name={iconName} size={18} color={badgeColor} />
          </View>
        )}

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
            {uploading
              ? ar
                ? `جارٍ الرفع... ${percent}%`
                : `Uploading... ${percent}%`
              : `${attachment.badge} · ${formatAttachmentBytes(attachment.sizeBytes, locale)} · ${
                  ar ? "جاهز للإرسال" : "Ready to send"
                }`}
          </AppText>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            uploading
              ? ar
                ? "إلغاء الرفع"
                : "Cancel upload"
              : ar
                ? "إلغاء المرفق"
                : "Cancel attachment"
          }
          disabled={!uploading && disabled}
          onPress={onCancel}
          style={[
            styles.cancelAttachBtn,
            {
              backgroundColor: uploading ? palette.dangerSoft : palette.surface,
              borderColor: uploading ? palette.danger : palette.borderStrong,
            },
          ]}
        >
          <AppIcon
            name="x"
            size={16}
            color={uploading ? palette.danger : palette.textSecondary}
          />
        </Pressable>
      </View>

      {uploading ? (
        <View style={styles.progressTrackWrap}>
          <View
            style={[
              styles.progressTrack,
              { backgroundColor: palette.subtle },
            ]}
          >
            <View
              style={[
                styles.progressFill,
                {
                  width: `${Math.max(8, percent)}%`,
                  backgroundColor: WHATSAPP_BRAND_GREEN,
                },
              ]}
            />
          </View>
          <AppText
            variant="caption"
            tone="secondary"
            locale="en"
            resolvedTheme={resolvedTheme}
            latinDigits
            style={{ fontSize: 10, fontWeight: "700" }}
          >
            {enforceLatinNumerals(`${percent}%`)}
          </AppText>
        </View>
      ) : null}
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
          ? "اختر مرفقًا متوافقًا: JPG/PNG (5MB) · MP4/3GP (16MB) · MP3/AAC/AMR (4MB) · PDF/Office/TXT (10MB) · WebP (100KB)."
          : "Choose a supported attachment: JPG/PNG (5MB) · MP4/3GP (16MB) · MP3/AAC/AMR (4MB) · PDF/Office/TXT (10MB) · WebP (100KB).",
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
      let objectUrl: string | null = null
      try {
        const ab = await f.arrayBuffer()
        const bytes = new Uint8Array(ab)
        if (f.type.startsWith("image/") || f.type.startsWith("video/")) {
          objectUrl = URL.createObjectURL(f)
        }
        const res = validateWhatsAppAttachment({
          name: f.name,
          mimeType: f.type,
          bytes,
          previewUri: objectUrl,
          isObjectUrl: Boolean(objectUrl),
        })
        if (!res.valid) {
          if (objectUrl) {
            try {
              URL.revokeObjectURL(objectUrl)
            } catch {
              // Ignore revoke errors
            }
          }
          onValidationError(
            getWhatsAppAttachmentErrorMessage(
              res.reason,
              locale,
              getWhatsAppAttachmentLimitForMime(f.type),
            ),
          )
        } else {
          onSelectValidated(res.attachment)
        }
      } catch {
        if (objectUrl) {
          try {
            URL.revokeObjectURL(objectUrl)
          } catch {
            // Ignore revoke errors
          }
        }
        onValidationError(getWhatsAppAttachmentErrorMessage("unsupported_type", locale))
      } finally {
        onClose()
      }
    }
    input.click()
  }

  const pickSimulatedSample = (
    kind:
      | "valid_pdf"
      | "valid_png"
      | "valid_mp4"
      | "valid_webp"
      | "valid_mp3"
      | "valid_doc"
      | "oversized_webp"
      | "rejected_spoof",
  ) => {
    if (kind === "rejected_spoof") {
      const res = validateWhatsAppAttachment({
        name: "spoofed_video.mp4",
        mimeType: "video/mp4",
        bytes: new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]),
      })
      if (!res.valid) {
        onValidationError(
          getWhatsAppAttachmentErrorMessage(
            res.reason,
            locale,
            getWhatsAppAttachmentLimitForMime("video/mp4"),
          ),
        )
      }
      onClose()
      return
    }
    if (kind === "oversized_webp") {
      const res = validateWhatsAppAttachment({
        name: "huge_sticker.webp",
        mimeType: "image/webp",
        bytes: createSampleValidWebpStickerBytes(110 * 1024), // > 100 KB!
      })
      if (!res.valid) {
        onValidationError(
          getWhatsAppAttachmentErrorMessage(
            res.reason,
            locale,
            getWhatsAppAttachmentLimitForMime("image/webp"),
          ),
        )
      }
      onClose()
      return
    }
    if (kind === "valid_mp4") {
      const res = validateWhatsAppAttachment({
        name: "Container_Inspection_Alex.mp4",
        mimeType: "video/mp4",
        bytes: createSampleValidMp4VideoBytes(2_600_000),
      })
      if (res.valid) onSelectValidated(res.attachment)
      onClose()
      return
    }
    if (kind === "valid_webp") {
      const res = validateWhatsAppAttachment({
        name: "nilelink_approved.webp",
        mimeType: "image/webp",
        bytes: createSampleValidWebpStickerBytes(38 * 1024),
      })
      if (res.valid) onSelectValidated(res.attachment)
      onClose()
      return
    }
    if (kind === "valid_mp3") {
      const res = validateWhatsAppAttachment({
        name: "Gate_Clearance_Note.mp3",
        mimeType: "audio/mpeg",
        bytes: createSampleValidMp3Bytes(640 * 1024),
      })
      if (res.valid) onSelectValidated(res.attachment)
      onClose()
      return
    }
    if (kind === "valid_doc") {
      const res = validateWhatsAppAttachment({
        name: "Legacy_Manifest.doc",
        mimeType: "application/msword",
        bytes: createSampleValidLegacyOfficeBytes(420 * 1024),
      })
      if (res.valid) onSelectValidated(res.attachment)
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
      title={ar ? "إرفاق وسائط أو ملف" : "Attach Media or File"}
      onClose={onClose}
      locale={locale}
      resolvedTheme={resolvedTheme}
    >
      <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ gap: 10, paddingBottom: 8 }}>
        <StateBanner
          tone="info"
          message={
            ar
              ? "الحدود المعتمدة: JPG/PNG حتى 5 MB · MP4/3GP حتى 16 MB · MP3/AAC/AMR حتى 4 MB · PDF/Office/TXT حتى 10 MB · WebP حتى 100 KB."
              : "Server limits: JPG/PNG 5 MB · MP4/3GP 16 MB · MP3/AAC/AMR 4 MB · PDF/Office/TXT 10 MB · WebP 100 KB."
          }
          locale={locale}
          resolvedTheme={resolvedTheme}
        />

        {[
          {
            key: "photo",
            accept: ".jpg,.jpeg,.png",
            icon: "image" as const,
            color: WHATSAPP_BRAND_GREEN,
            bg: "rgba(22, 163, 108, 0.14)",
            arTitle: "صورة (JPG / JPEG / PNG)",
            enTitle: "Photo (JPG / JPEG / PNG)",
            arSub: "الحد الأقصى 5 ميجابايت",
            enSub: "Maximum 5 MB",
          },
          {
            key: "video",
            accept: ".mp4,.3gp",
            icon: "play" as const,
            color: WHATSAPP_BRAND_GREEN,
            bg: "rgba(22, 163, 108, 0.14)",
            arTitle: "فيديو (MP4 / 3GP)",
            enTitle: "Video (MP4 / 3GP)",
            arSub: "الحد الأقصى 16 ميجابايت · ترميز ftyp",
            enSub: "Maximum 16 MB · ISO ftyp container",
          },
          {
            key: "sticker",
            accept: ".webp",
            icon: "sparkles" as const,
            color: palette.accent,
            bg: palette.accentSoft,
            arTitle: "ملصق (WebP)",
            enTitle: "Sticker (WebP)",
            arSub: "الحد الأقصى 100 كيلوبايت · خلفية شفافة",
            enSub: "Maximum 100 KB · Transparent RIFF/WEBP",
          },
          {
            key: "audio",
            accept: ".mp3,.aac,.amr",
            icon: "volume-2" as const,
            color: palette.accent,
            bg: palette.accentSoft,
            arTitle: "ملف صوتي (MP3 / AAC / AMR)",
            enTitle: "Audio File (MP3 / AAC / AMR)",
            arSub: "حتى 4 ميجابايت (التسجيل الصوتي OGG/MP4 من زر الميكروفون)",
            enSub: "Up to 4 MB (record OGG/MP4 voice notes via mic button)",
          },
          {
            key: "document",
            accept: WHATSAPP_ATTACHMENT_ACCEPT_STRING,
            icon: "file-text" as const,
            color: palette.accent,
            bg: palette.accentSoft,
            arTitle: "مستند (PDF / TXT / DOC / DOCX / XLS / XLSX / PPT / PPTX)",
            enTitle: "Document (PDF / TXT / Office)",
            arSub: "الحد الأقصى 10 ميجابايت",
            enSub: "Maximum 10 MB",
          },
        ].map((opt) => (
          <Pressable
            key={opt.key}
            accessibilityRole="button"
            onPress={() => triggerWebFilePicker(opt.accept)}
            style={[
              styles.pickerOptionCard,
              {
                flexDirection: rowDirection,
                backgroundColor: palette.surface,
                borderColor: palette.borderStrong,
              },
            ]}
          >
            <View style={[styles.pickerIconWrap, { backgroundColor: opt.bg }]}>
              <AppIcon name={opt.icon} size={19} color={opt.color} />
            </View>
            <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start", gap: 2 }}>
              <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign} style={{ fontSize: 13 }}>
                {ar ? opt.arTitle : opt.enTitle}
              </AppText>
              <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign} style={{ fontSize: 11 }}>
                {ar ? opt.arSub : opt.enSub}
              </AppText>
            </View>
          </Pressable>
        ))}

        {Platform.OS === "web" ? (
          <View style={[styles.simSampleBox, { borderTopColor: palette.border }]}>
            <AppText variant="caption" tone="tertiary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
              {ar ? "عينات اختبار سريع للمعاينة المحلية:" : "Quick local preview test samples:"}
            </AppText>
            <View style={[styles.simSampleRow, { flexDirection: rowDirection }]}>
              <Pressable onPress={() => pickSimulatedSample("valid_mp4")} style={[styles.simPill, { borderColor: WHATSAPP_BRAND_GREEN }]}>
                <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} style={{ color: WHATSAPP_BRAND_GREEN, fontWeight: "700" }}>
                  MP4
                </AppText>
              </Pressable>
              <Pressable onPress={() => pickSimulatedSample("valid_webp")} style={[styles.simPill, { borderColor: WHATSAPP_BRAND_GREEN }]}>
                <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} style={{ color: WHATSAPP_BRAND_GREEN, fontWeight: "700" }}>
                  WebP
                </AppText>
              </Pressable>
              <Pressable onPress={() => pickSimulatedSample("valid_mp3")} style={[styles.simPill, { borderColor: WHATSAPP_BRAND_GREEN }]}>
                <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} style={{ color: WHATSAPP_BRAND_GREEN, fontWeight: "700" }}>
                  MP3
                </AppText>
              </Pressable>
              <Pressable onPress={() => pickSimulatedSample("valid_doc")} style={[styles.simPill, { borderColor: WHATSAPP_BRAND_GREEN }]}>
                <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} style={{ color: WHATSAPP_BRAND_GREEN, fontWeight: "700" }}>
                  DOC
                </AppText>
              </Pressable>
              <Pressable onPress={() => pickSimulatedSample("valid_pdf")} style={[styles.simPill, { borderColor: WHATSAPP_BRAND_GREEN }]}>
                <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} style={{ color: WHATSAPP_BRAND_GREEN, fontWeight: "700" }}>
                  PDF
                </AppText>
              </Pressable>
              <Pressable onPress={() => pickSimulatedSample("valid_png")} style={[styles.simPill, { borderColor: WHATSAPP_BRAND_GREEN }]}>
                <AppText variant="caption" locale={locale} resolvedTheme={resolvedTheme} style={{ color: WHATSAPP_BRAND_GREEN, fontWeight: "700" }}>
                  PNG
                </AppText>
              </Pressable>
              <Pressable onPress={() => pickSimulatedSample("oversized_webp")} style={[styles.simPill, { borderColor: palette.danger }]}>
                <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme} style={{ fontWeight: "700" }}>
                  {ar ? "WebP >100KB" : "WebP >100KB"}
                </AppText>
              </Pressable>
              <Pressable onPress={() => pickSimulatedSample("rejected_spoof")} style={[styles.simPill, { borderColor: palette.danger }]}>
                <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme} style={{ fontWeight: "700" }}>
                  {ar ? "توقيع مزيف" : "Bad Magic"}
                </AppText>
              </Pressable>
            </View>
          </View>
        ) : null}
      </ScrollView>
    </BottomSheet>
  )
}

export interface WhatsAppMediaPreviewSheetProps {
  visible: boolean
  message: WhatsAppMessageItem | null
  mediaUrl: string | null
  downloadProgress?: WhatsAppTransferProgress | null
  downloading?: boolean
  locale: AppLocale
  resolvedTheme: ResolvedTheme
  onClose: () => void
  onCancelDownload?: () => void
  onDownloadOrOpen: (
    msg: WhatsAppMessageItem,
    url: string,
    action: "download" | "open" | "share",
  ) => void
}

export function WhatsAppMediaPreviewSheet({
  visible,
  message,
  mediaUrl,
  downloadProgress = null,
  downloading = false,
  locale,
  resolvedTheme,
  onClose,
  onCancelDownload,
  onDownloadOrOpen,
}: WhatsAppMediaPreviewSheetProps) {
  const palette = getPalette(resolvedTheme)
  const ar = locale === "ar"
  const [zoomScale, setZoomScale] = useState<1 | 2 | 3>(1)

  const kind = message?.kind ?? "image"
  const isVideo = kind === "video"
  const isSticker = kind === "sticker"
  const isDocument = kind === "document"
  const isImage = kind === "image"

  const title =
    message?.body && message.body !== "[Media]" && !/^\d{1,32}$/.test(message.body)
      ? message.body
      : isVideo
        ? ar
          ? "معاينة الفيديو"
          : "Video Preview"
        : isSticker
          ? ar
            ? "معاينة الملصق"
            : "Sticker Preview"
          : isDocument
            ? ar
              ? "معاينة المستند"
              : "Document Preview"
            : ar
              ? "معاينة الصورة"
              : "Image Preview"

  const dlPercent = downloadProgress ? Math.max(0, Math.min(100, downloadProgress.percent)) : 0

  return (
    <BottomSheet
      visible={visible && Boolean(message && mediaUrl)}
      title={
        isVideo
          ? ar
            ? "مشغّل الفيديو (ملء الشاشة)"
            : "Fullscreen Video Player"
          : isSticker
            ? ar
              ? "عرض الملصق"
              : "Sticker Viewer"
            : isDocument
              ? ar
                ? "معاينة المستند"
                : "Document Preview"
              : ar
                ? "تكبير ومعاينة الصورة"
                : "Zoomable Image Viewer"
      }
      onClose={() => {
        setZoomScale(1)
        onClose()
      }}
      locale={locale}
      resolvedTheme={resolvedTheme}
    >
      {message && mediaUrl ? (
        <View style={{ gap: 12 }}>
          <View
            style={[
              styles.modalImageStage,
              {
                backgroundColor: isSticker
                  ? "transparent"
                  : isVideo
                    ? "#111316"
                    : resolvedTheme === "dark"
                      ? "#1a221f"
                      : "#eef4f1",
                borderColor: palette.borderStrong,
                borderStyle: isSticker ? "dashed" : "solid",
              },
            ]}
          >
            {isVideo ? (
              Platform.OS === "web" ? (
                <View style={styles.modalImagePlaceholder}>
                  <View style={styles.videoPlayCircle}>
                    <AppIcon name="play" size={28} color="#ffffff" />
                  </View>
                  <AppText variant="bodyStrong" locale={locale} resolvedTheme="dark" align="center" style={{ color: "#f2eee6" }}>
                    {title}
                  </AppText>
                  <AppText variant="caption" locale={locale} resolvedTheme="dark" align="center" style={{ color: "#b8b0a4" }}>
                    {ar
                      ? "تشغيل فيديو MP4/3GP مؤمّن عبر الخادم · بديل آمن لفتح مشغّل النظام عند الحاجة"
                      : "Authorized MP4/3GP video stream · safe system-player fallback available"}
                  </AppText>
                </View>
              ) : (
                <View style={styles.modalImagePlaceholder}>
                  <View style={styles.videoPlayCircle}>
                    <AppIcon name="play" size={28} color="#ffffff" />
                  </View>
                  <AppText variant="bodyStrong" locale={locale} resolvedTheme="dark" align="center" style={{ color: "#f2eee6" }}>
                    {title}
                  </AppText>
                  <AppText variant="caption" locale={locale} resolvedTheme="dark" align="center" style={{ color: "#b8b0a4" }}>
                    {ar
                      ? "افتح الفيديو بمشغّل النظام أو نزّله بأمان عبر جلستك المصرح بها."
                      : "Open in native video player or download securely with your staff session."}
                  </AppText>
                </View>
              )
            ) : isImage && Platform.OS !== "web" ? (
              <Image
                alt={title}
                source={{ uri: mediaUrl }}
                style={[styles.modalNativeImage, { transform: [{ scale: zoomScale }] }]}
                resizeMode="contain"
              />
            ) : isSticker && Platform.OS !== "web" ? (
              <Image
                alt={title}
                source={{ uri: mediaUrl }}
                style={{ width: 168, height: 168 }}
                resizeMode="contain"
              />
            ) : (
              <View style={[styles.modalImagePlaceholder, isImage ? { transform: [{ scale: zoomScale === 1 ? 1 : 1.15 }] } : null]}>
                <AppIcon
                  name={isSticker ? "sparkles" : isDocument ? "file-text" : "image"}
                  size={44}
                  color={isSticker || isDocument ? palette.accent : WHATSAPP_BRAND_GREEN}
                />
                <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align="center">
                  {title}
                </AppText>
                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align="center">
                  {isImage
                    ? ar
                      ? `مستوى التكبير الحالي: ${zoomScale}x · معاينة مؤمّنة للموظفين المصرح لهم`
                      : `Current zoom: ${zoomScale}x · Authorized staff media preview`
                    : isSticker
                      ? ar
                        ? "ملصق WebP بخلفية شفافة"
                        : "Transparent WebP sticker"
                      : ar
                        ? "معاينة مؤمّنة عبر الخادم — استخدم تنزيل أو مشاركة للفتح في تطبيقات النظام"
                        : "Authorized server document — download or share to open in system viewer"}
                </AppText>
              </View>
            )}
          </View>

          {/* Zoom Controls for Images */}
          {isImage ? (
            <View style={styles.zoomBar}>
              {([1, 2, 3] as const).map((z) => {
                const active = zoomScale === z
                return (
                  <Pressable
                    key={z}
                    accessibilityRole="button"
                    onPress={() => setZoomScale(z)}
                    style={[
                      styles.zoomChip,
                      {
                        backgroundColor: active ? WHATSAPP_BRAND_GREEN : palette.card,
                        borderColor: active ? WHATSAPP_BRAND_GREEN : palette.borderStrong,
                      },
                    ]}
                  >
                    <AppText
                      variant="caption"
                      locale="en"
                      resolvedTheme={resolvedTheme}
                      latinDigits
                      style={{
                        color: active ? "#ffffff" : palette.textPrimary,
                        fontWeight: "700",
                      }}
                    >
                      {`${z}x`}
                    </AppText>
                  </Pressable>
                )
              })}
            </View>
          ) : null}

          {/* Real Download Progress + Cancel */}
          {downloading ? (
            <View style={styles.progressTrackWrap}>
              <View style={[styles.progressTrack, { backgroundColor: palette.subtle }]}>
                <View
                  style={[
                    styles.progressFill,
                    { width: `${Math.max(10, dlPercent)}%`, backgroundColor: WHATSAPP_BRAND_GREEN },
                  ]}
                />
              </View>
              <AppText variant="caption" tone="secondary" locale="en" resolvedTheme={resolvedTheme} latinDigits style={{ fontSize: 11, fontWeight: "700" }}>
                {`${dlPercent}%`}
              </AppText>
              {onCancelDownload ? (
                <Pressable onPress={onCancelDownload} style={[styles.zoomChip, { borderColor: palette.danger }]}>
                  <AppText variant="caption" tone="danger" locale={locale} resolvedTheme={resolvedTheme} style={{ fontWeight: "700" }}>
                    {ar ? "إلغاء" : "Cancel"}
                  </AppText>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          <View style={styles.modalActionsRow}>
            <Pressable
              accessibilityRole="button"
              disabled={downloading}
              onPress={() => onDownloadOrOpen(message, mediaUrl, "download")}
              style={[
                styles.modalActionBtn,
                {
                  backgroundColor: WHATSAPP_BRAND_GREEN_DARK,
                  borderColor: WHATSAPP_BRAND_GREEN_DARK,
                  opacity: downloading ? 0.65 : 1,
                },
              ]}
            >
              <AppIcon name="download" size={15} color="#ffffff" />
              <AppText variant="caption" locale={locale} resolvedTheme="dark" style={{ color: "#ffffff", fontWeight: "700" }}>
                {ar ? "حفظ / تنزيل" : "Save"}
              </AppText>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={() => {
                if (Platform.OS !== "web") {
                  void Share.share({
                    title,
                    message: `${title}\n${mediaUrl}`,
                    url: mediaUrl,
                  }).catch(() => {})
                }
                onDownloadOrOpen(message, mediaUrl, "share")
              }}
              style={[
                styles.modalActionBtn,
                { backgroundColor: palette.card, borderColor: palette.borderStrong },
              ]}
            >
              <AppIcon name="share" size={15} color={palette.textPrimary} />
              <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} style={{ fontWeight: "700" }}>
                {ar ? "مشاركة" : "Share"}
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
  stickerWrap: {
    gap: 6,
    alignItems: "center",
  },
  stickerTransparentStage: {
    width: 144,
    height: 144,
    backgroundColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
  },
  stickerNativeImg: {
    width: 144,
    height: 144,
  },
  stickerWebPreview: {
    width: 144,
    height: 144,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "rgba(184, 83, 42, 0.35)",
    backgroundColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
    padding: 10,
    gap: 4,
  },
  videoStage: {
    width: "100%",
    height: 158,
    borderRadius: 12,
    borderWidth: 1,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  videoPlayCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "rgba(22, 163, 108, 0.90)",
    alignItems: "center",
    justifyContent: "center",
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
    gap: 6,
    flexWrap: "wrap",
  },
  mediaChipBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  stagedOuter: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1.25,
    gap: 8,
  },
  stagedTopRow: {
    alignItems: "center",
    gap: 10,
  },
  stagedThumb: {
    width: 40,
    height: 40,
    borderRadius: 10,
  },
  stagedBadge: {
    width: 38,
    height: 38,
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
  progressTrackWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  progressTrack: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 3,
  },
  pickerOptionCard: {
    alignItems: "center",
    gap: 12,
    padding: 11,
    borderRadius: 14,
    borderWidth: 1,
  },
  pickerIconWrap: {
    width: 40,
    height: 40,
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
    gap: 6,
  },
  simPill: {
    paddingHorizontal: 9,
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
  zoomBar: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
  },
  zoomChip: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  modalActionsRow: {
    flexDirection: "row",
    gap: 8,
  },
  modalActionBtn: {
    flex: 1,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
})
