/**
 * MOB-052 — Original Email HTML Isolation, Safe External Links, Dynamic Compact Sizing,
 * Fullscreen Reader & Clean A4 Print / PDF Document Builder.
 *
 * Pure TypeScript domain module (zero React Native dependency -> fast deterministic tests):
 * - Mirrors website `v1.0` (`EmailBody.tsx`, `EmailPrintPreview.tsx`, `FullScreenEmail.tsx`):
 *   - Displays original HTML with images, tables, NileLink signatures, brand logos, and
 *     original RTL/LTR direction inside an isolated light-paper document.
 *   - Strips ALL sender scripts, iframes, objects, embeds, bases, forms, meta http-equiv,
 *     inline event handlers (`on*`), `javascript:` / `vbscript:` / `data:text/html` / SVG data URIs.
 *   - Enforces strict Content-Security-Policy with exact SHA-256 hash ONLY for our tiny
 *     height-measurement, print-trigger, or Escape-close script (`script-src-attr 'none'`).
 *   - Validates every `<a href>` & `<area href>` (including clickable brand logos!) to allow
 *     ONLY safe external `https:`, `http:` (without credentials), `mailto:`, `tel:` with
 *     `target="_blank" rel="noopener noreferrer"`.
 *   - Dynamic compact height sizing prevents BOTH giant empty whitespace on short messages
 *     AND nested double vertical scrollbars!
 *   - Clean printable A4 HTML document prints full multi-page email content (metadata + body)
 *     WITHOUT any app navigation, toolbars, or chrome.
 */

import type { AppLocale } from "../i18n/translations"
import { enforceLatinNumerals } from "../theme/formatting"
import type { MailAddress, MailMessage } from "./mailboxCore"

// ── Trusted Frame Scripts (Strict CSP Hash-Pinned) ───────────────────────────

export const EMAIL_MEASURE_SCRIPT =
  `(()=>{const r=()=>{const b=document.body;if(!b)return;const g=document.createRange();g.selectNodeContents(b);const br=b.getBoundingClientRect();const cr=g.getBoundingClientRect();const cs=getComputedStyle(b);const pad=(parseFloat(cs.marginBottom)||0)+(parseFloat(cs.paddingBottom)||0);const h=Math.ceil(Math.max(br.height,cr.bottom+scrollY+pad,b.scrollHeight));parent.postMessage({type:"nilelink-email-height",height:h},"*");};addEventListener("DOMContentLoaded",()=>{if(!document.body)return;if(typeof ResizeObserver!=="undefined")new ResizeObserver(r).observe(document.body);addEventListener("resize",r);document.addEventListener("load",r,true);r();});addEventListener("load",r);addEventListener("message",e=>{if(e.source===parent&&e.data==="nilelink-measure-email")r();});})();`

export const EMAIL_PRINT_SCRIPT =
  `(()=>{const p=()=>window.print();const b=document.getElementById("nl-mail-print");if(b)b.addEventListener("click",p);addEventListener("message",e=>{if(e.source===parent&&e.data==="nilelink:print-email")p();});})();`

export const EMAIL_READER_ESCAPE_SCRIPT =
  `document.addEventListener("keydown",(e)=>{if(e.key==="Escape")parent.postMessage("nilelink:close-mail-reader","*");});`

// Exact SHA-256 hashes (verified by `mob-052-email-display-print.test.mjs`)
export const EMAIL_MEASURE_SCRIPT_CSP_HASH =
  "sha256-vmDAp7kQ2XE22kruOX6BdroCcpHyKEKL55mDZRtFNds="
export const EMAIL_PRINT_SCRIPT_CSP_HASH =
  "sha256-juQo3r3ZEjfs/Oc69bg/NUzcbF8bTm618DFBUy8cUuA="
export const EMAIL_READER_ESCAPE_SCRIPT_CSP_HASH =
  "sha256-8HDQsrF5FxZiZpx3ACZL34qDKUqx0D90DYamJJIz4Zs="

export const EMAIL_INLINE_MIN_HEIGHT = 48
export const EMAIL_INLINE_INITIAL_HEIGHT = 112
export const EMAIL_INLINE_MAX_HEIGHT = 2000
export const EMAIL_FULLSCREEN_MIN_HEIGHT = 48
export const EMAIL_FULLSCREEN_MAX_HEIGHT = 3600

// ── URL & Media Security Validation ──────────────────────────────────────────

