/**
 * MOB-058 — Mobile Notifications Server-Event Audit, Account-Verified Routing,
 * Message-Preview Privacy Guard & Single-Stamp Burst Coordinator.
 *
 * Extends MOB-015 (push registration & OS permissions), MOB-016 (deep-link target
 * verification & inbox), and MOB-041 (approved `Stamp-362622.wav` sound played once
 * per burst) without inventing unbacked server push events.
 *
 * Source-verified server event audit (`nile_link_system` v1.0 / `0246d4e` & mobile repo):
 * - Portal 7 workflow events: LIVE FCM/APNs via `WorkflowStore` -> `dispatchWorkflowNotificationsToMobile`.
 * - External Quotations (`MOB-056`): D1 `notifications` row (`extquote:<id>:<userId>`) exists in
 *   `lib/quotation-invitations/external.ts`, polled every 15s; NO server FCM/APNs call yet.
 * - WhatsApp Inbox (`MOB-044`/`MOB-061`): `workers/whatsapp-inbox/index.mjs` writes to `wa_messages`
 *   only (polled 30s summary / 2s-4s active thread); NO server FCM/APNs emitter yet.
 * - Company Mailbox (`MOB-051`): IMAP on-demand polling every 60s via `/api/admin/mailbox?action=status`;
 *   NO server push webhook or FCM/APNs emitter yet.
 */

import type { AppLocale } from "../i18n/translations"
import {
  getHomeRouteForRole,
  parseDeepLinkDestination,
  resolvePostBootstrapRoute,
  type AppRouteId,
  type ParsedDeepLinkDestination,
  type SessionBootstrapSnapshot,
} from "../navigation/routingCore"
import type { StaffCapabilities } from "../staff/teamOverviewCore"
import {
  LocalSmartNotificationGrouper,
  type ScheduledSystemNotification,
} from "./localSmartGrouper"
import {
  APPROVED_SOUND,
  type NotificationSoundPreferences,
} from "./soundConfig"

export type StaffNotificationEventKind =
  | "portal_workflow"
  | "external_quote_received"
  | "whatsapp_message_received"
  | "mailbox_email_received"

export type ServerEventDeliveryMode =
  | "fcm_apns_live"
  | "d1_record_polling_only"
  | "polling_only_no_server_push"
  | "imap_polling_only_no_server_push"

export interface ServerNotificationEventAuditEntry {
  kind: StaffNotificationEventKind
  serverPushAvailable: boolean
  enabledByDefault: boolean
  deliveryMode: ServerEventDeliveryMode
  targetRoute: AppRouteId
  deepLinkPattern: string
  serverSourceRef: string
  titleAr: string
  titleEn: string
  statusBadgeAr: string
  statusBadgeEn: string
  summaryAr: string
  summaryEn: string
  requiredServerWorkAr: string | null
  requiredServerWorkEn: string | null
}

/**
 * Honest source-verified audit of server-side push event emitters.
 * Mobile MUST NOT enable or fake server push for channels the server does not yet emit.
 */
