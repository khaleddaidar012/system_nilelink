/**
 * MOB-055 — Animated Email Send Progress Tracker Tests.
 */

import test from "node:test"
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

import {
  getMailboxSendStageCopy,
  getMailboxSendStepVisualStates,
  MAILBOX_SEND_STEPS,
  MailboxSendProgressController,
  resolveMailboxSendOutcome,
} from "../src/staff/mailboxSendProgressCore.ts"

const mobileRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

test("MOB-055 AC #1: displays 4 pipeline icons and Recipient icon NEVER turns green based on SMTP acceptance", () => {
  assert.deepEqual(
    MAILBOX_SEND_STEPS.map((s) => [s.key, s.icon]),
    [
      ["submission", "mail"],
      ["agent", "server"],
      ["smtp", "cloud"],
      ["recipient", "inbox"],
    ],
  )

  const accepted = resolveMailboxSendOutcome({
    accepted: true,
    partialDelivery: false,
    sentCopySaved: true,
  })
  assert.equal(accepted.kind, "accepted")
  assert.equal(accepted.confirmed, 3)
  assert.equal(accepted.failedAt, undefined)

  const steps = getMailboxSendStepVisualStates(accepted)
  assert.equal(steps[0].tone, "confirmed") // submission -> green
  assert.equal(steps[1].tone, "confirmed") // agent -> green
  assert.equal(steps[2].tone, "confirmed") // smtp -> green
  // CRITICAL INVARIANT: recipient stays neutral gray — NEVER green from SMTP acceptance!
  assert.equal(steps[3].tone, "neutral")
  assert.notEqual(steps[3].tone, "confirmed")
  assert.equal(steps[3].showAlertGlyph, false)

  const arCopy = getMailboxSendStageCopy(accepted, "ar")
  const enCopy = getMailboxSendStageCopy(accepted, "en")
  assert.match(arCopy.detail, /غير مؤكد/)
  assert.match(enCopy.detail, /unconfirmed/i)
})

test("MOB-055 AC #2: distinguishes partial delivery, Sent copy failure, uncertain outcome, and clear server/validation errors", () => {
  // 1. Partial delivery -> Recipient fails with red AlertCircle (failedAt = 3)
  const partial = resolveMailboxSendOutcome({
    accepted: true,
    partialDelivery: true,
    sentCopySaved: true,
  })
  assert.equal(partial.kind, "partial_delivery")
  assert.equal(partial.confirmed, 3)
  assert.equal(partial.failedAt, 3)
  assert.equal(partial.statusTone, "danger")
  const partialSteps = getMailboxSendStepVisualStates(partial)
  assert.equal(partialSteps[3].tone, "failed")
  assert.equal(partialSteps[3].showAlertGlyph, true)
  assert.match(getMailboxSendStageCopy(partial, "ar").title, /قبول جزئي/)
  assert.match(getMailboxSendStageCopy(partial, "en").title, /Partial delivery/i)

  // 2. Sent copy save failed -> Distinct amber warning ("do not resend")
  const sentFail = resolveMailboxSendOutcome({
    accepted: true,
    partialDelivery: false,
    sentCopySaved: false,
  })
  assert.equal(sentFail.kind, "sent_copy_failed")
  assert.equal(sentFail.confirmed, 3)
  assert.equal(sentFail.failedAt, undefined)
  assert.equal(sentFail.statusTone, "warning")
  const sentFailSteps = getMailboxSendStepVisualStates(sentFail)
  assert.equal(sentFailSteps[2].tone, "warning")
  assert.equal(sentFailSteps[3].tone, "neutral")
  assert.match(getMailboxSendStageCopy(sentFail, "ar").detail, /لا تعِد إرسال/)
  assert.match(getMailboxSendStageCopy(sentFail, "en").detail, /Do not resend/i)

  // 3. Uncertain outcome -> stops at agent (confirmed: 1), SMTP & Recipient NOT green, sanitizes raw errors
  const uncertain = resolveMailboxSendOutcome(undefined, "<script>raw stack</script>")
  assert.equal(uncertain.kind, "uncertain")
  assert.equal(uncertain.confirmed, 1)
  assert.equal(uncertain.errorCode, "SEND_OUTCOME_UNKNOWN")
  const uncertainSteps = getMailboxSendStepVisualStates(uncertain)
  assert.equal(uncertainSteps[0].tone, "confirmed")
  assert.equal(uncertainSteps[1].tone, "warning")
  assert.equal(uncertainSteps[2].tone, "neutral")
  assert.equal(uncertainSteps[3].tone, "neutral")
  assert.match(getMailboxSendStageCopy(uncertain, "ar").title, /غير مؤكدة/)

  // 4. Specific server/client error mappings matching v1.0 MailProgress.tsx
  assert.equal(resolveMailboxSendOutcome(undefined, "BUSY").failedAt, 1)
  assert.equal(resolveMailboxSendOutcome(undefined, "MAILBOX_CHANGED").failedAt, 1)
  assert.equal(resolveMailboxSendOutcome(undefined, "MESSAGE_NOT_FOUND").failedAt, 1)
  assert.equal(resolveMailboxSendOutcome(undefined, "SEND_REJECTED").failedAt, 2)
  assert.equal(resolveMailboxSendOutcome(undefined, "ATTACHMENTS_TOO_LARGE").failedAt, 0)
  assert.equal(resolveMailboxSendOutcome(undefined, "RATE_LIMIT").failedAt, 0)
})

test("MOB-055 AC #3: stays visible until dismissed, tapped outside, or superseded by a new send (no auto-dismiss, stale response ignored)", async () => {
  const controller = new MailboxSendProgressController()
  assert.equal(controller.getStage(), null)

  // Send #1 starts in_flight with pulsing agent node
  const finish1 = controller.start()
  const inFlight = controller.getStage()
  assert.equal(inFlight?.kind, "in_flight")
  assert.equal(inFlight?.confirmed, 1)
  assert.equal(getMailboxSendStepVisualStates(inFlight)[1].tone, "pending")

  // Dismissing before send #1 finishes keeps bar closed even when finish1 arrives late!
  controller.dismiss()
  assert.equal(controller.getStage(), null)
  finish1({ accepted: true, sentCopySaved: true })
  assert.equal(controller.getStage(), null)

  // Send #2 followed by Send #3 -> Send #3 supersedes Send #2 cleanly
  const finish2 = controller.start()
  const finish3 = controller.start()
  finish2(undefined, "SEND_REJECTED")
  assert.equal(controller.getStage()?.kind, "in_flight") // stale finish2 ignored!
  finish3({ accepted: true, partialDelivery: false, sentCopySaved: true })
  assert.equal(controller.getStage()?.kind, "accepted")

  // Audit UI component: has outside-tap dismiss layer, X dismiss button, Escape support, and ZERO auto-dismiss timers!
  const barSrc = await readFile(
    path.join(mobileRoot, "src/components/staff/MailboxSendProgressBar.tsx"),
    "utf8",
  )
  assert.match(barSrc, /outsideDismissLayer/)
  assert.match(barSrc, /Escape/)
  assert.doesNotMatch(barSrc, /setTimeout\s*\(\s*onDismiss/)

  const screenSrc = await readFile(
    path.join(mobileRoot, "src/screens/StaffMailboxScreen.tsx"),
    "utf8",
  )
  assert.match(screenSrc, /MailboxSendProgressBar/)
  assert.match(screenSrc, /MailboxSendProgressController/)
})
