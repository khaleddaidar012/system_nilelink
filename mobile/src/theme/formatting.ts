/**
 * MOB-003 — Bilingual Formatting & RTL Direction Helpers.
 *
 * Enforces NileLink rules across Arabic (RTL) and English (LTR):
 * - Isolates display labels from raw business values.
 * - Preserves Latin numerals (`0-9`) for all figures, currencies, dates, and codes.
 * - Hides `.00` fractional suffix on whole amounts while keeping non-zero decimals.
 * - Mirrors directional navigation glyphs automatically in RTL.
 */

import type { AppLocale } from "../i18n/translations"

const ARABIC_INDIC_MAP: Record<string, string> = {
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

/** Converts any Arabic-Indic / Persian numerals into Latin digits (`0-9`). */
export function enforceLatinNumerals(input: string): string {
  return input.replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_INDIC_MAP[ch] ?? ch)
}

/** Formats numbers strictly with Latin digits (`en-US` numbering system). */
export function formatLatinNumber(
  value: number,
  options: { minimumFractionDigits?: number; maximumFractionDigits?: number } = {},
): string {
  if (!Number.isFinite(value)) return "0"
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: options.minimumFractionDigits ?? 0,
    maximumFractionDigits: options.maximumFractionDigits ?? 2,
  }).format(value)
  return enforceLatinNumerals(formatted)
}

/**
 * Formats monetary amounts with Latin digits, hiding `.00` only when whole
 * (matching NileLink's accounting & invoice print standards).
 */
export function formatCurrencyAmount(
  amount: number,
  currencyCode: string,
  locale: AppLocale,
): string {
  const safeCurrency = currencyCode.trim().toUpperCase() || "EGP"
  const isWhole = Math.abs(amount - Math.trunc(amount)) < 1e-9
  const formattedNum = formatLatinNumber(amount, {
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: 2,
  })
  return locale === "ar" ? `${formattedNum} ${safeCurrency}` : `${safeCurrency} ${formattedNum}`
}

/** Formats ISO date or Date instance as DD/MM/YYYY using Latin digits. */
export function formatDateDMY(input: Date | string): string {
  const date = input instanceof Date ? input : new Date(input)
  if (Number.isNaN(date.getTime())) return ""
  const dd = String(date.getUTCDate()).padStart(2, "0")
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0")
  const yyyy = String(date.getUTCFullYear())
  return enforceLatinNumerals(`${dd}/${mm}/${yyyy}`)
}

export type DirectionalGlyphKind = "back" | "forward" | "chevron"

/** Mirrors directional navigation symbols for RTL (Arabic) vs LTR (English). */
export function getDirectionalSymbol(kind: DirectionalGlyphKind, locale: AppLocale): string {
  const rtl = locale === "ar"
  if (kind === "back") return rtl ? "→" : "←"
  if (kind === "forward") return rtl ? "←" : "→"
  return rtl ? "‹" : "›"
}
