/**
 * MOB-061 — Rich Structured WhatsApp Message Renderers (Location, Contacts, Reactions,
 * Interactive Replies, Button Replies, Orders & Honest Unsupported Messages).
 *
 * Strictly displays ONLY real server fields from `wa_messages(kind, body)` at commit `0246d4e`:
 * - NEVER fabricates missing fields, original media, or fake reaction target IDs!
 * - Contact dialing & vCard saving strictly require explicit user confirmation via parent callback.
 */

import React from "react"
import { Pressable, StyleSheet, View } from "react-native"
import { AppIcon } from "../ui/AppIcon"
import { AppText } from "../ui/AppText"
import { isRtlLocale, type AppLocale } from "../../i18n/translations"
import {
  WHATSAPP_BRAND_GREEN,
  type WhatsAppMessageItem,
} from "../../staff/whatsappInboxCore"
import {
  getWhatsAppMessageKindLabel,
  getWhatsAppUnsupportedCopy,
  isUnsupportedWhatsAppMessage,
  parseWhatsAppButtonBody,
  parseWhatsAppContactsBody,
  parseWhatsAppInteractiveBody,
  parseWhatsAppLocationBody,
  parseWhatsAppOrderBody,
  parseWhatsAppReactionBody,
  parseWhatsAppUnsupportedBody,
  type WhatsAppParsedContactCard,
} from "../../staff/whatsappExtendedMessagesCore"
import { enforceLatinNumerals } from "../../theme/formatting"
import { getPalette, RADIUS, type ResolvedTheme } from "../../theme/tokens"

export interface WhatsAppExtendedMessageBubbleProps {
  message: WhatsAppMessageItem
  locale: AppLocale
  resolvedTheme: ResolvedTheme
  onOpenMaps: (mapsUrl: string, coordsText: string) => void
  onRequestContactAction: (action: {
    type: "call" | "email" | "save_vcard"
    card: WhatsAppParsedContactCard
    value?: string
  }) => void
}

