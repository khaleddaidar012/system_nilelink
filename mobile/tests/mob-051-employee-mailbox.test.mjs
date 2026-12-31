/**
 * MOB-051 — Employee Mailbox (Connect/Disconnect, Webmail Launch, Folder Deduplication
 * & Deleted/Trash Grouping, Unread Counter, Back/Home Navigation, Threaded & Single Views).
 */

import test from "node:test"
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

import {
  buildMailThreads,
  createIsolatedWebPreviewMailboxBundle,
  getMailboxErrorMessage,
  getMailboxFolderPresentation,
  isViewingGroupedDeletedFolder,
  MAILBOX_COMPANY_DOMAIN,
  MAILBOX_WEBMAIL_URL,
  mergeMailboxListingsForFolder,
  normalizeMailboxConnectEmail,
  normalizeMailSubject,
  resolveVisibleMailboxFolders,
  stripQuotedEmailReply,
} from "../src/staff/mailboxCore.ts"
import { canAccessRoute, parseDeepLinkDestination } from "../src/navigation/routingCore.ts"
import { canStaffAccessDestination, getVisibleTeamMoreDestinations } from "../src/staff/teamOverviewCore.ts"
import { NileLinkHttpClient } from "../src/services/apiClientCore.ts"
import { MOBILE_API_CONTRACT_CATALOG } from "../src/services/apiContract.ts"

const mobileRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

test("MOB-051 AC #1: hides duplicate Sent tab when Sent Items exists while keeping Sent messages accessible", () => {
  const bundle = createIsolatedWebPreviewMailboxBundle("connected", "en")
  const plan = resolveVisibleMailboxFolders(bundle.folders)

  // `Sent Items` stays visible; duplicate `Sent` is hidden from the folder bar
  assert.equal(plan.sentItemsFolder?.path, "Sent Items")
  assert.deepEqual(
    plan.hiddenDuplicateSentFolders.map((f) => f.path),
    ["Sent"],
  )
  assert.equal(
    plan.visibleFolders.some((f) => f.path === "Sent Items"),
    true,
  )
  assert.equal(
    plan.visibleFolders.some((f) => f.path === "Sent"),
    false,
  )

  // Messages stored ONLY in hidden duplicate `Sent` (uid: 901) remain merged & accessible under `Sent Items`
  const mergedSent = mergeMailboxListingsForFolder(
    bundle.listingsByFolder["Sent Items"],
    [bundle.listingsByFolder.Sent],
    bundle.status.email,
  )
  assert.equal(mergedSent.length, 2)
  assert.ok(mergedSent.some((m) => m.folder === "Sent Items" && m.uid === 701 && m.outgoing === true))
  assert.ok(mergedSent.some((m) => m.folder === "Sent" && m.uid === 901 && m.outgoing === true))

  // When a server has ONLY `Sent` (no `Sent Items`), `Sent` must stay visible
  const onlySentPlan = resolveVisibleMailboxFolders([
    { path: "INBOX", name: "INBOX", specialUse: "\\Inbox" },
    { path: "Sent", name: "Sent", specialUse: "\\Sent" },
  ])
  assert.equal(onlySentPlan.sentItemsFolder, null)
  assert.equal(onlySentPlan.hiddenDuplicateSentFolders.length, 0)
  assert.equal(
    onlySentPlan.visibleFolders.some((f) => f.path === "Sent"),
    true,
  )
})

