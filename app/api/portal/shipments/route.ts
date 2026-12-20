import { NextRequest, NextResponse } from "next/server"
import { getSessionFromRequest } from "@/lib/auth/token-service"
import { getD1, requireD1Success } from "@/lib/db/d1"
import { matchesSmartQuery } from "@/lib/shipments/smart-search"
import { linkedShipmentId, type ShipmentExecutionStatus } from "@/lib/shipments/request-shipment"
import { D1UsersRepository } from "@/lib/db/repositories/users"

type RawShipment = {
  id: string
  shipment_date: string
  booking: string
  number_46: string
  ucr: string
  shipping_line: string
  container_count: number
  container_size: string
  shipper: string
  port_of_loading: string
  port_of_discharge: string
  item_name: string
  containers_json: string
  published_invoice_id: string | null
  published_invoice_number: string | null
  published_invoice_token: string | null
  request_id: string | null
  execution_status: ShipmentExecutionStatus | null
}

const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/
const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/

export async function GET(request: NextRequest) {
  const session = await getSessionFromRequest(request)
  if (!session || !["customer", "customer_admin"].includes(session.role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const db = await getD1()
  const account = (await new D1UsersRepository(db).findById(session.userId))?.user
  if (!account || !["customer", "customer_admin"].includes(account.role) ||
      !["active", "pending_verification"].includes(account.status)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  // Use the current membership so a stale session cannot read a former customer's shipments.
  const customerRow = await db
    .prepare(`SELECT id, companyName FROM customers WHERE ${account.customerId ? "id = ?" : "userId = ?"} LIMIT 1`)
    .bind(account.customerId || session.userId)
    .first<{ id: string; companyName: string }>()

  if (!customerRow) {
    return NextResponse.json({
      shipments: [],
      total: 0,
      containers: 0,
      page: 1,
      pageSize: 20,
    })
  }

  const query = request.nextUrl.searchParams
  const q = (query.get("q") || "").trim().slice(0, 200)
  const exportAll = query.get("export") === "print"
  const queryLimit = exportAll ? 20000 : 500
  const month = (query.get("month") || "").trim()
  const dateFrom = (query.get("dateFrom") || "").trim()
  const dateTo = (query.get("dateTo") || "").trim()
  const page = Number(query.get("page") || 1)
  const pageSize = 20

  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > 10000 ||
    (month && !monthPattern.test(month)) ||
    (dateFrom && !isoDatePattern.test(dateFrom)) ||
    (dateTo && !isoDatePattern.test(dateTo)) ||
    (dateFrom && dateTo && dateFrom > dateTo)
  ) {
    return NextResponse.json({ error: "Invalid filter parameters" }, { status: 400 })
  }

  const filters: string[] = [
    `(r.customerId = ? OR (r.id IS NULL AND (
      EXISTS (
        SELECT 1 FROM invoices inv
        WHERE json_extract(inv.data, '$.shipmentRecordId') = s.id
          AND inv.customerId = ?
          AND inv.status != 'cancelled'
          AND json_extract(inv.data, '$.archivedAt') IS NULL
      ) OR (LOWER(TRIM(s.shipper)) = LOWER(TRIM(?)) AND TRIM(s.shipper) <> ''
        AND (SELECT count(*) FROM customers c WHERE LOWER(TRIM(c.companyName)) = LOWER(TRIM(s.shipper))) = 1
        AND NOT EXISTS (SELECT 1 FROM invoices inv WHERE json_extract(inv.data, '$.shipmentRecordId') = s.id AND inv.customerId IS NOT NULL)
      ))))`,
  ]
  const values: string[] = [customerRow.id, customerRow.id, customerRow.companyName || ""]

  if (month) {
    filters.push("s.shipment_date >= ? AND s.shipment_date <= ?")
    values.push(`${month}-01`, `${month}-31`)
  }
  if (dateFrom) {
    filters.push("s.shipment_date >= ?")
    values.push(dateFrom)
  }
  if (dateTo) {
    filters.push("s.shipment_date <= ?")
    values.push(dateTo)
  }

  const rows = requireD1Success(
    await db
      .prepare(
        `SELECT s.id, s.shipment_date, s.booking, s.number_46, s.ucr, s.shipping_line,
                s.container_count, s.container_size, s.shipper, s.port_of_loading,
                s.port_of_discharge, s.item_name, s.containers_json,
                r.id AS request_id,
                CASE WHEN r.status IN ('processing','completed','cancelled') THEN r.status END AS execution_status,
                (SELECT inv.id FROM invoices inv
                 WHERE (json_extract(inv.data, '$.shipmentRecordId') = s.id
                   OR (inv.relatedRequestId = r.id AND json_extract(inv.data, '$.shipmentRecordId') IS NULL))
                   AND inv.customerId = ?
                   AND inv.status NOT IN ('draft', 'cancelled')
                   AND json_extract(inv.data, '$.archivedAt') IS NULL
                 ORDER BY inv.createdAt DESC LIMIT 1) AS published_invoice_id,
                (SELECT inv.invoiceNumber FROM invoices inv
                 WHERE (json_extract(inv.data, '$.shipmentRecordId') = s.id
                   OR (inv.relatedRequestId = r.id AND json_extract(inv.data, '$.shipmentRecordId') IS NULL))
                   AND inv.customerId = ?
                   AND inv.status NOT IN ('draft', 'cancelled')
                   AND json_extract(inv.data, '$.archivedAt') IS NULL
                 ORDER BY inv.createdAt DESC LIMIT 1) AS published_invoice_number,
                (SELECT inv.token FROM invoices inv
                 WHERE (json_extract(inv.data, '$.shipmentRecordId') = s.id
                   OR (inv.relatedRequestId = r.id AND json_extract(inv.data, '$.shipmentRecordId') IS NULL))
                   AND inv.customerId = ?
                   AND inv.status NOT IN ('draft', 'cancelled')
                   AND json_extract(inv.data, '$.archivedAt') IS NULL
                 ORDER BY inv.createdAt DESC LIMIT 1) AS published_invoice_token
         FROM shipment_records s
         LEFT JOIN customer_requests r ON ${linkedShipmentId} = s.id
         WHERE ${filters.join(" AND ")}
         ORDER BY s.shipment_date DESC, s.id DESC
         LIMIT ${queryLimit}`
      )
      .bind(customerRow.id, customerRow.id, customerRow.id, ...values)
      .all()
  ).results as unknown as RawShipment[]

  // Customer-safe projection + smart bilingual filtering (never leaks broker, export_invoice, costs, margins, or draft invoices)
  const mapped = rows
    .map(row => {
      let containerNumbers: string[] = []
      try {
        const parsed = JSON.parse(row.containers_json || "[]") as { number?: string }[]
        containerNumbers = parsed.map(c => c.number || "").filter(Boolean)
      } catch {
        containerNumbers = []
      }
      return {
        id: row.id,
        shipmentDate: row.shipment_date,
        booking: row.booking,
        number46: row.number_46,
        ucr: row.ucr,
        shippingLine: row.shipping_line,
        containerCount: row.container_count,
        containerSize: row.container_size,
        portOfLoading: row.port_of_loading,
        portOfDischarge: row.port_of_discharge,
        itemName: row.item_name,
        requestId: row.request_id,
        executionStatus: row.execution_status,
        containerNumbers,
        publishedInvoice: row.published_invoice_id
          ? {
              id: row.published_invoice_id,
              invoiceNumber: row.published_invoice_number || "",
              token: row.published_invoice_token || "",
            }
          : null,
      }
    })
    .filter(item =>
      matchesSmartQuery(
        [
          item.booking,
          item.number46,
          item.ucr,
          item.shippingLine,
          item.portOfLoading,
          item.portOfDischarge,
          item.itemName,
          ...item.containerNumbers,
        ],
        q
      )
    )

  const total = mapped.length
  const containers = mapped.reduce((sum, item) => sum + (Number(item.containerCount) || 0), 0)
  const exportPageSize = exportAll ? Math.max(1, mapped.length) : pageSize
  const start = (page - 1) * exportPageSize
  const paged = exportAll ? mapped : mapped.slice(start, start + pageSize)

  return NextResponse.json(
    {
      shipments: paged,
      total,
      containers,
      page,
      pageSize: exportPageSize,
    },
    { headers: { "Cache-Control": "private, no-store" } }
  )
}
