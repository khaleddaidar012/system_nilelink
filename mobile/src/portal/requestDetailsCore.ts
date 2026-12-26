/**
 * MOB-018 — Request Details, Live Execution Timeline & Linked Records Core.
 *
 * Pure TypeScript domain engine (zero React Native dependency -> fast deterministic tests):
 * - Loads a single request directly by ID (`GET /api/portal/requests/{id}/tracking`,
 *   `/quotes`, `/invoices`, `/final-documents`) — works on cold start without fetching
 *   all shipments (`export=print`) or all requests!
 * - Preserves exact server stage order and `completedAt` timestamps; NEVER marks any
 *   stage completed before confirmed on the server.
 * - Strictly separates Request Tracking Number, UCR, Booking Number, and Containers;
 *   absent UCR / Booking / Containers remain strictly `null` / `[]` (ZERO fake values!).
 * - Exposes ONLY genuinely available contextual customer actions based on live server state.
 */

export type StageStatus = "not_started" | "in_progress" | "completed"

export interface TrackingStageItem {
  stageKey: string
  labelAr: string
  labelEn: string
  status: StageStatus
  completedAt: string | null
  staffNote: string | null
  staffName: string | null
}

export interface ServiceTrackingTrack {
  serviceId: string
  serviceKey: string
  executionOrder: number
  executionLocked: boolean
  waitingForService: string | null
  currentStageIndex: number
  isCompleted: boolean
  stages: TrackingStageItem[]
}

export interface RequestTimelineEvent {
  id: string
  status: string
  title: string
  comment: string | null
  createdAt: string
  actorName: string | null
}

export interface RequestIdentifiersSnapshot {
  /** Primary NileLink Request ID / Tracking Number (e.g. NL20260041-1) */
  requestNumber: string
  /** Customs UCR reference — strictly `null` when absent (never fabricated) */
  ucr: string | null
  ucrStatus: string
  /** Carrier booking number — strictly `null` when absent (never fabricated) */
  bookingNumber: string | null
  shippingLine: string | null
  /** Real container numbers recorded on server — strictly `[]` when absent */
  containers: string[]
  containerCount: number | null
  containerSize: string | null
}

export interface LinkedQuoteSummary {
  id: string
  quoteNumber: string
  status: string
  totalAmount: number
  currency: string
  validUntil: string | null
  itemCount: number
  canDecide: boolean
}

export interface LinkedInvoiceSummary {
  id: string
  invoiceNumber: string
  referenceNumber: string | null
  currency: string
  total: string
  status: string
}

export interface LinkedFinalDocumentSummary {
  id: string
  title: string
  fileName: string
  mimeType: string
  createdAt: string
  fileUrl: string
}

export type RequestDetailActionType =
  | "review_quote"
  | "provide_ucr"
  | "complete_documents"
  | "open_messages"

export interface AvailableRequestAction {
  type: RequestDetailActionType
  labelAr: string
  labelEn: string
  hintAr: string
  hintEn: string
  entityId?: string
}

export interface RequestDetailsData {
  requestId: string
  subject: string
  description: string
  status: string
  operationType: string
  origin: string | null
  destination: string | null
  createdAt: string
  updatedAt: string
  completedAt: string | null
  progressPercent: number
  currentStageAr: string | null
  currentStageEn: string | null
  identifiers: RequestIdentifiersSnapshot
  serviceTracking: ServiceTrackingTrack[]
  timeline: RequestTimelineEvent[]
  quote: LinkedQuoteSummary | null
  invoices: LinkedInvoiceSummary[]
  finalDocuments: LinkedFinalDocumentSummary[]
  availableActions: AvailableRequestAction[]
  partialErrors: {
    quotes: boolean
    invoices: boolean
    finalDocuments: boolean
  }
}

function readStr(v: unknown): string | null {
  return typeof v === "string" && v.trim().length > 0 ? v.trim() : null
}

function normalizeStageStatus(raw: unknown): StageStatus {
  if (raw === "completed") return "completed"
  if (raw === "in_progress" || raw === "active") return "in_progress"
  return "not_started"
}

