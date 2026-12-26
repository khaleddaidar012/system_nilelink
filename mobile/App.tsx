import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { AppState, I18nManager, Platform, StyleSheet, useColorScheme, View } from "react-native"
import { StatusBar } from "expo-status-bar"
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context"
import { AppHeader } from "./src/components/ui"
import { ApiContractScreen } from "./src/screens/ApiContractScreen"
import { DesignSystemScreen } from "./src/screens/DesignSystemScreen"
import { DiagnosticsScreen } from "./src/screens/DiagnosticsScreen"
import { ForgotPasswordScreen } from "./src/screens/ForgotPasswordScreen"
import { OnboardingScreen } from "./src/screens/OnboardingScreen"
import { SettingsScreen } from "./src/screens/SettingsScreen"
import { SharedStatesScreen } from "./src/screens/SharedStatesScreen"
import { SignInScreen } from "./src/screens/SignInScreen"
import { SplashScreen } from "./src/screens/SplashScreen"
import { VerifyOtpScreen } from "./src/screens/VerifyOtpScreen"
import {
  WorkspaceShellScreen,
  type WorkspaceAreaRoute,
} from "./src/screens/WorkspaceShellScreen"
import {
  extractSessionFromAuthMe,
  type AuthenticatedSessionRecord,
  type LoginOtpChallenge,
} from "./src/auth/authSessionCore"
import {
  clearSessionMetadata,
  saveSessionMetadata,
} from "./src/auth/sessionStorage"
import {
  mobileOfflineCache,
  mobileUploadQueue,
} from "./src/offline/offlineStorage"
import {
  loadOnboardingCompleted,
  loadPendingDeepLink,
  saveOnboardingCompleted,
  savePendingDeepLink,
} from "./src/navigation/onboardingStorage"
import {
  canAccessRoute,
  getHomeRouteForRole,
  parseDeepLinkDestination,
  resolvePostBootstrapRoute,
  SPLASH_DURATION_MS,
  type AppRouteId,
  type ParsedDeepLinkDestination,
  type SessionBootstrapSnapshot,
} from "./src/navigation/routingCore"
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
import { getPalette, type ResolvedTheme, type ThemeMode } from "./src/theme/tokens"
import { NileLinkMobileApiClient } from "./src/services/apiClient"

const VALID_QUERY_ROUTES = new Set<AppRouteId>([
  "splash",
  "onboarding",
  "guest_home",
  "auth_signin",
  "auth_verify_otp",
  "auth_forgot_password",
  "auth_register",
  "settings",
  "diagnostics",
  "design_system",
  "contract",
  "shared_states",
])

