import test from "node:test"
import assert from "node:assert/strict"
import {
  MOB058_AUTOMATED_SCENARIOS,
  MOB058_REAL_DEVICE_PENDING,
  SERVER_NOTIFICATION_EVENT_AUDIT,
  StaffNotificationBurstDispatcher,
  containsSensitiveNotificationContent,
  isServerPushEventEnabled,
  resolveNotificationTapForActiveAccount,
  sanitizeNotificationPreview,
} from "../src/notifications/staffNotificationRoutingCore.ts"
import { ANDROID_CHANNELS, APPROVED_SOUND } from "../src/notifications/soundConfig.ts"
import { resolveStaffCapabilities } from "../src/staff/teamOverviewCore.ts"

const SUPER_ADMIN_CAPS = resolveStaffCapabilities({ role: "super_admin" })
const FULL_OPS_CAPS = resolveStaffCapabilities({
  role: "staff",
  rawPermissions: {
    staffCategory: "operations",
    canAccessWhatsApp: true,
    canReplyExternalQuotes: true,
  },
})
const ACCOUNTS_CAPS = resolveStaffCapabilities({
  role: "staff",
  rawPermissions: {
    staffCategory: "accounts",
    canAccessAccounts: true,
  },
})
const DESIGNER_CAPS = resolveStaffCapabilities({
  role: "staff",
  rawPermissions: {
    staffCategory: "designer",
    readOnly: true,
  },
})

test("MOB-058-01: Honest server event audit keeps unbacked WhatsApp, Mailbox & External Quote push gated off", () => {
  assert.equal(SERVER_NOTIFICATION_EVENT_AUDIT.length, 4)

  // Portal 7 workflow events are LIVE on server (lib/workflows/runtime.ts -> mobile-dispatch.ts)
  assert.equal(isServerPushEventEnabled("portal_workflow"), true)

  // External Quotes (D1 row only), WhatsApp (polling only), Mailbox (IMAP polling only) MUST NOT be enabled by default
  assert.equal(isServerPushEventEnabled("external_quote_received"), false)
  assert.equal(isServerPushEventEnabled("whatsapp_message_received"), false)
  assert.equal(isServerPushEventEnabled("mailbox_email_received"), false)

  // Explicit verified server capability override can opt them in cleanly once server emits them
  assert.equal(
    isServerPushEventEnabled("whatsapp_message_received", { whatsapp_message_received: true }),
    true,
  )
  assert.equal(
    isServerPushEventEnabled("mailbox_email_received", { mailbox_email_received: false }),
    false,
  )

  // Verify every unbacked event documents the exact server prerequisite
  for (const entry of SERVER_NOTIFICATION_EVENT_AUDIT) {
    if (!entry.serverPushAvailable) {
      assert.ok(entry.requiredServerWorkAr && entry.requiredServerWorkAr.length > 10)
      assert.ok(entry.requiredServerWorkEn && entry.requiredServerWorkEn.length > 10)
    }
  }
})

