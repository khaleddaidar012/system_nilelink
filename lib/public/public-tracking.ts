/**
 * MOB-010 — Limited Public Shipment Tracking API Handler (Cloudflare D1).
 *
 * Security & privacy invariants:
 * - Strictly NEVER exposes `/api/portal/shipments` or full customer portal records to guests.
 * - Requires BOTH an exact tracking reference (`trackingNumber`, `UCR`, or `ACID`, >= 6 chars,
 *   zero wildcards/broad search) AND proof of right-to-view (last 4 digits of registered
 *   company/requester phone OR exact company `customerCode`).
 * - Rate-limited per client IP and per normalized reference (`429` + `Retry-After`).
 * - Unified non-enumerating `404 TRACKING_NOT_FOUND` response for missing references, cancelled
 *   records, or wrong verification codes (never reveals whether a reference exists).
 * - Derives stage milestones directly from `customer_requests` + `request_services` via
 *   `executionServices` and `serviceStages` so staff stage updates on the website reflect
 *   immediately on refresh.
 * - Strictly strips company/customer names, contact phones/emails, prices/quotes/invoices,
 *   documents/attachments, UCR/ACID compliance strings, and internal staff notes/names.
 */

import { z } from "zod"
import type { D1Binding } from "../db/d1"
import { checkRateLimit } from "../auth/rate-limiter"
import { executionServices } from "../requests/execution"
import { serviceStages, type StageStatus } from "../requests/tracking"

export interface PublicTrackedStage {
  stageKey: string
  labelAr: string
  labelEn: string
  status: StageStatus
  completedAt: string | null
}

export interface PublicTrackedService {
  serviceKey: string
  status: "pending" | "active" | "completed"
  executionOrder: number
  completedStages: number
  totalStages: number
  isCompleted: boolean
  stages: PublicTrackedStage[]
}

export interface PublicTrackedShipment {
  trackingNumber: string
  operationType: "import" | "export" | "transit" | "none"
  requestStatus:
    | "submitted"
    | "document_required"
    | "document_under_review"
    | "quote_pending"
    | "quote_provided"
    | "quote_accepted"
    | "processing"
    | "completed"
  origin: string | null
  destination: string | null
  updatedAt: string
  completedStagesCount: number
  totalStagesCount: number
  progressPercent: number
  currentStage: {
    serviceKey: string
    stageKey: string
    labelAr: string
    labelEn: string
    status: StageStatus
  } | null
  services: PublicTrackedService[]
}

const ARABIC_DIGIT_MAP: Record<string, string> = {
  "٠": "0",
  "١": "1",
  "٢": "2",
  "٣": "3",
  "٤": "4",
  "٥": "5",
  "٦": "6",
  "٧": "7",
  "٨": "8",
  "٩": "9",
  "۰": "0",
  "۱": "1",
  "۲": "2",
  "۳": "3",
  "۴": "4",
  "۵": "5",
  "۶": "6",
  "۷": "7",
  "۸": "8",
  "۹": "9",
}

const ALLOWED_REQUEST_STATUSES = new Set([
  "submitted",
  "document_required",
  "document_under_review",
  "quote_pending",
  "quote_provided",
  "quote_accepted",
  "processing",
  "completed",
])

const ALLOWED_OPERATION_TYPES = new Set(["import", "export", "transit", "none"])

export function toLatinDigits(value: string): string {
  return value.replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_DIGIT_MAP[ch] ?? ch)
}

const publicTrackingBodySchema = z
  .object({
    reference: z
      .string()
      .transform((v) => toLatinDigits(v).trim().toUpperCase())
      .refine(
        (v) => v.length >= 6 && v.length <= 64 && /^[A-Z0-9/_-]+$/.test(v),
        "Invalid tracking reference",
      ),
    verification: z
      .string()
      .transform((v) => toLatinDigits(v).trim().replace(/[\s-]+/g, "").toUpperCase())
      .refine(
        (v) => v.length >= 4 && v.length <= 32 && /^[A-Z0-9]+$/.test(v),
        "Invalid verification proof",
      ),
  })
  .strict()

