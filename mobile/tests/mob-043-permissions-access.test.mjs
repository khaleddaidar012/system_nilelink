/**
 * MOB-043 — Staff Permissions, Sub-Accounts Isolation & Mobile Session/Origin Compatibility Tests.
 */

import test from "node:test"
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

import {
  buildMobileOriginCompatibilityHeaders,
  canActorManageSubAccounts,
  canActorOperateOnSubAccount,
  createIsolatedWebPreviewAccessMatrix,
  evaluateWhatsAppReplyAccess,
  parseSubAccountsResponse,
  resolveTeamAccessMatrix,
  sanitizeMobileStaffPermissions,
  validateCreateSubAccountDraft,
} from "../src/staff/teamPermissionsCore.ts"
import { NileLinkHttpClient } from "../src/services/apiClientCore.ts"
import { AccountScopeGuard, MOBILE_API_CONTRACT_CATALOG } from "../src/services/apiContract.ts"
import {
  LOGIN_OTP_LENGTH,
  LOGIN_OTP_PURPOSE,
  LOGIN_OTP_RESEND_COOLDOWN_SEC,
  extractSessionFromAuthMe,
} from "../src/auth/authSessionCore.ts"
import { canAccessRoute, parseDeepLinkDestination } from "../src/navigation/routingCore.ts"
import { ANDROID_CHANNELS, APPROVED_SOUND } from "../src/notifications/soundConfig.ts"

const mobileRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

test("MOB-043 AC #1: two accounts with different permissions never expose each other's data or modules", () => {
  // Account A: Operations + WhatsApp agent (zero accounting, zero external quotes)
  const opsMatrix = resolveTeamAccessMatrix({
    userId: "usr_ops_a",
    fullName: "Ahmed Ops",
    email: "ops@nilelinklogistics.com",
    role: "staff",
    status: "active",
    rawPermissions: {
      staffCategory: "operations",
      canReviewDocuments: true,
      canViewShipmentData: true,
      canAccessAccounts: true, // Even if spoofed in raw payload, operations MUST have zero finance access!
      createInvoice: true,
      canReplyExternalQuotes: false,
    },
    channels: { whatsappConnected: true, whatsappHasMembership: true, whatsappUnread: 3, mailboxConnected: true },
    isNativeClient: true,
  })

  // Account B: Accounts staff (accounting only, zero WhatsApp membership, zero documents, zero external quotes)
  const accMatrix = resolveTeamAccessMatrix({
    userId: "usr_acc_b",
    fullName: "Karim Accounts",
    email: "accounts@nilelinklogistics.com",
    role: "staff",
    status: "active",
    rawPermissions: {
      staffCategory: "accounts",
      canAccessAccounts: true,
      createInvoice: true,
      editInvoice: true,
      canReviewDocuments: false,
      canViewShipmentData: false,
      canReplyExternalQuotes: false,
    },
    channels: { whatsappConnected: false, whatsappHasMembership: false, mailboxConnected: true },
    isNativeClient: true,
  })

  const opsByKey = new Map(opsMatrix.modules.map((m) => [m.moduleKey, m]))
  const accByKey = new Map(accMatrix.modules.map((m) => [m.moduleKey, m]))

  // Operations sees WhatsApp & Docs, NEVER Accounting or External Quotes
  assert.equal(opsByKey.get("whatsapp_inbox")?.canRead, true)
  assert.equal(opsByKey.get("whatsapp_inbox")?.canReply, true)
  assert.equal(opsByKey.get("document_review")?.canRead, true)
  assert.equal(opsByKey.get("accounting")?.canRead, false)
  assert.equal(opsByKey.get("accounting")?.canReply, false)
  assert.equal(opsByKey.get("external_quotations")?.canRead, false)

  // Accounts sees Accounting, NEVER Operations Docs or WhatsApp without membership
  assert.equal(accByKey.get("accounting")?.canRead, true)
  assert.equal(accByKey.get("accounting")?.canReply, true)
  assert.equal(accByKey.get("whatsapp_inbox")?.canRead, false)
  assert.equal(accByKey.get("document_review")?.canRead, false)
  assert.equal(accByKey.get("service_requests")?.canRead, false)

  // Switching from Account A to Account B immediately aborts in-flight calls and wipes cache!
  const guard = new AccountScopeGuard()
  guard.setScope({ userId: "usr_ops_a", customerId: null, role: "staff", permissionsHash: "ops" })
  guard.setCached("wa_inbox", [{ id: "conv_1" }])
  const signalA = guard.getSignal()
  assert.equal(signalA.aborted, false)
  assert.equal(guard.getCacheSize(), 1)

  const switched = guard.setScope({ userId: "usr_acc_b", customerId: null, role: "staff", permissionsHash: "acc" })
  assert.equal(switched.switched, true)
  assert.equal(signalA.aborted, true)
  assert.equal(guard.getCacheSize(), 0)
  assert.equal(guard.getCached("wa_inbox"), undefined)
})