function readRequestedWebRoute(): AppRouteId | null {
  if (Platform.OS !== "web" || typeof globalThis === "undefined" || !("location" in globalThis)) {
    return null
  }
  try {
    const search = (globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""
    const params = new URLSearchParams(search)
    const raw = params.get("screen")
    if (raw === "design-system") return "design_system"
    if (raw === "forgot-password" || raw === "forgot_password") return "auth_forgot_password"
    if (raw && VALID_QUERY_ROUTES.has(raw as AppRouteId)) {
      return raw as AppRouteId
    }
  } catch {
    // Ignore malformed query strings
  }
  return null
}

function syncWebQueryRoute(route: AppRouteId): void {
  if (
    Platform.OS !== "web" ||
    typeof globalThis === "undefined" ||
    !("history" in globalThis) ||
    !("location" in globalThis)
  ) {
    return
  }
  try {
    const win = globalThis as unknown as {
      location: { pathname: string; search: string }
      history: { replaceState: (data: unknown, unused: string, url?: string | URL | null) => void }
    }
    const params = new URLSearchParams(win.location.search)
    params.set("screen", route)
    win.history.replaceState(null, "", `${win.location.pathname}?${params.toString()}`)
  } catch {
    // Ignore sandboxed history errors
  }
}

export default function App() {
  const systemScheme = useColorScheme()
  const [prefs, setPrefs] = useState<UserAppPreferences>(DEFAULT_USER_APP_PREFERENCES)
  const [permissionState, setPermissionState] = useState<PermissionState>("undetermined")
  const [syncWarning, setSyncWarning] = useState(false)

  const [activeRoute, setActiveRoute] = useState<AppRouteId>("splash")
  const [onboardingCompleted, setOnboardingCompleted] = useState(false)
  const [session, setSession] = useState<SessionBootstrapSnapshot>({
    status: "booting",
    role: null,
  })
  const [pendingDestination, setPendingDestination] = useState<ParsedDeepLinkDestination | null>(null)
  const [restoredDestination, setRestoredDestination] = useState<ParsedDeepLinkDestination | null>(null)
  const [deniedReason, setDeniedReason] = useState<"unauthorized_role_link" | null>(null)
  const [otpChallenge, setOtpChallenge] = useState<LoginOtpChallenge | null>(null)
  const [pendingOtpSession, setPendingOtpSession] = useState<AuthenticatedSessionRecord | null>(null)
  const [bootNonce, setBootNonce] = useState(0)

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

  // MOB-041: Register foreground presentation handler once.
  useEffect(() => {
    registerForegroundNotificationHandler(() => prefsRef.current.sound)
  }, [])

  // MOB-004 + MOB-041: Boot sequence (Splash ~1.5s while resolving prefs, onboarding flag & session).
  useEffect(() => {
    let active = true
    const startedAt = Date.now()

    async function runBootstrap() {
      setActiveRoute("splash")
      setSession({ status: "booting", role: null })
      setDeniedReason(null)
      setRestoredDestination(null)

      const [loadedPrefs, savedOnboarding, savedPendingUrl] = await Promise.all([
        loadUserPreferences(),
        loadOnboardingCompleted(),
        loadPendingDeepLink(),
      ])

      const [channelReport, perm] = await Promise.all([
        initializePlatformNotificationChannels(loadedPrefs.locale),
        readOsNotificationPermission(),
      ])

      let nextPrefs = loadedPrefs
      if (channelReport?.inheritedMutedPreference && loadedPrefs.sound.soundEnabled) {
        nextPrefs = {
          ...loadedPrefs,
          sound: {
            ...loadedPrefs.sound,
            soundEnabled: false,
            soundChoice: "silent",
            updatedAt: new Date().toISOString(),
          },
        }
        await saveUserPreferences(nextPrefs)
      }

      // Resolve session via GET /api/auth/me on native builds; keep browser preview strictly isolated.
      let resolvedSession: SessionBootstrapSnapshot = { status: "unauthenticated", role: null }
      if (Platform.OS !== "web") {
        try {
          const me = await apiClient.getAuthMe()
          const verified = extractSessionFromAuthMe(me)
          if (verified) {
            await saveSessionMetadata(verified)
            resolvedSession = {
              status: "authenticated",
              role: verified.role,
              userName: `${verified.firstName} ${verified.lastName}`.trim(),
              companyName: verified.companyName,
              accountStatus: verified.accountStatus,
            }
          } else {
            await clearSessionMetadata()
          }
        } catch {
          // Expired / missing / offline session falls back safely to unauthenticated without leaking data.
          resolvedSession = { status: "unauthenticated", role: null }
        }
      }

      const elapsed = Date.now() - startedAt
      const remainingSplashMs = Math.max(0, SPLASH_DURATION_MS - elapsed)
      if (remainingSplashMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, remainingSplashMs))
      }

      if (!active) return

      setPrefs(nextPrefs)
      setPermissionState(perm)
      setOnboardingCompleted(savedOnboarding)
      setSession(resolvedSession)

      const parsedPending = savedPendingUrl ? parseDeepLinkDestination(savedPendingUrl) : null
      const requestedWebRoute = bootNonce === 0 ? readRequestedWebRoute() : null

      // Hold Splash on web only when explicitly requested via ?screen=splash for visual review.
      if (requestedWebRoute === "splash") {
        setActiveRoute("splash")
        return
      }

      if (requestedWebRoute && canAccessRoute(requestedWebRoute, resolvedSession.role)) {
        setActiveRoute(requestedWebRoute)
        setPendingDestination(parsedPending)
        return
      }

      const decision = resolvePostBootstrapRoute({
        onboardingCompleted: savedOnboarding,
        session: resolvedSession,
        pendingDestination: parsedPending,
      })

      setActiveRoute(decision.route)
      setRestoredDestination(decision.restoredDestination)
      setPendingDestination(decision.retainedPendingDestination)
      setDeniedReason(decision.deniedReason)

      if (!decision.retainedPendingDestination && savedPendingUrl) {
        await savePendingDeepLink(null)
      }
      syncWebQueryRoute(decision.route)
    }

    void runBootstrap()
    return () => {
      active = false
    }
  }, [apiClient, bootNonce])

  // MOB-029 & MOB-015: Re-check actual OS notification permission when returning from Device Settings.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        void readOsNotificationPermission().then(setPermissionState)
      }
    })
    return () => subscription.remove()
  }, [])

  const navigateTo = useCallback(
    (nextRoute: AppRouteId) => {
      if (!canAccessRoute(nextRoute, session.role)) {
        setDeniedReason("unauthorized_role_link")
        const safeHome = getHomeRouteForRole(session.role)
        setActiveRoute(safeHome)
        syncWebQueryRoute(safeHome)
        return
      }
      setActiveRoute(nextRoute)
      syncWebQueryRoute(nextRoute)
    },
    [session.role],
  )

  const completeOnboardingAndGo = useCallback(async (target: "guest_home" | "auth_signin" | "auth_register") => {
    setOnboardingCompleted(true)
    await saveOnboardingCompleted(true)
    setDeniedReason(null)
    setActiveRoute(target)
    syncWebQueryRoute(target)
  }, [])

  const handleReplaySplash = useCallback(() => {
    setBootNonce((n) => n + 1)
  }, [])

  const handleReplayOnboarding = useCallback(async () => {
    setOnboardingCompleted(false)
    await saveOnboardingCompleted(false)
    setDeniedReason(null)
    setRestoredDestination(null)
    setActiveRoute("onboarding")
    syncWebQueryRoute("onboarding")
  }, [])

  const handleAuthenticatedSession = useCallback(
    async (record: AuthenticatedSessionRecord) => {
      await saveSessionMetadata(record)
      apiClient.scopeGuard.setScope({
        userId: record.userId,
        customerId: record.customerId,
        role: record.role,
      })
      const nextSession: SessionBootstrapSnapshot = {
        status: "authenticated",
        role: record.role,
        userName: `${record.firstName} ${record.lastName}`.trim(),
        companyName: record.companyName,
        accountStatus: record.accountStatus,
      }
      setSession(nextSession)
      setOtpChallenge(null)
      setPendingOtpSession(null)

      const decision = resolvePostBootstrapRoute({
        onboardingCompleted: true,
        session: nextSession,
        pendingDestination,
      })
      setActiveRoute(decision.route)
      setRestoredDestination(decision.restoredDestination)
      setPendingDestination(decision.retainedPendingDestination)
      setDeniedReason(decision.deniedReason)
      if (!decision.retainedPendingDestination) {
        await savePendingDeepLink(null)
      }
      syncWebQueryRoute(decision.route)
    },
    [apiClient, pendingDestination],
  )

  const handleRequireOtp = useCallback(
    (challenge: LoginOtpChallenge, previewSession?: AuthenticatedSessionRecord) => {
      setOtpChallenge(challenge)
      setPendingOtpSession(previewSession ?? null)
      setActiveRoute("auth_verify_otp")
      syncWebQueryRoute("auth_verify_otp")
    },
    [],
  )

  const handleSimulateSession = useCallback(
    (mode: "guest" | "customer" | "staff") => {
      if (mode === "guest") {
        const previousUserId = apiClient.scopeGuard.getScope()?.userId
        if (Platform.OS !== "web") {
          void apiClient.logout().catch(() => undefined)
        } else {
          apiClient.scopeGuard.clearScope()
        }
        if (previousUserId) {
          void mobileOfflineCache.purgeAccount(previousUserId)
          void mobileUploadQueue.purgeAccountOnLogout(previousUserId)
        }
        void clearSessionMetadata()
      }
      const nextSession: SessionBootstrapSnapshot =
        mode === "customer"
          ? {
              status: "authenticated",
              role: "customer_admin",
              userName: "Preview Client",
              companyName: "Delta Import & Export (Preview)",
              accountStatus: "active",
            }
          : mode === "staff"
            ? {
                status: "authenticated",
                role: "staff",
                userName: "Preview Operations",
                companyName: "NileLink Logistics Team",
                accountStatus: "active",
              }
            : { status: "unauthenticated", role: null }

      setSession(nextSession)
      const decision = resolvePostBootstrapRoute({
        onboardingCompleted: true,
        session: nextSession,
        pendingDestination,
      })
      setActiveRoute(decision.route)
      setRestoredDestination(decision.restoredDestination)
      setPendingDestination(decision.retainedPendingDestination)
      setDeniedReason(decision.deniedReason)
      syncWebQueryRoute(decision.route)
    },
    [apiClient, pendingDestination],
  )

  const handleTestBlockedAdminLink = useCallback(() => {
    const adminDeepLink = parseDeepLinkDestination("nilelink://admin/requests/req_staff_only_01")
    const customerSession: SessionBootstrapSnapshot = {
      status: "authenticated",
      role: "customer_admin",
      userName: "Preview Client",
      companyName: "Delta Import & Export (Preview)",
      accountStatus: "active",
    }
    setSession(customerSession)
    const decision = resolvePostBootstrapRoute({
      onboardingCompleted: true,
      session: customerSession,
      pendingDestination: adminDeepLink,
    })
    setActiveRoute(decision.route)
    setRestoredDestination(decision.restoredDestination)
    setPendingDestination(decision.retainedPendingDestination)
    setDeniedReason(decision.deniedReason)
    syncWebQueryRoute(decision.route)
  }, [])

  const persistAndSync = useCallback(async (next: UserAppPreferences) => {
    setPrefs(next)
    await saveUserPreferences(next)
  }, [])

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

  const fallbackWorkspaceRoute: WorkspaceAreaRoute =
    session.status === "authenticated"
      ? (getHomeRouteForRole(session.role) as WorkspaceAreaRoute)
      : "guest_home"

  const renderContent = () => {
    if (activeRoute === "splash") {
      return <SplashScreen locale={prefs.locale} resolvedTheme={resolvedTheme} />
    }

    if (activeRoute === "onboarding") {
      return (
        <OnboardingScreen
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onSkipToGuest={() => void completeOnboardingAndGo("guest_home")}
          onGoToSignIn={() => void completeOnboardingAndGo("auth_signin")}
          onGoToRegister={() => void completeOnboardingAndGo("auth_register")}
        />
      )
    }

    if (activeRoute === "auth_signin") {
      return (
        <SignInScreen
          apiClient={apiClient}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          pendingDestination={pendingDestination}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBackToGuest={() => navigateTo("guest_home")}
          onGoToRegister={() => navigateTo("auth_register")}
          onGoToForgotPassword={() => navigateTo("auth_forgot_password")}
          onAuthenticated={(record) => void handleAuthenticatedSession(record)}
          onRequireOtp={handleRequireOtp}
        />
      )
    }

    if (activeRoute === "auth_forgot_password") {
      return (
        <ForgotPasswordScreen
          apiClient={apiClient}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBackToSignIn={() => navigateTo("auth_signin")}
        />
      )
    }

    if (activeRoute === "auth_verify_otp" && otpChallenge) {
      return (
        <VerifyOtpScreen
          apiClient={apiClient}
          challenge={otpChallenge}
          pendingPreviewSession={pendingOtpSession}
          locale={prefs.locale}
          resolvedTheme={resolvedTheme}
          onBackToSignIn={() => {
            setOtpChallenge(null)
            navigateTo("auth_signin")
          }}
          onVerified={(record) => void handleAuthenticatedSession(record)}
        />
      )
    }

    if (
      activeRoute === "guest_home" ||
      activeRoute === "auth_register" ||
      activeRoute === "customer_home" ||
      activeRoute === "staff_home"
    ) {
      return (
        <WorkspaceShellScreen
          route={activeRoute}
          session={session}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          deniedReason={deniedReason}
          restoredDestination={restoredDestination}
          pendingDestination={pendingDestination}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onNavigate={navigateTo}
          onReplaySplash={handleReplaySplash}
          onReplayOnboarding={() => void handleReplayOnboarding()}
          onSimulateSession={handleSimulateSession}
          onTestBlockedAdminLink={handleTestBlockedAdminLink}
        />
      )
    }

    const headerTitle =
      activeRoute === "settings"
        ? t.navSettings
        : activeRoute === "diagnostics"
          ? t.navDiagnostics
          : activeRoute === "design_system"
            ? t.navDesignSystem
            : activeRoute === "shared_states"
              ? t.navSharedStates
              : t.navContract

    return (
      <View style={styles.utilityShell}>
        <AppHeader
          title={headerTitle}
          locale={prefs.locale}
          resolvedTheme={resolvedTheme}
          onBackPress={() => navigateTo(onboardingCompleted ? fallbackWorkspaceRoute : "onboarding")}
        />
        <View style={styles.screenContainer}>
          {activeRoute === "settings" ? (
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
          ) : activeRoute === "diagnostics" ? (
            <DiagnosticsScreen
              locale={prefs.locale}
              themeMode={prefs.themeMode}
              resolvedTheme={resolvedTheme}
              onChangeLocale={handleChangeLocale}
              onChangeThemeMode={handleChangeThemeMode}
            />
          ) : activeRoute === "design_system" ? (
            <DesignSystemScreen
              locale={prefs.locale}
              themeMode={prefs.themeMode}
              resolvedTheme={resolvedTheme}
              onChangeLocale={handleChangeLocale}
              onChangeThemeMode={handleChangeThemeMode}
            />
          ) : activeRoute === "shared_states" ? (
            <SharedStatesScreen
              locale={prefs.locale}
              themeMode={prefs.themeMode}
              resolvedTheme={resolvedTheme}
              onChangeLocale={handleChangeLocale}
              onChangeThemeMode={handleChangeThemeMode}
            />
          ) : (
            <ApiContractScreen
              locale={prefs.locale}
              themeMode={prefs.themeMode}
              resolvedTheme={resolvedTheme}
              onChangeLocale={handleChangeLocale}
              onChangeThemeMode={handleChangeThemeMode}
            />
          )}
        </View>
      </View>
    )
  }

  return (
    <SafeAreaProvider>
      <StatusBar style={resolvedTheme === "dark" ? "light" : "dark"} />
      <SafeAreaView
        edges={["top", "left", "right"]}
        style={[styles.appShell, { backgroundColor: palette.canvas }]}
      >
        {renderContent()}
      </SafeAreaView>
    </SafeAreaProvider>
  )
}

const styles = StyleSheet.create({
  appShell: {
    flex: 1,
  },
  utilityShell: {
    flex: 1,
  },
  screenContainer: {
    flex: 1,
  },
})
