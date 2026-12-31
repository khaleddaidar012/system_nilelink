/**
 * MOB-053 — Email Compose, Quick Reply, Full Reply, Reply All, CC, Attachments,
 * Recipient Deduplication/Self-Exclusion, Saved IMAP Ref & Stable Attempt ID Guard Tests.
 */

import test from "node:test"
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

import {
  buildMailboxSendDraft,
  buildOptimisticSentThreadMessage,
  buildPreviewAcceptedSentBody,
  buildRecipientReviewSummary,
  computeReplyAllRecipients,
  isUncertainMailboxSendError,
  MAILBOX_MAX_ATTACHMENTS,
  MAILBOX_MAX_ATTACHMENTS_TOTAL_BYTES,
  MailboxSendAttemptGuard,
  pickSavedReplySource,
  validateMailboxDraftAttachments,
} from "../src/staff/mailboxComposeCore.ts"
import { createIsolatedWebPreviewMailboxBundle } from "../src/staff/mailboxCore.ts"
import { NileLinkHttpClient } from "../src/services/apiClientCore.ts"
import { MOBILE_API_CONTRACT_CATALOG } from "../src/services/apiContract.ts"

const mobileRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

test("MOB-053 AC #1: Reply All excludes employee email, deduplicates To/CC, reviews recipients, and enforces 5 files / 5 MB attachment cap", () => {
  const msg = {
    from: [{ name: "Moaz", address: "moaz@zanaty-trade.com" }],
    replyTo: [{ name: "Moaz Reply", address: "MOAZ@zanaty-trade.com" }],
    to: [
      { name: "Operations", address: "operations@nilelinklogistics.com" },
      { name: "Partner", address: "partner@carrier.test" },
      { name: "Duplicate Moaz", address: "moaz@zanaty-trade.com" },
    ],
    cc: [
      { name: "Docs", address: "docs@zanaty-trade.com" },
      { name: "Ops Duplicate", address: "OPERATIONS@nilelinklogistics.com" },
      { name: "Partner Dup", address: "PARTNER@carrier.test" },
    ],
  }

  const resolved = computeReplyAllRecipients(msg, "operations@nilelinklogistics.com")
  assert.deepEqual(resolved.toList, ["MOAZ@zanaty-trade.com"])
  assert.deepEqual(resolved.ccList, ["partner@carrier.test", "docs@zanaty-trade.com"])
  assert.equal(resolved.to, "MOAZ@zanaty-trade.com")
  assert.equal(resolved.cc, "partner@carrier.test, docs@zanaty-trade.com")

  // Pre-send review summary cleans own email & duplicates and flags invalid addresses
  const review = buildRecipientReviewSummary({
    toInput: "moaz@zanaty-trade.com, operations@nilelinklogistics.com, moaz@zanaty-trade.com",
    ccInput: "docs@zanaty-trade.com; MOAZ@zanaty-trade.com; bad-email",
    ownEmail: "operations@nilelinklogistics.com",
    excludeOwnEmail: true,
  })
  assert.deepEqual(review.to, ["moaz@zanaty-trade.com"])
  assert.deepEqual(review.cc, ["docs@zanaty-trade.com"])
  assert.equal(review.excludedSelfCount, 1)
  assert.equal(review.deduplicatedCount, 2)
  assert.deepEqual(review.invalidAddresses, ["bad-email"])
  assert.equal(review.exceedsLimit, false)

  // Attachments: accepts valid PDF up to 5 files / 5 MiB; blocks 6th file & >5 MiB
  const tinyB64 = Buffer.from("%PDF-1.4 sample").toString("base64")
  const ok1 = validateMailboxDraftAttachments([], [
    { name: "../bad/path\nquote.pdf", contentType: "application/pdf", base64: tinyB64, sizeBytes: 1024 },
  ])
  assert.equal(ok1.ok, true)
  assert.equal(ok1.next[0].name, ".._bad_path_quote.pdf")

  const fiveFiles = Array.from({ length: MAILBOX_MAX_ATTACHMENTS }, (_, i) => ({
    name: `doc-${i}.pdf`,
    contentType: "application/pdf",
    base64: tinyB64,
    sizeBytes: 1024,
  }))
  const okFive = validateMailboxDraftAttachments([], fiveFiles)
  assert.equal(okFive.ok, true)
  const sixth = validateMailboxDraftAttachments(okFive.next, [
    { name: "extra.pdf", contentType: "application/pdf", base64: tinyB64, sizeBytes: 1024 },
  ])
  assert.deepEqual(sixth, { ok: false, code: "TOO_MANY_FILES" })

  const tooBig = validateMailboxDraftAttachments([], [
    {
      name: "huge.pdf",
      contentType: "application/pdf",
      base64: tinyB64,
      sizeBytes: MAILBOX_MAX_ATTACHMENTS_TOTAL_BYTES + 1,
    },
  ])
  assert.deepEqual(tooBig, { ok: false, code: "ATTACHMENTS_TOO_LARGE" })
})

