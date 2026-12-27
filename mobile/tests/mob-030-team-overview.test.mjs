/**
 * MOB-030 — Team Overview, Team More Menu, Role/Permission Isolation &
 * Mid-Session Revocation Unit Tests.
 */

import assert from "node:assert/strict"
import test from "node:test"
import {
  canStaffAccessDestination,
  createIsolatedWebPreviewStaffOverview,
  getVisibleTeamMoreDestinations,
  parseStaffOverviewResponse,
  resolveStaffCapabilities,
} from "../src/staff/teamOverviewCore.ts"
import {
  canAccessRoute,
  parseDeepLinkDestination,
  resolvePostBootstrapRoute,
} from "../src/navigation/routingCore.ts"

test("MOB-030 AC #1: Documents-only staff sees their review queue with ZERO financial data or Accounting entry, and customers are strictly blocked from Team routes", () => {
  const docsSnapshot = createIsolatedWebPreviewStaffOverview("docs_staff", "ar")

  assert.equal(docsSnapshot.capabilities.canReviewDocuments, true)
  assert.equal(docsSnapshot.capabilities.canViewFinancials, false)
  assert.equal(docsSnapshot.capabilities.canAccessAccounts, false)
  assert.ok(docsSnapshot.workQueues.documents, "Documents staff MUST see their review queue")
  assert.equal(docsSnapshot.workQueues.documents.pendingReviewDocs, 7)
  assert.equal(docsSnapshot.workQueues.financials, null, "Documents staff MUST NOT see financial data")

  const moreItems = getVisibleTeamMoreDestinations(
    docsSnapshot.capabilities,
    docsSnapshot.workQueues,
  )
  assert.ok(
    moreItems.some((i) => i.key === "staff_documents"),
    "Documents queue must appear in Team More for documents staff",
  )
  assert.equal(
    moreItems.some((i) => i.key === "staff_accounting"),
    false,
    "Accounting entry MUST NOT appear for documents-only staff",
  )
  assert.equal(canStaffAccessDestination("staff_accounting", docsSnapshot.capabilities), false)

  // Operations category defense-in-depth: even if stale financial flags arrive in raw payload,
  // operations staff MUST still have financials & accounting stripped!
  const poisonedOps = parseStaffOverviewResponse(
    {
      permissions: {
        role: "staff",
        staffCategory: "operations",
        canReviewDocuments: true,
        canAccessAccounts: true,
        createInvoice: true,
      },
      workQueues: {
        documents: { pendingReviewDocs: 3, expiringSoonDocs: 1, expiredDocs: 0 },
        financials: { totalInvoices: 99, openInvoicesCount: 15, paidInvoicesCount: 84 },
      },
    },
    "staff",
  )
  assert.equal(poisonedOps.capabilities.canAccessAccounts, false)
  assert.equal(poisonedOps.capabilities.canViewFinancials, false)
  assert.equal(poisonedOps.workQueues.financials, null)

  // Customer roles MUST be strictly blocked from opening staff_home / staff_more & admin deep links
  assert.equal(canAccessRoute("staff_home", "customer"), false)
  assert.equal(canAccessRoute("staff_home", "customer_admin"), false)
  assert.equal(canAccessRoute("staff_more", "customer_admin"), false)
  assert.equal(canAccessRoute("staff_home", "staff"), true)
  assert.equal(canAccessRoute("staff_more", "super_admin"), true)

  const customerCaps = resolveStaffCapabilities({
    role: "customer_admin",
    rawPermissions: { canAccessAccounts: true, canReviewDocuments: true },
  })
  assert.equal(customerCaps.canAccessAccounts, false)
  assert.equal(customerCaps.canReviewDocuments, false)
  assert.deepEqual(getVisibleTeamMoreDestinations(customerCaps), [])

  const adminLink = parseDeepLinkDestination("nilelink://admin/overview")
  assert.ok(adminLink)
  const decision = resolvePostBootstrapRoute({
    onboardingCompleted: true,
    session: { status: "authenticated", role: "customer_admin", accountStatus: "active" },
    pendingDestination: adminLink,
  })
  assert.equal(decision.route, "customer_home")
  assert.equal(decision.deniedReason, "unauthorized_role_link")
})

test("MOB-030 + MOB-042: Accounts staff and Super Admin receive the Accounting entry in Team Overview & Team More", () => {
  const accountsSnap = createIsolatedWebPreviewStaffOverview("accounts_staff", "en")
  assert.equal(accountsSnap.capabilities.canAccessAccounts, true)
  assert.equal(accountsSnap.capabilities.canViewFinancials, true)
  assert.ok(accountsSnap.workQueues.financials)
  assert.equal(accountsSnap.workQueues.documents, null)

  const accountsMore = getVisibleTeamMoreDestinations(
    accountsSnap.capabilities,
    accountsSnap.workQueues,
  )
  assert.ok(
    accountsMore.some((i) => i.key === "staff_accounting"),
    "Accounting entry MUST appear in Team More for authorized accounts staff",
  )
  assert.equal(
    accountsMore.some((i) => i.key === "staff_documents"),
    false,
    "Unauthorized docs queue MUST stay hidden for accounts-only staff",
  )

  const superAdminSnap = createIsolatedWebPreviewStaffOverview("super_admin", "ar")
  assert.equal(superAdminSnap.capabilities.canAccessAccounts, true)
  assert.equal(canStaffAccessDestination("staff_accounting", superAdminSnap.capabilities), true)
  assert.ok(
    getVisibleTeamMoreDestinations(superAdminSnap.capabilities, superAdminSnap.workQueues).some(
      (i) => i.key === "staff_accounting",
    ),
  )
})

test("MOB-030 AC #2: Revoking a permission mid-session removes the restricted queue & menu destination immediately upon refresh", () => {
  const beforeRevoke = parseStaffOverviewResponse(
    {
      permissions: {
        role: "staff",
        staffCategory: "accounts",
        canReviewDocuments: true,
        canAccessAccounts: true,
        canViewFinancials: true,
      },
      workQueues: {
        documents: { pendingReviewDocs: 5, expiringSoonDocs: 2, expiredDocs: 0 },
        financials: { totalInvoices: 20, openInvoicesCount: 4, paidInvoicesCount: 16 },
      },
    },
    "staff",
  )
  assert.ok(beforeRevoke.workQueues.documents)
  assert.ok(beforeRevoke.workQueues.financials)
  assert.ok(
    getVisibleTeamMoreDestinations(beforeRevoke.capabilities, beforeRevoke.workQueues).some(
      (i) => i.key === "staff_accounting",
    ),
  )

  // Mid-session revocation arrives from live server refresh
  const afterRevoke = parseStaffOverviewResponse(
    {
      permissions: {
        role: "staff",
        staffCategory: "operations",
        canReviewDocuments: false,
        canAccessAccounts: false,
        canViewFinancials: false,
      },
      workQueues: {
        documents: null,
        financials: null,
      },
    },
    "staff",
  )

  assert.equal(afterRevoke.workQueues.documents, null)
  assert.equal(afterRevoke.workQueues.financials, null)
  assert.equal(afterRevoke.capabilities.canAccessAccounts, false)
  assert.equal(afterRevoke.capabilities.canReviewDocuments, false)

  const afterMore = getVisibleTeamMoreDestinations(afterRevoke.capabilities, afterRevoke.workQueues)
  assert.equal(afterMore.some((i) => i.key === "staff_accounting"), false)
  assert.equal(afterMore.some((i) => i.key === "staff_documents"), false)
})
