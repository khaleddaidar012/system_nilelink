"use client"

import { createContext, useCallback, useContext, useEffect, useState } from "react"

export type ThemePreference = "system" | "light" | "dark"
export type ResolvedTheme = "light" | "dark"

type ThemeContextType = {
  theme: ThemePreference
  setTheme: (theme: ThemePreference) => void
  resolvedTheme: ResolvedTheme
}

const STORAGE_KEY = "theme"

const ThemeContext = createContext<ThemeContextType>({
  theme: "system",
  setTheme: () => {},
  resolvedTheme: "light",
})

export function useTheme() {
  return useContext(ThemeContext)
}

function isThemePreference(value: string | null): value is ThemePreference {
  return value === "system" || value === "light" || value === "dark"
}

function getStoredPreference(): ThemePreference {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    return isThemePreference(stored) ? stored : "system"
  } catch {
    return "system"
  }
}

function resolveTheme(preference: ThemePreference, systemIsDark: boolean): ResolvedTheme {
  if (preference === "system") return systemIsDark ? "dark" : "light"
  return preference
}

function applyTheme(preference: ThemePreference, resolvedTheme: ResolvedTheme) {
  const root = document.documentElement
  root.classList.toggle("dark", resolvedTheme === "dark")
  root.classList.toggle("light", resolvedTheme === "light")
  root.dataset.themePreference = preference
  root.dataset.theme = resolvedTheme
  root.style.colorScheme = resolvedTheme
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemePreference>("system")
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>("light")

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)")

    const syncTheme = () => {
      const preference = getStoredPreference()
      const resolved = resolveTheme(preference, media.matches)
      setThemeState(preference)
      setResolvedTheme(resolved)
      applyTheme(preference, resolved)
    }

    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY || event.key === null) syncTheme()
    }

    syncTheme()
    media.addEventListener("change", syncTheme)
    window.addEventListener("storage", onStorage)

    return () => {
      media.removeEventListener("change", syncTheme)
      window.removeEventListener("storage", onStorage)
    }
  }, [])

  const setTheme = useCallback((preference: ThemePreference) => {
    const systemIsDark = window.matchMedia("(prefers-color-scheme: dark)").matches
    const resolved = resolveTheme(preference, systemIsDark)

    setThemeState(preference)
    setResolvedTheme(resolved)
    applyTheme(preference, resolved)

    try {
      window.localStorage.setItem(STORAGE_KEY, preference)
    } catch {
      // The in-memory preference still applies when browser storage is unavailable.
    }
  }, [])

  return (
    <ThemeContext.Provider value={{ theme, setTheme, resolvedTheme }}>
      {children}
    </ThemeContext.Provider>
  )
}
