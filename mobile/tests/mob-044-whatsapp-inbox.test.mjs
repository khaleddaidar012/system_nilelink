/**
 * MOB-044 — Company WhatsApp Inbox (Separate from MOB-026) Automated Tests.
 */

import test from "node:test"
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

import {
  createIsolatedWebPreviewWhatsAppDetail,
  createIsolatedWebPreviewWhatsAppQueue,
  formatWhatsAppDepartment,
  formatWhatsAppPreviewLine,
  INITIAL_PRESERVED_WHATSAPP_INBOX_SNAPSHOT,
  matchesWhatsAppConversation,
  normalizeWhatsAppSearchPhone,
  parseWhatsAppConversationResponse,
  parseWhatsAppQueueResponse,
  resolveWhatsAppAssigneeLabel,
  resolveWhatsAppConversationStatusMeta,
  shouldShowWhatsAppShortcut,
  WHATSAPP_INBOX_FILTERS,
} from "../src/staff/whatsappInboxCore.ts"
import {
  canStaffAccessDestination,
  getVisibleTeamMoreDestinations,
  resolveStaffCapabilities,
} from "../src/staff/teamOverviewCore.ts"
import { canAccessRoute, parseDeepLinkDestination } from "../src/navigation/routingCore.ts"
import { MOBILE_API_CONTRACT_CATALOG } from "../src/services/apiContract.ts"

const mobileRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

test("MOB-044 AC #1: dedicated WhatsApp entry is separate from MOB-026 and remains visible only for authorized staff", () => {
  // Separate route & deep link from MOB-026 (portal_messages / portal_chat)
  assert.equal(parseDeepLinkDestination("nilelink://staff/whatsapp")?.targetRoute, "staff_whatsapp_inbox")
  assert.equal(parseDeepLinkDestination("nilelink://admin/whatsapp")?.targetRoute, "staff_whatsapp_inbox")
  assert.equal(parseDeepLinkDestination("nilelink://messages")?.targetRoute, "portal_messages")

  // Strict RBAC route isolation
  assert.equal(canAccessRoute("staff_whatsapp_inbox", "staff"), true)
  assert.equal(canAccessRoute("staff_whatsapp_inbox", "super_admin"), true)
  assert.equal(canAccessRoute("staff_whatsapp_inbox", "customer_admin"), false)
  assert.equal(canAccessRoute("staff_whatsapp_inbox", "customer"), false)

  // Persistent shortcut visibility by live staff role
  const opsCaps = resolveStaffCapabilities({
    role: "staff",
    rawPermissions: { staffCategory: "operations", canViewShipmentData: true },
  })
  const adminCaps = resolveStaffCapabilities({ role: "super_admin" })
  const designerCaps = resolveStaffCapabilities({
    role: "staff",
    rawPermissions: { staffCategory: "designer", readOnly: true },
  })
  const customerCaps = resolveStaffCapabilities({ role: "customer_admin" })

  assert.equal(shouldShowWhatsAppShortcut(opsCaps), true)
  assert.equal(shouldShowWhatsAppShortcut(adminCaps), true)
  assert.equal(shouldShowWhatsAppShortcut(designerCaps), false)
  assert.equal(shouldShowWhatsAppShortcut(customerCaps), false)

  // Team More lists Company WhatsApp SEPARATELY from internal MOB-026 Messages
  const opsMore = getVisibleTeamMoreDestinations(opsCaps)
  assert.ok(opsMore.some((d) => d.key === "staff_whatsapp_inbox"))
  assert.ok(opsMore.some((d) => d.key === "staff_messages"))
  assert.equal(canStaffAccessDestination("staff_whatsapp_inbox", designerCaps), false)
  assert.equal(
    getVisibleTeamMoreDestinations(designerCaps).some((d) => d.key === "staff_whatsapp_inbox"),
    false,
  )
})