export const SERVER_NOTIFICATION_EVENT_AUDIT: readonly ServerNotificationEventAuditEntry[] = [
  {
    kind: "portal_workflow",
    serverPushAvailable: true,
    enabledByDefault: true,
    deliveryMode: "fcm_apns_live",
    targetRoute: "portal_notifications",
    deepLinkPattern: "nilelink://requests|quotes|invoices|documents|messages/:id",
    serverSourceRef: "lib/workflows/runtime.ts -> lib/notifications/mobile-dispatch.ts",
    titleAr: "أحداث البوابة السبعة (الشحنات، العروض، الفواتير، المستندات، المحادثة)",
    titleEn: "Portal 7 Workflow Events (Milestones, Quotes, Invoices, Docs, Chat)",
    statusBadgeAr: "مفعّل بالخادم",
    statusBadgeEn: "LIVE SERVER PUSH",
    summaryAr:
      "مربوطة فعليًا عبر FCM وAPNs من D1 مع صوت الختم Stamp-362622.wav مرة واحدة للمجموعة وحماية شاشة القفل PRIVATE.",
    summaryEn:
      "Live via D1 -> FCM/APNs dispatcher with single Stamp-362622.wav burst sound and PRIVATE lock-screen visibility.",
    requiredServerWorkAr: null,
    requiredServerWorkEn: null,
  },
  {
    kind: "external_quote_received",
    serverPushAvailable: false,
    enabledByDefault: false,
    deliveryMode: "d1_record_polling_only",
    targetRoute: "staff_external_quotations",
    deepLinkPattern: "nilelink://admin/external-quotations",
    serverSourceRef: "lib/quotation-invitations/external.ts (extquote:<id>:<userId>)",
    titleAr: "عروض الأسعار الخارجية (MOB-056)",
    titleEn: "External Quotations (MOB-056)",
    statusBadgeAr: "سجل D1 فقط · بدون Push",
    statusBadgeEn: "D1 ROW ONLY · POLLING",
    summaryAr:
      "الخادم يسجّل إشعار D1 لكل موظف مخوّل (extquote) ويحدّث العداد كل 15 ثانية، لكنه لا يستدعي FCM/APNs بعد. الربط بالشاشة والتوجيه جاهز ومؤجّل التفعيل التلقائي حتى يرسلها الخادم.",
    summaryEn:
      "Server inserts per-staff D1 rows (extquote) polled every 15s, but does not invoke FCM/APNs yet. Deep-link routing is ready and gated until server push is added.",
    requiredServerWorkAr:
      "استدعاء dispatchWorkflowNotificationsToMobile() داخل recordExternalQuotation وإضافة مسار /admin/external-quotations في resolveMobileDeepLink.",
    requiredServerWorkEn:
      "Invoke dispatchWorkflowNotificationsToMobile() inside recordExternalQuotation and map /admin/external-quotations in resolveMobileDeepLink.",
  },
  {
    kind: "whatsapp_message_received",
    serverPushAvailable: false,
    enabledByDefault: false,
    deliveryMode: "polling_only_no_server_push",
    targetRoute: "staff_whatsapp_inbox",
    deepLinkPattern: "nilelink://admin/whatsapp/:conversationId",
    serverSourceRef: "workers/whatsapp-inbox/index.mjs (wa_messages)",
    titleAr: "صندوق واتساب الشركة (MOB-044 / MOB-061)",
    titleEn: "Company WhatsApp Inbox (MOB-044 / MOB-061)",
    statusBadgeAr: "Polling فقط · بدون Push",
    statusBadgeEn: "POLLING ONLY · GATED",
    summaryAr:
      "عامل واتساب يحفظ الرسائل في wa_messages فقط (تحديث كل 30 ثانية للملخص و2–4 ثوانٍ للمحادثة) دون إرسال FCM/APNs. التوجيه المباشر للمحادثة وحماية المعاينة جاهزان فور تفعيل الحدث بالخادم.",
    summaryEn:
      "WhatsApp worker writes to wa_messages only (30s summary / 2-4s thread polling) with no FCM/APNs push hook. Direct thread routing & preview redaction are ready once server emits push.",
    requiredServerWorkAr:
      "إضافة جسر إشعارات آمن عند استلام رسالة واتساب واردة يستهدف الموظفين ذوي صلاحية الواتساب مع deepLink وtargetUserId بدون نص الرسالة الحساس.",
    requiredServerWorkEn:
      "Emit a privacy-safe push event on inbound WhatsApp webhook for WhatsApp-authorized staff with deepLink & targetUserId (no raw message text).",
  },
  {
    kind: "mailbox_email_received",
    serverPushAvailable: false,
    enabledByDefault: false,
    deliveryMode: "imap_polling_only_no_server_push",
    targetRoute: "staff_mailbox",
    deepLinkPattern: "nilelink://admin/mailbox/:uid",
    serverSourceRef: "app/api/admin/mailbox/route.ts (IMAP on-demand 60s)",
    titleAr: "بريد الموظف الشخصي (MOB-051)",
    titleEn: "Staff Work Mailbox (MOB-051)",
    statusBadgeAr: "IMAP Polling · بدون Push",
    statusBadgeEn: "IMAP ONLY · GATED",
    summaryAr:
      "البريد يعمل عبر IMAP عند الطلب كل 60 ثانية بدون Webhook أو مشغّل Push بالخادم. تفعيل Push للبريد مقفول صراحة حتى يتوفر جسر أحداث بريد حقيقي بالخادم.",
    summaryEn:
      "Mailbox uses on-demand 60s IMAP polling with no server webhook or push emitter. Mailbox push remains explicitly gated off until a real server event bridge exists.",
    requiredServerWorkAr:
      "توفير Webhook أو فاحص خلفي مرتبط بحساب بريد كل موظف يرسل إشعارًا آمنًا للـ userId المالك فقط دون تضمين نص الرسالة أو المرفقات.",
    requiredServerWorkEn:
      "Add a server-side mail event webhook/poller scoped strictly to the owning staff userId without leaking subject/body/attachments.",
  },
] as const

export interface ServerPushCapabilityFlags {
  portal_workflow?: boolean
  external_quote_received?: boolean
  whatsapp_message_received?: boolean
  mailbox_email_received?: boolean
}

/**
 * Checks whether a notification event kind is genuinely backed by server push.
 * Returns `false` by default for WhatsApp, Mailbox, and External Quotations unless
 * explicitly enabled by verified server capability telemetry.
 */
export function isServerPushEventEnabled(
  kind: StaffNotificationEventKind,
  serverCapabilities?: ServerPushCapabilityFlags | null,
): boolean {
  const audit = SERVER_NOTIFICATION_EVENT_AUDIT.find((entry) => entry.kind === kind)
  if (!audit) return false
  if (serverCapabilities && typeof serverCapabilities[kind] === "boolean") {
    return Boolean(serverCapabilities[kind])
  }
  return audit.serverPushAvailable && audit.enabledByDefault
}

export interface NotificationPreviewInput {
  eventType?: string | null
  rawTitle?: string | null
  rawBody?: string | null
  locale: AppLocale
  hideSensitivePreview?: boolean
}

export interface SanitizedNotificationPreview {
  title: string
  body: string
  redacted: boolean
  lockscreenVisibility: "PRIVATE"
  reason: "privacy_guard_active" | "sensitive_content_detected" | "safe_public_copy"
}