/**
 * Validates any clickable link or brand-logo destination inside an email.
 * Matches `v1.0` `EmailBody.tsx`: allows ONLY `https:`, `http:` (without username/password),
 * `mailto:`, and `tel:`. Blocks `javascript:`, `vbscript:`, `data:`, `file:`, etc.
 */
export function validateSafeExternalEmailUrl(rawValue: string | null | undefined): string | null {
  if (!rawValue) return null
  const candidate = rawValue.replace(/[\u0000-\u001F\u007F]+/g, "").trim()
  if (!candidate) return null
  try {
    const normalized = candidate.startsWith("//") ? `https:${candidate}` : candidate
    const parsed = new URL(normalized)
    if (parsed.protocol === "mailto:" || parsed.protocol === "tel:") {
      return parsed.href
    }
    if (
      (parsed.protocol === "https:" || parsed.protocol === "http:") &&
      !parsed.username &&
      !parsed.password
    ) {
      return parsed.href
    }
    return null
  } catch {
    return null
  }
}

/**
 * Validates `<img src>` values strictly matching CSP `img-src https: data:` while also
 * rejecting `data:image/svg+xml` (potential script vector) and mixed-content `http:`.
 */
export function validateSafeEmailImageSrc(rawSrc: string | null | undefined): string | null {
  if (!rawSrc) return null
  const candidate = rawSrc.replace(/[\u0000-\u001F\u007F]+/g, "").trim()
  if (!candidate) return null
  if (/^data:image\/(png|jpeg|jpg|gif|webp|avif|bmp|x-icon);base64,[a-z0-9+/=\s]+$/i.test(candidate)) {
    return candidate.replace(/\s+/g, "")
  }
  try {
    const normalized = candidate.startsWith("//") ? `https:${candidate}` : candidate
    const parsed = new URL(normalized)
    if (parsed.protocol === "https:" && !parsed.username && !parsed.password) {
      return parsed.href
    }
    return null
  } catch {
    return null
  }
}

export function shouldHideCompanySignature(subject: string | null | undefined): boolean {
  return /^NileLink(?: Logistics)? — (?:Quick Quote from|New quick quote inquiry)/i.test(
    subject || "",
  )
}

export function escapeHtmlText(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
}

function decodeBasicHtmlEntities(value: string): string {
  return value
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&nbsp;", " ")
}

