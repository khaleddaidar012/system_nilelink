/**
 * MOB-022 — Invoices List, Multi-Currency Balances, Partial Payments & PDF Core.
 *
 * Pure TypeScript domain module (zero React Native dependencies -> fast deterministic tests):
 * - Normalizes `GET /api/portal/financials` and `GET /api/portal/invoices/{id}` payloads.
 * - Strictly strips internal/staff fields (`internalNotes`, `createdBy`, `confirmedBy`, `sentBy`,
 *   `shipmentAccounting`, `supplierCost`, `auditTrail`).
 * - Preserves exact server `totalAmount`, `paidAmount`, `remainingAmount`, and `currency`
 *   without ever mixing currencies (EGP, USD, EUR stay strictly separated).
 * - Preserves cached snapshot timestamps (`cachedAtIso`) so offline views ALWAYS display
 *   their last-updated timestamp clearly (MOB-022 AC #2).
 */

import type { AppLocale } from "../i18n/translations"

export type CustomerInvoiceStatus =
  | "confirmed"
  | "sent"
  | "partially_paid"
  | "paid"
  | "overdue"
  | "cancelled"

export type CustomerInvoiceDocumentType = "invoice" | "statement" | "tax_invoice"

export type InvoicesFilterTab = "all" | "open" | "partially_paid" | "overdue" | "paid"

export interface CustomerInvoiceLineItem {
  description: string
  quantity: number
  unitPrice: number
  total: number
}

export interface CustomerInvoiceStageGroup {
  stage: string
  total: number
  items: Array<{ description: string; amount: number }>
}

export interface CustomerInvoicePayment {
  id: string
  invoiceId: string
  invoiceNumber: string
  amount: number
  currency: string
  paymentMethod: string
  paymentDate: string
  referenceNumber: string | null
}

export interface CustomerInvoiceShipmentRef {
  requestId: string | null
  trackingNumber: string | null
  serviceType: string | null
  origin: string | null
  destination: string | null
  complianceType: string | null
  complianceNumber: string | null
}

export interface CustomerInvoiceIssuerRef {
  legalName: string | null
  bankName: string | null
  bankAccountName: string | null
  bankIban: string | null
  bankSwift: string | null
}

export interface CustomerInvoiceView {
  id: string
  invoiceNumber: string
  referenceNumber: string | null
  displayNumber: string
  documentType: CustomerInvoiceDocumentType
  status: CustomerInvoiceStatus
  isOverdue: boolean
  currency: string
  issueDate: string | null
  dueDate: string | null
  updatedAt: string | null
  confirmedAt: string | null
  relatedRequestId: string | null
  relatedQuoteId: string | null
  subtotal: number
  taxRate: number
  tax: number
  discount: number
  additionalCharges: number
  totalAmount: number
  paidAmount: number
  remainingAmount: number
  /** Customer-facing notes ONLY. `internalNotes` is strictly discarded. */
  notes: string | null
  items: CustomerInvoiceLineItem[]
  groups: CustomerInvoiceStageGroup[]
  shipment: CustomerInvoiceShipmentRef | null
  issuer: CustomerInvoiceIssuerRef | null
  payments: CustomerInvoicePayment[]
}

export interface CurrencyInvoiceTotals {
  currency: string
  totalInvoicesValue: number
  totalPaid: number
  totalRemaining: number
  invoiceCount: number
  openCount: number
  overdueCount: number
  reconciliationRequired?: boolean
}

export interface PortalFinancialsData {
  invoices: CustomerInvoiceView[]
  payments: CustomerInvoicePayment[]
  byCurrency: CurrencyInvoiceTotals[]
}

function asNumber(value: unknown, fallback = 0): number {
  const num = typeof value === "number" ? value : Number(value)
  return Number.isFinite(num) ? num : fallback
}

function asOptionalString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null
}

function normalizeStatus(raw: unknown): CustomerInvoiceStatus {
  switch (raw) {
    case "confirmed":
    case "sent":
    case "partially_paid":
    case "paid":
    case "overdue":
    case "cancelled":
      return raw
    default:
      return "confirmed"
  }
}

function normalizeDocType(raw: unknown): CustomerInvoiceDocumentType {
  if (raw === "tax_invoice" || raw === "statement" || raw === "invoice") return raw
  return "invoice"
}