const SENSITIVE_PREVIEW_PATTERNS: readonly RegExp[] = [
  /\b(?:otp|passcode|verification\s*code|رمز\s*التحقق|كود\s*التحقق)\b/i,
  /\b\d{4,8}\b(?=.*(?:otp|code|verify|تحقق|رمز|كود))|(?:otp|code|verify|تحقق|رمز|كود)[^\d]{0,16}\b\d{4,8}\b/i,
  /\b(?:bearer\s+[a-z0-9._-]+|password|secret|token)\b/i,
  /\b(?:egp|usd|eur|ج\.م|جنيه|دولار)\s*[\d,]+(?:\.\d+)?\b|\b[\d,]+(?:\.\d+)?\s*(?:egp|usd|eur|ج\.م|جنيه|دولار)\b/i,
  /(?:\+?\d[\d\s-]{8,14}\d)/,
  /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i,
]

const ALWAYS_PRIVATE_EVENT_TYPES = new Set([
  "whatsapp_message",
  "whatsapp_message_received",
  "mailbox_email",
  "mailbox_email_received",
  "external_quote",
  "external_quote_received",
  "invoice_issued",
  "invoice_update_internal",
  "message_received",
  "chat_message",
  "document_expiring",
  "document_rejected",
  "document_expiring_or_rejected",
  "auth_otp",
])

function buildSafeGenericPreview(
  eventType: string | null | undefined,
  locale: AppLocale,
): { title: string; body: string } {
  const ar = locale === "ar"
  const normalized = (eventType ?? "").trim().toLowerCase()
  switch (normalized) {
    case "whatsapp_message":
    case "whatsapp_message_received":
      return ar
        ? {
            title: "رسالة واتساب جديدة",
            body: "وصلت رسالة جديدة في صندوق واتساب الشركة. افتح التطبيق للعرض.",
          }
        : {
            title: "New WhatsApp message",
            body: "A new message arrived in the company WhatsApp inbox. Open the app to view.",
          }
    case "mailbox_email":
    case "mailbox_email_received":
      return ar
        ? {
            title: "بريد عمل جديد",
            body: "وصلت رسالة جديدة إلى بريدك الوظيفي. افتح التطبيق للاطلاع.",
          }
        : {
            title: "New work email",
            body: "You received a new email in your staff mailbox. Open the app to read.",
          }
    case "external_quote":
    case "external_quote_received":
      return ar
        ? {
            title: "طلب عرض سعر خارجي جديد",
            body: "يوجد طلب تسعير جديد في قائمة العروض الخارجية. افتح التطبيق للمراجعة.",
          }
        : {
            title: "New external quotation request",
            body: "A new inquiry arrived in external quotations. Open the app to review.",
          }
    case "invoice_issued":
    case "invoice_update_internal":
      return ar
        ? {
            title: "تحديث فاتورة",
            body: "يوجد تحديث مالي جديد على حسابك. افتح التطبيق لعرض التفاصيل.",
          }
        : {
            title: "Invoice update",
            body: "There is a new invoice update on your account. Open the app to view.",
          }
    case "quote_created":
    case "new_quote":
      return ar
        ? {
            title: "عرض سعر جديد",
            body: "صدر عرض سعر جديد لطلبك. افتح التطبيق للمراجعة.",
          }
        : {
            title: "New quote available",
            body: "A new quote is ready for your request. Open the app to review.",
          }
    case "quote_expiring":
      return ar
        ? {
            title: "قرب انتهاء عرض سعر",
            body: "يقترب موعد انتهاء صلاحية أحد عروض الأسعار. افتح التطبيق للمراجعة.",
          }
        : {
            title: "Quote expiring soon",
            body: "One of your quotes is nearing expiration. Open the app to review.",
          }
    case "milestone_completed":
    case "tracking_update":
      return ar
        ? {
            title: "تحديث مرحلة شحنة",
            body: "اكتملت مرحلة جديدة في شحنتك. افتح التطبيق لعرض التفاصيل.",
          }
        : {
            title: "Shipment milestone update",
            body: "A new milestone was completed on your shipment. Open the app to view.",
          }
    case "ucr_or_documents_required":
    case "documents_required":
    case "document_expiring":
    case "document_rejected":
    case "document_expiring_or_rejected":
      return ar
        ? {
            title: "تحديث مستندات",
            body: "يوجد تنبيه بخصوص المستندات المطلوبة أو مراجعتها. افتح التطبيق.",
          }
        : {
            title: "Document status alert",
            body: "There is an update regarding required or reviewed documents. Open the app.",
          }
    case "message_received":
    case "chat_message":
      return ar
        ? {
            title: "رسالة جديدة من نايل لينك",
            body: "لديك رسالة جديدة في المحادثات. افتح التطبيق للقراءة.",
          }
        : {
            title: "New message from NileLink",
            body: "You have a new message. Open the app to read.",
          }
    default:
      return ar
        ? {
            title: "إشعار جديد من نايل لينك",
            body: "لديك تحديث جديد. افتح التطبيق لعرض التفاصيل.",
          }
        : {
            title: "New NileLink update",
            body: "You have a new update. Open the app to view details.",
          }
  }
}

