"use client"

import { useLocale } from "next-intl"
import { useTheme } from "@/components/layout/ThemeProvider"

type ThemeModeSelectProps = {
  className?: string
}

export function ThemeModeSelect({ className = "" }: ThemeModeSelectProps) {
  const locale = useLocale()
  const { theme, setTheme } = useTheme()
  const isArabic = locale === "ar"

  return (
    <label className="inline-flex shrink-0 items-center">
      <span className="sr-only">{isArabic ? "نمط الألوان" : "Color theme"}</span>
      <select
        value={theme}
        onChange={(event) => setTheme(event.target.value as "system" | "light" | "dark")}
        className={`h-9 w-24 rounded-lg border border-app-border bg-app-card px-2 text-xs font-semibold text-app-text outline-none transition-colors hover:bg-app-subtle focus-visible:ring-2 focus-visible:ring-primary-500 ${className}`}
      >
        <option value="system">{isArabic ? "حسب الجهاز" : "System"}</option>
        <option value="light">{isArabic ? "فاتح" : "Light"}</option>
        <option value="dark">{isArabic ? "داكن" : "Dark"}</option>
      </select>
    </label>
  )
}
