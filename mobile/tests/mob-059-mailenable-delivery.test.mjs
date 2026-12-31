import test from "node:test"
import assert from "node:assert/strict"
import {
  MAILENABLE_INTEGRATION_CONTRACT,
  createPreviewMailEnableDeliveryReport,
  createUnconnectedMailEnableReport,
  getMailEnableHopBadge,
  getMailEnableStatusBadge,
  parseMailEnableDeliveryReport,
  summarizeMailEnableDelivery,
} from "../src/staff/mailEnableDeliveryCore.ts"
import { NileLinkHttpClient } from "../src/services/apiClientCore.ts"
import { NileLinkApiError } from "../src/services/apiContract.ts"

test("MOB-059-01: Honest default when MailEnable is unconnected never fakes delivery confirmation", () => {
  const unconnected = createUnconnectedMailEnableReport({
    sendRequestId: "req-uuid-059-1",
    messageId: "<msg-059@nilelinklogistics.com>",
    to: ["client@delta-export.eg", "ops@delta-export.eg"],
    cc: ["finance@delta-export.eg"],
  })

  assert.equal(unconnected.mailEnableConnected, false)
  assert.equal(unconnected.availability, "server_integration_required")
  assert.equal(unconnected.isNotReadOrInboxProof, true)
  assert.equal(unconnected.recipients.length, 3)

  for (const r of unconnected.recipients) {
    assert.equal(r.status, "no_evidence")
    assert.equal(r.hopClassification, "unknown")
    assert.equal(r.smtpCode, null)
  }

  const summary = summarizeMailEnableDelivery(unconnected)
  assert.equal(summary.toCount, 2)
  assert.equal(summary.ccCount, 1)
  assert.equal(summary.noEvidenceCount, 3)
  assert.equal(summary.destinationAcceptedCount, 0)
  assert.equal(summary.recipientStepTone, "unconfirmed")

  // Server returning mailEnableConnected: false with fake accepted recipients MUST still yield no_evidence!
  const spoofed = parseMailEnableDeliveryReport(
    {
      mailEnableConnected: false,
      recipients: [
        { email: "client@delta-export.eg", role: "to", status: "destination_accepted", hopClassification: "destination_mx" },
      ],
    },
    {
      sendRequestId: "req-uuid-059-1",
      to: ["client@delta-export.eg"],
      cc: ["cc@delta-export.eg"],
    },
  )
  assert.equal(spoofed.mailEnableConnected, false)
  assert.equal(spoofed.recipients.every((r) => r.status === "no_evidence"), true)
})

test("MOB-059-02: Distinguishes destination acceptance, deferral, rejection, relay-only & no_evidence per To and CC", () => {
  const mixed = createPreviewMailEnableDeliveryReport("mixed_to_cc")
  assert.ok(mixed)
  assert.equal(mixed.mailEnableConnected, true)
  assert.equal(mixed.recipients.length, 5)

  const byKey = new Map(mixed.recipients.map((r) => [`${r.role}:${r.email}`, r]))

  // To #1: real destination MX accepted
  const toAccepted = byKey.get("to:logistics@delta-export.eg")
  assert.equal(toAccepted?.status, "destination_accepted")
  assert.equal(toAccepted?.hopClassification, "destination_mx")
  assert.equal(toAccepted?.smtpCode, "250")

  // To #2: deferred (451) with retry timestamp
  const toDeferred = byKey.get("to:ops@alexport-trade.com")
  assert.equal(toDeferred?.status, "deferred")
  assert.equal(toDeferred?.smtpCode, "451")
  assert.ok(toDeferred?.nextRetryAt)

  // CC #1: permanently rejected (550)
  const ccRejected = byKey.get("cc:finance@delta-export.eg")
  assert.equal(ccRejected?.status, "rejected")
  assert.equal(ccRejected?.smtpCode, "550")

  // CC #2: intermediate relay downgraded from destination_accepted -> relay_accepted_only!
  const ccRelay = byKey.get("cc:archive@external-partner.net")
  assert.equal(ccRelay?.status, "relay_accepted_only")
  assert.equal(ccRelay?.hopClassification, "intermediate_relay")

  // CC #3: omitted from server report -> automatically tracked honestly as no_evidence!
  const ccMissing = byKey.get("cc:unknown@no-trace.example")
  assert.equal(ccMissing?.status, "no_evidence")
  assert.equal(ccMissing?.hopClassification, "unknown")

  const summary = summarizeMailEnableDelivery(mixed)
  assert.equal(summary.toCount, 2)
  assert.equal(summary.ccCount, 3)
  assert.equal(summary.destinationAcceptedCount, 1)
  assert.equal(summary.deferredCount, 1)
  assert.equal(summary.rejectedCount, 1)
  assert.equal(summary.relayOnlyCount, 1)
  assert.equal(summary.noEvidenceCount, 1)
  // Any rejected recipient keeps aggregate status at rejected
  assert.equal(summary.recipientStepTone, "rejected")
})