function constantTimeEquals(a: string, b: string): boolean {
  const maxLen = Math.max(a.length, b.length)
  let diff = a.length ^ b.length
  for (let i = 0; i < maxLen; i += 1) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0)
  }
  return diff === 0 && a.length > 0
}

function extractLast4Digits(rawPhone: unknown): string | null {
  if (typeof rawPhone !== "string") return null
  const digits = toLatinDigits(rawPhone).replace(/\D/g, "")
  if (digits.length < 7) return null
  return digits.slice(-4)
}

function normalizeCodeCandidate(raw: unknown): string | null {
  if (typeof raw !== "string") return null
  const clean = toLatinDigits(raw).trim().replace(/[\s-]+/g, "").toUpperCase()
  return clean.length >= 6 ? clean : null
}

function matchesProofOfOwnership(
  verification: string,
  customerData: Record<string, unknown>,
  requesterData: Record<string, unknown> | null,
): boolean {
  const candidates: string[] = []

  const phoneSources = [
    customerData.contactPhone,
    customerData.whatsappNumber,
    customerData.phone,
    requesterData?.phone,
    requesterData?.whatsappNumber,
  ]
  for (const phone of phoneSources) {
    const last4 = extractLast4Digits(phone)
    if (last4) candidates.push(last4)
  }

  const codeSources = [customerData.customerCode, customerData.legacyCustomerCode]
  for (const code of codeSources) {
    const normalized = normalizeCodeCandidate(code)
    if (normalized) candidates.push(normalized)
  }

  let matched = false
  for (const candidate of candidates) {
    if (constantTimeEquals(verification, candidate)) {
      matched = true
    }
  }
  return matched
}

function extractSafeRouteLabel(value: unknown): string | null {
  if (typeof value !== "string") return null
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > 80) return null
  return trimmed
}

function resolveSafeRouteEndpoints(
  requestData: Record<string, unknown>,
  rawServices: Record<string, unknown>[],
): { origin: string | null; destination: string | null } {
  const details =
    requestData.details && typeof requestData.details === "object"
      ? (requestData.details as Record<string, unknown>)
      : {}

  let origin = extractSafeRouteLabel(requestData.origin ?? details.origin)
  let destination = extractSafeRouteLabel(requestData.destination ?? details.destination)

  for (const svc of rawServices) {
    const svcDetails =
      svc.details && typeof svc.details === "object"
        ? (svc.details as Record<string, unknown>)
        : {}
    if (!origin) origin = extractSafeRouteLabel(svcDetails.origin ?? svcDetails.portOfLoading)
    if (!destination) {
      destination = extractSafeRouteLabel(svcDetails.destination ?? svcDetails.portOfDischarge)
    }
  }

  return { origin, destination }
}

/**
 * Queries Cloudflare D1 directly for an exact tracking reference, verifies proof of
 * right-to-view, and returns ONLY the whitelisted public tracking projection.
 * Returns `null` for not found, cancelled, or failed verification (strict anti-enumeration).
 */
