import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { handleD1AccountAction } from "@/lib/accounts/d1-handlers"
import { verifyPassword } from "@/lib/auth/password"
import { checkRateLimit } from "@/lib/auth/rate-limiter"
import { getSessionFromRequest, clearAuthCookies } from "@/lib/auth/token-service"
import { getDatabaseProvider } from "@/lib/db/provider"
import { connectDB } from "@/lib/mongodb"
import { User } from "@/lib/models/User"

const schema = z.object({
  firstName: z.string().trim().min(2).max(80),
  lastName: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email().max(254),
  username: z.string().trim().toLowerCase().regex(/^(?:[a-z0-9_][a-z0-9_.-]{2,49})?$/),
  currentPassword: z.string().min(1).max(512),
}).strict()

export async function PATCH(request: NextRequest) {
  const fail = (error: string, status: number) => NextResponse.json({ error }, { status })
  if (request.headers.get("origin") !== request.nextUrl.origin) return fail("Invalid origin", 403)
  const session = await getSessionFromRequest(request)
  if (!session || session.tokenType !== "access") return fail("Authentication required", 401)
  if (!["staff", "super_admin"].includes(session.role)) return fail("Staff access required", 403)
  if (!checkRateLimit(`staff-self-update:${session.userId}`, { windowMs: 600_000, maxAttempts: 10 }).allowed) return fail("Too many attempts", 429)
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return fail("Check your account details", 400)
  if (getDatabaseProvider() === "d1") {
    return handleD1AccountAction({ action: "staff-self-update", request, input: parsed.data })
  }

  const { currentPassword, ...profile } = parsed.data
  try {
    await connectDB()
    const user = await User.findById(session.userId).select("+passwordHash")
    if (!user || user.status !== "active" || !["staff", "super_admin"].includes(user.role)) return fail("Staff access required", 403)
    if (!await verifyPassword(currentPassword, user.passwordHash)) return fail("Current password is incorrect", 400)
    const emailChanged = user.email !== profile.email
    const patch = user.set({ ...profile, username: profile.username || user.username })
    if (emailChanged) {
      patch.set("emailVerified", false)
      for (const field of ["emailVerificationToken", "emailVerificationExpires", "emailVerificationOtp", "emailVerificationOtpExpires", "passwordResetToken", "passwordResetExpires", "passwordResetOtp", "passwordResetOtpExpires", "passwordResetChannel"]) patch.set(field, undefined)
    }
    await user.save()
    const response = NextResponse.json({ success: true, signInAgain: emailChanged })
    if (emailChanged) clearAuthCookies(response)
    return response
  } catch (error) {
    if ((error as { code?: number })?.code === 11000) return fail("Email or username is already in use", 409)
    return fail("Account operation failed", 500)
  }
}
