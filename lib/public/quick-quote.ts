import {quickQuoteSchema, type QuickQuoteData} from "@/types/quick-quote"

type Message = {subject: string; html: string; text: string; replyTo?: string; idempotencyKey: string}
type Delivery = (message: Message) => Promise<string>
const escape = (value: string) => value.replace(/[&<>"']/g, character => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[character]!))
const json = (body: unknown, status: number) => Response.json(body, {status, headers: {"Cache-Control": "no-store"}})

// Delivery is injected so contract tests never contact a real email provider.
export function createQuickQuoteHandler(deliver: Delivery, record?: (key: string, fingerprint: string, data: QuickQuoteData) => Promise<boolean>) {
  return async function POST(request: Request) {
    try {
      const key = request.headers.get("Idempotency-Key") || ""
      if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(key)) return json({success: false, code: "INVALID_REQUEST"}, 400)
      if (Number(request.headers.get("content-length")) > 4096) return json({success: false, code: "INVALID_REQUEST"}, 413)
      const raw = await request.text()
      if (raw.length > 4096) return json({success: false, code: "INVALID_REQUEST"}, 413)
      let body: unknown
      try { body = JSON.parse(raw) } catch { return json({success: false, code: "INVALID_REQUEST"}, 400) }
      const parsed = quickQuoteSchema.safeParse(body)
      if (!parsed.success) return json({success: false, code: "VALIDATION_FAILED", fields: [...new Set(parsed.error.issues.map(issue => issue.path[0]).filter(Boolean))]}, 400)
      const data = parsed.data
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(data)))
      const fingerprint = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("")
      if (record && !await record(key.toLowerCase(), fingerprint, data)) return json({success: false, code: "REQUEST_CONFLICT"}, 409)
      const rows: Array<[string, string]> = [
        ...(data.fullName ? [["Full Name", data.fullName] as [string, string]] : []),
        ...(data.email ? [["Email", data.email] as [string, string]] : []),
        ["Phone / WhatsApp", data.phone],
        ["Origin", data.from],
        ["Destination", data.to],
        ["Shipment Type", data.shipmentType],
        ...(data.cargo ? [["Cargo Details", data.cargo] as [string, string]] : []),
      ]
      const text = [
        "NileLink Logistics — New Quick Quote Inquiry",
        "============================================",
        "",
        ...rows.map(([label, value]) => `${label === "Phone / WhatsApp" ? "Phone" : label}: ${value}`),
        "",
        "Please reply to the customer with an itemised quotation.",
      ].join("\n")

      const tableRows = rows
        .map(([label, value]) => {
          const safeLabel = escape(label)
          const safeValue = escape(value)
          const renderedValue =
            label === "Email"
              ? `<a href="mailto:${safeValue}" style="color:#C2522B;text-decoration:underline;font-weight:600;">${safeValue}</a>`
              : safeValue
          return `<tr>
            <td style="padding:12px 16px;border-bottom:1px solid #E5E0D5;background-color:#F9F7F2;font-weight:700;color:#141413;width:180px;vertical-align:top;font-size:13px;">${safeLabel}</td>
            <td style="padding:12px 16px;border-bottom:1px solid #E5E0D5;background-color:#FFFFFF;color:#262624;vertical-align:top;font-size:14px;line-height:1.5;">${renderedValue}</td>
          </tr>`
        })
        .join("")

      const html = `<!DOCTYPE html>
<html>
<body style="margin:0;padding:24px;background-color:#F4F1EA;font-family:Arial,Helvetica,sans-serif;color:#141413;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;margin:0 auto;background-color:#FFFFFF;border:1px solid #DFD9CE;border-radius:10px;overflow:hidden;">
    <tr>
      <td style="background-color:#121211;padding:22px 24px;border-bottom:3px solid #C2522B;">
        <div style="font-size:11px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;color:#E07A47;">NILELINK LOGISTICS</div>
        <h1 style="margin:6px 0 0 0;font-size:20px;font-weight:700;color:#FFFFFF;">New Quick Quote Inquiry</h1>
      </td>
    </tr>
    <tr>
      <td style="padding:20px 24px 8px 24px;font-size:14px;color:#44423E;line-height:1.6;">
        A new quotation request has been submitted from the website. Details are listed below:
      </td>
    </tr>
    <tr>
      <td style="padding:12px 24px 24px 24px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;border:1px solid #E5E0D5;">
          ${tableRows}
        </table>
      </td>
    </tr>
    <tr>
      <td style="padding:14px 24px;background-color:#F9F7F2;border-top:1px solid #E5E0D5;font-size:12px;color:#6E6B64;">
        NileLink Logistics · nilelinklogistics.com
      </td>
    </tr>
  </table>
</body>
</html>`

      const receipt = await deliver({
        subject: data.fullName
          ? `NileLink Logistics — Quick Quote from ${data.fullName} (${data.from} → ${data.to})`
          : `NileLink Logistics — New quick quote inquiry (${data.from} → ${data.to})`,
        text,
        html,
        ...(data.email ? {replyTo: data.email} : {}),
        idempotencyKey: `quick-quote-${key}-${fingerprint}`,
      })
      if (!receipt || receipt.startsWith("mock-")) throw new Error("No delivery receipt")
      return json({success: true}, 200)
    } catch {
      return json({success: false, code: "DELIVERY_UNAVAILABLE"}, 503)
    }
  }
}
