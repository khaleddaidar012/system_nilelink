import { getDatabaseProvider } from "@/lib/db/provider"
import { handleD1Workflow } from "@/lib/workflows/d1-handlers"
import { NextRequest, NextResponse } from "next/server"
import { PricingRule } from "@/lib/models/PricingRule"
import { connectDB } from "@/lib/mongodb"
import { getSessionFromRequest } from "@/lib/auth/token-service"

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    if (getDatabaseProvider() === "d1") {
      return handleD1Workflow({ action: "pricing-update", request: req, id: id })
    }

    const session = await getSessionFromRequest(req)
    if (session?.role !== "super_admin" && session?.role !== "staff") {
      return NextResponse.json({ error: "Staff access required" }, { status: 403 })
    }
    if (req.method !== "GET" && (session.staffPermissions?.readOnly || session.staffPermissions?.staffCategory === "designer")) {
      return NextResponse.json({ error: "Read-only account" }, { status: 403 })
    }

    await connectDB()
    const body = await req.json()
    const updatedRule = await PricingRule.findByIdAndUpdate(id, body, { new: true, runValidators: true })
    if (!updatedRule) {
      return NextResponse.json({ success: false, error: "Pricing rule not found" }, { status: 404 })
    }
    return NextResponse.json({ success: true, data: updatedRule })
  } catch (error) {
    console.error("Error updating pricing rule:", error)
    return NextResponse.json({ success: false, error: "Failed to update pricing rule" }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    if (getDatabaseProvider() === "d1") {
      return handleD1Workflow({ action: "pricing-delete", request: req, id: id })
    }

    const session = await getSessionFromRequest(req)
    if (session?.role !== "super_admin" && session?.role !== "staff") {
      return NextResponse.json({ error: "Staff access required" }, { status: 403 })
    }
    if (req.method !== "GET" && (session.staffPermissions?.readOnly || session.staffPermissions?.staffCategory === "designer")) {
      return NextResponse.json({ error: "Read-only account" }, { status: 403 })
    }

    await connectDB()
    const deletedRule = await PricingRule.findByIdAndDelete(id)
    if (!deletedRule) {
      return NextResponse.json({ success: false, error: "Pricing rule not found" }, { status: 404 })
    }
    return NextResponse.json({ success: true, data: deletedRule })
  } catch (error) {
    console.error("Error deleting pricing rule:", error)
    return NextResponse.json({ success: false, error: "Failed to delete pricing rule" }, { status: 500 })
  }
}
