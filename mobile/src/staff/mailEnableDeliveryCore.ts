/**
 * MOB-059 — MailEnable Recipient Server Final Delivery Tracking Core.
 *
 * Pure TypeScript domain module (zero React Native dependency -> fast deterministic tests):
 * - Conditional on future server-side MailEnable SMTP/MTA correlation access.
 * - NEVER fabricates delivery confirmation when MailEnable telemetry is absent!
 * - Correlates each send (`sendRequestId` + optional `messageId`) to per-recipient
 *   SMTP/MTA delivery outcomes across BOTH `To` and `CC` recipients.
 * - Explicitly verifies hop classification (`destination_mx` vs `intermediate_relay` vs `unknown`):
 *   if a server payload marks `destination_accepted` on an intermediate relay, this module
 *   strictly downgrades it to `relay_accepted_only` so a relay never masquerades as the
 *   recipient's final mail server.
 * - Strictly strips all raw SMTP/MTA logs, transcripts, internal IPs, and headers so raw
 *   server logs NEVER enter mobile app state or UI.
 * - Enforces the core email-protocol truth: acceptance by the destination server is NEVER
 *   proof that the recipient read the email or that it landed in Inbox (rather than Spam/Junk).
 */

import type { AppLocale } from "../i18n/translations"

export type MailEnableRecipientRole = "to" | "cc"

export type MailEnableHopClassification =
  | "destination_mx"
  | "intermediate_relay"
  | "unknown"

export type MailEnableRecipientDeliveryStatus =
  | "destination_accepted"
  | "relay_accepted_only"
  | "deferred"
  | "rejected"
  | "no_evidence"

export type MailEnableIntegrationAvailability =
  | "connected"
  | "server_integration_required"
  | "telemetry_unavailable"

export type MailEnableDeliveryPreviewSim =
  | "none"
  | "unconnected"
  | "mixed_to_cc"
  | "all_destination_accepted"
  | "relay_only"

export interface MailEnableRecipientDeliveryRecord {
  email: string
  role: MailEnableRecipientRole
  status: MailEnableRecipientDeliveryStatus
  hopClassification: MailEnableHopClassification
  /** Sanitized remote host category or safe MX hostname (never raw IP/log lines). */
  remoteHostLabel: string | null
  /** Safe 3-digit SMTP reply code (e.g., "250", "451", "550") if available. */
  smtpCode: string | null
  /** Safe, short human-readable summary stripped of raw log lines & internal IPs. */
  safeSummaryAr: string
  safeSummaryEn: string
  updatedAt: string | null
  nextRetryAt: string | null
}

export interface MailEnableDeliveryReport {
  sendRequestId: string
  messageId: string | null
  availability: MailEnableIntegrationAvailability
  /** True ONLY when the backend confirms real MailEnable MTA correlation is active. */
  mailEnableConnected: boolean
  checkedAt: string
  recipients: MailEnableRecipientDeliveryRecord[]
  /** Always true: acceptance by a destination server NEVER proves reading or Inbox placement. */
  isNotReadOrInboxProof: true
  disclaimerAr: string
  disclaimerEn: string
}

export interface MailEnableAggregateSummary {
  totalRecipients: number
  toCount: number
  ccCount: number
  destinationAcceptedCount: number
  relayOnlyCount: number
  deferredCount: number
  rejectedCount: number
  noEvidenceCount: number
  /** Visual state for the 4th pipeline step ("Recipient") — NEVER green unless all verified on destination_mx! */
  recipientStepTone:
    | "destination_server_accepted"
    | "deferred"
    | "rejected"
    | "relay_or_partial"
    | "unconfirmed"
}

export const MAILENABLE_NOT_READ_OR_INBOX_DISCLAIMER = {
  ar: "قبول خادم المستلم يعني استلام الخادم للرسالة فقط، ولا يُعد دليلًا على قراءتها أو وصولها إلى صندوق الوارد (Inbox).",
  en: "Acceptance by the destination mail server only confirms server handoff — it is NOT proof of reading or Inbox placement.",
} as const

/**
 * Documented server contract required to activate live MOB-059 tracking once MailEnable
 * access is provisioned on the NileLink backend (zero raw logs exposed to mobile).
 */
