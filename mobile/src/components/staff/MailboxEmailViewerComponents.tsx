/**
 * MOB-052 — Isolated Original HTML Email Viewer, Fullscreen Reader & Clean A4 Print/PDF Modals.
 *
 * - Renders original HTML with images, tables, signatures, brand logos, and original RTL/LTR
 *   direction inside an isolated light-paper sandbox (`<iframe srcDoc>` on Web; structured
 *   sanitized renderer on Native Android/iOS).
 * - Dynamically measures compact height via trusted CSP hash-pinned script so short emails
 *   NEVER create giant empty space and NEVER produce nested double vertical scrollbars!
 * - Opens validated external links (`https:`, `http:`, `mailto:`, `tel:`) and clickable logos
 *   safely outside the app (`target="_blank" rel="noopener noreferrer"` on Web; `Linking.openURL`
 *   after strict `validateSafeExternalEmailUrl` validation on Native).
 * - Fullscreen Email Modal with Back + Print/PDF buttons, full thread or single message view,
 *   clickable attachments, and Escape-key close support.
 * - Clean A4 Print / PDF Preview Modal printing ONLY the complete email metadata + body
 *   without ANY app chrome or navigation bars.
 */

import React, { useEffect, useMemo, useRef, useState } from "react"
import {
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  View,
} from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"
import { AppIcon } from "../ui/AppIcon"
import { AppText } from "../ui/AppText"
import { StateBanner } from "../ui"
import { isRtlLocale, type AppLocale } from "../../i18n/translations"
import {
  formatMailboxDate,
  type MailMessage,
} from "../../staff/mailboxCore"
import {
  buildIsolatedEmailHtmlDocument,
  buildPrintableEmailHtmlDocument,
  clampEmailFrameHeight,
  EMAIL_INLINE_INITIAL_HEIGHT,
  extractNativeEmailContent,
  extractPlainTextSegmentsWithSafeLinks,
  shouldHideCompanySignature,
  validateSafeExternalEmailUrl,
} from "../../staff/mailboxEmailRenderCore"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  type ResolvedTheme,
} from "../../theme/tokens"

export type MailboxReadableMessage = MailMessage & {
  folder: string
  uidValidity?: string
}

async function openExternalEmailLinkSafely(rawUrl: string): Promise<boolean> {
  const safe = validateSafeExternalEmailUrl(rawUrl)
  if (!safe) return false
  try {
    if (Platform.OS === "web" && typeof globalThis !== "undefined" && "open" in globalThis) {
      ;(globalThis as unknown as { open: (u: string, t: string, f: string) => void }).open(
        safe,
        "_blank",
        "noopener,noreferrer",
      )
      return true
    }
    await Linking.openURL(safe)
    return true
  } catch {
    return false
  }
}

// ── 1. Isolated Email Body (Original HTML + Safe Plain Text Auto-Links) ──────

export interface IsolatedEmailBodyProps {
  html?: string
  text?: string
  title: string
  emptyText: string
  hideCompanySignature?: boolean
  mode?: "inline" | "fullscreen"
  locale: AppLocale
  resolvedTheme: ResolvedTheme
}