test("MOB-043: Read-only Designer has zero reply/write capability and WhatsApp enforces 24h window & assignee", () => {
  const designerPerms = sanitizeMobileStaffPermissions("staff", {
    staffCategory: "designer",
    canSendAlerts: true,
    canReplyExternalQuotes: true,
    createInvoice: true,
  })
  assert.equal(designerPerms.readOnly, true)
  assert.equal(designerPerms.canReplyExternalQuotes, false)
  assert.equal(designerPerms.createInvoice, false)
  assert.equal(designerPerms.canSendAlerts, false)

  const designerMatrix = resolveTeamAccessMatrix({
    userId: "usr_des",
    fullName: "Designer RO",
    email: "design@nilelinklogistics.com",
    role: "staff",
    rawPermissions: { staffCategory: "designer", readOnly: true },
    channels: { whatsappConnected: true, whatsappHasMembership: true, mailboxConnected: true },
    isNativeClient: true,
  })
  // Every single module must have canReply === false for read-only designer!
  for (const mod of designerMatrix.modules) {
    assert.equal(mod.canReply, false, `Designer must never have reply/write on ${mod.moduleKey}`)
  }
  assert.equal(
    designerMatrix.modules.find((m) => m.moduleKey === "whatsapp_inbox")?.canRead,
    false,
    "Designer category is excluded from WhatsApp SQL actor scope",
  )

  // WhatsApp 24-hour window & assignee checks
  const now = Date.UTC(2026, 11, 31, 10, 0, 0)
  assert.equal(
    evaluateWhatsAppReplyAccess({
      role: "staff",
      readOnly: false,
      userId: "u1",
      hasChannelMembership: true,
      conversationState: "open",
      assigneeId: "u1",
      replyUntilMs: now + 3600_000,
      nowMs: now,
    }).canReply,
    true,
  )
  assert.equal(
    evaluateWhatsAppReplyAccess({
      role: "staff",
      readOnly: false,
      userId: "u1",
      hasChannelMembership: true,
      conversationState: "open",
      assigneeId: "u2",
      replyUntilMs: now + 3600_000,
      nowMs: now,
    }).reason,
    "whatsapp_assigned_to_other",
  )
  assert.equal(
    evaluateWhatsAppReplyAccess({
      role: "staff",
      readOnly: false,
      userId: "u1",
      hasChannelMembership: true,
      conversationState: "open",
      assigneeId: "u1",
      replyUntilMs: now - 1000,
      nowMs: now,
    }).reason,
    "whatsapp_reply_window_expired",
  )
})

