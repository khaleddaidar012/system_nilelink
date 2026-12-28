import { NextRequest } from "next/server"
import { handleD1Workflow } from "@/lib/workflows/d1-handlers"

export const dynamic = "force-dynamic"

export async function GET(request: NextRequest) {
  const res = await handleD1Workflow({ action: "accounting-overview", request })
  res.headers.set("Cache-Control", "private, no-store")
  return res
}