export const MAILENABLE_INTEGRATION_CONTRACT = {
  endpoint: "/api/admin/mailbox?action=delivery&requestId=<uuid>",
  correlatesBy: ["sendRequestId", "messageId"] as const,
  forbiddenFields: [
    "rawLog",
    "rawLogs",
    "smtpTranscript",
    "mtaRawLine",
    "mtaLog",
    "rawHeaders",
    "internalIp",
    "serverIp",
    "stack",
    "password",
  ] as const,
  prerequisiteAr:
    "يتطلب ربط الخادم بسجلات SMTP/MTA لخادم MailEnable وإرجاع حالة منظّفة لكل مستلم (To/CC) دون إرسال السجلات الخام للتطبيق.",
  prerequisiteEn:
    "Requires backend MailEnable SMTP/MTA correlation returning sanitized per-recipient (To/CC) statuses without ever transmitting raw logs.",
} as const

const SAFE_SMTP_CODE_RE = /^[245]\d{2}$/
const SAFE_HOST_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i
const IPV4_RE = /\b(?:\d{1,3}\.){3}\d{1,3}\b/
const RAW_LOG_MARKER_RE = /(?:SMTP-OU|SMTP-IN|MTA-DEBUG|EHLO\s|AUTH\s+LOGIN|235\s+Authenticated|MAIL\s+FROM:|RCPT\s+TO:|\r|\n)/i

function sanitizeEmail(value: unknown): string | null {
  if (typeof value !== "string") return null
  const cleaned = value.trim().toLowerCase()
  if (!cleaned || cleaned.length > 254 || /[\r\n\s]/.test(cleaned) || !cleaned.includes("@")) {
    return null
  }
  return cleaned
}

function sanitizeSmtpCode(value: unknown): string | null {
  if (typeof value === "number" && Number.isInteger(value)) {
    const str = String(value)
    return SAFE_SMTP_CODE_RE.test(str) ? str : null
  }
  if (typeof value === "string") {
    const match = value.trim().match(/\b([245]\d{2})\b/)
    return match ? match[1] : null
  }
  return null
}

function sanitizeRemoteHostLabel(value: unknown): string | null {
  if (typeof value !== "string") return null
  const trimmed = value.trim().toLowerCase()
  if (!trimmed || trimmed.length > 140) return null
  // Never expose raw IP addresses or log fragments
  if (IPV4_RE.test(trimmed) || trimmed.includes(":") || RAW_LOG_MARKER_RE.test(trimmed)) {
    return null
  }
  return SAFE_HOST_RE.test(trimmed) ? trimmed : null
}

function sanitizeIsoTimestamp(value: unknown): string | null {
  if (typeof value !== "string") return null
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > 40 || Number.isNaN(Date.parse(trimmed))) return null
  return trimmed
}

function normalizeHopClassification(value: unknown): MailEnableHopClassification {
  if (typeof value !== "string") return "unknown"
  const raw = value.trim().toLowerCase()
  if (
    raw === "destination_mx" ||
    raw === "destination" ||
    raw === "recipient_mx" ||
    raw === "recipient_server"
  ) {
    return "destination_mx"
  }
  if (
    raw === "intermediate_relay" ||
    raw === "relay" ||
    raw === "smarthost" ||
    raw === "gateway" ||
    raw === "local_relay"
  ) {
    return "intermediate_relay"
  }
  return "unknown"
}

function buildSafeStatusSummary(
  status: MailEnableRecipientDeliveryStatus,
  hop: MailEnableHopClassification,
  smtpCode: string | null,
): { ar: string; en: string } {
  const codeSuffix = smtpCode ? ` (${smtpCode})` : ""
  switch (status) {
    case "destination_accepted":
      return {
        ar: `قبِل خادم الوجهة الرسالة${codeSuffix} — هذا لا يُثبت القراءة أو الوصول إلى Inbox.`,
        en: `Destination mail server accepted handoff${codeSuffix} — not proof of reading or Inbox placement.`,
      }
    case "relay_accepted_only":
      return {
        ar: `تم القبول عبر خادم وسيط فقط${codeSuffix}؛ استلام خادم المستلم النهائي غير مؤكد بعد.`,
        en: `Accepted by an intermediate relay only${codeSuffix}; final recipient server handoff is still unconfirmed.`,
      }
    case "deferred":
      return {
        ar: `مؤجلة مؤقتًا من خادم الوجهة${codeSuffix} — سيُعاد التسليم تلقائيًا بواسطة MTA.`,
        en: `Temporarily deferred by remote server${codeSuffix} — MTA will retry automatically.`,
      }
    case "rejected":
      return {
        ar: `مرفوضة نهائيًا من خادم البريد${codeSuffix} — تحقق من صحة عنوان المستلم أو السياسات.`,
        en: `Permanently rejected by mail server${codeSuffix} — verify the recipient address or policy rules.`,
      }
    case "no_evidence":
    default:
      if (hop === "intermediate_relay") {
        return {
          ar: "لم يتوفر دليل من خادم المستلم النهائي (توقف التتبع عند وسيط).",
          en: "No evidence from destination server (trace stopped at relay).",
        }
      }
      return {
        ar: "لا يتوفر دليل تسليم من MailEnable لهذا المستلم بعد.",
        en: "No MailEnable delivery evidence available for this recipient yet.",
      }
  }
}