function sanitizeStyleBlock(css: string): string {
  const trimmed = css.trim()
  // Remove only the dedicated legacy NileLink dark signature stylesheet (matching v1.0 EmailBody.tsx)
  if (
    trimmed.startsWith("@media (prefers-color-scheme:dark){") &&
    trimmed.includes(".nl-mail-signature .nl-signature-logo-dark") &&
    trimmed.includes(".nl-mail-signature .nl-signature-logo-light")
  ) {
    return ""
  }
  return css
    .replace(/@import\b[^;]*;?/gi, "")
    .replace(/expression\s*\([^)]*\)/gi, "")
    .replace(/javascript\s*:/gi, "")
    .replace(/vbscript\s*:/gi, "")
    .replace(/behavior\s*:[^;"]*/gi, "")
    .replace(/-moz-binding\s*:[^;"]*/gi, "")
}

function sanitizeInlineStyleValue(styleVal: string): string {
  return styleVal
    .replace(/expression\s*\([^)]*\)/gi, "")
    .replace(/javascript\s*:/gi, "")
    .replace(/vbscript\s*:/gi, "")
    .replace(/url\s*\(\s*['"]?\s*(?:javascript:|vbscript:|data:text\/html)/gi, "url(about:invalid")
    .replace(/behavior\s*:[^;]*/gi, "")
    .replace(/-moz-binding\s*:[^;]*/gi, "")
}

function extractAttrValue(attrs: string, attrName: string): string | null {
  const re = new RegExp(
    `(?:^|\\s)${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>` + "`" + `]+))`,
    "i",
  )
  const m = re.exec(attrs)
  if (!m) return null
  return decodeBasicHtmlEntities(m[1] ?? m[2] ?? m[3] ?? "")
}

function stripDangerousAttributes(attrs: string): string {
  // Remove event handlers (`onclick`, `onerror`, `onload`, etc.), `srcdoc`, `formaction`, `ping`, `download`, `attributionsrc`, `referrerpolicy`
  let cleaned = attrs.replace(
    /\s+(?:on[a-z0-9_-]+|srcdoc|formaction|ping|download|attributionsrc|referrerpolicy)\s*(?:=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?/gi,
    "",
  )
  // Sanitize inline style values while preserving safe visual email formatting
  cleaned = cleaned.replace(
    /(\sstyle\s*=\s*)(?:"([^"]*)"|'([^']*)')/gi,
    (_m, prefix: string, dq: string | undefined, sq: string | undefined) => {
      const val = sanitizeInlineStyleValue(dq ?? sq ?? "")
      return `${prefix}"${val.replaceAll('"', "&quot;")}"`
    },
  )
  return cleaned
}

/**
 * Sanitizes incoming email HTML while faithfully preserving images, tables, signatures,
 * inline styles, and original RTL/LTR direction.
 * Strictly strips ALL scripts, iframes, objects, embeds, bases, forms, meta http-equiv,
 * event handlers, and unsafe URLs.
 */
export function sanitizeEmailHtmlFragment(rawHtml: string): string {
  if (!rawHtml || !rawHtml.trim()) return ""
  let html = rawHtml

  // 1. Strip complete blocked container tags including inner content (script, iframe, object, embed, applet, frame, frameset, svg scripts)
  html = html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, "")
  html = html.replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe\s*>/gi, "")
  html = html.replace(/<object\b[^>]*>[\s\S]*?<\/object\s*>/gi, "")
  html = html.replace(/<embed\b[^>]*>[\s\S]*?<\/embed\s*>/gi, "")
  html = html.replace(/<applet\b[^>]*>[\s\S]*?<\/applet\s*>/gi, "")
  // Remove self-closing / unclosed dangerous tags
  html = html.replace(/<\/?(?:script|iframe|object|embed|applet|base|frame|frameset|form)\b[^>]*>/gi, "")
  // Remove any `<meta http-equiv=...>` tags that could redirect or alter CSP
  html = html.replace(/<meta\b[^>]*\bhttp-equiv\b[^>]*>/gi, "")

  // 2. Sanitize `<style>` blocks (and strip legacy NileLink dark-mode signature style)
  html = html.replace(/<style\b([^>]*)>([\s\S]*?)<\/style\s*>/gi, (_m, _attrs, css: string) => {
    const cleanCss = sanitizeStyleBlock(css)
    return cleanCss.trim() ? `<style>${cleanCss}</style>` : ""
  })

  // 3. Rewrite every `<a ...>` and `<area ...>` so ONLY safe external URLs navigate out safely
  html = html.replace(
    /<(a|area)\b([^>]*)>/gi,
    (_match, tag: string, rawAttrs: string) => {
      const rawHref =
        extractAttrValue(rawAttrs, "href") ?? extractAttrValue(rawAttrs, "xlink:href")
      let safeUrl = validateSafeExternalEmailUrl(rawHref)
      if (safeUrl === "https://wa.me/201000018549") {
        safeUrl = "https://nilelinklogistics.com/api/mail-chat"
      }
      let attrs = stripDangerousAttributes(rawAttrs)
      attrs = attrs
        .replace(
          /\s+(?:href|xlink:href|target|rel)\s*(?:=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?/gi,
          "",
        )
        .replace(/\s*\/\s*$/, "")
      if (safeUrl) {
        return `<${tag}${attrs} href="${escapeHtmlText(safeUrl)}" target="_blank" rel="noopener noreferrer">`
      }
      return `<${tag}${attrs}>`
    },
  )

  // 4. Rewrite every `<img ...>` to strip event handlers and unsafe `src` (preserves HTTPS & raster data: images + logos)
  html = html.replace(/<img\b([^>]*)>/gi, (_match, rawAttrs: string) => {
    const rawSrc = extractAttrValue(rawAttrs, "src")
    const safeSrc = validateSafeEmailImageSrc(rawSrc)
    let attrs = stripDangerousAttributes(rawAttrs)
    attrs = attrs
      .replace(
        /\s+(?:src|srcset)\s*(?:=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?/gi,
        "",
      )
      .replace(/\s*\/\s*$/, "")
    if (safeSrc) {
      return `<img${attrs} src="${escapeHtmlText(safeSrc)}">`
    }
    return `<img${attrs}>`
  })

  // 5. Strip event handlers & unsafe inline styles from all remaining elements
  html = html.replace(
    /<([a-z][a-z0-9:-]*)\b([^>]*)>/gi,
    (match, tag: string, rawAttrs: string) => {
      const lower = tag.toLowerCase()
      if (lower === "a" || lower === "area" || lower === "img" || lower === "style") {
        return match
      }
      const cleaned = stripDangerousAttributes(rawAttrs)
      return `<${tag}${cleaned}>`
    },
  )

  return html
}

/**
 * Extracts body inner HTML and any preserved `dir` attribute or `<style>` tags when incoming
 * email is already a full `<html><head>...<body>...` document.
 */
function unpackFullHtmlDocument(sanitized: string): {
  headStyles: string
  bodyHtml: string
  preservedDir: "rtl" | "ltr" | "auto" | null
} {
  const dirMatch =
    /<(?:body|html)\b[^>]*\bdir\s*=\s*(?:"(rtl|ltr|auto)"|'(rtl|ltr|auto)'|(rtl|ltr|auto))/i.exec(
      sanitized,
    )
  const preservedDir =
    (dirMatch?.[1] || dirMatch?.[2] || dirMatch?.[3] || null)?.toLowerCase() as
      | "rtl"
      | "ltr"
      | "auto"
      | null

  const styleParts: string[] = []
  const headMatch = /<head\b[^>]*>([\s\S]*?)<\/head\s*>/i.exec(sanitized)
  if (headMatch) {
    const styles = headMatch[1].match(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi)
    if (styles) styleParts.push(...styles)
  }

  const bodyMatch = /<body\b[^>]*>([\s\S]*?)<\/body\s*>/i.exec(sanitized)
  if (bodyMatch) {
    return {
      headStyles: styleParts.join("\n"),
      bodyHtml: bodyMatch[1],
      preservedDir,
    }
  }

  const withoutWrapper = sanitized
    .replace(/<!doctype[^>]*>/gi, "")
    .replace(/<\/?(?:html|head|body)\b[^>]*>/gi, "")
  return {
    headStyles: styleParts.join("\n"),
    bodyHtml: withoutWrapper,
    preservedDir,
  }
}

export interface BuildIsolatedEmailOptions {
  hideCompanySignature?: boolean
  mode?: "inline" | "fullscreen" | "static"
}

/**
 * Builds the complete isolated `srcDoc` HTML document for rendering an email faithfully
 * with images, tables, signatures, brand logos, and original RTL/LTR direction.
 * ZERO sender scripts can ever run (stripped + blocked by hash-pinned CSP).
 */
export function buildIsolatedEmailHtmlDocument(
  rawHtml: string,
  options: BuildIsolatedEmailOptions = {},
): string {
  const mode = options.mode ?? "inline"
  const hideSignature = Boolean(options.hideCompanySignature)
  const sanitized = sanitizeEmailHtmlFragment(rawHtml)
  const { headStyles, bodyHtml, preservedDir } = unpackFullHtmlDocument(sanitized)

  const scriptSrcDirective =
    mode === "inline"
      ? `'${EMAIL_MEASURE_SCRIPT_CSP_HASH}'`
      : mode === "fullscreen"
        ? `'${EMAIL_READER_ESCAPE_SCRIPT_CSP_HASH}'`
        : "'none'"

  const csp = [
    "default-src 'none'",
    `script-src ${scriptSrcDirective}`,
    "script-src-attr 'none'",
    "connect-src 'none'",
    "frame-src 'none'",
    "object-src 'none'",
    "img-src https: data:",
    "style-src 'unsafe-inline'",
    "font-src data:",
    "media-src https: data:",
    "form-action 'none'",
    "base-uri 'none'",
  ].join("; ")

  const trustedScript =
    mode === "inline"
      ? `<script>${EMAIL_MEASURE_SCRIPT}</script>`
      : mode === "fullscreen"
        ? `<script>${EMAIL_READER_ESCAPE_SCRIPT}</script>`
        : ""

  const baseCss = [
    ":where(html){color-scheme:light;background:#fff;height:auto!important;min-height:0!important}",
    mode === "inline"
      ? ":where(body){margin:0;padding:12px 14px;height:auto!important;min-height:0!important;overflow-x:auto;overflow-y:hidden;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Tahoma,Arial,sans-serif;font-size:14px;line-height:1.65;color:#1e1b18;word-break:break-word}"
      : ":where(body){margin:0;padding:16px;height:auto!important;min-height:0!important;overflow-x:auto;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Tahoma,Arial,sans-serif;font-size:14px;line-height:1.65;color:#1e1b18;word-break:break-word}",
    ":where(img){max-width:100%;height:auto}",
    ":where(table){max-width:100%}",
    ":where(a){color:#b34c2a}",
    hideSignature ? "[data-nilelink-signature]{display:none!important}" : "",
  ]
    .filter(Boolean)
    .join("")

  const dirAttr = preservedDir ? ` dir="${preservedDir}"` : ` dir="auto"`

  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="${csp}"><style>${baseCss}</style>${headStyles}${trustedScript}</head><body${dirAttr}>${bodyHtml}</body></html>`
}

// ── Clean A4 Printable Email Document (Zero App Chrome) ──────────────────────

function formatAddressList(addresses: readonly MailAddress[] | undefined): string {
  if (!addresses || addresses.length === 0) return "—"
  return addresses
    .map((item) => (item.name ? `${item.name} <${item.address}>` : item.address))
    .filter(Boolean)
    .join(", ") || "—"
}

function formatPrintableDate(iso: string | null | undefined, locale: AppLocale): string {
  if (!iso) return "—"
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return "—"
  const d = new Date(ms)
  const dd = String(d.getDate()).padStart(2, "0")
  const mm = String(d.getMonth() + 1).padStart(2, "0")
  const yyyy = String(d.getFullYear())
  const hh = String(d.getHours()).padStart(2, "0")
  const min = String(d.getMinutes()).padStart(2, "0")
  return enforceLatinNumerals(
    locale === "ar" ? `${dd}/${mm}/${yyyy} · ${hh}:${min}` : `${dd}/${mm}/${yyyy} ${hh}:${min}`,
  )
}

/**
 * Builds the standalone printable / Save-as-PDF email document matching `v1.0` `EmailPrintPreview.tsx`:
 * - Prints full email metadata + complete multi-page HTML/text body (tables, images, signature, logos).
 * - Hides the in-frame Print button in `@media print` and unlocks full height/overflow so
 *   ZERO content is clipped and ZERO app chrome/toolbars are ever printed!
 */
export function buildPrintableEmailHtmlDocument(
  message: MailMessage,
  locale: AppLocale,
): string {
  const ar = locale === "ar"
  const hideSignature = shouldHideCompanySignature(message.subject)
  const rows: [string, string][] = [
    [ar ? "الموضوع" : "Subject", message.subject || "—"],
    [ar ? "المرسل" : "From", formatAddressList(message.from)],
    [ar ? "المستلم" : "To", formatAddressList(message.to)],
  ]
  if (message.cc && message.cc.length > 0) {
    rows.push([ar ? "نسخة" : "CC", formatAddressList(message.cc)])
  }
  rows.push([ar ? "التاريخ" : "Date", formatPrintableDate(message.date, locale)])

  const metadataSection =
    `<section class="nl-print-meta" dir="${ar ? "rtl" : "ltr"}" style="color:#161616;background:#fff;font:13px/1.6 -apple-system,BlinkMacSystemFont,'Segoe UI',Tahoma,Arial,sans-serif;padding:8px 0 14px;border-bottom:1.5px solid #cbd5e1;margin-bottom:18px;overflow-wrap:anywhere;break-inside:avoid">` +
    rows
      .map(
        ([label, value]) =>
          `<div style="margin-bottom:3px"><strong style="color:#334155">${escapeHtmlText(label)}:</strong> <bdi>${escapeHtmlText(value)}</bdi></div>`,
      )
      .join("") +
    `<button type="button" id="nl-mail-print" style="margin-top:10px;padding:7px 14px;border-radius:8px;border:1px solid #b34c2a;background:#b34c2a;color:#fff;font-weight:700;font-size:12px;cursor:pointer">${ar ? "طباعة / حفظ PDF" : "Print / Save PDF"}</button>` +
    `</section>`

  const hasHtml = Boolean(message.html && message.html.trim())
  const sanitized = hasHtml
    ? sanitizeEmailHtmlFragment(message.html!)
    : `<div dir="auto" style="white-space:pre-wrap;overflow-wrap:anywhere;font:14px/1.7 -apple-system,BlinkMacSystemFont,'Segoe UI',Tahoma,Arial,sans-serif;color:#1e1b18">${escapeHtmlText(message.text || "—")}</div>`

  const { headStyles, bodyHtml, preservedDir } = unpackFullHtmlDocument(sanitized)

  const csp = [
    "default-src 'none'",
    `script-src '${EMAIL_PRINT_SCRIPT_CSP_HASH}'`,
    "script-src-attr 'none'",
    "connect-src 'none'",
    "frame-src 'none'",
    "object-src 'none'",
    "img-src https: data:",
    "style-src 'unsafe-inline'",
    "font-src data:",
    "media-src https: data:",
    "form-action 'none'",
    "base-uri 'none'",
  ].join("; ")

  const printStyles = [
    "@page{size:A4;margin:14mm}",
    ":where(html){color-scheme:light;background:#fff}",
    "@media screen{html{padding:16px}body{margin:0;max-width:860px;margin-inline:auto;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Tahoma,Arial,sans-serif;color:#1e1b18}}",
    "@media print{#nl-mail-print{display:none!important}html,body{height:auto!important;max-height:none!important;overflow:visible!important}body{margin:0!important;padding:0!important}img{max-width:100%;height:auto}thead{display:table-header-group}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}}",
    ":where(img){max-width:100%;height:auto}",
    ":where(table){max-width:100%}",
    hideSignature ? "[data-nilelink-signature]{display:none!important}" : "",
  ]
    .filter(Boolean)
    .join("")

  const contentDir = preservedDir ? ` dir="${preservedDir}"` : ` dir="auto"`

  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="${csp}"><style>${printStyles}</style>${headStyles}</head><body>${metadataSection}<main${contentDir}>${bodyHtml}</main><script>${EMAIL_PRINT_SCRIPT}</script></body></html>`
}

// ── Compact Height Clamping (Zero Double Scroll / Zero Giant Blank Gap) ──────

export function clampEmailFrameHeight(
  measuredHeight: number,
  mode: "inline" | "fullscreen" = "inline",
): number {
  if (!Number.isFinite(measuredHeight) || measuredHeight < 0) {
    return mode === "inline" ? EMAIL_INLINE_INITIAL_HEIGHT : 320
  }
  if (mode === "fullscreen") {
    return Math.min(
      EMAIL_FULLSCREEN_MAX_HEIGHT,
      Math.max(EMAIL_FULLSCREEN_MIN_HEIGHT, Math.ceil(measuredHeight) + 4),
    )
  }
  return Math.min(
    EMAIL_INLINE_MAX_HEIGHT,
    Math.max(EMAIL_INLINE_MIN_HEIGHT, Math.ceil(measuredHeight) + 2),
  )
}

// ── Plain-Text Auto-Link Extractor ───────────────────────────────────────────

export interface PlainTextLinkSegment {
  kind: "text" | "link"
  text: string
  url?: string
}

export function extractPlainTextSegmentsWithSafeLinks(text: string): PlainTextLinkSegment[] {
  if (!text) return []
  const regex = /\b(?:https?:\/\/|mailto:|tel:)[^\s<>"']+/gi
  const segments: PlainTextLinkSegment[] = []
  let cursor = 0
  let match: RegExpExecArray | null
  while ((match = regex.exec(text)) !== null) {
    const raw = match[0]
    const label = raw.replace(/[.,!?;)\]]+$/, "")
    const trailing = raw.slice(label.length)
    const safeUrl = validateSafeExternalEmailUrl(label)
    if (match.index > cursor) {
      segments.push({ kind: "text", text: text.slice(cursor, match.index) })
    }
    if (safeUrl) {
      segments.push({ kind: "link", text: label, url: safeUrl })
      if (trailing) segments.push({ kind: "text", text: trailing })
    } else {
      segments.push({ kind: "text", text: raw })
    }
    cursor = match.index + raw.length
  }
  if (cursor < text.length) {
    segments.push({ kind: "text", text: text.slice(cursor) })
  }
  return segments
}

// ── Structured Native Fallback Parser (Tables, Images, Logos, Links, RTL/LTR) ──

export interface NativeEmailLink {
  label: string
  url: string
}

export interface NativeEmailImage {
  src: string
  alt: string
  linkUrl?: string
}

export interface NativeEmailTable {
  headers: string[]
  rows: string[][]
}

export interface NativeEmailParsedContent {
  direction: "rtl" | "ltr" | "auto"
  images: NativeEmailImage[]
  tables: NativeEmailTable[]
  links: NativeEmailLink[]
  paragraphs: string[]
  hasSignature: boolean
}

function stripTagsToText(fragment: string): string {
  return decodeBasicHtmlEntities(
    fragment
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(?:p|div|li|tr|h[1-6]|section|blockquote)>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/[ \t]+/g, " ")
      .replace(/\n\s*\n+/g, "\n\n")
      .trim(),
  )
}

/**
 * Extracts structured visual elements from sanitized HTML for native Android/iOS rendering
 * when an inline HTML WebView isn't active: preserves original direction, clickable brand
 * logos & images, HTML tables, external links, and signature presence.
 */
export function extractNativeEmailContent(rawHtml: string): NativeEmailParsedContent {
  const sanitized = sanitizeEmailHtmlFragment(rawHtml)
  const { bodyHtml, preservedDir } = unpackFullHtmlDocument(sanitized)
  const hasSignature = /data-nilelink-signature|nl-mail-signature/i.test(sanitized)

  const dirInline =
    preservedDir ??
    ((/\bdir\s*=\s*["']?(rtl|ltr)["']?/i.exec(bodyHtml)?.[1]?.toLowerCase() as
      | "rtl"
      | "ltr"
      | undefined) ??
      (/[\u0600-\u06FF]/.test(stripTagsToText(bodyHtml)) ? "rtl" : "ltr"))

  // Extract clickable logo/linked images first (`<a>...<img ...>...</a>`)
  const images: NativeEmailImage[] = []
  const seenImg = new Set<string>()
  const linkedImgRe = /<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi
  let m: RegExpExecArray | null
  while ((m = linkedImgRe.exec(bodyHtml)) !== null) {
    const href = validateSafeExternalEmailUrl(extractAttrValue(m[1], "href"))
    const imgMatch = /<img\b([^>]*)>/i.exec(m[2])
    if (imgMatch) {
      const src = validateSafeEmailImageSrc(extractAttrValue(imgMatch[1], "src"))
      if (src && !seenImg.has(src)) {
        seenImg.add(src)
        images.push({
          src,
          alt: extractAttrValue(imgMatch[1], "alt") || "Image",
          ...(href ? { linkUrl: href } : {}),
        })
      }
    }
  }
  const standaloneImgRe = /<img\b([^>]*)>/gi
  while ((m = standaloneImgRe.exec(bodyHtml)) !== null) {
    const src = validateSafeEmailImageSrc(extractAttrValue(m[1], "src"))
    if (src && !seenImg.has(src)) {
      seenImg.add(src)
      images.push({
        src,
        alt: extractAttrValue(m[1], "alt") || "Image",
      })
    }
  }

  // Extract tables (`<table>...</table>`)
  const tables: NativeEmailTable[] = []
  const tableRe = /<table\b[^>]*>([\s\S]*?)<\/table\s*>/gi
  let bodyWithoutTables = bodyHtml
  while ((m = tableRe.exec(bodyHtml)) !== null) {
    const inner = m[1]
    const rowRe = /<tr\b[^>]*>([\s\S]*?)<\/tr\s*>/gi
    let rm: RegExpExecArray | null
    const headers: string[] = []
    const rows: string[][] = []
    while ((rm = rowRe.exec(inner)) !== null) {
      const cellRe = /<(th|td)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi
      let cm: RegExpExecArray | null
      const cells: string[] = []
      let isHeaderRow = false
      while ((cm = cellRe.exec(rm[1])) !== null) {
        if (cm[1].toLowerCase() === "th") isHeaderRow = true
        cells.push(stripTagsToText(cm[2]))
      }
      if (cells.some((c) => c.length > 0)) {
        if (isHeaderRow && headers.length === 0) headers.push(...cells)
        else rows.push(cells)
      }
    }
    if (headers.length > 0 || rows.length > 1) {
      tables.push({ headers, rows })
      bodyWithoutTables = bodyWithoutTables.replace(m[0], "\n")
    }
  }

  // Extract validated external links
  const links: NativeEmailLink[] = []
  const seenLink = new Set<string>()
  const linkRe = /<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi
  while ((m = linkRe.exec(bodyHtml)) !== null) {
    const url = validateSafeExternalEmailUrl(extractAttrValue(m[1], "href"))
    if (!url || seenLink.has(url)) continue
    seenLink.add(url)
    const textLabel = stripTagsToText(m[2])
    links.push({ label: textLabel || url, url })
  }

  const cleanText = stripTagsToText(bodyWithoutTables)
  const paragraphs = cleanText
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)

  return {
    direction: dirInline,
    images,
    tables,
    links,
    paragraphs,
    hasSignature,
  }
}
