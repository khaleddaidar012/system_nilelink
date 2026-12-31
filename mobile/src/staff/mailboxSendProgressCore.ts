/**
 * MOB-055 — Animated Email Send Progress Tracker Core.
 *
 * Pure TypeScript domain module (zero React Native dependency -> fast deterministic tests):
 * - Mirrors website `v1.0` (`components/admin/mailbox/MailProgress.tsx`) verbatim:
 *   - 4 pipeline stages:
 *     0: `submission` (Mail icon)      — Mail submission
 *     1: `agent`      (Server icon)    — Mail agent
 *     2: `smtp`       (Cloud icon)     — SMTP acceptance
 *     3: `recipient`  (Inbox icon)     — Recipient delivery (UNCONFIRMED on SMTP acceptance!)
 *   - CRITICAL HONESTY INVARIANT (MOB-055 AC #1):
 *     SMTP acceptance sets `confirmed = 3` (indices 0, 1, 2 -> green). Index 3 (`recipient`)
 *     NEVER turns green based on SMTP acceptance — it remains neutral gray ("unconfirmed")!
 *   - CRITICAL DISTINCTION INVARIANT (MOB-055 AC #2):
 *     Clearly distinguishes:
 *     - Clean SMTP acceptance (`accepted`)
 *     - Partial delivery (`partial_delivery` -> failedAt: 3, red AlertCircle on recipient)
 *     - Sent copy save failure (`sent_copy_failed` -> distinct amber warning, do not resend)
 *     - Uncertain outcome (`uncertain` -> confirmed: 1, check Sent before retrying)
 *     - Busy / missing reference (`busy` / `reference_missing` -> failedAt: 1)
 *     - SMTP rejected (`smtp_rejected` -> failedAt: 2)
 *     - Client/config pre-send error (`validation_failed` -> failedAt: 0)
 *   - LIFECYCLE INVARIANT:
 *     Stays visible until explicitly dismissed (`X`), tapped outside, or superseded by a new send.
 *     NEVER auto-dismisses on a timer, and late completions from dismissed/superseded sends are ignored!
 */

import type { AppLocale } from "../i18n/translations"

export type MailboxSendStageKind =
  | "in_flight"
  | "accepted"
  | "partial_delivery"
  | "sent_copy_failed"
  | "uncertain"
  | "busy"
  | "reference_missing"
  | "smtp_rejected"
  | "validation_failed"

export type MailboxSendProgressPreviewSim =
  | "none"
  | "in_flight"
  | "accepted"
  | "partial_delivery"
  | "sent_copy_failed"
  | "uncertain"
  | "smtp_rejected"

export type MailboxSendStepKey = "submission" | "agent" | "smtp" | "recipient"
export type MailboxSendStepIcon = "mail" | "server" | "cloud" | "inbox"
export type MailboxSendStepVisualTone = "confirmed" | "pending" | "failed" | "warning" | "neutral"

export interface MailboxSendStepMeta {
  index: 0 | 1 | 2 | 3
  key: MailboxSendStepKey
  icon: MailboxSendStepIcon
  arLabel: string
  enLabel: string
}

export const MAILBOX_SEND_STEPS: readonly MailboxSendStepMeta[] = [
  {
    index: 0,
    key: "submission",
    icon: "mail",
    arLabel: "الإرسال",
    enLabel: "Mail submission",
  },
  {
    index: 1,
    key: "agent",
    icon: "server",
    arLabel: "الوسيط",
    enLabel: "Mail agent",
  },
  {
    index: 2,
    key: "smtp",
    icon: "cloud",
    arLabel: "قبول SMTP",
    enLabel: "SMTP acceptance",
  },
  {
    index: 3,
    key: "recipient",
    icon: "inbox",
    arLabel: "المستلم (غير مؤكد)",
    enLabel: "Recipient (unconfirmed)",
  },
] as const

export interface MailboxSendOutcomeInput {
  accepted: boolean
  partialDelivery?: boolean
  sentCopySaved?: boolean
}

