import { getDatabaseProvider } from "@/lib/db/provider"
import { handleD1AccountAction } from "@/lib/accounts/d1-handlers"
import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { connectDB } from "@/lib/mongodb"
import { User } from "@/lib/models"
import { hashPassword, validatePasswordComplexity } from "@/lib/auth/password"
import { verifyUserOtp } from "@/lib/auth/otp-service"

const confirmSchema = z
  .object({
    identifier: z.string().min(3, "Identifier is required").trim(),
    channel: z.enum(["email", "whatsapp"]),
    code: z.string().length(6, "Verification code must be 6 digits"),
    verifyOnly: z.boolean().optional(),
    newPassword: z.string().min(8, "Password must be at least 8 characters").optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.verifyOnly && (!data.newPassword || data.newPassword.length < 8)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["newPassword"],
        message: "Password must be at least 8 characters",
      })
    }
  })

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const parsed = confirmSchema.safeParse(body)

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid input data" },
        { status: 400 }
      )
    }

    const { identifier, channel, code, verifyOnly, newPassword } = parsed.data

    if (!verifyOnly) {
      const passwordCheck = validatePasswordComplexity(newPassword || "")
      if (!passwordCheck.valid) {
        return NextResponse.json({ error: passwordCheck.error }, { status: 400 })
      }
    }

    if (getDatabaseProvider() === "d1") {
      return handleD1AccountAction({ action: "password-reset-confirm", request: req, input: parsed.data })
    }

    await connectDB()

    let user = null
    if (channel === "email") {
      user = await User.findOne({ email: identifier.toLowerCase().trim() })
    } else {
      const digitsOnly = identifier.replace(/\D/g, "")
      const last8Digits = digitsOnly.slice(-8)
      user = await User.findOne({
        $or: [
          { phone: identifier.trim() },
          { phone: { $regex: last8Digits, $options: "i" } },
          { email: identifier.toLowerCase().trim() },
        ],
      })
    }

    if (!user) {
      // Never disclose whether the account exists
      return NextResponse.json(
        { error: "Invalid or expired verification code." },
        { status: 400 }
      )
    }

    const verification = verifyUserOtp(user, channel, code, "password_reset")
    if (!verification.valid) {
      return NextResponse.json(
        { error: verification.error || "Invalid or expired verification code." },
        { status: 400 }
      )
    }

    if (verifyOnly) {
      return NextResponse.json({
        success: true,
        verified: true,
        message: "Verification code confirmed.",
      })
    }

    // Hash and update new password
    user.passwordHash = await hashPassword(newPassword!)
    user.passwordResetOtp = undefined
    user.passwordResetOtpExpires = undefined
    user.passwordResetChannel = undefined
    user.passwordResetToken = undefined
    user.passwordResetExpires = undefined
    await user.save()

    return NextResponse.json({
      success: true,
      message: "Password has been successfully reset. You can now log in with your new password.",
    })
  } catch (error: unknown) {
    console.error("Password reset confirmation error:", error)
    return NextResponse.json(
      { error: "Failed to reset password. Please try again." },
      { status: 500 }
    )
  }
}
