import PDFDocument from "pdfkit"
import type { IInvoice, FinancialDocumentType } from "@/lib/models/Invoice"
import { getDocumentTypeMeta } from "@/lib/services/document-type-helper"
import { getPdfAssets } from "./pdf-assets"
import type { PdfAssets } from "./pdf-assets"
import { shapeArabicText } from "naqqash"
import { PRINT_BRAND_NAME } from "../print/brand"

/**
 * Handles Arabic cursive text shaping and visual right-to-left layout
 * so it renders natively inside PDFKit.
 */
function formatTextForPdf(text: string | null | undefined): { text: string; isRtl: boolean } {
  if (!text || typeof text !== "string") {
    return { text: text || "", isRtl: false }
  }
  const hasArabic = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(text)
  if (!hasArabic) {
    return { text, isRtl: false }
  }

  try {
    // 1. Contextually shape Arabic characters into cursive joined glyphs
    const shaped = shapeArabicText(text)
    // 2. Reverse word order so sentences flow RTL across the page in LTR PDF engines
    const tokens = shaped.split(" ")
    return { text: tokens.reverse().join(" "), isRtl: true }
  } catch (err) {
    console.error("Arabic text shaping failed:", err)
    return { text, isRtl: false }
  }
}

/**
 * Generates an official A4 commercial invoice / statement / tax invoice PDF buffer using pure vector PDF commands.
 * Fully supports dynamic document titles in Arabic (RTL) & English, with zero overlap and high-res brand styling.
 */
