import type { D1Binding } from "../db/d1"
import { canAccessShipmentData } from "../auth/shipment-access"
import { isReadOnlyDesigner, staffCategoryOf } from "../auth/staff-categories"
import { canOperateRequest } from "../requests/access"
import { requestContainerCount } from "../requests/container-count"
import { reject, type Actor, type Data, type Snapshot, type WorkflowStore } from "../workflows/runtime"

export const linkedShipmentId = "json_extract(r.data, '$.shipmentRecordId')"
export type ShipmentExecutionStatus = "processing" | "completed" | "cancelled"

export function canLinkRequestShipment(actor: Actor, request: Data) {
  const category = staffCategoryOf(actor.user)
  return !isReadOnlyDesigner(actor.user) && canOperateRequest(actor, request) && canAccessShipmentData(actor.user)
    && (actor.user.role === "super_admin" || !category || category === "operations")
}

export async function shipmentExecutionMap(db: D1Binding, ids: string[]) {
  if (!ids.length) return new Map<string, { requestId: string; status: ShipmentExecutionStatus | null }>()
  const rows = await db.prepare(`SELECT ${linkedShipmentId} AS shipmentId, r.id AS requestId,
      CASE WHEN r.status IN ('processing','completed','cancelled') THEN r.status END AS status
    FROM customer_requests r WHERE ${linkedShipmentId} IN (${ids.map(() => "?").join(",")})`)
    .bind(...ids).all<{ shipmentId: string; requestId: string; status: ShipmentExecutionStatus | null }>()
  return new Map(rows.results.map(({ shipmentId, ...execution }) => [shipmentId, execution]))
}

const text = (value: unknown) => typeof value === "string" ? value.trim() : ""

/** Build statements to commit with the request, never overwrite a linked shipment. */
export async function planRequestShipment(store: WorkflowStore, actor: Actor, parent: Snapshot, services: Snapshot[]) {
  const customer = await store.read("customers", parent.data.customerId)
  if (!customer) reject(409, "Request must belong to a registered customer")
  const active = services.filter(row => row.data.status !== "cancelled"
    && (!Array.isArray(parent.data.acceptedServiceIds) || parent.data.acceptedServiceIds.includes(row.id)))
  const value = (key: string) => text(parent.data[key]) || text(parent.data.details?.[key])
    || active.map(row => text(row.data.details?.[key])).find(Boolean) || ""
  const booking = value("booking") || value("bookingNumber") || text(parent.data.trackingNumber)
  if (!booking) reject(409, "Request needs a tracking or booking number")

  const invoice = (await store.list("invoices", "relatedRequestId = ? AND status != 'cancelled' AND json_extract(data,'$.archivedAt') IS NULL", [parent.id]))[0]
  if (invoice && invoice.data.customerId !== customer.id) reject(409, "Invoice and request belong to different customers")
  const recordedId = text(parent.data.shipmentRecordId)
  const invoiceShipmentId = text(invoice?.data.shipmentRecordId)
  if (recordedId && invoiceShipmentId && recordedId !== invoiceShipmentId) reject(409, "Request and invoice refer to different shipments")
  const knownId = recordedId || invoiceShipmentId
  const lookup = knownId ? "id = ?" : "lower(trim(booking)) = lower(trim(?))"
  const key = knownId || booking
  const records = await store.db.prepare(`SELECT id, revision FROM shipment_records WHERE ${lookup} LIMIT 2`)
    .bind(key).all<{ id: string; revision: number }>()
  if (records.results.length > 1 || (knownId && !records.results.length)) reject(409, "Shipment link needs review")
  const existing = records.results[0]
  const shipmentId = existing?.id ?? crypto.randomUUID()
  const guard = crypto.randomUUID()
  const db = store.db
  const extra = [db.prepare(`INSERT INTO _nilelink_write_guards(id,valid)
    SELECT ?, CASE WHEN count(*) = ? THEN 1 ELSE 0 END FROM shipment_records WHERE ${lookup}`)
    .bind(guard, existing ? 1 : 0, key)]
  if (!invoice) {
    const invoiceGuard = crypto.randomUUID()
    extra.push(db.prepare(`INSERT INTO _nilelink_write_guards(id,valid)
      SELECT ?, CASE WHEN NOT EXISTS (SELECT 1 FROM invoices WHERE relatedRequestId = ?
        AND status != 'cancelled' AND json_extract(data,'$.archivedAt') IS NULL) THEN 1 ELSE 0 END`)
      .bind(invoiceGuard, parent.id))
    extra.push(db.prepare("DELETE FROM _nilelink_write_guards WHERE id = ?").bind(invoiceGuard))
  }
  if (existing) {
    const shipmentGuard = crypto.randomUUID()
    const ownershipProven = Boolean(invoiceShipmentId || recordedId)
    extra.push(db.prepare(`INSERT INTO _nilelink_write_guards(id,valid)
      SELECT ?, count(*) FROM shipment_records s WHERE s.id = ? AND s.revision = ?
      AND NOT EXISTS (SELECT 1 FROM customer_requests r WHERE ${linkedShipmentId} = s.id AND r.id <> ?)
      AND NOT EXISTS (
        SELECT 1 FROM invoices i WHERE json_extract(i.data,'$.shipmentRecordId') = s.id
        AND (i.customerId IS NOT ? OR (i.relatedRequestId IS NOT NULL AND i.relatedRequestId <> ?)))
      AND (? = 1 OR EXISTS (
        SELECT 1 FROM invoices i WHERE json_extract(i.data,'$.shipmentRecordId') = s.id AND i.customerId = ?
      ) OR (
        lower(trim(s.shipper)) = lower(trim(?)) AND trim(s.shipper) <> ''
        AND (SELECT count(*) FROM customers c WHERE lower(trim(c.companyName)) = lower(trim(s.shipper))) = 1
      ))`).bind(shipmentGuard, shipmentId, existing.revision, parent.id, customer.id, parent.id,
      ownershipProven ? 1 : 0, customer.id, text(customer.data.companyName)))
    extra.push(db.prepare("DELETE FROM _nilelink_write_guards WHERE id = ?").bind(shipmentGuard))
  } else {
    let count: number | undefined
    try {
      count = requestContainerCount({ ...parent.data, services: active.map(row => row.data) })
    } catch {
      reject(409, "Review conflicting container counts before registering the shipment")
    }
    if (count && count > 10000) reject(409, "Container count exceeds the shipment register limit")
    const date = value("shipmentDate") || value("scheduledDate") || text(parent.data.createdAt)
    const shipmentDate = /^\d{4}-\d{2}-\d{2}/.test(date) ? date.slice(0, 10) : new Date().toISOString().slice(0, 10)
    extra.push(db.prepare(`INSERT INTO shipment_records
      (id, shipment_date, booking, number_46, ucr, shipping_line, container_count, container_size, export_invoice,
        broker, shipper, port_of_loading, port_of_discharge, item_name, hs_code, updated_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(shipmentId, shipmentDate, booking, value("number46"),
        value("ucrValue") || (parent.data.complianceType === "UCR" ? value("complianceNumber") : ""),
        value("shippingLine"), count ?? 1, value("containerSize"), value("exportInvoice"), "",
        text(customer.data.companyName), value("portOfLoading") || value("origin"),
        value("portOfDischarge") || value("destination"), value("itemName"), value("hsCode"), actor.user._id))
  }
  extra.push(db.prepare("DELETE FROM _nilelink_write_guards WHERE id = ?").bind(guard))
  return { shipmentId, checks: [customer, ...services, ...(invoice ? [invoice] : [])], extra }
}