export function normalizePaymentRecord(raw: unknown): CustomerInvoicePayment | null {
  if (!raw || typeof raw !== "object") return null
  const r = raw as Record<string, unknown>
  const id = asOptionalString(r._id) ?? asOptionalString(r.id)
  const invoiceId = asOptionalString(r.invoiceId)
  if (!id || !invoiceId) return null
  return {
    id,
    invoiceId,
    invoiceNumber: asOptionalString(r.invoiceNumber) ?? "",
    amount: asNumber(r.amount, 0),
    currency: asOptionalString(r.currency)?.toUpperCase() ?? "EGP",
    paymentMethod: asOptionalString(r.paymentMethod) ?? "bank_transfer",
    paymentDate: asOptionalString(r.paymentDate) ?? asOptionalString(r.createdAt) ?? "",
    referenceNumber: asOptionalString(r.referenceNumber),
  }
}

export function normalizeCustomerInvoice(
  raw: unknown,
  allPayments: readonly CustomerInvoicePayment[] = [],
  nowMs: number = Date.now(),
): CustomerInvoiceView | null {
  if (!raw || typeof raw !== "object") return null
  const r = raw as Record<string, unknown>

  // Never expose drafts or archived records even if returned unexpectedly
  if (r.status === "draft" || r.archivedAt) return null

  const id = asOptionalString(r._id) ?? asOptionalString(r.id)
  if (!id) return null

  const invoiceNumber = asOptionalString(r.invoiceNumber) ?? id
  const referenceNumber = asOptionalString(r.referenceNumber)
  const displayNumber = referenceNumber ?? invoiceNumber
  const currency = asOptionalString(r.currency)?.toUpperCase() ?? "EGP"

  const rawStatus = normalizeStatus(r.status)
  const dueDate = asOptionalString(r.dueDate)
  const totalAmount = asNumber(r.totalAmount, 0)
  const paidAmount = asNumber(r.paidAmount, 0)
  const remainingAmount =
    r.remainingAmount !== undefined && r.remainingAmount !== null
      ? asNumber(r.remainingAmount, Math.max(0, totalAmount - paidAmount))
      : Math.max(0, Math.round((totalAmount - paidAmount) * 100) / 100)

  const dueTs = dueDate ? Date.parse(dueDate) : NaN
  const isOverdue =
    rawStatus === "overdue" ||
    (remainingAmount > 0 &&
      rawStatus !== "paid" &&
      rawStatus !== "cancelled" &&
      Number.isFinite(dueTs) &&
      dueTs < nowMs)

  const status: CustomerInvoiceStatus =
    isOverdue && rawStatus !== "partially_paid" ? "overdue" : rawStatus

  // Strictly allowlist customer-visible line items only
  const items: CustomerInvoiceLineItem[] = Array.isArray(r.items)
    ? r.items
        .filter((i): i is Record<string, unknown> => Boolean(i && typeof i === "object"))
        .map((i) => ({
          description: asOptionalString(i.description) ?? "—",
          quantity: asNumber(i.quantity, 1),
          unitPrice: asNumber(i.unitPrice, 0),
          total: asNumber(i.total, 0),
        }))
    : []

  const groups: CustomerInvoiceStageGroup[] = Array.isArray(r.groups)
    ? r.groups
        .filter((g): g is Record<string, unknown> => Boolean(g && typeof g === "object"))
        .map((g) => ({
          stage: asOptionalString(g.stage) ?? "",
          total: asNumber(g.total, 0),
          items: Array.isArray(g.items)
            ? g.items
                .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === "object"))
                .map((it) => ({
                  description: asOptionalString(it.description) ?? "—",
                  amount: asNumber(it.amount, 0),
                }))
            : [],
        }))
    : []

  const shipObj =
    r.shipmentSnapshot && typeof r.shipmentSnapshot === "object"
      ? (r.shipmentSnapshot as Record<string, unknown>)
      : null
  const relatedRequestId =
    asOptionalString(r.relatedRequestId) ?? (shipObj ? asOptionalString(shipObj.requestId) : null)

  const shipment: CustomerInvoiceShipmentRef | null =
    shipObj || relatedRequestId
      ? {
          requestId: relatedRequestId,
          trackingNumber: shipObj ? asOptionalString(shipObj.trackingNumber) : null,
          serviceType: shipObj ? asOptionalString(shipObj.serviceType) : null,
          origin: shipObj ? asOptionalString(shipObj.origin) : null,
          destination: shipObj ? asOptionalString(shipObj.destination) : null,
          complianceType: shipObj ? asOptionalString(shipObj.complianceType) : null,
          complianceNumber: shipObj ? asOptionalString(shipObj.complianceNumber) : null,
        }
      : null

  const issuerObj =
    r.issuerSnapshot && typeof r.issuerSnapshot === "object"
      ? (r.issuerSnapshot as Record<string, unknown>)
      : null
  const issuer: CustomerInvoiceIssuerRef | null = issuerObj
    ? {
        legalName: asOptionalString(issuerObj.legalName),
        bankName: asOptionalString(issuerObj.bankName),
        bankAccountName: asOptionalString(issuerObj.bankAccountName),
        bankIban: asOptionalString(issuerObj.bankIban),
        bankSwift: asOptionalString(issuerObj.bankSwift),
      }
    : null

  const payments = allPayments.filter((p) => p.invoiceId === id)

  return {
    id,
    invoiceNumber,
    referenceNumber,
    displayNumber,
    documentType: normalizeDocType(r.documentType),
    status,
    isOverdue,
    currency,
    issueDate: asOptionalString(r.issueDate) ?? asOptionalString(r.createdAt),
    dueDate,
    updatedAt: asOptionalString(r.updatedAt) ?? asOptionalString(r.createdAt),
    confirmedAt: asOptionalString(r.confirmedAt),
    relatedRequestId,
    relatedQuoteId: asOptionalString(r.relatedQuoteId),
    subtotal: asNumber(r.subtotal, totalAmount),
    taxRate: asNumber(r.taxRate, 0),
    tax: asNumber(r.tax, 0),
    discount: asNumber(r.discount, 0),
    additionalCharges: asNumber(r.additionalCharges, 0),
    totalAmount,
    paidAmount,
    remainingAmount,
    // Strictly customer-visible notes only (NEVER internalNotes)
    notes: asOptionalString(r.notes),
    items,
    groups,
    shipment,
    issuer,
    payments,
  }
}

