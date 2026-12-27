import {canOperateRequest} from "../requests/access"
import {isReadOnlyDesigner} from "../auth/staff-categories"
import {accountHealth,expiryInstant,isAccountDocument} from "../compliance/account-health"
import {d1MandatoryKeys} from "../compliance/d1"
import { z } from "zod"
import { documentStorageKey } from "../storage/document-key.mjs"
import { createHash } from "node:crypto"
import { WorkflowStore, body, reject, response, timestamped, notification, now, validDate, fields, requireStaff, requireCustomer, own, paging, staff } from "./runtime"
import type { Actor, Snapshot, WorkflowInput, Change, Data } from "./runtime"
import { liveEmailConfigured } from "../email/readiness"
import { sendEmailWithReceipt } from "../email/send"

export interface WorkflowStorage {
  put(bytes: Buffer, key: string, mime: string, metadata: Record<string, string>): Promise<{ fileHash: string; fileSize: number }>
  get(key: string): Promise<{ body: unknown; contentType: string; contentLength: number }>
  remove(key: string): Promise<boolean>
}
export const defaultStorage: WorkflowStorage = {
  async put(bytes, key, mime) { return (await import("../storage/d1-preview-storage")).putPreviewFile(bytes, key, mime) },
  async get(key) { return (await import("../storage/d1-preview-storage")).readPreviewOrSourceFile(key) },
  async remove(key) { return (await import("../storage/d1-preview-storage")).removePreviewFile(key) },
}
export function documentHealth(documents: Data[], currentTime = Date.now(), previousStatus?: string) { return accountHealth(documents,{accountStatus:previousStatus},currentTime) }

function activity(actor: Actor, http: Request, doc: Data, action: string, extra = {}) {
  return timestamped({ documentId: doc._id, customerId: doc.customerId, actorId: actor.user._id,
    actorType: staff(actor.user) ? "staff" : "customer", actorName: `${actor.user.firstName} ${actor.user.lastName}`,
    action, ipAddress: http.headers.get("x-forwarded-for")?.split(",")[0] || "", userAgent: http.headers.get("user-agent") || "", ...extra })
}
const documentView = (doc: Data) => ({ id: doc._id, ...fields(doc, ["entityType", "entityId", "documentPurpose", "title", "category", "fileName", "fileUrl", "fileSize", "mimeType", "status", "startDate", "expiryDate", "rejectionReason", "reviewNotes", "warningEscalationTier", "reviewedBy", "reviewedAt", "createdAt"]) })
const customerDocumentView = (doc: Data) => ({ id: doc._id, ...fields(doc, ["entityType", "entityId", "documentPurpose", "title", "category", "fileName", "fileUrl", "fileSize", "mimeType", "status", "startDate", "expiryDate", "rejectionReason", "warningEscalationTier", "reviewedAt", "createdAt"]) })
function safeKey(key: unknown): string {
  if (typeof key !== "string" || !key || key.startsWith("/") || key.includes("\\") || key.includes("\0") || key.split("/").some(segment => segment === ".." || segment === ".")) return reject(409, "Document storage mapping requires migration review")
  return key
}

