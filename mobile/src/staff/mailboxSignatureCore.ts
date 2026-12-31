/**
 * MOB-054 — Professional NileLink Email Signature & Employee Personal Details Core.
 *
 * Pure TypeScript domain module (zero React Native dependency -> fast deterministic tests):
 * - Mirrors website `v1.0` (`lib/email/templates/company-signature.ts` + `PersonalDetails.tsx`
 *   + `lib/mailbox/handler.ts` `personal` schema) verbatim:
 *   - ALWAYS uses the English Light template (`background-color: #ffffff`, `color: #161616`,
 *     `lang="en"`, `dir="ltr"`) in BOTH Light Mode and Dark Mode!
 *   - Official NileLink English light lockup logo (`print-lockup-en.png`) + service & promise.
 *   - When employee personal details are active: displays employee name & job title,
 *     and STRICTLY HIDES BOTH company numbers (`+20 100 001 8549` & `+2 057 2222008`).
 *   - WhatsApp row is ALWAYS a company-domain link (`https://nilelinklogistics.com/api/mail-chat...`)
 *     labeled `"WhatsApp"` with ZERO raw phone number visible in the signature.
 *   - Contact rows show official icons (WhatsApp, Phone/Landline, Email, Website) with NO text
 *     prefixes ("Email:", "Website:", "Landline:") and NO duplicates.
 *   - Discloses honestly that the phone number may appear after the recipient opens WhatsApp.
 */

import type { AppLocale } from "../i18n/translations"
import type { MailboxPersonalDetails } from "./mailboxCore"
import { escapeHtmlText } from "./mailboxEmailRenderCore"
import {
  SIGNATURE_ICON_DATA_URIS,
  SIGNATURE_PRINT_LOCKUP_EN_DATA_URI,
} from "./mailboxSignatureAssets"

export const COMPANY_WEBSITE_URL = "https://nilelinklogistics.com"
export const COMPANY_EMAIL_ADDRESS = "info@nilelinklogistics.com"
export const COMPANY_WHATSAPP_NUMBER = "+20 100 001 8549"
export const COMPANY_LANDLINE_NUMBER = "+2 057 2222008"
export const COMPANY_MAIL_CHAT_PATH = "/api/mail-chat"
export const COMPANY_QUOTE_URL_EN = "https://nilelinklogistics.com/en/request-quote"

export const MAILBOX_PERSONAL_NAME_MAX = 80
export const MAILBOX_PERSONAL_TITLE_MAX = 80
export const MAILBOX_PERSONAL_PHONE_MAX = 25

export type SignatureContactIcon = "whatsapp" | "phone" | "email" | "website"

export interface SignatureContactRow {
  icon: SignatureContactIcon
  label: string
  url: string
}

export interface RenderedMailboxSignature {
  html: string
  text: string
  contacts: SignatureContactRow[]
  hidesCompanyNumbers: boolean
  usesEmployeeIdentity: boolean
}

export interface PersonalDetailsInput {
  name: string
  title: string
  phone: string
}

export function validateMailboxPersonalDetails(
  input: PersonalDetailsInput,
):
  | { valid: true; normalized: PersonalDetailsInput }
  | { valid: false; field: "name" | "title" | "phone"; code: string } {
  const name = (input.name || "").trim()
  const title = (input.title || "").trim()
  const phone = (input.phone || "").trim()

  if (!name || name.length > MAILBOX_PERSONAL_NAME_MAX || /[\r\n]/.test(name)) {
    return { valid: false, field: "name", code: "INVALID_NAME" }
  }
  if (title.length > MAILBOX_PERSONAL_TITLE_MAX || /[\r\n]/.test(title)) {
    return { valid: false, field: "title", code: "INVALID_TITLE" }
  }
  if (
    phone.length > MAILBOX_PERSONAL_PHONE_MAX ||
    !/^[+0-9 ()-]*$/.test(phone)
  ) {
    return { valid: false, field: "phone", code: "INVALID_PHONE" }
  }

  return {
    valid: true,
    normalized: { name, title, phone },
  }
}

