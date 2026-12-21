export type CompanySignatureLocale = "ar" | "en"

export interface CompanyEmailSignature {
  html: string
  text: string
}

export interface CompanyEmailSignatureProfile {
  websiteUrl?: string
  emailAddress?: string
  whatsappUrl?: string
  whatsappLabel?: string
  logoUrlAr?: string
  logoUrlEn?: string
  quoteUrlAr?: string
  quoteUrlEn?: string
}

const SIGNATURE_COPY = {
  ar: {
    companyName: "نايل لينك لوجستكس",
    logoAlt: "نايل لينك لوجستكس",
    service: "شحن بحري وجوي وبري • تخليص جمركي • من الباب للباب من جميع الموانئ المصرية",
    promise: "كل تكلفة في سطر لوحدها — قبل تحرك الشحنة.",
    whatsapp: "واتساب: 0100 001 8549",
    email: "البريد الإلكتروني: info@nilelinklogistics.com",
    website: "الموقع الإلكتروني: nilelinklogistics.com",
    cta: "اطلب عرض سعر",
    quoteUrl: "https://nilelinklogistics.com/ar/request-quote",
    direction: "rtl",
    font: "Tahoma, Arial, sans-serif",
  },
  en: {
    companyName: "NileLink Logistics",
    logoAlt: "NileLink Logistics",
    service: "Sea, air and road freight • Customs clearance • Door-to-door from all Egyptian ports",
    promise: "Every cost has its own line — before the cargo moves.",
    whatsapp: "WhatsApp: 0100 001 8549",
    email: "Email: info@nilelinklogistics.com",
    website: "Website: nilelinklogistics.com",
    cta: "Request a quote →",
    quoteUrl: "https://nilelinklogistics.com/en/request-quote",
    direction: "ltr",
    font: "Arial, Helvetica, sans-serif",
  },
} as const

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, character => HTML_ESCAPES[character])

export function getCompanyEmailSignature(locale: CompanySignatureLocale, profile: CompanyEmailSignatureProfile = {}): CompanyEmailSignature {
  return renderCompanyEmailSignature(locale, profile)
}

export function getMailboxEmailSignature(preview = false): CompanyEmailSignature {
  return renderCompanyEmailSignature("en", {}, preview ? "preview" : "outgoing")
}

