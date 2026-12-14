import { z } from "zod"
import { getD1, requireD1Success } from "@/lib/db/d1"
import { sendEmailWithReceipt } from "@/lib/email/send"
import { externalQuotationActor } from "@/lib/quotation-invitations/external"
import { digest } from "@/lib/quotation-invitations/core"
import { canonicalPublicOrigin } from "@/lib/deployment/public-origin.mjs"
import { getEmailConfig } from "@/lib/email/config"

export async function GET(request: Request) {
  const db = await getD1()
  if (!await externalQuotationActor(request, db)) return Response.json({ error: "Forbidden" }, { status: 403 })
  const count = await db.prepare("SELECT COUNT(*) AS pending FROM external_quotations WHERE replied_at IS NULL").first<{ pending: number }>()
  const headers = { "Cache-Control": "private, no-store" }
  if (new URL(request.url).searchParams.get("count") === "1") return Response.json(count, { headers })
  const rows = requireD1Success(await db.prepare("SELECT id, data, created_at, replied_at FROM external_quotations ORDER BY (replied_at IS NULL) DESC, created_at DESC, id DESC LIMIT 100").all<{ id: string; data: string; created_at: string; replied_at: string | null }>())
  return Response.json({ pending: count?.pending ?? 0, requests: rows.results.map(({ data, ...row }) => ({ ...row, contact: JSON.parse(data) })) }, { headers })
}

const inputSchema = z.object({ id: z.uuid(), token: z.string().regex(/^[a-f0-9]{64}$/), locale: z.enum(["ar", "en"]) }).strict()

export async function POST(request: Request) {
  const origin = new URL(request.url).origin
  if (request.headers.get("origin") !== origin) return Response.json({ error: "Forbidden" }, { status: 403 })
  const db = await getD1()
  const actor = await externalQuotationActor(request, db)
  if (!actor) return Response.json({ error: "Forbidden" }, { status: 403 })
  const parsed = inputSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return Response.json({ error: "Invalid reply" }, { status: 400 })
  const { id, token, locale } = parsed.data
  const config = getEmailConfig()
  if (!config.enabled || config.provider !== "resend") return Response.json({ error: "Quotation email delivery unavailable" }, { status: 503 })
  const tokenHash = await digest(token)
  const row = await db.prepare("SELECT data, replied_at, reply_fingerprint FROM external_quotations WHERE id = ?").bind(id).first<{ data: string; replied_at: string | null; reply_fingerprint: string | null }>()
  const offer = await db.prepare("SELECT data FROM quotation_invitations WHERE tokenHash = ?").bind(tokenHash).first<{ data: string }>()
  const email = String(row ? JSON.parse(row.data).email || "" : "").trim().toLowerCase()
  const invitation = offer && JSON.parse(offer.data)
  if (!row || !email || !invitation || invitation.email !== email || invitation.createdBy !== actor.id || invitation.status !== "pending" || Date.parse(invitation.validUntil) <= Date.now()) {
    return Response.json({ error: "The invitation must be valid and belong to this recipient" }, { status: 409 })
  }
  if (row.replied_at && row.reply_fingerprint === tokenHash) return Response.json({ success: true })
  const reservation = requireD1Success(await db.prepare("UPDATE external_quotations SET reply_fingerprint = ? WHERE id = ? AND replied_at IS NULL AND (reply_fingerprint IS NULL OR reply_fingerprint = ?)").bind(tokenHash, id, tokenHash).run())
  if (!reservation.meta.changes) return Response.json({ error: "A reply is already in progress or sent" }, { status: 409 })
  const link = `${canonicalPublicOrigin}/${locale}/quotation-invitation?token=${token}`
  const ar = locale === "ar"
  const body = ar ? "سجّل الدخول أو أنشئ حسابًا بنفس البريد. بعد توثيق بريدك، هيظهر عرض السعر في حسابك." : "Sign in or create an account using this email address. After verifying it, your quotation will appear in your account."
  try {
    const receipt = await sendEmailWithReceipt({
      to: email, locale, subject: ar ? "عرض السعر من نايل لينك لوجستكس" : "Your NileLink Logistics quotation",
      text: `${body}\n\n${link}`,
      html: `<p dir="${ar ? "rtl" : "ltr"}">${body}</p><p><a href="${link}">${ar ? "تسجيل الدخول واستلام العرض" : "Sign in to receive your quotation"}</a></p>`,
      idempotencyKey: `external-quotation-${id}`,
    })
    if (receipt.startsWith("mock-")) throw new Error("No production delivery receipt")
    requireD1Success(await db.prepare("UPDATE external_quotations SET replied_at = COALESCE(replied_at, ?), replied_by = COALESCE(replied_by, ?) WHERE id = ? AND reply_fingerprint = ?").bind(new Date().toISOString(), actor.id, id, tokenHash).run())
    return Response.json({ success: true })
  } catch {
    return Response.json({ error: "Delivery was not confirmed. Retry using the same quotation link." }, { status: 502 })
  }
}
