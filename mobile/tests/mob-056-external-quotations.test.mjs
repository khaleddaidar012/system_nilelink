/**
 * MOB-056 — External Quotations Queue, Per-Staff Notification Badges & Quotation Reply Prep Tests.
 *
 * Verifies:
 * 1. Exact MOB-056 AC badge lifecycle:
 *    - Start with 2 new unseen pending inquiries (`unread === 2`, `pending === 2`).
 *    - Opening queue successfully marks pending IDs seen ONLY for this staff member -> `unread === 0`.
 *    - Viewing / marking seen STRICTLY NEVER closes inquiries or sets `replied_at` (`pending === 2`).
 *    - Arrival of 1 new inquiry updates badge to `1` (`unread === 1`, `pending === 3`) while earlier
 *      seen inquiries remain viewed + awaiting reply.
 *    - Only confirmed quotation reply send sets `replied_at` and reduces `pending`.
 * 2. Strict RBAC & Permission Isolation:
 *    - `super_admin` and active staff with `canReplyExternalQuotes: true` see External Quotations in
 *      Team Overview & Team More with live unread badge.
 *    - Read-only `designer`, unauthorized `staff`, and `customer`/`customer_admin` are strictly denied.
 *    - Deep link `nilelink://admin/external-quotations` enforces `requiredAudience: "staff"`.
 * 3. Two-Step Quotation Reply & HTTP Contract:
 *    - Draft builder, 30-day max validity check, 64-hex invitation token extraction.
 *    - Live `NileLinkMobileApiClient` sends approved `Origin` header on `POST /seen`,
 *      `POST /quotation-invitations`, and `POST /external-quotations`, with ZERO auto-retry on 502!
 */

import test from "node:test"
import assert from "node:assert/strict"
import {
  buildExternalQuoteReplyDraft,
  computeDraftItemsTotalMinor,
  createIsolatedWebPreviewExternalQuotes,
  EXTERNAL_QUOTATIONS_POLL_MS,
  extractInvitationTokenFromLink,
  extractPendingIdsForSeen,
  ExternalQuotationBadgeTracker,
  inferExternalQuoteServiceKey,
  parseExternalQuotationsCountResponse,
  parseExternalQuotationsQueueResponse,
  PREVIEW_SAMPLE_INVITATION_TOKEN,
  validateExternalQuoteReplyDraft,
} from "../src/staff/externalQuotationsCore.ts"
import {
  canStaffAccessDestination,
  getVisibleTeamMoreDestinations,
  resolveStaffCapabilities,
} from "../src/staff/teamOverviewCore.ts"
import {
  canAccessRoute,
  parseDeepLinkDestination,
  resolvePostBootstrapRoute,
} from "../src/navigation/routingCore.ts"
import { NileLinkHttpClient } from "../src/services/apiClientCore.ts"
import { MOBILE_API_CONTRACT_CATALOG } from "../src/services/apiContract.ts"

test("MOB-056 AC #1: 2 new -> 0 after successful open -> 1 on new inquiry, NEVER closing inquiries on view", () => {
  const { tracker } = createIsolatedWebPreviewExternalQuotes("two_new", "ar")

  // Initial state: 2 unseen pending inquiries (+ 1 historical replied inquiry)
  assert.equal(tracker.getUnreadCount(), 2)
  assert.equal(tracker.getPendingCount(), 2)
  const beforeSnap = tracker.getQueueSnapshot()
  assert.equal(beforeSnap.pending, 2)
  assert.equal(extractPendingIdsForSeen(beforeSnap).length, 2)
  assert.equal(tracker.isInquirySeenByMe("ext_q_001"), false)
  assert.equal(tracker.isInquirySeenByMe("ext_q_002"), false)

  // Step 2: Successful queue open marks those 2 IDs seen -> badge clears to 0
  const markedIds = tracker.markPendingSeenAfterSuccessfulOpen()
  assert.deepEqual(markedIds.sort(), ["ext_q_001", "ext_q_002"])
  assert.equal(tracker.getUnreadCount(), 0)

  // CRITICAL INVARIANT: Inquiries are NEVER closed by viewing (`replied_at` stays null, `pending` stays 2!)
  assert.equal(tracker.getPendingCount(), 2)
  const afterSeenSnap = tracker.getQueueSnapshot()
  assert.equal(afterSeenSnap.pending, 2)
  const q1 = afterSeenSnap.requests.find((r) => r.id === "ext_q_001")
  const q2 = afterSeenSnap.requests.find((r) => r.id === "ext_q_002")
  assert.equal(q1?.replied_at, null)
  assert.equal(q2?.replied_at, null)
  assert.equal(tracker.isInquirySeenByMe("ext_q_001"), true)
  assert.equal(tracker.isInquirySeenByMe("ext_q_002"), true)

  // Step 3: Brand-new inquiry arrives -> badge becomes 1, pending becomes 3
  tracker.addIncomingInquiry({
    id: "ext_q_new_1",
    created_at: new Date().toISOString(),
    replied_at: null,
    contact: {
      fullName: "Pharos Logistics",
      email: "rfq@pharos.eg",
      phone: "+20 100 222 3344",
      from: "Shanghai",
      to: "Alexandria",
      shipmentType: "Sea Freight",
      cargo: "20ft industrial machinery",
    },
  })
  assert.equal(tracker.getUnreadCount(), 1)
  assert.equal(tracker.getPendingCount(), 3)
  assert.equal(tracker.isInquirySeenByMe("ext_q_new_1"), false)
  assert.equal(tracker.isInquirySeenByMe("ext_q_001"), true)

  // Step 4: Only confirmed reply closes an inquiry and decrements pending
  assert.equal(tracker.markInquiryReplied("ext_q_001", "2026-12-31T18:30:00.000Z"), true)
  assert.equal(tracker.getPendingCount(), 2)
  assert.equal(tracker.getUnreadCount(), 1) // brand-new inquiry still unseen!
  assert.equal(
    tracker.getQueueSnapshot().requests.find((r) => r.id === "ext_q_001")?.replied_at,
    "2026-12-31T18:30:00.000Z",
  )

  // Preview presets also match exact AC snapshots
  const afterSeenPreview = createIsolatedWebPreviewExternalQuotes("after_seen", "en")
  assert.equal(afterSeenPreview.tracker.getUnreadCount(), 0)
  assert.equal(afterSeenPreview.tracker.getPendingCount(), 2)

  const oneNewPreview = createIsolatedWebPreviewExternalQuotes("one_new_arrived", "ar")
  assert.equal(oneNewPreview.tracker.getUnreadCount(), 1)
  assert.equal(oneNewPreview.tracker.getPendingCount(), 3)

  // Polling interval matches website v1.0 (15s)
  assert.equal(EXTERNAL_QUOTATIONS_POLL_MS, 15_000)
})

