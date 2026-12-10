import { getDatabaseProvider } from "@/lib/db/provider"
import { handleD1Workflow } from "@/lib/workflows/d1-handlers"
import { NextRequest, NextResponse } from "next/server"
import { connectDB } from "@/lib/mongodb"
import { CustomerRequest } from "@/lib/models"
import { getSessionFromRequest } from "@/lib/auth/token-service"

export async function GET(req: NextRequest) {
  try {
    const session = await getSessionFromRequest(req)
    if (!session || (session.role !== "staff" && session.role !== "super_admin")) {
      return NextResponse.json({ error: "Forbidden: Staff access required" }, { status: 403 })
    }

    // Ensure RequestService model is registered before populate
    const { RequestService } = await import("@/lib/models")
    void RequestService

    if (getDatabaseProvider() === "d1") {
      return handleD1Workflow({ action: "admin-requests-list", request: req })
    }

    await connectDB()

    const searchParams = req.nextUrl.searchParams
    const status = searchParams.get("status")
    const limit = Math.min(200, Math.max(1, parseInt(searchParams.get("limit") || "50", 10) || 50))
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1)

    const query: any = {}
    if (status && status !== "all") {
      query.status = status
    }

    // Populate customerId + services for the admin table
    const [requests, total] = await Promise.all([CustomerRequest.find(query)
      .populate({ path: "customerId", select: "companyName contactEmail" })
      .populate({ path: "services", select: "serviceKey status" })
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(), CustomerRequest.countDocuments(query)])

    return NextResponse.json({ requests, total, page, limit }, { headers: { "Cache-Control": "private, no-store" } })
  } catch (error: any) {
    console.error("Fetch admin requests error:", error)
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    )
  }
}