function renderCompanyEmailSignature(
  locale: CompanySignatureLocale,
  profile: CompanyEmailSignatureProfile,
  mailbox?: "preview" | "outgoing",
): CompanyEmailSignature {
  const copy = SIGNATURE_COPY[locale]
  const websiteUrl = safeHttpsUrl(profile.websiteUrl) || "https://nilelinklogistics.com"
  const emailAddress = profile.emailAddress && /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(profile.emailAddress) ? profile.emailAddress : "info@nilelinklogistics.com"
  const whatsappUrl = safeHttpsUrl(profile.whatsappUrl) || "https://wa.me/201000018549"
  const whatsappLabel = mailbox ? "WhatsApp: +20 100 001 8549" : profile.whatsappLabel || copy.whatsapp
  const logoOrigin = mailbox === "preview" ? "" : new URL(websiteUrl).origin
  const logoUrl = mailbox ? logoOrigin + "/brand/nilelink/logos/print-lockup-en.png" : safeHttpsUrl(locale === "ar" ? profile.logoUrlAr : profile.logoUrlEn) || `${new URL(websiteUrl).origin}/brand/nilelink/logos/lockup-${locale}-on-light.png`
  const quoteUrl = safeHttpsUrl(locale === "ar" ? profile.quoteUrlAr : profile.quoteUrlEn) || `${new URL(websiteUrl).origin}/${locale}/request-quote`
  const emailLine = copy.email.replace("info@nilelinklogistics.com", emailAddress)
  const websiteLine = copy.website.replace("nilelinklogistics.com", new URL(websiteUrl).host)
  const contacts = [
    { icon: "whatsapp", label: whatsappLabel, url: whatsappUrl },
    { icon: "email", label: emailLine, url: `mailto:${emailAddress}` },
    { icon: "website", label: websiteLine, url: websiteUrl },
  ]
  if (mailbox) {
    contacts.push({ icon: "phone", label: "Landline: +2 057 2222008", url: "tel:+20572222008" })
  }

  const linkAttributes = mailbox ? ' target="_blank" rel="noopener noreferrer"' : ""
  const contactRows = contacts.map(({ icon, label, url }, index) => {
    const image = mailbox
      ? `<img src="${escapeHtml(logoOrigin)}/brand/nilelink/icons/signature-${icon}.png" width="16" height="16" alt="" style="display:inline-block;vertical-align:middle;margin-right:6px;border:0">`
      : ""
    const direction = mailbox ? ' dir="ltr"' : ""
    const spacing = index === contacts.length - 1 ? 10 : 4
    return `<tr><td${direction} style="padding:0 0 ${spacing}px;font-size:12px;line-height:19px"><a href="${escapeHtml(url)}"${linkAttributes} style="color:#34302D;text-decoration:none">${image}<span>${escapeHtml(label)}</span></a></td></tr>`
  }).join("")

  const content = [
    copy.companyName,
    copy.service,
    copy.promise,
    ...contacts.map(({ label }) => label),
    `${copy.cta}: ${quoteUrl}`,
  ].join("\n")

  const imageStyle = `width:250px;max-width:100%;height:auto;border:0;color:inherit;font-family:${copy.font};font-size:16px;font-weight:bold;text-decoration:none`
  const lightLogo = `<img src="${escapeHtml(logoUrl)}" width="250" alt="${escapeHtml(copy.logoAlt)}" class="nl-signature-logo-light" style="display:block;${imageStyle}">`
  const darkLogo = mailbox ? `<img src="${logoOrigin}/brand/nilelink/logos/signature-lockup-en-on-dark.png" width="250" alt="${escapeHtml(copy.logoAlt)}" class="nl-signature-logo-dark" style="display:none;mso-hide:all;${imageStyle}">` : ""
  const darkSelector = mailbox === "preview" ? ".dark .nl-mail-signature" : ".nl-mail-signature"
  const darkRules = `
    ${darkSelector}{background-color:#1e1c1a!important;color:#f2eee6!important}
    ${darkSelector} td,${darkSelector} a{color:#f2eee6!important}
    ${darkSelector} .nl-signature-accent{color:#f0a487!important}
    ${darkSelector} .nl-signature-footer{border-color:#514840!important}
    ${darkSelector} .nl-signature-logo-light{display:none!important}
    ${darkSelector} .nl-signature-logo-dark{display:block!important}
  `
  const themeStyle = mailbox ? `<style>${mailbox === "preview" ? darkRules : `@media (prefers-color-scheme:dark){${darkRules}}`}</style>` : ""
  const mailboxAttributes = mailbox ? ' class="nl-mail-signature notranslate" lang="en" dir="ltr" translate="no"' : ""
  const html = `${themeStyle}<table role="presentation" data-nilelink-signature="v1"${mailboxAttributes} cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;max-width:600px;border-collapse:collapse;background-color:#ffffff;color:#161616;font-family:${copy.font};direction:${copy.direction};text-align:${locale === "ar" ? "right" : "left"}"><tr><td style="border-top:3px solid #A4492A;padding:14px 0 0"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse"><tr><td style="padding:0 0 2px"><a href="${escapeHtml(websiteUrl)}"${linkAttributes} style="display:inline-block;color:#161616;text-decoration:none">${lightLogo}${darkLogo}</a></td></tr><tr><td style="padding:0 0 9px;color:#34302D;font-size:12px;line-height:18px;font-weight:bold">${copy.companyName}</td></tr><tr><td style="padding:0 0 7px;color:#5D5751;font-size:12px;line-height:18px">${copy.service}</td></tr><tr><td class="nl-signature-accent" style="padding:0 0 10px;color:#A4492A;font-size:13px;line-height:19px;font-weight:bold">${copy.promise}</td></tr>${contactRows}<tr><td style="padding:0 0 12px"><a href="${escapeHtml(quoteUrl)}"${linkAttributes} style="display:inline-block;background-color:#A4492A;border:1px solid #A4492A;color:#ffffff;font-size:12px;line-height:16px;font-weight:bold;text-decoration:none;padding:8px 12px">${copy.cta}</a></td></tr><tr><td class="nl-signature-footer" style="border-top:1px solid #E8E3DD;padding-top:8px;color:#77716B;font-size:10px;line-height:15px">EGYPT &rarr; WORLD</td></tr></table></td></tr></table>`

  return { html, text: content }
}

function safeHttpsUrl(value?: string): string | null {
  if (!value) return null
  try {
    const url = new URL(value)
    return url.protocol === "https:" && !url.username && !url.password ? url.toString().replace(/\/$/, "") : null
  } catch { return null }
}