function parseContainerNumbers(rawContainers: unknown): string[] {
  if (!Array.isArray(rawContainers)) return []
  const result: string[] = []
  for (const item of rawContainers) {
    if (typeof item === "string" && item.trim()) {
      result.push(item.trim())
    } else if (item && typeof item === "object") {
      const obj = item as Record<string, unknown>
      const num =
        readStr(obj.number) ??
        readStr(obj.containerNumber) ??
        readStr(obj.code)
      if (num) result.push(num)
    }
  }
  return result
}

export function computeAvailableActions(params: {
  status: string
  ucrStatus: string
  ucr: string | null
  quote: LinkedQuoteSummary | null
}): AvailableRequestAction[] {
  const actions: AvailableRequestAction[] = []
  const isClosed = params.status === "completed" || params.status === "cancelled"
  if (isClosed) return actions

  if (params.quote && params.quote.canDecide) {
    actions.push({
      type: "review_quote",
      labelAr: "مراجعة عرض السعر",
      labelEn: "Review quote",
      hintAr: `عرض السعر ${params.quote.quoteNumber} بانتظار قرارك`,
      hintEn: `Quote ${params.quote.quoteNumber} is awaiting your decision`,
      entityId: params.quote.id,
    })
  }

  if (params.ucrStatus === "requested_from_customer" && !params.ucr) {
    actions.push({
      type: "provide_ucr",
      labelAr: "تقديم رقم UCR",
      labelEn: "Provide UCR",
      hintAr: "فريق العمليات طلب رقم التسجيل المسبق UCR لاستكمال التخليص.",
      hintEn: "Operations team requested the UCR number to continue clearance.",
    })
  }

  if (params.status === "document_required") {
    actions.push({
      type: "complete_documents",
      labelAr: "استكمال المستندات",
      labelEn: "Upload documents",
      hintAr: "ارفع المستندات المطلوبة لبدء المراجعة والتسعير.",
      hintEn: "Upload required documents to start review and quoting.",
    })
  }

  return actions
}