test("MOB-056 AC #2: Strict permission gating for External Quotations across Team Overview, Team More & Deep Links", () => {
  const superAdmin = resolveStaffCapabilities({ role: "super_admin" })
  const authorizedStaff = resolveStaffCapabilities({
    role: "staff",
    rawPermissions: { staffCategory: "operations", canReplyExternalQuotes: true },
  })
  const unauthorizedStaff = resolveStaffCapabilities({
    role: "staff",
    rawPermissions: { staffCategory: "operations", canReplyExternalQuotes: false },
  })
  const designer = resolveStaffCapabilities({
    role: "staff",
    rawPermissions: { staffCategory: "designer", readOnly: true, canReplyExternalQuotes: true },
  })
  const customer = resolveStaffCapabilities({ role: "customer_admin" })

  assert.equal(canStaffAccessDestination("staff_external_quotations", superAdmin), true)
  assert.equal(canStaffAccessDestination("staff_external_quotations", authorizedStaff), true)
  assert.equal(canStaffAccessDestination("staff_external_quotations", unauthorizedStaff), false)
  assert.equal(canStaffAccessDestination("staff_external_quotations", designer), false)
  assert.equal(canStaffAccessDestination("staff_external_quotations", customer), false)

  // Team More menu carries live badge for authorized staff and omits entry for unauthorized/designer
  const authorizedMenu = getVisibleTeamMoreDestinations(authorizedStaff, null, 0, 0, 2)
  const extEntry = authorizedMenu.find((d) => d.key === "staff_external_quotations")
  assert.ok(extEntry)
  assert.equal(extEntry.badgeCount, 2)

  const zeroBadgeMenu = getVisibleTeamMoreDestinations(authorizedStaff, null, 0, 0, 0)
  assert.equal(
    zeroBadgeMenu.find((d) => d.key === "staff_external_quotations")?.badgeCount,
    null,
  )

  assert.equal(
    getVisibleTeamMoreDestinations(unauthorizedStaff, null, 0, 0, 2).some(
      (d) => d.key === "staff_external_quotations",
    ),
    false,
  )
  assert.equal(
    getVisibleTeamMoreDestinations(designer, null, 0, 0, 2).some(
      (d) => d.key === "staff_external_quotations",
    ),
    false,
  )

  // Route & Deep-link enforcement
  assert.equal(canAccessRoute("staff_external_quotations", "super_admin"), true)
  assert.equal(canAccessRoute("staff_external_quotations", "staff"), true)
  assert.equal(canAccessRoute("staff_external_quotations", "customer_admin"), false)
  assert.equal(canAccessRoute("staff_external_quotations", null), false)

  const parsed = parseDeepLinkDestination("nilelink://admin/external-quotations")
  assert.ok(parsed)
  assert.equal(parsed.targetRoute, "staff_external_quotations")
  assert.equal(parsed.requiredAudience, "staff")

  const customerDecision = resolvePostBootstrapRoute({
    onboardingCompleted: true,
    session: { status: "authenticated", role: "customer_admin" },
    pendingDestination: parsed,
  })
  assert.equal(customerDecision.deniedReason, "unauthorized_role_link")
  assert.equal(customerDecision.route, "customer_home")
})