test("MOB-058-02: Foreground, Background & Cold-Start tap routing across Android and iOS opens exact screens", () => {
  const platforms = ["android", "ios"]
  const states = ["foreground", "background", "cold_start"]

  for (const platform of platforms) {
    for (const appLifecycleState of states) {
      const wa = resolveNotificationTapForActiveAccount({
        appLifecycleState,
        platform,
        session: { status: "authenticated", role: "staff" },
        activeUserId: "usr_ops_1",
        staffCapabilities: FULL_OPS_CAPS,
        rawDeepLink: "nilelink://admin/whatsapp/wa_conv_42",
        notificationId: "notif_wa_42",
        payloadTargetUserId: "usr_ops_1",
        payloadEventType: "whatsapp_message_received",
      })
      assert.equal(wa.status, "allowed")
      assert.equal(wa.route, "staff_whatsapp_inbox")
      assert.equal(wa.targetEntityId, "wa_conv_42")
      assert.equal(wa.shouldMarkRead, true)

      const mail = resolveNotificationTapForActiveAccount({
        appLifecycleState,
        platform,
        session: { status: "authenticated", role: "staff" },
        activeUserId: "usr_ops_1",
        staffCapabilities: FULL_OPS_CAPS,
        rawDeepLink: "nilelink://admin/mailbox/uid_881",
        notificationId: "notif_mail_881",
        payloadTargetUserId: "usr_ops_1",
      })
      assert.equal(mail.status, "allowed")
      assert.equal(mail.route, "staff_mailbox")
      assert.equal(mail.targetEntityId, "uid_881")

      const extQuote = resolveNotificationTapForActiveAccount({
        appLifecycleState,
        platform,
        session: { status: "authenticated", role: "staff" },
        activeUserId: "usr_ops_1",
        staffCapabilities: FULL_OPS_CAPS,
        rawDeepLink: "nilelink://admin/external-quotations/ext_19",
        notificationId: "extquote:ext_19:usr_ops_1",
        payloadTargetUserId: "usr_ops_1",
      })
      assert.equal(extQuote.status, "allowed")
      assert.equal(extQuote.route, "staff_external_quotations")
      assert.equal(extQuote.targetEntityId, "ext_19")

      const accounting = resolveNotificationTapForActiveAccount({
        appLifecycleState,
        platform,
        session: { status: "authenticated", role: "staff" },
        activeUserId: "usr_acc_1",
        staffCapabilities: ACCOUNTS_CAPS,
        rawDeepLink: "nilelink://admin/accounting/inv_77",
        notificationId: "notif_acc_77",
        payloadTargetUserId: "usr_acc_1",
      })
      assert.equal(accounting.status, "allowed")
      assert.equal(accounting.route, "staff_accounting")
      assert.equal(accounting.targetEntityId, "inv_77")

      const customerInvoice = resolveNotificationTapForActiveAccount({
        appLifecycleState,
        platform,
        session: { status: "authenticated", role: "customer_admin" },
        activeUserId: "usr_cust_a",
        rawDeepLink: "nilelink://invoices/inv_901",
        notificationId: "notif_inv_901",
        payloadTargetUserId: "usr_cust_a",
      })
      assert.equal(customerInvoice.status, "allowed")
      assert.equal(customerInvoice.route, "portal_invoice_detail")
      assert.equal(customerInvoice.targetEntityId, "inv_901")
    }
  }

  // Unauthenticated cold-start defers protected links to sign-in, while public legal links open directly
  const coldDeferred = resolveNotificationTapForActiveAccount({
    appLifecycleState: "cold_start",
    platform: "ios",
    session: { status: "unauthenticated", role: null },
    activeUserId: null,
    rawDeepLink: "nilelink://quotes/qt_55",
    notificationId: "notif_qt_55",
  })
  assert.equal(coldDeferred.status, "defer_until_signin")
  assert.equal(coldDeferred.route, "auth_signin")
  assert.equal(coldDeferred.shouldMarkRead, false)

  const publicLegal = resolveNotificationTapForActiveAccount({
    appLifecycleState: "cold_start",
    platform: "android",
    session: { status: "unauthenticated", role: null },
    activeUserId: null,
    rawDeepLink: "nilelink://legal/data-deletion",
  })
  assert.equal(publicLegal.status, "allowed")
  assert.equal(publicLegal.route, "legal_document")
  assert.equal(publicLegal.targetEntityId, "data-deletion")
})

