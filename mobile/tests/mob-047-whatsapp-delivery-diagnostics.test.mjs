/**
 * MOB-047 — WhatsApp Delivery Marks, Confirmed Status Taxonomy,
 * English Diagnostics Timeline & Secret Redaction Tests.
 */

import test from "node:test"
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

import {
  buildWhatsAppDeliveryDiagnostics,
  normalizeWhatsAppDeliveryState,
  resolveWhatsAppDeliveryMark,
  sanitizeWhatsAppDiagnosticCode,
} from "../src/staff/whatsappInboxCore.ts"

const mobileRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

test("MOB-047 AC #1: maps confirmed delivery states to exact marks & colors, and Meta acceptance NEVER proves delivery", () => {
  // queued -> gray clock, does NOT prove delivery
  const queued = resolveWhatsAppDeliveryMark("queued", "light", "ar")
  assert.equal(queued.icon, "clock")
  assert.equal(queued.color, "#58666c")
  assert.equal(queued.provesDelivery, false)

  // accepted -> gray clock, Meta acceptance ALONE NEVER proves delivery or renders checks!
  const accepted = resolveWhatsAppDeliveryMark("accepted", "light", "en")
  assert.equal(accepted.icon, "clock")
  assert.equal(accepted.color, "#58666c")
  assert.equal(accepted.provesDelivery, false)

  // sent -> single gray check
  const sent = resolveWhatsAppDeliveryMark("sent", "light", "en")
  assert.equal(sent.icon, "check")
  assert.equal(sent.color, "#58666c")
  assert.equal(sent.provesDelivery, false)

  // delivered -> double gray check
  const delivered = resolveWhatsAppDeliveryMark("delivered", "light", "en")
  assert.equal(delivered.icon, "check-check")
  assert.equal(delivered.color, "#58666c")
  assert.equal(delivered.provesDelivery, true)

  // read -> double blue check (light & dark tokens match v1.0 whatsapp.css)
  const readLight = resolveWhatsAppDeliveryMark("read", "light", "ar")
  assert.equal(readLight.icon, "check-check")
  assert.equal(readLight.color, "#006ac4")
  assert.equal(readLight.provesDelivery, true)

  const readDark = resolveWhatsAppDeliveryMark("read", "dark", "en")
  assert.equal(readDark.icon, "check-check")
  assert.equal(readDark.color, "#57c8ff")
  assert.equal(readDark.provesDelivery, true)

  // failed -> red alert circle
  const failed = resolveWhatsAppDeliveryMark("failed", "light", "en")
  assert.equal(failed.icon, "alert-circle")
  assert.equal(failed.color, "#b91c1c")
  assert.equal(failed.provesDelivery, false)

  // missing / unrecognized / unknown -> amber alert triangle (uncertain!)
  for (const raw of [null, undefined, "", "unknown", "fabricated_status"]) {
    const unknown = resolveWhatsAppDeliveryMark(raw, "light", "ar")
    assert.equal(unknown.state, "unknown")
    assert.equal(unknown.icon, "alert-triangle")
    assert.equal(unknown.color, "#a44800")
    assert.equal(unknown.provesDelivery, false)
  }
})

