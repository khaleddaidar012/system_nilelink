/**
 * MOB-052 — Original Email HTML Rendering, Safe External Links/Logos, Compact Sizing,
 * Fullscreen Reader & Clean A4 Print / PDF Export Tests.
 */

import test from "node:test"
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

import {
  buildIsolatedEmailHtmlDocument,
  buildPrintableEmailHtmlDocument,
  clampEmailFrameHeight,
  EMAIL_INLINE_INITIAL_HEIGHT,
  EMAIL_MEASURE_SCRIPT,
  EMAIL_MEASURE_SCRIPT_CSP_HASH,
  EMAIL_PRINT_SCRIPT,
  EMAIL_PRINT_SCRIPT_CSP_HASH,
  EMAIL_READER_ESCAPE_SCRIPT,
  EMAIL_READER_ESCAPE_SCRIPT_CSP_HASH,
  extractNativeEmailContent,
  extractPlainTextSegmentsWithSafeLinks,
  sanitizeEmailHtmlFragment,
  shouldHideCompanySignature,
  validateSafeEmailImageSrc,
  validateSafeExternalEmailUrl,
} from "../src/staff/mailboxEmailRenderCore.ts"
import { createIsolatedWebPreviewMailboxBundle } from "../src/staff/mailboxCore.ts"
import { NileLinkHttpClient } from "../src/services/apiClientCore.ts"
import { MOBILE_API_CONTRACT_CATALOG } from "../src/services/apiContract.ts"

const mobileRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

function sha256Csp(source) {
  return "sha256-" + createHash("sha256").update(source, "utf8").digest("base64")
}

test("MOB-052 AC #1: compact height clamping & CSS prevent double outer scroll and giant whitespace on short messages", () => {
  // Exact cryptographic CSP hashes guarantee browser runs ONLY our trusted scripts
  assert.equal(sha256Csp(EMAIL_MEASURE_SCRIPT), EMAIL_MEASURE_SCRIPT_CSP_HASH)
  assert.equal(sha256Csp(EMAIL_PRINT_SCRIPT), EMAIL_PRINT_SCRIPT_CSP_HASH)
  assert.equal(sha256Csp(EMAIL_READER_ESCAPE_SCRIPT), EMAIL_READER_ESCAPE_SCRIPT_CSP_HASH)

  // Compact initial height (never 420px blank void!) & tight short-message clamping
  assert.ok(EMAIL_INLINE_INITIAL_HEIGHT <= 140)
  assert.equal(clampEmailFrameHeight(22, "inline"), 48)
  assert.equal(clampEmailFrameHeight(68, "inline"), 70)
  assert.equal(clampEmailFrameHeight(480, "inline"), 482)
  assert.equal(clampEmailFrameHeight(99999, "inline"), 2000)

  const shortHtml = `<div dir="rtl">تم استلام رقم ACID بنجاح.</div>`
  const doc = buildIsolatedEmailHtmlDocument(shortHtml, { mode: "inline" })
  assert.match(doc, /height:auto!important;min-height:0!important/)
  assert.match(doc, /overflow-y:hidden/)
  assert.match(doc, new RegExp(EMAIL_MEASURE_SCRIPT_CSP_HASH.replace(/[+/=]/g, "\\$&")))
  assert.match(doc, /dir="rtl"/)
})