export function summarizeInvoicesByCurrency(
  invoices: readonly CustomerInvoiceView[],
  serverByCurrency?: Record<string, unknown> | null,
): CurrencyInvoiceTotals[] {
  const map = new Map<
    string,
    {
      totalMinor: number
      paidMinor: number
      remainingMinor: number
      invoiceCount: number
      openCount: number
      overdueCount: number
      reconciliationRequired?: boolean
    }
  >()

  for (const inv of invoices) {
    if (inv.status === "cancelled") continue
    const cur = inv.currency || "EGP"
    const entry = map.get(cur) ?? {
      totalMinor: 0,
      paidMinor: 0,
      remainingMinor: 0,
      invoiceCount: 0,
      openCount: 0,
      overdueCount: 0,
    }
    entry.invoiceCount += 1
    if (inv.remainingAmount > 0 && inv.status !== "paid") entry.openCount += 1
    if (inv.isOverdue) entry.overdueCount += 1
    entry.totalMinor += Math.round(inv.totalAmount * 100)
    entry.paidMinor += Math.round(inv.paidAmount * 100)
    entry.remainingMinor += Math.round(inv.remainingAmount * 100)
    map.set(cur, entry)
  }

  return [...map.entries()].map(([currency, entry]) => {
    const srv =
      serverByCurrency && typeof serverByCurrency[currency] === "object"
        ? (serverByCurrency[currency] as Record<string, unknown>)
        : null
    const serverReconcile = srv?.reconciliationRequired === true
    return {
      currency,
      totalInvoicesValue:
        srv && typeof srv.totalInvoicesValue === "number"
          ? srv.totalInvoicesValue
          : entry.totalMinor / 100,
      totalPaid:
        srv && typeof srv.totalPaid === "number" ? srv.totalPaid : entry.paidMinor / 100,
      totalRemaining:
        srv && typeof srv.totalRemaining === "number"
          ? srv.totalRemaining
          : entry.remainingMinor / 100,
      invoiceCount: entry.invoiceCount,
      openCount: entry.openCount,
      overdueCount: entry.overdueCount,
      ...(serverReconcile ? { reconciliationRequired: true } : {}),
    }
  })
}

