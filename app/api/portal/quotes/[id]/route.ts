import { getDatabaseProvider } from "@/lib/db/provider"
import { handleD1Workflow } from "@/lib/workflows/d1-handlers"
import { NextRequest, NextResponse } from "next/server"
import { connectDB } from "@/lib/mongodb"
import { Customer, Quote, QuoteItem } from "@/lib/models"
import { getSessionFromRequest } from "@/lib/auth/token-service"

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const session = await getSessionFromRequest(req)
    if (!session?.userId || !["customer", "customer_admin"].includes(session.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    if (getDatabaseProvider() === "d1") {
      return handleD1Workflow({ action: "quote-get", request: req, id: id })
    }

    await connectDB()

    let customerId = session.customerId
    if (!customerId) {
      const { User } = await import("@/lib/models")
      const user = await User.findById(session.userId).lean() as any
      customerId = user?.customerId
      if (!customerId && user?.email) customerId = (await Customer.findOne({ contactEmail: user.email }).select("_id").lean() as any)?._id
    }
    if (!customerId) return NextResponse.json({ error: "Quote not found" }, { status: 404 })
    const quoteId = id
    const quote = await Quote.findOne({ _id: quoteId, customerId }).select("-createdBy").populate("requestId", "trackingNumber subject origin destination").lean()

    if (!quote) {
      return NextResponse.json({ error: "Quote not found" }, { status: 404 })
    }

    const items = await QuoteItem.find({ quoteId }).select("-auditTrail").lean()

    const customerDetails = await Customer.findById(customerId).select("companyName taxCardNumber commercialRegisterNumber -_id").lean()
    return NextResponse.json({ success: true, quote: { ...quote, customerDetails }, items }, { headers: { "Cache-Control": "private, no-store" } })
  } catch (error) {
    console.error("Fetch quote error:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