test("MOB-043: Company sub-account isolation blocks sub-accounts from management & cross-company access", async () => {
  const mainCompanyUser = {
    role: "customer_admin",
    status: "active",
    isSubAccount: false,
    customerId: "cust_company_a",
  }
  const subAccountUser = {
    role: "customer",
    status: "active",
    isSubAccount: true,
    customerId: "cust_company_a",
  }

  assert.equal(canActorManageSubAccounts(mainCompanyUser), true)
  assert.equal(canActorManageSubAccounts(subAccountUser), false)
  assert.equal(canActorOperateOnSubAccount(mainCompanyUser, { customerId: "cust_company_a" }), true)
  assert.equal(canActorOperateOnSubAccount(mainCompanyUser, { customerId: "cust_company_b" }), false)

  // Draft validation mirrors server Zod rules
  const invalidErrors = validateCreateSubAccountDraft(
    { firstName: "A", lastName: "", email: "bad", phone: "", jobTitle: "", password: "123", verifyNow: true },
    "en",
  )
  assert.ok(invalidErrors.firstName && invalidErrors.lastName && invalidErrors.email && invalidErrors.password)

  const parsed = parseSubAccountsResponse({
    subAccounts: [{ id: "sub_1", firstName: "Salma", lastName: "M", email: "s@co.com", status: "active", verifiedByCompany: true }],
  }, "cust_company_a")
  assert.equal(parsed.length, 1)
  assert.equal(parsed[0].verifiedByCompany, true)

  // Client-side guard blocks sub-account from issuing POST/PATCH to /api/portal/sub-accounts
  const guard = new AccountScopeGuard()
  guard.setScope({ userId: "u_sub", customerId: "cust_company_a", role: "customer", isSubAccount: true })
  let fetchCalled = false
  const client = new NileLinkHttpClient({
    baseUrl: "https://nilelinklogistics.com",
    isNativeClient: true,
    scopeGuard: guard,
    fetchImpl: async () => {
      fetchCalled = true
      return new Response("{}", { status: 200 })
    },
  })
  await assert.rejects(
    () => client.updatePortalSubAccount({ subAccountId: "sub_1", action: "suspend" }),
    (err) => err.code === "forbidden" && err.httpStatus === 403,
  )
  assert.equal(fetchCalled, false)

  // Routing strictly isolates staff permissions screen from customers & sub-accounts screen from staff
  assert.equal(canAccessRoute("staff_permissions_access", "staff"), true)
  assert.equal(canAccessRoute("staff_permissions_access", "customer_admin"), false)
  assert.equal(canAccessRoute("portal_sub_accounts", "customer_admin"), true)
  assert.equal(canAccessRoute("portal_sub_accounts", "staff"), false)
  assert.equal(parseDeepLinkDestination("nilelink://staff/permissions")?.targetRoute, "staff_permissions_access")
  assert.equal(parseDeepLinkDestination("nilelink://account/sub-accounts")?.targetRoute, "portal_sub_accounts")
})