function normalizeRecipientStatus(
  rawStatus: unknown,
  hop: MailEnableHopClassification,
  smtpCode: string | null,
): MailEnableRecipientDeliveryStatus {
  const raw = typeof rawStatus === "string" ? rawStatus.trim().toLowerCase() : ""

  if (
    raw === "rejected" ||
    raw === "bounced" ||
    raw === "failed" ||
    raw === "permanent_failure" ||
    (smtpCode && smtpCode.startsWith("5"))
  ) {
    return "rejected"
  }

  if (
    raw === "deferred" ||
    raw === "delayed" ||
    raw === "temporary_failure" ||
    raw === "retrying" ||
    (smtpCode && smtpCode.startsWith("4"))
  ) {
    return "deferred"
  }

  if (raw === "relay_accepted_only" || raw === "relay_accepted" || raw === "relayed") {
    return "relay_accepted_only"
  }

  if (
    raw === "destination_accepted" ||
    raw === "accepted_by_destination" ||
    raw === "delivered_to_destination_server" ||
    raw === "accepted"
  ) {
    // CRITICAL MOB-059 GUARD:
    // Verify whether the hop is the real destination server (`destination_mx`) or an intermediate relay!
    // NEVER promote an intermediate relay or unknown hop to `destination_accepted`!
    if (hop === "destination_mx") {
      return "destination_accepted"
    }
    if (hop === "intermediate_relay") {
      return "relay_accepted_only"
    }
    return "no_evidence"
  }

  return "no_evidence"
}

/**
 * Creates an honest unconfirmed delivery report when MailEnable server telemetry is
 * not yet connected or unavailable (NEVER fabricates confirmation!).
 */
export function createUnconnectedMailEnableReport(params: {
  sendRequestId: string
  messageId?: string | null
  to: readonly string[]
  cc?: readonly string[]
  availability?: Exclude<MailEnableIntegrationAvailability, "connected">
  checkedAt?: string
}): MailEnableDeliveryReport {
  const checkedAt = params.checkedAt ?? new Date().toISOString()
  const seen = new Set<string>()
  const recipients: MailEnableRecipientDeliveryRecord[] = []

  const addGroup = (list: readonly string[], role: MailEnableRecipientRole) => {
    for (const raw of list) {
      const email = sanitizeEmail(raw)
      if (!email) continue
      const key = `${role}:${email}`
      if (seen.has(key)) continue
      seen.add(key)
      const summary = buildSafeStatusSummary("no_evidence", "unknown", null)
      recipients.push({
        email,
        role,
        status: "no_evidence",
        hopClassification: "unknown",
        remoteHostLabel: null,
        smtpCode: null,
        safeSummaryAr: summary.ar,
        safeSummaryEn: summary.en,
        updatedAt: null,
        nextRetryAt: null,
      })
    }
  }

  addGroup(params.to, "to")
  addGroup(params.cc ?? [], "cc")

  return {
    sendRequestId: params.sendRequestId,
    messageId: params.messageId ?? null,
    availability: params.availability ?? "server_integration_required",
    mailEnableConnected: false,
    checkedAt,
    recipients,
    isNotReadOrInboxProof: true,
    disclaimerAr: MAILENABLE_NOT_READ_OR_INBOX_DISCLAIMER.ar,
    disclaimerEn: MAILENABLE_NOT_READ_OR_INBOX_DISCLAIMER.en,
  }
}

/**
 * Parses and sanitizes a future backend MailEnable delivery telemetry response.
 * - Strictly drops all raw SMTP/MTA logs, transcripts, internal IPs, and raw headers.
 * - Ensures every expected `To` and `CC` recipient is accounted for (missing ones -> `no_evidence`).
 * - Enforces destination-server vs intermediate-relay hop verification.
 * - Never returns `mailEnableConnected: true` unless explicitly confirmed by server payload.
 */
