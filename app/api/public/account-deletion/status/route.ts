import { NextRequest } from "next/server"
import { getD1 } from "@/lib/db/d1"
import { handlePublicDeletionStatus } from "@/lib/workflows/account-deletion"

export const dynamic = "force-dynamic"

export async function GET(request: NextRequest) {
  return handlePublicDeletionStatus(await getD1(), request)
}