export interface MailboxSendProgressStage {
  generation: number
  kind: MailboxSendStageKind
  /** Number of confirmed pipeline steps (0..3 — NEVER 4 in MOB-055!). */
  confirmed: 0 | 1 | 2 | 3
  /** Index of the step that failed (renders red AlertCircle), if any. */
  failedAt?: 0 | 1 | 2 | 3
  /** Raw machine code attached to uncertain/pre-send errors (sanitized safe token). */
  errorCode?: string
  /** High-level banner tone for the problem/status message. */
  statusTone: "info" | "positive" | "warning" | "danger"
}

export interface MailboxSendStepVisualState {
  step: MailboxSendStepMeta
  tone: MailboxSendStepVisualTone
  connectorTone: "confirmed" | "pending" | "neutral"
  showAlertGlyph: boolean
}

const PRE_SEND_ERROR_CODES = new Set([
  "INVALID_REQUEST",
  "ATTACHMENTS_TOO_LARGE",
  "MAILBOX_NOT_CONNECTED",
  "MAILBOX_NOT_CONFIGURED",
  "RATE_LIMIT",
  "DOMAIN_NOT_ALLOWED",
  "STAFF_REQUIRED",
  "AUTHENTICATION_REQUIRED",
])

function sanitizeSafeErrorCode(rawCode?: string | null): string {
  const cleaned = (rawCode || "").trim().toUpperCase()
  return /^[A-Z_]{2,45}$/.test(cleaned) ? cleaned : "SEND_OUTCOME_UNKNOWN"
}

/**
 * Exact `v1.0` `mailOutcome()` mapping (`components/admin/mailbox/MailProgress.tsx`).
 * Strictly caps `confirmed` at `3` (`0..2` green, index `3` recipient NEVER green on SMTP accept!).
 */
export function resolveMailboxSendOutcome(
  result?: MailboxSendOutcomeInput | null,
  rawCode = "SEND_OUTCOME_UNKNOWN",
  generation = 1,
): MailboxSendProgressStage {
  if (result?.accepted) {
    if (result.partialDelivery) {
      return {
        generation,
        kind: "partial_delivery",
        confirmed: 3,
        failedAt: 3,
        statusTone: "danger",
      }
    }
    if (result.sentCopySaved === false) {
      return {
        generation,
        kind: "sent_copy_failed",
        confirmed: 3,
        statusTone: "warning",
      }
    }
    return {
      generation,
      kind: "accepted",
      confirmed: 3,
      statusTone: "positive",
    }
  }

  const code = sanitizeSafeErrorCode(rawCode)

  if (code === "BUSY") {
    return {
      generation,
      kind: "busy",
      confirmed: 1,
      failedAt: 1,
      errorCode: code,
      statusTone: "danger",
    }
  }
  if (code === "MAILBOX_CHANGED" || code === "MESSAGE_NOT_FOUND") {
    return {
      generation,
      kind: "reference_missing",
      confirmed: 1,
      failedAt: 1,
      errorCode: code,
      statusTone: "danger",
    }
  }
  if (code === "SEND_REJECTED") {
    return {
      generation,
      kind: "smtp_rejected",
      confirmed: 2,
      failedAt: 2,
      errorCode: code,
      statusTone: "danger",
    }
  }
  if (PRE_SEND_ERROR_CODES.has(code)) {
    return {
      generation,
      kind: "validation_failed",
      confirmed: 0,
      failedAt: 0,
      errorCode: code,
      statusTone: "danger",
    }
  }

  return {
    generation,
    kind: "uncertain",
    confirmed: 1,
    errorCode: code,
    statusTone: "warning",
  }
}