export function parseMailEnableDeliveryReport(
  raw: unknown,
  fallback: {
    sendRequestId: string
    messageId?: string | null
    to: readonly string[]
    cc?: readonly string[]
  },
): MailEnableDeliveryReport {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return createUnconnectedMailEnableReport(fallback)
  }

  const record = raw as Record<string, unknown>
  const mailEnableConnected = record.mailEnableConnected === true

  if (!mailEnableConnected) {
    const availability: Exclude<MailEnableIntegrationAvailability, "connected"> =
      record.availability === "telemetry_unavailable"
        ? "telemetry_unavailable"
        : "server_integration_required"
    return createUnconnectedMailEnableReport({
      ...fallback,
      availability,
      checkedAt: sanitizeIsoTimestamp(record.checkedAt) ?? new Date().toISOString(),
    })
  }

  const sendRequestId =
    typeof record.sendRequestId === "string" && record.sendRequestId.trim()
      ? record.sendRequestId.trim().slice(0, 120)
      : fallback.sendRequestId
  const messageId =
    typeof record.messageId === "string" &&
    record.messageId.trim() &&
    !RAW_LOG_MARKER_RE.test(record.messageId)
      ? record.messageId.trim().slice(0, 200)
      : (fallback.messageId ?? null)
  const checkedAt = sanitizeIsoTimestamp(record.checkedAt) ?? new Date().toISOString()

  const rawRecipients = Array.isArray(record.recipients) ? record.recipients : []
  const parsedMap = new Map<string, MailEnableRecipientDeliveryRecord>()

  for (const item of rawRecipients) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue
    const r = item as Record<string, unknown>
    const email = sanitizeEmail(r.email)
    if (!email) continue
    const role: MailEnableRecipientRole =
      typeof r.role === "string" && r.role.trim().toLowerCase() === "cc" ? "cc" : "to"
    const hop = normalizeHopClassification(r.hopClassification ?? r.hopType ?? r.destinationType)
    const smtpCode = sanitizeSmtpCode(r.smtpCode ?? r.replyCode)
    const status = normalizeRecipientStatus(r.status ?? r.outcome, hop, smtpCode)
    const summary = buildSafeStatusSummary(status, hop, smtpCode)

    // Intentionally construct a brand-new minimal object so NO rawLog / smtpTranscript /
    // internalIp / headers field from `r` can EVER leak into mobile state!
    parsedMap.set(`${role}:${email}`, {
      email,
      role,
      status,
      hopClassification: hop,
      remoteHostLabel: sanitizeRemoteHostLabel(r.remoteHost ?? r.remoteHostLabel ?? r.mxHost),
      smtpCode,
      safeSummaryAr: summary.ar,
      safeSummaryEn: summary.en,
      updatedAt: sanitizeIsoTimestamp(r.updatedAt),
      nextRetryAt: status === "deferred" ? sanitizeIsoTimestamp(r.nextRetryAt) : null,
    })
  }

  // Ensure every expected To and CC recipient is present (any missing recipient gets honest `no_evidence`)
  const ensureExpected = (list: readonly string[], role: MailEnableRecipientRole) => {
    for (const rawAddr of list) {
      const email = sanitizeEmail(rawAddr)
      if (!email) continue
      const key = `${role}:${email}`
      if (!parsedMap.has(key)) {
        const summary = buildSafeStatusSummary("no_evidence", "unknown", null)
        parsedMap.set(key, {
          email,
          role,
          status: "no_evidence",
          hopClassification: "unknown",
          remoteHostLabel: null,
          smtpCode: null,
          safeSummaryAr: summary.ar,
          safeSummaryEn: summary.en,
          updatedAt: null,
          nextRetryAt: null,
        })
      }
    }
  }

  ensureExpected(fallback.to, "to")
  ensureExpected(fallback.cc ?? [], "cc")

  // Order To recipients first, then CC recipients
  const recipients = Array.from(parsedMap.values()).sort((a, b) => {
    if (a.role === b.role) return 0
    return a.role === "to" ? -1 : 1
  })

  return {
    sendRequestId,
    messageId,
    availability: "connected",
    mailEnableConnected: true,
    checkedAt,
    recipients,
    isNotReadOrInboxProof: true,
    disclaimerAr: MAILENABLE_NOT_READ_OR_INBOX_DISCLAIMER.ar,
    disclaimerEn: MAILENABLE_NOT_READ_OR_INBOX_DISCLAIMER.en,
  }
}