export function parsePortalFinancialsResponse(
  raw: Record<string, unknown>,
  nowMs: number = Date.now(),
): PortalFinancialsData {
  const payments = Array.isArray(raw.payments)
    ? raw.payments
        .map((p) => normalizePaymentRecord(p))
        .filter((p): p is CustomerInvoicePayment => p !== null)
    : []

  const invoices = Array.isArray(raw.invoices)
    ? raw.invoices
        .map((i) => normalizeCustomerInvoice(i, payments, nowMs))
        .filter((i): i is CustomerInvoiceView => i !== null)
    : []

  const metricsObj =
    raw.metrics && typeof raw.metrics === "object"
      ? (raw.metrics as Record<string, unknown>)
      : null
  const serverByCurrency =
    metricsObj?.byCurrency && typeof metricsObj.byCurrency === "object"
      ? (metricsObj.byCurrency as Record<string, unknown>)
      : null

  return {
    invoices,
    payments,
    byCurrency: summarizeInvoicesByCurrency(invoices, serverByCurrency),
  }
}

export function parsePortalInvoiceDetailResponse(
  raw: Record<string, unknown>,
  nowMs: number = Date.now(),
): CustomerInvoiceView | null {
  const payments = Array.isArray(raw.payments)
    ? raw.payments
        .map((p) => normalizePaymentRecord(p))
        .filter((p): p is CustomerInvoicePayment => p !== null)
    : []
  return normalizeCustomerInvoice(raw.invoice, payments, nowMs)
}

export function filterInvoicesByTab(
  invoices: readonly CustomerInvoiceView[],
  tab: InvoicesFilterTab,
): CustomerInvoiceView[] {
  switch (tab) {
    case "open":
      return invoices.filter(
        (i) => i.remainingAmount > 0 && i.status !== "paid" && i.status !== "cancelled",
      )
    case "partially_paid":
      return invoices.filter((i) => i.status === "partially_paid")
    case "overdue":
      return invoices.filter((i) => i.isOverdue)
    case "paid":
      return invoices.filter((i) => i.status === "paid")
    default:
      return [...invoices]
  }
}

export function formatCachedSnapshotTimestamp(iso: string, locale: AppLocale): string {
  const ts = Date.parse(iso)
  if (!Number.isFinite(ts)) return iso
  const d = new Date(ts)
  const dd = String(d.getDate()).padStart(2, "0")
  const mm = String(d.getMonth() + 1).padStart(2, "0")
  const yyyy = d.getFullYear()
  const hh = String(d.getHours()).padStart(2, "0")
  const min = String(d.getMinutes()).padStart(2, "0")
  return locale === "ar"
    ? `نسخة محفوظة — آخر تحديث ${dd}/${mm}/${yyyy} الساعة ${hh}:${min}`
    : `Saved snapshot — Last updated ${dd}/${mm}/${yyyy} at ${hh}:${min}`
}