test("MOB-053 AC #2: two consecutive replies appear immediately with body & signature while always referencing the saved IMAP message", () => {
  const bundle = createIsolatedWebPreviewMailboxBundle("connected", "ar")
  const savedInbox = {
    ...bundle.messagesByKey["INBOX:501"],
    folder: "INBOX",
    uidValidity: "1001",
    outgoing: false,
  }
  const savedSent = {
    ...bundle.messagesByKey["Sent Items:701"],
    folder: "Sent Items",
    uidValidity: "1002",
    outgoing: true,
  }
  const thread = [savedSent, savedInbox]
  const guard = new MailboxSendAttemptGuard()

  // Consecutive Reply #1
  const src1 = pickSavedReplySource(thread)
  assert.equal(src1?.folder, "INBOX")
  assert.equal(src1?.uid, 501)
  assert.equal(src1?.uidValidity, "1001")

  const req1 = guard.getOrCreateRequestId("reply-1-fp")
  assert.match(req1.requestId, UUID_RE)
  const body1 = buildPreviewAcceptedSentBody({
    text: "الرد الأول: تم استلام البوليصة.",
    includeSignature: true,
    locale: "ar",
    employeeName: bundle.status.employeeName,
    employeeEmail: bundle.status.email,
  })
  guard.markConfirmedAccepted()
  const bubble1 = buildOptimisticSentThreadMessage({
    subject: `Re: ${savedInbox.subject}`,
    fromName: bundle.status.employeeName,
    fromEmail: bundle.status.email,
    to: ["moaz@zanaty-trade.com"],
    cc: [],
    sentBody: body1,
  })
  thread.push(bubble1)

  // Immediate content + signature rendered WITHOUT refresh, and uidValidity === "0"
  assert.equal(bubble1.uidValidity, "0")
  assert.match(bubble1.text, /الرد الأول: تم استلام البوليصة/)
  assert.match(bubble1.html || "", /data-nilelink-signature="1"/)
  assert.match(bubble1.html || "", /NileLink Logistics/)

  // Consecutive Reply #2 MUST still reference saved INBOX:501 (NOT optimistic bubble1!)
  const src2 = pickSavedReplySource(thread)
  assert.equal(src2?.folder, "INBOX")
  assert.equal(src2?.uid, 501)
  assert.equal(src2?.uidValidity, "1001")

  const req2 = guard.getOrCreateRequestId("reply-2-fp")
  assert.match(req2.requestId, UUID_RE)
  assert.notEqual(req2.requestId, req1.requestId)
  const body2 = buildPreviewAcceptedSentBody({
    text: "الرد الثاني: تم حجز موعد الكشف.",
    includeSignature: true,
    locale: "ar",
    employeeName: bundle.status.employeeName,
    employeeEmail: bundle.status.email,
  })
  guard.markConfirmedAccepted()
  const bubble2 = buildOptimisticSentThreadMessage({
    subject: `Re: ${savedInbox.subject}`,
    fromName: bundle.status.employeeName,
    fromEmail: bundle.status.email,
    to: ["moaz@zanaty-trade.com"],
    cc: [],
    sentBody: body2,
  })
  thread.push(bubble2)

  assert.equal(thread.length, 4)
  assert.match(bubble2.text, /الرد الثاني: تم حجز موعد الكشف/)
  assert.match(bubble2.html || "", /data-nilelink-signature="1"/)

  // Draft builder for Reply All preserves saved ref + excludes own email
  const draft = buildMailboxSendDraft({
    mode: "reply_all",
    targetMessage: pickSavedReplySource(thread),
    ownEmail: bundle.status.email,
  })
  assert.match(draft.requestId, UUID_RE)
  assert.deepEqual(draft.reply, { folder: "INBOX", uid: 501, uidValidity: "1001" })
  assert.equal(draft.to, "moaz@zanaty-trade.com")
  assert.equal(draft.cc, "docs@zanaty-trade.com")
})