export function summarizeMailEnableDelivery(
  report: MailEnableDeliveryReport | null,
): MailEnableAggregateSummary {
  if (!report || report.recipients.length === 0) {
    return {
      totalRecipients: 0,
      toCount: 0,
      ccCount: 0,
      destinationAcceptedCount: 0,
      relayOnlyCount: 0,
      deferredCount: 0,
      rejectedCount: 0,
      noEvidenceCount: 0,
      recipientStepTone: "unconfirmed",
    }
  }

  let toCount = 0
  let ccCount = 0
  let destinationAcceptedCount = 0
  let relayOnlyCount = 0
  let deferredCount = 0
  let rejectedCount = 0
  let noEvidenceCount = 0

  for (const r of report.recipients) {
    if (r.role === "to") toCount += 1
    else ccCount += 1

    switch (r.status) {
      case "destination_accepted":
        destinationAcceptedCount += 1
        break
      case "relay_accepted_only":
        relayOnlyCount += 1
        break
      case "deferred":
        deferredCount += 1
        break
      case "rejected":
        rejectedCount += 1
        break
      case "no_evidence":
      default:
        noEvidenceCount += 1
        break
    }
  }

  let recipientStepTone: MailEnableAggregateSummary["recipientStepTone"] = "unconfirmed"
  if (!report.mailEnableConnected) {
    recipientStepTone = "unconfirmed"
  } else if (rejectedCount > 0) {
    recipientStepTone = "rejected"
  } else if (deferredCount > 0) {
    recipientStepTone = "deferred"
  } else if (destinationAcceptedCount === report.recipients.length && destinationAcceptedCount > 0) {
    recipientStepTone = "destination_server_accepted"
  } else if (destinationAcceptedCount > 0 || relayOnlyCount > 0) {
    recipientStepTone = "relay_or_partial"
  } else {
    recipientStepTone = "unconfirmed"
  }

  return {
    totalRecipients: report.recipients.length,
    toCount,
    ccCount,
    destinationAcceptedCount,
    relayOnlyCount,
    deferredCount,
    rejectedCount,
    noEvidenceCount,
    recipientStepTone,
  }
}

export function getMailEnableStatusBadge(
  status: MailEnableRecipientDeliveryStatus,
  locale: AppLocale,
): { label: string; tone: "positive" | "warning" | "danger" | "neutral" } {
  const ar = locale === "ar"
  switch (status) {
    case "destination_accepted":
      return {
        label: ar ? "قبِلها خادم الوجهة" : "Dest. Server Accepted",
        tone: "positive",
      }
    case "relay_accepted_only":
      return {
        label: ar ? "وسيط فقط · غير مؤكد" : "Relay Only · Unconfirmed",
        tone: "warning",
      }
    case "deferred":
      return {
        label: ar ? "مؤجلة مؤقتًا (4xx)" : "Deferred (4xx)",
        tone: "warning",
      }
    case "rejected":
      return {
        label: ar ? "مرفوضة (5xx)" : "Rejected (5xx)",
        tone: "danger",
      }
    case "no_evidence":
    default:
      return {
        label: ar ? "لا يتوفر دليل" : "No Evidence",
        tone: "neutral",
      }
  }
}

export function getMailEnableHopBadge(
  hop: MailEnableHopClassification,
  locale: AppLocale,
): string {
  const ar = locale === "ar"
  if (hop === "destination_mx") {
    return ar ? "خادم المستلم (MX)" : "Recipient Server (MX)"
  }
  if (hop === "intermediate_relay") {
    return ar ? "خادم وسيط (Relay)" : "Intermediate Relay"
  }
  return ar ? "وجهة غير محقّقة" : "Unverified Hop"
}

/**
 * Isolated web-preview scenarios for visually reviewing all MOB-059 states
 * (honest unconnected state, mixed To/CC outcomes, relay-only, and all-accepted).
 */