export function IsolatedEmailBody({
  html,
  text,
  title,
  emptyText,
  hideCompanySignature = false,
  mode = "inline",
  locale,
  resolvedTheme,
}: IsolatedEmailBodyProps) {
  const palette = getPalette(resolvedTheme)
  const ar = locale === "ar"
  const rtl = isRtlLocale(locale)
  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const [measured, setMeasured] = useState<{ srcDoc: string; height: number } | null>(null)

  const hasHtml = Boolean(html && html.trim().length > 0)

  const srcDoc = useMemo(() => {
    if (!hasHtml) return null
    return buildIsolatedEmailHtmlDocument(html!, {
      hideCompanySignature,
      mode: mode === "fullscreen" ? "inline" : "inline",
    })
  }, [hasHtml, html, hideCompanySignature, mode])

  // Web: listen ONLY for height messages coming from THIS exact sandboxed iframe
  useEffect(() => {
    if (Platform.OS !== "web" || !srcDoc) return
    if (typeof globalThis === "undefined" || !("addEventListener" in globalThis)) return

    const onMessage = (event: MessageEvent) => {
      if (event.origin !== "null") return
      if (event.source !== iframeRef.current?.contentWindow) return
      const payload = event.data as { type?: unknown; height?: unknown } | null
      if (!payload || payload.type !== "nilelink-email-height") return
      if (typeof payload.height !== "number" || !Number.isFinite(payload.height) || payload.height < 0) {
        return
      }
      const nextHeight = clampEmailFrameHeight(payload.height, mode)
      setMeasured((prev) =>
        prev && prev.srcDoc === srcDoc && prev.height === nextHeight
          ? prev
          : { srcDoc, height: nextHeight },
      )
    }

    const win = globalThis as unknown as {
      addEventListener: (name: string, fn: (e: MessageEvent) => void) => void
      removeEventListener: (name: string, fn: (e: MessageEvent) => void) => void
    }
    win.addEventListener("message", onMessage)
    return () => win.removeEventListener("message", onMessage)
  }, [mode, srcDoc])

  // Plain-text fallback with validated clickable external links (`https:`, `http:`, `mailto:`, `tel:`)
  const plainSegments = useMemo(() => {
    if (hasHtml) return []
    return extractPlainTextSegmentsWithSafeLinks(text || "")
  }, [hasHtml, text])

  // Native fallback structured content when rendering HTML outside Web iframe
  const nativeParsed = useMemo(() => {
    if (Platform.OS === "web" || !hasHtml) return null
    return extractNativeEmailContent(html!)
  }, [hasHtml, html])

  if (!hasHtml) {
    if (!text || !text.trim()) {
      return (
        <AppText
          variant="body"
          tone="secondary"
          locale={locale}
          resolvedTheme={resolvedTheme}
          align={rtl ? "right" : "left"}
        >
          {emptyText}
        </AppText>
      )
    }

    return (
      <View style={styles.plainWrap}>
        <AppText
          variant="body"
          tone="primary"
          locale={locale}
          resolvedTheme={resolvedTheme}
          align={rtl ? "right" : "left"}
          style={{ lineHeight: 23 }}
        >
          {plainSegments.map((seg, idx) =>
            seg.kind === "link" && seg.url ? (
              <AppText
                key={idx}
                variant="body"
                locale="en"
                resolvedTheme={resolvedTheme}
                onPress={() => void openExternalEmailLinkSafely(seg.url!)}
                style={{
                  color: palette.accent,
                  textDecorationLine: "underline",
                }}
              >
                {seg.text}
              </AppText>
            ) : (
              <React.Fragment key={idx}>{seg.text}</React.Fragment>
            ),
          )}
        </AppText>
      </View>
    )
  }

  // Web: Real isolated sandboxed `<iframe srcDoc>` with hash-pinned CSP and compact height sizing
  if (Platform.OS === "web" && srcDoc) {
    const computedHeight =
      measured && measured.srcDoc === srcDoc
        ? measured.height
        : mode === "fullscreen"
          ? 240
          : EMAIL_INLINE_INITIAL_HEIGHT

    return (
      <View
        style={[
          styles.htmlFrameShell,
          {
            borderColor: palette.borderStrong,
            backgroundColor: "#ffffff",
          },
        ]}
      >
        {React.createElement("iframe", {
          ref: iframeRef,
          title: title || (ar ? "محتوى البريد الأصلي" : "Original email content"),
          sandbox: "allow-scripts allow-popups allow-popups-to-escape-sandbox",
          referrerPolicy: "no-referrer",
          srcDoc,
          onLoad: (e: { currentTarget?: { contentWindow?: { postMessage?: (m: string, t: string) => void } } }) => {
            e.currentTarget?.contentWindow?.postMessage?.("nilelink-measure-email", "*")
          },
          style: {
            display: "block",
            width: "100%",
            height: `${computedHeight}px`,
            border: "none",
            backgroundColor: "#ffffff",
            borderRadius: 10,
          },
        })}
      </View>
    )
  }

  // Native Android / iOS: Structured sanitized HTML paper sheet preserving original RTL/LTR,
  // images & clickable logos, tables, validated external links, and signature styling!
  const emailDirRtl = nativeParsed?.direction === "rtl"
  const emailTextAlign = emailDirRtl ? "right" : "left"
  const emailRowDir = emailDirRtl ? "row-reverse" : "row"

  return (
    <View
      style={[
        styles.nativePaperSheet,
        { borderColor: palette.borderStrong },
      ]}
    >
      {/* Images & Clickable Brand Logos */}
      {nativeParsed && nativeParsed.images.length > 0 ? (
        <View style={[styles.nativeImagesRow, { flexDirection: emailRowDir }]}>
          {nativeParsed.images.map((img, idx) => {
            const inner = (
              <View style={styles.nativeImgCard}>
                <Image
                  source={{ uri: img.src }}
                  accessibilityLabel={img.alt}
                  resizeMode="contain"
                  style={styles.nativeImgPreview}
                />
                {img.alt ? (
                  <AppText
                    variant="caption"
                    locale={emailDirRtl ? "ar" : "en"}
                    resolvedTheme="light"
                    numberOfLines={1}
                    style={{ color: "#475569", fontSize: 11 }}
                  >
                    {img.alt}
                  </AppText>
                ) : null}
              </View>
            )
            return img.linkUrl ? (
              <Pressable
                key={`${img.src}-${idx}`}
                accessibilityRole="link"
                onPress={() => void openExternalEmailLinkSafely(img.linkUrl!)}
              >
                {inner}
              </Pressable>
            ) : (
              <View key={`${img.src}-${idx}`}>{inner}</View>
            )
          })}
        </View>
      ) : null}

      {/* Paragraphs preserving original email RTL/LTR direction */}
      {nativeParsed && nativeParsed.paragraphs.length > 0 ? (
        <View style={{ gap: 8 }}>
          {nativeParsed.paragraphs.map((p, idx) => (
            <AppText
              key={idx}
              variant="body"
              locale={emailDirRtl ? "ar" : "en"}
              resolvedTheme="light"
              align={emailTextAlign}
              style={{ color: "#1e1b18", lineHeight: 22 }}
            >
              {p}
            </AppText>
          ))}
        </View>
      ) : null}

      {/* Structured HTML Tables (Horizontal scroll ONLY inside table if wide) */}
      {nativeParsed && nativeParsed.tables.length > 0
        ? nativeParsed.tables.map((tbl, tIdx) => (
            <ScrollView
              key={tIdx}
              horizontal
              showsHorizontalScrollIndicator
              style={styles.nativeTableScroll}
            >
              <View style={styles.nativeTableBox}>
                {tbl.headers.length > 0 ? (
                  <View style={[styles.nativeTableRow, styles.nativeTableHeaderRow, { flexDirection: emailRowDir }]}>
                    {tbl.headers.map((h, cIdx) => (
                      <View key={cIdx} style={styles.nativeTableCell}>
                        <AppText
                          variant="caption"
                          locale={emailDirRtl ? "ar" : "en"}
                          resolvedTheme="light"
                          align={emailTextAlign}
                          style={{ fontWeight: "700", color: "#1e1b18" }}
                        >
                          {h}
                        </AppText>
                      </View>
                    ))}
                  </View>
                ) : null}
                {tbl.rows.map((row, rIdx) => (
                  <View key={rIdx} style={[styles.nativeTableRow, { flexDirection: emailRowDir }]}>
                    {row.map((cell, cIdx) => (
                      <View key={cIdx} style={styles.nativeTableCell}>
                        <AppText
                          variant="caption"
                          locale={emailDirRtl ? "ar" : "en"}
                          resolvedTheme="light"
                          align={emailTextAlign}
                          style={{ color: "#334155" }}
                        >
                          {cell}
                        </AppText>
                      </View>
                    ))}
                  </View>
                ))}
              </View>
            </ScrollView>
          ))
        : null}

      {/* Validated External Links Strip */}
      {nativeParsed && nativeParsed.links.length > 0 ? (
        <View style={[styles.nativeLinksRow, { flexDirection: emailRowDir }]}>
          {nativeParsed.links.slice(0, 8).map((lnk, idx) => (
            <Pressable
              key={`${lnk.url}-${idx}`}
              accessibilityRole="link"
              onPress={() => void openExternalEmailLinkSafely(lnk.url)}
              style={[styles.nativeLinkChip, { flexDirection: emailRowDir }]}
            >
              <AppIcon name="external-link" size={12} color="#b34c2a" />
              <AppText
                variant="caption"
                locale="en"
                resolvedTheme="light"
                numberOfLines={1}
                style={{ color: "#b34c2a", fontWeight: "600", maxWidth: 220 }}
              >
                {lnk.label}
              </AppText>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  )
}

// ── 2. Clean A4 Print / Save PDF Preview Modal (Zero App Chrome Printed!) ────

export interface EmailPrintPreviewModalProps {
  visible: boolean
  message: MailMessage | null
  locale: AppLocale
  resolvedTheme: ResolvedTheme
  onClose: () => void
}

export function EmailPrintPreviewModal({
  visible,
  message,
  locale,
  resolvedTheme,
  onClose,
}: EmailPrintPreviewModalProps) {
  const palette = getPalette(resolvedTheme)
  const ar = locale === "ar"
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const printFrameRef = useRef<HTMLIFrameElement | null>(null)
  const [nativeNotice, setNativeNotice] = useState<string | null>(null)

  const printableHtml = useMemo(() => {
    if (!visible || !message) return null
    return buildPrintableEmailHtmlDocument(message, locale)
  }, [visible, message, locale])

  const handlePrintOrSavePdf = async () => {
    if (!message || !printableHtml) return
    if (Platform.OS === "web") {
      try {
        // Trigger print strictly inside the isolated email iframe so ZERO app chrome prints!
        printFrameRef.current?.contentWindow?.postMessage("nilelink:print-email", "*")
      } catch {
        // Fallback: user can tap the in-frame Print / Save PDF button directly
      }
      return
    }

    // Native Android / iOS: share clean text/metadata summary via system share sheet
    try {
      const fromText = message.from.map((a) => (a.name ? `${a.name} <${a.address}>` : a.address)).join(", ")
      const toText = message.to.map((a) => a.address).join(", ")
      await Share.share({
        title: message.subject || (ar ? "نسخة إيميل للطباعة" : "Printable Email"),
        message: `${ar ? "الموضوع" : "Subject"}: ${message.subject || "—"}\n${ar ? "المرسل" : "From"}: ${fromText}\n${ar ? "المستلم" : "To"}: ${toText}\n${ar ? "التاريخ" : "Date"}: ${formatMailboxDate(message.date, locale)}\n\n${message.text || ""}`,
      })
      setNativeNotice(
        ar
          ? "تم تجهيز محتوى الإيميل الكامل للمشاركة أو الطباعة عبر أدوات الجهاز."
          : "Full email content shared for device print or PDF export.",
      )
    } catch {
      setNativeNotice(
        ar
          ? "تعذر فتح نافذة الطباعة على هذا الجهاز. يمكنك الطباعة من الويب ميل."
          : "Could not open device print sheet. You can print from Webmail.",
      )
    }
  }

  return (
    <Modal
      visible={visible && Boolean(message)}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <SafeAreaView style={[styles.modalRoot, { backgroundColor: palette.canvas }]}>
        {/* Print Modal Toolbar (excluded completely from printed output!) */}
        <View
          style={[
            styles.modalHeader,
            {
              flexDirection: rowDirection,
              backgroundColor: palette.surface,
              borderBottomColor: palette.border,
            },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            style={[
              styles.modalBackBtn,
              {
                flexDirection: rowDirection,
                backgroundColor: palette.card,
                borderColor: palette.borderStrong,
              },
            ]}
          >
            <AppIcon
              name={rtl ? "arrow-right" : "arrow-left"}
              size={15}
              color={palette.textPrimary}
            />
            <AppText
              variant="caption"
              tone="primary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              style={{ fontWeight: "700" }}
            >
              {ar ? "رجوع" : "Back"}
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
            {ar ? "معاينة طباعة الإيميل / PDF" : "Email Print & PDF Preview"}
          </AppText>

          <Pressable
            accessibilityRole="button"
            onPress={() => void handlePrintOrSavePdf()}
            style={[
              styles.modalPrimaryBtn,
              { flexDirection: rowDirection, backgroundColor: palette.accent },
            ]}
          >
            <AppIcon name="printer" size={14} color="#ffffff" />
            <AppText
              variant="caption"
              locale={locale}
              resolvedTheme="dark"
              style={{ color: "#ffffff", fontWeight: "700" }}
            >
              {ar ? "طباعة / PDF" : "Print / PDF"}
            </AppText>
          </Pressable>
        </View>

        {nativeNotice ? (
          <View style={{ paddingHorizontal: LAYOUT.screenPadding, paddingTop: 10 }}>
            <StateBanner tone="info" message={nativeNotice} locale={locale} resolvedTheme={resolvedTheme} />
          </View>
        ) : null}

        {/* Isolated Printable A4 Document Surface */}
        <View style={styles.printBodyWrap}>
          {Platform.OS === "web" && printableHtml ? (
            React.createElement("iframe", {
              ref: printFrameRef,
              title: ar ? "الإيميل للطباعة" : "Printable email",
              sandbox: "allow-scripts allow-modals allow-popups allow-popups-to-escape-sandbox",
              referrerPolicy: "no-referrer",
              srcDoc: printableHtml,
              style: {
                display: "block",
                width: "100%",
                height: "100%",
                flex: 1,
                border: "none",
                backgroundColor: "#ffffff",
              },
            })
          ) : message ? (
            <ScrollView contentContainerStyle={styles.printNativePaper}>
              <View style={styles.printNativeMeta}>
                <AppText variant="bodyStrong" locale={locale} resolvedTheme="light" align={rtl ? "right" : "left"} style={{ color: "#161616" }}>
                  {`${ar ? "الموضوع:" : "Subject:"} ${message.subject || "—"}`}
                </AppText>
                <AppText variant="caption" locale={locale} resolvedTheme="light" align={rtl ? "right" : "left"} style={{ color: "#334155" }}>
                  {`${ar ? "المرسل:" : "From:"} ${message.from.map((a) => (a.name ? `${a.name} <${a.address}>` : a.address)).join(", ") || "—"}`}
                </AppText>
                <AppText variant="caption" locale={locale} resolvedTheme="light" align={rtl ? "right" : "left"} style={{ color: "#334155" }}>
                  {`${ar ? "المستلم:" : "To:"} ${message.to.map((a) => a.address).join(", ") || "—"}`}
                </AppText>
                {message.cc && message.cc.length > 0 ? (
                  <AppText variant="caption" locale={locale} resolvedTheme="light" align={rtl ? "right" : "left"} style={{ color: "#334155" }}>
                    {`${ar ? "نسخة:" : "CC:"} ${message.cc.map((a) => a.address).join(", ")}`}
                  </AppText>
                ) : null}
                <AppText variant="caption" locale="en" resolvedTheme="light" latinDigits align={rtl ? "right" : "left"} style={{ color: "#475569" }}>
                  {`${ar ? "التاريخ:" : "Date:"} ${formatMailboxDate(message.date, locale)}`}
                </AppText>
              </View>
              <IsolatedEmailBody
                html={message.html}
                text={message.text}
                title={message.subject || "Email"}
                emptyText={ar ? "لا يوجد محتوى للطباعة." : "No printable content."}
                hideCompanySignature={shouldHideCompanySignature(message.subject)}
                mode="fullscreen"
                locale={locale}
                resolvedTheme="light"
              />
            </ScrollView>
          ) : null}
        </View>
      </SafeAreaView>
    </Modal>
  )
}

// ── 3. Fullscreen Email Reader Modal (Back + Print + Attachments + Escape) ───

export interface FullScreenEmailModalProps {
  visible: boolean
  subject: string
  messages: readonly MailboxReadableMessage[]
  getAttachmentUrl?: (msg: MailboxReadableMessage, attachmentIndex: number) => string | null
  onRequestPrint: (message: MailMessage) => void
  onClose: () => void
  locale: AppLocale
  resolvedTheme: ResolvedTheme
}

export function FullScreenEmailModal({
  visible,
  subject,
  messages,
  getAttachmentUrl,
  onRequestPrint,
  onClose,
  locale,
  resolvedTheme,
}: FullScreenEmailModalProps) {
  const palette = getPalette(resolvedTheme)
  const ar = locale === "ar"
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"

  // Web: Support Escape key closing the Fullscreen Reader (matching v1.0 FullScreenEmail.tsx)
  useEffect(() => {
    if (!visible || Platform.OS !== "web") return
    if (typeof globalThis === "undefined" || !("addEventListener" in globalThis)) return

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    const onMessage = (e: MessageEvent) => {
      if (e.origin === "null" && e.data === "nilelink:close-mail-reader") {
        onClose()
      }
    }
    const win = globalThis as unknown as {
      addEventListener: (name: string, fn: (e: never) => void) => void
      removeEventListener: (name: string, fn: (e: never) => void) => void
    }
    win.addEventListener("keydown", onKeyDown as (e: never) => void)
    win.addEventListener("message", onMessage as (e: never) => void)
    return () => {
      win.removeEventListener("keydown", onKeyDown as (e: never) => void)
      win.removeEventListener("message", onMessage as (e: never) => void)
    }
  }, [visible, onClose])

  const latestPrintable = messages[messages.length - 1] ?? null

  return (
    <Modal
      visible={visible && messages.length > 0}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <SafeAreaView style={[styles.modalRoot, { backgroundColor: palette.canvas }]}>
        {/* Fullscreen Header: Back + Subject + Print/PDF */}
        <View
          style={[
            styles.modalHeader,
            {
              flexDirection: rowDirection,
              backgroundColor: palette.surface,
              borderBottomColor: palette.border,
            },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            style={[
              styles.modalBackBtn,
              {
                flexDirection: rowDirection,
                backgroundColor: palette.card,
                borderColor: palette.borderStrong,
              },
            ]}
          >
            <AppIcon
              name={rtl ? "arrow-right" : "arrow-left"}
              size={15}
              color={palette.textPrimary}
            />
            <AppText
              variant="caption"
              tone="primary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              style={{ fontWeight: "700" }}
            >
              {ar ? "رجوع" : "Back"}
            </AppText>
          </Pressable>

          <AppText
            variant="bodyStrong"
            tone="primary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            numberOfLines={1}
            style={{ flex: 1, textAlign }}
          >
            {subject || (ar ? "بدون عنوان" : "No subject")}
          </AppText>

          {latestPrintable ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => onRequestPrint(latestPrintable)}
              style={[
                styles.modalBackBtn,
                {
                  flexDirection: rowDirection,
                  backgroundColor: palette.card,
                  borderColor: palette.borderStrong,
                },
              ]}
            >
              <AppIcon name="printer" size={14} color={palette.accent} />
              <AppText
                variant="caption"
                tone="primary"
                locale={locale}
                resolvedTheme={resolvedTheme}
                style={{ fontWeight: "700" }}
              >
                {ar ? "طباعة" : "Print"}
              </AppText>
            </Pressable>
          ) : null}
        </View>

        {/* Single Clean Vertical Scroll Container (ZERO Double Outer Scroll!) */}
        <ScrollView contentContainerStyle={styles.fullscreenScroll}>
          {messages.map((msg) => {
            const fromText =
              msg.from
                .map((a) => (a.name ? `${a.name} <${a.address}>` : a.address))
                .join(", ") || "—"
            const toText = msg.to.map((a) => a.address).join(", ") || "—"
            const hideSignature = shouldHideCompanySignature(msg.subject)

            return (
              <View
                key={`${msg.folder}:${msg.uid}`}
                style={[
                  styles.fullscreenCard,
                  { backgroundColor: palette.card, borderColor: palette.border },
                ]}
              >
                <View style={[styles.fullscreenMetaHead, { borderBottomColor: palette.border }]}>
                  <View style={[styles.fullscreenMetaRow, { flexDirection: rowDirection }]}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                        {`${ar ? "من: " : "From: "}${fromText}`}
                      </AppText>
                      <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                        {`${ar ? "إلى: " : "To: "}${toText}`}
                      </AppText>
                      {msg.cc && msg.cc.length > 0 ? (
                        <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align={textAlign}>
                          {`${ar ? "نسخة: " : "CC: "}${msg.cc.map((a) => a.address).join(", ")}`}
                        </AppText>
                      ) : null}
                      {msg.date ? (
                        <AppText variant="caption" tone="tertiary" locale="en" resolvedTheme={resolvedTheme} latinDigits align={textAlign}>
                          {formatMailboxDate(msg.date, locale)}
                        </AppText>
                      ) : null}
                    </View>

                    {messages.length > 1 ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={ar ? "طباعة هذه الرسالة" : "Print this message"}
                        onPress={() => onRequestPrint(msg)}
                        style={[
                          styles.miniPrintBtn,
                          { backgroundColor: palette.surface, borderColor: palette.borderStrong },
                        ]}
                      >
                        <AppIcon name="printer" size={14} color={palette.textPrimary} />
                      </Pressable>
                    ) : null}
                  </View>
                </View>

                <IsolatedEmailBody
                  html={msg.html}
                  text={msg.text}
                  title={msg.subject || (ar ? "محتوى البريد" : "Email content")}
                  emptyText={
                    ar
                      ? "لا تحتوي الرسالة على نص قابل للعرض."
                      : "This message has no displayable text."
                  }
                  hideCompanySignature={hideSignature}
                  mode="fullscreen"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                />

                {msg.attachments.length > 0 ? (
                  <View style={[styles.attRow, { flexDirection: rowDirection }]}>
                    {msg.attachments.map((att) => {
                      const url = getAttachmentUrl?.(msg, att.index) ?? null
                      return (
                        <Pressable
                          key={att.index}
                          accessibilityRole={url ? "link" : "button"}
                          onPress={() => {
                            if (url) void openExternalEmailLinkSafely(url)
                          }}
                          style={[
                            styles.attChip,
                            {
                              flexDirection: rowDirection,
                              backgroundColor: palette.surface,
                              borderColor: palette.borderStrong,
                            },
                          ]}
                        >
                          <AppIcon name="paperclip" size={13} color={palette.accent} />
                          <AppText
                            variant="caption"
                            tone="primary"
                            locale="en"
                            resolvedTheme={resolvedTheme}
                            latinDigits
                            numberOfLines={1}
                            style={{ maxWidth: 200 }}
                          >
                            {`${att.name} · ${Math.max(1, Math.ceil(att.size / 1024))} KB`}
                          </AppText>
                          {url ? <AppIcon name="download" size={12} color={palette.textSecondary} /> : null}
                        </Pressable>
                      )
                    })}
                  </View>
                ) : null}
              </View>
            )
          })}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  plainWrap: {
    paddingVertical: 2,
  },
  htmlFrameShell: {
    borderWidth: 1,
    borderRadius: 10,
    overflow: "hidden",
  },
  nativePaperSheet: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    gap: 10,
  },
  nativeImagesRow: {
    flexWrap: "wrap",
    gap: 8,
    alignItems: "center",
  },
  nativeImgCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  nativeImgPreview: {
    width: 28,
    height: 28,
    borderRadius: 6,
  },
  nativeTableScroll: {
    marginVertical: 4,
  },
  nativeTableBox: {
    borderWidth: 1,
    borderColor: "#d9ccc2",
    borderRadius: 8,
    overflow: "hidden",
  },
  nativeTableRow: {
    borderBottomWidth: 1,
    borderBottomColor: "#e6dcd4",
  },
  nativeTableHeaderRow: {
    backgroundColor: "#f4ede8",
  },
  nativeTableCell: {
    minWidth: 104,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRightWidth: 1,
    borderRightColor: "#e6dcd4",
  },
  nativeLinksRow: {
    flexWrap: "wrap",
    gap: 6,
    paddingTop: 4,
  },
  nativeLinkChip: {
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    backgroundColor: "#fdf4f0",
    borderWidth: 1,
    borderColor: "#f1cfc2",
  },
  modalRoot: {
    flex: 1,
  },
  modalHeader: {
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 8,
  },
  modalBackBtn: {
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  modalPrimaryBtn: {
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  printBodyWrap: {
    flex: 1,
    backgroundColor: "#ffffff",
  },
  printNativePaper: {
    padding: 16,
    gap: 14,
    backgroundColor: "#ffffff",
  },
  printNativeMeta: {
    gap: 4,
    paddingBottom: 12,
    borderBottomWidth: 1.5,
    borderBottomColor: "#cbd5e1",
  },
  fullscreenScroll: {
    padding: LAYOUT.screenPadding,
    gap: 14,
    paddingBottom: 32,
  },
  fullscreenCard: {
    borderWidth: 1,
    borderRadius: RADIUS.lg,
    padding: 12,
    gap: 12,
  },
  fullscreenMetaHead: {
    paddingBottom: 10,
    borderBottomWidth: 1,
  },
  fullscreenMetaRow: {
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8,
  },
  miniPrintBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  attRow: {
    flexWrap: "wrap",
    gap: 8,
  },
  attChip: {
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
})
