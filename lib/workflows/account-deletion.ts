/**
 * MOB-040 — Shared Privacy & Account Deletion Engine (iOS, Android & Public Web).
 *
 * Guarantees:
 * - Single server-authoritative contract shared across mobile (`ios` / `android`) and
 *   public web (`web`, usable even after uninstalling the mobile app).
 * - Owner re-verification (`currentPassword` verified against stored `passwordHash`).
 * - Strictly idempotent & resumable via `Idempotency-Key` (never repeats side effects).
 * - Sub-accounts delete ONLY their own user profile & push subscriptions while strictly
 *   preserving the parent company and all other company members.
 * - Sole company admin handoff: transfers admin to an eligible same-company member when
 *   present, OR completes non-blocking deletion with explicit sole-admin confirmation.
 * - Zero cross-company impact: other companies, users, documents, and devices remain untouched.
 * - Revokes sessions (cookie clear + `status: "deleted"` + tombstoned `passwordHash`) and
 *   revokes all `mobile_push_devices` immediately so deleted users cannot sign in on web or mobile.
 * - Writes `account_deletion_tombstones` and provides `applyDeletionTombstones(db)` so
 *   restoring an older backup NEVER resurrects deleted personal data!
 */

import { NextResponse } from "next/server"
import { z } from "zod"
import type { D1Binding, D1Statement } from "../db/d1"
import { D1AccountsRepository, newAccountId } from "../db/repositories/accounts"
import type { StoredUser } from "../db/repositories/users"
import { verifyPassword } from "../auth/password"
import { checkRateLimit } from "../auth/rate-limiter"
import { clearAuthCookies, getSessionFromRequest } from "../auth/token-service"

export type DeletionSourceChannel = "ios" | "android" | "web"
export type DeletionAccountKind = "sub_account" | "company_admin" | "sole_admin" | "staff"

export interface DeletionRetentionItem {
  category: string
  action: "erased_immediately" | "revoked_immediately" | "retained_anonymized_statutory"
  retentionPeriodDays: number
  legalBasisAr: string
  legalBasisEn: string
}

export const OFFICIAL_RETENTION_SCHEDULE: DeletionRetentionItem[] = [
  {
    category: "personal_profile_credentials",
    action: "erased_immediately",
    retentionPeriodDays: 0,
    legalBasisAr: "محو فوري للاسم والبريد والهاتف وكلمة المرور والصورة الشخصية ورموز التحقق.",
    legalBasisEn: "Immediate erasure of name, email, phone, password hash, avatar, and OTP codes.",
  },
  {
    category: "sessions_and_push_devices",
    action: "revoked_immediately",
    retentionPeriodDays: 0,
    legalBasisAr: "إبطال فوري للجلسات على الموقع والتطبيق وإلغاء اشتراكات FCM/APNs.",
    legalBasisEn: "Immediate revocation of web/mobile sessions and FCM/APNs push device registrations.",
  },
  {
    category: "financial_invoices_and_tax_records",
    action: "retained_anonymized_statutory",
    retentionPeriodDays: 1825,
    legalBasisAr: "حفظ سجلات الفواتير والضرائب والتخليص الجمركي لمدة 5 سنوات وفقًا للقانون المصري (مجهولة الهوية للشخص المحذوف).",
    legalBasisEn: "Statutory retention of invoices, tax, and customs records for 5 years under Egyptian commercial/tax law (user identity scrubbed).",
  },
  {
    category: "deletion_tombstone_hash",
    action: "retained_anonymized_statutory",
    retentionPeriodDays: 1825,
    legalBasisAr: "الاحتفاظ ببصمة تشفير غير قابلة للاسترجاع (SHA-256) لمنع إعادة إنشاء الحساب عند استعادة النسخ الاحتياطية.",
    legalBasisEn: "Non-reversible SHA-256 tombstone retained solely to prevent backup-restore resurrection.",
  },
]

const authenticatedDeleteSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required for re-verification"),
  sourceChannel: z.enum(["ios", "android", "web"]).default("web"),
  transferAdminToUserId: z.string().trim().min(6).max(64).optional().nullable(),
  nominatedSuccessorEmail: z.string().trim().email().max(160).optional().nullable(),
  soleAdminClosureConfirmed: z.boolean().optional(),
  confirmationText: z.string().trim().max(40).optional(),
})