export function containsSensitiveNotificationContent(text: string): boolean {
  if (!text) return false
  return SENSITIVE_PREVIEW_PATTERNS.some((pattern) => pattern.test(text))
}

/**
 * Protects lock-screen & OS banner previews so sensitive WhatsApp text, email bodies,
 * OTPs, phone numbers, email addresses, and financial figures are never exposed.
 */
export function sanitizeNotificationPreview(
  input: NotificationPreviewInput,
): SanitizedNotificationPreview {
  const hideSensitive = input.hideSensitivePreview !== false
  const rawTitle = (input.rawTitle ?? "").trim()
  const rawBody = (input.rawBody ?? "").trim()
  const normalizedType = (input.eventType ?? "").trim().toLowerCase()
  const combined = `${rawTitle}\n${rawBody}`

  const hasSensitivePattern = containsSensitiveNotificationContent(combined)
  const isPrivateChannel = ALWAYS_PRIVATE_EVENT_TYPES.has(normalizedType)

  if (hideSensitive && (isPrivateChannel || hasSensitivePattern || !rawTitle || !rawBody)) {
    const safe = buildSafeGenericPreview(input.eventType, input.locale)
    return {
      title: safe.title,
      body: safe.body,
      redacted: true,
      lockscreenVisibility: "PRIVATE",
      reason: hasSensitivePattern ? "sensitive_content_detected" : "privacy_guard_active",
    }
  }

  // Even if preview protection is relaxed by a user, NEVER leak OTPs, tokens, or secrets.
  if (hasSensitivePattern) {
    const safe = buildSafeGenericPreview(input.eventType, input.locale)
    return {
      title: safe.title,
      body: safe.body,
      redacted: true,
      lockscreenVisibility: "PRIVATE",
      reason: "sensitive_content_detected",
    }
  }

  return {
    title: rawTitle || buildSafeGenericPreview(input.eventType, input.locale).title,
    body: rawBody || buildSafeGenericPreview(input.eventType, input.locale).body,
    redacted: false,
    lockscreenVisibility: "PRIVATE",
    reason: "safe_public_copy",
  }
}

export type NotificationAppLifecycleState =
  | "foreground"
  | "background"
  | "cold_start"
  | "account_switch"

export interface NotificationTapResolutionInput {
  appLifecycleState: NotificationAppLifecycleState
  platform: "android" | "ios"
  session: SessionBootstrapSnapshot
  activeUserId: string | null
  staffCapabilities?: StaffCapabilities | null
  rawDeepLink: string | null | undefined
  notificationId?: string | null
  payloadTargetUserId?: string | null
  payloadEventType?: string | null
}

export type NotificationTapDecisionStatus =
  | "allowed"
  | "defer_until_signin"
  | "blocked_wrong_account"
  | "blocked_unauthorized_role"
  | "blocked_missing_permission"
  | "fallback_inbox"
  | "ignored"

export interface NotificationTapResolution {
  status: NotificationTapDecisionStatus
  route: AppRouteId | null
  targetEntityType: ParsedDeepLinkDestination["entityType"] | null
  targetEntityId: string | null
  parsedDestination: ParsedDeepLinkDestination | null
  shouldMarkRead: boolean
  clearPendingDeepLink: boolean
  bannerAr: string | null
  bannerEn: string | null
}

/**
 * Resolves an OS notification tap across Foreground, Background, Cold-Start/Terminated,
 * and Account-Switch states with strict account ownership, role, and staff permission checks.
 */