export async function lookupPublicShipmentTracking(
  db: D1Binding,
  input: { reference: string; verification: string },
): Promise<PublicTrackedShipment | null> {
  const requestRow = await db
    .prepare(
      `SELECT id, data FROM customer_requests
       WHERE lower(trackingNumber) = lower(?)
          OR lower(coalesce(json_extract(data, '$.complianceNumber'), '')) = lower(?)
          OR lower(coalesce(json_extract(data, '$.ucrValue'), '')) = lower(?)
       LIMIT 1`,
    )
    .bind(input.reference, input.reference, input.reference)
    .first<{ id: string; data: string }>()

  if (!requestRow) return null

  const requestData = JSON.parse(requestRow.data) as Record<string, unknown>
  const status = String(requestData.status || "")
  if (!ALLOWED_REQUEST_STATUSES.has(status)) {
    return null
  }

  const customerId = typeof requestData.customerId === "string" ? requestData.customerId : ""
  if (!customerId) return null

  const customerRow = await db
    .prepare("SELECT data FROM customers WHERE id = ? LIMIT 1")
    .bind(customerId)
    .first<{ data: string }>()
  if (!customerRow) return null

  const customerData = JSON.parse(customerRow.data) as Record<string, unknown>
  let requesterData: Record<string, unknown> | null = null
  if (typeof requestData.requestedBy === "string" && requestData.requestedBy) {
    const userRow = await db
      .prepare("SELECT data FROM users WHERE id = ? LIMIT 1")
      .bind(requestData.requestedBy)
      .first<{ data: string }>()
    if (userRow) {
      requesterData = JSON.parse(userRow.data) as Record<string, unknown>
    }
  }

  if (!matchesProofOfOwnership(input.verification, customerData, requesterData)) {
    return null
  }

  const serviceRows = await db
    .prepare("SELECT id, data FROM request_services WHERE requestId = ? ORDER BY id")
    .bind(requestRow.id)
    .all<{ id: string; data: string }>()

  const rawServices = serviceRows.results.map((r) => JSON.parse(r.data) as Record<string, unknown>)
  const acceptedIds = Array.isArray(requestData.acceptedServiceIds)
    ? (requestData.acceptedServiceIds as string[])
    : undefined
  const ordered = executionServices(rawServices as any[], acceptedIds)

  let completedStagesCount = 0
  let totalStagesCount = 0
  let currentStage: PublicTrackedShipment["currentStage"] = null
  let latestTimestamp = String(requestData.updatedAt || requestData.createdAt || new Date().toISOString())

  const projectedServices: PublicTrackedService[] = ordered.map((svc) => {
    const computedStages = serviceStages(svc as any)
    const svcUpdatedAt = typeof svc.updatedAt === "string" ? svc.updatedAt : null
    if (svcUpdatedAt && svcUpdatedAt > latestTimestamp) {
      latestTimestamp = svcUpdatedAt
    }

    const safeStages: PublicTrackedStage[] = computedStages.map((st) => {
      if (st.completedAt && st.completedAt > latestTimestamp) {
        latestTimestamp = st.completedAt
      }
      return {
        stageKey: st.stageKey,
        labelAr: st.labelAr,
        labelEn: st.labelEn,
        status: st.status,
        completedAt: st.completedAt ?? null,
      }
    })

    const completedHere = safeStages.filter((st) => st.status === "completed").length
    completedStagesCount += completedHere
    totalStagesCount += safeStages.length

    if (!currentStage) {
      const active =
        safeStages.find((st) => st.status === "in_progress") ??
        safeStages.find((st) => st.status !== "completed")
      if (active) {
        currentStage = {
          serviceKey: svc.serviceKey,
          stageKey: active.stageKey,
          labelAr: active.labelAr,
          labelEn: active.labelEn,
          status: active.status,
        }
      }
    }

    const normalizedSvcStatus: "pending" | "active" | "completed" =
      svc.executionCompleted || svc.status === "completed"
        ? "completed"
        : completedHere > 0 || safeStages.some((st) => st.status === "in_progress") || svc.status === "active"
          ? "active"
          : "pending"

    return {
      serviceKey: svc.serviceKey,
      status: normalizedSvcStatus,
      executionOrder: svc.executionOrder,
      completedStages: completedHere,
      totalStages: safeStages.length,
      isCompleted: svc.executionCompleted,
      stages: safeStages,
    }
  })

  if (!currentStage && projectedServices.length > 0) {
    const lastSvc = projectedServices[projectedServices.length - 1]!
    const lastStage = lastSvc.stages[lastSvc.stages.length - 1]
    if (lastStage) {
      currentStage = {
        serviceKey: lastSvc.serviceKey,
        stageKey: lastStage.stageKey,
        labelAr: lastStage.labelAr,
        labelEn: lastStage.labelEn,
        status: lastStage.status,
      }
    }
  }

  const progressPercent =
    totalStagesCount > 0
      ? Math.round((completedStagesCount / totalStagesCount) * 100)
      : status === "completed"
        ? 100
        : 0

  const { origin, destination } = resolveSafeRouteEndpoints(requestData, rawServices)
  const opType = ALLOWED_OPERATION_TYPES.has(String(requestData.operationType || ""))
    ? (String(requestData.operationType) as PublicTrackedShipment["operationType"])
    : "none"

  return {
    trackingNumber: String(requestData.trackingNumber || input.reference),
    operationType: opType,
    requestStatus: status as PublicTrackedShipment["requestStatus"],
    origin,
    destination,
    updatedAt: latestTimestamp,
    completedStagesCount,
    totalStagesCount,
    progressPercent,
    currentStage,
    services: projectedServices,
  }
}

