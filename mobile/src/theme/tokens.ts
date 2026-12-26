/**
 * NileLink Logistics Mobile Design System Tokens (MOB-003 & MOB-029).
 *
 * Directly aligned with the approved semantic palette in `app/globals.css`
 * and the Figma 390x844 mobile specification:
 * - Screen padding: 16
 * - Section spacing: 16
 * - Card radius: 16 (standard) / 20 (hero/elevated)
 * - Primary button height: 52, radius: 12
 * - Minimum touch target: 44x44
 */

export type ThemeMode = "system" | "light" | "dark"
export type ResolvedTheme = "light" | "dark"

export interface NileLinkPalette {
  canvas: string
  surface: string
  card: string
  subtle: string
  muted: string
  border: string
  borderStrong: string
  borderContrast: string
  textPrimary: string
  textSecondary: string
  textTertiary: string
  textDisabled: string
  accent: string
  accentSoft: string
  accentOnFill: string
  positive: string
  positiveSoft: string
  warning: string
  warningSoft: string
  danger: string
  dangerSoft: string
  info: string
  infoSoft: string
  overlayBackdrop: string
}

export const NILELINK_LIGHT_PALETTE: NileLinkPalette = {
  canvas: "#fbf9f5",
  surface: "#f2eee6",
  card: "#ffffff",
  subtle: "#e8e2d7",
  muted: "#d8d0c3",
  border: "#e6e0d5",
  borderStrong: "#d8d0c3",
  borderContrast: "#161616",
  textPrimary: "#161616",
  textSecondary: "#4a4540",
  textTertiary: "#8a847c",
  textDisabled: "#d8d0c3",
  accent: "#a4492a",
  accentSoft: "#f2e2d9",
  accentOnFill: "#ffffff",
  positive: "#2f6b45",
  positiveSoft: "#e4f0e8",
  warning: "#9a6412",
  warningSoft: "#f7ecd9",
  danger: "#9e2b25",
  dangerSoft: "#f8e2e0",
  info: "#35587a",
  infoSoft: "#e2ebf3",
  overlayBackdrop: "rgba(22, 22, 22, 0.48)",
}

export const NILELINK_DARK_PALETTE: NileLinkPalette = {
  canvas: "#121110",
  surface: "#161616",
  card: "#1e1c1a",
  subtle: "#262320",
  muted: "#2e2a26",
  border: "#2c2825",
  borderStrong: "#3d3732",
  borderContrast: "#f2eee6",
  textPrimary: "#f2eee6",
  textSecondary: "#c7bfb3",
  textTertiary: "#8f887f",
  textDisabled: "#5e5751",
  accent: "#df7b4f",
  accentSoft: "#3a2419",
  accentOnFill: "#161616",
  positive: "#7fc79a",
  positiveSoft: "#1d3326",
  warning: "#e3ad55",
  warningSoft: "#382c17",
  danger: "#e8877d",
  dangerSoft: "#3b201e",
  info: "#93b4d4",
  infoSoft: "#1d2c3b",
  overlayBackdrop: "rgba(0, 0, 0, 0.68)",
}

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
} as const

export const RADIUS = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
} as const

export const LAYOUT = {
  referenceWidth: 390,
  referenceHeight: 844,
  screenPadding: 16,
  sectionGap: 16,
  cardRadius: 16,
  cardRadiusLarge: 20,
  buttonHeight: 52,
  buttonRadius: 12,
  inputHeight: 52,
  inputRadius: 12,
  minTouchTarget: 44,
  sheetTopRadius: 20,
} as const

/**
 * Approved typography font slots (MOB-003).
 *
 * Licensed `Safiro-Medium` and `IBM Plex Sans Arabic` binaries are not yet stored
 * in `mobile/assets/fonts/`. Components intentionally use platform-safe fallback
 * rendering (`undefined` fontFamily) until verified licensed font files are added
 * and registered with `expo-font`, while preserving the exact slot metadata here.
 */
export const FONT_SLOTS = {
  englishDisplay: "Safiro Medium",
  arabicUi: "IBM Plex Sans Arabic",
  bundledCustomFontsLoaded: false,
} as const

export type TypographyVariant =
  | "display"
  | "h1"
  | "h2"
  | "title"
  | "body"
  | "bodyStrong"
  | "caption"
  | "label"
  | "mono"

export interface TypographyStyleSpec {
  fontSize: number
  lineHeight: number
  fontWeight: "400" | "500" | "600" | "700"
  letterSpacing?: number
}

export const TYPOGRAPHY: Record<TypographyVariant, TypographyStyleSpec> = {
  display: { fontSize: 28, lineHeight: 34, fontWeight: "700", letterSpacing: -0.4 },
  h1: { fontSize: 22, lineHeight: 28, fontWeight: "700", letterSpacing: -0.2 },
  h2: { fontSize: 18, lineHeight: 24, fontWeight: "700", letterSpacing: -0.1 },
  title: { fontSize: 16, lineHeight: 22, fontWeight: "600" },
  body: { fontSize: 14, lineHeight: 21, fontWeight: "400" },
  bodyStrong: { fontSize: 14, lineHeight: 21, fontWeight: "600" },
  caption: { fontSize: 12, lineHeight: 18, fontWeight: "400" },
  label: { fontSize: 12, lineHeight: 16, fontWeight: "700", letterSpacing: 0.3 },
  mono: { fontSize: 13, lineHeight: 19, fontWeight: "600" },
}

export function getPalette(resolvedTheme: ResolvedTheme): NileLinkPalette {
  return resolvedTheme === "dark" ? NILELINK_DARK_PALETTE : NILELINK_LIGHT_PALETTE
}
