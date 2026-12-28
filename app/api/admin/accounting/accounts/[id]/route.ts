import { NextRequest } from "next/server"
import { handleD1Workflow } from "@/lib/workflows/d1-handlers"

export const dynamic = "force-dynamic"

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params
  const res = await handleD1Workflow({ action: "accounting-account-statement", request, id })
  res.headers.set("Cache-Control", "private, no-store")
  return res
}