test("MOB-058-03: Account Switch (A -> B) blocks stale Account A notifications and clears pending timers", async () => {
  for (const platform of ["android", "ios"]) {
    const blocked = resolveNotificationTapForActiveAccount({
      appLifecycleState: "account_switch",
      platform,
      session: { status: "authenticated", role: "staff" },
      activeUserId: "usr_staff_b",
      staffCapabilities: FULL_OPS_CAPS,
      rawDeepLink: "nilelink://admin/whatsapp/wa_conv_secret_a",
      notificationId: "notif_from_a",
      payloadTargetUserId: "usr_staff_a",
    })
    assert.equal(blocked.status, "blocked_wrong_account")
    assert.equal(blocked.route, "staff_home")
    assert.equal(blocked.targetEntityId, null)
    assert.equal(blocked.shouldMarkRead, false)
    assert.equal(blocked.clearPendingDeepLink, true)
    assert.ok(blocked.bannerAr && blocked.bannerEn)
  }

  // Pending Account A debounce timer must NEVER emit after resetForAccountSwitch()
  const scheduled = []
  let dismissedCount = 0
  let pendingCallback = null
  let clearedCount = 0

  const dispatcher = new StaffNotificationBurstDispatcher({
    debounceWindowMs: 1000,
    getLocale: () => "ar",
    getHideSensitivePreview: () => true,
    getSoundPreferences: () => ({ soundEnabled: true, soundChoice: "nilelink_stamp" }),
    isOsPermissionGranted: () => true,
    scheduleSystemNotification: (item) => {
      scheduled.push(item)
    },
    dismissPresentedNotifications: () => {
      dismissedCount += 1
    },
    setTimer: (fn) => {
      pendingCallback = fn
      return "timer_a_1"
    },
    clearTimer: () => {
      clearedCount += 1
      pendingCallback = null
    },
  })

  const status = await dispatcher.receiveSingle({
    eventId: "wa_evt_a_1",
    targetUserId: "usr_staff_a",
    eventType: "whatsapp_message_received",
    rawTitle: "+201012345678",
    rawBody: "Sensitive message for Account A",
    deepLink: "nilelink://admin/whatsapp/wa_1",
  })
  assert.equal(status, "buffered")

  await dispatcher.resetForAccountSwitch()
  assert.equal(dismissedCount, 1)
  assert.equal(clearedCount, 1)
  assert.equal(pendingCallback, null)
  assert.equal(scheduled.length, 0)
})

test("MOB-058-04: Role and granular staff permission guards block unauthorized notification targets", () => {
  const staffLinks = [
    "nilelink://admin/whatsapp/wa_1",
    "nilelink://admin/mailbox/uid_2",
    "nilelink://admin/external-quotations/ext_3",
    "nilelink://admin/accounting/inv_4",
    "nilelink://admin/permissions",
  ]

  // Customer is blocked from every staff/admin link
  for (const link of staffLinks) {
    const res = resolveNotificationTapForActiveAccount({
      appLifecycleState: "background",
      platform: "android",
      session: { status: "authenticated", role: "customer_admin" },
      activeUserId: "usr_cust_1",
      rawDeepLink: link,
      notificationId: "notif_denied_cust",
      payloadTargetUserId: "usr_cust_1",
    })
    assert.equal(res.status, "blocked_unauthorized_role")
    assert.equal(res.route, "customer_home")
    assert.equal(res.shouldMarkRead, false)
  }

  // Designer / read-only staff is blocked from WhatsApp, External Quotes, Accounting & Permissions
  const designerBlockedLinks = [
    "nilelink://admin/whatsapp/wa_1",
    "nilelink://admin/external-quotations/ext_3",
    "nilelink://admin/accounting/inv_4",
    "nilelink://admin/permissions",
  ]
  for (const link of designerBlockedLinks) {
    const res = resolveNotificationTapForActiveAccount({
      appLifecycleState: "foreground",
      platform: "ios",
      session: { status: "authenticated", role: "staff" },
      activeUserId: "usr_designer_1",
      staffCapabilities: DESIGNER_CAPS,
      rawDeepLink: link,
      notificationId: "notif_denied_designer",
      payloadTargetUserId: "usr_designer_1",
    })
    assert.equal(res.status, "blocked_missing_permission")
    assert.equal(res.route, "staff_home")
    assert.equal(res.shouldMarkRead, false)
  }

  // Operations staff without Accounting permission is strictly blocked from Accounting links
  const opsBlockedAccounting = resolveNotificationTapForActiveAccount({
    appLifecycleState: "background",
    platform: "android",
    session: { status: "authenticated", role: "staff" },
    activeUserId: "usr_ops_1",
    staffCapabilities: FULL_OPS_CAPS,
    rawDeepLink: "nilelink://admin/accounting/inv_4",
    payloadTargetUserId: "usr_ops_1",
  })
  assert.equal(opsBlockedAccounting.status, "blocked_missing_permission")
  assert.equal(opsBlockedAccounting.route, "staff_home")

  // Staff member with mailbox capability disabled is blocked from Mailbox links
  const blockedMailbox = resolveNotificationTapForActiveAccount({
    appLifecycleState: "foreground",
    platform: "ios",
    session: { status: "authenticated", role: "staff" },
    activeUserId: "usr_no_mail",
    staffCapabilities: { ...DESIGNER_CAPS, canAccessMailbox: false },
    rawDeepLink: "nilelink://admin/mailbox/uid_2",
    payloadTargetUserId: "usr_no_mail",
  })
  assert.equal(blockedMailbox.status, "blocked_missing_permission")
  assert.equal(blockedMailbox.route, "staff_home")

  // Super Admin can open permissions link
  const superAdminPerms = resolveNotificationTapForActiveAccount({
    appLifecycleState: "foreground",
    platform: "android",
    session: { status: "authenticated", role: "super_admin" },
    activeUserId: "usr_super_1",
    staffCapabilities: SUPER_ADMIN_CAPS,
    rawDeepLink: "nilelink://admin/permissions",
    payloadTargetUserId: "usr_super_1",
  })
  assert.equal(superAdminPerms.status, "allowed")
  assert.equal(superAdminPerms.route, "staff_permissions_access")
})

