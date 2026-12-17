import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { getD1 } from "@/lib/db/d1"
import { getSessionFromRequest } from "@/lib/auth/token-service"
import { hashPassword } from "@/lib/auth/password"
import { newAccountId } from "@/lib/db/repositories/accounts"
import type { StoredUser } from "@/lib/db/repositories/users"

const createSchema = z.object({
  firstName: z.string().trim().min(2).max(60),
  lastName: z.string().trim().min(1).max(60),
  email: z.string().trim().email().max(160),
  phone: z.string().trim().max(40).optional().default(""),
  jobTitle: z.string().trim().max(80).optional().default(""),
  password: z.string().min(8).max(128),
  verifyNow: z.boolean().optional().default(true),
})

const patchSchema = z.object({
  subAccountId: z.string().min(1).max(120),
  action: z.enum(["verify", "unverify", "activate", "suspend", "update"]),
  firstName: z.string().trim().min(2).max(60).optional(),
  lastName: z.string().trim().min(1).max(60).optional(),
  phone: z.string().trim().max(40).optional(),
  jobTitle: z.string().trim().max(80).optional(),
})

function formatSubAccount(u: StoredUser) {
  return {
    id: u._id,
    firstName: u.firstName || "",
    lastName: u.lastName || "",
    name: `${u.firstName || ""} ${u.lastName || ""}`.trim() || u.email,
    email: u.email,
    phone: u.phone || "",
    jobTitle: typeof u.jobTitle === "string" ? u.jobTitle : "",
    role: u.role,
    status: u.status,
    emailVerified: Boolean(u.emailVerified),
    verifiedByCompany: Boolean(u.verifiedByCompany),
    verifiedByCompanyAt: typeof u.verifiedByCompanyAt === "string" ? u.verifiedByCompanyAt : null,
    parentUserId: typeof u.parentUserId === "string" ? u.parentUserId : null,
    lastLoginAt: typeof u.lastLoginAt === "string" ? u.lastLoginAt : null,
    createdAt: u.createdAt || null,
  }
}

async function resolveMainCompanyUser(req: NextRequest) {
  const session = await getSessionFromRequest(req)
  if (!session) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) }
  }
  if (session.role !== "customer" && session.role !== "customer_admin") {
    return { error: NextResponse.json({ error: "Customer account required" }, { status: 403 }) }
  }
  const db = await getD1()
  const row = await db
    .prepare("SELECT json_remove(data, '$.passwordHash') AS data FROM users WHERE id = ?")
    .bind(session.userId)
    .first<{ data: string }>()
  if (!row) {
    return { error: NextResponse.json({ error: "Account not found" }, { status: 401 }) }
  }
  const user = JSON.parse(row.data) as StoredUser
  if (user.isSubAccount) {
    return {
      error: NextResponse.json(
        { error: "Only the main company account can manage employee sub-accounts" },
        { status: 403 }
      ),
    }
  }
  const customerId = user.customerId || session.customerId
  if (!customerId) {
    return { error: NextResponse.json({ error: "Company profile not linked" }, { status: 400 }) }
  }
  return { db, user, customerId }
}

