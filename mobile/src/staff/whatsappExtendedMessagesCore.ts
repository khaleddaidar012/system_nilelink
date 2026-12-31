/**
 * MOB-061 — WhatsApp Extended Inbound Message Parsers, Labels & Rich Preview Fixtures.
 *
 * Pure TypeScript domain module (zero React Native dependency -> fast deterministic tests):
 * - Mirrors website commit `0246d4e` (`workers/whatsapp-inbox/index.mjs` &
 *   `components/admin/whatsapp/WhatsAppInbox.tsx`) verbatim:
 *   - Supports Text, Image, Video, Sticker, Voice/Audio, Document, Location, Contacts,
 *     Reactions (emoji & `[removed]`), Interactive Replies, Button Replies, Orders,
 *     Hidden, and honest Unsupported (`[Unsupported message: <kind>] Meta #<code?>`).
 *   - Strictly parses ONLY the real fields saved by the deployed Cloudflare Worker in D1
 *     (`kind`, `body`, optional `quotedReply`) — NEVER fabricates missing fields or fake
 *     reaction targets!
 */

import type { AppLocale } from "../i18n/translations"
import { enforceLatinNumerals } from "../theme/formatting"
import type { WhatsAppMessageItem, WhatsAppQuotedReference } from "./whatsappInboxCore"

export type WhatsAppKnownMessageKind =
  | "text"
  | "image"
  | "video"
  | "sticker"
  | "audio"
  | "document"
  | "location"
  | "contacts"
  | "reaction"
  | "interactive"
  | "button"
  | "order"
  | "hidden"
  | "unsupported"

export const WHATSAPP_EXTENDED_KIND_LABELS: Record<string, readonly [string, string]> = {
  text: ["رسالة نصية", "Text message"],
  image: ["صورة", "Image"],
  video: ["فيديو", "Video"],
  sticker: ["ملصق", "Sticker"],
  audio: ["رسالة صوتية", "Audio message"],
  document: ["ملف مرفق", "Document"],
  location: ["موقع جغرافي", "Location"],
  contacts: ["جهات اتصال", "Contacts"],
  reaction: ["تفاعل", "Reaction"],
  button: ["رد زر", "Button reply"],
  interactive: ["رد تفاعلي", "Interactive response"],
  order: ["طلب", "Order"],
  hidden: ["حُذفت لديك", "Deleted for you"],
  unsupported: ["محتوى غير متاح", "Unavailable content"],
}

export function getWhatsAppMessageKindLabel(kind: string, locale: AppLocale): string {
  const key = (kind || "").trim().toLowerCase()
  const pair = WHATSAPP_EXTENDED_KIND_LABELS[key]
  if (pair) return pair[locale === "ar" ? 0 : 1]
  return locale === "ar" ? "محتوى غير متاح" : "Unavailable content"
}

export function isStructuredExtraKind(kind: string): boolean {
  return (
    kind === "location" ||
    kind === "contacts" ||
    kind === "reaction" ||
    kind === "interactive" ||
    kind === "button" ||
    kind === "order"
  )
}

export function isUnsupportedWhatsAppMessage(kind: string, body: string): boolean {
  const cleanKind = (kind || "").trim().toLowerCase()
  if (body.startsWith("[Unsupported message:")) return true
  if (cleanKind === "unsupported") return true
  return !Object.prototype.hasOwnProperty.call(WHATSAPP_EXTENDED_KIND_LABELS, cleanKind)
}

// ── 1. Location Parser (`[name, address, "lat,lng"].join("\n")`) ──────────────

export interface WhatsAppParsedLocation {
  name: string | null
  address: string | null
  latitude: number | null
  longitude: number | null
  coordsText: string | null
  mapsUrl: string | null
  rawLines: string[]
}