test("MOB-053 AC #3: keeps stable attempt ID on uncertain errors and sends POST /api/admin/mailbox with CC & ZERO auto-retry", async () => {
  const guard = new MailboxSendAttemptGuard()
  const fp = "quick-reply-fp-stable"
  const a1 = guard.getOrCreateRequestId(fp)
  const a2 = guard.getOrCreateRequestId(fp)
  assert.equal(a1.requestId, a2.requestId)
  assert.equal(a1.lockedUncertain, false)

  // Uncertain network/502 error locks the exact same attempt ID (NEVER mints new UUID!)
  assert.equal(isUncertainMailboxSendError("SEND_OUTCOME_UNKNOWN"), true)
  assert.equal(isUncertainMailboxSendError("REQUEST_CONFLICT"), true)
  assert.equal(isUncertainMailboxSendError("NETWORK_ERROR"), true)
  assert.equal(isUncertainMailboxSendError("INVALID_REQUEST"), false)
  assert.equal(isUncertainMailboxSendError("ATTACHMENTS_TOO_LARGE"), false)

  const lockedId = guard.markUncertain(fp)
  assert.equal(lockedId, a1.requestId)
  const a3 = guard.getOrCreateRequestId(fp)
  assert.equal(a3.requestId, a1.requestId)
  assert.equal(a3.lockedUncertain, true)

  // Live HTTP POST /api/admin/mailbox sends exact To, CC, reply ref, requestId, Origin — and ZERO auto-retry on 502!
  const calls = []
  const client = new NileLinkHttpClient({
    baseUrl: "https://nilelinklogistics.com",
    isNativeClient: true,
    fetchImpl: async (url, init) => {
      calls.push({
        url: String(url),
        method: init?.method,
        headers: init?.headers ?? {},
        body: JSON.parse(String(init?.body || "{}")),
      })
      if (calls.length === 1) {
        return new Response(
          JSON.stringify({
            success: true,
            accepted: true,
            partialDelivery: false,
            sentCopySaved: true,
            sentBody: { text: "Hello", html: "<div>Hello</div>" },
          }),
          { status: 200 },
        )
      }
      return new Response(JSON.stringify({ error: "SEND_OUTCOME_UNKNOWN" }), { status: 502 })
    },
  })

  const okRes = await client.sendMailboxEmail({
    requestId: a1.requestId,
    to: ["moaz@zanaty-trade.com"],
    cc: ["docs@zanaty-trade.com"],
    subject: "Re: Bill of Lading",
    text: "Confirmed",
    includeSignature: true,
    includePersonal: false,
    locale: "en",
    reply: { folder: "INBOX", uid: 501, uidValidity: "1001" },
    attachments: [],
  })
  assert.equal(okRes.accepted, true)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].method, "POST")
  assert.equal(calls[0].headers.origin, "https://nilelinklogistics.com")
  assert.equal(calls[0].body.action, "send")
  assert.equal(calls[0].body.requestId, a1.requestId)
  assert.deepEqual(calls[0].body.to, ["moaz@zanaty-trade.com"])
  assert.deepEqual(calls[0].body.cc, ["docs@zanaty-trade.com"])
  assert.deepEqual(calls[0].body.reply, { folder: "INBOX", uid: 501, uidValidity: "1001" })

  // Second call returns 502 -> MUST throw immediately with ZERO retries (calls.length === 2, not 3+!)
  await assert.rejects(
    () =>
      client.sendMailboxEmail({
        requestId: a1.requestId,
        to: ["moaz@zanaty-trade.com"],
        cc: ["docs@zanaty-trade.com"],
        subject: "Re: Bill of Lading",
        text: "Retry test",
        includeSignature: true,
        locale: "en",
        attachments: [],
      }),
  )
  assert.equal(calls.length, 2)

  const op = MOBILE_API_CONTRACT_CATALOG.find((item) => item.id === "admin.mailbox.send")
  assert.ok(op)
  assert.equal(op.isFinancialDecision, true)
  assert.equal(op.requiresIdempotencyKey, true)

  const screenSrc = await readFile(path.join(mobileRoot, "src/screens/StaffMailboxScreen.tsx"), "utf8")
  assert.match(screenSrc, /MailboxComposeSheet/)
  assert.match(screenSrc, /handleSendQuickReply/)
  assert.match(screenSrc, /pickSavedReplySource/)
})
