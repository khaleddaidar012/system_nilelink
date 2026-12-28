import { NextRequest } from "next/server"
import { getD1 } from "@/lib/db/d1"
import { handlePublicWebAccountDeletion } from "@/lib/workflows/account-deletion"

export const dynamic = "force-dynamic"

export async function POST(request: NextRequest) {
  return handlePublicWebAccountDeletion(await getD1(), request)
}