const publicWebDeleteSchema = z.object({
  email: z.string().trim().email("Valid account email is required"),
  password: z.string().min(1, "Account password is required"),
  transferAdminToUserId: z.string().trim().min(6).max(64).optional().nullable(),
  nominatedSuccessorEmail: z.string().trim().email().max(160).optional().nullable(),
  soleAdminClosureConfirmed: z.boolean().optional(),
})

function json(data: unknown, status = 200): NextResponse {
  const res = NextResponse.json(data, { status })
  res.headers.set("Cache-Control", "private, no-store, max-age=0")
  return res
}

export async function sha256Hex(value: string): Promise<string> {
  const encoded = new TextEncoder().encode(value.trim().toLowerCase())
  const digest = await crypto.subtle.digest("SHA-256", encoded)
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
}

function buildTrackingReference(): string {
  const d = new Date()
  const ymd = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`
  const bytes = new Uint8Array(4)
  crypto.getRandomValues(bytes)
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase()
    .slice(0, 6)
  return `NL-DEL-${ymd}-${hex}`
}

function assertWriteOrigin(request: Request, allowPublicWeb = false): NextResponse | null {
  const origin = request.headers.get("origin")
  const hasBearer = /^Bearer\s+\S+/i.test(request.headers.get("authorization") ?? "")
  const expectedOrigin = new URL(request.url).origin
  if (origin) {
    if (origin !== expectedOrigin) {
      return json({ error: "Cross-origin deletion request rejected", code: "ORIGIN_MISMATCH" }, 403)
    }
    return null
  }
  if (!hasBearer && !allowPublicWeb) {
    return json({ error: "Origin header required for cookie-authenticated requests", code: "ORIGIN_REQUIRED" }, 403)
  }
  return null
}

async function listActiveCompanyPeers(db: D1Binding, customerId: string, excludeUserId: string): Promise<StoredUser[]> {
  const rows = await db
    .prepare("SELECT data FROM users WHERE customerId = ? AND id != ? AND status IN ('active', 'pending_verification')")
    .bind(customerId, excludeUserId)
    .all<{ data: string }>()
  return rows.results.map((r) => {
    const parsed = JSON.parse(r.data) as StoredUser
    delete parsed.passwordHash
    return parsed
  })
}

async function inspectCompanyAdminState(db: D1Binding, user: StoredUser): Promise<{
  accountKind: DeletionAccountKind
  isSubAccount: boolean
  isSoleCompanyAdmin: boolean
  eligibleSuccessors: Array<{ id: string; displayName: string; role: string }>
}> {
  if (user.role === "staff" || user.role === "super_admin") {
    return { accountKind: "staff", isSubAccount: false, isSoleCompanyAdmin: false, eligibleSuccessors: [] }
  }
  if (!user.customerId || user.role === "customer" || user.isSubAccount) {
    return { accountKind: "sub_account", isSubAccount: true, isSoleCompanyAdmin: false, eligibleSuccessors: [] }
  }
  const peers = await listActiveCompanyPeers(db, user.customerId, user._id)
  const otherAdmins = peers.filter((p) => p.role === "customer_admin" && !p.isSubAccount)
  const isSoleCompanyAdmin = otherAdmins.length === 0
  return {
    accountKind: isSoleCompanyAdmin ? "sole_admin" : "company_admin",
    isSubAccount: false,
    isSoleCompanyAdmin,
    eligibleSuccessors: peers.map((p) => ({
      id: p._id,
      displayName: `${p.firstName ?? ""} ${p.lastName ?? ""}`.trim() || p.email,
      role: p.role,
    })),
  }
}

async function countActivePushDevices(db: D1Binding, userId: string): Promise<number> {
  try {
    const row = await db
      .prepare("SELECT COUNT(*) AS cnt FROM mobile_push_devices WHERE userId = ? AND revokedAt IS NULL")
      .bind(userId)
      .first<{ cnt: number }>()
    return Number(row?.cnt ?? 0)
  } catch {
    return 0
  }
}

function formatPublicReceipt(row: Record<string, unknown>, replayed = false) {
  let retentionSummary: DeletionRetentionItem[] = OFFICIAL_RETENTION_SCHEDULE
  if (typeof row.retentionSummaryJson === "string") {
    try {
      retentionSummary = JSON.parse(row.retentionSummaryJson) as DeletionRetentionItem[]
    } catch {
      // keep default
    }
  }
  return {
    success: true,
    replayed,
    trackingReference: String(row.trackingReference),
    status: String(row.status),
    sourceChannel: String(row.sourceChannel),
    accountKind: String(row.accountKind),
    transferredAdmin: Boolean(row.transferredToUserId),
    expectedCompletionDays: Number(row.expectedCompletionDays ?? 0),
    requestedAt: String(row.requestedAt),
    completedAt: row.completedAt ? String(row.completedAt) : null,
    statusLookupUrl: `/en/delete-account?ref=${encodeURIComponent(String(row.trackingReference))}`,
    retentionSummary,
  }
}

async function performIdempotentUserDeletion(params: {
  db: D1Binding
  user: StoredUser
  userRevision: number
  sourceChannel: DeletionSourceChannel
  idempotencyKey: string
  transferAdminToUserId?: string | null
  nominatedSuccessorEmail?: string | null
  soleAdminClosureConfirmed?: boolean
}): Promise<NextResponse> {
  const {
    db,
    user,
    userRevision,
    sourceChannel,
    idempotencyKey,
    transferAdminToUserId,
    nominatedSuccessorEmail,
    soleAdminClosureConfirmed,
  } = params

  // 1. Idempotency replay check (resumable without repeating side effects!)
  const existingByKey = await db
    .prepare("SELECT * FROM account_deletion_requests WHERE idempotencyKey = ?")
    .bind(idempotencyKey)
    .first<Record<string, unknown>>()
  if (existingByKey) {
    if (String(existingByKey.userId) !== user._id) {
      return json({ error: "Idempotency-Key already bound to a different deletion request", code: "IDEMPOTENCY_CONFLICT" }, 409)
    }
    const replayRes = json(formatPublicReceipt(existingByKey, true), 200)
    clearAuthCookies(replayRes)
    return replayRes
  }

  const existingCompleted = await db
    .prepare("SELECT * FROM account_deletion_requests WHERE userId = ? AND status = 'completed' ORDER BY requestedAt DESC LIMIT 1")
    .bind(user._id)
    .first<Record<string, unknown>>()
  if (existingCompleted) {
    const replayRes = json(formatPublicReceipt(existingCompleted, true), 200)
    clearAuthCookies(replayRes)
    return replayRes
  }

  // 2. Inspect company & sole-admin rules
  const adminState = await inspectCompanyAdminState(db, user)
  let promotedSuccessorRow: { id: string; revision: number; data: StoredUser } | null = null

  if (adminState.isSoleCompanyAdmin) {
    if (adminState.eligibleSuccessors.length > 0) {
      if (!transferAdminToUserId) {
        return json(
          {
            error: "You are the sole administrator of your company. Select a team member to receive company administration before deleting your account.",
            code: "ADMIN_TRANSFER_REQUIRED",
            eligibleSuccessors: adminState.eligibleSuccessors,
          },
          409,
        )
      }
      // Strictly verify successor belongs to the SAME company (zero cross-company mutation!)
      const successorRaw = await db
        .prepare("SELECT id, data, revision FROM users WHERE id = ? AND status IN ('active', 'pending_verification')")
        .bind(transferAdminToUserId)
        .first<{ id: string; data: string; revision: number }>()
      if (!successorRaw) {
        return json({ error: "Selected admin successor not found", code: "SUCCESSOR_NOT_FOUND" }, 404)
      }
      const successorData = JSON.parse(successorRaw.data) as StoredUser
      if (!user.customerId || successorData.customerId !== user.customerId || successorData._id === user._id) {
        return json(
          { error: "Admin transfer successor must belong to the same company", code: "CROSS_COMPANY_TRANSFER_DENIED" },
          403,
        )
      }
      promotedSuccessorRow = { id: successorRaw.id, revision: successorRaw.revision, data: successorData }
    } else if (!soleAdminClosureConfirmed && !nominatedSuccessorEmail) {
      return json(
        {
          error: "Confirm sole-administrator company closure or provide a successor email to proceed without blocking your deletion request.",
          code: "SOLE_ADMIN_CONFIRMATION_REQUIRED",
        },
        409,
      )
    }
  }

  // 3. Atomic D1 erasure + push device revocation + tombstone recording
  const nowIso = new Date().toISOString()
  const trackingReference = buildTrackingReference()
  const requestId = newAccountId()
  const emailHash = await sha256Hex(user.email)
  const nominatedHash = nominatedSuccessorEmail ? await sha256Hex(nominatedSuccessorEmail) : null

  const scrubbedUser: StoredUser = {
    ...user,
    email: `deleted+${user._id}@erased.nilelink.invalid`,
    passwordHash: "ERASED_ACCOUNT_TOMBSTONE",
    firstName: "Deleted",
    lastName: "User",
    phone: "",
    avatarUrl: null,
    status: "deleted" as StoredUser["status"],
    emailVerified: false,
    whatsappVerified: false,
    emailVerificationToken: null,
    emailVerificationExpires: null,
    emailVerificationOtp: null,
    emailVerificationOtpExpires: null,
    whatsappVerificationCode: null,
    whatsappVerificationExpires: null,
    passwordResetToken: null,
    passwordResetExpires: null,
    passwordResetOtp: null,
    passwordResetOtpExpires: null,
    passwordResetChannel: null,
    deletedAt: nowIso,
    deletionTrackingReference: trackingReference,
    updatedAt: nowIso,
  }
  delete scrubbedUser.username

  const statements: D1Statement[] = []

  // Update departing user (optimistic revision check)
  statements.push(
    db
      .prepare("UPDATE users SET data = ?, revision = revision + 1 WHERE id = ? AND revision = ?")
      .bind(JSON.stringify(scrubbedUser), user._id, userRevision),
  )

  // Promote same-company successor if transferring admin
  if (promotedSuccessorRow) {
    const promotedData: StoredUser = {
      ...promotedSuccessorRow.data,
      role: "customer_admin",
      isSubAccount: false,
      promotedToAdminAt: nowIso,
      updatedAt: nowIso,
    }
    statements.push(
      db
        .prepare("UPDATE users SET data = ?, revision = revision + 1 WHERE id = ? AND revision = ?")
        .bind(JSON.stringify(promotedData), promotedSuccessorRow.id, promotedSuccessorRow.revision),
    )
  } else if (adminState.isSoleCompanyAdmin && adminState.eligibleSuccessors.length === 0 && user.customerId) {
    // Mark sole-admin company for retention-compliant closure without touching any other company!
    const customerRow = await db
      .prepare("SELECT id, data, revision FROM customers WHERE id = ?")
      .bind(user.customerId)
      .first<{ id: string; data: string; revision: number }>()
    if (customerRow) {
      const custData = JSON.parse(customerRow.data) as Record<string, unknown>
      const updatedCustomer = {
        ...custData,
        accountStatus: "suspended",
        statusReason: `Sole administrator account deleted (${trackingReference})`,
        soleAdminDeletedAt: nowIso,
        updatedAt: nowIso,
      }
      statements.push(
        db
          .prepare("UPDATE customers SET data = ?, revision = revision + 1 WHERE id = ? AND revision = ?")
          .bind(JSON.stringify(updatedCustomer), customerRow.id, customerRow.revision),
      )
    }
  }

  // Revoke ALL active mobile push devices for this user so zero notifications ever leak!
  statements.push(
    db
      .prepare("UPDATE mobile_push_devices SET revokedAt = ?, notificationsEnabled = 0, updatedAt = ? WHERE userId = ? AND revokedAt IS NULL")
      .bind(nowIso, nowIso, user._id),
  )

  // Cancel any buffered mobile push deliveries for this user
  statements.push(
    db
      .prepare("UPDATE mobile_notification_deliveries SET deliveryState = 'skipped_disabled', errorCode = 'ACCOUNT_DELETED' WHERE userId = ? AND deliveryState = 'buffered'")
      .bind(user._id),
  )

  // Remove user's active chat membership rows (preserves company conversation archive for other members)
  statements.push(
    db.prepare("DELETE FROM chat_members WHERE userId = ?").bind(user._id),
  )

  // Insert deletion request receipt & backup-restore suppression tombstone
  const retentionJson = JSON.stringify(OFFICIAL_RETENTION_SCHEDULE)
  statements.push(
    db
      .prepare(
        `INSERT INTO account_deletion_requests
          (id, trackingReference, userId, customerId, emailHash, idempotencyKey, sourceChannel, accountKind, status, transferredToUserId, nominatedSuccessorEmailHash, expectedCompletionDays, retentionSummaryJson, requestedAt, completedAt, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?, 0, ?, ?, ?, ?)`,
      )
      .bind(
        requestId,
        trackingReference,
        user._id,
        user.customerId ?? null,
        emailHash,
        idempotencyKey,
        sourceChannel,
        adminState.accountKind,
        promotedSuccessorRow?.id ?? null,
        nominatedHash,
        retentionJson,
        nowIso,
        nowIso,
        nowIso,
      ),
  )

  statements.push(
    db
      .prepare(
        `INSERT OR REPLACE INTO account_deletion_tombstones (userId, emailHash, trackingReference, deletedAt, reason)
         VALUES (?, ?, ?, ?, 'user_requested')`,
      )
      .bind(user._id, emailHash, trackingReference, nowIso),
  )

  await db.batch(statements)

  const res = json(
    formatPublicReceipt(
      {
        trackingReference,
        status: "completed",
        sourceChannel,
        accountKind: adminState.accountKind,
        transferredToUserId: promotedSuccessorRow?.id ?? null,
        expectedCompletionDays: 0,
        retentionSummaryJson: retentionJson,
        requestedAt: nowIso,
        completedAt: nowIso,
      },
      false,
    ),
    201,
  )
  clearAuthCookies(res)
  return res
}

/**
 * GET /api/auth/account-deletion — Authenticated preflight for Mobile & Web Settings.
 */
export async function handleAccountDeletionPreflight(db: D1Binding, request: Request): Promise<NextResponse> {
  const session = await getSessionFromRequest(request)
  if (!session || session.tokenType !== "access") {
    return json({ error: "Authentication required", code: "UNAUTHORIZED" }, 401)
  }
  const repo = new D1AccountsRepository(db)
  const loaded = await repo.findUser("id", session.userId, false)
  if (!loaded || !["active", "pending_verification"].includes(loaded.user.status)) {
    return json({ error: "User account is unavailable or already deleted", code: "ACCOUNT_UNAVAILABLE" }, 401)
  }
  const adminState = await inspectCompanyAdminState(db, loaded.user)
  const activeDevices = await countActivePushDevices(db, loaded.user._id)
  const customer = loaded.user.customerId ? await repo.findCustomer(loaded.user.customerId) : null

  return json({
    success: true,
    account: {
      role: loaded.user.role,
      companyName: customer?.value.companyName ?? null,
      accountKind: adminState.accountKind,
      isSubAccount: adminState.isSubAccount,
      isSoleCompanyAdmin: adminState.isSoleCompanyAdmin,
      eligibleSuccessors: adminState.eligibleSuccessors,
      activePushDevicesCount: activeDevices,
    },
    impact: {
      appliesToWebAndMobile: true,
      companyRecordsPreserved: adminState.isSubAccount || adminState.eligibleSuccessors.length > 0,
      expectedCompletionDays: 0,
      privacyPolicyUrl: "/en/privacy",
      publicDeletionUrl: "/en/delete-account",
    },
    retentionSummary: OFFICIAL_RETENTION_SCHEDULE,
  })
}

/**
 * POST /api/auth/account-deletion — Authenticated deletion from iOS, Android, or signed-in Web.
 */
export async function handleAuthenticatedAccountDeletion(db: D1Binding, request: Request): Promise<NextResponse> {
  const originErr = assertWriteOrigin(request, false)
  if (originErr) return originErr

  const session = await getSessionFromRequest(request)
  if (!session || session.tokenType !== "access") {
    return json({ error: "Authentication required", code: "UNAUTHORIZED" }, 401)
  }

  const idempotencyKey = request.headers.get("Idempotency-Key")?.trim()
  if (!idempotencyKey || !/^[A-Za-z0-9_-]{12,128}$/.test(idempotencyKey)) {
    return json({ error: "A valid Idempotency-Key header (12-128 chars) is required", code: "IDEMPOTENCY_KEY_REQUIRED" }, 400)
  }

  // Check idempotency BEFORE re-checking active status so replays after deletion STILL succeed idempotently!
  const replayRow = await db
    .prepare("SELECT * FROM account_deletion_requests WHERE idempotencyKey = ?")
    .bind(idempotencyKey)
    .first<Record<string, unknown>>()
  if (replayRow && String(replayRow.userId) === session.userId) {
    const res = json(formatPublicReceipt(replayRow, true), 200)
    clearAuthCookies(res)
    return res
  }

  const repo = new D1AccountsRepository(db)
  const loaded = await repo.findUser("id", session.userId, true)
  if (!loaded || !["active", "pending_verification"].includes(loaded.user.status)) {
    return json({ error: "Account is unavailable or already deleted", code: "ACCOUNT_UNAVAILABLE" }, 401)
  }

  let rawBody: unknown
  try {
    rawBody = await request.json()
  } catch {
    return json({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400)
  }
  const parsed = authenticatedDeleteSchema.safeParse(rawBody)
  if (!parsed.success) {
    return json({ error: "Validation failed", details: parsed.error.format(), code: "VALIDATION_ERROR" }, 400)
  }

  const passwordValid = loaded.user.passwordHash
    ? await verifyPassword(parsed.data.currentPassword, loaded.user.passwordHash)
    : false
  if (!passwordValid) {
    return json({ error: "Current password is incorrect", code: "INVALID_PASSWORD" }, 401)
  }

  return performIdempotentUserDeletion({
    db,
    user: loaded.user,
    userRevision: loaded.revision,
    sourceChannel: parsed.data.sourceChannel,
    idempotencyKey,
    transferAdminToUserId: parsed.data.transferAdminToUserId,
    nominatedSuccessorEmail: parsed.data.nominatedSuccessorEmail,
    soleAdminClosureConfirmed: parsed.data.soleAdminClosureConfirmed,
  })
}

/**
 * POST /api/public/account-deletion — Public web deletion route usable even after app uninstall!
 */
export async function handlePublicWebAccountDeletion(db: D1Binding, request: Request): Promise<NextResponse> {
  const originErr = assertWriteOrigin(request, true)
  if (originErr) return originErr

  const ip = request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for") || "public-web"
  const rl = checkRateLimit(`public-delete:${ip}`, { maxAttempts: 10, windowMs: 15 * 60_000 })
  if (!rl.allowed) {
    return json({ error: "Too many deletion attempts. Please retry later.", code: "RATE_LIMITED" }, 429)
  }

  const idempotencyKey = request.headers.get("Idempotency-Key")?.trim()
  if (!idempotencyKey || !/^[A-Za-z0-9_-]{12,128}$/.test(idempotencyKey)) {
    return json({ error: "A valid Idempotency-Key header (12-128 chars) is required", code: "IDEMPOTENCY_KEY_REQUIRED" }, 400)
  }

  let rawBody: unknown
  try {
    rawBody = await request.json()
  } catch {
    return json({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400)
  }
  const parsed = publicWebDeleteSchema.safeParse(rawBody)
  if (!parsed.success) {
    return json({ error: "Validation failed", details: parsed.error.format(), code: "VALIDATION_ERROR" }, 400)
  }

  const emailHash = await sha256Hex(parsed.data.email)

  // Support idempotent replay even after user email has been scrubbed!
  const replayRow = await db
    .prepare("SELECT * FROM account_deletion_requests WHERE idempotencyKey = ?")
    .bind(idempotencyKey)
    .first<Record<string, unknown>>()
  if (replayRow && String(replayRow.emailHash) === emailHash) {
    const res = json(formatPublicReceipt(replayRow, true), 200)
    clearAuthCookies(res)
    return res
  }

  const repo = new D1AccountsRepository(db)
  const loaded = await repo.findUser("email", parsed.data.email.toLowerCase().trim(), true)
  if (!loaded || !["active", "pending_verification"].includes(loaded.user.status)) {
    return json({ error: "Invalid email or password, or account already deleted", code: "INVALID_CREDENTIALS" }, 401)
  }

  const passwordValid = loaded.user.passwordHash
    ? await verifyPassword(parsed.data.password, loaded.user.passwordHash)
    : false
  if (!passwordValid) {
    return json({ error: "Invalid email or password", code: "INVALID_CREDENTIALS" }, 401)
  }

  return performIdempotentUserDeletion({
    db,
    user: loaded.user,
    userRevision: loaded.revision,
    sourceChannel: "web",
    idempotencyKey,
    transferAdminToUserId: parsed.data.transferAdminToUserId,
    nominatedSuccessorEmail: parsed.data.nominatedSuccessorEmail,
    soleAdminClosureConfirmed: parsed.data.soleAdminClosureConfirmed,
  })
}

/**
 * GET /api/public/account-deletion/status?ref=NL-DEL-... — Non-sensitive status lookup (ZERO PII).
 */
export async function handlePublicDeletionStatus(db: D1Binding, request: Request): Promise<NextResponse> {
  const ref = new URL(request.url).searchParams.get("ref")?.trim().toUpperCase() || ""
  if (!/^NL-DEL-\d{8}-[A-F0-9]{6}$/.test(ref)) {
    return json({ error: "Invalid deletion tracking reference format", code: "INVALID_REFERENCE" }, 400)
  }
  const row = await db
    .prepare("SELECT * FROM account_deletion_requests WHERE trackingReference = ?")
    .bind(ref)
    .first<Record<string, unknown>>()
  if (!row) {
    return json({ error: "Deletion tracking reference not found", code: "NOT_FOUND" }, 404)
  }
  return json(formatPublicReceipt(row, false), 200)
}

/**
 * MOB-040 Requirement #4: Backup-restore resurrection guard.
 * Re-applies all recorded tombstones after a database backup restore so previously
 * deleted personal data and credentials can NEVER be resurrected!
 */
export async function applyDeletionTombstones(db: D1Binding): Promise<{
  checkedTombstones: number
  reScrubbedUsers: number
  revokedDevices: number
}> {
  const tombstones = await db
    .prepare("SELECT userId, emailHash, trackingReference, deletedAt FROM account_deletion_tombstones")
    .all<{ userId: string; emailHash: string; trackingReference: string; deletedAt: string }>()

  let reScrubbedUsers = 0
  let revokedDevices = 0
  const nowIso = new Date().toISOString()

  for (const t of tombstones.results) {
    const userRow = await db
      .prepare("SELECT id, data, revision FROM users WHERE id = ?")
      .bind(t.userId)
      .first<{ id: string; data: string; revision: number }>()

    if (userRow) {
      const userData = JSON.parse(userRow.data) as StoredUser
      if ((userData.status as string) !== "deleted" || userData.passwordHash !== "ERASED_ACCOUNT_TOMBSTONE") {
        const scrubbed: StoredUser = {
          ...userData,
          email: `deleted+${userData._id}@erased.nilelink.invalid`,
          passwordHash: "ERASED_ACCOUNT_TOMBSTONE",
          firstName: "Deleted",
          lastName: "User",
          phone: "",
          avatarUrl: null,
          status: "deleted" as StoredUser["status"],
          deletedAt: t.deletedAt,
          deletionTrackingReference: t.trackingReference,
          updatedAt: nowIso,
        }
        delete scrubbed.username
        await db
          .prepare("UPDATE users SET data = ?, revision = revision + 1 WHERE id = ? AND revision = ?")
          .bind(JSON.stringify(scrubbed), userRow.id, userRow.revision)
          .run()
        reScrubbedUsers++
      }
    }

    const devRes = await db
      .prepare("UPDATE mobile_push_devices SET revokedAt = ?, notificationsEnabled = 0, updatedAt = ? WHERE userId = ? AND revokedAt IS NULL")
      .bind(nowIso, nowIso, t.userId)
      .run()
    revokedDevices += Number(devRes.meta?.changes ?? 0)
  }

  return {
    checkedTombstones: tombstones.results.length,
    reScrubbedUsers,
    revokedDevices,
  }
}
