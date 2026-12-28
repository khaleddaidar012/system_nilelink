/**
 * MOB-016 — Notifications Inbox, 7-Event Map, Deduplication, Deep-Link Security
 * & Portal SSE Live Stream Unit Tests.
 */

import assert from "node:assert/strict"
import test from "node:test"
import {
  mergeNotificationsDeduplicated,
  normalizePortalNotification,
  parseNotificationDeepLink,
  resolveAuthorizedNotificationTarget,
} from "../src/notifications/notificationsInboxCore.ts"
import {
  parseSseEventsFromBuffer,
  subscribePortalLiveEvents,
} from "../src/notifications/portalEventsClient.ts"

const mockVerifier = {
  async verifyRequest(id) {
    if (id === "req_deleted") return null
    if (id === "req_other_co") throw Object.assign(new Error("Forbidden"), { httpStatus: 403 })
    return { trackingNumber: "NL20260016-1", currentStageAr: "التخليص", currentStageEn: "Cleared" }
  },
  async verifyQuote(id) {
    return {
      quoteNumber: "NL-QT-2026-000016",
      totalAmount: 42000,
      currency: "EGP",
      validUntil: id === "qt_expired" ? "2020-01-01T00:00:00.000Z" : "2029-01-01T00:00:00.000Z",
    }
  },
  async verifyInvoice() {
    return { invoiceNumber: "INV-2026-016", remainingAmount: 15000, currency: "EGP", status: "sent" }
  },
  async verifyDocument() {
    return { title: "Tax Card", rejectionReason: "Expired copy" }
  },
  async verifyMessageThread(id) {
    return { subject: id }
  },
}

test("MOB-016: all 7 notification events normalize to canonical deep links and re-check quote validity", async () => {
  const sevenRaw = [
    { _id: "n1", type: "milestone_completed", title: "Stage done", message: "M1", relatedRequestId: "req_100" },
    { _id: "n2", type: "quote_created", title: "New quote", message: "Q1", relatedQuoteId: "qt_200" },
    { _id: "n3", type: "quote_expiring", title: "Expiring", message: "Q2", relatedQuoteId: "qt_expired" },
    { _id: "n4", type: "ucr_or_documents_required", title: "UCR", message: "Send UCR", relatedThreadId: "thr_300" },
    { _id: "n5", type: "invoice_issued", title: "Invoice", message: "INV", relatedInvoiceId: "inv_400" },
    { _id: "n6", type: "document_expiring_or_rejected", title: "Doc", message: "Rejected", relatedDocumentId: "doc_500" },
    { _id: "n7", type: "message_received", title: "Msg", message: "Hello", relatedThreadId: "thr_600" },
  ]

  const expectedLinks = [
    "nilelink://requests/req_100",
    "nilelink://quotes/qt_200",
    "nilelink://quotes/qt_expired",
    "nilelink://messages/thr_300",
    "nilelink://invoices/inv_400",
    "nilelink://documents/doc_500",
    "nilelink://messages/thr_600",
  ]

  for (let i = 0; i < sevenRaw.length; i += 1) {
    const item = normalizePortalNotification(sevenRaw[i])
    assert.ok(item)
    assert.equal(item.deepLink, expectedLinks[i])

    const resolved = await resolveAuthorizedNotificationTarget({
      rawUrl: item.deepLink,
      authenticated: true,
      role: "customer_admin",
      verifier: mockVerifier,
    })
    assert.equal(resolved.status, "authorized")
    if (i === 2) {
      assert.equal(resolved.verifiedSummary.badgeEn, "Expired")
      assert.ok(resolved.verifiedSummary.recheckNoteEn?.includes("expired"))
    }
  }
})

test("MOB-016: duplicate delivery of same event NEVER adds two items and preserves read state", () => {
  const first = normalizePortalNotification({
    _id: "notif_dup_1",
    eventId: "evt_same_99",
    type: "milestone_completed",
    title: "Cleared",
    message: "Done",
    isRead: true,
    createdAt: "2026-12-26T10:00:00.000Z",
    relatedRequestId: "req_100",
  })
  const duplicateDelivery = normalizePortalNotification({
    _id: "notif_dup_1_retry",
    eventId: "evt_same_99",
    type: "milestone_completed",
    title: "Cleared",
    message: "Done",
    isRead: false,
    createdAt: "2026-12-26T10:00:01.000Z",
    relatedRequestId: "req_100",
  })

  assert.ok(first && duplicateDelivery)
  const merged = mergeNotificationsDeduplicated([first], [duplicateDelivery, first])
  assert.equal(merged.length, 1)
  assert.equal(merged[0].isRead, true)
})