export async function generateInvoicePdfBuffer(
  invoice: IInvoice,
  overrideType?: FinancialDocumentType,
  suppliedAssets?: PdfAssets,
  locale: "ar" | "en" = "en"
): Promise<Buffer> {
  const assets = suppliedAssets ?? await getPdfAssets("nilelink")
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 40, font: assets.regular as unknown as string })
    const buffers: Buffer[] = []

    doc.on("data", buffers.push.bind(buffers))
    doc.on("end", () => resolve(Buffer.concat(buffers)))
    doc.on("error", reject)

    doc.registerFont("AppFont", assets.regular)
    doc.registerFont("AppFontBold", assets.bold)

    doc.rect(40, 30, 515, 4).fill("#A4492A")

    if (assets.logo) {
      doc.image(assets.logo, 40, 43, { fit: [185, 45] })
    } else {
      doc.font("AppFontBold").fontSize(16).fillColor("#161616").text(PRINT_BRAND_NAME, 40, 48, { lineBreak: false })
    }

    // Header Right: Title & Invoice Meta
    const activeDocType = overrideType || invoice.documentType || "statement"
    const docMeta = getDocumentTypeMeta(activeDocType)

    const metadata = { align: "right", width: 245, lineGap: 2 } as const
    const formatDate = (date: IInvoice["issueDate"] | undefined) => date
      ? new Date(date).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })
      : "—"
    doc.font("AppFontBold").fontSize(14).fillColor("#161616")
      .text(formatTextForPdf(locale === "ar" ? docMeta.titleAr : docMeta.titleEn).text, 310, 42, metadata)
    doc.font("AppFont").fontSize(9).fillColor("#5F574F")
    doc.text(`Doc No: ${invoice.invoiceNumber}`, 310, doc.y, metadata)
    doc.text(`Issue Date: ${formatDate(invoice.issueDate)}`, 310, doc.y, metadata)
    doc.text(`Due Date: ${formatDate(invoice.dueDate)}`, 310, doc.y, metadata)
    doc
      .font("AppFontBold")
      .fontSize(9)
      .fillColor(invoice.status === "draft" ? "#92400e" : invoice.status === "paid" ? "#16a34a" : "#161616")
      .text(invoice.status === "draft"
        ? formatTextForPdf(locale === "ar" ? "مسودة — غير معتمدة" : "DRAFT — NOT APPROVED").text
        : `Status: ${invoice.status.toUpperCase()}`, 310, doc.y, metadata)
    if (invoice.referenceNumber && invoice.referenceNumber !== invoice.invoiceNumber) {
      doc.font("AppFont").fillColor("#5F574F").text(`Reference: ${invoice.referenceNumber}`, 310, doc.y, metadata)
    }
    const metadataBottom = doc.y

    // Issuer Info (Positioned safely below the logo with ample spacing)
    const issuer = invoice.issuerSnapshot || {
      legalName: "Nile Link Logistics S.A.E",
      address: "Entrance to Al-Ananiyah Road, opposite the Ice Factory\nDamietta, Egypt",
      phone: "01000018549",
      email: "info@nilelinklogistics.com",
    }

    const issuerColumn = { width: 240, lineGap: 2 }
    const issuerName = formatTextForPdf(issuer.legalName)
    doc.font("AppFontBold").fontSize(9.5).fillColor("#161616")
      .text(issuerName.text, 40, 96, { ...issuerColumn, align: issuerName.isRtl ? "right" : "left" })
    doc.font("AppFont").fontSize(8).fillColor("#5F574F")
    for (const line of (issuer.address || "").split(/\r?\n/)) {
      const address = formatTextForPdf(line)
      if (address.text) doc.text(address.text, 40, doc.y, { ...issuerColumn, align: address.isRtl ? "right" : "left" })
    }
    doc.text(`Email: ${issuer.email} | Phone: ${issuer.phone}`, 40, doc.y, issuerColumn)

    // Divider Line
    const dividerY = Math.max(154, doc.y + 12, metadataBottom + 12)
    const headerOffset = dividerY - 154
    doc.strokeColor("#D6CEC1").lineWidth(1).moveTo(40, dividerY).lineTo(555, dividerY).stroke()

    // 2. Billed To & Shipment Information
    const customer = invoice.customerSnapshot || (invoice as any).customerId || {}
    const shipment = invoice.shipmentSnapshot || (invoice as any).relatedRequestId || null

    const customerNameFormatted = formatTextForPdf(customer.companyName || "N/A")
    const customerAddressFormatted = formatTextForPdf(customer.address || "Egypt")

    doc.font("AppFontBold").fontSize(10).fillColor("#161616").text("BILLED TO:", 40, 166 + headerOffset)
    doc.font("AppFontBold").fontSize(9.5).fillColor("#161616").text(customerNameFormatted.text, 40, doc.y + 2, {
      width: 250,
      align: customerNameFormatted.isRtl ? "right" : "left",
    })
    doc.font("AppFont").fontSize(8.5).fillColor("#5F574F").text(customerAddressFormatted.text, 40, doc.y + 2, {
      width: 250,
      align: customerAddressFormatted.isRtl ? "right" : "left",
    })
    doc.text(`Tax ID / CR: ${customer.taxCardNumber || customer.commercialRegisterNumber || "N/A"}`, 40, doc.y + 2, { width: 250 })
    doc.text(`Contact: ${customer.contactEmail || "N/A"} | ${customer.contactPhone || ""}`, 40, doc.y + 2, { width: 250 })
    const customerBottom = doc.y

    if (shipment) {
      const shipmentColumn = { width: 235, lineGap: 2 }
      doc.font("AppFontBold").fontSize(10).fillColor("#161616").text("SHIPMENT & COMPLIANCE:", 320, 166 + headerOffset, shipmentColumn)
      doc.font("AppFont").fontSize(9).fillColor("#5F574F").text(`Tracking Ref: ${shipment.trackingNumber || "N/A"}`, 320, doc.y, shipmentColumn)
      doc.text(`Service: ${shipment.serviceType || "Freight Logistics"}`, 320, doc.y, shipmentColumn)
      if (shipment.complianceNumber) {
        doc.text(`ACID / UCR: ${shipment.complianceNumber}`, 320, doc.y, shipmentColumn)
      }
      if (shipment.origin || shipment.destination) {
        doc.text(`Route: ${shipment.origin || "-"} -> ${shipment.destination || "-"}`, 320, doc.y, shipmentColumn)
      }
    }

    // 3. Line Items Table Header
    let tableTop = Math.max(246 + headerOffset, customerBottom + 14, doc.y + 14)
    if (tableTop > 690) {
      doc.addPage()
      tableTop = 50
    }
    doc.rect(40, tableTop, 515, 22).fill("#E5DFD3")
    doc.font("AppFontBold").fillColor("#161616").fontSize(8.5).text("DESCRIPTION", 50, tableTop + 6)
    if (!invoice.groups?.length) {
      doc.text("QTY", 320, tableTop + 6, { width: 40, align: "center" })
      doc.text("UNIT PRICE", 370, tableTop + 6, { width: 85, align: "right" })
    }
    doc.text("AMOUNT", 465, tableTop + 6, { width: 80, align: "right" })

    // Line items rows
    let currentY = tableTop + 24
    const ensureSpace = (height: number) => {
      if (currentY + height > 750) { doc.addPage(); currentY = 50 }
    }
    if (invoice.groups?.length) {
      const names = { shipping: "الشحن / Shipping", transportation: "النقل / Transportation", customs: "التخليص الجمركي / Customs clearance" }
      const row = (description: string, value?: string, bold = false) => {
        const formatted = formatTextForPdf(description)
        doc.font(bold ? "AppFontBold" : "AppFont").fontSize(9)
        const height = Math.max(26, doc.heightOfString(formatted.text, { width: 350 }) + 12)
        ensureSpace(height)
        if (bold) doc.rect(40, currentY, 515, height).fill("#F2EEE6")
        doc.fillColor("#38332F").text(formatted.text, 50, currentY + 6, { width: 350, align: formatted.isRtl ? "right" : "left" })
        if (value !== undefined) doc.text(`${Number(value).toLocaleString("en-US", { minimumFractionDigits: 2 })} ${invoice.currency}`, 410, currentY + 6, { width: 135, align: "right" })
        currentY += height
      }
      for (const group of invoice.groups) {
        ensureSpace(80)
        row(names[group.stage], undefined, true)
        for (const item of group.items) { row(item.description, item.amount); item.tiers?.forEach(tier=>row(`  ${tier.label}: ${tier.quantity} x ${tier.unitPrice} ${tier.currency}`,tier.subtotal)) }
        row(`إجمالي / Subtotal — ${names[group.stage]}`, group.total, true)
      }
    } else {
    const items = invoice.items || []
    items.forEach((item, index) => {
      ensureSpace(24)
      if (index % 2 === 1) {
        doc.rect(40, currentY - 2, 515, 20).fill("#F7F5F0")
      }
      const descFormatted = formatTextForPdf(item.description)
      doc.font("AppFont").fillColor("#38332F").fontSize(8.5)
      doc.text(descFormatted.text, 50, currentY + 3, {
        width: 260,
        align: descFormatted.isRtl ? "right" : "left",
      })
      doc.text(String(item.quantity), 320, currentY + 3, { width: 40, align: "center" })
      doc.text(Number(item.unitPrice).toLocaleString("en-US", { minimumFractionDigits: 2 }), 370, currentY + 3, {
        width: 85,
        align: "right",
      })
      doc.text(Number(item.total).toLocaleString("en-US", { minimumFractionDigits: 2 }), 465, currentY + 3, {
        width: 80,
        align: "right",
      })
      currentY += 20
    })
    }

    // Divider
    ensureSpace(160)
    currentY += 8
    doc.strokeColor("#D6CEC1").lineWidth(1).moveTo(40, currentY).lineTo(555, currentY).stroke()
    currentY += 12

    // 4. Financial Totals & Bank Routing
    const totalsStartY = currentY

    // Right Column: Financial Totals
    doc.font("AppFont").fontSize(8.5).fillColor("#5F574F").text("Subtotal:", 370, currentY, { width: 85, align: "right" })
    doc
      .fillColor("#161616")
      .text(`${Number(invoice.subtotal).toLocaleString("en-US", { minimumFractionDigits: 2 })} ${invoice.currency}`, 465, currentY, {
        width: 80,
        align: "right",
      })
    currentY += 16

    if (invoice.additionalCharges > 0) {
      doc.fillColor("#5F574F").text("Additional Surcharges:", 330, currentY, { width: 125, align: "right" })
      doc
        .fillColor("#161616")
        .text(
          `${Number(invoice.additionalCharges).toLocaleString("en-US", { minimumFractionDigits: 2 })} ${invoice.currency}`,
          465,
          currentY,
          { width: 80, align: "right" }
        )
      currentY += 16
    }

    if (invoice.discount > 0) {
      doc.fillColor("#5F574F").text("Discount Applied:", 370, currentY, { width: 85, align: "right" })
      doc
        .fillColor("#16a34a")
        .text(`-${Number(invoice.discount).toLocaleString("en-US", { minimumFractionDigits: 2 })} ${invoice.currency}`, 465, currentY, {
          width: 80,
          align: "right",
        })
      currentY += 16
    }

    doc.fillColor("#5F574F").text(`VAT (${invoice.taxRate ?? 14}%):`, 370, currentY, { width: 85, align: "right" })
    doc
      .fillColor("#161616")
      .text(`${Number(invoice.tax).toLocaleString("en-US", { minimumFractionDigits: 2 })} ${invoice.currency}`, 465, currentY, {
        width: 80,
        align: "right",
      })
    currentY += 20

    // Grand Total Box
    doc.rect(340, currentY - 2, 215, 26).fill("#A4492A")
    doc.font("AppFontBold").fillColor("#ffffff").fontSize(10).text("TOTAL DUE:", 350, currentY + 6)
    doc.text(
      `${Number(invoice.totalAmount).toLocaleString("en-US", { minimumFractionDigits: 2 })} ${invoice.currency}`,
      440,
      currentY + 6,
      { width: 105, align: "right" }
    )

    // Left Column: Bank Payment Remittance
    doc.font("AppFontBold").fillColor("#161616").fontSize(9.5).text("BANK REMITTANCE DETAILS", 40, totalsStartY)
    doc.font("AppFont").fillColor("#5F574F").fontSize(8)
    doc.text(`Bank Name: Commercial International Bank (CIB)`, 40, totalsStartY + 14)
    doc.text(`Beneficiary: Nile Link Logistics S.A.E`, 40, totalsStartY + 26)
    doc.text(`IBAN: EG3800100000000001234567890`, 40, totalsStartY + 38)
    doc.text(`SWIFT / BIC: CIBEEGCX`, 40, totalsStartY + 50)
    doc.text(`Currency: ${invoice.currency}`, 40, totalsStartY + 62)

    // 5. Notes & Footer
    currentY += 45
    if (invoice.notes) {
      const notesFormatted = formatTextForPdf(invoice.notes)
      doc.font("AppFontBold").fillColor("#161616").fontSize(8.5).text("REMARKS & PAYMENT INSTRUCTIONS:", 40, currentY)
      doc.font("AppFont").fillColor("#5F574F").fontSize(8).text(notesFormatted.text, 40, currentY + 12, {
        width: 515,
        align: notesFormatted.isRtl ? "right" : "left",
      })
      currentY += 30
    }

    // Footer signature notice
    doc.strokeColor("#F2EEE6").lineWidth(1).moveTo(40, 780).lineTo(555, 780).stroke()
    const footerNotice =
      invoice.status === "draft"
        ? (locale === "ar" ? "مسودة للاستخدام الداخلي" : "Draft for internal use")
        : activeDocType === "tax_invoice"
        ? "Nile Link Logistics S.A.E • Official Approved Tax Invoice issued under Egyptian VAT Regulations • Registered in Egypt"
        : activeDocType === "statement"
          ? "Nile Link Logistics S.A.E • Computer-generated Customer Account Statement • Registered in Egypt"
          : "Nile Link Logistics S.A.E • Registered in Egypt • This commercial invoice is computer-generated and legally valid."
    const shapedFooter = formatTextForPdf(footerNotice)
    doc
      .font("AppFont")
      .fillColor("#625B55")
      .fontSize(7.5)
      .text(
        shapedFooter.text,
        40,
        788,
        { align: "center", width: 515 }
      )

    doc.end()
  })
}