export function parseRequestDetailsBundle(params: {
  requestId: string
  trackingRaw: Record<string, unknown>
  quotesRaw: Record<string, unknown> | null
  invoicesRaw: Record<string, unknown> | null
  finalDocsRaw: Record<string, unknown> | null
  partialErrors?: { quotes: boolean; invoices: boolean; finalDocuments: boolean }
}): RequestDetailsData {
  const reqObj = (
    params.trackingRaw.request && typeof params.trackingRaw.request === "object"
      ? params.trackingRaw.request
      : {}
  ) as Record<string, unknown>
  const shipObj = (
    params.trackingRaw.shipment && typeof params.trackingRaw.shipment === "object"
      ? params.trackingRaw.shipment
      : null
  ) as Record<string, unknown> | null

  const status = readStr(reqObj.status) ?? (params.trackingRaw.completed ? "completed" : params.trackingRaw.processing ? "processing" : "submitted")
  const requestNumber = readStr(reqObj.trackingNumber) ?? params.requestId

  // Strict separation: NEVER substitute trackingNumber into UCR or fabricate missing Booking/Containers!
  const ucr = readStr(reqObj.ucrValue) ?? readStr(shipObj?.ucr) ?? null
  const ucrStatus = readStr(reqObj.ucrStatus) ?? "not_required"
  const rawBooking = readStr(shipObj?.booking)
  const bookingNumber = rawBooking && rawBooking !== requestNumber ? rawBooking : null
  const containers = parseContainerNumbers(shipObj?.containers)
  const containerCount =
    typeof shipObj?.containerCount === "number" && shipObj.containerCount > 0
      ? shipObj.containerCount
      : containers.length > 0
        ? containers.length
        : null

  // Parse service tracking in EXACT server order
  const rawTracks = Array.isArray(params.trackingRaw.serviceTracking)
    ? (params.trackingRaw.serviceTracking as Array<Record<string, unknown>>)
    : []
  let totalStages = 0
  let completedStages = 0
  let currentStageAr: string | null = null
  let currentStageEn: string | null = null

  const serviceTracking: ServiceTrackingTrack[] = rawTracks.map((tr, idx) => {
    const rawStages = Array.isArray(tr.stages)
      ? (tr.stages as Array<Record<string, unknown>>)
      : []
    const stages: TrackingStageItem[] = rawStages.map((st, sIdx) => {
      const stageStatus = normalizeStageStatus(st.status)
      totalStages += 1
      if (stageStatus === "completed") {
        completedStages += 1
      } else if (!currentStageAr && !Boolean(tr.executionLocked)) {
        currentStageAr = readStr(st.labelAr)
        currentStageEn = readStr(st.labelEn)
      }
      return {
        stageKey: readStr(st.stageKey) ?? `stage_${sIdx}`,
        labelAr: readStr(st.labelAr) ?? readStr(st.stageKey) ?? "",
        labelEn: readStr(st.labelEn) ?? readStr(st.stageKey) ?? "",
        status: stageStatus,
        // Strictly preserve server completedAt — never fabricate client timestamp for uncompleted stage!
        completedAt: stageStatus === "completed" ? readStr(st.completedAt) : null,
        staffNote: readStr(st.staffNote),
        staffName: readStr(st.staffName),
      }
    })
    return {
      serviceId: readStr(tr.serviceId) ?? `svc_${idx}`,
      serviceKey: readStr(tr.serviceKey) ?? "general_inquiry",
      executionOrder: typeof tr.executionOrder === "number" ? tr.executionOrder : idx + 1,
      executionLocked: Boolean(tr.executionLocked),
      waitingForService: readStr(tr.waitingForService),
      currentStageIndex: typeof tr.currentStageIndex === "number" ? tr.currentStageIndex : -1,
      isCompleted: Boolean(tr.isCompleted),
      stages,
    }
  })

  const progressPercent =
    status === "completed"
      ? 100
      : status === "cancelled"
        ? 0
        : totalStages > 0
          ? Math.round((completedStages / totalStages) * 100)
          : 15

  // Preserve exact chronological order from server timeline
  const rawTimeline = Array.isArray(reqObj.timeline)
    ? (reqObj.timeline as Array<Record<string, unknown>>)
    : []
  const timeline: RequestTimelineEvent[] = rawTimeline.map((ev, idx) => ({
    id: readStr(ev.eventId) ?? readStr(ev._id) ?? `tl_${idx}`,
    status: readStr(ev.status) ?? status,
    title: readStr(ev.title) ?? "Update",
    comment: readStr(ev.comment),
    createdAt: readStr(ev.createdAt) ?? "",
    actorName: readStr(ev.actorName),
  }))

  // Linked Quote (by ID)
  let quote: LinkedQuoteSummary | null = null
  const qObj =
    params.quotesRaw?.quote && typeof params.quotesRaw.quote === "object"
      ? (params.quotesRaw.quote as Record<string, unknown>)
      : null
  if (qObj) {
    const qId = readStr(qObj._id) ?? readStr(qObj.id)
    if (qId) {
      const qStatus = readStr(qObj.status) ?? "draft"
      const validUntil = readStr(qObj.validUntil)
      const isValidNow =
        !validUntil || (Number.isFinite(Date.parse(validUntil)) && Date.parse(validUntil) > Date.now())
      const itemsArr = Array.isArray(params.quotesRaw?.items) ? params.quotesRaw.items : []
      quote = {
        id: qId,
        quoteNumber: readStr(qObj.quoteNumber) ?? qId,
        status: qStatus,
        totalAmount: typeof qObj.totalAmount === "number" ? qObj.totalAmount : 0,
        currency: readStr(qObj.currency) ?? "EGP",
        validUntil,
        itemCount: itemsArr.length,
        canDecide: qStatus === "sent" && isValidNow && status !== "completed" && status !== "cancelled",
      }
    }
  }

  // Linked Invoices (by ID)
  const rawInvoices = Array.isArray(params.invoicesRaw?.invoices)
    ? (params.invoicesRaw.invoices as Array<Record<string, unknown>>)
    : []
  const invoices: LinkedInvoiceSummary[] = rawInvoices
    .map((inv) => {
      const id = readStr(inv.id) ?? readStr(inv._id)
      if (!id) return null
      return {
        id,
        invoiceNumber: readStr(inv.invoiceNumber) ?? id,
        referenceNumber: readStr(inv.referenceNumber),
        currency: readStr(inv.currency) ?? "EGP",
        total: String(inv.total ?? inv.totalAmount ?? "0"),
        status: readStr(inv.status) ?? "published",
      }
    })
    .filter((x): x is LinkedInvoiceSummary => x !== null)

  // Linked Final Documents (by ID)
  const rawFiles = Array.isArray(params.finalDocsRaw?.files)
    ? (params.finalDocsRaw.files as Array<Record<string, unknown>>)
    : []
  const finalDocuments: LinkedFinalDocumentSummary[] = rawFiles
    .map((f) => {
      const id = readStr(f.id) ?? readStr(f._id)
      if (!id) return null
      return {
        id,
        title: readStr(f.title) ?? readStr(f.fileName) ?? id,
        fileName: readStr(f.fileName) ?? "document",
        mimeType: readStr(f.mimeType) ?? "application/pdf",
        createdAt: readStr(f.createdAt) ?? "",
        fileUrl: readStr(f.fileUrl) ?? `/api/portal/documents/${id}/download`,
      }
    })
    .filter((x): x is LinkedFinalDocumentSummary => x !== null)

  const availableActions = computeAvailableActions({
    status,
    ucrStatus,
    ucr,
    quote,
  })

  return {
    requestId: readStr(reqObj.id) ?? params.requestId,
    subject: readStr(reqObj.subject) ?? requestNumber,
    description: readStr(reqObj.description) ?? "",
    status,
    operationType: readStr(reqObj.operationType) ?? "none",
    origin: readStr(reqObj.origin) ?? readStr(shipObj?.portOfLoading),
    destination: readStr(reqObj.destination) ?? readStr(shipObj?.portOfDischarge),
    createdAt: readStr(reqObj.createdAt) ?? "",
    updatedAt: readStr(reqObj.updatedAt) ?? "",
    completedAt: readStr(reqObj.completedAt),
    progressPercent,
    currentStageAr: status === "completed" ? "مكتمل" : currentStageAr,
    currentStageEn: status === "completed" ? "Completed" : currentStageEn,
    identifiers: {
      requestNumber,
      ucr,
      ucrStatus,
      bookingNumber,
      shippingLine: readStr(shipObj?.shippingLine),
      containers,
      containerCount,
      containerSize: readStr(shipObj?.containerSize),
    },
    serviceTracking,
    timeline,
    quote,
    invoices,
    finalDocuments,
    availableActions,
    partialErrors: params.partialErrors ?? {
      quotes: false,
      invoices: false,
      finalDocuments: false,
    },
  }
}