test("MOB-043: Native mobile attaches approved Origin on POST/PATCH while Web preserves real CSRF Origin", async () => {
  // Native POST to approved NileLink origin attaches Origin + client header
  const nativePost = buildMobileOriginCompatibilityHeaders({
    baseUrl: "https://nilelinklogistics.com",
    method: "POST",
    isNativeClient: true,
  })
  assert.equal(nativePost.origin, "https://nilelinklogistics.com")
  assert.equal(nativePost["x-nilelink-client"], "mobile-native")

  // Native GET does not need Origin
  const nativeGet = buildMobileOriginCompatibilityHeaders({
    baseUrl: "https://nilelinklogistics.com",
    method: "GET",
    isNativeClient: true,
  })
  assert.deepEqual(nativeGet, {})

  // Unapproved external host NEVER receives an Origin header
  const evilPost = buildMobileOriginCompatibilityHeaders({
    baseUrl: "https://evil.example.com",
    method: "POST",
    isNativeClient: true,
  })
  assert.deepEqual(evilPost, {})

  // Web browser NEVER injects/spoofs Origin header (real browser CSRF check preserved!)
  const webPost = buildMobileOriginCompatibilityHeaders({
    baseUrl: "https://nilelinklogistics.com",
    method: "POST",
    isNativeClient: false,
  })
  assert.deepEqual(webPost, {})

  // End-to-end HTTP client header check on native vs web
  let seenNativeHeaders = {}
  const nativeClient = new NileLinkHttpClient({
    baseUrl: "https://nilelinklogistics.com",
    isNativeClient: true,
    fetchImpl: async (_url, init) => {
      seenNativeHeaders = init?.headers ?? {}
      return new Response(JSON.stringify({ success: true, subAccount: { id: "sub_9", email: "a@b.com" } }), { status: 201 })
    },
  })
  await nativeClient.createPortalSubAccount({
    firstName: "Salma",
    lastName: "Ops",
    email: "salma@company.com",
    password: "Password123!",
  })
  assert.equal(seenNativeHeaders.origin, "https://nilelinklogistics.com")
  assert.equal(seenNativeHeaders["x-nilelink-client"], "mobile-native")

  let seenWebHeaders = {}
  const webClient = new NileLinkHttpClient({
    baseUrl: "https://nilelinklogistics.com",
    isNativeClient: false,
    fetchImpl: async (_url, init) => {
      seenWebHeaders = init?.headers ?? {}
      return new Response(JSON.stringify({ success: true, subAccount: { id: "sub_9", email: "a@b.com" } }), { status: 201 })
    },
  })
  await webClient.createPortalSubAccount({
    firstName: "Salma",
    lastName: "Ops",
    email: "salma@company.com",
    password: "Password123!",
  })
  assert.equal(seenWebHeaders.origin, undefined)
})

test("MOB-043 AC #2: OTP constants, auth extraction, API catalog, and Stamp-362622.wav remain intact", async () => {
  // OTP settings untouched
  assert.equal(LOGIN_OTP_PURPOSE, "login_challenge")
  assert.equal(LOGIN_OTP_LENGTH, 6)
  assert.equal(LOGIN_OTP_RESEND_COOLDOWN_SEC, 45)

  // Session extractor preserves isSubAccount & staffPermissions without mutating them
  const session = extractSessionFromAuthMe({
    authenticated: true,
    user: {
      id: "u_sub_1",
      email: "sub@company.com",
      role: "customer",
      firstName: "Salma",
      lastName: "M",
      status: "active",
      isSubAccount: true,
      verifiedByCompany: true,
    },
    customer: { id: "cust_1", companyName: "Zanaty Co", accountStatus: "active" },
  })
  assert.equal(session?.isSubAccount, true)
  assert.equal(session?.verifiedByCompany, true)

  // Preview presets cleanly represent isolated customer sub-account & staff roles
  const subPreview = createIsolatedWebPreviewAccessMatrix("customer_sub", "ar")
  assert.equal(subPreview.matrix.modules.every((m) => !m.canRead && !m.canReply), true)

  // Contract catalog registers new MOB-043 endpoints
  assert.ok(MOBILE_API_CONTRACT_CATALOG.some((op) => op.id === "portal.subAccounts.list"))
  assert.ok(MOBILE_API_CONTRACT_CATALOG.some((op) => op.id === "admin.whatsapp.summary"))
  assert.ok(MOBILE_API_CONTRACT_CATALOG.some((op) => op.id === "admin.mailbox.status"))
  assert.ok(MOBILE_API_CONTRACT_CATALOG.some((op) => op.id === "admin.externalQuotations.count"))

  // Approved Stamp-362622.wav notification channel intact
  assert.equal(APPROVED_SOUND.androidResourceName, "stamp_362622")
  assert.equal(APPROVED_SOUND.iosFilename, "Stamp-362622.wav")
  assert.equal(ANDROID_CHANNELS.stampId, "nilelink_general_stamp_v1")
  const appConfig = await readFile(path.join(mobileRoot, "app.config.ts"), "utf8")
  assert.match(appConfig, /Stamp-362622\.wav/)
})