test("MOB-044: supports search by name, company, and Arabic/Latin phone digits plus all 6 exact filters", () => {
  // All 6 filters in exact order
  assert.deepEqual(
    WHATSAPP_INBOX_FILTERS.map((f) => f.key),
    ["all", "mine", "unassigned", "unread", "waiting", "closed"],
  )

  // Arabic-Indic digit & punctuation normalization matches lib/whatsapp/inbox.ts
  assert.equal(normalizeWhatsAppSearchPhone("+20 (100) 001-8549"), "201000018549")
  assert.equal(normalizeWhatsAppSearchPhone("٠١٠٠٠٠١٨٥٤٩"), "01000018549")

  const allQueue = createIsolatedWebPreviewWhatsAppQueue("authorized", "all", "", "ar")
  assert.equal(allQueue.connected, true)
  assert.equal(allQueue.rows.length, 5)
  assert.equal(allQueue.unreadTotal, 4)

  // Each of the 6 filters narrows accurately
  const mineRows = createIsolatedWebPreviewWhatsAppQueue("authorized", "mine", "", "ar").rows
  assert.ok(mineRows.length > 0 && mineRows.every((r) => r.state === "open" && r.mine))

  const unassignedRows = createIsolatedWebPreviewWhatsAppQueue("authorized", "unassigned", "", "ar").rows
  assert.ok(unassignedRows.length > 0 && unassignedRows.every((r) => r.state === "open" && !r.assigneeId))

  const unreadRows = createIsolatedWebPreviewWhatsAppQueue("authorized", "unread", "", "ar").rows
  assert.ok(unreadRows.length > 0 && unreadRows.every((r) => r.unread > 0))

  const waitingRows = createIsolatedWebPreviewWhatsAppQueue("authorized", "waiting", "", "ar").rows
  assert.ok(waitingRows.length > 0 && waitingRows.every((r) => r.state === "open" && r.direction === "in"))

  const closedRows = createIsolatedWebPreviewWhatsAppQueue("authorized", "closed", "", "ar").rows
  assert.ok(closedRows.length > 0 && closedRows.every((r) => r.state === "closed"))

  // Search by Arabic-Indic phone digits finds the Zanaty conversation
  const byArabicPhone = createIsolatedWebPreviewWhatsAppQueue("authorized", "all", "٢٠١٠٠٠٠١٨٥٤٩", "ar").rows
  assert.equal(byArabicPhone.length, 1)
  assert.equal(byArabicPhone[0].id, "wa_conv_zanaty_01")

  // Search by company name works case-insensitively in English
  const byCompany = createIsolatedWebPreviewWhatsAppQueue("authorized", "all", "pharos", "en").rows
  assert.equal(byCompany.length, 1)
  assert.equal(byCompany[0].department, "accounts")

  // Closed conversation excluded from `mine` / `waiting` even if mine=true
  assert.equal(matchesWhatsAppConversation(closedRows[0], "mine", ""), false)
  assert.equal(matchesWhatsAppConversation(closedRows[0], "closed", ""), true)
})

test("MOB-044 AC #2: parses company/department/assignee/state metadata and preserves filter & reading scroll position", async () => {
  const queue = parseWhatsAppQueueResponse({
    connected: 1,
    unread: 3,
    more: true,
    rows: [
      {
        id: "conv_99",
        display_name: "Moaz",
        company: "Zanaty Co.",
        contact_wa_id: "201000018549",
        department: "operations",
        state: "open",
        assignee_id: "usr_1",
        assignee: "Ahmed Tarek",
        mine: 1,
        unread: 2,
        updated_at: 1735640000000,
        direction: "in",
        delivery: null,
        preview: "Checking customs",
        kind: "text",
      },
    ],
  })

  assert.equal(queue.connected, true)
  assert.equal(queue.unreadTotal, 3)
  assert.equal(queue.more, true)
  assert.equal(queue.rows[0].company, "Zanaty Co.")
  assert.equal(formatWhatsAppDepartment(queue.rows[0].department, "ar"), "العمليات")
  assert.equal(formatWhatsAppDepartment(queue.rows[0].department, "en"), "Operations")
  assert.equal(resolveWhatsAppAssigneeLabel(queue.rows[0], "ar"), "لي")
  assert.equal(resolveWhatsAppConversationStatusMeta(queue.rows[0], "en").label, "Awaiting reply")
  assert.equal(formatWhatsAppPreviewLine({ kind: "hidden", preview: "" }, "ar"), "حُذفت لديك")
  assert.equal(formatWhatsAppPreviewLine({ kind: "audio", preview: "[Media]" }, "en"), "Voice message")

  const detail = parseWhatsAppConversationResponse({
    id: "conv_99",
    department: "sales",
    display_name: "Moaz",
    company: "Zanaty Co.",
    contact_wa_id: "201000018549",
    state: "open",
    assignee_id: "usr_1",
    assignee: "Ahmed Tarek",
    canReply: true,
    replyUntil: 1735720000000,
    more: false,
    messages: [
      { message_id: 50, direction: "in", kind: "text", body: "Hello", sent_at: 1735640000000, delivery: null, events: [] },
    ],
  })
  assert.equal(detail?.company, "Zanaty Co.")
  assert.equal(detail?.assigneeName, "Ahmed Tarek")
  assert.equal(detail?.messages.length, 1)

  const previewDetail = createIsolatedWebPreviewWhatsAppDetail("wa_conv_delta_02", "en")
  assert.equal(previewDetail.id, "wa_conv_delta_02")
  assert.equal(previewDetail.assigneeId, null)

  // Preserved snapshot schema tracks filter + search + scrollY + selectedConversationId
  assert.deepEqual(INITIAL_PRESERVED_WHATSAPP_INBOX_SNAPSHOT, {
    filter: "all",
    searchQuery: "",
    limit: 50,
    scrollY: 0,
    selectedConversationId: null,
  })

  // API catalog & App.tsx wiring verification
  assert.ok(MOBILE_API_CONTRACT_CATALOG.some((op) => op.id === "admin.whatsapp.conversations.list"))
  assert.ok(MOBILE_API_CONTRACT_CATALOG.some((op) => op.id === "admin.whatsapp.conversations.detail"))

  const appSrc = await readFile(path.join(mobileRoot, "App.tsx"), "utf8")
  assert.match(appSrc, /preservedWhatsAppInbox/)
  assert.match(appSrc, /StaffWhatsAppInboxScreen/)
})
