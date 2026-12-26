import { getD1 } from "@/lib/db/d1"
import { getDatabaseProvider } from "@/lib/db/provider"
import { createPublicTrackingHandler } from "@/lib/public/public-tracking"

const handler = createPublicTrackingHandler(() => getD1())

export async function POST(request: Request) {
  if (getDatabaseProvider() !== "d1") {
    return Response.json(
      { ok: false, code: "SERVICE_UNAVAILABLE" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    )
  }
  return handler(request)
}
