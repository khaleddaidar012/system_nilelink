import { getDatabaseProvider } from "@/lib/db/provider"
import { handleD1AccountAction } from "@/lib/accounts/d1-handlers"
import { NextRequest, NextResponse } from "next/server"
import { connectDB } from "@/lib/mongodb"
import { User, Customer } from "@/lib/models"
import { verifyUserOtp } from "@/lib/auth/otp-service"
import { checkRateLimit } from "@/lib/auth/rate-limiter"
import {
  getSessionFromRequest,
  createAccessToken,
  createRefreshToken,
  setAuthCookies,
} from "@/lib/auth/token-service"

export async function POST(req: NextRequest) {
  try {
    const session = await getSessionFromRequest(req)
    if (!session?.userId) {
      return NextResponse.json({ error: "Unauthorized. Please sign in." }, { status: 401 })
    }

    const body = await req.json()
    const { channel, code } = body

    if (!code || typeof code !== "string" || !(channel === "whatsapp" ? /^\d{6}$/ : /^\d{6}$/).test(code.trim())) {
      return NextResponse.json(
        { error: channel === "whatsapp" ? "Please enter the complete 6 digit code." : "Please enter the 6-digit email code." },
        { status: 400 }
      )
    }

    if (channel !== "email" && channel !== "whatsapp") {
      return NextResponse.json(
        { error: "Invalid channel specified." },
        { status: 400 }
      )
    }

    if (getDatabaseProvider() === "d1") {
      return handleD1AccountAction({ action: "verify-otp", request: req, input: { channel, code } })
    }

    await connectDB()
    const user = await User.findById(session.userId)
    if (!user) {
      return NextResponse.json({ error: "User account not found." }, { status: 404 })
    }

    const now = new Date()
    const cleanCode = code.trim()

    if (channel === "email") {
      if (!user.emailVerificationOtp || user.emailVerificationOtp !== cleanCode) {
        return NextResponse.json(
          { error: "Invalid email verification code. Please check and try again." },
          { status: 400 }
        )
      }
      if (user.emailVerificationOtpExpires && user.emailVerificationOtpExpires < now) {
        return NextResponse.json(
          { error: "Email verification code has expired. Please request a new code." },
          { status: 400 }
        )
      }

      user.emailVerified = true
      user.emailVerificationOtp = undefined
      user.emailVerificationOtpExpires = undefined
      await user.save()
    } else if (channel === "whatsapp") {
      if (!checkRateLimit("mongo-whatsapp-verify:" + session.userId, { windowMs: 600_000, maxAttempts: 10 }).allowed) {
        return NextResponse.json({ error: "Too many verification attempts" }, { status: 429 })
      }
      if (!verifyUserOtp(user, "whatsapp", cleanCode, "account_verification").valid) {
        return NextResponse.json(
          { error: "رمز التفعيل غير صحيح. يرجى التأكد من الرمز الذي تم إرساله إليك عبر الواتساب." },
          { status: 400 }
        )
      }

      user.whatsappVerified = true
      // Consume the single-use code
      user.whatsappVerificationCode = undefined
      user.whatsappVerificationExpires = undefined
      await user.save()
    }

    // Check if customer status should be promoted if both channels are verified
    let customerStatus = session.accountStatus || "warning"
    if (user.emailVerified && user.whatsappVerified && user.customerId) {
      const customer = await Customer.findById(user.customerId)
      if (customer && customer.accountStatus === "warning" && customer.statusReason?.includes("Pending")) {
        // If documents are not yet uploaded, customer remains in good standing for documents
        customerStatus = customer.accountStatus
      }
    }

    // Refresh JWT tokens with latest verification status
    const accessToken = await createAccessToken({
      userId: user._id.toString(),
      email: user.email,
      role: user.role,
      customerId: user.customerId?.toString(),
      accountStatus: customerStatus,
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone,
      emailVerified: user.emailVerified,
      whatsappVerified: user.whatsappVerified,
    })

    const refreshToken = await createRefreshToken({
      userId: user._id.toString(),
      email: user.email,
      role: user.role,
      customerId: user.customerId?.toString(),
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone,
      emailVerified: user.emailVerified,
      whatsappVerified: user.whatsappVerified,
    })

    const response = NextResponse.json({
      success: true,
      message: `${channel === "email" ? "Business Email" : "WhatsApp"} verified successfully!`,
      channel,
      emailVerified: user.emailVerified,
      whatsappVerified: user.whatsappVerified,
      allVerified: user.emailVerified,
      isFullyVerified: user.emailVerified,
    })

    setAuthCookies(response, accessToken, refreshToken, true)
    return response
  } catch (error: unknown) {
    console.error("Verify OTP error:", error)
    return NextResponse.json(
      { error: "Failed to verify code. Please try again." },
      { status: 500 }
    )
  }
}