export function resolveNotificationTapForActiveAccount(
  input: NotificationTapResolutionInput,
): NotificationTapResolution {
  const trimmedUrl = (input.rawDeepLink ?? "").trim()
  const targetUserId = (input.payloadTargetUserId ?? "").trim() || null
  const activeUserId = (input.activeUserId ?? "").trim() || null
  const notificationId = (input.notificationId ?? "").trim() || null

  // 1. Account-Switch Ownership Verification (MOB-058 strict guard):
  // If a notification was issued for Account A (`payloadTargetUserId`) and the active session
  // is now Account B (`activeUserId`), BLOCK immediately — never open screen or mark read!
  if (
    input.session.status === "authenticated" &&
    targetUserId &&
    activeUserId &&
    targetUserId !== activeUserId
  ) {
    return {
      status: "blocked_wrong_account",
      route: getHomeRouteForRole(input.session.role),
      targetEntityType: null,
      targetEntityId: null,
      parsedDestination: null,
      shouldMarkRead: false,
      clearPendingDeepLink: true,
      bannerAr:
        "هذا الإشعار يخص حسابًا آخر تم تسجيل الخروج منه. تم الحفاظ على حسابك الحالي دون فتح محتوى الحساب السابق.",
      bannerEn:
        "This notification belongs to a different signed-out account. Stayed safely on your active account.",
    }
  }

  if (!trimmedUrl) {
    if (input.session.status === "authenticated") {
      return {
        status: "fallback_inbox",
        route: "portal_notifications",
        targetEntityType: null,
        targetEntityId: null,
        parsedDestination: null,
        shouldMarkRead: Boolean(notificationId),
        clearPendingDeepLink: true,
        bannerAr: null,
        bannerEn: null,
      }
    }
    return {
      status: "ignored",
      route: null,
      targetEntityType: null,
      targetEntityId: null,
      parsedDestination: null,
      shouldMarkRead: false,
      clearPendingDeepLink: false,
      bannerAr: null,
      bannerEn: null,
    }
  }

  const parsed = parseDeepLinkDestination(trimmedUrl)
  if (!parsed) {
    if (input.session.status === "authenticated") {
      return {
        status: "fallback_inbox",
        route: "portal_notifications",
        targetEntityType: null,
        targetEntityId: null,
        parsedDestination: null,
        shouldMarkRead: Boolean(notificationId),
        clearPendingDeepLink: true,
        bannerAr: null,
        bannerEn: null,
      }
    }
    return {
      status: "ignored",
      route: null,
      targetEntityType: null,
      targetEntityId: null,
      parsedDestination: null,
      shouldMarkRead: false,
      clearPendingDeepLink: false,
      bannerAr: null,
      bannerEn: null,
    }
  }

  // 2. Public routes (e.g., Legal pages / Settings / Guest) work even when signed out.
  if (parsed.requiredAudience === "public") {
    return {
      status: "allowed",
      route: parsed.targetRoute,
      targetEntityType: parsed.entityType ?? null,
      targetEntityId: parsed.entityId ?? null,
      parsedDestination: parsed,
      shouldMarkRead: false,
      clearPendingDeepLink: true,
      bannerAr: null,
      bannerEn: null,
    }
  }

  // 3. Unauthenticated user -> defer destination until sign-in (cold-start or background tap).
  if (input.session.status !== "authenticated") {
    return {
      status: "defer_until_signin",
      route: "auth_signin",
      targetEntityType: parsed.entityType ?? null,
      targetEntityId: parsed.entityId ?? null,
      parsedDestination: parsed,
      shouldMarkRead: false,
      clearPendingDeepLink: false,
      bannerAr: null,
      bannerEn: null,
    }
  }

  // 4. Role audience verification (Customer vs Staff/Admin).
  const bootstrapDecision = resolvePostBootstrapRoute({
    onboardingCompleted: true,
    session: input.session,
    pendingDestination: parsed,
  })
  if (bootstrapDecision.deniedReason === "unauthorized_role_link") {
    return {
      status: "blocked_unauthorized_role",
      route: bootstrapDecision.route,
      targetEntityType: null,
      targetEntityId: null,
      parsedDestination: parsed,
      shouldMarkRead: false,
      clearPendingDeepLink: true,
      bannerAr: "لا تملك صلاحية فتح هذا الرابط من نوع حسابك الحالي.",
      bannerEn: "Your current account role is not authorized to open this notification link.",
    }
  }

  // 5. Granular staff capability verification (MOB-043 / MOB-044 / MOB-051 / MOB-056).
  const caps = input.staffCapabilities ?? null
  if (parsed.targetRoute === "staff_whatsapp_inbox") {
    if (caps && !caps.canAccessWhatsApp) {
      return {
        status: "blocked_missing_permission",
        route: "staff_home",
        targetEntityType: null,
        targetEntityId: null,
        parsedDestination: parsed,
        shouldMarkRead: false,
        clearPendingDeepLink: true,
        bannerAr: "صلاحية صندوق واتساب غير مفعّلة لهذا الحساب.",
        bannerEn: "WhatsApp inbox permission is not enabled for this staff account.",
      }
    }
    return {
      status: "allowed",
      route: "staff_whatsapp_inbox",
      targetEntityType: "admin",
      targetEntityId: parsed.entityId ?? null,
      parsedDestination: parsed,
      shouldMarkRead: Boolean(notificationId),
      clearPendingDeepLink: true,
      bannerAr: null,
      bannerEn: null,
    }
  }

  if (parsed.targetRoute === "staff_mailbox") {
    if (caps && !caps.canAccessMailbox) {
      return {
        status: "blocked_missing_permission",
        route: "staff_home",
        targetEntityType: null,
        targetEntityId: null,
        parsedDestination: parsed,
        shouldMarkRead: false,
        clearPendingDeepLink: true,
        bannerAr: "صلاحية صندوق البريد غير مفعّلة لهذا الحساب.",
        bannerEn: "Staff mailbox permission is not enabled for this account.",
      }
    }
    return {
      status: "allowed",
      route: "staff_mailbox",
      targetEntityType: "admin",
      targetEntityId: parsed.entityId ?? null,
      parsedDestination: parsed,
      shouldMarkRead: Boolean(notificationId),
      clearPendingDeepLink: true,
      bannerAr: null,
      bannerEn: null,
    }
  }

  if (parsed.targetRoute === "staff_external_quotations") {
    if (caps && !caps.canReplyExternalQuotes) {
      return {
        status: "blocked_missing_permission",
        route: "staff_home",
        targetEntityType: null,
        targetEntityId: null,
        parsedDestination: parsed,
        shouldMarkRead: false,
        clearPendingDeepLink: true,
        bannerAr: "صلاحية عروض الأسعار الخارجية غير مفعّلة لهذا الحساب.",
        bannerEn: "External quotations permission is not enabled for this staff account.",
      }
    }
    return {
      status: "allowed",
      route: "staff_external_quotations",
      targetEntityType: "admin",
      targetEntityId: parsed.entityId ?? null,
      parsedDestination: parsed,
      shouldMarkRead: Boolean(notificationId),
      clearPendingDeepLink: true,
      bannerAr: null,
      bannerEn: null,
    }
  }

  if (parsed.targetRoute === "staff_accounting") {
    if (caps && !caps.canAccessAccounts) {
      return {
        status: "blocked_missing_permission",
        route: "staff_home",
        targetEntityType: null,
        targetEntityId: null,
        parsedDestination: parsed,
        shouldMarkRead: false,
        clearPendingDeepLink: true,
        bannerAr: "صلاحية الحسابات والفواتير غير مفعّلة لهذا الحساب.",
        bannerEn: "Accounting permission is not enabled for this staff account.",
      }
    }
    return {
      status: "allowed",
      route: "staff_accounting",
      targetEntityType: "accounting",
      targetEntityId: parsed.entityId ?? null,
      parsedDestination: parsed,
      shouldMarkRead: Boolean(notificationId),
      clearPendingDeepLink: true,
      bannerAr: null,
      bannerEn: null,
    }
  }

  if (parsed.targetRoute === "staff_permissions_access") {
    if (caps && caps.role !== "super_admin" && !caps.canManageStaff) {
      return {
        status: "blocked_missing_permission",
        route: "staff_home",
        targetEntityType: null,
        targetEntityId: null,
        parsedDestination: parsed,
        shouldMarkRead: false,
        clearPendingDeepLink: true,
        bannerAr: "إدارة الصلاحيات محصورة بمدير النظام (Super Admin).",
        bannerEn: "Permissions management is restricted to Super Admin.",
      }
    }
    return {
      status: "allowed",
      route: "staff_permissions_access",
      targetEntityType: "admin",
      targetEntityId: parsed.entityId ?? null,
      parsedDestination: parsed,
      shouldMarkRead: Boolean(notificationId),
      clearPendingDeepLink: true,
      bannerAr: null,
      bannerEn: null,
    }
  }

  // 6. Direct customer portal entity routing
  const isCustomer =
    input.session.role === "customer" || input.session.role === "customer_admin"
  if (isCustomer && parsed.entityId) {
    if (parsed.entityType === "invoice") {
      return {
        status: "allowed",
        route: "portal_invoice_detail",
        targetEntityType: "invoice",
        targetEntityId: parsed.entityId,
        parsedDestination: parsed,
        shouldMarkRead: Boolean(notificationId),
        clearPendingDeepLink: true,
        bannerAr: null,
        bannerEn: null,
      }
    }
    if (parsed.entityType === "quote") {
      return {
        status: "allowed",
        route: "portal_quote_detail",
        targetEntityType: "quote",
        targetEntityId: parsed.entityId,
        parsedDestination: parsed,
        shouldMarkRead: Boolean(notificationId),
        clearPendingDeepLink: true,
        bannerAr: null,
        bannerEn: null,
      }
    }
    if (parsed.entityType === "request") {
      return {
        status: "allowed",
        route: "portal_request_detail",
        targetEntityType: "request",
        targetEntityId: parsed.entityId,
        parsedDestination: parsed,
        shouldMarkRead: Boolean(notificationId),
        clearPendingDeepLink: true,
        bannerAr: null,
        bannerEn: null,
      }
    }
    if (parsed.entityType === "document") {
      return {
        status: "allowed",
        route: "portal_documents",
        targetEntityType: "document",
        targetEntityId: parsed.entityId,
        parsedDestination: parsed,
        shouldMarkRead: Boolean(notificationId),
        clearPendingDeepLink: true,
        bannerAr: null,
        bannerEn: null,
      }
    }
  }

  if (parsed.entityType === "message") {
    return {
      status: "allowed",
      route: parsed.entityId ? "portal_chat" : "portal_messages",
      targetEntityType: "message",
      targetEntityId: parsed.entityId ?? null,
      parsedDestination: parsed,
      shouldMarkRead: Boolean(notificationId),
      clearPendingDeepLink: true,
      bannerAr: null,
      bannerEn: null,
    }
  }

  if (parsed.targetRoute === "staff_home") {
    return {
      status: "allowed",
      route: "staff_home",
      targetEntityType: parsed.entityType ?? null,
      targetEntityId: parsed.entityId ?? null,
      parsedDestination: parsed,
      shouldMarkRead: Boolean(notificationId),
      clearPendingDeepLink: true,
      bannerAr: null,
      bannerEn: null,
    }
  }

  return {
    status: "fallback_inbox",
    route: "portal_notifications",
    targetEntityType: parsed.entityType ?? null,
    targetEntityId: parsed.entityId ?? null,
    parsedDestination: parsed,
    shouldMarkRead: Boolean(notificationId),
    clearPendingDeepLink: true,
    bannerAr: null,
    bannerEn: null,
  }
}