test("MOB-047 AC #2: English diagnostic timeline distinguishes Meta acceptance from delivery and handles uncertain/failed states", () => {
  const base = Date.UTC(2026, 11, 31, 10, 0, 0)

  // Case 1: Accepted by Meta ONLY (no delivered/read webhook) -> provesDelivery MUST be false
  const acceptedDiag = buildWhatsAppDeliveryDiagnostics({
    delivery: "accepted",
    sentAt: base,
    events: [
      { state: "accepted", at: base + 1200 },
      { state: "queued", at: base },
    ],
  })
  assert.equal(acceptedDiag.title, "Message details")
  assert.equal(acceptedDiag.provesDelivery, false)
  assert.equal(acceptedDiag.hasMetaAcceptance, true)
  assert.match(acceptedDiag.summary, /Accepted by Meta/i)
  assert.deepEqual(
    acceptedDiag.timeline.map((t) => t.state),
    ["queued", "accepted"],
    "Timeline must sort events chronologically ascending",
  )

  // Case 2: Meta accepted, then webhook reported failure with Meta error code 131047
  const failedAfterAccept = buildWhatsAppDeliveryDiagnostics({
    delivery: "failed",
    sentAt: base,
    events: [
      { state: "queued", at: base },
      { state: "accepted", at: base + 1000 },
      { state: "failed", at: base + 2500, code: "131047" },
    ],
  })
  assert.equal(failedAfterAccept.summary, "Meta accepted the message, then reported delivery failure.")
  assert.equal(failedAfterAccept.faultCode, "131047")
  assert.equal(failedAfterAccept.advisory, "Check the code in Meta diagnostics. Avoid duplicate sends.")
  assert.match(failedAfterAccept.plainTextReport, /Code: 131047/)

  // Case 3: Send rejection before acceptance (`SEND:400`) & upload rejection (`UPLOAD:413`)
  const sendRejected = buildWhatsAppDeliveryDiagnostics({
    delivery: "failed",
    sentAt: base,
    events: [{ state: "failed", at: base, code: "SEND:400" }],
  })
  assert.equal(sendRejected.summary, "Meta rejected the send request.")

  const uploadRejected = buildWhatsAppDeliveryDiagnostics({
    delivery: "failed",
    sentAt: base,
    events: [{ state: "failed", at: base, code: "UPLOAD:413" }],
  })
  assert.equal(uploadRejected.summary, "Meta rejected the media upload. Message not submitted.")

  // Case 4: Absent evidence -> explicitly reports uncertain state
  const missingEvidence = buildWhatsAppDeliveryDiagnostics({
    delivery: null,
    sentAt: base,
    events: [],
  })
  assert.equal(missingEvidence.state, "unknown")
  assert.equal(missingEvidence.summary, "No confirmed outcome. Check before retrying.")
  assert.equal(missingEvidence.provesDelivery, false)
  assert.match(missingEvidence.plainTextReport, /no provider receipt yet/i)
})

test("MOB-047 AC #3: redacts access tokens, JWTs, headers, URLs, and raw stack logs from diagnostic details", async () => {
  const base = Date.UTC(2026, 11, 31, 10, 0, 0)

  // Clean provider error codes pass intact
  assert.equal(sanitizeWhatsAppDiagnosticCode("131047"), "131047")
  assert.equal(sanitizeWhatsAppDiagnosticCode("SEND:400"), "SEND:400")
  assert.equal(sanitizeWhatsAppDiagnosticCode("MEDIA_PREPARATION_FAILED"), "MEDIA_PREPARATION_FAILED")

  // Sensitive values MUST be strictly redacted
  const sensitivePayloads = [
    "Bearer EAAGm0PX4ZCpsBA1234567890secretToken",
    "EAAGm0PX4ZCpsBA1234567890secretToken",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjMifQ.sig",
    "Authorization: Bearer abcdef12345",
    "https://graph.facebook.com/v20.0/123/messages?access_token=xyz",
    "SELECT * FROM wa_messages WHERE id = 1",
    "Error: timeout\n    at sendMeta (inbox.ts:245:11)",
  ]

  for (const leak of sensitivePayloads) {
    assert.equal(sanitizeWhatsAppDiagnosticCode(leak), "[REDACTED]", `Must redact: ${leak}`)
  }

  // Diagnostic report built from tainted backend event NEVER leaks token text
  const taintedDiag = buildWhatsAppDeliveryDiagnostics({
    delivery: "failed",
    sentAt: base,
    events: [
      { state: "queued", at: base },
      { state: "failed", at: base + 500, code: "Bearer EAAGm0PX4ZCpsSecretToken999" },
    ],
  })
  assert.equal(taintedDiag.faultCode, "[REDACTED]")
  assert.equal(taintedDiag.plainTextReport.includes("EAAGm0PX4ZCpsSecretToken999"), false)
  assert.equal(taintedDiag.plainTextReport.includes("Bearer"), false)
  assert.equal(normalizeWhatsAppDeliveryState("read"), "read")

  // Verify screen wires MOB-047 marks & English diagnostics sheet
  const screenSrc = await readFile(path.join(mobileRoot, "src/screens/StaffWhatsAppInboxScreen.tsx"), "utf8")
  assert.match(screenSrc, /resolveWhatsAppDeliveryMark/)
  assert.match(screenSrc, /buildWhatsAppDeliveryDiagnostics/)
  assert.match(screenSrc, /title="Message details"/)
  assert.match(screenSrc, /Copy details/)
})