test("MOB-058-05: Lock-screen preview privacy guard redacts WhatsApp text, emails, OTPs, phones & amounts", () => {
  const waSafeAr = sanitizeNotificationPreview({
    eventType: "whatsapp_message_received",
    rawTitle: "عميل +201099887766",
    rawBody: "المبلغ 48,500 EGP وبوليصة BL-9921",
    locale: "ar",
    hideSensitivePreview: true,
  })
  assert.equal(waSafeAr.redacted, true)
  assert.equal(waSafeAr.lockscreenVisibility, "PRIVATE")
  assert.equal(waSafeAr.body.includes("48,500"), false)
  assert.equal(waSafeAr.title.includes("+201099887766"), false)

  // Even if preview hiding is turned off, OTP codes & secrets MUST STILL be redacted!
  const otpProtected = sanitizeNotificationPreview({
    eventType: "general",
    rawTitle: "NileLink Verification",
    rawBody: "Your OTP verification code is 842910 — do not share",
    locale: "en",
    hideSensitivePreview: false,
  })
  assert.equal(otpProtected.redacted, true)
  assert.equal(otpProtected.body.includes("842910"), false)
  assert.equal(containsSensitiveNotificationContent("Bearer eyJhbGciOiJIUzI1NiJ9.secret"), true)
  assert.equal(containsSensitiveNotificationContent("client@delta-logistics.eg"), true)

  // Benign generic status update passes when preview hiding is relaxed
  const benign = sanitizeNotificationPreview({
    eventType: "milestone_completed",
    rawTitle: "Shipment update",
    rawBody: "Customs stage completed",
    locale: "en",
    hideSensitivePreview: false,
  })
  assert.equal(benign.redacted, false)
  assert.equal(benign.lockscreenVisibility, "PRIVATE")
})