export function parseWhatsAppLocationBody(body: string): WhatsAppParsedLocation {
  const rawLines = (body || "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)

  const lastLine = rawLines[rawLines.length - 1] ?? ""
  const coordMatch = /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/.exec(lastLine)
  let latitude: number | null = null
  let longitude: number | null = null
  let coordsText: string | null = null
  let mapsUrl: string | null = null
  let infoLines = rawLines

  if (coordMatch) {
    const lat = Number(coordMatch[1])
    const lng = Number(coordMatch[2])
    if (Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180) {
      latitude = lat
      longitude = lng
      coordsText = `${lat},${lng}`
      mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(coordsText)}`
      infoLines = rawLines.slice(0, -1)
    }
  }

  return {
    name: infoLines[0] ?? null,
    address: infoLines.length > 1 ? infoLines.slice(1).join(" · ") : null,
    latitude,
    longitude,
    coordsText,
    mapsUrl,
    rawLines,
  }
}

// ── 2. Contacts Parser (`cards.join("\n\n")`, lines: name, phones, emails) ────

export interface WhatsAppParsedContactCard {
  name: string
  phones: string[]
  emails: string[]
  extraLines: string[]
}

export function parseWhatsAppContactsBody(body: string): WhatsAppParsedContactCard[] {
  const blocks = (body || "")
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean)

  return blocks.map((block) => {
    const lines = block
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
    let name = ""
    const phones: string[] = []
    const emails: string[] = []
    const extraLines: string[] = []

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!
      if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(line)) {
        emails.push(line)
      } else if (/^\+?[\d()\s-]{6,22}$/.test(enforceLatinNumerals(line))) {
        phones.push(enforceLatinNumerals(line))
      } else if (!name) {
        name = line
      } else {
        extraLines.push(line)
      }
    }

    if (!name) {
      name = phones[0] ?? emails[0] ?? lines[0] ?? "Contact"
    }

    return { name, phones, emails, extraLines }
  })
}

export function buildVCardFromParsedContact(card: WhatsAppParsedContactCard): string {
  const escape = (v: string) => v.replace(/[\\;,\n]/g, " ").trim()
  const lines = [
    "BEGIN:VCARD",
    "VERSION:3.0",
    `FN:${escape(card.name)}`,
    ...card.phones.map((p) => `TEL;TYPE=CELL:${p.replace(/[^\d+]/g, "")}`),
    ...card.emails.map((e) => `EMAIL:${escape(e)}`),
    "END:VCARD",
  ]
  return lines.join("\r\n")
}

// ── 3. Reaction Parser (`emoji` or `"[removed]"`, optional real target) ───────

export interface WhatsAppParsedReaction {
  removed: boolean
  emoji: string | null
  targetMessageId: number | null
  targetPreview: string | null
}

export function parseWhatsAppReactionBody(
  body: string,
  quotedReply?: WhatsAppQuotedReference | null,
): WhatsAppParsedReaction {
  const trimmed = (body || "").trim()
  const removed = !trimmed || trimmed === "[removed]"
  return {
    removed,
    emoji: removed ? null : trimmed,
    targetMessageId:
      quotedReply && Number.isSafeInteger(quotedReply.messageId) && quotedReply.messageId > 0
        ? quotedReply.messageId
        : null,
    targetPreview: quotedReply?.preview?.trim() || null,
  }
}

// ── 4. Interactive & Button Reply Parsers ────────────────────────────────────

export interface WhatsAppParsedInteractive {
  title: string
  description: string | null
  extraLines: string[]
}

export function parseWhatsAppInteractiveBody(body: string, locale: AppLocale): WhatsAppParsedInteractive {
  const lines = (body || "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
  if (lines.length === 0 || (lines.length === 1 && lines[0] === "[Response]")) {
    return {
      title: locale === "ar" ? "رد تفاعلي" : "Interactive response",
      description: null,
      extraLines: [],
    }
  }
  return {
    title: lines[0]!,
    description: lines[1] ?? null,
    extraLines: lines.slice(2),
  }
}

export function parseWhatsAppButtonBody(body: string, locale: AppLocale): { text: string } {
  const text = (body || "").trim()
  return {
    text: text || (locale === "ar" ? "رد زر" : "Button reply"),
  }
}

// ── 5. Order Parser (`[text, ...("SKU × qty price currency")].join("\n")`) ────

export interface WhatsAppParsedOrderItem {
  raw: string
  sku: string
  quantity: string | null
  priceText: string | null
}

export interface WhatsAppParsedOrder {
  note: string | null
  items: WhatsAppParsedOrderItem[]
}

export function parseWhatsAppOrderBody(body: string): WhatsAppParsedOrder {
  const lines = (body || "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
  let note: string | null = null
  const items: WhatsAppParsedOrderItem[] = []

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    const m = /^(.+?)\s*[×x]\s*(\d+(?:\.\d+)?)(?:\s+(.+))?$/i.exec(line)
    if (m) {
      items.push({
        raw: line,
        sku: m[1]!.trim(),
        quantity: enforceLatinNumerals(m[2]!.trim()),
        priceText: m[3] ? enforceLatinNumerals(m[3].trim()) : null,
      })
    } else if (i === 0 && lines.length > 1) {
      note = line
    } else {
      items.push({
        raw: line,
        sku: line,
        quantity: null,
        priceText: null,
      })
    }
  }

  return { note, items }
}

// ── 6. Unsupported / Meta Error Parser (Zero Fake Content!) ──────────────────

export interface WhatsAppParsedUnsupported {
  reportedKind: string
  metaErrorCode: string | null
  rawMessageType: string | null
}

export function parseWhatsAppUnsupportedBody(kind: string, body: string): WhatsAppParsedUnsupported {
  const typeMatch = /\[Unsupported message:\s*([a-z0-9_-]+)\]/i.exec(body || "")
  const codeMatch = /Meta #(\d+)/i.exec(body || "")
  const rawMessageType = typeMatch?.[1] ?? (kind && kind !== "unsupported" ? kind : null)
  return {
    reportedKind: rawMessageType || "unsupported",
    metaErrorCode: codeMatch?.[1] ?? null,
    rawMessageType,
  }
}

export function getWhatsAppUnsupportedCopy(
  parsed: WhatsAppParsedUnsupported,
  locale: AppLocale,
): { title: string; description: string; badge: string | null } {
  const ar = locale === "ar"
  const title = ar
    ? "المحتوى غير متاح عبر واتساب"
    : "Content unavailable via WhatsApp"
  const description = ar
    ? "لم ترسل Meta المحتوى الأصلي لهذه الرسالة. اطلب من العميل إعادة إرساله كنص أو ملف."
    : "Meta did not provide the original content for this message. Ask the sender to resend as text or a file."
  const badgeParts: string[] = []
  if (parsed.reportedKind && parsed.reportedKind !== "unsupported") {
    badgeParts.push(parsed.reportedKind)
  }
  if (parsed.metaErrorCode) {
    badgeParts.push(`Meta #${parsed.metaErrorCode}`)
  }
  return {
    title,
    description,
    badge: badgeParts.length > 0 ? enforceLatinNumerals(badgeParts.join(" · ")) : null,
  }
}

// ── 7. Rich Extended Preview Fixtures (Isolated Web Preview covering ALL 13+ Types) ──

export function createExtendedWhatsAppPreviewMessages(
  baseTs: number,
  locale: AppLocale,
): WhatsAppMessageItem[] {
  const ar = locale === "ar"
  return [
    {
      messageId: 213,
      direction: "in",
      kind: "unsupported",
      body: "[Unsupported message: unsupported] Meta #131051",
      sentAt: baseTs - 10_000,
      delivery: null,
      events: [],
    },
    {
      messageId: 212,
      direction: "in",
      kind: "order",
      body: ar
        ? "طلب تجهيز حاوية مستلزمات شحن\nCONT-40HC × 2 1850 USD\nCUSTOMS-CLR × 1 420 USD"
        : "Container freight supply order\nCONT-40HC × 2 1850 USD\nCUSTOMS-CLR × 1 420 USD",
      sentAt: baseTs - 20_000,
      delivery: null,
      events: [],
    },
    {
      messageId: 211,
      direction: "in",
      kind: "button",
      body: ar ? "تأكيد استلام عرض السعر" : "Confirm Quote Received",
      sentAt: baseTs - 30_000,
      delivery: null,
      events: [],
    },
    {
      messageId: 210,
      direction: "in",
      kind: "interactive",
      body: ar
        ? "شحن بحري — حاوية 40 قدم\nميناء الإسكندرية · شاملة التخليص الجمركي"
        : "Sea Freight — 40ft Container\nAlexandria Port · Including Customs Clearance",
      sentAt: baseTs - 40_000,
      delivery: null,
      events: [],
    },
    {
      messageId: 209,
      direction: "in",
      kind: "reaction",
      body: "[removed]",
      sentAt: baseTs - 50_000,
      delivery: null,
      events: [],
    },
    {
      messageId: 208,
      direction: "in",
      kind: "reaction",
      body: "✅",
      sentAt: baseTs - 55_000,
      delivery: null,
      events: [],
    },
    {
      messageId: 207,
      direction: "in",
      kind: "contacts",
      body: ar
        ? "م. شريف محمود — مخلص جمركي\n+201005554321\nsherif.customs@delta-trade.eg"
        : "Eng. Sherif Mahmoud — Customs Broker\n+201005554321\nsherif.customs@delta-trade.eg",
      sentAt: baseTs - 65_000,
      delivery: null,
      events: [],
    },
    {
      messageId: 206,
      direction: "in",
      kind: "location",
      body: ar
        ? "ميناء الإسكندرية — البوابة 10\nشارع المكس، الإسكندرية\n31.1912,29.8726"
        : "Alexandria Port — Gate 10\nEl-Mex Rd, Alexandria\n31.1912,29.8726",
      sentAt: baseTs - 75_000,
      delivery: null,
      events: [],
    },
    {
      messageId: 205,
      direction: "in",
      kind: "sticker",
      body: ar ? "ملصق شحن سريع" : "Express Cargo Sticker",
      sentAt: baseTs - 85_000,
      delivery: null,
      events: [],
    },
    {
      messageId: 204,
      direction: "in",
      kind: "video",
      body: ar ? "فيديو فحص ختم الحاوية (MP4)" : "Container Seal Inspection Video (MP4)",
      sentAt: baseTs - 95_000,
      delivery: null,
      events: [],
    },
    {
      messageId: 203,
      direction: "in",
      kind: "document",
      body: "Packing_List_NL20260049.xlsx",
      sentAt: baseTs - 105_000,
      delivery: null,
      events: [],
    },
    {
      messageId: 202,
      direction: "in",
      kind: "audio",
      body: "Port_Gate_Instructions.mp3",
      sentAt: baseTs - 115_000,
      delivery: null,
      events: [],
    },
    {
      messageId: 201,
      direction: "in",
      kind: "image",
      body: ar ? "صورة بوليصة الشحن — الإسكندرية" : "Bill of Lading Photo — Alexandria",
      sentAt: baseTs - 125_000,
      delivery: null,
      events: [],
    },
  ]
}
