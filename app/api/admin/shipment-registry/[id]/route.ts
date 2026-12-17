import { NextRequest, NextResponse } from "next/server"
import { getSessionFromRequest } from "@/lib/auth/token-service"
import { getShipmentAccess } from "@/lib/auth/shipment-access-server"
import { getD1, requireD1Success } from "@/lib/db/d1"
import { getShipmentStatusSummaryMap, insertNotificationRow } from "@/lib/workflows/staff-requests"

async function ensureDocRequestsTable(db: any) {
  try {
    await db.prepare(`
      CREATE TABLE IF NOT EXISTS shipment_document_requests (
        id TEXT PRIMARY KEY,
        shipment_id TEXT NOT NULL,
        customer_id TEXT,
        title TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'requested',
        requested_by TEXT NOT NULL,
        requested_by_name TEXT NOT NULL DEFAULT '',
        uploaded_file_name TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `).run()
  } catch {}
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSessionFromRequest(request)
  if (!session || !(await getShipmentAccess(session.userId))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const { id } = await params
  const db = await getD1()
  await ensureDocRequestsTable(db)

  const row = await db
    .prepare(
      `SELECT id, revision, shipment_date, booking, number_46, ucr, shipping_line,
              container_count, container_size, export_invoice, broker, shipper,
              port_of_loading, port_of_discharge, item_name, hs_code, containers_json
       FROM shipment_records WHERE id = ? LIMIT 1`
    )
    .bind(id)
    .first<any>()

  if (!row) return NextResponse.json({ error: "Shipment not found" }, { status: 404 })

  let containers: any[] = []
  try { containers = JSON.parse(row.containers_json || "[]") } catch {}

  const statusMap = await getShipmentStatusSummaryMap(db, [row.id])
  const workflow = statusMap[row.id] || null

  // Match customer / company owner by shipper name
  let company: any = null
  if (row.shipper) {
    const cust = await db
      .prepare("SELECT id, companyName, data FROM customers WHERE lower(trim(companyName)) = lower(trim(?)) LIMIT 1")
      .bind(row.shipper)
      .first<any>()
      .catch(() => null)
    if (cust) {
      let cdata: any = {}
      try { cdata = JSON.parse(cust.data || "{}") } catch {}
      const owner = await db
        .prepare("SELECT id, email, data FROM users WHERE customerId = ? ORDER BY id ASC LIMIT 1")
        .bind(cust.id)
        .first<any>()
        .catch(() => null)
      let udata: any = {}
      try { udata = JSON.parse(owner?.data || "{}") } catch {}
      company = {
        id: cust.id,
        companyName: cust.companyName,
        customerCode: cdata.customerCode || "",
        accountStatus: cdata.accountStatus || "active",
        phone: cdata.phone || udata.phone || "",
        email: owner?.email || cdata.email || "",
        ownerName: [udata.firstName, udata.lastName].filter(Boolean).join(" ") || owner?.email || "",
      }
    }
  }

  // Gather per-shipment timeline from linked customer_requests + audit_logs + doc requests
  const timeline: Array<{ id: string; at: string; actor: string; role: string; title: string; detail: string }> = []

  if (row.ucr || row.booking) {
    const reqs = await db
      .prepare(
        `SELECT id, trackingNumber, data FROM customer_requests
         WHERE lower(coalesce(json_extract(data,'$.complianceNumber'),'')) = lower(?)
            OR lower(trackingNumber) = lower(?)
         LIMIT 5`
      )
      .bind(row.ucr || "__none__", row.booking || "__none__")
      .all<any>()
      .catch(() => ({ results: [] }))
    for (const r of reqs.results || []) {
      let rdata: any = {}
      try { rdata = JSON.parse(r.data || "{}") } catch {}
      for (const ev of Array.isArray(rdata.timeline) ? rdata.timeline : []) {
        timeline.push({
          id: ev.eventId || `${r.id}-${ev.timestamp || Math.random()}`,
          at: ev.timestamp || ev.createdAt || row.shipment_date || "",
          actor: ev.actorName || ev.updatedByName || "System",
          role: ev.actorRole || "staff",
          title: ev.title || ev.status || "Update",
          detail: ev.description || ev.comment || "",
        })
      }
    }
  }

  const docRequestsRes = await db
    .prepare("SELECT * FROM shipment_document_requests WHERE shipment_id = ? ORDER BY created_at DESC LIMIT 50")
    .bind(row.id)
    .all<any>()
    .catch(() => ({ results: [] }))
  const docRequests = docRequestsRes.results || []

  for (const dr of docRequests) {
    timeline.push({
      id: `docreq-${dr.id}`,
      at: dr.created_at || "",
      actor: dr.requested_by_name || "Staff",
      role: "staff",
      title: `Document Requested: ${dr.title}`,
      detail: dr.note || (dr.uploaded_file_name ? `Uploaded: ${dr.uploaded_file_name}` : ""),
    })
  }

  timeline.sort((a, b) => String(b.at).localeCompare(String(a.at)))

  return NextResponse.json(
    {
      shipment: { ...row, containers, workflow },
      company,
      docRequests,
      timeline,
    },
    { headers: { "Cache-Control": "private, no-store" } }
  )
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSessionFromRequest(request)
  if (!session || !(await getShipmentAccess(session.userId))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const { id } = await params
  const body = await request.json().catch(() => null) as any
  if (!body || body.action !== "request_document") {
    return NextResponse.json({ error: "Unsupported action" }, { status: 400 })
  }

  const title = String(body.title || "").trim().slice(0, 140)
  const note = String(body.note || "").trim().slice(0, 400)
  if (!title) return NextResponse.json({ error: "Document title is required" }, { status: 400 })

  const db = await getD1()
  await ensureDocRequestsTable(db)

  const ship = await db
    .prepare("SELECT id, booking, ucr, shipper FROM shipment_records WHERE id = ? LIMIT 1")
    .bind(id)
    .first<any>()
  if (!ship) return NextResponse.json({ error: "Shipment not found" }, { status: 404 })

  let customerId: string | null = null
  if (ship.shipper) {
    const cust = await db
      .prepare("SELECT id FROM customers WHERE lower(trim(companyName)) = lower(trim(?)) LIMIT 1")
      .bind(ship.shipper)
      .first<{ id: string }>()
      .catch(() => null)
    customerId = cust?.id || null
  }

  const reqId = crypto.randomUUID()
  const actorName = session.email || "Staff"
  await db
    .prepare(
      `INSERT INTO shipment_document_requests (id, shipment_id, customer_id, title, note, status, requested_by, requested_by_name)
       VALUES (?, ?, ?, ?, ?, 'requested', ?, ?)`
    )
    .bind(reqId, ship.id, customerId, title, note, session.userId, actorName)
    .run()

  // Task 88 & 90: Notify customer about the requested shipment document
  if (customerId) {
    try {
      await insertNotificationRow(db, {
        customerId,
        targetAudience: "customer",
        title: `مطلوب مستند للشحنة ${ship.booking || ship.ucr || ""} — ${title}`,
        message: note || `يرجى رفع المستند المطلوب (${title}) داخل صفحة الشحنات.`,
        actionUrl: `/portal/shipments/${ship.id}`,
      } as any)
    } catch {}
  }

  return NextResponse.json({ success: true, id: reqId })
}
