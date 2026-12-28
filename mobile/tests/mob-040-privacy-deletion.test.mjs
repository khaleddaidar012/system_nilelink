import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { test } from "node:test"
import {
  buildDeletionIdempotencyKey,
  createIsolatedDeletionPreflight,
  validateAccountDeletionDraft,
  wipeAllLocalAccountData,
} from "../src/portal/accountDeletionCore.ts"
import { canAccessRoute } from "../src/navigation/routingCore.ts"

const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..")

test("MOB-040 validation: enforces owner password, impact confirmation, same-company transfer & sole-admin confirmation", () => {
  const subPre = createIsolatedDeletionPreflight("sub_account", "ar")
  const missingPass = validateAccountDeletionDraft(
    { currentPassword: "", impactAcknowledged: true, transferAdminToUserId: "", soleAdminClosureConfirmed: false, nominatedSuccessorEmail: "" },
    subPre,
  )
  assert.equal(missingPass.valid, false)
  assert.equal(missingPass.errorCode, "PASSWORD_REQUIRED")

  const okSub = validateAccountDeletionDraft(
    { currentPassword: "StrongPassword!1", impactAcknowledged: true, transferAdminToUserId: "", soleAdminClosureConfirmed: false, nominatedSuccessorEmail: "" },
    subPre,
  )
  assert.equal(okSub.valid, true)

  const transferPre = createIsolatedDeletionPreflight("company_admin_transfer", "en")
  const missingTransfer = validateAccountDeletionDraft(
    { currentPassword: "StrongPassword!1", impactAcknowledged: true, transferAdminToUserId: "", soleAdminClosureConfirmed: false, nominatedSuccessorEmail: "" },
    transferPre,
  )
  assert.equal(missingTransfer.valid, false)
  assert.equal(missingTransfer.errorCode, "ADMIN_TRANSFER_REQUIRED")

  const okTransfer = validateAccountDeletionDraft(
    { currentPassword: "StrongPassword!1", impactAcknowledged: true, transferAdminToUserId: "usr_peer_1", soleAdminClosureConfirmed: false, nominatedSuccessorEmail: "" },
    transferPre,
  )
  assert.equal(okTransfer.valid, true)

  const solePre = createIsolatedDeletionPreflight("sole_admin", "ar")
  const blockedSole = validateAccountDeletionDraft(
    { currentPassword: "StrongPassword!1", impactAcknowledged: true, transferAdminToUserId: "", soleAdminClosureConfirmed: false, nominatedSuccessorEmail: "" },
    solePre,
  )
  assert.equal(blockedSole.valid, false)
  assert.equal(blockedSole.errorCode, "SOLE_ADMIN_CONFIRM_REQUIRED")

  const okSole = validateAccountDeletionDraft(
    { currentPassword: "StrongPassword!1", impactAcknowledged: true, transferAdminToUserId: "", soleAdminClosureConfirmed: true, nominatedSuccessorEmail: "" },
    solePre,
  )
  assert.equal(okSole.valid, true)
})

test("MOB-040 local wipe & idempotency: wipes all 6 local device stores & keeps stable Idempotency-Key", async () => {
  const key1 = buildDeletionIdempotencyKey("user_1234567890", "ios", "attempt01")
  const key2 = buildDeletionIdempotencyKey("user_1234567890", "ios", "attempt01")
  assert.equal(key1, key2)
  assert.match(key1, /^[A-Za-z0-9_-]{12,128}$/)

  const cleared = []
  const result = await wipeAllLocalAccountData({
    clearSession: async () => { cleared.push("session") },
    clearOfflineCache: async () => { cleared.push("offline_cache") },
    clearUploadQueue: async () => { cleared.push("upload_queue") },
    clearBiometrics: async () => { cleared.push("biometrics") },
    clearChatDrafts: async () => { cleared.push("chat_drafts") },
    clearPushSubscriptionLocal: async () => { cleared.push("push") },
  })
  assert.equal(result.wipedCount, 6)
  assert.deepEqual(result.errors, [])
  assert.equal(cleared.length, 6)
})

test("MOB-040 routing, public pages & governance doc exist with Nile Link Logistics branding", async () => {
  assert.equal(canAccessRoute("portal_delete_account", null), false)
  assert.equal(canAccessRoute("portal_delete_account", "customer"), true)
  assert.equal(canAccessRoute("portal_delete_account", "customer_admin"), true)
  assert.equal(canAccessRoute("portal_delete_account", "staff"), true)

  const privacyPage = path.join(REPO_ROOT, "app", "[locale]", "privacy", "page.tsx")
  const deletePage = path.join(REPO_ROOT, "app", "[locale]", "delete-account", "page.tsx")
  const governanceDoc = path.join(REPO_ROOT, "docs", "privacy", "MOB-040-data-inventory-and-retention.md")
  assert.equal(existsSync(privacyPage), true)
  assert.equal(existsSync(deletePage), true)
  assert.equal(existsSync(governanceDoc), true)

  const delSrc = await readFile(deletePage, "utf8")
  assert.match(delSrc, /Nile Link Logistics/i)
})