export async function GET(req: NextRequest) {
  try {
    const resolved = await resolveMainCompanyUser(req)
    if ("error" in resolved) return resolved.error
    const { db, customerId } = resolved

    const rows = await db
      .prepare(
        `SELECT json_remove(data, '$.passwordHash') AS data
         FROM users
         WHERE customerId = ? AND json_extract(data, '$.isSubAccount') = 1
         ORDER BY json_extract(data, '$.createdAt') DESC`
      )
      .bind(customerId)
      .all<{ data: string }>()

    const subAccounts = rows.results.map((r) => formatSubAccount(JSON.parse(r.data) as StoredUser))
    return NextResponse.json({ success: true, subAccounts })
  } catch (err) {
    console.error("[portal/sub-accounts GET]", err)
    return NextResponse.json({ error: "Failed to load sub-accounts" }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const resolved = await resolveMainCompanyUser(req)
    if ("error" in resolved) return resolved.error
    const { db, user, customerId } = resolved

    const body = await req.json().catch(() => null)
    const parsed = createSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid input" },
        { status: 400 }
      )
    }

    const input = parsed.data
    const normalizedEmail = input.email.toLowerCase().trim()

    const existing = await db
      .prepare("SELECT id FROM users WHERE lower(email) = ? LIMIT 1")
      .bind(normalizedEmail)
      .first<{ id: string }>()
    if (existing) {
      return NextResponse.json(
        { error: "An account with this email already exists" },
        { status: 409 }
      )
    }

    const now = new Date().toISOString()
    const passwordHash = await hashPassword(input.password)
    const id = newAccountId()

    const newUser: StoredUser = {
      _id: id,
      email: normalizedEmail,
      passwordHash,
      role: "customer",
      status: input.verifyNow ? "active" : "pending_verification",
      customerId,
      firstName: input.firstName,
      lastName: input.lastName,
      phone: input.phone || "",
      jobTitle: input.jobTitle || "",
      avatarUrl: null,
      hasCompletedOnboarding: true,
      emailVerified: Boolean(input.verifyNow),
      whatsappVerified: false,
      isSubAccount: true,
      parentUserId: user._id,
      verifiedByCompany: Boolean(input.verifyNow),
      verifiedByCompanyAt: input.verifyNow ? now : null,
      verifiedByUserId: input.verifyNow ? user._id : null,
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
      lastLoginAt: null,
      createdAt: now,
      updatedAt: now,
      __v: 0,
    }

    await db
      .prepare("INSERT INTO users (id, data, revision) VALUES (?, ?, 0)")
      .bind(id, JSON.stringify(newUser))
      .run()

    const safeCopy = { ...newUser }
    delete safeCopy.passwordHash
    return NextResponse.json(
      { success: true, subAccount: formatSubAccount(safeCopy) },
      { status: 201 }
    )
  } catch (err) {
    console.error("[portal/sub-accounts POST]", err)
    return NextResponse.json({ error: "Failed to create sub-account" }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const resolved = await resolveMainCompanyUser(req)
    if ("error" in resolved) return resolved.error
    const { db, user, customerId } = resolved

    const body = await req.json().catch(() => null)
    const parsed = patchSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid update" },
        { status: 400 }
      )
    }

    const input = parsed.data
    const row = await db
      .prepare("SELECT data, revision FROM users WHERE id = ?")
      .bind(input.subAccountId)
      .first<{ data: string; revision: number }>()
    if (!row) {
      return NextResponse.json({ error: "Sub-account not found" }, { status: 404 })
    }

    const target = JSON.parse(row.data) as StoredUser
    if (target.customerId !== customerId || !target.isSubAccount) {
      return NextResponse.json({ error: "Sub-account does not belong to your company" }, { status: 403 })
    }

    const now = new Date().toISOString()
    const updated: StoredUser = { ...target, updatedAt: now }

    if (input.action === "verify") {
      updated.emailVerified = true
      updated.verifiedByCompany = true
      updated.verifiedByCompanyAt = now
      updated.verifiedByUserId = user._id
      if (updated.status === "pending_verification") updated.status = "active"
    } else if (input.action === "unverify") {
      updated.emailVerified = false
      updated.verifiedByCompany = false
      updated.verifiedByCompanyAt = null
      updated.status = "pending_verification"
    } else if (input.action === "activate") {
      updated.status = "active"
      updated.emailVerified = true
      updated.verifiedByCompany = true
      updated.verifiedByCompanyAt = updated.verifiedByCompanyAt || now
    } else if (input.action === "suspend") {
      updated.status = "suspended"
    } else if (input.action === "update") {
      if (input.firstName) updated.firstName = input.firstName
      if (input.lastName) updated.lastName = input.lastName
      if (typeof input.phone === "string") updated.phone = input.phone
      if (typeof input.jobTitle === "string") updated.jobTitle = input.jobTitle
    }

    await db
      .prepare("UPDATE users SET data = ?, revision = revision + 1 WHERE id = ?")
      .bind(JSON.stringify(updated), target._id)
      .run()

    const safeCopy = { ...updated }
    delete safeCopy.passwordHash
    return NextResponse.json({ success: true, subAccount: formatSubAccount(safeCopy) })
  } catch (err) {
    console.error("[portal/sub-accounts PATCH]", err)
    return NextResponse.json({ error: "Failed to update sub-account" }, { status: 500 })
  }
}
