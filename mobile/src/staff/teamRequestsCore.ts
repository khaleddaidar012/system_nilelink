/**
 * MOB-031 — NileLink Team Requests Queue & Request Management Core.
 *
 * Pure TypeScript domain module (zero React Native dependency -> fast deterministic tests):
 * - Strictly separates General Request Status (`request.status`) from Per-Service Execution
 *   Status (`service.status`) and Per-Stage Status (`stage.status`).
 * - Preserves server execution sequence (`executionOrder`: road -> customs -> sea/air -> other)
 *   and locked-service dependencies (`executionLocked`, `waitingForService`).
 * - Enforces permission & workflow guards before exposing ANY next action (Quote Pricing,
 *   Documents Review, Execution Stage Update) AND blocks direct attempts to execute locked
 *   or out-of-order stages (mirroring D1 server 403/409 enforcement — MOB-031 AC #2).
 * - Preserves active search & filter state across detail navigation and merges live status
 *   updates cleanly upon return (MOB-031 AC #1).
 */

import type { AppLocale } from "../i18n/translations"
import { isStaffRole } from "../navigation/routingCore"
import type { StaffCapabilities } from "./teamOverviewCore"

export type TeamRequestGeneralStatus =
  | "submitted"
  | "document_required"
  | "document_under_review"
  | "quote_pending"
  | "quote_provided"
  | "quote_accepted"
  | "processing"
  | "completed"
  | "cancelled"

export type TeamServiceStatus =
  | "pending"
  | "active"
  | "in_progress"
  | "completed"
  | "cancelled"

export type TeamStageStatus = "not_started" | "in_progress" | "completed"

export interface TeamRequestCustomerSummary {
  id: string
  companyName: string
  customerCode: string | null
  contactEmail: string | null
  contactPhone: string | null
}

export interface TeamRequestAssigneeSummary {
  id: string
  name: string
  email: string | null
}

export interface TeamServiceStageItem {
  stageKey: string
  labelAr: string
  labelEn: string
  status: TeamStageStatus
  completedAt: string | null
  staffNote: string | null
  customerNote?: string | null
  internalNote?: string | null
  staffName: string | null
}

export interface TeamRequestServiceRow {
  id: string
  serviceKey: string
  status: TeamServiceStatus
  executionOrder: number
  executionLocked: boolean
  waitingForService: string | null
  isCompleted: boolean
  revision: number
  currentStageIndex: number
  stages: TeamServiceStageItem[]
}

export interface TeamRequestListItem {
  id: string
  trackingNumber: string
  subject: string
  description: string
  status: TeamRequestGeneralStatus
  operationType: string
  priority: string
  origin: string | null
  destination: string | null
  complianceType: string | null
  complianceNumber: string | null
  ucrStatus: string
  quoteRequired: boolean
  customer: TeamRequestCustomerSummary
  assignedStaffId: string | null
  assignedStaff: TeamRequestAssigneeSummary | null
  services: TeamRequestServiceRow[]
  createdAt: string
  updatedAt: string
}

export interface TeamRequestTimelineEvent {
  status: string
  title: string
  comment: string
  createdAt: string
  actorName?: string | null
}

export interface TeamRequestDetailBundle {
  request: TeamRequestListItem
  canOperate: boolean
  canManageTracking: boolean
  canReconcile: boolean
  requestRevision: number
  processing: boolean
  completed: boolean
  needsReconciliation: boolean
  quote: {
    id: string
    quoteNumber: string
    status: string
    totalAmount: number
    currency: string
    validUntil: string | null
  } | null
  quoteItemsCount: number
  shipmentSummary: {
    booking: string | null
    ucr: string | null
    shippingLine: string | null
    containerCount: number | null
    containerSize: string | null
    portOfLoading: string | null
    portOfDischarge: string | null
  } | null
  orderedTrackingServices: TeamRequestServiceRow[]
  timeline: TeamRequestTimelineEvent[]
}

export interface TeamRequestsFilterState {
  q: string
  status: string
  customerId: string
  assignedFilter: "all" | "me" | "unassigned" | string
}

export interface ReturnedRequestStatusPatch {
  id: string
  status: TeamRequestGeneralStatus
  updatedAt: string
}

export interface PreservedTeamRequestsSnapshot {
  filters: TeamRequestsFilterState
  lastUpdatedRequestPatch: ReturnedRequestStatusPatch | null
}

export const INITIAL_TEAM_REQUESTS_FILTERS: TeamRequestsFilterState = {
  q: "",
  status: "all",
  customerId: "all",
  assignedFilter: "all",
}

export const INITIAL_PRESERVED_TEAM_REQUESTS_SNAPSHOT: PreservedTeamRequestsSnapshot = {
  filters: INITIAL_TEAM_REQUESTS_FILTERS,
  lastUpdatedRequestPatch: null,
}