test("MOB-016: unknown/external links, other-company records (403), role mismatches, and deleted records (404) are handled safely", async () => {
  // Unknown / external URLs
  assert.equal(parseNotificationDeepLink("https://evil.example/requests/req_1"), null)
  assert.equal(parseNotificationDeepLink("nilelink://unknown/abc123"), null)
  assert.equal(parseNotificationDeepLink("nilelink://requests/../admin"), null)

  const unknownRes = await resolveAuthorizedNotificationTarget({
    rawUrl: "nilelink://unknown/xyz",
    authenticated: true,
    role: "customer_admin",
    verifier: mockVerifier,
  })
  assert.equal(unknownRes.status, "invalid_link")

  // Unauthenticated -> saves pending destination for post-login resume
  const unauthRes = await resolveAuthorizedNotificationTarget({
    rawUrl: "nilelink://quotes/qt_200",
    authenticated: false,
    role: null,
    verifier: mockVerifier,
  })
  assert.equal(unauthRes.status, "requires_auth")
  assert.equal(unauthRes.pendingUrl, "nilelink://quotes/qt_200")

  // Customer hitting admin link -> forbidden_role
  const roleRes = await resolveAuthorizedNotificationTarget({
    rawUrl: "nilelink://admin/req_secret_staff",
    authenticated: true,
    role: "customer_admin",
    verifier: mockVerifier,
  })
  assert.equal(roleRes.status, "forbidden_role")

  // Other company's record (403) -> forbidden_company (NEVER opens foreign data!)
  const otherCoRes = await resolveAuthorizedNotificationTarget({
    rawUrl: "nilelink://requests/req_other_co",
    authenticated: true,
    role: "customer_admin",
    verifier: mockVerifier,
  })
  assert.equal(otherCoRes.status, "forbidden_company")

  // Deleted record (404 / null) -> deleted_or_missing
  const deletedRes = await resolveAuthorizedNotificationTarget({
    rawUrl: "nilelink://requests/req_deleted",
    authenticated: true,
    role: "customer_admin",
    verifier: mockVerifier,
  })
  assert.equal(deletedRes.status, "deleted_or_missing")
})

test("MOB-016: portal SSE client parses events, handles rotate, and triggers refetch after reconnect", async () => {
  const parsed = parseSseEventsFromBuffer("event: ready\ndata: {}\n\nevent: notification\ndata: {\"type\":\"notification\"}\n\nevent: rot")
  assert.deepEqual(parsed.events, ["ready", "notification"])
  assert.equal(parsed.remainder, "event: rot")

  const received = []
  let reconnectRefetches = 0
  let connectionCount = 0

  const fakeFetch = async () => {
    connectionCount += 1
    const chunk =
      connectionCount === 1
        ? "event: ready\ndata: {}\n\nevent: notification\ndata: {}\n\nevent: rotate\ndata: {}\n\n"
        : "event: ready\ndata: {}\n\nevent: ping\ndata: {}\n\n"
    const encoded = new TextEncoder().encode(chunk)
    let sent = false
    const stream = new ReadableStream({
      pull(controller) {
        if (!sent) {
          sent = true
          controller.enqueue(encoded)
        } else {
          controller.close()
        }
      },
    })
    return new Response(stream, { status: 200, headers: { "content-type": "text/event-stream" } })
  }

  const stop = subscribePortalLiveEvents({
    url: "https://nilelinklogistics.com/api/portal/events",
    fetchImpl: fakeFetch,
    initialReconnectDelayMs: 20,
    maxReconnectDelayMs: 40,
    onEvent: (ev) => received.push(ev),
    onReconnectRefetch: () => {
      reconnectRefetches += 1
    },
  })

  const deadline = Date.now() + 2500
  while (Date.now() < deadline && (reconnectRefetches < 1 || !received.includes("rotate"))) {
    await new Promise((r) => setTimeout(r, 25))
  }
  stop()

  assert.ok(received.includes("notification"))
  assert.ok(received.includes("rotate"))
  assert.ok(reconnectRefetches >= 1)
})