test("MOB-059-03: Verifies destination MX vs intermediate relay and never promotes relay/unknown hops", () => {
  const relayReport = parseMailEnableDeliveryReport(
    {
      sendRequestId: "req-relay-check",
      mailEnableConnected: true,
      recipients: [
        {
          email: "buyer@company.com",
          role: "to",
          status: "destination_accepted",
          hopClassification: "intermediate_relay",
          remoteHost: "smarthost.provider.example",
          smtpCode: "250",
        },
        {
          email: "audit@company.com",
          role: "cc",
          status: "destination_accepted",
          hopClassification: "unknown",
          smtpCode: "250",
        },
      ],
    },
    {
      sendRequestId: "req-relay-check",
      to: ["buyer@company.com"],
      cc: ["audit@company.com"],
    },
  )

  assert.equal(relayReport.recipients[0].status, "relay_accepted_only")
  assert.equal(relayReport.recipients[1].status, "no_evidence")

  const summary = summarizeMailEnableDelivery(relayReport)
  assert.equal(summary.destinationAcceptedCount, 0)
  assert.equal(summary.relayOnlyCount, 1)
  assert.equal(summary.noEvidenceCount, 1)
  assert.equal(summary.recipientStepTone, "relay_or_partial")
  assert.equal(getMailEnableHopBadge("intermediate_relay", "en"), "Intermediate Relay")
  assert.equal(getMailEnableHopBadge("destination_mx", "ar"), "خادم المستلم (MX)")
})

test("MOB-059-04: Strips all raw MailEnable logs, SMTP transcripts, internal IPs & sensitive headers", () => {
  const parsed = parseMailEnableDeliveryReport(
    {
      sendRequestId: "req-strip-logs",
      messageId: "<ok-id@nilelinklogistics.com>",
      mailEnableConnected: true,
      rawLog: "12/31/26 18:20:01 SMTP-OU 10.0.0.12 EHLO mail.internal AUTH LOGIN secret",
      smtpTranscript: "MAIL FROM:<a@b>\r\nRCPT TO:<c@d>\r\n250 OK",
      recipients: [
        {
          email: "client@external.eg",
          role: "to",
          status: "destination_accepted",
          hopClassification: "destination_mx",
          remoteHost: "192.168.10.44",
          smtpCode: "250 2.0.0 OK",
          rawLog: "MTA-DEBUG 10.10.0.5 internal stack trace",
          mtaRawLine: "SMTP-IN 235 Authenticated",
          internalIp: "10.0.0.12",
          password: "never-expose-password",
        },
      ],
    },
    {
      sendRequestId: "req-strip-logs",
      to: ["client@external.eg"],
    },
  )

  const serialized = JSON.stringify(parsed)
  for (const forbidden of [
    "SMTP-OU",
    "MTA-DEBUG",
    "10.0.0.12",
    "192.168.10.44",
    "AUTH LOGIN",
    "never-expose-password",
    "rawLog",
    "smtpTranscript",
    "mtaRawLine",
  ]) {
    assert.equal(serialized.includes(forbidden), false, `Forbidden log token leaked: ${forbidden}`)
  }

  // Raw IPv4 in remoteHost must be rejected -> null, while safe 3-digit code extracted cleanly
  assert.equal(parsed.recipients[0].remoteHostLabel, null)
  assert.equal(parsed.recipients[0].smtpCode, "250")
  assert.ok(MAILENABLE_INTEGRATION_CONTRACT.forbiddenFields.includes("rawLog"))
})

