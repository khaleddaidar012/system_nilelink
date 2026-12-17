import { NextRequest, NextResponse } from "next/server"
import { getSessionFromRequest } from "@/lib/auth/token-service"
import { getShipmentAccess } from "@/lib/auth/shipment-access-server"
import { getD1, requireD1Success } from "@/lib/db/d1"
import { matchesSmartQuery } from "@/lib/shipments/smart-search"
import { getShipmentStatusSummaryMap } from "@/lib/workflows/staff-requests"

export async function GET(request: NextRequest) {
  const session = await getSessionFromRequest(request)
  if (!session || !(await getShipmentAccess(session.userId))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const db = await getD1()
  const q = (request.nextUrl.searchParams.get("q") || "").trim().slice(0, 200)
  const shipper = (request.nextUrl.searchParams.get("shipper") || "").trim().slice(0, 200)

  const rowsRes = await db
    .prepare(
      `SELECT id, revision, shipment_date, booking, number_46, ucr, shipping_line,
              container_count, container_size, export_invoice, broker, shipper,
              port_of_loading, port_of_discharge, item_name, hs_code, containers_json
       FROM shipment_records
       ORDER BY shipment_date DESC, id DESC
       LIMIT 300`
    )
    .all<any>()
  const allRows = requireD1Success(rowsRes).results || []

  const filtered = allRows.filter((row: any) => {
    if (shipper && String(row.shipper || "").toLowerCase() !== shipper.toLowerCase()) return false
    if (!q) return true
    let containers: any[] = []
    try { containers = JSON.parse(row.containers_json || "[]") } catch {}
    return matchesSmartQuery({ ...row, containers }, q)
  })

  const ids = filtered.slice(0, 100).map((r: any) => r.id)
  const statusMap = ids.length ? await getShipmentStatusSummaryMap(db, ids) : {}

  const shippers = [...new Set(allRows.map((r: any) => String(r.shipper || "").trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b)
  )

  const records = filtered.slice(0, 100).map((row: any) => {
    const wf = statusMap[row.id] || null
    let containers: any[] = []
    try { containers = JSON.parse(row.containers_json || "[]") } catch {}
    return {
      id: row.id,
      shipment_date: row.shipment_date || "",
      booking: row.booking || "",
      number_46: row.number_46 || "",
      ucr: row.ucr || "",
      export_invoice: row.export_invoice || "",
      shipper: row.shipper || "",
      shipping_line: row.shipping_line || "",
      container_count: Number(row.container_count || 0),
      container_size: row.container_size || "",
      port_of_loading: row.port_of_loading || "",
      port_of_discharge: row.port_of_discharge || "",
      containers,
      workflow: wf,
    }
  })

  return NextResponse.json(
    { records, total: filtered.length, shippers },
    { headers: { "Cache-Control": "private, no-store" } }
  )
}