test("MOB-052 AC #2: strips ALL sender scripts/XSS while preserving images, tables, signatures, logos & safe external links", () => {
  const maliciousEmail = `
    <html dir="rtl">
      <head>
        <base href="https://evil.example/">
        <meta http-equiv="refresh" content="0;url=https://evil.example/phish">
        <script>window.pwned = true; alert("xss");</script>
      </head>
      <body onload="stealCookies()">
        <a href="https://nilelinklogistics.com" onclick="evil()" download="x.exe">
          <img src="https://nilelinklogistics.com/brand/nilelink/logo-dark.png" alt="NileLink Logo" onerror="alert(2)">
        </a>
        <a href="javascript:alert(3)">Bad JS Link</a>
        <a href="https://user:pass@phish.example/login">Creds Phish</a>
        <a href="https://wa.me/201000018549">Legacy WA</a>
        <img src="data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+PC9zdmc+">
        <iframe src="https://evil.example/frame"></iframe>
        <object data="https://evil.example/obj"></object>
        <embed src="https://evil.example/emb">
        <table style="width:100%;background:url(javascript:alert(9))">
          <thead><tr><th>Container</th><th>Status</th></tr></thead>
          <tbody><tr><td>MSKU9048214</td><td>Cleared</td></tr></tbody>
        </table>
        <div data-nilelink-signature="1">Official NileLink Signature</div>
      </body>
    </html>
  `

  const sanitized = sanitizeEmailHtmlFragment(maliciousEmail)
  assert.doesNotMatch(sanitized, /<script/i)
  assert.doesNotMatch(sanitized, /<iframe/i)
  assert.doesNotMatch(sanitized, /<object/i)
  assert.doesNotMatch(sanitized, /<embed/i)
  assert.doesNotMatch(sanitized, /<base/i)
  assert.doesNotMatch(sanitized, /http-equiv/i)
  assert.doesNotMatch(sanitized, /\bon(?:load|click|error)\s*=/i)
  assert.doesNotMatch(sanitized, /javascript:/i)
  assert.doesNotMatch(sanitized, /user:pass@phish\.example/i)
  assert.doesNotMatch(sanitized, /data:image\/svg\+xml/i)
  assert.doesNotMatch(sanitized, /\bdownload=/i)

  // Preserves original HTML structure: clickable logo, table, signature, legacy WA normalization
  assert.match(
    sanitized,
    /href="https:\/\/nilelinklogistics\.com\/" target="_blank" rel="noopener noreferrer"/,
  )
  assert.match(sanitized, /https:\/\/nilelinklogistics\.com\/brand\/nilelink\/logo-dark\.png/)
  assert.match(sanitized, /href="https:\/\/nilelinklogistics\.com\/api\/mail-chat"/)
  assert.match(sanitized, /<table/i)
  assert.match(sanitized, /MSKU9048214/)
  assert.match(sanitized, /data-nilelink-signature="1"/)

  // Isolated full HTML document enforces strict CSP (script-src-attr 'none', connect-src 'none', frame-src 'none')
  const isolated = buildIsolatedEmailHtmlDocument(maliciousEmail, { mode: "inline" })
  assert.match(isolated, /Content-Security-Policy/)
  assert.match(isolated, /default-src 'none'/)
  assert.match(isolated, /script-src-attr 'none'/)
  assert.match(isolated, /connect-src 'none'/)
  assert.match(isolated, /frame-src 'none'/)
  assert.match(isolated, /form-action 'none'/)
  assert.match(isolated, /base-uri 'none'/)
  assert.match(isolated, /<body dir="rtl">/)

  // URL & Image validators
  assert.equal(validateSafeExternalEmailUrl("https://nilelinklogistics.com/ar/track"), "https://nilelinklogistics.com/ar/track")
  assert.equal(validateSafeExternalEmailUrl("mailto:ops@nilelinklogistics.com"), "mailto:ops@nilelinklogistics.com")
  assert.equal(validateSafeExternalEmailUrl("tel:+201000018549"), "tel:+201000018549")
  assert.equal(validateSafeExternalEmailUrl("javascript:alert(1)"), null)
  assert.equal(validateSafeExternalEmailUrl("https://admin:secret@evil.test"), null)
  assert.equal(validateSafeEmailImageSrc("data:image/svg+xml;base64,abc"), null)
  assert.equal(validateSafeEmailImageSrc("http://insecure.example/a.png"), null)
  assert.ok(validateSafeEmailImageSrc("https://nilelinklogistics.com/logo.png"))

  // Plain-text safe link extractor & native structured extractor
  const segments = extractPlainTextSegmentsWithSafeLinks(
    "Track at https://nilelinklogistics.com/en/track or email ops@nilelinklogistics.com via mailto:ops@nilelinklogistics.com.",
  )
  assert.equal(segments.filter((s) => s.kind === "link").length, 2)

  const nativeParsed = extractNativeEmailContent(maliciousEmail)
  assert.equal(nativeParsed.direction, "rtl")
  assert.equal(nativeParsed.images.length, 1)
  assert.equal(nativeParsed.images[0].linkUrl, "https://nilelinklogistics.com/")
  assert.equal(nativeParsed.tables.length, 1)
  assert.deepEqual(nativeParsed.tables[0].headers, ["Container", "Status"])
  assert.equal(nativeParsed.hasSignature, true)

  assert.equal(shouldHideCompanySignature("NileLink Logistics — Quick Quote from Client"), true)
  assert.equal(shouldHideCompanySignature("Bill of Lading — Alexandria Port"), false)
})