/**
 * Loads a single request end-to-end by ID using ONLY authorized per-request endpoints
 * (never downloads all shipments or `export=print`).
 */
export async function loadSingleRequestDetails(params: {
  requestId: string
  fetchTracking: (id: string) => Promise<Record<string, unknown>>
  fetchQuotes: (id: string) => Promise<Record<string, unknown>>
  fetchInvoices: (id: string) => Promise<Record<string, unknown>>
  fetchFinalDocuments: (id: string) => Promise<Record<string, unknown>>
}): Promise<RequestDetailsData> {
  // Primary authorized tracking read — throws 403/404 if unauthorized or missing!
  const trackingRaw = await params.fetchTracking(params.requestId)

  // Secondary linked records fail independently without hiding live tracking milestones
  const [quotesRes, invoicesRes, finalDocsRes] = await Promise.allSettled([
    params.fetchQuotes(params.requestId),
    params.fetchInvoices(params.requestId),
    params.fetchFinalDocuments(params.requestId),
  ])

  return parseRequestDetailsBundle({
    requestId: params.requestId,
    trackingRaw,
    quotesRaw: quotesRes.status === "fulfilled" ? quotesRes.value : null,
    invoicesRaw: invoicesRes.status === "fulfilled" ? invoicesRes.value : null,
    finalDocsRaw: finalDocsRes.status === "fulfilled" ? finalDocsRes.value : null,
    partialErrors: {
      quotes: quotesRes.status === "rejected",
      invoices: invoicesRes.status === "rejected",
      finalDocuments: finalDocsRes.status === "rejected",
    },
  })
}

