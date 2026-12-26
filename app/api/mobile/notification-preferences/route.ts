import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { getSessionFromRequest } from "@/lib/auth/token-service"
import { getD1 } from "@/lib/db/d1"
import { getDatabaseProvider } from "@/lib/db/provider"
import { D1MobileDeviceStore, getApprovedSoundMetadataPayload } from "@/lib/notifications/mobile-device-store"

const updatePreferencesSchema = z.object({
  deviceId: z.string().trim().min(4).max(160).optional(),
  notificationsEnabled: z.boolean().optional(),
  soundEnabled: z.boolean().optional(),
  soundPreference: z.enum(["nilelink_stamp", "system_default", "silent"]).optional(),
  locale: z.enum(["ar", "en"]).optional(),
})

export async function GET(req: NextRequest) {
  try {
    const session = await getSessionFromRequest(req)
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    if (getDatabaseProvider() !== "d1") {
      return NextResponse.json({ error: "Mobile preferences require D1 storage" }, { status: 503 })
    }
    const deviceId = new URL(req.url).searchParams.get("deviceId") || undefined
    const store = new D1MobileDeviceStore(await getD1())
    const devices = await store.listActiveDevices(session.userId)
    const selected = deviceId ? devices.find((item) => item.deviceId === deviceId) : devices[0]

    return NextResponse.json({
      success: true,
      preferences: selected
        ? {
            deviceId: selected.deviceId,
            platform: selected.platform,
            notificationsEnabled: selected.notificationsEnabled,
            soundEnabled: selected.soundEnabled,
            soundPreference: selected.soundPreference,
            locale: selected.locale,
            channelVersion: selected.channelVersion,
            updatedAt: selected.updatedAt,
          }
        : {
            notificationsEnabled: true,
            soundEnabled: true,
            soundPreference: "nilelink_stamp",
            locale: "ar",
          },
      soundConfig: getApprovedSoundMetadataPayload(),
    })
  } catch (error) {
    console.error("GET /api/mobile/notification-preferences error:", error)
    return NextResponse.json({ error: "Unable to load notification preferences" }, { status: 500 })
  }
}

export async function PUT(req: NextRequest) {
  try {
    const session = await getSessionFromRequest(req)
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    if (getDatabaseProvider() !== "d1") {
      return NextResponse.json({ error: "Mobile preferences require D1 storage" }, { status: 503 })
    }
    const raw = await req.json().catch(() => null)
    const parsed = updatePreferencesSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid notification preferences payload", issues: parsed.error.issues }, { status: 400 })
    }
    const store = new D1MobileDeviceStore(await getD1())
    const updated = await store.updatePreferences({
      userId: session.userId,
      ...parsed.data,
    })
    return NextResponse.json({
      success: true,
      updatedCount: updated.length,
      preferences: updated.map((item) => ({
        id: item.id,
        userId: item.userId,
        deviceId: item.deviceId,
        platform: item.platform,
        appVersion: item.appVersion,
        channelVersion: item.channelVersion,
        notificationsEnabled: item.notificationsEnabled,
        soundEnabled: item.soundEnabled,
        soundPreference: item.soundPreference,
        locale: item.locale,
        revokedAt: item.revokedAt,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      })),
      soundConfig: getApprovedSoundMetadataPayload(),
    })
  } catch (error) {
    console.error("PUT /api/mobile/notification-preferences error:", error)
    return NextResponse.json({ error: "Unable to update notification preferences" }, { status: 500 })
  }
}