export function createIsolatedWebPreviewFinancials(locale: AppLocale): PortalFinancialsData {
  const ar = locale === "ar"
  const raw = {
    invoices: [
      {
        _id: "inv_prev_0041",
        invoiceNumber: "INV-2026-000041",
        referenceNumber: "NL20260041-INV-1",
        documentType: "tax_invoice",
        status: "partially_paid",
        currency: "EGP",
        issueDate: "2026-12-18T10:00:00.000Z",
        dueDate: "2027-01-15T23:59:59.000Z",
        updatedAt: "2026-12-26T14:20:00.000Z",
        relatedRequestId: "req_prev_0041",
        subtotal: 40500,
        taxRate: 0,
        tax: 0,
        discount: 0,
        additionalCharges: 0,
        totalAmount: 40500,
        paidAmount: 15000,
        remainingAmount: 25500,
        notes: ar
          ? "تم خصم الدفعة الجزئية الأولى بحوالة بنكية CIB. يرجى ذكر رقم الفاتورة عند تحويل المتبقي."
          : "First partial bank transfer credited via CIB. Please quote the invoice number on the remaining wire.",
        items: [
          {
            description: ar ? "شحن بحري — حاوية 40 قدم (شنغهاي → دمياط)" : "Sea Freight — 40ft HC (Shanghai → Damietta)",
            quantity: 1,
            unitPrice: 29000,
            total: 29000,
          },
          {
            description: ar ? "التخليص الجمركي وإجراءات نافذة (ACID)" : "Customs Clearance & Nafeza ACID Filing",
            quantity: 1,
            unitPrice: 11500,
            total: 11500,
          },
        ],
        shipmentSnapshot: {
          requestId: "req_prev_0041",
          trackingNumber: "NL20260041-1",
          serviceType: ar ? "شحن بحري وتخليص جمركي" : "Sea Freight & Customs",
          origin: ar ? "شنغهاي" : "Shanghai",
          destination: ar ? "ميناء دمياط" : "Damietta Port",
          complianceType: "ACID",
          complianceNumber: "2026994812031948215",
        },
        issuerSnapshot: {
          legalName: "Nile Link Logistics S.A.E",
          bankName: "Commercial International Bank (CIB)",
          bankAccountName: "Nile Link Logistics SAE",
          bankIban: "EG3800100000000001234567890",
          bankSwift: "CIBEEGCX",
        },
      },
      {
        _id: "inv_prev_0038",
        invoiceNumber: "INV-2026-000038",
        referenceNumber: "NL20260038-INV-1",
        documentType: "statement",
        status: "overdue",
        currency: "USD",
        issueDate: "2026-11-20T09:00:00.000Z",
        dueDate: "2026-12-10T23:59:59.000Z",
        updatedAt: "2026-12-11T08:00:00.000Z",
        relatedRequestId: "req_prev_0039",
        subtotal: 2450,
        taxRate: 0,
        tax: 0,
        discount: 0,
        additionalCharges: 0,
        totalAmount: 2450,
        paidAmount: 0,
        remainingAmount: 2450,
        notes: ar
          ? "شحنة جوي عاجل بالدولار الأمريكي — مستحقة السداد."
          : "Express USD air-freight statement — payment overdue.",
        items: [
          {
            description: ar ? "شحن جوي عاجل — قطع غيار صناعية (240 كجم)" : "Express Air Freight — Industrial Spares (240 kg)",
            quantity: 1,
            unitPrice: 2450,
            total: 2450,
          },
        ],
        shipmentSnapshot: {
          requestId: "req_prev_0039",
          trackingNumber: "NL20260039-1",
          serviceType: ar ? "شحن جوي" : "Air Freight",
          origin: ar ? "ميلانو" : "Milan",
          destination: ar ? "مطار القاهرة" : "Cairo Airport",
        },
      },
      {
        _id: "inv_prev_0029",
        invoiceNumber: "INV-2026-000029",
        referenceNumber: "NL20260029-INV-1",
        documentType: "invoice",
        status: "paid",
        currency: "EGP",
        issueDate: "2026-11-05T11:30:00.000Z",
        dueDate: "2026-11-25T23:59:59.000Z",
        updatedAt: "2026-11-19T16:10:00.000Z",
        relatedRequestId: "req_prev_0032",
        subtotal: 18200,
        taxRate: 0,
        tax: 0,
        discount: 0,
        additionalCharges: 0,
        totalAmount: 18200,
        paidAmount: 18200,
        remainingAmount: 0,
        notes: ar ? "تم السداد بالكامل — شكرًا لتعاملكم مع نايل لينك." : "Settled in full — thank you for shipping with NileLink.",
        items: [
          {
            description: ar ? "تخليص جمركي ونقل داخلي — دمياط إلى العاشر من رمضان" : "Customs & Inland Trucking — Damietta to 10th of Ramadan",
            quantity: 1,
            unitPrice: 18200,
            total: 18200,
          },
        ],
        shipmentSnapshot: {
          requestId: "req_prev_0032",
          trackingNumber: "NL20260032-1",
          serviceType: ar ? "تخليص ونقل داخلي" : "Customs & Trucking",
          origin: ar ? "ميناء دمياط" : "Damietta Port",
          destination: ar ? "العاشر من رمضان" : "10th of Ramadan",
        },
      },
    ],
    payments: [
      {
        _id: "pay_prev_01",
        invoiceId: "inv_prev_0041",
        invoiceNumber: "NL20260041-INV-1",
        amount: 15000,
        currency: "EGP",
        paymentMethod: "bank_transfer",
        paymentDate: "2026-12-22T12:30:00.000Z",
        referenceNumber: "CIB-WT-982144",
      },
      {
        _id: "pay_prev_02",
        invoiceId: "inv_prev_0029",
        invoiceNumber: "NL20260029-INV-1",
        amount: 18200,
        currency: "EGP",
        paymentMethod: "bank_transfer",
        paymentDate: "2026-11-19T16:10:00.000Z",
        referenceNumber: "CIB-WT-871009",
      },
    ],
  }
  return parsePortalFinancialsResponse(raw)
}
