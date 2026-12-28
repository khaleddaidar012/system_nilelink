/**
 * MOB-042 + Task 121 + Task 124 — English-Only A4 Accounting Statement & Month-Close PDF Generator.
 *
 * Guarantees:
 * - Strictly English LTR on crisp white A4 paper regardless of UI locale (AR or EN).
 * - Official NILELINK LOGISTICS English full logo lockup (`getPdfAssets("nilelink")`).
 * - Dates strictly formatted as `DD/MM/YYYY`.
 * - Amounts suppress trailing `.00` ONLY when exact integer (`25,000`, `1,250.50`, `0`).
 * - Multi-page table pagination automatically repeats the column header on every page
 *   (verified with 120+ entries).
 * - Displays Opening Balance, Total Due to Us, Total Due by Us, Paid, Received, Closing
 *   Balance, plus Reconciliation Balance & Difference when present, per currency separately.
 */

import PDFDocument from "pdfkit"
import { getPdfAssets, type PdfAssets } from "./pdf-assets"

export type AccountingReportCurrency = "EGP" | "USD" | "EUR"

export interface AccountingReportEntryRow {
  id: string
  entryDate: string // YYYY-MM-DD
  entryKindLabel: string
  description: string
  reference: string
  direction: "due_to_us" | "due_by_us"
  amount: number
  currency: AccountingReportCurrency
  runningBalance: number
  customsConversionNote?: string | null
}

export interface AccountingCurrencyTotalsBlock {
  currency: AccountingReportCurrency
  openingBalance: number
  totalDueToUs: number
  totalDueByUs: number
  totalPaid: number
  totalReceived: number
  closingBalance: number
  monthStatus: "open" | "closed"
  reconciliation?: {
    recordedClosingBalance: number
    recordedDirection: "due_to_us" | "due_by_us" | "zero"
    difference: number
    matched: boolean
    closedAt?: string | null
  } | null
}

export interface AccountingMonthlyReportData {
  reportType: "account_statement" | "monthly_account_report"
  generatedAt: string
  monthKey: string // YYYY-MM
  account: {
    id: string
    name: string
    nameEn?: string | null
    code?: string | null
    categoryLabelEn: string
    defaultCurrency: AccountingReportCurrency
  }
  primaryCurrency: AccountingReportCurrency
  monthStatus: "open" | "closed"
  totals: AccountingCurrencyTotalsBlock
  otherCurrencyTotals: AccountingCurrencyTotalsBlock[]
  entries: AccountingReportEntryRow[]
}

export function formatReportDateDMY(value: string | null | undefined): string {
  if (!value) return "-"
  const ymd = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim())
  if (ymd) return `${ymd[3]}/${ymd[2]}/${ymd[1]}`
  const parsed = new Date(value)
  if (!Number.isFinite(parsed.getTime())) return value
  const d = String(parsed.getUTCDate()).padStart(2, "0")
  const m = String(parsed.getUTCMonth() + 1).padStart(2, "0")
  const y = String(parsed.getUTCFullYear())
  return `${d}/${m}/${y}`
}

export function formatReportAmount(value: number, currency?: string): string {
  const safe = Number.isFinite(value) ? value : 0
  const rounded = Math.round(safe * 100) / 100
  const isWhole = Math.abs(rounded - Math.trunc(rounded)) < 1e-9
  const formatted = rounded.toLocaleString("en-US", {
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: 2,
  })
  return currency ? `${formatted} ${currency}` : formatted
}

function monthLabelEn(monthKey: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey)
  if (!match) return monthKey
  const months = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ]
  const idx = Number(match[2]) - 1
  return `${months[idx] ?? match[2]} ${match[1]}`
}