export async function handleDocuments(store: WorkflowStore, actor: Actor, args: WorkflowInput, storage: WorkflowStorage) {
  const { action, request: http, id } = args
  const url = new URL(http.url)
  if (action.startsWith("admin-")) requireStaff(actor.user, action === "admin-document-warning" ? "canSendAlerts" : "canReviewDocuments")
  else if (action !== "document-download") requireCustomer(actor)

  if (action === "document-upload") {
    const customer = requireCustomer(actor)
    const form = await http.formData().catch(() => reject(400, "Invalid upload form"))
    const files = form.getAll("files")
    const categories = form.getAll("categories")
    const titles = form.getAll("titles")
    if (!files.length || files.length > 20) reject(400, "Upload between 1 and 20 files")
    for (const file of files) {
      if (!(file instanceof File) || !file.name.trim() || !["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size < 1 || file.size > 10 * 1024 * 1024) reject(400, "Invalid file type or size (maximum 10MB)")
    }
    const rawEntityId = form.get("entityId")
    const entityId = typeof rawEntityId === "string" && rawEntityId.trim() ? rawEntityId.trim() : null
    const parent = entityId ? await store.read("customer_requests", entityId) : null
    if (entityId && (!parent || parent.data.customerId !== customer.id)) reject(403, "Invalid document entity")

    // MOB-025: Atomic Idempotency-Key deduplication so resumable queue retries after a network drop NEVER duplicate documents.
    const rawIdemKey = (http.headers.get("idempotency-key") || "").trim()
    const idemKey = rawIdemKey.length >= 8 && rawIdemKey.length <= 160 ? rawIdemKey : null
    const scopedIdemKey = idemKey ? `${customer.id}:document-upload:${idemKey}` : null
    if (scopedIdemKey) {
      const existingRows = await store.list(
        "documents",
        "customerId = ? AND isArchived = 0 AND json_extract(data, '$.d1IdempotencyKey') = ?",
        [customer.id, scopedIdemKey],
        "id ASC",
      )
      if (existingRows.length > 0) {
        return response(
          {
            success: true,
            replayed: true,
            message: `${existingRows.length} document(s) already uploaded and submitted for review.`,
            documents: existingRows.map(row => customerDocumentView(row.data)),
          },
          200,
        )
      }
    }

    const current = await store.list("documents", "customerId = ? AND isArchived = 0", [customer.id])
    if (!entityId && current.filter(row=>isAccountDocument(row.data)).length + files.length > (customer.data.maxAllowedDocuments || 20)) reject(400, "Document quota exceeded")
    const documents: Data[] = []
    const pending: string[] = []
    try {
      for (let index = 0; index < files.length; index++) {
        const file = files[index] as File
        const deterministicDocId = scopedIdemKey
          ? createHash("sha256").update(`${scopedIdemKey}:doc:${index}`).digest("hex").slice(0, 24)
          : undefined
        const doc = timestamped({
          ...(deterministicDocId ? { _id: deterministicDocId } : {}),
          ...(scopedIdemKey ? { d1IdempotencyKey: scopedIdemKey } : {}),
          customerId: customer.id,
          uploadedBy: actor.user._id,
        })
        const filename = file.name.replace(/[/\\?%*:|"<>\u0000-\u001f]/g, "_").replace(/\s+/g, "_").slice(0, 100) || "document"
        const key = `clients/${customer.id}/documents/${doc._id}_${filename}`
        await store.db.prepare("INSERT INTO _nilelink_storage_pending (storageKey, ownerId, createdAt) VALUES (?, ?, ?)").bind(key, actor.user._id, now()).run()
        pending.push(key)
        const bytes = Buffer.from(await file.arrayBuffer())
        const expectedHash = createHash("sha256").update(bytes).digest("hex")
        const result = await storage.put(bytes, key, file.type, { customerId: customer.id, uploadedBy: actor.user._id, originalName: file.name })
        if (result.fileSize !== file.size || result.fileHash !== expectedHash) throw new Error("Storage integrity metadata is invalid")
        Object.assign(doc, { title: typeof titles[index] === "string" && String(titles[index]).trim() ? String(titles[index]).trim() : file.name.replace(/\.[^/.]+$/, ""), category: typeof categories[index] === "string" ? categories[index] : "other",
          fileName: file.name, storedFileName: `${doc._id}_${filename}`, storageKey: key, fileUrl: `/api/portal/documents/${doc._id}/download`,
          fileSize: result.fileSize, fileHash: result.fileHash, mimeType: file.type, entityType: parent ? "CustomerRequest" : "Customer", entityId: parent?.id || customer.id,
          status: "pending_review", warningEscalationTier: "none", isArchived: false, startDate: null, expiryDate: null, reviewedBy: null, reviewedAt: null })
        documents.push(doc)
      }
      const updates: Change[] = [{ before: customer, patch: {} }]
      if (parent?.data.status === "document_required") updates.push({ before: parent, patch: { status: "document_under_review", timeline: [...(parent.data.timeline || []), { status: "document_under_review", title: "Document Submitted", comment: "Pending staff review.", updatedBy: actor.user._id, createdAt: now() }] } })
      await store.commit({ checks: [actor.snapshot, ...(parent ? [parent] : [])], updates, inserts: [
        ...documents.map(data => ({ table: "documents" as const, data })),
        ...documents.map(doc => ({ table: "document_activity_logs" as const, data: activity(actor, http, doc, "upload", { newState: { title: doc.title, category: doc.category, status: doc.status } }) })),
        { table: "notifications", data: notification({ recipientCustomerId: customer.id, targetAudience: "staff", title: "New Documents Awaiting Review", message: `${customer.data.companyName} uploaded ${documents.length} document(s).`, type: "document_uploaded", actionUrl: "/admin/documents/review", ...(parent ? { relatedRequestId: parent.id } : {}) }) },
        { table: "notifications", data: notification({ recipientCustomerId: customer.id, recipientUserId: actor.user._id, title: `تم رفع ${documents.length} مستند(ات) بنجاح`, message: "تم رفع مستنداتك وهي الآن قيد المراجعة.", type: "document_uploaded", actionUrl: "/portal/documents" }) },
      ], extra: pending.map(key => store.db.prepare("DELETE FROM _nilelink_storage_pending WHERE storageKey = ? AND ownerId = ?").bind(key, actor.user._id)) })
    } catch (error) {
      // If a concurrent retry with the same Idempotency-Key already committed, replay cleanly without error.
      if (scopedIdemKey) {
        const replayedRows = await store.list(
          "documents",
          "customerId = ? AND isArchived = 0 AND json_extract(data, '$.d1IdempotencyKey') = ?",
          [customer.id, scopedIdemKey],
          "id ASC",
        ).catch(() => [])
        if (replayedRows.length > 0) {
          return response(
            {
              success: true,
              replayed: true,
              message: `${replayedRows.length} document(s) already uploaded and submitted for review.`,
              documents: replayedRows.map(row => customerDocumentView(row.data)),
            },
            200,
          )
        }
      }
      // A timeout after commit is uncertain. Check the durable metadata before
      // deleting any newly uploaded object; retain the journal if D1 is down.
      let committed = false
      try {
        const references = await Promise.all(pending.map(key => store.list("documents", "storageKey = ?", [key])))
        committed = documents.length === files.length && references.length === files.length && references.every((rows, index) =>
          rows.length === 1 && rows[0].id === documents[index]._id && JSON.stringify(rows[0].data) === JSON.stringify(documents[index]))
        if (!committed) for (let index = 0; index < pending.length; index++) {
          if (!references[index].length && await storage.remove(pending[index])) await store.db.prepare("DELETE FROM _nilelink_storage_pending WHERE storageKey = ? AND ownerId = ?").bind(pending[index], actor.user._id).run()
        }
      } catch { /* Preserve journal and objects for reconciliation; never guess. */ }
      if (!committed) throw error
    }
    return response({ success: true, replayed: false, message: `${documents.length} document(s) uploaded successfully and submitted for review.`, documents: documents.map(customerDocumentView) }, 201)
  }

  if (action === "documents-list" || action === "admin-documents-review" || action === "admin-documents-expiring" || action === "admin-request-documents") {
    let rows: Snapshot[]
    let accountActiveCount = 0
    if (action === "documents-list") {
      rows = await store.list("documents", "customerId = ? AND isArchived = 0", [actor.customer!.id], "createdAt DESC, id DESC")
      accountActiveCount = rows.filter(row => isAccountDocument(row.data)).length
    }
    else if (action === "admin-request-documents") {
      const parent = id ? await store.read("customer_requests", id) : null
      if (!parent) reject(404, "Request not found")
      rows = await store.list("documents", "customerId = ? AND json_extract(data, '$.entityId') = ? AND json_extract(data, '$.entityType') = 'CustomerRequest' AND isArchived = 0", [parent!.data.customerId, parent!.id], "createdAt DESC")
      rows = rows.filter(row => /invoice|فاتور[ةه]|rechnung|facture|fattura|фактур|发票/i.test(row.data.title || ""))
    } else rows = await store.list("documents", action === "admin-documents-review" ? "status = 'pending_review' AND isArchived = 0" : "expiryDate IS NOT NULL AND expiryDate <= ? AND isArchived = 0", action === "admin-documents-review" ? [] : [new Date(Date.now() + 30 * 86400000).toISOString()], action === "admin-documents-review" ? "createdAt ASC" : "expiryDate ASC")
    if (action === "documents-list") {
      const entityIdParam = url.searchParams.get("entityId")
      const scopeParam = url.searchParams.get("scope")
      if (entityIdParam) {
        rows = rows.filter(row => !row.data.supersededBy && row.data.entityId === entityIdParam && row.data.documentPurpose !== "final_shipment")
      } else if (scopeParam === "all") {
        rows = rows.filter(row => !row.data.supersededBy && row.data.documentPurpose !== "final_shipment")
      } else {
        rows = rows.filter(row => isAccountDocument(row.data))
      }
    }
    const category = url.searchParams.get("category"), status = url.searchParams.get("status"), search = url.searchParams.get("search")
    if (category && category !== "all") rows = rows.filter(row => row.data.category === category)
    if (status && status !== "all") rows = rows.filter(row => row.data.status === status)
    if (search) {
      let regex: RegExp
      try { regex = new RegExp(search, "i") } catch { return reject(400, "Invalid search expression") }
      rows = rows.filter(row => regex.test(row.data.title || "") || regex.test(row.data.fileName || ""))
    }
    const total = rows.length
    const { page, limit } = paging(url)
    if (action === "documents-list") rows = rows.slice((page - 1) * limit, page * limit)
    const documents = []
    for (const row of rows) {
      const doc = row.data
      if (action === "admin-documents-review" || action === "admin-documents-expiring") {
        const customer = await store.read("customers", doc.customerId)
        const uploader = doc.uploadedBy ? await store.read("users", doc.uploadedBy) : null
        const daysLeft = doc.expiryDate ? Math.ceil((Date.parse(doc.expiryDate) - Date.now()) / 86400000) : null
        let requestTrackingNumber: string | null = null
        let requestSubject: string | null = null
        if (doc.entityType === "CustomerRequest" && typeof doc.entityId === "string" && doc.entityId) {
          const reqRow = await store.read("customer_requests", doc.entityId)
          if (reqRow) {
            requestTrackingNumber = typeof reqRow.data.trackingNumber === "string" ? reqRow.data.trackingNumber : null
            requestSubject = typeof reqRow.data.subject === "string" ? reqRow.data.subject : null
          }
        }
        documents.push({ ...documentView(doc), revision: row.revision, customerId: customer?.id || doc.customerId || "", customerAccountStatus: customer?.data.accountStatus || null, companyName: customer?.data.companyName || "Unknown Company", commercialRegisterNumber: customer?.data.commercialRegisterNumber || "—",
          uploadedByName: uploader ? `${uploader.data.firstName} ${uploader.data.lastName}` : "Customer", uploadedByEmail: uploader?.data.email || "",
          ...(requestTrackingNumber ? { requestTrackingNumber } : {}),
          ...(requestSubject ? { requestSubject } : {}),
          ...(action === "admin-documents-expiring" ? { contactEmail: customer?.data.contactEmail || "", contactPhone: customer?.data.contactPhone || "", daysLeft,
            tier: daysLeft! <= 0 ? "expired" : daysLeft! <= 5 ? "5d" : daysLeft! <= 10 ? "10d" : daysLeft! <= 20 ? "20d" : "30d", lastNotificationSentAt: doc.lastNotificationSentAt } : {}) })
      } else if (action === "documents-list") {
        let requestTrackingNumber: string | null = null
        let requestSubject: string | null = null
        if (doc.entityType === "CustomerRequest" && typeof doc.entityId === "string" && doc.entityId) {
          const reqRow = await store.read("customer_requests", doc.entityId)
          if (reqRow && reqRow.data.customerId === actor.customer!.id) {
            requestTrackingNumber = typeof reqRow.data.trackingNumber === "string" ? reqRow.data.trackingNumber : null
            requestSubject = typeof reqRow.data.subject === "string" ? reqRow.data.subject : null
          }
        }
        documents.push({
          ...customerDocumentView(doc),
          ...(requestTrackingNumber ? { requestTrackingNumber } : {}),
          ...(requestSubject ? { requestSubject } : {}),
        })
      } else {
        const reviewer = doc.reviewedBy ? await store.read("users", doc.reviewedBy) : null
        documents.push({ ...documentView(doc), reviewedBy: reviewer ? fields(reviewer.data, ["_id", "firstName", "lastName"]) : null })
      }
    }
    const maxAllowedDocuments = actor.customer?.data.maxAllowedDocuments || 20
    return response({
      success: true,
      documents,
      total,
      totalCount: total,
      ...(action === "documents-list"
        ? {
            pagination: { total, page, limit, pages: Math.ceil(total / limit) },
            quota: { used: accountActiveCount, max: maxAllowedDocuments },
          }
        : {}),
    })
  }
  const document = id ? await store.read("documents", id) : null
  if (!document || document.data.isArchived) return reject(404, "Document not found")
  if (action === "document-download") {
    if (!staff(actor.user)) own(actor, document)
    if(document.data.documentPurpose==="final_shipment"&&staff(actor.user)){const request=await store.read("customer_requests",document.data.entityId);if(!request||!canOperateRequest(actor,request.data))reject(403,"Request access required")}
    const key = documentStorageKey(document.data)
    if (!key) return reject(409, "Source document storage location requires review")
    const result = await storage.get(safeKey(key))
    if (result.contentLength !== document.data.fileSize || (document.data.fileHash && result.body instanceof Uint8Array && createHash("sha256").update(result.body).digest("hex") !== document.data.fileHash)) {
      reject(409, "Document file integrity requires migration review")
    }
    await store.commit({ checks: [actor.snapshot, document], inserts: [{ table: "document_activity_logs", data: activity(actor, http, document.data, "download") }] })
    return new Response(result.body as BodyInit, { headers: { "Content-Type": document.data.mimeType || result.contentType || "application/octet-stream", "Content-Length": String(result.contentLength), "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `${url.searchParams.get("view") === "inline" ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(document.data.fileName)}` } })
  }
  if(document.data.documentPurpose==="final_shipment")reject(409,"Manage final shipment documents from their request")
  const customer = await store.read("customers", document.data.customerId)
  if (!customer) return reject(409, "Document customer requires migration review")
  if (action === "admin-document-warning") {
    const input = await body(args)
    if (!["email", "whatsapp", "multi"].includes(input.channel)) reject(400, "Invalid warning channel")
    const live = liveEmailConfigured()
    if (live && input.channel !== "email") reject(503, "WhatsApp warning delivery is not configured; select email")
    if (live && !z.string().email().safeParse(customer.data.contactEmail).success) reject(400, "Customer email is missing or invalid")
    const note = notification({ recipientCustomerId: customer.id, title: `Expiry Warning: ${document.data.title}`, message: input.customMessage || `Please renew the document "${document.data.title}".`, channel: input.channel, type: "manual_staff_warning", severity: "warning", relatedDocumentId: document.id,
      actionUrl: "/portal/documents", emailStatus: input.channel !== "whatsapp" ? "pending" : "not_applicable", whatsappStatus: input.channel !== "email" ? "pending" : "not_applicable", dispatchedBy: actor.user._id })
    await store.commit({ checks: [actor.snapshot, customer], updates: [{ before: document, patch: { lastNotificationQueuedAt: now() } }], inserts: [{ table: "notifications", data: note }, { table: "document_activity_logs", data: activity(actor, http, document.data, "warning_queued", { notes: `Warning queued via ${input.channel}; delivery not yet confirmed.` }) }] })
    if (live) {
      const queued = await store.read("notifications", note._id)
      if (!queued) reject(503, "Warning request needs review")
      const escape = (value: string) => value.replace(/[&<>"']/g, item => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[item]!)
      let receipt: string
      try { receipt = await sendEmailWithReceipt({ to: customer.data.contactEmail, subject: "NileLink Logistics — Document renewal required", html: `<p>${escape(String(note.message))}</p>`, idempotencyKey: `nilelink-warning-${note._id}` }) }
      catch { await store.commit({ updates: [{ before: queued, patch: { emailStatus: "uncertain" } }] }); reject(503, "Email outcome needs review; do not resend automatically") }
      await store.commit({ updates: [{ before: queued, patch: { emailStatus: "sent", emailReceiptId: receipt, sentAt: now() } }] })
      return response({ success: true, queued: false, notificationId: note._id, message: "Email accepted by provider" })
    }
    return response({ success: true, queued: true, message: "Expiry warning queued; delivery is not yet confirmed", notificationId: note._id }, 202)
  }
  if (action === "admin-document-delete" || action === "admin-document-verify") {
    if (isReadOnlyDesigner(actor.user)) reject(403, "Read-only designer accounts cannot approve, reject, or delete documents")
  }
  const activeDocuments = await store.list("documents", "customerId = ? AND isArchived = 0", [customer.id])
  let patch: Record<string, any>
  if (action === "admin-document-delete") patch = { isArchived: true, archivedAt: now(), archivedBy: actor.user._id }
  else if (action === "admin-document-verify") {
    const parsed = z.object({ status: z.enum(["approved", "rejected", "pending_review"]), title: z.string().optional(), category: z.string().optional(), startDate: z.string().nullable().optional(), expiryDate: z.string().nullable().optional(), rejectionReason: z.string().nullable().optional(), reviewNotes: z.string().nullable().optional(), revision: z.number().int().nonnegative().optional() }).safeParse(await body(args))
    if (!parsed.success) return reject(400, "Invalid document review")
    const input = parsed.data
    // MOB-033 AC #2: Prevent silent overwrite when a colleague already processed this document!
    if (input.revision !== undefined && document.revision !== input.revision) {
      return response(
        {
          error: "Document was already reviewed by a colleague. Reload first.",
          code: "DOCUMENT_REVIEW_CONFLICT",
          currentRevision: document.revision,
          currentStatus: document.data.status,
        },
        409,
      )
    }
    if (input.status === "approved" && (!input.title?.trim() || !input.expiryDate&&document.data.entityType!=="CustomerRequest")) reject(400, "Title and expiry date are required to approve a document")
    if(input.status==="approved"&&input.expiryDate&&(!Number.isFinite(expiryInstant({expiryDate:input.expiryDate}))||new Date(input.expiryDate).getUTCFullYear()>new Date().getUTCFullYear()+100)&&document.data.entityType!=="CustomerRequest")reject(400,"Enter a realistic expiry date")
    if (input.status === "rejected" && !input.rejectionReason?.trim()) reject(400, "Rejection reason is required")
    patch = { status: input.status, ...(input.title?.trim() ? { title: input.title.trim() } : {}), ...(input.category ? { category: input.category } : {}),
      startDate: input.status === "approved" && input.startDate ? validDate(input.startDate) : null, expiryDate: input.status === "approved" && document.data.entityType!=="CustomerRequest" ? new Date(expiryInstant({expiryDate:input.expiryDate})!).toISOString() : null,
      rejectionReason: input.status === "rejected" ? input.rejectionReason!.trim() : null, reviewNotes: input.reviewNotes?.trim() || null, reviewedBy: actor.user._id, reviewedAt: now() }
    if (patch.startDate && patch.expiryDate && Date.parse(patch.startDate) > Date.parse(patch.expiryDate)) reject(400, "Expiry must not precede start date")
  } else return reject(503, "Document workflow has not been converted")
  const final = { ...document.data, ...patch }
  const health = document.data.entityType === "CustomerRequest"
    ? { status: customer.data.accountStatus, reason: customer.data.statusReason }
    : accountHealth(activeDocuments.map(row => row.id === document.id ? final : row.data), customer.data, Date.now(), await d1MandatoryKeys(store.db))
  const updates: Change[] = [{ before: document, patch }, { before: customer, patch: { accountStatus: health.status, statusReason: health.reason, accountStatusSource: "source" in health?health.source:customer.data.accountStatusSource } }]
  const inserts: { table: "document_activity_logs" | "notifications"; data: Data }[] = [{ table: "document_activity_logs", data: activity(actor, http, document.data, patch.isArchived ? "delete" : patch.status === "approved" ? "approve" : patch.status === "rejected" ? "reject" : "update_dates", { previousState: fields(document.data, ["status", "startDate", "expiryDate"]), newState: patch, ...(patch.isArchived ? { notes: "Archived; metadata, object and audit history retained." } : {}) }) }]
  if (customer.data.accountStatus !== health.status || customer.data.statusReason !== health.reason) {
    inserts.push({ table: "document_activity_logs", data: activity(actor, http, document.data, "status_transition", {
      previousState: { accountStatus: customer.data.accountStatus, reason: customer.data.statusReason },
      newState: { accountStatus: health.status, reason: health.reason },
      notes: "Account health recalculated in the same transaction as the document change.",
    }) })
  }
  const checks = [actor.snapshot]
  if (!patch.isArchived) {
    const rejected = patch.status === "rejected", approved = patch.status === "approved"
    // Pending review is neither rejection nor approval; never emit a phantom rejection.
    if (approved || rejected) inserts.push({ table: "notifications", data: notification({ recipientCustomerId: customer.id, title: approved ? "Document Approved" : "Document Verification Notice", message: approved ? `Your document "${final.title}" was approved.` : `Your document "${final.title}" was rejected. Reason: ${patch.rejectionReason}`, type: approved ? "document_approved" : "document_rejected", severity: approved ? "normal" : "urgent", relatedDocumentId: document.id, deepLink: `nilelink://documents/${document.id}`, actionUrl: `/portal/documents?doc=${document.id}` }) })
    if (document.data.entityType === "CustomerRequest" && document.data.entityId) {
      const parent = await store.read("customer_requests", document.data.entityId)
      if (!parent || parent.data.customerId !== customer.id) reject(409, "Document/request relationship requires migration review")
      checks.push(parent!)
      if (["document_required", "document_under_review", "quote_pending"].includes(parent!.data.status)) {
        const requestDocs = activeDocuments.filter(row => row.data.entityType === "CustomerRequest" && row.data.entityId === parent!.id).map(row => row.id === document.id ? final : row.data)
        const complete = requestDocs.length > 0 && requestDocs.every(doc => ["approved", "expiring_soon"].includes(doc.status) && (!doc.expiryDate || Date.parse(doc.expiryDate) > Date.now()))
        const status = rejected ? "document_required" : complete ? "quote_pending" : "document_under_review"
        updates.push({ before: parent!, patch: { status, timeline: [...(parent!.data.timeline || []), { status, title: complete ? "Documents Approved" : rejected ? "Document Rejected" : "Documents Under Review", comment: complete ? "Required submitted documents verified. Preparing quotation." : rejected ? patch.rejectionReason : "Awaiting review of submitted documents.", updatedBy: actor.user._id, createdAt: now() }] } })
      }
    }
  }
  await store.commit({ checks, updates, inserts })
  return response({ success: true, message: patch.isArchived ? "Document archived; metadata, file and history retained." : `Document status updated to ${patch.status}`, document: { ...documentView(final), revision: document.revision + 1 }, customerHealth: health })
}