export interface StaffBurstAlertInput {
  eventId: string
  targetUserId: string
  eventType: string
  rawTitle: string
  rawBody: string
  deepLink: string
  notificationId?: string
}

export interface StaffNotificationBurstDispatcherOptions {
  debounceWindowMs?: number
  getLocale: () => AppLocale
  getHideSensitivePreview: () => boolean
  getSoundPreferences: () => Pick<NotificationSoundPreferences, "soundEnabled" | "soundChoice">
  isOsPermissionGranted: () => boolean
  scheduleSystemNotification: (notification: ScheduledSystemNotification) => Promise<void> | void
  dismissPresentedNotifications?: () => Promise<void> | void
  now?: () => number
  setTimer?: (fn: () => void, ms: number) => unknown
  clearTimer?: (handle: unknown) => void
}

/**
 * Coordinates grouped local/foreground alerts for the active account:
 * - Applies `sanitizeNotificationPreview` BEFORE scheduling with the OS.
 * - Stamps `targetUserId` and `lockscreenVisibility: "PRIVATE"` in `data`.
 * - Plays `Stamp-362622.wav` STRICTLY ONCE on the final alert of each burst (MOB-041).
 * - Immediately flushes/cancels pending timers & clears OS tray alerts on account switch.
 */
export class StaffNotificationBurstDispatcher {
  private readonly grouper: LocalSmartNotificationGrouper
  private readonly getLocale: () => AppLocale
  private readonly getHideSensitivePreview: () => boolean
  private readonly dismissPresentedNotifications?: () => Promise<void> | void