export function getMailboxSendStepVisualStates(
  stage: MailboxSendProgressStage,
): MailboxSendStepVisualState[] {
  return MAILBOX_SEND_STEPS.map((step) => {
    const i = step.index
    const isFailed = stage.failedAt === i
    const isPending = stage.kind === "in_flight" && i === 1
    // Recipient (index 3) can NEVER be "confirmed" from SMTP acceptance (max confirmed = 3 -> i < 3)
    const isConfirmed = !isFailed && i < stage.confirmed && i < 3
    const isWarningNode =
      !isFailed &&
      ((stage.kind === "sent_copy_failed" && i === 2) ||
        (stage.kind === "uncertain" && i === 1))

    let tone: MailboxSendStepVisualTone = "neutral"
    if (isFailed) tone = "failed"
    else if (isPending) tone = "pending"
    else if (isWarningNode) tone = "warning"
    else if (isConfirmed) tone = "confirmed"

    const connectorTone: "confirmed" | "pending" | "neutral" =
      i === 0
        ? "neutral"
        : isConfirmed
          ? "confirmed"
          : isPending
            ? "pending"
            : "neutral"

    return {
      step,
      tone,
      connectorTone,
      showAlertGlyph: isFailed,
    }
  })
}

export function getMailboxSendStageCopy(
  stage: MailboxSendProgressStage,
  locale: AppLocale,
): { title: string; detail: string } {
  const ar = locale === "ar"
  switch (stage.kind) {
    case "in_flight":
      return {
        title: ar ? "جارٍ تسليم الرسالة عبر وسيط البريد..." : "Sending via mail agent...",
        detail: ar
          ? "بانتظار استجابة خادم SMTP — لا تغادر أو تكرر الإرسال."
          : "Waiting for SMTP server response — do not resend.",
      }
    case "accepted":
      return {
        title: ar ? "قُبلت الرسالة عبر SMTP وحُفظت في المرسل" : "Accepted by SMTP & saved to Sent",
        detail: ar
          ? "وصول الرسالة لصندوق وارد المستلم غير مؤكد (لا يُثبت قبول SMTP التسليم النهائي)."
          : "Recipient inbox delivery is unconfirmed (SMTP acceptance does not prove delivery).",
      }
    case "partial_delivery":
      return {
        title: ar ? "قبول جزئي — تم رفض بعض المستلمين" : "Partial delivery — some recipients rejected",
        detail: ar
          ? "راجع مجلد «عناصر المرسل» وتأكد من العناوين قبل أي إعادة محاولة."
          : "Check Sent Items and verify addresses before retrying.",
      }
    case "sent_copy_failed":
      return {
        title: ar ? "قُبلت عبر SMTP لكن تعذر حفظ نسخة المرسل" : "SMTP accepted, but Sent copy failed",
        detail: ar
          ? "لا تعِد إرسال الرسالة؛ تم قبول الإرسال بالفعل لكن حفظ النسخة في المرسل فشل."
          : "Do not resend; SMTP already accepted the email, only saving to Sent failed.",
      }
    case "busy":
      return {
        title: ar ? "خادم البريد مشغول — لم تُرسل الرسالة" : "Mail server busy — not sent",
        detail: ar ? "حاول مجددًا بعد قليل." : "Try again shortly.",
      }
    case "reference_missing":
      return {
        title: ar
          ? `الرسالة الأصلية غير متاحة (${stage.errorCode || "MAILBOX_CHANGED"})`
          : `Original email unavailable (${stage.errorCode || "MAILBOX_CHANGED"})`,
        detail: ar
          ? "حدّث المحادثة ثم أعد فتح الرسالة قبل الرد."
          : "Refresh the conversation and reopen the message.",
      }
    case "smtp_rejected":
      return {
        title: ar ? "رفض خادم SMTP الرسالة" : "SMTP rejected the message",
        detail: ar
          ? "تحقق من عناوين المستلمين أو حجم المرفقات ثم راجع الإعدادات."
          : "Verify recipient addresses or attachment limits and check server status.",
      }
    case "validation_failed": {
      const code = stage.errorCode || "INVALID_REQUEST"
      const specific: Record<string, readonly [string, string]> = {
        ATTACHMENTS_TOO_LARGE: [
          "حجم المرفقات يتجاوز 5 ميجابايت — لم تُرسل الرسالة.",
          "Attachments exceed 5 MB — message not sent.",
        ],
        MAILBOX_NOT_CONNECTED: [
          "صندوق البريد غير مربوط بحسابك — اربطه أولًا.",
          "Your mailbox is not connected — link it first.",
        ],
        MAILBOX_NOT_CONFIGURED: [
          "موصل البريد غير مُعد على الخادم بعد.",
          "Mail agent is not configured on the server yet.",
        ],
        RATE_LIMIT: [
          "طلبات كثيرة في وقت قصير — انتظر قليلًا ثم حاول.",
          "Too many requests — wait briefly before trying again.",
        ],
        INVALID_REQUEST: [
          "راجع بيانات المستلمين والموضوع والنص قبل الإرسال.",
          "Check recipients, subject, and body before sending.",
        ],
      }
      const pair = specific[code]
      return {
        title: pair ? pair[ar ? 0 : 1] : ar ? `تعذر الإرسال (${code})` : `Send blocked (${code})`,
        detail: ar ? "لم يتم إرسال الرسالة بعد." : "The message was not sent.",
      }
    }
    case "uncertain":
    default: {
      const code = stage.errorCode || "SEND_OUTCOME_UNKNOWN"
      return {
        title: ar ? `نتيجة الإرسال غير مؤكدة (${code})` : `Delivery uncertain (${code})`,
        detail: ar
          ? "راجع مجلد «عناصر المرسل» قبل إعادة المحاولة — لن نكرر الإرسال تلقائيًا."
          : "Check Sent Items before retrying — this message will not auto-resend.",
      }
    }
  }
}

