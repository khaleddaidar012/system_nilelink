import { getD1, requireD1Success } from "@/lib/db/d1"
import { getSessionFromRequest } from "@/lib/auth/token-service"
import { isReadOnlyDesigner } from "@/lib/auth/staff-categories"
import type { QuickQuoteData } from "@/types/quick-quote"
import { notification } from "@/lib/workflows/runtime"

export function canReplyToExternalQuotes(actor: { role?: string; staffPermissions?: { canReplyExternalQuotes?: boolean; readOnly?: boolean; staffCategory?: unknown } }) {
  return !isReadOnlyDesigner(actor) && (actor.role === "super_admin" || (actor.role === "staff" && actor.staffPermissions?.canReplyExternalQuotes === true))
}

export async function recordExternalQuotation(id: string, fingerprint: string, data: QuickQuoteData) {
  const db = await getD1()
  const createdAt = new Date().toISOString()
  const notice = notification({ title: "طلب عرض سعر خارجي جديد", message: "يوجد طلب تسعير جديد من الموقع الخارجي.", targetAudience: "staff", actionUrl: "/admin/external-quotations" })
  const results = await db.batch([
    db.prepare("INSERT OR IGNORE INTO external_quotations (id, fingerprint, data, created_at) VALUES (?, ?, ?, ?)")
      .bind(id, fingerprint, JSON.stringify(data), createdAt),
    db.prepare(`INSERT OR IGNORE INTO notifications (id, data)
      SELECT 'extquote:' || ? || ':' || id, json_set(?, '$._id', 'extquote:' || ? || ':' || id, '$.recipientUserId', id)
      FROM users WHERE changes() = 1 AND json_extract(data, '$.status') = 'active'
      AND COALESCE(json_extract(data, '$.staffPermissions.readOnly'), 0) = 0
      AND COALESCE(json_extract(data, '$.staffPermissions.staffCategory'), '') <> 'designer'
      AND (role = 'super_admin' OR (role = 'staff' AND json_extract(data, '$.staffPermissions.canReplyExternalQuotes') = 1))`)
      .bind(id, JSON.stringify(notice), id),
  ])
  results.forEach(requireD1Success)
  const record = await db.prepare("SELECT fingerprint FROM external_quotations WHERE id = ?").bind(id).first<{ fingerprint: string }>()
  return record?.fingerprint === fingerprint
}

export async function externalQuotationActor(request: Request, db: Awaited<ReturnType<typeof getD1>>) {
  const session = await getSessionFromRequest(request)
  if (!session || session.tokenType !== "access") return null
  const row = await db.prepare("SELECT data FROM users WHERE id = ?").bind(session.userId).first<{ data: string }>()
  if (!row) return null
  const actor = JSON.parse(row.data)
  return actor.status === "active" && canReplyToExternalQuotes(actor) ? { id: session.userId } : null
}