export interface AllowedRequestActions {
  canPriceService: boolean
  canReviewDocuments: boolean
  canUpdateExecutionStage: boolean
  canStartProcessing: boolean
  nextExecutableStage: {
    serviceId: string
    serviceKey: string
    stageKey: string
    labelAr: string
    labelEn: string
  } | null
  blockedActionReasonAr: string | null
  blockedActionReasonEn: string | null
}

export type DirectStageGuardResult =
  | { allowed: true }
  | {
      allowed: false
      code:
        | "forbidden"
        | "request_not_processing"
        | "service_not_found"
        | "service_locked"
        | "stage_not_found"
        | "prior_stage_incomplete"
        | "ucr_required"
        | "reopen_requires_admin"
      reasonAr: string
      reasonEn: string
    }

const SERVICE_NAMES: Record<string, readonly [string, string]> = {
  inland_transportation: ["النقل الداخلي", "Inland Transportation"],
  land_freight: ["الشحن البري", "Land Freight"],
  customs_clearance: ["التخليص الجمركي", "Customs Clearance"],
  sea_freight: ["الشحن البحري", "Sea Freight"],
  air_freight: ["الشحن الجوي", "Air Freight"],
  warehousing: ["التخزين", "Warehousing"],
  general_inquiry: ["استفسار لوجستي عام", "General Inquiry"],
}

export function getTeamServiceLabel(serviceKey: string, locale: AppLocale): string {
  const pair = SERVICE_NAMES[serviceKey]
  if (!pair) return serviceKey.replace(/_/g, " ")
  return locale === "ar" ? pair[0] : pair[1]
}

export function getTeamRequestStatusMeta(
  status: string,
  locale: AppLocale,
): { label: string; tone: "neutral" | "accent" | "positive" | "warning" | "danger" | "info" } {
  const ar = locale === "ar"
  switch (status) {
    case "submitted":
      return { label: ar ? "مُقدَّم جديد" : "Submitted", tone: "info" }
    case "document_required":
      return { label: ar ? "مطلوب مستندات" : "Docs Required", tone: "warning" }
    case "document_under_review":
      return { label: ar ? "مراجعة مستندات" : "Docs Review", tone: "info" }
    case "quote_pending":
      return { label: ar ? "بانتظار التسعير" : "Awaiting Quote", tone: "warning" }
    case "quote_provided":
      return { label: ar ? "تم إرسال العرض" : "Quote Sent", tone: "accent" }
    case "quote_accepted":
      return { label: ar ? "تم قبول العرض" : "Quote Accepted", tone: "positive" }
    case "processing":
      return { label: ar ? "قيد التنفيذ" : "Processing", tone: "accent" }
    case "completed":
      return { label: ar ? "مكتمل" : "Completed", tone: "positive" }
    case "cancelled":
      return { label: ar ? "ملغي" : "Cancelled", tone: "danger" }
    default:
      return { label: status, tone: "neutral" }
  }
}

export function getTeamServiceStatusMeta(
  status: string,
  locked: boolean,
  locale: AppLocale,
): { label: string; tone: "neutral" | "accent" | "positive" | "warning" | "danger" | "info" } {
  const ar = locale === "ar"
  if (locked) {
    return { label: ar ? "مقفلة" : "Locked", tone: "neutral" }
  }
  switch (status) {
    case "active":
    case "in_progress":
      return { label: ar ? "نشطة" : "Active", tone: "accent" }
    case "completed":
      return { label: ar ? "مكتملة" : "Completed", tone: "positive" }
    case "cancelled":
      return { label: ar ? "غير مشمولة" : "Cancelled", tone: "danger" }
    default:
      return { label: ar ? "قيد الانتظار" : "Pending", tone: "warning" }
  }
}

function asStr(val: unknown, fallback = ""): string {
  return typeof val === "string" ? val : fallback
}

function asNum(val: unknown, fallback = 0): number {
  const n = typeof val === "number" ? val : Number(val)
  return Number.isFinite(n) ? n : fallback
}

function parseStage(raw: Record<string, unknown>): TeamServiceStageItem {
  const st = asStr(raw.status)
  return {
    stageKey: asStr(raw.stageKey),
    labelAr: asStr(raw.labelAr, asStr(raw.stageKey)),
    labelEn: asStr(raw.labelEn, asStr(raw.stageKey)),
    status: st === "completed" || st === "in_progress" ? st : "not_started",
    completedAt: typeof raw.completedAt === "string" ? raw.completedAt : null,
    staffNote: typeof raw.staffNote === "string" && raw.staffNote.trim() ? raw.staffNote : null,
    customerNote:
      typeof raw.customerNote === "string" && raw.customerNote.trim() ? raw.customerNote : null,
    internalNote:
      typeof raw.internalNote === "string" && raw.internalNote.trim() ? raw.internalNote : null,
    staffName: typeof raw.staffName === "string" && raw.staffName.trim() ? raw.staffName : null,
  }
}