test("MOB-058-06: Burst of 3 notifications plays Stamp-362622.wav strictly once & respects OS permissions/mute", async () => {
  const delivered = []
  let permissionGranted = true
  let soundEnabled = true

  const dispatcher = new StaffNotificationBurstDispatcher({
    getLocale: () => "en",
    getHideSensitivePreview: () => true,
    getSoundPreferences: () => ({ soundEnabled, soundChoice: "nilelink_stamp" }),
    isOsPermissionGranted: () => permissionGranted,
    scheduleSystemNotification: (n) => {
      delivered.push(n)
    },
  })

  const res = await dispatcher.receiveBurst([
    {
      eventId: "burst_1",
      targetUserId: "usr_ops_1",
      eventType: "whatsapp_message_received",
      rawTitle: "+201011112222",
      rawBody: "First secret message",
      deepLink: "nilelink://admin/whatsapp/wa_1",
    },
    {
      eventId: "burst_2",
      targetUserId: "usr_ops_1",
      eventType: "mailbox_email_received",
      rawTitle: "vip@client.eg",
      rawBody: "Invoice 99,000 USD attached",
      deepLink: "nilelink://admin/mailbox/uid_2",
    },
    {
      eventId: "burst_3",
      targetUserId: "usr_ops_1",
      eventType: "external_quote_received",
      rawTitle: "Delta Trade",
      rawBody: "Need quote for 3 containers",
      deepLink: "nilelink://admin/external-quotations/ext_3",
    },
  ])

  assert.equal(res.delivered, 3)
  assert.equal(delivered.length, 3)

  // Preceding 2 alerts MUST be visible, silent, redacted, and tagged for Account ownership
  for (const item of delivered.slice(0, 2)) {
    assert.equal(item.playSound, false)
    assert.equal(item.isFinalInGroup, false)
    assert.equal(item.androidChannelId, ANDROID_CHANNELS.silentId)
    assert.equal(item.iosSound, undefined)
    assert.equal(item.data.targetUserId, "usr_ops_1")
    assert.equal(item.data.lockscreenVisibility, "PRIVATE")
    assert.equal(item.data.previewRedacted, "true")
    assert.equal(item.data.suppressClientManualSound, "true")
    assert.equal(item.body.includes("secret"), false)
    assert.equal(item.body.includes("99,000"), false)
  }

  // Final alert ONLY rings approved Stamp-362622.wav
  const finalAlert = delivered[2]
  assert.equal(finalAlert.playSound, true)
  assert.equal(finalAlert.isFinalInGroup, true)
  assert.equal(finalAlert.androidChannelId, ANDROID_CHANNELS.stampId)
  assert.equal(finalAlert.iosSound, APPROVED_SOUND.iosFilename)
  assert.equal(delivered.filter((d) => d.playSound).length, 1)

  // OS permission denied -> zero notifications emitted
  delivered.length = 0
  permissionGranted = false
  const deniedRes = await dispatcher.receiveBurst([
    {
      eventId: "burst_denied_1",
      targetUserId: "usr_ops_1",
      eventType: "portal_workflow",
      rawTitle: "Update",
      rawBody: "New status",
      deepLink: "nilelink://requests/req_1",
    },
  ])
  assert.equal(deniedRes.delivered, 0)
  assert.equal(delivered.length, 0)

  // Muted user preference -> visible but 0 sounds
  permissionGranted = true
  soundEnabled = false
  const mutedRes = await dispatcher.receiveBurst([
    {
      eventId: "burst_muted_1",
      targetUserId: "usr_ops_1",
      eventType: "portal_workflow",
      rawTitle: "Update",
      rawBody: "New status",
      deepLink: "nilelink://requests/req_2",
    },
  ])
  assert.equal(mutedRes.delivered, 1)
  assert.equal(delivered[0].playSound, false)
  assert.equal(delivered[0].androidChannelId, ANDROID_CHANNELS.silentId)
  assert.equal(delivered[0].iosSound, undefined)
})

test("MOB-058-07: Real-device pending QA items (D01-D05) are explicitly recorded alongside automated scenarios", () => {
  assert.equal(MOB058_AUTOMATED_SCENARIOS.length, 6)
  assert.equal(MOB058_REAL_DEVICE_PENDING.length, 5)
  for (const item of MOB058_REAL_DEVICE_PENDING) {
    assert.equal(item.automatedStatus, "requires_real_device")
    assert.ok(item.titleAr.length > 5 && item.titleEn.length > 5)
  }
})
