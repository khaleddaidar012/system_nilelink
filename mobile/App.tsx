import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { AppState, I18nManager, Platform, Pressable, StyleSheet, Text, useColorScheme, View } from "react-native"
import { StatusBar } from "expo-status-bar"
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context"
import { ApiContractScreen } from "./src/screens/ApiContractScreen"
import { DesignSystemScreen } from "./src/screens/DesignSystemScreen"
import { DiagnosticsScreen } from "./src/screens/DiagnosticsScreen"
import { SettingsScreen } from "./src/screens/SettingsScreen"
import {
  DEFAULT_USER_APP_PREFERENCES,
  loadUserPreferences,
  saveUserPreferences,
  type UserAppPreferences,
} from "./src/notifications/preferencesStorage"
import {
  initializePlatformNotificationChannels,
  readOsNotificationPermission,
  registerForegroundNotificationHandler,
  requestOsNotificationPermission,
  type PermissionState,
} from "./src/notifications/expoNotificationsRuntime"
import type { SoundChoice } from "./src/notifications/soundConfig"
import { isRtlLocale, TRANSLATIONS, type AppLocale } from "./src/i18n/translations"
import { getPalette, RADIUS, SPACING, type ResolvedTheme, type ThemeMode } from "./src/theme/tokens"
import { NileLinkMobileApiClient } from "./src/services/apiClient"

type ActiveScreen = "contract" | "design-system" | "diagnostics" | "settings"

