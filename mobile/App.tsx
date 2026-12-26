import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { AppState, I18nManager, useColorScheme } from "react-native"
import { StatusBar } from "expo-status-bar"
import { SafeAreaProvider } from "react-native-safe-area-context"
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
import { isRtlLocale, type AppLocale } from "./src/i18n/translations"
import type { ResolvedTheme, ThemeMode } from "./src/theme/tokens"
import { NileLinkMobileApiClient } from "./src/services/apiClient"

export default function App() {
  const systemScheme = useColorScheme()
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
      try {
        await apiClient.syncNotificationPreferences({
          soundEnabled: next.sound.soundEnabled,
          soundPreference: next.sound.soundEnabled ? next.sound.soundChoice : "silent",
          locale: next.locale,
        })
        setSyncWarning(false)
      } catch {
        // Offline or unauthenticated guest: keep local preference cleanly and notify user.
        setSyncWarning(true)
      }
    },
    [apiClient],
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
      <SettingsScreen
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
    </SafeAreaProvider>
  )
}
