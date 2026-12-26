import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { getSessionFromRequest } from "@/lib/auth/token-service"
import { getD1 } from "@/lib/db/d1"
import { getDatabaseProvider } from "@/lib/db/provider"
import { D1MobileDeviceStore, getApprovedSoundMetadataPayload } from "@/lib/notifications/mobile-device-store"

const registerDeviceSchema = z.object({
  deviceId: z.string().trim().min(4).max(160),
  platform: z.enum(["android", "ios"]),
  pushToken: z.string().trim().min(16).max(512),
  appVersion: z.string().trim().max(40).optional(),
  channelVersion: z.number().int().min(1).max(100).optional(),
  notificationsEnabled: z.boolean().optional(),
  soundEnabled: z.boolean().optional(),
  soundPreference: z.enum(["nilelink_stamp", "system_default", "silent"]).optional(),
  locale: z.enum(["ar", "en"]).optional(),
})

const deleteDeviceSchema = z.object({
  deviceId: z.string().trim().min(1).max(160).optional(),
  pushToken: z.string().trim().min(1).max(512).optional(),
})

export async function GET(req: NextRequest) {
  try {
    const session = await getSessionFromRequest(req)
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    if (getDatabaseProvider() !== "d1") {
      return NextResponse.json({ error: "Mobile device registry requires D1 storage" }, { status: 503 })
    }
    const store = new D1MobileDeviceStore(await getD1())
    const devices = await store.listActiveDevices(session.userId)
    return NextResponse.json({
      success: true,
      devices: devices.map((item) => ({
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
    console.error("GET /api/mobile/devices error:", error)
    return NextResponse.json({ error: "Unable to load registered devices" }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSessionFromRequest(req)
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    if (getDatabaseProvider() !== "d1") {
      return NextResponse.json({ error: "Mobile device registry requires D1 storage" }, { status: 503 })
    }
    const raw = await req.json().catch(() => null)
    const parsed = registerDeviceSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid mobile device payload", issues: parsed.error.issues }, { status: 400 })
    }
    const store = new D1MobileDeviceStore(await getD1())
    const device = await store.registerDevice({
      userId: session.userId,
      ...parsed.data,
    })
    return NextResponse.json({
      success: true,
      device: {
        id: device.id,
        userId: device.userId,
        deviceId: device.deviceId,
        platform: device.platform,
        appVersion: device.appVersion,
        channelVersion: device.channelVersion,
        notificationsEnabled: device.notificationsEnabled,
        soundEnabled: device.soundEnabled,
        soundPreference: device.soundPreference,
        locale: device.locale,
        revokedAt: device.revokedAt,
        createdAt: device.createdAt,
        updatedAt: device.updatedAt,
      },
      soundConfig: getApprovedSoundMetadataPayload(),
    })
  } catch (error) {
    console.error("POST /api/mobile/devices error:", error)
    return NextResponse.json({ error: "Unable to register mobile device" }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = await getSessionFromRequest(req)
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    if (getDatabaseProvider() !== "d1") {
      return NextResponse.json({ error: "Mobile device registry requires D1 storage" }, { status: 503 })
    }
    const raw = await req.json().catch(() => ({}))
    const parsed = deleteDeviceSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid device revocation payload" }, { status: 400 })
    }
    const store = new D1MobileDeviceStore(await getD1())
    const revokedCount = await store.revokeDevice(session.userId, parsed.data.deviceId, parsed.data.pushToken)
    return NextResponse.json({ success: true, revokedCount })
  } catch (error) {
    console.error("DELETE /api/mobile/devices error:", error)
    return NextResponse.json({ error: "Unable to revoke mobile device" }, { status: 500 })
  }
}