export function createPreviewMailboxProgressStage(
  sim: MailboxSendProgressPreviewSim,
): MailboxSendProgressStage | null {
  switch (sim) {
    case "in_flight":
      return {
        generation: 1,
        kind: "in_flight",
        confirmed: 1,
        statusTone: "info",
      }
    case "accepted":
      return resolveMailboxSendOutcome({ accepted: true, partialDelivery: false, sentCopySaved: true }, undefined, 1)
    case "partial_delivery":
      return resolveMailboxSendOutcome({ accepted: true, partialDelivery: true, sentCopySaved: true }, undefined, 1)
    case "sent_copy_failed":
      return resolveMailboxSendOutcome({ accepted: true, partialDelivery: false, sentCopySaved: false }, undefined, 1)
    case "uncertain":
      return resolveMailboxSendOutcome(undefined, "SEND_OUTCOME_UNKNOWN", 1)
    case "smtp_rejected":
      return resolveMailboxSendOutcome(undefined, "SEND_REJECTED", 1)
    case "none":
    default:
      return null
  }
}

/**
 * Pure generation-guarded controller matching `v1.0` `useMailProgress()`:
 * - `start()` increments generation and sets `in_flight` (`confirmed: 1`).
 * - Returned `finish(result, code)` updates ONLY if generation still matches!
 * - `dismiss()` increments generation and clears stage -> remains dismissed even if old request finishes late!
 * - Starting a new send cleanly supersedes any previous visible stage.
 */
export class MailboxSendProgressController {
  private generation = 0
  private stage: MailboxSendProgressStage | null = null

  getStage(): MailboxSendProgressStage | null {
    return this.stage ? { ...this.stage } : null
  }

  start(): (result?: MailboxSendOutcomeInput | null, code?: string) => MailboxSendProgressStage | null {
    const id = ++this.generation
    this.stage = {
      generation: id,
      kind: "in_flight",
      confirmed: 1,
      statusTone: "info",
    }
    return (result?: MailboxSendOutcomeInput | null, code?: string) => {
      if (id !== this.generation) return this.stage
      this.stage = resolveMailboxSendOutcome(result, code, id)
      return this.stage
    }
  }

  dismiss(): void {
    this.generation += 1
    this.stage = null
  }

  setPreviewStage(stage: MailboxSendProgressStage | null): void {
    this.generation += 1
    this.stage = stage ? { ...stage, generation: this.generation } : null
  }
}
