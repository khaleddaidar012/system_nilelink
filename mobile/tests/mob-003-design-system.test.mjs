import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { test } from "node:test"
import {
  FONT_SLOTS,
  getPalette,
  LAYOUT,
  NILELINK_DARK_PALETTE,
  NILELINK_LIGHT_PALETTE,
  TYPOGRAPHY,
} from "../src/theme/tokens.ts"
import {
  enforceLatinNumerals,
  formatCurrencyAmount,
  formatDateDMY,
  formatLatinNumber,
  getDirectionalSymbol,
} from "../src/theme/formatting.ts"
import { TRANSLATIONS } from "../src/i18n/translations.ts"

const MOBILE_ROOT = path.resolve(import.meta.dirname, "..")
const REPO_ROOT = path.resolve(MOBILE_ROOT, "..")

test("MOB-003: layout geometry and semantic Light/Dark palettes match Figma 390x844 and app/globals.css", async () => {
  assert.equal(LAYOUT.referenceWidth, 390)
  assert.equal(LAYOUT.referenceHeight, 844)
  assert.equal(LAYOUT.screenPadding, 16)
  assert.equal(LAYOUT.sectionGap, 16)
  assert.equal(LAYOUT.cardRadius, 16)
  assert.equal(LAYOUT.cardRadiusLarge, 20)
  assert.equal(LAYOUT.buttonHeight, 52)
  assert.equal(LAYOUT.buttonRadius, 12)
  assert.ok(LAYOUT.minTouchTarget >= 44)

  const globalsCss = await readFile(path.join(REPO_ROOT, "app/globals.css"), "utf8")
  assert.match(globalsCss, new RegExp(`--nl-bg-canvas:\\s*${NILELINK_LIGHT_PALETTE.canvas}`, "i"))
  assert.match(globalsCss, new RegExp(`--nl-accent-default:\\s*${NILELINK_LIGHT_PALETTE.accent}`, "i"))
  assert.match(globalsCss, new RegExp(`--nl-bg-canvas:\\s*${NILELINK_DARK_PALETTE.canvas}`, "i"))
  assert.match(globalsCss, new RegExp(`--nl-accent-default:\\s*${NILELINK_DARK_PALETTE.accent}`, "i"))

  assert.equal(getPalette("light").positiveSoft.startsWith("#"), true)
  assert.equal(getPalette("dark").dangerSoft.startsWith("#"), true)
  assert.equal(TYPOGRAPHY.display.fontSize, 28)
  assert.equal(FONT_SLOTS.englishDisplay, "Safiro Medium")
  assert.equal(FONT_SLOTS.arabicUi, "IBM Plex Sans Arabic")
})

test("MOB-003: formatting helpers enforce Latin numerals, hide .00 on whole currency, format DD/MM/YYYY, and mirror RTL arrows", () => {
  assert.equal(enforceLatinNumerals("طلب رقم ١٢٣٤٥٦٧٨٩٠ / ۰۱۲۳"), "طلب رقم 1234567890 / 0123")
  assert.equal(formatLatinNumber(14500), "14,500")
  assert.equal(formatCurrencyAmount(14500, "EGP", "en"), "EGP 14,500")
  assert.equal(formatCurrencyAmount(14500, "EGP", "ar"), "14,500 EGP")
  assert.equal(formatCurrencyAmount(2450.5, "USD", "en"), "USD 2,450.50")
  assert.equal(formatCurrencyAmount(0, "EUR", "ar"), "0 EUR")
  assert.equal(formatDateDMY("2026-12-26T10:00:00.000Z"), "26/12/2026")

  assert.equal(getDirectionalSymbol("back", "en"), "←")
  assert.equal(getDirectionalSymbol("back", "ar"), "→")
  assert.equal(getDirectionalSymbol("forward", "en"), "→")
  assert.equal(getDirectionalSymbol("forward", "ar"), "←")
  assert.equal(getDirectionalSymbol("chevron", "en"), "›")
  assert.equal(getDirectionalSymbol("chevron", "ar"), "‹")
})

test("MOB-003: AR/EN keys stay in parity and font licensing doc exists", async () => {
  assert.deepEqual(Object.keys(TRANSLATIONS.ar).sort(), Object.keys(TRANSLATIONS.en).sort())
  const doc = await readFile(path.join(MOBILE_ROOT, "docs/MOB-003-design-system-and-fonts.md"), "utf8")
  assert.match(doc, /Safiro Medium/)
  assert.match(doc, /IBM Plex Sans Arabic/)
  assert.match(doc, /44×44/)
})