test("MOB-052 AC #3: prints complete email content & metadata without app chrome and wires fullscreen + attachments", async () => {
  const bundle = createIsolatedWebPreviewMailboxBundle("connected", "ar")
  const msg = bundle.messagesByKey["INBOX:501"]
  const printable = buildPrintableEmailHtmlDocument(msg, "ar")

  // Complete printable A4 document with metadata, full HTML table, signature & print-only unlock rules
  assert.match(printable, /@page\{size:A4;margin:14mm\}/)
  assert.match(printable, /@media print\{#nl-mail-print\{display:none!important\}html,body\{height:auto!important;max-height:none!important;overflow:visible!important\}/)
  assert.match(printable, /الموضوع:/)
  assert.match(printable, /المرسل:/)
  assert.match(printable, /المستلم:/)
  assert.match(printable, /نسخة:/)
  assert.match(printable, /MSKU9048214/)
  assert.match(printable, /data-nilelink-signature="1"/)
  assert.match(printable, new RegExp(EMAIL_PRINT_SCRIPT_CSP_HASH.replace(/[+/=]/g, "\\$&")))
  // Zero app navigation / chrome leaked into printable output
  assert.doesNotMatch(printable, /TeamBottomNav|رسالة جديدة|إعدادات الربط/)

  // Plain-text email prints cleanly escaped without executing HTML injection
  const plainPrintable = buildPrintableEmailHtmlDocument(
    {
      ...msg,
      html: undefined,
      text: "Line 1\n<script>alert(1)</script>\nLine 2",
    },
    "en",
  )
  assert.match(plainPrintable, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/)
  assert.match(plainPrintable, /white-space:pre-wrap/)

  // Authenticated attachment download URL & contract
  const client = new NileLinkHttpClient({
    baseUrl: "https://nilelinklogistics.com",
    isNativeClient: true,
    fetchImpl: async () => new Response("{}"),
  })
  assert.equal(
    client.getMailboxAttachmentUrl({ folder: "INBOX", uid: 501, uidValidity: "1001", index: 0 }),
    "https://nilelinklogistics.com/api/admin/mailbox?action=attachment&folder=INBOX&uid=501&uidValidity=1001&index=0",
  )
  assert.ok(MOBILE_API_CONTRACT_CATALOG.find((op) => op.id === "admin.mailbox.attachment"))

  // Verify screen integration of IsolatedEmailBody, FullScreenEmailModal & EmailPrintPreviewModal
  const screenSrc = await readFile(path.join(mobileRoot, "src/screens/StaffMailboxScreen.tsx"), "utf8")
  const viewerSrc = await readFile(
    path.join(mobileRoot, "src/components/staff/MailboxEmailViewerComponents.tsx"),
    "utf8",
  )
  assert.match(screenSrc, /IsolatedEmailBody/)
  assert.match(screenSrc, /FullScreenEmailModal/)
  assert.match(screenSrc, /EmailPrintPreviewModal/)
  assert.match(viewerSrc, /nilelink:print-email/)
  assert.match(viewerSrc, /nilelink:close-mail-reader/)
})