function resolveInitialScreen(): ActiveScreen {
  if (Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis) {
    try {
      const search = (globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""
      const params = new URLSearchParams(search)
      const requested = params.get("screen")
      if (
        requested === "contract" ||
        requested === "design-system" ||
        requested === "diagnostics" ||
        requested === "settings"
      ) {
        return requested
      }
    } catch {
      // Ignore malformed browser query string
    }
  }
  return "contract"
}

export default function App() {
  const systemScheme = useColorScheme()
  const [activeScreen, setActiveScreen] = useState<ActiveScreen>(resolveInitialScreen)
  const [prefs, setPrefs] = useState<UserAppPreferences>(DEFAULT_USER_APP_PREFERENCES)
  const [permissionState, setPermissionState] = useState<PermissionState>("undetermined")
  const [syncWarning, setSyncWarning] = useState(false)
  const prefsRef = useRef(prefs)
  prefsRef.current = prefs

  const apiClient = useMemo(() => new NileLinkMobileApiClient(), [])

  const resolvedTheme: ResolvedTheme =
    prefs.themeMode === "system"
      ? systemScheme === "dark"
        ? "dark"
        : "light"
      : prefs.themeMode

  const palette = getPalette(resolvedTheme)
  const t = TRANSLATIONS[prefs.locale]
  const rowDirection = isRtlLocale(prefs.locale) ? "row-reverse" : "row"

  const handleSelectScreen = useCallback((screen: ActiveScreen) => {
    setActiveScreen(screen)
    if (Platform.OS === "web" && typeof globalThis !== "undefined" && "history" in globalThis && "location" in globalThis) {
      try {
        const win = globalThis as unknown as {
          location: { pathname: string; search: string }
          history: { replaceState: (data: unknown, unused: string, url?: string | URL | null) => void }
        }
        const params = new URLSearchParams(win.location.search)
        params.set("screen", screen)
        win.history.replaceState(null, "", `${win.location.pathname}?${params.toString()}`)
      } catch {
        // Ignore history restrictions in sandboxed iframes
      }
    }
  }, [])

  // Register foreground presentation handler once; reads latest preferences via ref.
  useEffect(() => {
    registerForegroundNotificationHandler(() => prefsRef.current.sound)
  }, [])

  // Load persisted preferences, initialize Android channels (handling fresh install & upgrade),
  // and read current OS notification permission status.
  useEffect(() => {
    let active = true
    async function bootstrap() {
      const loaded = await loadUserPreferences()
      const channelReport = await initializePlatformNotificationChannels(loaded.locale)
      const perm = await readOsNotificationPermission()
      if (!active) return

      let nextPrefs = loaded
      // MOB-041 upgrade rule: if user had muted legacy Android channel before upgrade, inherit mute.
      if (channelReport?.inheritedMutedPreference && loaded.sound.soundEnabled) {
        nextPrefs = {
          ...loaded,
          sound: {
            ...loaded.sound,
            soundEnabled: false,
            soundChoice: "silent",
            updatedAt: new Date().toISOString(),
          },
        }
        await saveUserPreferences(nextPrefs)
      }

      setPrefs(nextPrefs)
      setPermissionState(perm)
    }
    void bootstrap()
    return () => {
      active = false
    }
  }, [])

  // MOB-029 & MOB-015: Re-check actual OS notification permission when returning from Device Settings.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        void readOsNotificationPermission().then(setPermissionState)
      }
    })
    return () => subscription.remove()
  }, [])

  const persistAndSync = useCallback(
    async (next: UserAppPreferences) => {
      setPrefs(next)
      await saveUserPreferences(next)
    },
    [],
  )

  const handleChangeLocale = useCallback(
    (locale: AppLocale) => {
      const shouldBeRtl = isRtlLocale(locale)
      if (I18nManager.isRTL !== shouldBeRtl) {
        I18nManager.allowRTL(shouldBeRtl)
      }
      void persistAndSync({ ...prefsRef.current, locale })
    },
    [persistAndSync],
  )

  const handleChangeThemeMode = useCallback(
    (themeMode: ThemeMode) => {
      void persistAndSync({ ...prefsRef.current, themeMode })
    },
    [persistAndSync],
  )

  const handleToggleSoundEnabled = useCallback(
    (soundEnabled: boolean) => {
      const current = prefsRef.current
      const nextChoice: SoundChoice = soundEnabled
        ? current.sound.soundChoice === "silent"
          ? "nilelink_stamp"
          : current.sound.soundChoice
        : "silent"
      void persistAndSync({
        ...current,
        sound: {
          ...current.sound,
          soundEnabled,
          soundChoice: nextChoice,
          updatedAt: new Date().toISOString(),
        },
      })
    },
    [persistAndSync],
  )

  const handleSelectSoundChoice = useCallback(
    (soundChoice: SoundChoice) => {
      const current = prefsRef.current
      void persistAndSync({
        ...current,
        sound: {
          ...current.sound,
          soundEnabled: soundChoice !== "silent",
          soundChoice,
          updatedAt: new Date().toISOString(),
        },
      })
    },
    [persistAndSync],
  )

  const handleRequestPermission = useCallback(async () => {
    const nextState = await requestOsNotificationPermission()
    setPermissionState(nextState)
  }, [])

  return (
    <SafeAreaProvider>
      <StatusBar style={resolvedTheme === "dark" ? "light" : "dark"} />
      <SafeAreaView
        edges={["top", "left", "right"]}
        style={[styles.appShell, { backgroundColor: palette.canvas }]}
      >
        <View
          style={[
            styles.topSwitchBar,
            {
              flexDirection: rowDirection,
              backgroundColor: palette.surface,
              borderBottomColor: palette.border,
            },
          ]}
        >
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: activeScreen === "contract" }}
            onPress={() => handleSelectScreen("contract")}
            style={[
              styles.topTab,
              activeScreen === "contract" && { backgroundColor: palette.accent },
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.topTabLabel,
                {
                  color:
                    activeScreen === "contract" ? palette.accentOnFill : palette.textSecondary,
                },
              ]}
            >
              {t.navContract}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: activeScreen === "design-system" }}
            onPress={() => handleSelectScreen("design-system")}
            style={[
              styles.topTab,
              activeScreen === "design-system" && { backgroundColor: palette.accent },
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.topTabLabel,
                {
                  color:
                    activeScreen === "design-system" ? palette.accentOnFill : palette.textSecondary,
                },
              ]}
            >
              {t.navDesignSystem}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: activeScreen === "diagnostics" }}
            onPress={() => handleSelectScreen("diagnostics")}
            style={[
              styles.topTab,
              activeScreen === "diagnostics" && { backgroundColor: palette.accent },
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.topTabLabel,
                {
                  color:
                    activeScreen === "diagnostics" ? palette.accentOnFill : palette.textSecondary,
                },
              ]}
            >
              {t.navDiagnostics}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: activeScreen === "settings" }}
            onPress={() => handleSelectScreen("settings")}
            style={[
              styles.topTab,
              activeScreen === "settings" && { backgroundColor: palette.accent },
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.topTabLabel,
                {
                  color:
                    activeScreen === "settings" ? palette.accentOnFill : palette.textSecondary,
                },
              ]}
            >
              {t.navSettings}
            </Text>
          </Pressable>
        </View>

        <View style={styles.screenContainer}>
          {activeScreen === "contract" ? (
            <ApiContractScreen
              locale={prefs.locale}
              themeMode={prefs.themeMode}
              resolvedTheme={resolvedTheme}
              onChangeLocale={handleChangeLocale}
              onChangeThemeMode={handleChangeThemeMode}
            />
          ) : activeScreen === "design-system" ? (
            <DesignSystemScreen
              locale={prefs.locale}
              themeMode={prefs.themeMode}
              resolvedTheme={resolvedTheme}
              onChangeLocale={handleChangeLocale}
              onChangeThemeMode={handleChangeThemeMode}
            />
          ) : activeScreen === "diagnostics" ? (
            <DiagnosticsScreen
              locale={prefs.locale}
              themeMode={prefs.themeMode}
              resolvedTheme={resolvedTheme}
              onChangeLocale={handleChangeLocale}
              onChangeThemeMode={handleChangeThemeMode}
            />
          ) : (
            <SettingsScreen
              api={apiClient}
              setSyncWarning={setSyncWarning}
              locale={prefs.locale}
              themeMode={prefs.themeMode}
              resolvedTheme={resolvedTheme}
              permissionState={permissionState}
              soundEnabled={prefs.sound.soundEnabled}
              soundChoice={prefs.sound.soundChoice}
              syncWarning={syncWarning}
              onChangeLocale={handleChangeLocale}
              onChangeThemeMode={handleChangeThemeMode}
              onRequestPermission={handleRequestPermission}
              onToggleSoundEnabled={handleToggleSoundEnabled}
              onSelectSoundChoice={handleSelectSoundChoice}
            />
          )}
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  )
}

const styles = StyleSheet.create({
  appShell: {
    flex: 1,
  },
  topSwitchBar: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    gap: SPACING.sm,
    borderBottomWidth: 1,
  },
  topTab: {
    flex: 1,
    minHeight: 44,
    borderRadius: RADIUS.md,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: SPACING.md,
  },
  topTabLabel: {
    fontSize: 14,
    fontWeight: "700",
  },
  screenContainer: {
    flex: 1,
  },
})