/**
 * Exact `v1.0` WhatsApp mobile eligibility check (`company-signature.ts` lines 81-84):
 * Egyptian `01xxxxxxxxx` / `201xxxxxxxxx` or international `+...` / `00...` (8-15 digits).
 */
export function isEmployeeWhatsAppMobile(rawPhone: string): boolean {
  const trimmed = (rawPhone || "").trim()
  if (!trimmed) return false
  const digits = trimmed.replace(/\D/g, "")
  if (!digits) return false
  const mobile = /^01\d{9}$/.test(digits)
    ? `20${digits.slice(1)}`
    : digits.replace(/^00/, "")
  return (
    /^201\d{9}$/.test(mobile) ||
    (/^(\+|00)/.test(trimmed) && /^[1-9]\d{7,14}$/.test(mobile))
  )
}

export function getEmployeeWhatsAppDisclosure(locale: AppLocale): string {
  return locale === "ar"
    ? "عند إدخال رقم واتساب، يظهر في التوقيع كرابط من نطاق الشركة (nilelinklogistics.com) دون إظهار الرقم، لكن الرقم قد يظهر للمستلم بعد فتح واتساب."
    : "When a WhatsApp number is saved, the signature shows a company-domain link (nilelinklogistics.com) without displaying the number; the number may still appear after opening WhatsApp."
}