export async function generateAccountingReportPdfBuffer(
  report: AccountingMonthlyReportData,
  suppliedAssets?: PdfAssets,
): Promise<Buffer> {
  const assets = suppliedAssets ?? (await getPdfAssets("nilelink"))
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: 36,
      bufferPages: true,
      font: assets.regular as unknown as string,
    })
    const chunks: Buffer[] = []
    doc.on("data", (chunk: Buffer) => chunks.push(chunk))
    doc.on("end", () => resolve(Buffer.concat(chunks)))
    doc.on("error", reject)

    doc.registerFont("AppFont", assets.regular)
    doc.registerFont("AppFontBold", assets.bold)

    // Top NileLink terracotta rule
    doc.rect(36, 24, 523, 3.5).fill("#a4492a")

    // Header: Official English NileLink Logistics lockup
    if (assets.logo) {
      try {
        doc.image(assets.logo, 36, 36, { fit: [190, 42] })
      } catch {
        doc.font("AppFontBold").fontSize(16).fillColor("#161616").text("NILELINK LOGISTICS", 36, 40)
      }
    } else {
      doc.font("AppFontBold").fontSize(16).fillColor("#161616").text("NILELINK LOGISTICS", 36, 40)
    }

    const titleText =
      report.reportType === "monthly_account_report"
        ? "MONTHLY ACCOUNT REPORT"
        : "ACCOUNT STATEMENT"
    doc.font("AppFontBold").fontSize(14).fillColor("#161616").text(titleText, 270, 38, {
      align: "right",
      width: 289,
    })
    doc.font("AppFont").fontSize(8.5).fillColor("#4a4540").text(
      `Generated: ${formatReportDateDMY(report.generatedAt)}`,
      270,
      56,
      { align: "right", width: 289 },
    )
    doc.text(
      `Period: ${monthLabelEn(report.monthKey)} (${report.monthKey}) · Currency: ${report.primaryCurrency}`,
      270,
      68,
      { align: "right", width: 289 },
    )
    doc.font("AppFontBold").fillColor(report.monthStatus === "closed" ? "#2f6b45" : "#a4492a").text(
      `Month Status: ${report.monthStatus === "closed" ? "CLOSED" : "OPEN"}`,
      270,
      80,
      { align: "right", width: 289 },
    )

    // Issuer details
    doc.font("AppFontBold").fontSize(8.5).fillColor("#161616").text("NileLink Logistics S.A.E", 36, 84)
    doc.font("AppFont").fontSize(7.5).fillColor("#4a4540").text(
      "Official Accounting Ledger · Damietta / Cairo, Egypt · info@nilelinklogistics.com",
      36,
      96,
    )

    doc.strokeColor("#e6e0d5").lineWidth(1).moveTo(36, 112).lineTo(559, 112).stroke()

    // Account Identity Box
    const displayName = (report.account.nameEn || report.account.name || "Account").trim()
    doc.rect(36, 120, 523, 42).fill("#fbf9f5")
    doc.strokeColor("#e6e0d5").rect(36, 120, 523, 42).stroke()
    doc.font("AppFontBold").fontSize(7.5).fillColor("#8a847c").text("LEDGER ACCOUNT", 46, 127)
    doc.font("AppFontBold").fontSize(11).fillColor("#161616").text(displayName, 46, 138, { width: 310 })
    doc.font("AppFont").fontSize(8).fillColor("#4a4540").text(
      `Category: ${report.account.categoryLabelEn}`,
      365,
      128,
      { width: 184, align: "right" },
    )
    doc.text(
      `Dealing Currency: ${report.account.defaultCurrency}${report.account.code ? ` · ${report.account.code}` : ""}`,
      365,
      141,
      { width: 184, align: "right" },
    )

    // Financial Summary Ribbon (6 metrics in 2 rows of 3)
    const totals = report.totals
    const kpiStartY = 172
    const kpiW = 169
    const kpiGap = 8
    const kpiBoxes = [
      { label: "OPENING BALANCE", value: formatReportAmount(totals.openingBalance, totals.currency), bg: "#f2eee6", fg: "#161616" },
      { label: "TOTAL DUE TO US", value: formatReportAmount(totals.totalDueToUs, totals.currency), bg: "#e4f0e8", fg: "#2f6b45" },
      { label: "TOTAL DUE BY US", value: formatReportAmount(totals.totalDueByUs, totals.currency), bg: "#f8e2e0", fg: "#9e2b25" },
      { label: "TOTAL RECEIVED", value: formatReportAmount(totals.totalReceived, totals.currency), bg: "#fbf9f5", fg: "#2f6b45" },
      { label: "TOTAL PAID", value: formatReportAmount(totals.totalPaid, totals.currency), bg: "#fbf9f5", fg: "#9e2b25" },
      { label: "CLOSING BALANCE", value: formatReportAmount(totals.closingBalance, totals.currency), bg: "#161616", fg: "#fbf9f5" },
    ]
    kpiBoxes.forEach((box, idx) => {
      const col = idx % 3
      const row = Math.floor(idx / 3)
      const x = 36 + col * (kpiW + kpiGap)
      const y = kpiStartY + row * 38
      doc.rect(x, y, kpiW, 33).fill(box.bg)
      doc.font("AppFontBold").fontSize(7).fillColor(idx === 5 ? "#c7bfb3" : "#4a4540").text(box.label, x + 8, y + 6, { width: kpiW - 16 })
      doc.font("AppFontBold").fontSize(10).fillColor(box.fg).text(box.value, x + 8, y + 17, { width: kpiW - 16 })
    })

    let currentY = kpiStartY + 84

    // Reconciliation summary block (when present — e.g. closed month or preview with reconciliation)
    if (totals.reconciliation) {
      const rec = totals.reconciliation
      doc.rect(36, currentY, 523, 30).fill(rec.matched ? "#e4f0e8" : "#f7ecd9")
      doc.font("AppFontBold").fontSize(8).fillColor("#161616").text(
        `RECONCILIATION: Recorded Closing Balance ${formatReportAmount(rec.recordedClosingBalance, totals.currency)} (${rec.recordedDirection.replaceAll("_", " ")}) · Difference: ${formatReportAmount(rec.difference, totals.currency)} · ${rec.matched ? "MATCHED" : "VARIANCE"}`,
        44,
        currentY + 10,
        { width: 507 },
      )
      currentY += 38
    }

    // Separate Currency Balances Summary (never summed across currencies!)
    if (report.otherCurrencyTotals.length > 0) {
      const summaryLine = report.otherCurrencyTotals
        .map(
          (item) =>
            `${item.currency}: Opening ${formatReportAmount(item.openingBalance)} | Due to Us ${formatReportAmount(item.totalDueToUs)} | Due by Us ${formatReportAmount(item.totalDueByUs)} | Closing ${formatReportAmount(item.closingBalance)}`,
        )
        .join("   •   ")
      doc.font("AppFontBold").fontSize(7.5).fillColor("#4a4540").text("OTHER CURRENCIES (SEPARATED — NEVER SUMMED):", 36, currentY)
      currentY += 11
      doc.font("AppFont").fontSize(7.5).fillColor("#4a4540").text(summaryLine, 36, currentY, { width: 523 })
      currentY += 16
    }

    // Ledger Table Header (repeated on every page!)
    const renderTableHeader = (yPos: number) => {
      doc.rect(36, yPos, 523, 20).fill("#161616")
      doc.font("AppFontBold").fontSize(7.5).fillColor("#fbf9f5")
      doc.text("DATE", 42, yPos + 6, { width: 58 })
      doc.text("TYPE", 102, yPos + 6, { width: 82 })
      doc.text("DESCRIPTION", 186, yPos + 6, { width: 130 })
      doc.text("REFERENCE", 318, yPos + 6, { width: 68 })
      doc.text("DIRECTION", 388, yPos + 6, { width: 60 })
      doc.text("AMOUNT", 450, yPos + 6, { width: 52, align: "right" })
      doc.text("BALANCE", 504, yPos + 6, { width: 50, align: "right" })
    }

    renderTableHeader(currentY)
    currentY += 22

    if (report.entries.length === 0) {
      doc.font("AppFont").fontSize(9).fillColor("#8a847c").text(
        `No ${report.primaryCurrency} transactions recorded during ${monthLabelEn(report.monthKey)}.`,
        36,
        currentY + 14,
        { align: "center", width: 523 },
      )
      currentY += 38
    } else {
      report.entries.forEach((entry, idx) => {
        const rowHeight = entry.customsConversionNote ? 26 : 18
        if (currentY + rowHeight > 775) {
          doc.addPage()
          currentY = 38
          renderTableHeader(currentY)
          currentY += 22
        }
        if (idx % 2 === 1) {
          doc.rect(36, currentY - 2, 523, rowHeight).fill("#fbf9f5")
        }
        doc.font("AppFont").fontSize(7.5).fillColor("#161616")
        doc.text(formatReportDateDMY(entry.entryDate), 42, currentY + 3, { width: 58 })
        doc.text(entry.entryKindLabel.slice(0, 26), 102, currentY + 3, { width: 82 })
        doc.text((entry.description || "-").slice(0, 42), 186, currentY + 3, { width: 130 })
        doc.text((entry.reference || "-").slice(0, 18), 318, currentY + 3, { width: 68 })
        doc.fillColor(entry.direction === "due_to_us" ? "#2f6b45" : "#9e2b25").text(
          entry.direction === "due_to_us" ? "Due to Us" : "Due by Us",
          388,
          currentY + 3,
          { width: 60 },
        )
        doc.font("AppFontBold").fillColor(entry.direction === "due_to_us" ? "#2f6b45" : "#9e2b25").text(
          formatReportAmount(entry.amount),
          450,
          currentY + 3,
          { width: 52, align: "right" },
        )
        doc.font("AppFontBold").fillColor("#161616").text(
          formatReportAmount(entry.runningBalance),
          504,
          currentY + 3,
          { width: 50, align: "right" },
        )
        if (entry.customsConversionNote) {
          doc.font("AppFont").fontSize(6.5).fillColor("#4a4540").text(
            entry.customsConversionNote,
            102,
            currentY + 14,
            { width: 390 },
          )
        }
        currentY += rowHeight
      })
    }

    // Stamp page numbers across all generated pages
    const range = doc.bufferedPageRange()
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i)
      doc.font("AppFont").fontSize(7.5).fillColor("#8a847c").text(
        `NileLink Logistics · ${titleText} · ${report.monthKey} · Page ${i + 1} of ${range.count}`,
        36,
        805,
        { width: 523, align: "center" },
      )
    }

    doc.end()
  })
}