const json = (body: unknown, status: number, extraHeaders: Record<string, string> = {}) =>
  Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  })

function getClientKey(request: Request): string {
  const cfIp = request.headers.get("cf-connecting-ip")?.trim()
  if (cfIp) return cfIp
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
  if (forwarded) return forwarded
  return "unknown"
}

export interface PublicTrackingHandlerOptions {
  ipWindowMs?: number
  ipMaxAttempts?: number
  refWindowMs?: number
  refMaxAttempts?: number
}

export function createPublicTrackingHandler(
  resolveDb: () => Promise<D1Binding>,
  options: PublicTrackingHandlerOptions = {},
) {
  const ipWindowMs = options.ipWindowMs ?? 15 * 60 * 1000
  const ipMaxAttempts = options.ipMaxAttempts ?? 12
  const refWindowMs = options.refWindowMs ?? 15 * 60 * 1000
  const refMaxAttempts = options.refMaxAttempts ?? 6

  return async function POST(request: Request): Promise<Response> {
    try {
      const clientKey = getClientKey(request)
      const ipLimit = checkRateLimit(`public-track:ip:${clientKey}`, {
        windowMs: ipWindowMs,
        maxAttempts: ipMaxAttempts,
      })
      if (!ipLimit.allowed) {
        return json(
          { ok: false, code: "RATE_LIMITED", retryAfterSeconds: ipLimit.retryAfterSeconds },
          429,
          { "Retry-After": String(ipLimit.retryAfterSeconds) },
        )
      }

      if (Number(request.headers.get("content-length")) > 2048) {
        return json({ ok: false, code: "INVALID_REQUEST" }, 400)
      }

      const raw = await request.text()
      if (raw.length > 2048) {
        return json({ ok: false, code: "INVALID_REQUEST" }, 400)
      }

      let body: unknown
      try {
        body = JSON.parse(raw)
      } catch {
        return json({ ok: false, code: "INVALID_REQUEST" }, 400)
      }

      const parsed = publicTrackingBodySchema.safeParse(body)
      if (!parsed.success) {
        return json({ ok: false, code: "VALIDATION_FAILED" }, 400)
      }

      const refLimit = checkRateLimit(`public-track:ref:${parsed.data.reference}`, {
        windowMs: refWindowMs,
        maxAttempts: refMaxAttempts,
      })
      if (!refLimit.allowed) {
        return json(
          { ok: false, code: "RATE_LIMITED", retryAfterSeconds: refLimit.retryAfterSeconds },
          429,
          { "Retry-After": String(refLimit.retryAfterSeconds) },
        )
      }

      const db = await resolveDb()
      const tracking = await lookupPublicShipmentTracking(db, parsed.data)

      // Strict unified anti-enumeration response (same 404 whether reference is absent or proof fails)
      if (!tracking) {
        return json({ ok: false, code: "TRACKING_NOT_FOUND" }, 404)
      }

      return json({ ok: true, tracking }, 200)
    } catch {
      return json({ ok: false, code: "SERVICE_UNAVAILABLE" }, 503)
    }
  }
}