function parseServiceRow(raw: Record<string, unknown>, idx: number): TeamRequestServiceRow {
  const rawStages = Array.isArray(raw.stages)
    ? raw.stages
    : Array.isArray(raw.trackingStages)
      ? raw.trackingStages
      : []
  const stages = rawStages
    .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === "object"))
    .map(parseStage)
  const rawStatus = asStr(raw.status, "pending")
  const normalizedStatus: TeamServiceStatus =
    rawStatus === "active" ||
    rawStatus === "in_progress" ||
    rawStatus === "completed" ||
    rawStatus === "cancelled"
      ? rawStatus
      : "pending"

  const isCompleted =
    raw.isCompleted === true ||
    raw.executionCompleted === true ||
    normalizedStatus === "completed"

  const currentStageIndex =
    typeof raw.currentStageIndex === "number"
      ? raw.currentStageIndex
      : stages.findIndex((s) => s.status !== "completed")

  return {
    id: asStr(raw.serviceId, asStr(raw._id, asStr(raw.id, `svc_${idx}`))),
    serviceKey: asStr(raw.serviceKey, "general_inquiry"),
    status: normalizedStatus,
    executionOrder: asNum(raw.executionOrder, idx + 1),
    executionLocked: raw.executionLocked === true,
    waitingForService:
      typeof raw.waitingForService === "string" && raw.waitingForService
        ? raw.waitingForService
        : null,
    isCompleted,
    revision: asNum(raw.revision, 0),
    currentStageIndex,
    stages,
  }
}

function parseRequestItem(raw: Record<string, unknown>): TeamRequestListItem {
  const rawCust =
    raw.customerId && typeof raw.customerId === "object"
      ? (raw.customerId as Record<string, unknown>)
      : null
  const customerIdStr = rawCust ? asStr(rawCust._id, asStr(rawCust.id)) : asStr(raw.customerId)
  const customer: TeamRequestCustomerSummary = {
    id: customerIdStr,
    companyName: rawCust ? asStr(rawCust.companyName, "—") : asStr(raw.companyName, "—"),
    customerCode: rawCust && typeof rawCust.customerCode === "string" ? rawCust.customerCode : null,
    contactEmail: rawCust && typeof rawCust.contactEmail === "string" ? rawCust.contactEmail : null,
    contactPhone: rawCust && typeof rawCust.contactPhone === "string" ? rawCust.contactPhone : null,
  }

  const rawAssigned =
    raw.assignedStaff && typeof raw.assignedStaff === "object"
      ? (raw.assignedStaff as Record<string, unknown>)
      : null
  const assignedStaffId =
    typeof raw.assignedStaffId === "string" && raw.assignedStaffId
      ? raw.assignedStaffId
      : rawAssigned
        ? asStr(rawAssigned._id) || null
        : null
  const assignedStaff: TeamRequestAssigneeSummary | null = rawAssigned
    ? {
        id: asStr(rawAssigned._id, assignedStaffId ?? ""),
        name:
          `${asStr(rawAssigned.firstName)} ${asStr(rawAssigned.lastName)}`.trim() ||
          asStr(rawAssigned.email, "Staff"),
        email: typeof rawAssigned.email === "string" ? rawAssigned.email : null,
      }
    : null

  const detailsObj =
    raw.details && typeof raw.details === "object"
      ? (raw.details as Record<string, unknown>)
      : {}

  const rawServices = Array.isArray(raw.services) ? raw.services : []
  const services = rawServices
    .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === "object"))
    .map((s, idx) => parseServiceRow(s, idx))

  return {
    id: asStr(raw._id, asStr(raw.id)),
    trackingNumber: asStr(raw.trackingNumber, "—"),
    subject: asStr(raw.subject, "—"),
    description: asStr(raw.description, ""),
    status: (asStr(raw.status, "submitted") as TeamRequestGeneralStatus),
    operationType: asStr(raw.operationType, "none"),
    priority: asStr(raw.priority, "medium"),
    origin: asStr(raw.origin, asStr(detailsObj.origin)).trim() || null,
    destination: asStr(raw.destination, asStr(detailsObj.destination)).trim() || null,
    complianceType: asStr(raw.complianceType).trim() || null,
    complianceNumber: asStr(raw.ucrValue, asStr(raw.complianceNumber)).trim() || null,
    ucrStatus: asStr(raw.ucrStatus, "not_required"),
    quoteRequired: raw.quoteRequired !== false,
    customer,
    assignedStaffId,
    assignedStaff,
    services,
    createdAt: asStr(raw.createdAt, new Date().toISOString()),
    updatedAt: asStr(raw.updatedAt, asStr(raw.createdAt, new Date().toISOString())),
  }
}