  constructor(options: StaffNotificationBurstDispatcherOptions) {
    this.getLocale = options.getLocale
    this.getHideSensitivePreview = options.getHideSensitivePreview
    this.dismissPresentedNotifications = options.dismissPresentedNotifications
    this.grouper = new LocalSmartNotificationGrouper({
      debounceWindowMs: options.debounceWindowMs,
      getPreferences: options.getSoundPreferences,
      isOsPermissionGranted: options.isOsPermissionGranted,
      scheduleSystemNotification: options.scheduleSystemNotification,
      now: options.now,
      setTimer: options.setTimer,
      clearTimer: options.clearTimer,
    })
  }

  private toProtectedLocalItem(alert: StaffBurstAlertInput) {
    const preview = sanitizeNotificationPreview({
      eventType: alert.eventType,
      rawTitle: alert.rawTitle,
      rawBody: alert.rawBody,
      locale: this.getLocale(),
      hideSensitivePreview: this.getHideSensitivePreview(),
    })

    return {
      eventId: alert.eventId,
      title: preview.title,
      body: preview.body,
      deepLink: alert.deepLink,
      eventType: alert.eventType,
      data: {
        targetUserId: alert.targetUserId,
        notificationId: alert.notificationId ?? alert.eventId,
        lockscreenVisibility: preview.lockscreenVisibility,
        previewRedacted: preview.redacted ? "true" : "false",
        approvedSoundAsset: APPROVED_SOUND.iosFilename,
      },
    }
  }

  async receiveSingle(alert: StaffBurstAlertInput): Promise<"buffered" | "deduplicated" | "permission_denied"> {
    return this.grouper.receiveSingle(this.toProtectedLocalItem(alert))
  }

  async receiveBurst(alerts: StaffBurstAlertInput[]): Promise<{ delivered: number; deduplicated: number }> {
    return this.grouper.receiveKnownBatch(alerts.map((item) => this.toProtectedLocalItem(item)))
  }

  async flushNow(): Promise<boolean> {
    return this.grouper.flushNow()
  }

  async resetForAccountSwitch(): Promise<void> {
    this.grouper.dispose()
    if (this.dismissPresentedNotifications) {
      await this.dismissPresentedNotifications()
    }
  }
}

export interface Mob058VerificationScenario {
  id: string
  platform: "Android & iOS"
  automatedStatus: "verified" | "requires_real_device"
  titleAr: string
  titleEn: string
  detailAr: string
  detailEn: string
}

/**
 * Automated verification matrix covered by `mob-058-notifications-final-qa.test.mjs`,
 * `mob-015`, `mob-016`, and `mob-041` suites.
 */
