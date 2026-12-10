import { NextRequest, NextResponse } from "next/server"
import { getDatabaseProvider } from "@/lib/db/provider"
import { handleD1Workflow } from "@/lib/workflows/d1-handlers"
import { getSessionFromRequest } from "@/lib/auth/token-service"
import { connectDB } from "@/lib/mongodb"
import { Customer, User } from "@/lib/models"
import { generateCustomerLedger } from "@/lib/engine/customer-ledger-engine"

export const dynamic = "force-dynamic"
export const revalidate = 0

export async function GET(req: NextRequest) {
  try {
    if (getDatabaseProvider() === "d1") return handleD1Workflow({ action: "portal-statement-view", request: req })
    const session = await getSessionFromRequest(req)
    if (!session?.userId || !["customer", "customer_admin"].includes(session.role)) return NextResponse.json({ error: "Customer access required" }, { status: 403 })

    await connectDB()
    let customerId = session.customerId
    if (!customerId) {
      const user = await User.findById(session.userId).select("customerId role").lean() as any
      if (!["customer", "customer_admin"].includes(user?.role)) return NextResponse.json({ error: "Customer access required" }, { status: 403 })
      customerId = user.customerId?.toString()
      if (!customerId && user?.email) customerId = String((await Customer.findOne({ contactEmail: user.email }).select("_id").lean() as any)?._id || "")
    }
    if (!customerId) return NextResponse.json({ error: "Customer profile required" }, { status: 404 })

    const { searchParams } = new URL(req.url)
    const fromDate = searchParams.get("fromDate") || undefined
    const toDate = searchParams.get("toDate") || undefined
    const type = (searchParams.get("type") || "all") as "all" | "shipments" | "invoices" | "payments"
    const currency = searchParams.get("currency") || "EGP"
    const validDate = (value?: string) => !value || /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value
    if (!validDate(fromDate) || !validDate(toDate) || (fromDate && toDate && fromDate > toDate) || !["all", "shipments", "invoices", "payments"].includes(type) || !["EGP", "USD", "EUR"].includes(currency)) {
      return NextResponse.json({ error: "Invalid statement filters" }, { status: 400 })
    }
    const statement = await generateCustomerLedger({
      customerId: String(customerId),
      fromDate,
      toDate,
      filterType: type,
      currency,
      actorSession: { userId: session.userId, name: `${session.firstName} ${session.lastName}`.trim(), email: session.email },
    })
    const safeStatement = { ...statement, entries: statement.entries.map((entry: any) => { const safeEntry = { ...entry }; delete safeEntry.notes; return safeEntry }) }
    return NextResponse.json({ success: true, statement: safeStatement }, { headers: { "Cache-Control": "private, no-store" } })
  } catch (error: any) {
    console.error("Portal statement preview error:", error)
    return NextResponse.json({ error: error.message || "Unable to generate statement" }, { status: 400 })
  }
}