export function parseAdminRequestsListResponse(raw: Record<string, unknown>): {
  requests: TeamRequestListItem[]
  total: number
  totalUnfiltered: number
} {
  const rows = Array.isArray(raw.requests) ? raw.requests : []
  const requests = rows
    .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === "object"))
    .map(parseRequestItem)
  const total = asNum(raw.total, requests.length)
  const totalUnfiltered = asNum(raw.totalUnfiltered, total)
  return { requests, total, totalUnfiltered }
}

export function parseAdminRequestManageBundle(
  detailRaw: Record<string, unknown>,
  trackingRaw?: Record<string, unknown> | null,
): TeamRequestDetailBundle | null {
  const reqObj =
    detailRaw.request && typeof detailRaw.request === "object"
      ? (detailRaw.request as Record<string, unknown>)
      : null
  if (!reqObj) return null

  const request = parseRequestItem(reqObj)
  const rawTrackList =
    trackingRaw && Array.isArray(trackingRaw.serviceTracking)
      ? trackingRaw.serviceTracking
      : []

  const orderedTrackingServices =
    rawTrackList.length > 0
      ? rawTrackList
          .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === "object"))
          .map((s, idx) => {
            const parsed = parseServiceRow(s, idx)
            // Preserve per-service status from request.services if tracking omitted it
            const match = request.services.find((rs) => rs.id === parsed.id)
            if (match && !s.status) {
              return { ...parsed, status: match.status }
            }
            return parsed
          })
      : request.services

  const rawQuote =
    detailRaw.quote && typeof detailRaw.quote === "object"
      ? (detailRaw.quote as Record<string, unknown>)
      : null
  const quote = rawQuote
    ? {
        id: asStr(rawQuote._id, asStr(rawQuote.id)),
        quoteNumber: asStr(rawQuote.quoteNumber, "—"),
        status: asStr(rawQuote.status, "draft"),
        totalAmount: asNum(rawQuote.totalAmount, 0),
        currency: asStr(rawQuote.currency, "EGP"),
        validUntil: typeof rawQuote.validUntil === "string" ? rawQuote.validUntil : null,
      }
    : null

  const rawShipment =
    trackingRaw && trackingRaw.shipment && typeof trackingRaw.shipment === "object"
      ? (trackingRaw.shipment as Record<string, unknown>)
      : null
  const shipmentSummary = rawShipment
    ? {
        booking: typeof rawShipment.booking === "string" ? rawShipment.booking : null,
        ucr: typeof rawShipment.ucr === "string" ? rawShipment.ucr : null,
        shippingLine: typeof rawShipment.shippingLine === "string" ? rawShipment.shippingLine : null,
        containerCount:
          typeof rawShipment.containerCount === "number" ? rawShipment.containerCount : null,
        containerSize: typeof rawShipment.containerSize === "string" ? rawShipment.containerSize : null,
        portOfLoading: typeof rawShipment.portOfLoading === "string" ? rawShipment.portOfLoading : null,
        portOfDischarge:
          typeof rawShipment.portOfDischarge === "string" ? rawShipment.portOfDischarge : null,
      }
    : null

  const rawTimeline = Array.isArray(reqObj.timeline)
    ? reqObj.timeline
    : trackingRaw &&
        trackingRaw.request &&
        typeof trackingRaw.request === "object" &&
        Array.isArray((trackingRaw.request as Record<string, unknown>).timeline)
      ? ((trackingRaw.request as Record<string, unknown>).timeline as unknown[])
      : []

  const timeline: TeamRequestTimelineEvent[] = rawTimeline
    .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === "object"))
    .map((t) => ({
      status: asStr(t.status),
      title: asStr(t.title, asStr(t.status)),
      comment: asStr(t.comment),
      createdAt: asStr(t.createdAt, request.updatedAt),
      actorName: typeof t.actorName === "string" ? t.actorName : null,
    }))

  return {
    request,
    canOperate: reqObj.canOperate === true,
    canManageTracking:
      trackingRaw ? trackingRaw.canManage === true : reqObj.canOperate === true,
    canReconcile: trackingRaw ? trackingRaw.canReconcile === true : false,
    requestRevision: trackingRaw ? asNum(trackingRaw.requestRevision, 0) : asNum(reqObj.revision, 0),
    processing: trackingRaw
      ? trackingRaw.processing === true
      : request.status === "processing",
    completed: trackingRaw
      ? trackingRaw.completed === true
      : request.status === "completed",
    needsReconciliation: trackingRaw ? trackingRaw.needsReconciliation === true : false,
    quote,
    quoteItemsCount: Array.isArray(detailRaw.quoteItems) ? detailRaw.quoteItems.length : 0,
    shipmentSummary,
    orderedTrackingServices,
    timeline,
  }
}

