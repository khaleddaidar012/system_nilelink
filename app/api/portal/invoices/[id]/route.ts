import { NextRequest, NextResponse } from "next/server"
import mongoose from "mongoose"
import { connectDB } from "@/lib/mongodb"
import { Invoice, Payment } from "@/lib/models"
import { getSessionFromRequest } from "@/lib/auth/token-service"
import { getDatabaseProvider } from "@/lib/db/provider"
import { handleD1Workflow } from "@/lib/workflows/d1-handlers"

export const dynamic = "force-dynamic"
export const revalidate = 0

interface RouteParams {
  params: Promise<{ id: string }>
}

export async function GET(req: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params
    if (getDatabaseProvider() === "d1") {
      return handleD1Workflow({ action: "portal-invoice-detail", request: req, id })
    }

    const session = await getSessionFromRequest(req)
    if (!session?.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Invoice not found" }, { status: 404 })
    }

    await connectDB()
    let customerId = session.customerId
    if (!customerId) {
      const { User } = await import("@/lib/models")
      const user = (await User.findById(session.userId).lean()) as { customerId?: string } | null
      customerId = user?.customerId
    }
    if (!customerId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }

    const invoice = (await Invoice.findOne({
      _id: id,
      customerId,
      status: { $ne: "draft" },
    })
      .select("-internalNotes")
      .lean()) as Record<string, any> | null

    if (!invoice || invoice.archivedAt) {
      return NextResponse.json({ error: "Invoice not found" }, { status: 404 })
    }

    const paymentRows = await Payment.find({
      invoiceId: invoice._id,
      customerId,
      status: { $ne: "cancelled" },
    })
      .select("invoiceId amount currency paymentMethod paymentDate referenceNumber")
      .sort({ paymentDate: -1 })
      .lean()

    const invoiceNumber = invoice.referenceNumber || invoice.invoiceNumber || ""
    const payments = paymentRows.map((p: any) => ({ ...p, invoiceNumber }))

    return NextResponse.json(
      { success: true, invoice, payments },
      { headers: { "Cache-Control": "private, no-store" } },
    )
  } catch (error) {
    console.error("Fetch portal invoice detail error:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
