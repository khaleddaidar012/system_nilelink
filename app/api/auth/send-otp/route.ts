import { getDatabaseProvider } from "@/lib/db/provider"
import { handleD1AccountAction } from "@/lib/accounts/d1-handlers"
import { NextRequest, NextResponse } from "next/server"
import { connectDB } from "@/lib/mongodb"
import { User } from "@/lib/models"
import { getSessionFromRequest } from "@/lib/auth/token-service"
import { createAndSendUserOtp } from "@/lib/auth/otp-service"

import { checkRateLimit } from "@/lib/auth/rate-limiter"

export async function POST(req: NextRequest) {
  try {
    const session = await getSessionFromRequest(req)
    if (!session?.userId) {
      return NextResponse.json({ error: "Unauthorized. Please sign in." }, { status: 401 })
    }

    const body = await req.json()
    const { channel } = body

    if (channel !== "email" && channel !== "whatsapp") {
      return NextResponse.json(
        { error: "Invalid verification channel. Must be 'email' or 'whatsapp'." },
        { status: 400 }
      )
    }

    if (getDatabaseProvider() === "d1") {
      return handleD1AccountAction({ action: "send-otp", request: req, input: { channel } })
    }

    await connectDB()
    const user = await User.findById(session.userId)
    if (!user) {
      return NextResponse.json({ error: "User account not found." }, { status: 404 })
    }

    if (channel === "whatsapp" && !checkRateLimit("mongo-whatsapp-send:" + session.userId, { windowMs: 60_000, maxAttempts: 1 }).allowed) {
      return NextResponse.json({ error: "Wait one minute before requesting a new WhatsApp code" }, { status: 429 })
    }
    // Dispatch OTP using unified service
    const dispatch = await createAndSendUserOtp(user, channel, "account_verification")
    if (!dispatch.success) {
      return NextResponse.json(
        { error: dispatch.error || "Failed to dispatch verification code." },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      channel,
      message:
        channel === "email"
          ? `Verification code dispatched to ${user.email}`
          : `Verification code dispatched to WhatsApp`,
      previewCode: channel === "email" ? dispatch.previewCode : undefined,
      expiresInSeconds: 600,
    })
  } catch (error: unknown) {
    console.error("Send OTP error:", error)
    return NextResponse.json(
      { error: "Failed to dispatch verification code. Please try again." },
      { status: 500 }
    )
  }
}