/**
 * Isolated web preview fixture supporting both a full shipment-linked request AND
 * a `no_ucr` request (proving absent UCR / Booking / Containers render honestly with ZERO fake values!).
 */
export function createIsolatedWebPreviewRequestDetails(
  locale: "ar" | "en",
  mode: "full" | "no_ucr" = "full",
): RequestDetailsData {
  const ar = locale === "ar"
  if (mode === "no_ucr") {
    return parseRequestDetailsBundle({
      requestId: "req_prev_0039",
      trackingRaw: {
        processing: false,
        completed: false,
        request: {
          id: "req_prev_0039",
          trackingNumber: "NL20260039-1",
          subject: ar ? "شحن جوي عاجل — معدات طبية دقيقة" : "Express air freight — precision medical equipment",
          description: ar ? "مطلوب استكمال المستندات ورقم التسجيل المسبق UCR قبل بدء التخليص." : "Required documents and UCR needed before customs clearance.",
          status: "document_required",
          operationType: "import",
          origin: ar ? "فرانكفورت" : "Frankfurt",
          destination: ar ? "مطار القاهرة" : "Cairo Airport",
          ucrStatus: "requested_from_customer",
          ucrValue: null,
          createdAt: "2026-12-18T08:00:00.000Z",
          updatedAt: "2026-12-24T10:12:00.000Z",
          timeline: [
            {
              eventId: "ev_1",
              status: "submitted",
              title: ar ? "تم استلام الطلب من العميل" : "Request submitted by client",
              comment: ar ? "جارٍ مراجعة البيانات الأولية." : "Initial request received.",
              createdAt: "2026-12-18T08:00:00.000Z",
            },
            {
              eventId: "ev_2",
              status: "document_required",
              title: ar ? "مطلوب رقم UCR والمستندات" : "UCR & documents requested",
              comment: ar ? "يرجى إرسال رقم UCR والفاتورة التجارية." : "Please submit UCR and commercial invoice.",
              createdAt: "2026-12-19T11:20:00.000Z",
            },
          ],
        },
        shipment: null,
        serviceTracking: [
          {
            serviceId: "svc_air_1",
            serviceKey: "air_freight",
            executionOrder: 1,
            executionLocked: false,
            isCompleted: false,
            stages: [
              { stageKey: "booking", labelAr: "حجز الفراغ الجوي", labelEn: "Air space booking", status: "not_started", completedAt: null },
              { stageKey: "departure", labelAr: "إقلاع الشحنة", labelEn: "Flight departure", status: "not_started", completedAt: null },
            ],
          },
        ],
      },
      quotesRaw: { quote: null, items: [] },
      invoicesRaw: { invoices: [] },
      finalDocsRaw: { files: [] },
    })
  }

  return parseRequestDetailsBundle({
    requestId: "req_prev_0041",
    trackingRaw: {
      processing: true,
      completed: false,
      request: {
        id: "req_prev_0041",
        trackingNumber: "NL20260041-1",
        subject: ar ? "شحن بحري وتخليص جمركي — حاوية 40 قدم قطع غيار" : "Sea freight & customs — 40ft spare parts container",
        description: ar ? "استيراد عبر ميناء دمياط مع النقل الداخلي للقاهرة." : "Import via Damietta port with inland haulage to Cairo.",
        status: "processing",
        operationType: "import",
        origin: ar ? "شنغهاي" : "Shanghai",
        destination: ar ? "ميناء دمياط" : "Damietta Port",
        ucrStatus: "provided_by_admin",
        ucrValue: "ACID-2026-884120901",
        createdAt: "2026-12-22T09:30:00.000Z",
        updatedAt: "2026-12-26T14:00:00.000Z",
        timeline: [
          {
            eventId: "tl_1",
            status: "submitted",
            title: ar ? "تم استلام الطلب" : "Request submitted",
            comment: ar ? "تم تسجيل الطلب في النظام." : "Request registered.",
            createdAt: "2026-12-22T09:30:00.000Z",
          },
          {
            eventId: "tl_2",
            status: "quote_accepted",
            title: ar ? "اعتماد عرض السعر NL-QT-2026-000019" : "Quote NL-QT-2026-000019 accepted",
            comment: ar ? "بدء تنفيذ الشحن البحري والتخليص." : "Started sea freight and customs execution.",
            createdAt: "2026-12-23T15:10:00.000Z",
          },
          {
            eventId: "tl_3",
            status: "processing",
            title: ar ? "التخليص الجمركي — اكتمل الفحص الجمركي" : "Customs clearance — inspection completed",
            comment: ar ? "تم الإفراج المبدئي بميناء دمياط." : "Preliminary release approved at Damietta Port.",
            createdAt: "2026-12-26T13:45:00.000Z",
            actorName: ar ? "أحمد محمود — العمليات" : "Ahmed Mahmoud · Ops",
          },
        ],
      },
      shipment: {
        id: "ship_prev_0041",
        booking: "MSCUDAM994182",
        ucr: "ACID-2026-884120901",
        shippingLine: "MSC",
        containerCount: 2,
        containerSize: "40ft HC",
        portOfLoading: ar ? "شنغهاي" : "Shanghai",
        portOfDischarge: ar ? "ميناء دمياط" : "Damietta Port",
        containers: ["MSCU4829104", "MSCU4829199"],
      },
      serviceTracking: [
        {
          serviceId: "svc_sea_01",
          serviceKey: "sea_freight",
          executionOrder: 1,
          executionLocked: false,
          isCompleted: true,
          stages: [
            {
              stageKey: "booking_confirmed",
              labelAr: "تأكيد الحجز البحري",
              labelEn: "Vessel booking confirmed",
              status: "completed",
              completedAt: "2026-12-23T18:00:00.000Z",
              staffNote: ar ? "تم إصدار رقم الحجز على خط MSC." : "MSC booking issued.",
            },
            {
              stageKey: "vessel_arrived",
              labelAr: "وصول الباخرة لميناء دمياط",
              labelEn: "Vessel arrived at Damietta Port",
              status: "completed",
              completedAt: "2026-12-25T07:30:00.000Z",
            },
          ],
        },
        {
          serviceId: "svc_cus_02",
          serviceKey: "customs_clearance",
          executionOrder: 2,
          executionLocked: false,
          isCompleted: false,
          stages: [
            {
              stageKey: "ucr_registered",
              labelAr: "توثيق UCR وبوليصة الشحن",
              labelEn: "UCR & Bill of Lading registered",
              status: "completed",
              completedAt: "2026-12-25T12:15:00.000Z",
            },
            {
              stageKey: "customs_inspection",
              labelAr: "الفحص الجمركي وإذن الإفراج",
              labelEn: "Customs inspection & release",
              status: "in_progress",
              completedAt: null,
              staffNote: ar ? "جارٍ إنهاء إذن التسليم النهائي." : "Final delivery order in progress.",
            },
            {
              stageKey: "gate_out",
              labelAr: "خروج الحاويات والتسليم النهائي",
              labelEn: "Container gate-out & final delivery",
              status: "not_started",
              completedAt: null,
            },
          ],
        },
      ],
    },
    quotesRaw: {
      quote: {
        _id: "qt_prev_0019",
        quoteNumber: "NL-QT-2026-000019",
        status: "accepted",
        totalAmount: 46000,
        currency: "EGP",
        validUntil: "2027-01-15T00:00:00.000Z",
      },
      items: [{ _id: "qi_1" }, { _id: "qi_2" }],
    },
    invoicesRaw: {
      invoices: [
        {
          id: "inv_prev_0088",
          invoiceNumber: "INV-2026-0088",
          referenceNumber: "NL-INV-0088",
          currency: "EGP",
          total: "46000",
          status: "published",
        },
      ],
    },
    finalDocsRaw: {
      files: [
        {
          id: "doc_final_01",
          title: ar ? "إذن الإفراج الجمركي المبدئي" : "Customs Preliminary Release",
          fileName: "release-nl20260041.pdf",
          mimeType: "application/pdf",
          createdAt: "2026-12-26T13:50:00.000Z",
          fileUrl: "/api/portal/documents/doc_final_01/download",
        },
      ],
    },
  })
}