export function WhatsAppExtendedMessageBubble({
  message,
  locale,
  resolvedTheme,
  onOpenMaps,
  onRequestContactAction,
}: WhatsAppExtendedMessageBubbleProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const rowDir = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"
  const ar = locale === "ar"

  // ── Honest Unsupported / Missing Content Card (Zero Fake Content!) ──────────
  if (isUnsupportedWhatsAppMessage(message.kind, message.body)) {
    const parsed = parseWhatsAppUnsupportedBody(message.kind, message.body)
    const copy = getWhatsAppUnsupportedCopy(parsed, locale)
    return (
      <View
        style={[
          styles.unsupportedCard,
          {
            backgroundColor:
              resolvedTheme === "dark"
                ? "rgba(255, 186, 113, 0.10)"
                : "rgba(180, 83, 9, 0.06)",
            borderColor:
              resolvedTheme === "dark"
                ? "rgba(255, 186, 113, 0.35)"
                : "rgba(180, 83, 9, 0.28)",
          },
        ]}
      >
        <View style={[styles.headerRow, { flexDirection: rowDir }]}>
          <AppIcon name="alert-circle" size={16} color={palette.warning} />
          <AppText
            variant="bodyStrong"
            tone="primary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            align={textAlign}
            style={{ flex: 1, fontSize: 13 }}
          >
            {copy.title}
          </AppText>
          {copy.badge ? (
            <View
              style={[
                styles.codeBadge,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.borderStrong,
                },
              ]}
            >
              <AppText
                variant="caption"
                tone="secondary"
                locale="en"
                resolvedTheme={resolvedTheme}
                latinDigits
                style={{ fontSize: 10, fontWeight: "700" }}
              >
                {copy.badge}
              </AppText>
            </View>
          ) : null}
        </View>
        <AppText
          variant="caption"
          tone="secondary"
          locale={locale}
          resolvedTheme={resolvedTheme}
          align={textAlign}
          style={{ lineHeight: 18 }}
        >
          {copy.description}
        </AppText>
      </View>
    )
  }

  // ── Location Message Card ───────────────────────────────────────────────────
  if (message.kind === "location") {
    const loc = parseWhatsAppLocationBody(message.body)
    return (
      <View
        style={[
          styles.structuredCard,
          { backgroundColor: palette.surface, borderColor: palette.borderStrong },
        ]}
      >
        <View style={[styles.headerRow, { flexDirection: rowDir }]}>
          <View style={[styles.kindIconBox, { backgroundColor: "rgba(22, 163, 108, 0.14)" }]}>
            <AppIcon name="map-pin" size={16} color={WHATSAPP_BRAND_GREEN} />
          </View>
          <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start" }}>
            <AppText
              variant="caption"
              locale={locale}
              resolvedTheme={resolvedTheme}
              style={{ color: WHATSAPP_BRAND_GREEN, fontWeight: "700", fontSize: 11 }}
            >
              {getWhatsAppMessageKindLabel("location", locale)}
            </AppText>
            <AppText
              variant="bodyStrong"
              tone="primary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              align={textAlign}
              style={{ fontSize: 13.5 }}
            >
              {loc.name || (ar ? "موقع مشترك" : "Shared location")}
            </AppText>
          </View>
        </View>

        {loc.address ? (
          <AppText
            variant="caption"
            tone="secondary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            align={textAlign}
          >
            {loc.address}
          </AppText>
        ) : null}

        {loc.coordsText ? (
          <AppText
            variant="caption"
            tone="tertiary"
            locale="en"
            resolvedTheme={resolvedTheme}
            latinDigits
            align={textAlign}
            style={{ fontSize: 11 }}
          >
            {enforceLatinNumerals(loc.coordsText)}
          </AppText>
        ) : null}

        {loc.mapsUrl && loc.coordsText ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => onOpenMaps(loc.mapsUrl!, loc.coordsText!)}
            style={[
              styles.actionChipBtn,
              {
                flexDirection: rowDir,
                backgroundColor: "rgba(22, 163, 108, 0.12)",
                borderColor: WHATSAPP_BRAND_GREEN,
              },
            ]}
          >
            <AppIcon name="external-link" size={13} color={WHATSAPP_BRAND_GREEN} />
            <AppText
              variant="caption"
              locale={locale}
              resolvedTheme={resolvedTheme}
              style={{ color: WHATSAPP_BRAND_GREEN, fontWeight: "700" }}
            >
              {ar ? "فتح في الخرائط" : "Open in Maps"}
            </AppText>
          </Pressable>
        ) : null}
      </View>
    )
  }

  // ── Contacts Message Card(s) with Consent-Gated Call/Email/Save ─────────────
  if (message.kind === "contacts") {
    const cards = parseWhatsAppContactsBody(message.body)
    return (
      <View style={{ gap: 8, minWidth: 220 }}>
        {cards.map((card, idx) => (
          <View
            key={idx}
            style={[
              styles.structuredCard,
              { backgroundColor: palette.surface, borderColor: palette.borderStrong },
            ]}
          >
            <View style={[styles.headerRow, { flexDirection: rowDir }]}>
              <View style={[styles.kindIconBox, { backgroundColor: palette.accentSoft }]}>
                <AppIcon name="users" size={15} color={palette.accent} />
              </View>
              <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start" }}>
                <AppText
                  variant="caption"
                  tone="accent"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  style={{ fontWeight: "700", fontSize: 11 }}
                >
                  {getWhatsAppMessageKindLabel("contacts", locale)}
                </AppText>
                <AppText
                  variant="bodyStrong"
                  tone="primary"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  align={textAlign}
                  style={{ fontSize: 13.5 }}
                >
                  {card.name}
                </AppText>
              </View>
            </View>

            {card.phones.map((phone, pIdx) => (
              <AppText
                key={`p-${pIdx}`}
                variant="caption"
                tone="secondary"
                locale="en"
                resolvedTheme={resolvedTheme}
                latinDigits
                align={textAlign}
              >
                {phone}
              </AppText>
            ))}

            {card.emails.map((email, eIdx) => (
              <AppText
                key={`e-${eIdx}`}
                variant="caption"
                tone="secondary"
                locale="en"
                resolvedTheme={resolvedTheme}
                align={textAlign}
              >
                {email}
              </AppText>
            ))}

            {card.extraLines.map((extra, xIdx) => (
              <AppText
                key={`x-${xIdx}`}
                variant="caption"
                tone="tertiary"
                locale={locale}
                resolvedTheme={resolvedTheme}
                align={textAlign}
              >
                {extra}
              </AppText>
            ))}

            <View style={[styles.actionsRow, { flexDirection: rowDir }]}>
              {card.phones[0] ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    onRequestContactAction({ type: "call", card, value: card.phones[0] })
                  }
                  style={[
                    styles.actionChipBtn,
                    {
                      flexDirection: rowDir,
                      borderColor: WHATSAPP_BRAND_GREEN,
                      backgroundColor: "rgba(22, 163, 108, 0.10)",
                    },
                  ]}
                >
                  <AppIcon name="smartphone" size={12} color={WHATSAPP_BRAND_GREEN} />
                  <AppText
                    variant="caption"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    style={{ color: WHATSAPP_BRAND_GREEN, fontWeight: "700", fontSize: 11 }}
                  >
                    {ar ? "اتصال" : "Call"}
                  </AppText>
                </Pressable>
              ) : null}

              {card.emails[0] ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    onRequestContactAction({ type: "email", card, value: card.emails[0] })
                  }
                  style={[
                    styles.actionChipBtn,
                    { flexDirection: rowDir, borderColor: palette.borderStrong },
                  ]}
                >
                  <AppIcon name="mail" size={12} color={palette.textSecondary} />
                  <AppText
                    variant="caption"
                    tone="secondary"
                    locale={locale}
                    resolvedTheme={resolvedTheme}
                    style={{ fontWeight: "600", fontSize: 11 }}
                  >
                    {ar ? "بريد" : "Email"}
                  </AppText>
                </Pressable>
              ) : null}

              <Pressable
                accessibilityRole="button"
                onPress={() => onRequestContactAction({ type: "save_vcard", card })}
                style={[
                  styles.actionChipBtn,
                  { flexDirection: rowDir, borderColor: palette.accent },
                ]}
              >
                <AppIcon name="download" size={12} color={palette.accent} />
                <AppText
                  variant="caption"
                  tone="accent"
                  locale={locale}
                  resolvedTheme={resolvedTheme}
                  style={{ fontWeight: "700", fontSize: 11 }}
                >
                  {ar ? "حفظ جهة الاتصال" : "Save Contact"}
                </AppText>
              </Pressable>
            </View>
          </View>
        ))}
      </View>
    )
  }

  // ── Reaction Message (Independent per server data; links ONLY if server provides target!) ──
  if (message.kind === "reaction") {
    const parsed = parseWhatsAppReactionBody(message.body, message.quotedReply)
    return (
      <View
        style={[
          styles.reactionCard,
          {
            flexDirection: rowDir,
            backgroundColor: palette.surface,
            borderColor: palette.borderStrong,
          },
        ]}
      >
        <View
          style={[
            styles.reactionEmojiCircle,
            {
              backgroundColor: parsed.removed
                ? palette.subtle
                : "rgba(22, 163, 108, 0.14)",
            },
          ]}
        >
          {parsed.removed ? (
            <AppIcon name="x" size={16} color={palette.textTertiary} />
          ) : (
            <AppText variant="h2" locale="en" resolvedTheme={resolvedTheme} style={{ fontSize: 22 }}>
              {parsed.emoji}
            </AppText>
          )}
        </View>
        <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start", gap: 2 }}>
          <AppText
            variant="caption"
            tone="secondary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            style={{ fontWeight: "700", fontSize: 11 }}
          >
            {getWhatsAppMessageKindLabel("reaction", locale)}
          </AppText>
          <AppText
            variant="body"
            tone={parsed.removed ? "tertiary" : "primary"}
            locale={locale}
            resolvedTheme={resolvedTheme}
            align={textAlign}
            style={{ fontSize: 13 }}
          >
            {parsed.removed
              ? ar
                ? "تمت إزالة التفاعل"
                : "Reaction removed"
              : ar
                ? `تفاعل العميل بـ ${parsed.emoji}`
                : `Reacted with ${parsed.emoji}`}
          </AppText>
          {parsed.targetMessageId && parsed.targetPreview ? (
            <AppText
              variant="caption"
              tone="tertiary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              numberOfLines={1}
              align={textAlign}
            >
              {`${ar ? "على الرسالة:" : "On:"} ${parsed.targetPreview}`}
            </AppText>
          ) : null}
        </View>
      </View>
    )
  }

  // ── Interactive Reply Card ──────────────────────────────────────────────────
  if (message.kind === "interactive") {
    const parsed = parseWhatsAppInteractiveBody(message.body, locale)
    return (
      <View
        style={[
          styles.structuredCard,
          { backgroundColor: palette.surface, borderColor: palette.borderStrong },
        ]}
      >
        <View style={[styles.headerRow, { flexDirection: rowDir }]}>
          <AppIcon name="list" size={14} color={palette.accent} />
          <AppText
            variant="caption"
            tone="accent"
            locale={locale}
            resolvedTheme={resolvedTheme}
            style={{ fontWeight: "700", fontSize: 11 }}
          >
            {getWhatsAppMessageKindLabel("interactive", locale)}
          </AppText>
        </View>
        <AppText
          variant="bodyStrong"
          tone="primary"
          locale={locale}
          resolvedTheme={resolvedTheme}
          align={textAlign}
          style={{ fontSize: 13.5 }}
        >
          {parsed.title}
        </AppText>
        {parsed.description ? (
          <AppText
            variant="caption"
            tone="secondary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            align={textAlign}
          >
            {parsed.description}
          </AppText>
        ) : null}
        {parsed.extraLines.map((line, i) => (
          <AppText
            key={i}
            variant="caption"
            tone="tertiary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            align={textAlign}
          >
            {line}
          </AppText>
        ))}
      </View>
    )
  }

  // ── Button Reply Pill Card ──────────────────────────────────────────────────
  if (message.kind === "button") {
    const parsed = parseWhatsAppButtonBody(message.body, locale)
    return (
      <View
        style={[
          styles.structuredCard,
          { backgroundColor: palette.surface, borderColor: palette.borderStrong },
        ]}
      >
        <View style={[styles.headerRow, { flexDirection: rowDir }]}>
          <AppIcon name="check-circle" size={14} color={WHATSAPP_BRAND_GREEN} />
          <AppText
            variant="caption"
            locale={locale}
            resolvedTheme={resolvedTheme}
            style={{ color: WHATSAPP_BRAND_GREEN, fontWeight: "700", fontSize: 11 }}
          >
            {getWhatsAppMessageKindLabel("button", locale)}
          </AppText>
        </View>
        <View
          style={[
            styles.buttonReplyPill,
            { backgroundColor: palette.card, borderColor: WHATSAPP_BRAND_GREEN },
          ]}
        >
          <AppText
            variant="bodyStrong"
            tone="primary"
            locale={locale}
            resolvedTheme={resolvedTheme}
            align={textAlign}
            style={{ fontSize: 13.5 }}
          >
            {parsed.text}
          </AppText>
        </View>
      </View>
    )
  }

  // ── Order Message Card ──────────────────────────────────────────────────────
  const order = parseWhatsAppOrderBody(message.body)
  return (
    <View
      style={[
        styles.structuredCard,
        { backgroundColor: palette.surface, borderColor: palette.borderStrong },
      ]}
    >
      <View style={[styles.headerRow, { flexDirection: rowDir }]}>
        <View style={[styles.kindIconBox, { backgroundColor: palette.accentSoft }]}>
          <AppIcon name="container" size={15} color={palette.accent} />
        </View>
        <View style={{ flex: 1, alignItems: rtl ? "flex-end" : "flex-start" }}>
          <AppText
            variant="caption"
            tone="accent"
            locale={locale}
            resolvedTheme={resolvedTheme}
            style={{ fontWeight: "700", fontSize: 11 }}
          >
            {getWhatsAppMessageKindLabel("order", locale)}
          </AppText>
          {order.note ? (
            <AppText
              variant="bodyStrong"
              tone="primary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              align={textAlign}
              style={{ fontSize: 13 }}
            >
              {order.note}
            </AppText>
          ) : null}
        </View>
      </View>

      <View style={{ gap: 6 }}>
        {order.items.map((item, idx) => (
          <View
            key={idx}
            style={[
              styles.orderLineRow,
              {
                flexDirection: rowDir,
                backgroundColor: palette.card,
                borderColor: palette.border,
              },
            ]}
          >
            <AppText
              variant="caption"
              tone="primary"
              locale={locale}
              resolvedTheme={resolvedTheme}
              align={textAlign}
              style={{ flex: 1, fontWeight: "700" }}
            >
              {item.sku}
            </AppText>
            {item.quantity ? (
              <AppText
                variant="caption"
                tone="accent"
                locale="en"
                resolvedTheme={resolvedTheme}
                latinDigits
                style={{ fontWeight: "700" }}
              >
                {`× ${item.quantity}`}
              </AppText>
            ) : null}
            {item.priceText ? (
              <AppText
                variant="caption"
                tone="secondary"
                locale="en"
                resolvedTheme={resolvedTheme}
                latinDigits
                style={{ fontWeight: "600" }}
              >
                {item.priceText}
              </AppText>
            ) : null}
          </View>
        ))}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  unsupportedCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    gap: 6,
    minWidth: 220,
  },
  structuredCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    gap: 7,
    minWidth: 220,
  },
  headerRow: {
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
  },
  kindIconBox: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  codeBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  actionsRow: {
    flexWrap: "wrap",
    gap: 6,
    marginTop: 2,
  },
  actionChipBtn: {
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
  },
  reactionCard: {
    alignItems: "center",
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minWidth: 180,
  },
  reactionEmojiCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonReplyPill: {
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  orderLineRow: {
    alignItems: "center",
    gap: 8,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
})