export const MOB058_AUTOMATED_SCENARIOS: readonly Mob058VerificationScenario[] = [
  {
    id: "N01",
    platform: "Android & iOS",
    automatedStatus: "verified",
    titleAr: "المقدمة (Foreground) — إخفاء النص الحساس وصوت الختم مرة واحدة",
    titleEn: "Foreground — Preview privacy redaction & single Stamp sound",
    detailAr: "معالج المقدمة لا يكرر الصوت يدويًا ويشغّل Stamp-362622.wav فقط على آخر إشعار بالمجموعة.",
    detailEn: "Foreground handler never doubles sound and rings Stamp-362622.wav only on the final burst item.",
  },
  {
    id: "N02",
    platform: "Android & iOS",
    automatedStatus: "verified",
    titleAr: "الخلفية (Background) — فتح الشاشة الصحيحة لكل مسار",
    titleEn: "Background — Opens exact target screen on tap",
    detailAr: "توجيه مباشر لواتساب بالمحادثة، البريد، العروض الخارجية، الطلبات، الفواتير، العروض، والمستندات.",
    detailEn: "Routes cleanly to WhatsApp thread, Mailbox, External Quotes, Requests, Quotes, Invoices & Docs.",
  },
  {
    id: "N03",
    platform: "Android & iOS",
    automatedStatus: "verified",
    titleAr: "الإغلاق التام (Cold Start / Terminated) — استعادة الوجهة بأمان",
    titleEn: "Terminated Cold-Start — Safe deferred deep-link restoration",
    detailAr: "قراءة الإشعار الابتدائي وتأجيله حتى تسجيل الدخول دون تسريب أي شاشة محمية قبل التحقق.",
    detailEn: "Captures launch notification, defers until auth verification, and never flashes protected screens.",
  },
  {
    id: "N04",
    platform: "Android & iOS",
    automatedStatus: "verified",
    titleAr: "تبديل الحساب (Account A -> B) — منع فتح إشعارات الحساب السابق",
    titleEn: "Account Switch (A -> B) — Blocks stale Account A notifications",
    detailAr: "تطهير الإشعارات المعلّقة وإلغاء تسجيل الجهاز وحظر أي نقر لإشعار يحمل targetUserId مختلفًا.",
    detailEn: "Clears pending tray/timers, revokes device binding, and blocks taps with mismatched targetUserId.",
  },
  {
    id: "N05",
    platform: "Android & iOS",
    automatedStatus: "verified",
    titleAr: "صلاحيات الموظفين والأدوار (RBAC) — منع الروابط غير المخوّلة",
    titleEn: "Role & Staff Permissions — Blocks unauthorized deep links",
    detailAr: "العميل محظور من روابط الموظفين، والمصمم/غير المخوّل محظور من واتساب والبريد والعروض والحسابات.",
    detailEn: "Customers blocked from staff routes; designers/unpermitted staff blocked from WhatsApp/Mail/Quotes/Accounts.",
  },
  {
    id: "N06",
    platform: "Android & iOS",
    automatedStatus: "verified",
    titleAr: "حماية معاينة الرسائل — تنقية شاشة القفل (PRIVATE)",
    titleEn: "Message Preview Privacy — Lock-screen PRIVATE redaction",
    detailAr: "إخفاء رموز OTP ونصوص واتساب ومحتوى الإيميل وأرقام الهواتف والمبالغ المالية من شاشة القفل.",
    detailEn: "Redacts OTPs, WhatsApp messages, email bodies, phones, and monetary values from lock-screen previews.",
  },
] as const

/**
 * Explicit list of checks that CANNOT be verified in web preview or Node tests
 * and MUST be recorded as pending physical Android & iOS device QA.
 */
export const MOB058_REAL_DEVICE_PENDING: readonly Mob058VerificationScenario[] = [
  {
    id: "D01",
    platform: "Android & iOS",
    automatedStatus: "requires_real_device",
    titleAr: "استيقاظ التطبيق المغلق عبر FCM وAPNs الحقيقيين",
    titleEn: "Live FCM (Android) & APNs (iOS) killed-state wakeup",
    detailAr: "يتطلب جهاز Android 13–16 وجهاز iPhone فعلي مع شهادات FCM/APNs منشورة.",
    detailEn: "Requires physical Android 13–16 and iPhone devices with live FCM/APNs delivery.",
  },
  {
    id: "D02",
    platform: "Android & iOS",
    automatedStatus: "requires_real_device",
    titleAr: "سماع صوت الختم Stamp-362622.wav فعليًا مرة واحدة لمجموعة من 3 إشعارات",
    titleEn: "Audible single Stamp-362622.wav playback across a 3-alert burst",
    detailAr: "تأكيد سمعي على سماعة الهاتف أن أول إشعارين صامتان والأخير فقط يصدر صوت الختم بدون تكرار.",
    detailEn: "Hardware audio check confirming items 1–2 stay silent and only item 3 plays Stamp-362622.wav once.",
  },
  {
    id: "D03",
    platform: "Android & iOS",
    automatedStatus: "requires_real_device",
    titleAr: "إخفاء المعاينة على شاشة القفل الفعلية (Android PRIVATE & iOS Lock Screen)",
    titleEn: "Physical lock-screen content hiding (Android PRIVATE & iOS)",
    detailAr: "قفل الشاشة وإرسال تنبيه للتحقق من عدم ظهور نص الرسالة أو المبلغ قبل فتح القفل.",
    detailEn: "Lock device screen and verify no message body or financial figure appears prior to unlock.",
  },
  {
    id: "D04",
    platform: "Android & iOS",
    automatedStatus: "requires_real_device",
    titleAr: "رفض إذن الإشعارات من إعدادات النظام والعودة للتطبيق (POST_NOTIFICATIONS / UNUserNotificationCenter)",
    titleEn: "OS permission denial/re-enable roundtrip from Device Settings",
    detailAr: "اختبار حوار الإذن الحقيقي على Android 13+ وiOS والتأكد من تحديث الحالة فور العودة.",
    detailEn: "Verify native permission prompt & automatic status re-check on returning from OS Settings.",
  },
  {
    id: "D05",
    platform: "Android & iOS",
    automatedStatus: "requires_real_device",
    titleAr: "تبديل حساب حقيقي على نفس الجهاز بعد استلام إشعارات في شريط النظام",
    titleEn: "Physical tray cleanup & tap guard after live Account A -> B switch",
    detailAr: "تسجيل الخروج من الحساب A والدخول بالحساب B والتأكد من مسح إشعارات A وعدم فتح أي إشعار متبقٍ.",
    detailEn: "Sign out of Account A -> sign into Account B and confirm OS notification tray clears cleanly.",
  },
] as const