test("MOB-059-05: Destination acceptance NEVER claims email was read or landed in Inbox", () => {
  const accepted = createPreviewMailEnableDeliveryReport("all_destination_accepted")
  assert.ok(accepted)
  const summary = summarizeMailEnableDelivery(accepted)
  assert.equal(summary.recipientStepTone, "destination_server_accepted")
  assert.equal(accepted.isNotReadOrInboxProof, true)

  const badgeAr = getMailEnableStatusBadge("destination_accepted", "ar")
  const badgeEn = getMailEnableStatusBadge("destination_accepted", "en")
  assert.equal(badgeAr.label.includes("قُرئت"), false)
  assert.equal(badgeAr.label.includes("الوارد"), false)
  assert.equal(badgeEn.label.toLowerCase().includes("read"), false)
  assert.equal(badgeEn.label.toLowerCase().includes("inbox"), false)

  // Both disclaimers explicitly state server acceptance is NOT read or Inbox proof
  assert.ok(accepted.disclaimerAr.includes("لا يُعد دليلًا على قراءتها") && accepted.disclaimerAr.includes("Inbox"))
  assert.ok(accepted.disclaimerEn.includes("NOT proof of reading") && accepted.disclaimerEn.includes("Inbox"))
})

test("MOB-059-06: NileLinkHttpClient.getMailboxDeliveryStatus handles v1.0 400/404 gracefully, enforces 401/403 & parses live 200", async () => {
  let mockStatus = 400
  let mockBody = { error: "INVALID_REQUEST" }
  let lastUrl = ""

  const client = new NileLinkHttpClient({
    baseUrl: "https://nilelinklogistics.com",
    fetchImpl: async (url) => {
      lastUrl = String(url)
      return new Response(JSON.stringify(mockBody), {
        status: mockStatus,
        headers: { "content-type": "application/json" },
      })
    },
  })

  // 1) Current website v1.0 returns 400 INVALID_REQUEST for unknown action=delivery -> honest unconnected report
  const v1Report = await client.getMailboxDeliveryStatus({
    requestId: "uuid-v1-check",
    messageId: "<m1@nilelinklogistics.com>",
    to: ["to@client.eg"],
    cc: ["cc@client.eg"],
  })
  assert.ok(lastUrl.includes("/api/admin/mailbox?action=delivery&requestId=uuid-v1-check"))
  assert.equal(v1Report.mailEnableConnected, false)
  assert.equal(v1Report.availability, "server_integration_required")
  assert.equal(v1Report.recipients.length, 2)
  assert.equal(v1Report.recipients.every((r) => r.status === "no_evidence"), true)

  // 2) Unauthorized 403 MUST throw NileLinkApiError (never silently hide auth denial)
  mockStatus = 403
  mockBody = { error: "STAFF_REQUIRED" }
  await assert.rejects(
    () =>
      client.getMailboxDeliveryStatus({
        requestId: "uuid-auth-check",
        to: ["to@client.eg"],
      }),
    (err) => err instanceof NileLinkApiError && err.httpStatus === 403,
  )

  // 3) Future MailEnable backend returning 200 sanitized telemetry -> parsed & hop-verified
  mockStatus = 200
  mockBody = {
    sendRequestId: "uuid-live-check",
    mailEnableConnected: true,
    checkedAt: "2026-12-31T18:40:00.000Z",
    recipients: [
      {
        email: "to@client.eg",
        role: "to",
        status: "destination_accepted",
        hopClassification: "destination_mx",
        remoteHost: "mx.client.eg",
        smtpCode: "250",
        rawLog: "MUST_BE_STRIPPED",
      },
      {
        email: "cc@client.eg",
        role: "cc",
        status: "deferred",
        hopClassification: "destination_mx",
        smtpCode: "451",
      },
    ],
  }
  const liveReport = await client.getMailboxDeliveryStatus({
    requestId: "uuid-live-check",
    to: ["to@client.eg"],
    cc: ["cc@client.eg"],
  })
  assert.equal(liveReport.mailEnableConnected, true)
  assert.equal(liveReport.recipients[0].status, "destination_accepted")
  assert.equal(liveReport.recipients[1].status, "deferred")
  assert.equal(JSON.stringify(liveReport).includes("MUST_BE_STRIPPED"), false)
})
