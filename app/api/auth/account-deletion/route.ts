import { NextRequest } from "next/server"
import { getD1 } from "@/lib/db/d1"
import {
  handleAccountDeletionPreflight,
  handleAuthenticatedAccountDeletion,
} from "@/lib/workflows/account-deletion"

export const dynamic = "force-dynamic"

export async function GET(request: NextRequest) {
  return handleAccountDeletionPreflight(await getD1(), request)
}

export async function POST(request: NextRequest) {
  return handleAuthenticatedAccountDeletion(await getD1(), request)
}