export function createPreviewMailEnableDeliveryReport(
  sim: MailEnableDeliveryPreviewSim,
): MailEnableDeliveryReport | null {
  if (sim === "none") return null

  const baseFallback = {
    sendRequestId: "9f82b510-7c4d-4d62-a2b1-202612310059",
    messageId: "<nl-20261231-0059@nilelinklogistics.com>",
    to: ["logistics@delta-export.eg", "ops@alexport-trade.com"],
    cc: ["finance@delta-export.eg", "archive@external-partner.net", "unknown@no-trace.example"],
  }

  if (sim === "unconnected") {
    return createUnconnectedMailEnableReport({
      sendRequestId: baseFallback.sendRequestId,
      messageId: baseFallback.messageId,
      to: baseFallback.to,
      cc: baseFallback.cc.slice(0, 2),
      availability: "server_integration_required",
      checkedAt: "2026-12-31T18:30:00.000Z",
    })
  }

  if (sim === "relay_only") {
    return parseMailEnableDeliveryReport(
      {
        sendRequestId: baseFallback.sendRequestId,
        messageId: baseFallback.messageId,
        mailEnableConnected: true,
        checkedAt: "2026-12-31T18:30:00.000Z",
        recipients: [
          {
            email: "logistics@delta-export.eg",
            role: "to",
            status: "destination_accepted",
            hopClassification: "intermediate_relay",
            remoteHost: "relay-out.hosting-gateway.example",
            smtpCode: "250",
            updatedAt: "2026-12-31T18:29:41.000Z",
          },
          {
            email: "finance@delta-export.eg",
            role: "cc",
            status: "relay_accepted_only",
            hopClassification: "intermediate_relay",
            remoteHost: "relay-out.hosting-gateway.example",
            smtpCode: "250",
            updatedAt: "2026-12-31T18:29:42.000Z",
          },
        ],
      },
      {
        ...baseFallback,
        to: ["logistics@delta-export.eg"],
        cc: ["finance@delta-export.eg"],
      },
    )
  }

  if (sim === "all_destination_accepted") {
    return parseMailEnableDeliveryReport(
      {
        sendRequestId: baseFallback.sendRequestId,
        messageId: baseFallback.messageId,
        mailEnableConnected: true,
        checkedAt: "2026-12-31T18:30:00.000Z",
        recipients: [
          {
            email: "logistics@delta-export.eg",
            role: "to",
            status: "destination_accepted",
            hopClassification: "destination_mx",
            remoteHost: "mx1.delta-export.eg",
            smtpCode: "250",
            updatedAt: "2026-12-31T18:29:38.000Z",
          },
          {
            email: "finance@delta-export.eg",
            role: "cc",
            status: "destination_accepted",
            hopClassification: "destination_mx",
            remoteHost: "mx1.delta-export.eg",
            smtpCode: "250",
            updatedAt: "2026-12-31T18:29:39.000Z",
          },
        ],
      },
      {
        ...baseFallback,
        to: ["logistics@delta-export.eg"],
        cc: ["finance@delta-export.eg"],
      },
    )
  }

  // `mixed_to_cc`: covers every single MOB-059 AC outcome across To and CC simultaneously!
  return parseMailEnableDeliveryReport(
    {
      sendRequestId: baseFallback.sendRequestId,
      messageId: baseFallback.messageId,
      mailEnableConnected: true,
      checkedAt: "2026-12-31T18:30:00.000Z",
      recipients: [
        {
          email: "logistics@delta-export.eg",
          role: "to",
          status: "destination_accepted",
          hopClassification: "destination_mx",
          remoteHost: "mx1.delta-export.eg",
          smtpCode: "250",
          updatedAt: "2026-12-31T18:29:15.000Z",
        },
        {
          email: "ops@alexport-trade.com",
          role: "to",
          status: "deferred",
          hopClassification: "destination_mx",
          remoteHost: "mx.alexport-trade.com",
          smtpCode: "451",
          updatedAt: "2026-12-31T18:29:22.000Z",
          nextRetryAt: "2026-12-31T18:45:00.000Z",
        },
        {
          email: "finance@delta-export.eg",
          role: "cc",
          status: "rejected",
          hopClassification: "destination_mx",
          remoteHost: "mx1.delta-export.eg",
          smtpCode: "550",
          updatedAt: "2026-12-31T18:29:19.000Z",
        },
        {
          email: "archive@external-partner.net",
          role: "cc",
          status: "destination_accepted",
          hopClassification: "intermediate_relay",
          remoteHost: "smarthost.partner-relay.net",
          smtpCode: "250",
          updatedAt: "2026-12-31T18:29:25.000Z",
        },
      ],
    },
    baseFallback,
  )
}