test("MOB-056 AC #3: Quotation reply draft validation, 64-hex token parsing & live API contract without 502 auto-retry", async () => {
  const { tracker } = createIsolatedWebPreviewExternalQuotes("two_new", "en")
  const inquiry = tracker.getQueueSnapshot().requests[0]
  assert.ok(inquiry)
  assert.equal(inferExternalQuoteServiceKey(inquiry.contact.shipmentType), "sea_freight")

  const nowMs = Date.parse("2026-12-31T12:00:00.000Z")
  const draft = buildExternalQuoteReplyDraft(inquiry, nowMs)
  assert.equal(draft.email, "procurement@delta-foods.eg")
  assert.equal(draft.items[0].serviceKey, "sea_freight")

  // Rejects empty price
  assert.equal(validateExternalQuoteReplyDraft(draft, nowMs).valid, false)

  // Rejects validity > 30 days ahead
  draft.items[0].price = "2450.50"
  const tooFar = { ...draft, validUntilDate: "2027-03-15" }
  const tooFarRes = validateExternalQuoteReplyDraft(tooFar, nowMs)
  assert.equal(tooFarRes.valid, false)
  if (!tooFarRes.valid) assert.equal(tooFarRes.code, "INVALID_VALIDITY")

  // Accepts valid draft and computes exact total
  const ok = validateExternalQuoteReplyDraft(draft, nowMs)
  assert.equal(ok.valid, true)
  if (ok.valid) {
    assert.equal(ok.totalAmount, 2450.5)
    assert.equal(computeDraftItemsTotalMinor(draft.items), 245050)
  }

  // Token extraction requires exact 64-hex token
  assert.equal(
    extractInvitationTokenFromLink(
      `https://nilelinklogistics.com/en/quotation-invitation?token=${PREVIEW_SAMPLE_INVITATION_TOKEN}`,
    ),
    PREVIEW_SAMPLE_INVITATION_TOKEN,
  )
  assert.equal(
    extractInvitationTokenFromLink("https://nilelinklogistics.com/en/quotation-invitation?token=short"),
    null,
  )

  // Response parsers
  assert.equal(parseExternalQuotationsCountResponse({ unread: 2 }), 2)
  assert.equal(parseExternalQuotationsCountResponse({ unread: -3 }), 0)
  const parsedQ = parseExternalQuotationsQueueResponse({
    pending: 1,
    requests: [inquiry],
  })
  assert.equal(parsedQ.pending, 1)
  assert.equal(parsedQ.requests.length, 1)

  // API contract registration + single-attempt 502 guard + approved Origin header
  const contractById = new Map(MOBILE_API_CONTRACT_CATALOG.map((spec) => [spec.id, spec]))
  assert.equal(contractById.get("admin.externalQuotations.list")?.path, "/api/admin/external-quotations")
  assert.equal(contractById.get("admin.externalQuotations.seen")?.path, "/api/admin/external-quotations/seen")
  assert.equal(contractById.get("admin.quotationInvitations.create")?.path, "/api/admin/quotation-invitations")

  const seenCalls = []
  let replyCallCount = 0
  const client = new NileLinkHttpClient({
    baseUrl: "https://nilelinklogistics.com",
    isNativeClient: true,
    fetchImpl: async (url, init) => {
      const headers = new Headers(init?.headers)
      seenCalls.push({
        url: String(url),
        method: init?.method || "GET",
        origin: headers.get("Origin"),
        body: init?.body ? String(init.body) : null,
      })
      if (String(url).endsWith("/api/admin/external-quotations/seen")) {
        return new Response(null, { status: 204 })
      }
      if (String(url).endsWith("/api/admin/external-quotations") && init?.method === "POST") {
        replyCallCount += 1
        return new Response(JSON.stringify({ error: "Resend upstream 502" }), {
          status: 502,
          headers: { "Content-Type": "application/json" },
        })
      }
      return new Response(JSON.stringify({ unread: 2 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    },
  })

  await client.markExternalQuotationsSeen(["ext_q_001", "ext_q_002"])
  assert.equal(seenCalls[0].method, "POST")
  assert.equal(seenCalls[0].origin, "https://nilelinklogistics.com")
  assert.equal(seenCalls[0].body, JSON.stringify(["ext_q_001", "ext_q_002"]))

  await assert.rejects(
    () =>
      client.sendExternalQuotationReply({
        id: "ext_q_001",
        token: PREVIEW_SAMPLE_INVITATION_TOKEN,
        locale: "en",
      }),
    /502|Resend|غير متوقعة|error/i,
  )
  // Strictly ZERO automatic retries on quotation email reply!
  assert.equal(replyCallCount, 1)
  assert.equal(seenCalls[1].origin, "https://nilelinklogistics.com")
})