test("MOB-051 AC #2: groups Deleted Items and Trash under ONE Trash icon with source switcher and NEVER moves or deletes messages", async () => {
  const bundle = createIsolatedWebPreviewMailboxBundle("connected", "ar")
  const plan = resolveVisibleMailboxFolders(bundle.folders)

  // Grouped under one single Trash icon (`Deleted Items` visible, duplicate `Trash` hidden from top bar)
  assert.equal(plan.groupedDeleted?.primary.path, "Deleted Items")
  assert.equal(plan.groupedDeleted?.secondary.path, "Trash")
  const trashIconsInBar = plan.visibleFolders.filter(
    (f) => getMailboxFolderPresentation(f, "ar").icon === "trash-2",
  )
  assert.equal(trashIconsInBar.length, 1)
  assert.equal(trashIconsInBar[0].path, "Deleted Items")
  assert.equal(
    plan.visibleFolders.some((f) => f.path === "Trash"),
    false,
  )

  // Switching source between Primary (Deleted Items) and Secondary (Trash) stays inside grouped Trash view
  assert.equal(isViewingGroupedDeletedFolder(plan, "Deleted Items"), true)
  assert.equal(isViewingGroupedDeletedFolder(plan, "Trash"), true)
  assert.equal(isViewingGroupedDeletedFolder(plan, "INBOX"), false)

  // Messages in both Deleted Items (uid 801) and Trash (uid 851) remain untouched in their original folders
  assert.equal(bundle.listingsByFolder["Deleted Items"].messages[0].uid, 801)
  assert.equal(bundle.listingsByFolder.Trash.messages[0].uid, 851)

  // Security & integrity check: strictly ZERO move or delete mailbox API methods or actions!
  const apiClientSrc = await readFile(path.join(mobileRoot, "src/services/apiClientCore.ts"), "utf8")
  const screenSrc = await readFile(path.join(mobileRoot, "src/screens/StaffMailboxScreen.tsx"), "utf8")
  assert.doesNotMatch(apiClientSrc, /moveMailbox|deleteMailbox/i)
  assert.doesNotMatch(screenSrc, /action:\s*["'](move|delete|expunge)["']/i)
  assert.equal(
    MOBILE_API_CONTRACT_CATALOG.some((op) => /admin\.mailbox\.(move|delete)/i.test(op.id)),
    false,
  )
})

test("MOB-051 AC #3: enforces @nilelinklogistics.com connect/disconnect, HTTP endpoints, threads vs single view, webmail, and staff-only guard", async () => {
  assert.equal(MAILBOX_COMPANY_DOMAIN, "nilelinklogistics.com")
  assert.equal(MAILBOX_WEBMAIL_URL, "https://webmail.nilelinklogistics.com/Mondo/lang/sys/login.aspx")

  // Work email normalization & company domain enforcement
  assert.deepEqual(normalizeMailboxConnectEmail("operations"), {
    valid: true,
    email: "operations@nilelinklogistics.com",
  })
  assert.deepEqual(normalizeMailboxConnectEmail("OPS.Team@NileLinkLogistics.COM "), {
    valid: true,
    email: "ops.team@nilelinklogistics.com",
  })
  assert.deepEqual(normalizeMailboxConnectEmail("user@gmail.com"), {
    valid: false,
    code: "DOMAIN_NOT_ALLOWED",
  })
  assert.match(getMailboxErrorMessage("DOMAIN_NOT_ALLOWED", "ar"), /@nilelinklogistics\.com/)

  // Threaded view merges INBOX + Sent replies by normalized subject & strips quoted reply blocks
  assert.equal(normalizeMailSubject("Re: Fwd: Bill of Lading"), "bill of lading")
  const bundle = createIsolatedWebPreviewMailboxBundle("connected", "en")
  const combined = mergeMailboxListingsForFolder(
    bundle.listingsByFolder.INBOX,
    [bundle.listingsByFolder["Sent Items"], bundle.listingsByFolder.Sent],
    bundle.status.email,
  )
  const threads = buildMailThreads(combined, bundle.status.email)
  const blThread = threads.find((th) => th.counterpartEmail === "moaz@zanaty-trade.com")
  assert.ok(blThread)
  assert.equal(blThread.messages.length, 2) // 1 INBOX + 1 Sent Items reply merged chronologically
  assert.equal(blThread.unreadCount, 1)

  const stripped = stripQuotedEmailReply(bundle.messagesByKey["INBOX:501"].text)
  assert.match(stripped.main, /revised Bill of Lading/i)
  assert.match(stripped.quoted, /On 31 Dec 2026/i)

  // Staff-only access & deep link isolation (customers NEVER access Employee Mailbox)
  assert.equal(canAccessRoute("staff_mailbox", "staff"), true)
  assert.equal(canAccessRoute("staff_mailbox", "super_admin"), true)
  assert.equal(canAccessRoute("staff_mailbox", "customer_admin"), false)
  assert.equal(canAccessRoute("staff_mailbox", "customer"), false)
  assert.equal(canAccessRoute("staff_mailbox", null), false)
  assert.equal(canStaffAccessDestination("staff_mailbox", { role: "staff", canAccessMailbox: true }), true)
  assert.equal(canStaffAccessDestination("staff_mailbox", { role: "customer_admin", canAccessMailbox: false }), false)
  const moreItems = getVisibleTeamMoreDestinations(
    {
      role: "staff",
      staffCategory: "operations",
      readOnly: false,
      canReviewDocuments: true,
      canManageCustomers: true,
      canViewRequests: true,
      canViewFinancials: false,
      canAccessAccounts: false,
      canSendAlerts: true,
      canManageBackups: false,
      canManageStaff: false,
      canAccessWhatsApp: true,
      canReplyExternalQuotes: false,
      canMarkReadyForAccounts: true,
      canAccessMailbox: true,
      canPrepareQuotation: true,
    },
    null,
    0,
    2,
  )
  const mailboxEntry = moreItems.find((item) => item.key === "staff_mailbox")
  assert.ok(mailboxEntry)
  assert.equal(mailboxEntry.badgeCount, 2)

  const deepLink = parseDeepLinkDestination("nilelink://admin/mailbox")
  assert.equal(deepLink?.targetRoute, "staff_mailbox")
  assert.equal(deepLink?.requiredAudience, "staff")

  // Live HTTP client contract (connect / list / message / read / disconnect with native Origin)
  const calls = []
  const client = new NileLinkHttpClient({
    baseUrl: "https://nilelinklogistics.com",
    isNativeClient: true,
    fetchImpl: async (url, init) => {
      calls.push({
        url: String(url),
        method: init?.method ?? "GET",
        headers: init?.headers ?? {},
        body: typeof init?.body === "string" ? JSON.parse(init.body) : null,
      })
      return new Response(JSON.stringify({ ok: true, email: "ops@nilelinklogistics.com" }), {
        status: 200,
      })
    },
  })

  await client.connectMailbox({ email: "ops@nilelinklogistics.com", password: "demo-only-password" })
  await client.listMailboxMessages({ folder: "Sent Items", page: 0 })
  await client.getMailboxMessage({ folder: "Sent", uid: 901, uidValidity: "1003" })
  await client.markMailboxMessageRead({ folder: "INBOX", uid: 501, uidValidity: "1001" })
  await client.disconnectMailbox()

  assert.equal(calls.length, 5)
  assert.equal(calls[0].method, "POST")
  assert.equal(calls[0].body.action, "connect")
  assert.equal(calls[0].headers.origin, "https://nilelinklogistics.com")
  assert.equal(
    calls[1].url,
    "https://nilelinklogistics.com/api/admin/mailbox?action=list&folder=Sent+Items&page=0",
  )
  assert.equal(
    calls[2].url,
    "https://nilelinklogistics.com/api/admin/mailbox?action=message&folder=Sent&uid=901&uidValidity=1003",
  )
  assert.equal(calls[3].body.action, "read")
  assert.equal(calls[4].body.action, "disconnect")
})
