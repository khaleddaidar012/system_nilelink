export interface CountryDialOption {
  code: string // ISO2
  dial: string
  ar: string
  en: string
}

export const COUNTRY_DIAL_OPTIONS: readonly CountryDialOption[] = [
  { code: "EG", dial: "+20", ar: "مصر", en: "Egypt" },
  { code: "SA", dial: "+966", ar: "السعودية", en: "Saudi Arabia" },
  { code: "AE", dial: "+971", ar: "الإمارات", en: "UAE" },
  { code: "KW", dial: "+965", ar: "الكويت", en: "Kuwait" },
  { code: "QA", dial: "+974", ar: "قطر", en: "Qatar" },
  { code: "BH", dial: "+973", ar: "البحرين", en: "Bahrain" },
  { code: "OM", dial: "+968", ar: "عُمان", en: "Oman" },
  { code: "JO", dial: "+962", ar: "الأردن", en: "Jordan" },
  { code: "LB", dial: "+961", ar: "لبنان", en: "Lebanon" },
  { code: "LY", dial: "+218", ar: "ليبيا", en: "Libya" },
  { code: "SD", dial: "+249", ar: "السودان", en: "Sudan" },
  { code: "IQ", dial: "+964", ar: "العراق", en: "Iraq" },
  { code: "MA", dial: "+212", ar: "المغرب", en: "Morocco" },
  { code: "TN", dial: "+216", ar: "تونس", en: "Tunisia" },
  { code: "DZ", dial: "+213", ar: "الجزائر", en: "Algeria" },
  { code: "TR", dial: "+90", ar: "تركيا", en: "Turkey" },
  { code: "CN", dial: "+86", ar: "الصين", en: "China" },
  { code: "IN", dial: "+91", ar: "الهند", en: "India" },
  { code: "GB", dial: "+44", ar: "المملكة المتحدة", en: "United Kingdom" },
  { code: "US", dial: "+1", ar: "الولايات المتحدة", en: "United States" },
  { code: "DE", dial: "+49", ar: "ألمانيا", en: "Germany" },
  { code: "FR", dial: "+33", ar: "فرنسا", en: "France" },
  { code: "IT", dial: "+39", ar: "إيطاليا", en: "Italy" },
  { code: "ES", dial: "+34", ar: "إسبانيا", en: "Spain" },
  { code: "NL", dial: "+31", ar: "هولندا", en: "Netherlands" },
  { code: "GR", dial: "+30", ar: "اليونان", en: "Greece" },
]

const TZ_TO_DIAL: Record<string, string> = {
  "Africa/Cairo": "+20",
  "Asia/Riyadh": "+966",
  "Asia/Dubai": "+971",
  "Asia/Kuwait": "+965",
  "Asia/Qatar": "+974",
  "Asia/Bahrain": "+973",
  "Asia/Muscat": "+968",
  "Asia/Amman": "+962",
  "Asia/Beirut": "+961",
  "Africa/Tripoli": "+218",
  "Africa/Khartoum": "+249",
  "Asia/Baghdad": "+964",
  "Africa/Casablanca": "+212",
  "Africa/Tunis": "+216",
  "Africa/Algiers": "+213",
  "Europe/Istanbul": "+90",
  "Asia/Shanghai": "+86",
  "Asia/Kolkata": "+91",
  "Europe/London": "+44",
  "America/New_York": "+1",
  "America/Chicago": "+1",
  "America/Los_Angeles": "+1",
  "Europe/Berlin": "+49",
  "Europe/Paris": "+33",
  "Europe/Rome": "+39",
  "Europe/Madrid": "+34",
  "Europe/Amsterdam": "+31",
  "Europe/Athens": "+30",
}

export function detectDefaultDialCode(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
    if (tz && TZ_TO_DIAL[tz]) return TZ_TO_DIAL[tz]
  } catch {
    // Ignore Intl errors
  }
  return "+20"
}

export function combineDialAndPhone(dialCode: string, rawPhone: string): string {
  const normalized = rawPhone
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .trim()
  if (!normalized) return ""
  if (normalized.startsWith("+")) return normalized
  if (normalized.startsWith("00")) return `+${normalized.slice(2)}`
  const dialDigits = dialCode.replace(/\D/g, "")
  const digitsOnly = normalized.replace(/\D/g, "")
  if (digitsOnly.startsWith(dialDigits) && digitsOnly.length >= dialDigits.length + 7) {
    return `+${digitsOnly}`
  }
  const strippedLeadingZero = digitsOnly.replace(/^0+/, "")
  return `${dialCode}${strippedLeadingZero}`
}