export function getNileLinkMailboxSignature(options: {
  preview?: boolean
  employee?: MailboxPersonalDetails | null
  fallbackEmail?: string | null
} = {}): RenderedMailboxSignature {
  const preview = Boolean(options.preview)
  const employee =
    options.employee && options.employee.name?.trim()
      ? options.employee
      : null

  const websiteUrl = COMPANY_WEBSITE_URL
  const websiteHost = "nilelinklogistics.com"
  const companyName = "NileLink Logistics"
  const service =
    "Sea, air and road freight • Customs clearance • Door-to-door from all Egyptian ports"
  const promise = "Every cost has its own line — before the cargo moves."
  const cta = "Request a quote →"
  const quoteUrl = COMPANY_QUOTE_URL_EN
  const font = "Arial, Helvetica, sans-serif"

  const contacts: SignatureContactRow[] = []

  if (!employee) {
    // Company default signature (no employee details enabled):
    // 1. WhatsApp company-domain link WITHOUT showing raw number
    // 2. Company landline (+2 057 2222008) with phone icon (no "Landline:" prefix)
    // 3. Company email (no "Email:" prefix)
    // 4. Company website (no "Website:" prefix)
    contacts.push({
      icon: "whatsapp",
      label: "WhatsApp",
      url: `${websiteUrl}${COMPANY_MAIL_CHAT_PATH}`,
    })
    contacts.push({
      icon: "phone",
      label: COMPANY_LANDLINE_NUMBER,
      url: "tel:+20572222008",
    })
    contacts.push(
      { icon: "email", label: COMPANY_EMAIL_ADDRESS, url: `mailto:${COMPANY_EMAIL_ADDRESS}` },
      { icon: "website", label: websiteHost, url: websiteUrl },
    )
  } else {
    // Employee personal details active -> STRICTLY HIDE BOTH company numbers!
    const phone = (employee.phone || "").trim()
    const digits = phone.replace(/\D/g, "")
    if (digits) {
      if (isEmployeeWhatsAppMobile(phone)) {
        const query =
          employee.chatQuery && employee.chatQuery.startsWith("?")
            ? employee.chatQuery
            : ""
        contacts.push({
          icon: "whatsapp",
          label: "WhatsApp",
          url: `${websiteUrl}${COMPANY_MAIL_CHAT_PATH}${query}`,
        })
      } else {
        const telHref = `tel:${phone.replace(/[^+0-9]/g, "")}`
        contacts.push({
          icon: "phone",
          label: phone,
          url: telHref,
        })
      }
    }
    const employeeAddr =
      (employee.email && employee.email.trim()) ||
      (options.fallbackEmail && options.fallbackEmail.trim()) ||
      COMPANY_EMAIL_ADDRESS
    contacts.push(
      { icon: "email", label: employeeAddr, url: `mailto:${employeeAddr}` },
      { icon: "website", label: websiteHost, url: websiteUrl },
    )
  }

  const logoSrc = preview
    ? SIGNATURE_PRINT_LOCKUP_EN_DATA_URI
    : `${websiteUrl}/brand/nilelink/logos/print-lockup-en.png`

  const contactRowsHtml = contacts
    .map(({ icon, label, url }, index) => {
      const iconSrc = preview
        ? SIGNATURE_ICON_DATA_URIS[icon]
        : `${websiteUrl}/brand/nilelink/icons/signature-${icon}.png`
      const spacing = index === contacts.length - 1 ? 10 : 4
      return (
        `<tr><td dir="ltr" style="padding:0 0 ${spacing}px;font-size:12px;line-height:19px">` +
        `<a href="${escapeHtmlText(url)}" target="_blank" rel="noopener noreferrer" style="color:#34302D;text-decoration:none">` +
        `<img src="${escapeHtmlText(iconSrc)}" width="16" height="16" alt="" style="display:inline-block;vertical-align:middle;margin-right:6px;border:0">` +
        `<span>${escapeHtmlText(label)}</span>` +
        `</a></td></tr>`
      )
    })
    .join("")

  const identityHtml = employee
    ? `<strong style="font-size:16px;line-height:24px;color:#161616">${escapeHtmlText(employee.name.trim())}</strong><br>` +
      `<span style="font-size:12px;font-weight:normal;color:#A4492A">${
        employee.title?.trim() ? `${escapeHtmlText(employee.title.trim())} &middot; ` : ""
      }${companyName}</span>`
    : companyName

  const imageStyle = `width:220px;max-width:100%;height:auto;border:0;color:inherit;font-family:${font};font-size:16px;font-weight:bold;text-decoration:none`
  const lightLogo = `<img src="${escapeHtmlText(logoSrc)}" width="220" alt="${companyName}" class="nl-signature-logo-light" style="display:block;${imageStyle}">`

  const html =
    `<table role="presentation" data-nilelink-signature="v1" class="nl-mail-signature notranslate" lang="en" dir="ltr" translate="no" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;max-width:600px;border-collapse:collapse;background-color:#ffffff;color:#161616;font-family:${font};direction:ltr;text-align:left">` +
    `<tr><td style="border-top:3px solid #A4492A;padding:14px 0 0">` +
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse">` +
    `<tr><td style="padding:0 0 2px"><a href="${escapeHtmlText(websiteUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;color:#161616;text-decoration:none">${lightLogo}</a></td></tr>` +
    `<tr><td style="padding:6px 0 9px;color:#34302D;font-size:12px;line-height:18px;font-weight:bold">${identityHtml}</td></tr>` +
    `<tr><td style="padding:0 0 7px;color:#5D5751;font-size:12px;line-height:18px">${service}</td></tr>` +
    `<tr><td class="nl-signature-accent" style="padding:0 0 10px;color:#A4492A;font-size:13px;line-height:19px;font-weight:bold">${promise}</td></tr>` +
    `${contactRowsHtml}` +
    `<tr><td style="padding:0 0 12px"><a href="${escapeHtmlText(quoteUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:#A4492A;border:1px solid #A4492A;color:#ffffff;font-size:12px;line-height:16px;font-weight:bold;text-decoration:none;padding:8px 12px">${cta}</a></td></tr>` +
    `<tr><td class="nl-signature-footer" style="border-top:1px solid #E8E3DD;padding-top:8px;color:#77716B;font-size:10px;line-height:15px">EGYPT &rarr; WORLD</td></tr>` +
    `</table></td></tr></table>`

  const text = [
    ...(employee ? [employee.name.trim(), employee.title?.trim() || ""].filter(Boolean) : []),
    companyName,
    service,
    promise,
    ...contacts.map(({ icon, label, url }) =>
      icon === "whatsapp" ? `${label} — ${url}` : label,
    ),
    `${cta}: ${quoteUrl}`,
  ].join("\n")

  return {
    html,
    text,
    contacts,
    hidesCompanyNumbers: Boolean(employee),
    usesEmployeeIdentity: Boolean(employee),
  }
}
