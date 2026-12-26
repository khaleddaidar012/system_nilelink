/**
 * NileLink Logistics Mobile Design Tokens (MOB-003 & MOB-029).
 * Directly aligned with the approved semantic palette in app/globals.css.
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
  warning: string
  danger: string
  info: string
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
  warning: "#9a6412",
  danger: "#9e2b25",
  info: "#35587a",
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
  warning: "#e3ad55",
  danger: "#e8877d",
  info: "#93b4d4",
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
  pill: 999,
} as const

export function getPalette(resolvedTheme: ResolvedTheme): NileLinkPalette {
  return resolvedTheme === "dark" ? NILELINK_DARK_PALETTE : NILELINK_LIGHT_PALETTE
}