export function filterTeamRequestsLocally(
  items: readonly TeamRequestListItem[],
  filters: TeamRequestsFilterState,
  currentStaffUserId?: string | null,
): TeamRequestListItem[] {
  const q = filters.q.trim().toLowerCase()
  return items.filter((item) => {
    if (filters.status && filters.status !== "all") {
      if (filters.status === "active") {
        if (item.status === "completed" || item.status === "cancelled") return false
      } else if (item.status !== filters.status) {
        return false
      }
    }
    if (filters.customerId && filters.customerId !== "all") {
      if (item.customer.id !== filters.customerId) return false
    }
    if (filters.assignedFilter && filters.assignedFilter !== "all") {
      if (filters.assignedFilter === "me") {
        if (!currentStaffUserId || item.assignedStaffId !== currentStaffUserId) return false
      } else if (filters.assignedFilter === "unassigned") {
        if (item.assignedStaffId) return false
      } else if (item.assignedStaffId !== filters.assignedFilter) {
        return false
      }
    }
    if (q) {
      const hay = [
        item.trackingNumber,
        item.subject,
        item.description,
        item.customer.companyName,
        item.customer.customerCode,
        item.complianceNumber,
        item.assignedStaff?.name,
        item.origin,
        item.destination,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })
}

export function applyReturnedRequestPatch(
  items: readonly TeamRequestListItem[],
  patch: ReturnedRequestStatusPatch | null | undefined,
): TeamRequestListItem[] {
  if (!patch) return [...items]
  return items.map((item) =>
    item.id === patch.id
      ? { ...item, status: patch.status, updatedAt: patch.updatedAt }
      : item,
  )
}

/**
 * Determines which next actions are strictly permitted for this staff member and
 * request workflow state — unauthorized or closed actions are hidden cleanly.
 */
export function resolveAllowedRequestActions(
  bundle: TeamRequestDetailBundle,
  capabilities: StaffCapabilities,
): AllowedRequestActions {
  const isStaff = isStaffRole(capabilities.role)
  const canWrite = isStaff && !capabilities.readOnly

  const closedForQuote = ["processing", "completed", "cancelled", "quote_accepted"].includes(
    bundle.request.status,
  )
  const canPriceService =
    canWrite && bundle.canOperate && bundle.request.quoteRequired && !closedForQuote

  const canReviewDocuments = isStaff && capabilities.canReviewDocuments

  const canStartProcessing =
    canWrite &&
    bundle.canOperate &&
    ((!bundle.request.quoteRequired &&
      !["processing", "completed", "cancelled"].includes(bundle.request.status)) ||
      bundle.request.status === "quote_accepted")

  let nextExecutableStage: AllowedRequestActions["nextExecutableStage"] = null
  if (
    canWrite &&
    bundle.canManageTracking &&
    (bundle.request.status === "processing" || bundle.processing)
  ) {
    for (const svc of bundle.orderedTrackingServices) {
      if (svc.executionLocked || svc.status === "cancelled" || svc.isCompleted) continue
      const nextStage = svc.stages.find((st) => st.status !== "completed")
      if (nextStage) {
        nextExecutableStage = {
          serviceId: svc.id,
          serviceKey: svc.serviceKey,
          stageKey: nextStage.stageKey,
          labelAr: nextStage.labelAr,
          labelEn: nextStage.labelEn,
        }
        break
      }
    }
  }

  const canUpdateExecutionStage = Boolean(nextExecutableStage)

  let blockedActionReasonAr: string | null = null
  let blockedActionReasonEn: string | null = null
  if (capabilities.readOnly) {
    blockedActionReasonAr = "حساب المصمم في وضع القراءة فقط — لا يمكن تعديل المراحل أو التسعير."
    blockedActionReasonEn = "Designer account is read-only — pricing and stage updates are disabled."
  } else if (!bundle.canOperate) {
    blockedActionReasonAr = "هذا الطلب مُسند لموظف آخر؛ العرض متاح للمتابعة فقط."
    blockedActionReasonEn = "This request is assigned to another staff member (view-only)."
  }

  return {
    canPriceService,
    canReviewDocuments,
    canUpdateExecutionStage,
    canStartProcessing,
    nextExecutableStage,
    blockedActionReasonAr,
    blockedActionReasonEn,
  }
}

/**
 * MOB-031 AC #2: Direct-link & action guard — strictly prevents executing a locked
 * service, an out-of-order stage, a UCR-blocked customs stage, or an unauthorized update!
 */
export function validateDirectStageExecutionGuard(params: {
  bundle: TeamRequestDetailBundle
  capabilities: StaffCapabilities
  serviceId: string
  stageKey: string
  nextStatus: TeamStageStatus
}): DirectStageGuardResult {
  const { bundle, capabilities, serviceId, stageKey, nextStatus } = params

  if (!isStaffRole(capabilities.role) || capabilities.readOnly || !bundle.canManageTracking) {
    return {
      allowed: false,
      code: "forbidden",
      reasonAr: "ليس لديك صلاحية تنفيذ أو تعديل مراحل هذا الطلب.",
      reasonEn: "You are not authorized to update execution stages for this request.",
    }
  }

  if (!["processing", "completed"].includes(bundle.request.status)) {
    return {
      allowed: false,
      code: "request_not_processing",
      reasonAr: "يجب بدء تنفيذ الطلب أولاً قبل تحديث مراحل الخدمات.",
      reasonEn: "Begin request processing before updating service stages.",
    }
  }

  const service = bundle.orderedTrackingServices.find((s) => s.id === serviceId)
  if (!service) {
    return {
      allowed: false,
      code: "service_not_found",
      reasonAr: "الخدمة غير موجودة ضمن خدمات هذا الطلب.",
      reasonEn: "Service not found in this request.",
    }
  }

  if (service.executionLocked) {
    const waitingAr = service.waitingForService
      ? getTeamServiceLabel(service.waitingForService, "ar")
      : "الخدمة السابقة"
    const waitingEn = service.waitingForService
      ? getTeamServiceLabel(service.waitingForService, "en")
      : "the preceding service"
    return {
      allowed: false,
      code: "service_locked",
      reasonAr: `هذه الخدمة مقفلة — يجب إكمال «${waitingAr}» أولاً قبل البدء فيها.`,
      reasonEn: `This service is locked — complete "${waitingEn}" before starting it.`,
    }
  }

  const stageIndex = service.stages.findIndex((st) => st.stageKey === stageKey)
  if (stageIndex < 0) {
    return {
      allowed: false,
      code: "stage_not_found",
      reasonAr: "المرحلة المطلوبة غير موجودة لهذه الخدمة.",
      reasonEn: "Requested execution stage does not exist for this service.",
    }
  }

  const currentStage = service.stages[stageIndex]
  if (
    currentStage.status === "completed" &&
    nextStatus !== "completed" &&
    capabilities.role !== "super_admin"
  ) {
    return {
      allowed: false,
      code: "reopen_requires_admin",
      reasonAr: "إعادة فتح مرحلة مكتملة تتطلب صلاحية مدير عام وسبب تصحيح.",
      reasonEn: "Reopening a completed stage requires a Super Admin and a correction note.",
    }
  }

  if (
    nextStatus !== "not_started" &&
    service.stages.slice(0, stageIndex).some((prev) => prev.status !== "completed")
  ) {
    return {
      allowed: false,
      code: "prior_stage_incomplete",
      reasonAr: "لا يمكن تنفيذ هذه المرحلة قبل إكمال المراحل السابقة لها بالترتيب.",
      reasonEn: "Complete earlier stages in order before executing this stage.",
    }
  }

  if (
    service.serviceKey === "customs_clearance" &&
    stageIndex === 0 &&
    nextStatus === "completed" &&
    !bundle.request.complianceNumber
  ) {
    return {
      allowed: false,
      code: "ucr_required",
      reasonAr: "يجب إدخال رقم UCR أولاً قبل إتمام مرحلة الحصول على رقم UCR.",
      reasonEn: "Provide UCR number before completing the UCR stage.",
    }
  }

  return { allowed: true }
}

/** Isolated Web Preview dataset with multi-service locked request, quote-pending & assigned requests. */
export function createIsolatedWebPreviewTeamRequests(locale: AppLocale): TeamRequestListItem[] {
  const ar = locale === "ar"
  return [
    {
      id: "req_team_0049",
      trackingNumber: "NL20260049-1",
      subject: ar ? "نقل داخلي وتخليص جمركي وشحن بحري — 2×40ft HC" : "Inland, Customs & Sea Freight — 2×40ft HC",
      description: ar
        ? "شحنة تصدير مواد غذائية من مصنع 6 أكتوبر إلى ميناء دمياط ثم ميناء جدة الإسلامي."
        : "Export shipment from 6th of October factory to Damietta Port and Jeddah Islamic Port.",
      status: "processing",
      operationType: "export",
      priority: "high",
      origin: ar ? "6 أكتوبر — دمياط" : "6th of October — Damietta",
      destination: ar ? "ميناء جدة الإسلامي" : "Jeddah Islamic Port",
      complianceType: "UCR",
      complianceNumber: "UCR-EG-2026-8841",
      ucrStatus: "provided_by_admin",
      quoteRequired: true,
      customer: {
        id: "cust_zanaty",
        companyName: ar ? "شركة الزناتي للاستيراد والتصدير" : "Zanaty Import & Export Co.",
        customerCode: "NL-C-0014",
        contactEmail: "ops@zanaty.example",
        contactPhone: "+20 100 555 0144",
      },
      assignedStaffId: "staff_me",
      assignedStaff: {
        id: "staff_me",
        name: ar ? "محمد الزناتي" : "Mohamed El-Zanaty",
        email: "admin@nilelinklogistics.com",
      },
      services: [
        {
          id: "svc_49_inland",
          serviceKey: "inland_transportation",
          status: "active",
          executionOrder: 1,
          executionLocked: false,
          waitingForService: null,
          isCompleted: false,
          revision: 2,
          currentStageIndex: 2,
          stages: [
            { stageKey: "pickup", labelAr: "سحب الحاوية من الميناء", labelEn: "Container pickup from port", status: "completed", completedAt: "2026-12-25T10:00:00Z", staffNote: null, staffName: ar ? "محمد الزناتي" : "Mohamed El-Zanaty" },
            { stageKey: "factory_arrival", labelAr: "الوصول إلى المصنع", labelEn: "Arrival at factory", status: "completed", completedAt: "2026-12-26T09:15:00Z", staffNote: null, staffName: ar ? "محمد الزناتي" : "Mohamed El-Zanaty" },
            { stageKey: "factory_departure", labelAr: "مغادرة المصنع", labelEn: "Departure from factory", status: "in_progress", completedAt: null, staffNote: ar ? "جاري التحميل" : "Loading in progress", staffName: ar ? "محمد الزناتي" : "Mohamed El-Zanaty" },
            { stageKey: "port_return", labelAr: "الرجوع إلى الميناء", labelEn: "Return to port", status: "not_started", completedAt: null, staffNote: null, staffName: null },
          ],
        },
        {
          id: "svc_49_customs",
          serviceKey: "customs_clearance",
          status: "pending",
          executionOrder: 2,
          executionLocked: true,
          waitingForService: "inland_transportation",
          isCompleted: false,
          revision: 1,
          currentStageIndex: 0,
          stages: [
            { stageKey: "ucr", labelAr: "الحصول على رقم UCR", labelEn: "Obtaining UCR number", status: "not_started", completedAt: null, staffNote: null, staffName: null },
            { stageKey: "booking", labelAr: "إدخال / رفع ملف Booking", labelEn: "Booking PDF & details", status: "not_started", completedAt: null, staffNote: null, staffName: null },
            { stageKey: "release", labelAr: "تسليم الإذن / تسليم الإفراج", labelEn: "Permit / release handover", status: "not_started", completedAt: null, staffNote: null, staffName: null },
          ],
        },
        {
          id: "svc_49_sea",
          serviceKey: "sea_freight",
          status: "pending",
          executionOrder: 3,
          executionLocked: true,
          waitingForService: "inland_transportation",
          isCompleted: false,
          revision: 1,
          currentStageIndex: 0,
          stages: [
            { stageKey: "received", labelAr: "استلام البضاعة في الميناء", labelEn: "Cargo received at origin port", status: "not_started", completedAt: null, staffNote: null, staffName: null },
            { stageKey: "loaded", labelAr: "تحميل على السفينة", labelEn: "Loaded onto vessel", status: "not_started", completedAt: null, staffNote: null, staffName: null },
            { stageKey: "delivered", labelAr: "تسليم الشحنة", labelEn: "Cargo delivered", status: "not_started", completedAt: null, staffNote: null, staffName: null },
          ],
        },
      ],
      createdAt: "2026-12-24T08:00:00Z",
      updatedAt: "2026-12-27T11:30:00Z",
    },
    {
      id: "req_team_0051",
      trackingNumber: "NL20260051-1",
      subject: ar ? "شحن بحري وتخليص — استيراد خطوط إنتاج" : "Sea Freight & Customs — Production Lines Import",
      description: ar
        ? "استيراد حاوية 40 قدم من ميناء شنغهاي إلى الإسكندرية مع تخليص جمركي كامل."
        : "Import 40ft HC container from Shanghai Port to Alexandria with full customs clearance.",
      status: "quote_pending",
      operationType: "import",
      priority: "urgent",
      origin: ar ? "شنغهاي" : "Shanghai",
      destination: ar ? "الإسكندرية" : "Alexandria",
      complianceType: "ACID",
      complianceNumber: "ACID-2026-441209",
      ucrStatus: "pending",
      quoteRequired: true,
      customer: {
        id: "cust_delta",
        companyName: ar ? "شركة الدلتا للصناعات الهندسية" : "Delta Engineering Industries",
        customerCode: "NL-C-0029",
        contactEmail: "supply@delta-eng.example",
        contactPhone: "+20 122 333 0199",
      },
      assignedStaffId: null,
      assignedStaff: null,
      services: [
        {
          id: "svc_51_customs",
          serviceKey: "customs_clearance",
          status: "pending",
          executionOrder: 1,
          executionLocked: false,
          waitingForService: null,
          isCompleted: false,
          revision: 0,
          currentStageIndex: 0,
          stages: [],
        },
        {
          id: "svc_51_sea",
          serviceKey: "sea_freight",
          status: "pending",
          executionOrder: 2,
          executionLocked: true,
          waitingForService: "customs_clearance",
          isCompleted: false,
          revision: 0,
          currentStageIndex: 0,
          stages: [],
        },
      ],
      createdAt: "2026-12-26T14:20:00Z",
      updatedAt: "2026-12-27T09:10:00Z",
    },
    {
      id: "req_team_0044",
      trackingNumber: "NL20260044-2",
      subject: ar ? "شحن جوي عاجل — قطع غيار طبية" : "Urgent Air Freight — Medical Spare Parts",
      description: ar
        ? "شحنة جوية من فرانكفورت إلى مطار القاهرة الدولي بانتظار مراجعة شهادة المنشأ."
        : "Air shipment from Frankfurt to Cairo International Airport awaiting certificate of origin review.",
      status: "document_under_review",
      operationType: "import",
      priority: "medium",
      origin: ar ? "فرانكفورت" : "Frankfurt",
      destination: ar ? "مطار القاهرة" : "Cairo Airport",
      complianceType: null,
      complianceNumber: null,
      ucrStatus: "not_required",
      quoteRequired: true,
      customer: {
        id: "cust_redsea",
        companyName: ar ? "شركة البحر الأحمر للتوريدات" : "Red Sea Medical Supplies",
        customerCode: "NL-C-0041",
        contactEmail: "logistics@redsea.example",
        contactPhone: "+20 111 444 0821",
      },
      assignedStaffId: "staff_other",
      assignedStaff: {
        id: "staff_other",
        name: ar ? "أحمد طارق" : "Ahmed Tarek",
        email: "ops2@nilelinklogistics.com",
      },
      services: [
        {
          id: "svc_44_air",
          serviceKey: "air_freight",
          status: "pending",
          executionOrder: 1,
          executionLocked: false,
          waitingForService: null,
          isCompleted: false,
          revision: 0,
          currentStageIndex: 0,
          stages: [],
        },
      ],
      createdAt: "2026-12-22T10:05:00Z",
      updatedAt: "2026-12-25T16:40:00Z",
    },
  ]
}

export function createIsolatedWebPreviewManageRequest(
  requestId: string,
  locale: AppLocale,
  opts?: { readOnly?: boolean; assignedToOther?: boolean },
): TeamRequestDetailBundle {
  const list = createIsolatedWebPreviewTeamRequests(locale)
  const found = list.find((r) => r.id === requestId) ?? list[0]
  const canOperate = !opts?.readOnly && !opts?.assignedToOther && found.assignedStaffId !== "staff_other"
  return {
    request: found,
    canOperate,
    canManageTracking: canOperate,
    canReconcile: false,
    requestRevision: 4,
    processing: found.status === "processing",
    completed: found.status === "completed",
    needsReconciliation: false,
    quote:
      found.id === "req_team_0049"
        ? {
            id: "qt_prev_49",
            quoteNumber: "QT-2026-0049",
            status: "accepted",
            totalAmount: 84500,
            currency: "EGP",
            validUntil: "2027-01-10T00:00:00Z",
          }
        : null,
    quoteItemsCount: found.id === "req_team_0049" ? 3 : 0,
    shipmentSummary:
      found.id === "req_team_0049"
        ? {
            booking: "BKG-DM-99201",
            ucr: "UCR-EG-2026-8841",
            shippingLine: "MSC",
            containerCount: 2,
            containerSize: "40ft HC",
            portOfLoading: "Damietta",
            portOfDischarge: "Jeddah",
          }
        : null,
    orderedTrackingServices: found.services,
    timeline: [
      {
        status: found.status,
        title: locale === "ar" ? "تحديث حالة التنفيذ" : "Execution status updated",
        comment:
          locale === "ar"
            ? "تم استلام الحاوية والوصول للمصنع وجاري التحميل."
            : "Container picked up and arrived at factory; loading in progress.",
        createdAt: found.updatedAt,
        actorName: found.assignedStaff?.name ?? "System",
      },
      {
        status: "submitted",
        title: locale === "ar" ? "إنشاء الطلب من العميل" : "Request submitted by client",
        comment: found.subject,
        createdAt: found.createdAt,
        actorName: found.customer.companyName,
      },
    ],
  }
}
