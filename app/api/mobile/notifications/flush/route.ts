import { NextRequest, NextResponse } from "next/server"
import { getSessionFromRequest } from "@/lib/auth/token-service"
import { getD1 } from "@/lib/db/d1"
import { getDatabaseProvider } from "@/lib/db/provider"
import { verifyBearerSecret } from "@/lib/notifications/cron-auth"
import { D1NotificationDeliveryCoordinator } from "@/lib/notifications/mobile-device-store"

async function isAuthorizedCron(req: NextRequest): Promise<boolean> {
  const secret = process.env.MOBILE_PUSH_FLUSH_SECRET || process.env.CRON_SECRET
  return verifyBearerSecret(req.headers.get("authorization"), secret)
}

export async function POST(req: NextRequest) {
  try {
    const authorizedByCron = await isAuthorizedCron(req)
    if (!authorizedByCron) {
      const session = await getSessionFromRequest(req)
      if (!session || session.role !== "super_admin") {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 })
      }
    }
    if (getDatabaseProvider() !== "d1") {
      return NextResponse.json({ error: "Mobile push flush requires D1 storage" }, { status: 503 })
    }
    const coordinator = new D1NotificationDeliveryCoordinator(await getD1())
    const summary = await coordinator.drainExpiredBuffered()
    return NextResponse.json({ success: true, summary })
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "mobile_push_flush_error",
        message: error instanceof Error ? error.message : "Unknown error",
      }),
    )
    return NextResponse.json({ error: "Unable to drain pending push notifications" }, { status: 500 })
  }
}
