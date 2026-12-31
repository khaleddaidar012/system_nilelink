import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { AppState, I18nManager, Linking, Platform, StyleSheet, useColorScheme, View } from "react-native"
import { StatusBar } from "expo-status-bar"
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context"
import { AppHeader } from "./src/components/ui"
import { BiometricPromptSheet } from "./src/components/auth/BiometricPromptSheet"
import { NotificationPermissionPrimer } from "./src/components/notifications/NotificationPermissionPrimer"
import { ApiContractScreen } from "./src/screens/ApiContractScreen"
import { AccountOnboardingScreen } from "./src/screens/AccountOnboardingScreen"
import { CustomerHomeScreen } from "./src/screens/CustomerHomeScreen"
import { DesignSystemScreen } from "./src/screens/DesignSystemScreen"
import { StoreAssetsShowcaseScreen } from "./src/screens/StoreAssetsShowcaseScreen"
import {
  ReleaseAcceptanceScreen,
  type ReleaseAcceptanceTab,
} from "./src/screens/ReleaseAcceptanceScreen"
import { GooglePlayReadinessScreen } from "./src/screens/GooglePlayReadinessScreen"
import { AppStoreReadinessScreen } from "./src/screens/AppStoreReadinessScreen"
import { DiagnosticsScreen } from "./src/screens/DiagnosticsScreen"
import { ForgotPasswordScreen } from "./src/screens/ForgotPasswordScreen"
import { GuestHomeScreen } from "./src/screens/GuestHomeScreen"
import { GuestQuickQuoteScreen } from "./src/screens/GuestQuickQuoteScreen"
import { GuestServiceDetailScreen } from "./src/screens/GuestServiceDetailScreen"
import { GuestServicesScreen } from "./src/screens/GuestServicesScreen"
import { GuestTrackShipmentScreen } from "./src/screens/GuestTrackShipmentScreen"
import { OnboardingScreen } from "./src/screens/OnboardingScreen"
import {
  NotificationsScreen,
  type NotificationsPreviewSimulation,
} from "./src/screens/NotificationsScreen"
import { ServiceRequestsScreen } from "./src/screens/ServiceRequestsScreen"
import { RequestDetailsScreen } from "./src/screens/RequestDetailsScreen"
import { NewRequestScreen } from "./src/screens/NewRequestScreen"
import { QuotesListScreen } from "./src/screens/QuotesListScreen"
import {
  QuoteDetailsScreen,
  type QuoteDetailPreviewSim,
} from "./src/screens/QuoteDetailsScreen"
import {
  InvoicesListScreen,
  type InvoicesListPreviewSim,
} from "./src/screens/InvoicesListScreen"
import {
  InvoiceDetailsScreen,
  type InvoiceDetailPreviewSim,
} from "./src/screens/InvoiceDetailsScreen"
import {
  DocumentsVaultScreen,
  type DocumentsPreviewSim,
} from "./src/screens/DocumentsVaultScreen"
import { CameraPermissionPrimerScreen } from "./src/screens/CameraPermissionPrimerScreen"
import {
  ScanDocumentScreen,
  type ScanDocumentPreviewSim,
} from "./src/screens/ScanDocumentScreen"
import {
  ReviewUploadDocumentScreen,
  type ReviewUploadPreviewSim,
} from "./src/screens/ReviewUploadDocumentScreen"
import {
  MessagesListScreen,
  type MessagesListPreviewSim,
} from "./src/screens/MessagesListScreen"
import {
  ChatThreadScreen,
  type ChatThreadPreviewSim,
} from "./src/screens/ChatThreadScreen"
import {
  AccountScreen,
  type AccountPreviewSim,
} from "./src/screens/AccountScreen"
import {
  CompanyInfoScreen,
  type CompanyInfoPreviewSim,
} from "./src/screens/CompanyInfoScreen"
import { SecurityScreen } from "./src/screens/SecurityScreen"
import {
  CommunicationChannelsScreen,
  type ChannelsPreviewSim,
} from "./src/screens/CommunicationChannelsScreen"
import { DeleteAccountScreen } from "./src/screens/DeleteAccountScreen"
import {
  wipeAllLocalAccountData,
  type DeleteAccountPreviewSim,
} from "./src/portal/accountDeletionCore"
import { TeamOverviewScreen } from "./src/screens/TeamOverviewScreen"
import { TeamMoreScreen } from "./src/screens/TeamMoreScreen"
import { TeamRequestsScreen } from "./src/screens/TeamRequestsScreen"
import {
  TeamManageRequestScreen,
  type DirectStageAttemptParam,
} from "./src/screens/TeamManageRequestScreen"
import { TeamDocumentReviewQueueScreen } from "./src/screens/TeamDocumentReviewQueueScreen"
import {
  TeamReviewDocumentScreen,
  type ReviewDocumentPreviewSim,
} from "./src/screens/TeamReviewDocumentScreen"
import {
  TeamClientsScreen,
  type TeamClientsPreviewSim,
} from "./src/screens/TeamClientsScreen"
import {
  TeamCreateQuoteScreen,
  type CreateQuotePreviewSim,
} from "./src/screens/TeamCreateQuoteScreen"
import {
  TeamAccountingScreen,
  type AccountingSubView,
} from "./src/screens/TeamAccountingScreen"
import { StaffPermissionsAccessScreen } from "./src/screens/StaffPermissionsAccessScreen"
import { CompanySubAccountsScreen } from "./src/screens/CompanySubAccountsScreen"
import { StaffWhatsAppInboxScreen } from "./src/screens/StaffWhatsAppInboxScreen"
import { StaffMailboxScreen } from "./src/screens/StaffMailboxScreen"
import { StaffExternalQuotationsScreen } from "./src/screens/StaffExternalQuotationsScreen"
import {
  EXTERNAL_QUOTATIONS_POLL_MS,
  parseExternalQuotationsCountResponse,
  type ExternalQuotesPreviewSim,
} from "./src/staff/externalQuotationsCore"
import {
  MAILBOX_POLL_INTERVAL_MS,
  parseMailboxStatusResponse,
  type MailboxPreviewSim,
  type MailboxViewMode,
} from "./src/staff/mailboxCore"
import type { MailboxSendProgressPreviewSim } from "./src/staff/mailboxSendProgressCore"
import type { MailEnableDeliveryPreviewSim } from "./src/staff/mailEnableDeliveryCore"
import type {
  PermissionsPreviewRolePreset,
  SubAccountPreviewSim,
} from "./src/staff/teamPermissionsCore"
import {
  INITIAL_PRESERVED_WHATSAPP_INBOX_SNAPSHOT,
  isValidWhatsAppFilter,
  WHATSAPP_SUMMARY_POLL_MS,
  type PreservedWhatsAppInboxSnapshot,
  type WhatsAppActionPreviewSim,
  type WhatsAppInboxPreviewSim,
  type WhatsAppReplyPreviewSim,
} from "./src/staff/whatsappInboxCore"
import type { WhatsAppVoicePreviewSim } from "./src/staff/whatsappVoiceCore"
import type { WhatsAppAttachmentPreviewSim } from "./src/staff/whatsappAttachmentCore"
import type {
  AccountingCategory,
  AccountingRolePreset,
} from "./src/staff/teamAccountingCore"
import {
  createIsolatedWebPreviewManageRequest,
  INITIAL_PRESERVED_TEAM_REQUESTS_SNAPSHOT,
  type PreservedTeamRequestsSnapshot,
  type TeamRequestDetailBundle,
} from "./src/staff/teamRequestsCore"
import type { MilestonePreviewSim } from "./src/components/staff/UpdateMilestoneSheet"
import {
  createIsolatedWebPreviewReviewQueue,
  type ReviewQueueDocumentItem,
} from "./src/staff/documentReviewCore"
import {
  createIsolatedWebPreviewStaffOverview,
  resolveStaffCapabilities,
  type StaffOverviewSnapshot,
  type TeamPreviewRolePreset,
} from "./src/staff/teamOverviewCore"
import type { PortalProfileBundle } from "./src/portal/profileCore"
import {
  resolveEffectiveTheme,
  shouldRecheckNotificationPermissionOnResume,
} from "./src/portal/settingsCore"
import { mobileChatDraftStore } from "./src/portal/chatStorage"
import type {
  DocumentScopeKind,
  DocumentUploadContext,
} from "./src/portal/documentsCore"
import {
  DEFAULT_DOCUMENT_QUAD,
  resolveCameraPrimerFlow,
  type CameraPermissionState,
  type ScannedDocumentCandidate,
} from "./src/scanner/documentScannerCore"
import {
  checkCameraPermission,
  loadCameraPrimerState,
  revokeTemporaryLocalUri,
} from "./src/scanner/cameraRuntime"
import { RegisterCompanyScreen } from "./src/screens/RegisterCompanyScreen"
import { SettingsScreen } from "./src/screens/SettingsScreen"
import { LegalDocumentScreen } from "./src/screens/LegalDocumentScreen"
import { isLegalPageKey, type LegalPageKey } from "./src/portal/legalPagesCore"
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
import { clearSafeRegistrationDraft } from "./src/auth/registrationDraftStorage"
import type { RegistrationStep } from "./src/auth/registrationCore"
import type {
  AccountOnboardingStage,
  OnboardingDocumentRecord,
} from "./src/auth/accountOnboardingCore"
import {
  detectBiometricCapability,
  promptNativeBiometricAuth,
} from "./src/auth/biometricRuntime"
import {
  mobileBiometricManager,
  maskEmailForBiometricSheet,
  type BiometricBindingRecord,
  type BiometricCapabilityInfo,
} from "./src/auth/biometricStorage"
import type { GuestRegistrationPrefill } from "./src/guest/quickQuoteCore"
import {
  createCleanGuestNavigationContext,
  getServiceByKey,
  resolveQuoteServiceHandoff,
  type GuestNavigationContext,
  type PortalRequestServiceKey,
} from "./src/guest/servicesCatalogCore"
import {
  INITIAL_PRESERVED_REQUESTS_SNAPSHOT,
  type PreservedRequestsViewSnapshot,
} from "./src/portal/serviceRequestsCore"
import {
  createEmptyNewRequestDraft,
  type CreatedPortalRequestResult,
  type NewRequestDraftState,
  type NewRequestWizardStep,
} from "./src/portal/newRequestCore"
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
  clearPresentedNotificationsForAccountSwitch,
  getInitialNotificationDeepLink,
  initializePlatformNotificationChannels,
  readOsNotificationPermission,
  registerForegroundNotificationHandler,
  requestOsNotificationPermission,
  subscribeToNativePushTokenRotation,
  subscribeToNotificationTapResponses,
  type NotificationTapPayload,
  type PermissionState,
} from "./src/notifications/expoNotificationsRuntime"
import { resolveNotificationTapForActiveAccount } from "./src/notifications/staffNotificationRoutingCore"
import { openDeviceNotificationSettings } from "./src/notifications/deviceSettings"
import { createMobilePushRegistrationManager } from "./src/notifications/pushRegistrationStorage"
import type { PushRegistrationSyncContext } from "./src/notifications/pushRegistrationCore"
import { ANDROID_CHANNELS, type SoundChoice } from "./src/notifications/soundConfig"
import { isRtlLocale, TRANSLATIONS, type AppLocale } from "./src/i18n/translations"
import { getPalette, type ResolvedTheme, type ThemeMode } from "./src/theme/tokens"
import { NileLinkMobileApiClient } from "./src/services/apiClient"

const VALID_QUERY_ROUTES = new Set<AppRouteId>([
  "splash",
  "onboarding",
  "guest_home",
  "guest_services",
  "guest_service_detail",
  "guest_quote",
  "guest_track",
  "auth_signin",
  "auth_verify_otp",
  "auth_forgot_password",
  "auth_register",
  "account_onboarding",
  "notif_permission",
  "portal_notifications",
  "portal_requests",
  "portal_request_detail",
  "portal_new_request",
  "portal_quotes",
  "portal_quote_detail",
  "portal_invoices",
  "portal_invoice_detail",
  "portal_documents",
  "portal_camera_permission",
  "portal_scan_document",
  "portal_document_review_upload",
  "portal_messages",
  "portal_chat",
  "portal_account",
  "portal_company_info",
  "portal_security",
  "portal_communication_channels",
  "portal_sub_accounts",
  "portal_delete_account",
  "customer_home",
  "staff_home",
  "staff_requests",
  "staff_manage_request",
  "staff_documents",
  "staff_review_document",
  "staff_customers",
  "staff_create_quote",
  "staff_accounting",
  "staff_whatsapp_inbox",
  "staff_mailbox",
  "staff_external_quotations",
  "staff_permissions_access",
  "staff_more",
  "settings",
  "legal_document",
  "diagnostics",
  "design_system",
  "store_assets",
  "release_acceptance",
  "google_play_readiness",
  "app_store_readiness",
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
    if (raw === "store_assets" || raw === "store-assets" || raw === "store_delivery") return "store_assets"
    if (
      raw === "release_acceptance" ||
      raw === "release-acceptance" ||
      raw === "acceptance" ||
      raw === "mob-058" ||
      raw === "mob_058" ||
      raw === "notifications_qa"
    ) {
      return "release_acceptance"
    }
    if (raw === "google_play_readiness" || raw === "google-play" || raw === "play_readiness") return "google_play_readiness"
    if (raw === "app_store_readiness" || raw === "app-store" || raw === "ios_readiness") return "app_store_readiness"
    if (raw === "forgot-password" || raw === "forgot_password") return "auth_forgot_password"
    if (raw === "biometric_prompt" || raw === "face-id" || raw === "biometrics") return "auth_signin"
    if (raw === "notif_permission" || raw === "notifications_permission" || raw === "push_permission") {
      return "notif_permission"
    }
    if (raw === "notifications" || raw === "portal_notifications") {
      return "portal_notifications"
    }
    if (raw === "requests" || raw === "portal_requests" || raw === "service_requests") {
      return "portal_requests"
    }
    if (raw === "request_detail" || raw === "portal_request_detail" || raw === "request_details") {
      return "portal_request_detail"
    }
    if (raw === "new_request" || raw === "portal_new_request") {
      return "portal_new_request"
    }
    if (raw === "quotes" || raw === "portal_quotes") {
      return "portal_quotes"
    }
    if (raw === "quote_detail" || raw === "portal_quote_detail" || raw === "quote_details") {
      return "portal_quote_detail"
    }
    if (raw === "invoices" || raw === "portal_invoices") {
      return "portal_invoices"
    }
    if (raw === "invoice_detail" || raw === "portal_invoice_detail" || raw === "invoice_details") {
      return "portal_invoice_detail"
    }
    if (raw === "documents" || raw === "portal_documents" || raw === "docs") {
      return "portal_documents"
    }
    if (raw === "camera_permission" || raw === "perm_camera" || raw === "portal_camera_permission") {
      return "portal_camera_permission"
    }
    if (raw === "scan_document" || raw === "scan" || raw === "portal_scan_document") {
      return "portal_scan_document"
    }
    if (
      raw === "review_upload" ||
      raw === "upload_review" ||
      raw === "portal_document_review_upload"
    ) {
      return "portal_document_review_upload"
    }
    if (raw === "messages" || raw === "portal_messages") {
      return "portal_messages"
    }
    if (raw === "chat" || raw === "portal_chat") {
      return "portal_chat"
    }
    if (raw === "account" || raw === "profile" || raw === "portal_account") {
      return "portal_account"
    }
    if (raw === "company_info" || raw === "company" || raw === "portal_company_info") {
      return "portal_company_info"
    }
    if (raw === "security" || raw === "change_password" || raw === "portal_security") {
      return "portal_security"
    }
    if (
      raw === "channels" ||
      raw === "communication_channels" ||
      raw === "portal_communication_channels"
    ) {
      return "portal_communication_channels"
    }
    if (raw === "delete_account" || raw === "delete-account" || raw === "portal_delete_account") {
      return "portal_delete_account"
    }
    if (
      raw === "legal_document" ||
      raw === "legal" ||
      raw === "privacy-policy" ||
      raw === "privacy_policy" ||
      raw === "terms" ||
      raw === "data-deletion" ||
      raw === "data_deletion" ||
      raw === "mob-057"
    ) {
      return "legal_document"
    }
    if (
      raw === "team_overview" ||
      raw === "team" ||
      raw === "staff_overview" ||
      raw === "staff_home"
    ) {
      return "staff_home"
    }
    if (
      raw === "team_documents" ||
      raw === "document_review" ||
      raw === "doc_review_queue" ||
      raw === "staff_documents"
    ) {
      return "staff_documents"
    }
    if (
      raw === "team_review_document" ||
      raw === "review_document" ||
      raw === "staff_review_document"
    ) {
      return "staff_review_document"
    }
    if (
      raw === "team_clients" ||
      raw === "team_customers" ||
      raw === "staff_customers" ||
      raw === "clients"
    ) {
      return "staff_customers"
    }
    if (
      raw === "team_create_quote" ||
      raw === "create_quote" ||
      raw === "staff_create_quote"
    ) {
      return "staff_create_quote"
    }
    if (
      raw === "team_accounting" ||
      raw === "accounting" ||
      raw === "staff_accounting"
    ) {
      return "staff_accounting"
    }
    if (
      raw === "staff_whatsapp_inbox" ||
      raw === "team_whatsapp" ||
      raw === "whatsapp_inbox" ||
      raw === "whatsapp" ||
      raw === "mob-044"
    ) {
      return "staff_whatsapp_inbox"
    }
    if (
      raw === "staff_mailbox" ||
      raw === "team_mailbox" ||
      raw === "mailbox" ||
      raw === "email" ||
      raw === "mob-051" ||
      raw === "mob-059" ||
      raw === "mob_059" ||
      raw === "mailenable_delivery"
    ) {
      return "staff_mailbox"
    }
    if (
      raw === "staff_external_quotations" ||
      raw === "external_quotations" ||
      raw === "external-quotations" ||
      raw === "external_quotes" ||
      raw === "mob-056"
    ) {
      return "staff_external_quotations"
    }
    if (
      raw === "staff_permissions" ||
      raw === "staff_permissions_access" ||
      raw === "team_permissions" ||
      raw === "permissions" ||
      raw === "mob-043"
    ) {
      return "staff_permissions_access"
    }
    if (
      raw === "sub_accounts" ||
      raw === "sub-accounts" ||
      raw === "portal_sub_accounts"
    ) {
      return "portal_sub_accounts"
    }
    if (raw === "team_more" || raw === "staff_more") {
      return "staff_more"
    }
    if (raw === "team_requests" || raw === "staff_requests") {
      return "staff_requests"
    }
    if (
      raw === "team_manage_request" ||
      raw === "staff_manage_request" ||
      raw === "team_request_detail" ||
      raw === "update_milestone" ||
      raw === "team_update_milestone"
    ) {
      return "staff_manage_request"
    }
    if (
      raw === "verify_contact" ||
      raw === "setup_checklist" ||
      raw === "under_review" ||
      raw === "account_verified"
    ) {
      return "account_onboarding"
    }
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

function getInitialAppPreferences(): UserAppPreferences {
  if (Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis) {
    try {
      const qp = new URLSearchParams(
        ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
      )
      const localeParam = qp.get("locale")
      const themeParam = qp.get("theme")
      return {
        ...DEFAULT_USER_APP_PREFERENCES,
        locale: localeParam === "en" || localeParam === "ar" ? localeParam : DEFAULT_USER_APP_PREFERENCES.locale,
        themeMode:
          themeParam === "light" || themeParam === "dark" || themeParam === "system"
            ? themeParam
            : DEFAULT_USER_APP_PREFERENCES.themeMode,
      }
    } catch {
      return DEFAULT_USER_APP_PREFERENCES
    }
  }
  return DEFAULT_USER_APP_PREFERENCES
}

export default function App() {
  const systemScheme = useColorScheme()
  const [prefs, setPrefs] = useState<UserAppPreferences>(getInitialAppPreferences)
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
  const [activeAuthRecord, setActiveAuthRecord] = useState<AuthenticatedSessionRecord | null>(null)
  const [guestNav, setGuestNav] = useState<GuestNavigationContext>(() =>
    createCleanGuestNavigationContext(),
  )
  const [registrationPrefill, setRegistrationPrefill] = useState<GuestRegistrationPrefill | null>(
    null,
  )
  const [initialRegisterStep, setInitialRegisterStep] = useState<RegistrationStep>(1)
  const [previewOnboardingStage, setPreviewOnboardingStage] =
    useState<AccountOnboardingStage | null>(null)
  const [previewSimulateFinancialsError, setPreviewSimulateFinancialsError] = useState(false)
  const [notifPrimerVisible, setNotifPrimerVisible] = useState(false)
  const [notifPrimerBusy, setNotifPrimerBusy] = useState(false)
  const [notifPrimerStatus, setNotifPrimerStatus] = useState<string | null>(null)
  const [notifPrimerError, setNotifPrimerError] = useState<string | null>(null)
  const [previewNotifState, setPreviewNotifState] = useState<PermissionState | null>(null)
  const [previewNotifSim, setPreviewNotifSim] = useState<NotificationsPreviewSimulation>("normal")
  const [activeNotificationDeepLink, setActiveNotificationDeepLink] = useState<string | null>(null)
  const [preservedRequestsState, setPreservedRequestsState] =
    useState<PreservedRequestsViewSnapshot>(INITIAL_PRESERVED_REQUESTS_SNAPSHOT)
  const [previewRequestsFiltersOpen, setPreviewRequestsFiltersOpen] = useState(false)
  const [previewRequestsEmptyAccount, setPreviewRequestsEmptyAccount] = useState(false)
  const [activeRequestDetailId, setActiveRequestDetailId] = useState<string>("req_prev_0041")
  const [requestDetailReturnRoute, setRequestDetailReturnRoute] = useState<"customer_home" | "portal_requests">("portal_requests")
  const [previewRequestDetailMode, setPreviewRequestDetailMode] = useState<"full" | "no_ucr">("full")
  const [newRequestDraft, setNewRequestDraft] = useState<NewRequestDraftState>(() => createEmptyNewRequestDraft())
  const [newRequestInitialStep, setNewRequestInitialStep] = useState<NewRequestWizardStep>(1)
  const [newRequestSubmittedPreview, setNewRequestSubmittedPreview] = useState<CreatedPortalRequestResult | null>(null)
  const [newRequestReturnRoute, setNewRequestReturnRoute] = useState<"customer_home" | "portal_requests">("portal_requests")
  const [activeQuoteDetailId, setActiveQuoteDetailId] = useState<string>("qt_prev_0019")
  const [quoteDetailReturnRoute, setQuoteDetailReturnRoute] = useState<"portal_quotes" | "portal_request_detail" | "customer_home">("portal_quotes")
  const [previewQuoteDetailSim, setPreviewQuoteDetailSim] = useState<QuoteDetailPreviewSim>("active")
  const [previewQuoteInitialSheet, setPreviewQuoteInitialSheet] = useState<"accept" | "decline" | null>(null)
  const [previewQuoteSimulateConflict, setPreviewQuoteSimulateConflict] = useState(false)
  const [quotesRefreshNonce, setQuotesRefreshNonce] = useState(0)
  const [previewQuoteStatusOverrides, setPreviewQuoteStatusOverrides] = useState<
    Record<string, "accepted" | "partially_accepted" | "rejected">
  >({})
  const [quotesActionBanner, setQuotesActionBanner] = useState<string | null>(null)
  const [activeInvoiceDetailId, setActiveInvoiceDetailId] = useState<string>("inv_prev_0041")
  const [invoiceDetailReturnRoute, setInvoiceDetailReturnRoute] = useState<
    "portal_invoices" | "portal_request_detail" | "customer_home"
  >("portal_invoices")
  const [previewInvoicesListSim, setPreviewInvoicesListSim] =
    useState<InvoicesListPreviewSim>("normal")
  const [previewInvoiceDetailSim, setPreviewInvoiceDetailSim] =
    useState<InvoiceDetailPreviewSim>("normal")
  const [documentsScopeTab, setDocumentsScopeTab] = useState<DocumentScopeKind>("account")
  const [focusedDocumentId, setFocusedDocumentId] = useState<string | null>(null)
  const [previewDocumentsSim, setPreviewDocumentsSim] = useState<DocumentsPreviewSim>("normal")
  const [activeUploadContext, setActiveUploadContext] = useState<DocumentUploadContext | null>(null)
  const [uploadReturnOrigin, setUploadReturnOrigin] = useState<
    "portal_documents" | "account_onboarding" | "portal_request_detail"
  >("portal_documents")
  const [cameraPermState, setCameraPermState] = useState<CameraPermissionState>("undetermined")
  const [cameraPromptedBefore, setCameraPromptedBefore] = useState(false)
  const [previewScanSim, setPreviewScanSim] = useState<ScanDocumentPreviewSim>("viewfinder")
  const [previewReviewUploadSim, setPreviewReviewUploadSim] =
    useState<ReviewUploadPreviewSim>("normal")
  const [scannedCandidateHandoff, setScannedCandidateHandoff] =
    useState<ScannedDocumentCandidate | null>(null)
  const [documentsUploadBanner, setDocumentsUploadBanner] = useState<string | null>(null)
  const [onboardingUploadedDocs, setOnboardingUploadedDocs] = useState<OnboardingDocumentRecord[]>(
    [],
  )
  const [previewMessagesSim, setPreviewMessagesSim] = useState<MessagesListPreviewSim>("normal")
  const [activeChatConversationId, setActiveChatConversationId] = useState<string>("conv_prev_ops_1")
  const [activeChatTitle, setActiveChatTitle] = useState<string | undefined>(undefined)
  const [chatReturnRoute, setChatReturnRoute] = useState<"portal_messages" | "customer_home">(
    "portal_messages",
  )
  const [previewChatSim, setPreviewChatSim] = useState<ChatThreadPreviewSim>("normal")
  const [previewAccountSim, setPreviewAccountSim] = useState<AccountPreviewSim>("normal")
  const [previewCompanyInfoSim, setPreviewCompanyInfoSim] =
    useState<CompanyInfoPreviewSim>("admin")
  const [cachedProfileForCompany, setCachedProfileForCompany] =
    useState<PortalProfileBundle | null>(null)
  const [previewChannelsSim, setPreviewChannelsSim] = useState<ChannelsPreviewSim>("normal")
  const [channelsReturnRoute, setChannelsReturnRoute] = useState<
    "portal_account" | "portal_security"
  >("portal_account")
  const [cachedStaffOverview, setCachedStaffOverview] = useState<StaffOverviewSnapshot | null>(null)
  const [previewTeamRolePreset, setPreviewTeamRolePreset] =
    useState<TeamPreviewRolePreset>("super_admin")
  const [previewPermissionsRole, setPreviewPermissionsRole] =
    useState<PermissionsPreviewRolePreset>("ops_wa_agent")
  const [previewSubAccountsSim, setPreviewSubAccountsSim] =
    useState<SubAccountPreviewSim>("main")
  const [preservedWhatsAppInbox, setPreservedWhatsAppInbox] =
    useState<PreservedWhatsAppInboxSnapshot>(INITIAL_PRESERVED_WHATSAPP_INBOX_SNAPSHOT)
  const [previewWhatsAppSim, setPreviewWhatsAppSim] =
    useState<WhatsAppInboxPreviewSim>("authorized")
  const [previewWhatsAppOpenId, setPreviewWhatsAppOpenId] = useState<string | null>(null)
  const [previewWhatsAppReplySim, setPreviewWhatsAppReplySim] =
    useState<WhatsAppReplyPreviewSim>("normal")
  const [previewWhatsAppDiagMsgId, setPreviewWhatsAppDiagMsgId] = useState<number | null>(null)
  const [previewWhatsAppVoiceSim, setPreviewWhatsAppVoiceSim] =
    useState<WhatsAppVoicePreviewSim>("normal")
  const [previewWhatsAppAttachSim, setPreviewWhatsAppAttachSim] =
    useState<WhatsAppAttachmentPreviewSim>("normal")
  const [previewWhatsAppActionSim, setPreviewWhatsAppActionSim] =
    useState<WhatsAppActionPreviewSim>("normal")
  const [whatsAppReturnRoute, setWhatsAppReturnRoute] = useState<"staff_home" | "staff_more">(
    "staff_home",
  )
  const [whatsAppUnreadCount, setWhatsAppUnreadCount] = useState<number>(
    Platform.OS === "web" ? 4 : 0,
  )
  const [mailboxReturnRoute, setMailboxReturnRoute] = useState<"staff_home" | "staff_more">(
    "staff_home",
  )
  const [mailboxUnreadCount, setMailboxUnreadCount] = useState<number>(
    Platform.OS === "web" ? 2 : 0,
  )
  const [previewMailboxSim, setPreviewMailboxSim] = useState<MailboxPreviewSim>("connected")
  const [previewMailboxFolder, setPreviewMailboxFolder] = useState<string>("INBOX")
  const [previewMailboxMode, setPreviewMailboxMode] = useState<MailboxViewMode>("chat")
  const [previewMailboxSettings, setPreviewMailboxSettings] = useState<boolean>(false)
  const [previewMailboxOpenUid, setPreviewMailboxOpenUid] = useState<number | null>(null)
  const [previewMailboxReader, setPreviewMailboxReader] = useState<"none" | "fullscreen" | "print">("none")
  const [previewMailboxCompose, setPreviewMailboxCompose] = useState<"none" | "new" | "reply" | "reply_all">("none")
  const [previewMailboxComposeSim, setPreviewMailboxComposeSim] = useState<"normal" | "two_replies" | "uncertain">("normal")
  const [previewMailboxSigOpen, setPreviewMailboxSigOpen] = useState<boolean>(false)
  const [previewMailboxPersonalActive, setPreviewMailboxPersonalActive] = useState<boolean>(false)
  const [previewMailboxEditPersonal, setPreviewMailboxEditPersonal] = useState<boolean>(false)
  const [previewMailboxProgressSim, setPreviewMailboxProgressSim] =
    useState<MailboxSendProgressPreviewSim>("none")
  const [previewMailboxDeliverySim, setPreviewMailboxDeliverySim] =
    useState<MailEnableDeliveryPreviewSim>("none")
  const [externalQuotesReturnRoute, setExternalQuotesReturnRoute] = useState<
    "staff_home" | "staff_more"
  >("staff_home")
  const [externalQuotesUnreadCount, setExternalQuotesUnreadCount] = useState<number>(
    Platform.OS === "web" ? 2 : 0,
  )
  const [previewExternalQuotesSim, setPreviewExternalQuotesSim] =
    useState<ExternalQuotesPreviewSim>("two_new")
  const [preservedTeamRequests, setPreservedTeamRequests] =
    useState<PreservedTeamRequestsSnapshot>(INITIAL_PRESERVED_TEAM_REQUESTS_SNAPSHOT)
  const [activeTeamManageRequestId, setActiveTeamManageRequestId] =
    useState<string>("req_team_0049")
  const [teamRequestsRefreshNonce, setTeamRequestsRefreshNonce] = useState<number>(0)
  const [directStageAttemptParam, setDirectStageAttemptParam] =
    useState<DirectStageAttemptParam | null>(null)
  const [previewOpenMilestoneSheet, setPreviewOpenMilestoneSheet] = useState<boolean>(false)
  const [previewMilestoneSim, setPreviewMilestoneSim] = useState<MilestonePreviewSim>("normal")
  const [activeReviewDocument, setActiveReviewDocument] =
    useState<ReviewQueueDocumentItem | null>(null)
  const [processedReviewDocIds, setProcessedReviewDocIds] = useState<string[]>([])
  const [reviewQueueBanner, setReviewQueueBanner] = useState<{
    tone: "positive" | "warning"
    message: string
  } | null>(null)
  const [reviewQueueRefreshNonce, setReviewQueueRefreshNonce] = useState<number>(0)
  const [previewReviewDocSim, setPreviewReviewDocSim] =
    useState<ReviewDocumentPreviewSim>("normal")
  const [previewClientsSim, setPreviewClientsSim] = useState<TeamClientsPreviewSim>("normal")
  const [previewClientsInitialQuery, setPreviewClientsInitialQuery] = useState<string>("")
  const [activeQuoteRequestBundle, setActiveQuoteRequestBundle] =
    useState<TeamRequestDetailBundle | null>(null)
  const [previewCreateQuoteSim, setPreviewCreateQuoteSim] =
    useState<CreateQuotePreviewSim>("normal")
  const [accountingReturnRoute, setAccountingReturnRoute] = useState<"staff_home" | "staff_more">("staff_home")
  const [previewAccountingView, setPreviewAccountingView] = useState<AccountingSubView>("overview")
  const [previewAccountingCategory, setPreviewAccountingCategory] = useState<AccountingCategory>("suppliers")
  const [previewAccountingMultiPage, setPreviewAccountingMultiPage] = useState<boolean>(false)
  const [previewAccountingRolePreset, setPreviewAccountingRolePreset] =
    useState<AccountingRolePreset>("super_admin")
  const [previewDeleteAccountSim, setPreviewDeleteAccountSim] =
    useState<DeleteAccountPreviewSim>("sub_account")
  const [settingsReturnRoute, setSettingsReturnRoute] = useState<AppRouteId | null>(null)
  const [activeLegalPage, setActiveLegalPage] = useState<LegalPageKey>("privacy-policy")
  const [legalReturnRoute, setLegalReturnRoute] = useState<AppRouteId>("settings")
  const [releaseAcceptanceTab, setReleaseAcceptanceTab] = useState<ReleaseAcceptanceTab>("journeys")
  const appStateRef = useRef<string>(AppState.currentState || "active")
  const [biometricCapability, setBiometricCapability] = useState<BiometricCapabilityInfo>({
    available: false,
    enrolled: false,
    hardwareType: "none",
  })
  const [biometricBinding, setBiometricBinding] = useState<BiometricBindingRecord | null>(null)
  const [biometricSheetMode, setBiometricSheetMode] = useState<"enroll" | "unlock" | null>(null)
  const [biometricBusy, setBiometricBusy] = useState(false)
  const [biometricError, setBiometricError] = useState<string | null>(null)
  const [biometricInfo, setBiometricInfo] = useState<string | null>(null)
  const [signInBiometricNotice, setSignInBiometricNotice] = useState<{
    tone: "danger" | "warning" | "info" | "positive"
    message: string
  } | null>(null)
  const [bootNonce, setBootNonce] = useState(0)

  const prefsRef = useRef(prefs)
  prefsRef.current = prefs
  const apiClient = useMemo(() => new NileLinkMobileApiClient(), [])
  const pushRegistrationManager = useMemo(
    () => createMobilePushRegistrationManager(apiClient),
    [apiClient],
  )

  const buildPushSyncContext = useCallback(
    (userId: string): PushRegistrationSyncContext => ({
      userId,
      platform: Platform.OS === "ios" ? "ios" : "android",
      channelVersion: ANDROID_CHANNELS.schemaVersion,
      soundEnabled: prefsRef.current.sound.soundEnabled,
      soundChoice: prefsRef.current.sound.soundChoice,
      locale: prefsRef.current.locale,
    }),
    [],
  )

  const maybePromptNotificationsAfterAuth = useCallback(
    async (userId: string) => {
      if (Platform.OS === "web") return
      const check = await pushRegistrationManager.shouldPromptAfterAuth(userId)
      setPermissionState(check.permission)
      if (check.permission === "granted") {
        await pushRegistrationManager
          .ensureRegisteredOnce(buildPushSyncContext(userId))
          .catch(() => setSyncWarning(true))
        return
      }
      if (check.shouldShowPrimer) {
        setNotifPrimerError(null)
        setNotifPrimerStatus(null)
        setNotifPrimerVisible(true)
      }
    },
    [buildPushSyncContext, pushRegistrationManager],
  )

  const resolvedTheme: ResolvedTheme = resolveEffectiveTheme(prefs.themeMode, systemScheme)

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

      try {
      const [loadedPrefs, savedOnboarding, savedPendingUrl, bioCap, bioState] = await Promise.all([
        loadUserPreferences(),
        loadOnboardingCompleted(),
        loadPendingDeepLink(),
        detectBiometricCapability(),
        mobileBiometricManager.loadState(),
      ])

      const [channelReport, perm] = await Promise.all([
        initializePlatformNotificationChannels(loadedPrefs.locale).catch(() => null),
        readOsNotificationPermission().catch(() => "undetermined" as PermissionState),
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
      let activePrefsScope = "guest"
      if (Platform.OS !== "web") {
        try {
          const me = await apiClient.getAuthMe()
          const verified = extractSessionFromAuthMe(me)
          if (verified) {
            await saveSessionMetadata(verified)
            if (active) setActiveAuthRecord(verified)
            activePrefsScope = verified.userId
            nextPrefs = await loadUserPreferences(verified.userId)
            resolvedSession = {
              status: "authenticated",
              role: verified.role,
              userName: `${verified.firstName} ${verified.lastName}`.trim(),
              companyName: verified.companyName,
              accountStatus: verified.accountStatus,
            }
            if (perm === "granted") {
              void pushRegistrationManager
                .ensureRegisteredOnce({
                  userId: verified.userId,
                  platform: Platform.OS === "ios" ? "ios" : "android",
                  channelVersion: ANDROID_CHANNELS.schemaVersion,
                  soundEnabled: nextPrefs.sound.soundEnabled,
                  soundChoice: nextPrefs.sound.soundChoice,
                  locale: nextPrefs.locale,
                })
                .catch(() => {
                  if (active) setSyncWarning(true)
                })
            }
          } else {
            await clearSessionMetadata()
          }
        } catch {
          // Expired / missing / offline session falls back safely to unauthenticated without leaking data.
          resolvedSession = { status: "unauthenticated", role: null }
        }
      }
      if (channelReport?.inheritedMutedPreference && nextPrefs.sound.soundEnabled) {
        nextPrefs = {
          ...nextPrefs,
          sound: {
            ...nextPrefs.sound,
            soundEnabled: false,
            soundChoice: "silent",
            updatedAt: new Date().toISOString(),
          },
        }
        await saveUserPreferences(nextPrefs, activePrefsScope)
      }

      const earlyRequestedWebRoute = Platform.OS === "web" && bootNonce === 0 ? readRequestedWebRoute() : null
      const shouldWaitSplash =
        Platform.OS !== "web" || earlyRequestedWebRoute === null || earlyRequestedWebRoute === "splash"
      if (shouldWaitSplash) {
        const elapsed = Date.now() - startedAt
        const remainingSplashMs = Math.max(0, SPLASH_DURATION_MS - elapsed)
        if (remainingSplashMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, remainingSplashMs))
        }
      }

      if (!active) return

      // MOB-036: Allow explicit web preview locale & theme overrides (`?locale=en|ar&theme=light|dark`)
      if (Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis) {
        const qp = new URLSearchParams(
          ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
        )
        const localeParam = qp.get("locale")
        const themeParam = qp.get("theme")
        if (localeParam === "en" || localeParam === "ar") {
          nextPrefs = { ...nextPrefs, locale: localeParam }
        }
        if (themeParam === "light" || themeParam === "dark" || themeParam === "system") {
          nextPrefs = { ...nextPrefs, themeMode: themeParam }
        }
      }

      setPrefs(nextPrefs)
      setPermissionState(perm)
      setOnboardingCompleted(savedOnboarding)
      setBiometricCapability(bioCap)
      setBiometricBinding(bioState.binding)
      setSession(resolvedSession)

      // MOB-016 & MOB-058: Capture cold-start deep links from OS notification tap or external URL,
      // verifying active account ownership so Account B never opens Account A's launch notification.
      let coldStartUrl = savedPendingUrl
      if (Platform.OS !== "web" && !coldStartUrl) {
        const [initialNotif, initialUrl] = await Promise.all([
          getInitialNotificationDeepLink(),
          Linking.getInitialURL().catch(() => null),
        ])
        const activeUid = activePrefsScope !== "guest" ? activePrefsScope : null
        const wrongAccountLaunch =
          Boolean(initialNotif?.targetUserId) &&
          Boolean(activeUid) &&
          initialNotif?.targetUserId !== activeUid
        if (wrongAccountLaunch) {
          void clearPresentedNotificationsForAccountSwitch()
          coldStartUrl = null
        } else {
          coldStartUrl = initialNotif?.deepLink ?? initialUrl ?? null
        }
      }

      const parsedPending = coldStartUrl ? parseDeepLinkDestination(coldStartUrl) : null
      const requestedWebRoute = bootNonce === 0 ? readRequestedWebRoute() : null
      const rawScreenParam =
        Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis
          ? new URLSearchParams(
              ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
            ).get("screen")
          : null

      const isStoreDemo =
        Platform.OS === "web" &&
        typeof globalThis !== "undefined" &&
        "location" in globalThis &&
        new URLSearchParams(
          ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
        ).get("store_demo") === "1"
      const previewCustomerSession = (accountStatus = "active"): SessionBootstrapSnapshot =>
        isStoreDemo
          ? {
              status: "authenticated",
              role: "customer_admin",
              userName: nextPrefs.locale === "ar" ? "نادية حسن" : "Nadia Hassan",
              companyName: nextPrefs.locale === "ar" ? "شركة الدلتا للتجارة" : "Delta Trade Exports",
              accountStatus,
            }
          : {
              status: "authenticated",
              role: "customer_admin",
              userName: "معاذ الزناتي",
              companyName: "Zanaty Company",
              accountStatus,
            }

      // Hold Splash on web only when explicitly requested via ?screen=splash for visual review.
      if (requestedWebRoute === "splash") {
        setActiveRoute("splash")
        return
      }

      // MOB-058 direct preview shortcut for Mobile Notifications & Final QA dashboard
      if (
        rawScreenParam === "mob-058" ||
        rawScreenParam === "mob_058" ||
        rawScreenParam === "notifications_qa" ||
        rawScreenParam === "release_acceptance" ||
        rawScreenParam === "release-acceptance" ||
        rawScreenParam === "acceptance"
      ) {
        const tabParam =
          Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis
            ? new URLSearchParams(
                ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
              ).get("tab")
            : null
        const nextTab: ReleaseAcceptanceTab =
          rawScreenParam === "mob-058" ||
          rawScreenParam === "mob_058" ||
          rawScreenParam === "notifications_qa" ||
          tabParam === "mob058" ||
          tabParam === "mob-058"
            ? "mob058"
            : tabParam === "matrix" || tabParam === "rollout" || tabParam === "journeys"
              ? tabParam
              : "journeys"
        setReleaseAcceptanceTab(nextTab)
        setActiveRoute("release_acceptance")
        return
      }

      // MOB-006 direct preview shortcut: open Face ID sheet over Sign In screen (exact Figma 4:54787)
      if (rawScreenParam === "biometric_prompt" || rawScreenParam === "face-id" || rawScreenParam === "biometrics") {
        const previewRec: AuthenticatedSessionRecord = {
          userId: "usr_preview_biometric",
          email: "client@alexexport.test",
          role: "customer_admin",
          firstName: "Mohamed",
          lastName: "Preview",
          status: "active",
          customerId: "cust_preview_a",
          companyName: "Alexandria Exporting (Preview)",
          accountStatus: "active",
        }
        setActiveAuthRecord(previewRec)
        setActiveRoute("auth_signin")
        setBiometricError(null)
        setBiometricInfo(null)
        setBiometricSheetMode("enroll")
        return
      }

      // MOB-012 direct preview shortcuts for all 4 Figma onboarding/verification stages
      if (
        rawScreenParam === "verify_contact" ||
        rawScreenParam === "setup_checklist" ||
        rawScreenParam === "under_review" ||
        rawScreenParam === "account_verified" ||
        rawScreenParam === "account_onboarding"
      ) {
        const mappedStage: AccountOnboardingStage =
          rawScreenParam === "setup_checklist"
            ? "setup_checklist"
            : rawScreenParam === "under_review"
              ? "under_review"
              : rawScreenParam === "account_verified"
                ? "approved"
                : "verify_contact"
        setPreviewOnboardingStage(mappedStage)
        setSession({
          status: "authenticated",
          role: "customer_admin",
          userName: "معاذ الزناتي",
          companyName: "Zanaty Trading Co.",
          accountStatus: mappedStage === "approved" ? "active" : mappedStage === "under_review" ? "under_review" : "unverified",
        })
        setActiveRoute("account_onboarding")
        return
      }

      // MOB-035 direct preview shortcuts for Team Create Quote
      // (`?screen=team_create_quote&sim=normal|disconnect_recovered|disconnect_retry&role=super_admin|designer|customer`)
      if (
        rawScreenParam === "team_create_quote" ||
        rawScreenParam === "create_quote" ||
        rawScreenParam === "staff_create_quote"
      ) {
        const params =
          Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis
            ? new URLSearchParams(
                ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
              )
            : null
        const roleParam = params?.get("role")
        if (roleParam === "customer") {
          setSession({
            status: "authenticated",
            role: "customer_admin",
            userName: "معاذ الزناتي",
            companyName: "شركة الزناتي للاستيراد والتصدير",
            accountStatus: "active",
          })
          setDeniedReason("unauthorized_role_link")
          setActiveRoute("customer_home")
          return
        }
        const preset: TeamPreviewRolePreset =
          roleParam === "designer" ? "designer" : "super_admin"
        setPreviewTeamRolePreset(preset)
        setCachedStaffOverview(null)
        setDeniedReason(null)
        const simP = params?.get("sim")
        setPreviewCreateQuoteSim(
          simP === "disconnect_recovered" || simP === "disconnect_retry" ? simP : "normal",
        )
        const targetReqId = params?.get("id") || "req_team_0051"
        setActiveTeamManageRequestId(targetReqId)
        setActiveQuoteRequestBundle(
          createIsolatedWebPreviewManageRequest(targetReqId, prefs.locale, {
            readOnly: preset === "designer",
          }),
        )
        setSession({
          status: "authenticated",
          role: preset === "super_admin" ? "super_admin" : "staff",
          userName: preset === "designer" ? "يوسف حسام" : "محمد الزناتي",
          companyName: "NileLink Logistics",
          accountStatus: "active",
        })
        setActiveRoute("staff_create_quote")
        return
      }

      // MOB-040 direct preview shortcut for Shared Account Deletion (`?screen=delete_account&sim=sub_account|company_admin_transfer|sole_admin|completed`)
      if (rawScreenParam === "delete_account" || rawScreenParam === "delete-account" || rawScreenParam === "portal_delete_account") {
        const params =
          Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis
            ? new URLSearchParams(
                ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
              )
            : null
        const sim = params?.get("sim")
        const mapped: DeleteAccountPreviewSim =
          sim === "company_admin_transfer" || sim === "sole_admin" || sim === "completed"
            ? sim
            : "sub_account"
        setPreviewDeleteAccountSim(mapped)
        setSession(previewCustomerSession("active"))
        setActiveRoute("portal_delete_account")
        return
      }

      // MOB-057 direct preview shortcuts for Privacy Policy, Terms & Data Deletion Instructions
      // (`?screen=legal_document&page=privacy-policy|terms|data-deletion&locale=ar|en&theme=light|dark&auth=1`)
      if (
        rawScreenParam === "legal_document" ||
        rawScreenParam === "legal" ||
        rawScreenParam === "privacy-policy" ||
        rawScreenParam === "privacy_policy" ||
        rawScreenParam === "terms" ||
        rawScreenParam === "data-deletion" ||
        rawScreenParam === "data_deletion" ||
        rawScreenParam === "mob-057"
      ) {
        const params =
          Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis
            ? new URLSearchParams(
                ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
              )
            : null
        const explicitPage = params?.get("page")
        const resolvedPage: LegalPageKey = isLegalPageKey(explicitPage)
          ? explicitPage
          : rawScreenParam === "terms"
            ? "terms"
            : rawScreenParam === "data-deletion" || rawScreenParam === "data_deletion"
              ? "data-deletion"
              : "privacy-policy"
        setActiveLegalPage(resolvedPage)
        const fromParam = params?.get("from")
        setLegalReturnRoute(
          fromParam === "guest_home" || fromParam === "auth_signin" || fromParam === "portal_delete_account"
            ? fromParam
            : "settings",
        )
        if (params?.get("auth") === "1") {
          setSession(previewCustomerSession("active"))
        }
        setActiveRoute("legal_document")
        return
      }

      // MOB-044 direct preview shortcuts for Company WhatsApp Inbox
      // (`?screen=staff_whatsapp_inbox&sim=authorized|super_admin|channel_inactive|empty|unauthorized&filter=all|mine|unassigned|unread|waiting|closed&q=...`)
      if (
        rawScreenParam === "staff_whatsapp_inbox" ||
        rawScreenParam === "team_whatsapp" ||
        rawScreenParam === "whatsapp_inbox" ||
        rawScreenParam === "whatsapp" ||
        rawScreenParam === "mob-044"
      ) {
        const params =
          Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis
            ? new URLSearchParams(
                ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
              )
            : null
        const simParam = params?.get("sim")
        const resolvedSim: WhatsAppInboxPreviewSim =
          simParam === "super_admin" ||
          simParam === "channel_inactive" ||
          simParam === "empty" ||
          simParam === "unauthorized"
            ? simParam
            : "authorized"
        const filterParam = params?.get("filter")
        const qParam = params?.get("q") ?? ""
        const openParam = params?.get("open")
        const replySimParam = params?.get("reply_sim")
        const diagMsgParam = params?.get("diag_msg")
        const parsedDiagMsgId = diagMsgParam && /^\d+$/.test(diagMsgParam) ? Number(diagMsgParam) : null
        const voiceSimParam = params?.get("voice_sim")
        const attachSimParam = params?.get("attach_sim")
        const actionSimParam = params?.get("action_sim")
        setPreviewWhatsAppSim(resolvedSim)
        setPreviewWhatsAppOpenId(openParam && openParam.trim() ? openParam.trim() : null)
        setPreviewWhatsAppReplySim(
          replySimParam === "uncertain_network" ||
            replySimParam === "window_expired" ||
            replySimParam === "denied"
            ? replySimParam
            : "normal",
        )
        setPreviewWhatsAppDiagMsgId(parsedDiagMsgId)
        setPreviewWhatsAppVoiceSim(
          voiceSimParam === "recording" ||
            voiceSimParam === "paused" ||
            voiceSimParam === "ready" ||
            voiceSimParam === "permission_denied" ||
            voiceSimParam === "interrupted" ||
            voiceSimParam === "audio_expired"
            ? voiceSimParam
            : "normal",
        )
        setPreviewWhatsAppAttachSim(
          attachSimParam === "rich_thread" ||
            attachSimParam === "staged_pdf" ||
            attachSimParam === "staged_image" ||
            attachSimParam === "staged_video" ||
            attachSimParam === "staged_sticker" ||
            attachSimParam === "staged_audio" ||
            attachSimParam === "uploading" ||
            attachSimParam === "rejected_file" ||
            attachSimParam === "preview_image" ||
            attachSimParam === "preview_video" ||
            attachSimParam === "network_error"
            ? attachSimParam
            : "normal",
        )
        setPreviewWhatsAppActionSim(
          actionSimParam === "correction" ||
            actionSimParam === "hide_confirm" ||
            actionSimParam === "emoji_open" ||
            actionSimParam === "hidden_msg"
            ? actionSimParam
            : "normal",
        )
        setPreservedWhatsAppInbox({
          ...INITIAL_PRESERVED_WHATSAPP_INBOX_SNAPSHOT,
          filter: isValidWhatsAppFilter(filterParam) ? filterParam : "all",
          searchQuery: qParam.slice(0, 100),
        })
        setWhatsAppReturnRoute("staff_home")
        setDeniedReason(null)
        setSession({
          status: "authenticated",
          role: resolvedSim === "super_admin" ? "super_admin" : "staff",
          userName: resolvedSim === "super_admin" ? "محمد الزناتي" : "أحمد طارق",
          companyName: "NileLink Logistics",
          accountStatus: "active",
        })
        setActiveRoute("staff_whatsapp_inbox")
        return
      }

      // MOB-051 direct preview shortcuts for Employee Mailbox
      // (`?screen=staff_mailbox&sim=connected|disconnected|needs_setup|empty|unauthorized&folder=INBOX|Sent%20Items|Deleted%20Items&mode=chat|single&settings=1`)
      if (
        rawScreenParam === "staff_mailbox" ||
        rawScreenParam === "team_mailbox" ||
        rawScreenParam === "mailbox" ||
        rawScreenParam === "email" ||
        rawScreenParam === "mob-051" ||
        rawScreenParam === "mob-059" ||
        rawScreenParam === "mob_059" ||
        rawScreenParam === "mailenable_delivery"
      ) {
        const params =
          Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis
            ? new URLSearchParams(
                ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
              )
            : null
        const roleParam = params?.get("role")
        if (roleParam === "customer") {
          setSession({
            status: "authenticated",
            role: "customer_admin",
            userName: "معاذ الزناتي",
            companyName: "شركة الزناتي للاستيراد والتصدير",
            accountStatus: "active",
          })
          setDeniedReason("unauthorized_role_link")
          setActiveRoute("customer_home")
          return
        }
        const simParam = params?.get("sim")
        const resolvedSim: MailboxPreviewSim =
          simParam === "disconnected" ||
          simParam === "needs_setup" ||
          simParam === "empty" ||
          simParam === "unauthorized"
            ? simParam
            : "connected"
        const folderParam = params?.get("folder")
        const modeParam = params?.get("mode")
        const settingsParam = params?.get("settings")
        const openParam = params?.get("open")
        const readerParam = params?.get("reader")
        const composeParam = params?.get("compose")
        const composeSimParam = params?.get("compose_sim")
        setPreviewMailboxSim(resolvedSim)
        setPreviewMailboxFolder(folderParam && folderParam.trim() ? folderParam.trim() : "INBOX")
        setPreviewMailboxMode(modeParam === "single" ? "single" : "chat")
        setPreviewMailboxSettings(settingsParam === "1" || settingsParam === "true")
        setPreviewMailboxOpenUid(openParam && /^\d+$/.test(openParam.trim()) ? Number(openParam.trim()) : null)
        setPreviewMailboxReader(
          readerParam === "fullscreen" || readerParam === "print" ? readerParam : "none",
        )
        setPreviewMailboxCompose(
          composeParam === "new" || composeParam === "reply" || composeParam === "reply_all"
            ? composeParam
            : "none",
        )
        setPreviewMailboxComposeSim(
          composeSimParam === "two_replies" || composeSimParam === "uncertain"
            ? composeSimParam
            : "normal",
        )
        setPreviewMailboxSigOpen(params?.get("sig_preview") === "1")
        setPreviewMailboxPersonalActive(params?.get("personal") === "1")
        setPreviewMailboxEditPersonal(params?.get("edit_personal") === "1")
        const progParam = params?.get("progress_sim")
        const deliveryParam = params?.get("delivery_sim")
        const isMob059Shortcut =
          rawScreenParam === "mob-059" ||
          rawScreenParam === "mob_059" ||
          rawScreenParam === "mailenable_delivery"
        const resolvedDeliverySim: MailEnableDeliveryPreviewSim =
          deliveryParam === "unconnected" ||
          deliveryParam === "mixed_to_cc" ||
          deliveryParam === "relay_only" ||
          deliveryParam === "all_destination_accepted"
            ? deliveryParam
            : isMob059Shortcut
              ? "mixed_to_cc"
              : "none"
        setPreviewMailboxDeliverySim(resolvedDeliverySim)
        setPreviewMailboxProgressSim(
          progParam === "in_flight" ||
            progParam === "accepted" ||
            progParam === "partial_delivery" ||
            progParam === "sent_copy_failed" ||
            progParam === "uncertain" ||
            progParam === "smtp_rejected"
            ? progParam
            : resolvedDeliverySim !== "none"
              ? "accepted"
              : "none",
        )
        setMailboxReturnRoute("staff_home")
        setDeniedReason(null)
        setSession({
          status: "authenticated",
          role: roleParam === "super_admin" ? "super_admin" : "staff",
          userName: roleParam === "super_admin" ? "محمد الزناتي" : "أحمد طارق",
          companyName: "NileLink Logistics",
          accountStatus: "active",
        })
        setActiveRoute("staff_mailbox")
        return
      }

      // MOB-056 direct preview shortcuts for External Quotations & Per-Staff Notification Badges
      // (`?screen=staff_external_quotations&sim=two_new|after_seen|one_new_arrived|prepare_reply|ready_to_send|empty|unauthorized&role=customer|designer`)
      if (
        rawScreenParam === "staff_external_quotations" ||
        rawScreenParam === "external_quotations" ||
        rawScreenParam === "external-quotations" ||
        rawScreenParam === "external_quotes" ||
        rawScreenParam === "mob-056"
      ) {
        const params =
          Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis
            ? new URLSearchParams(
                ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
              )
            : null
        const roleParam = params?.get("role")
        if (roleParam === "customer") {
          setSession({
            status: "authenticated",
            role: "customer_admin",
            userName: "معاذ الزناتي",
            companyName: "شركة الزناتي للاستيراد والتصدير",
            accountStatus: "active",
          })
          setDeniedReason("unauthorized_role_link")
          setActiveRoute("customer_home")
          return
        }
        const simParam = params?.get("sim")
        const resolvedSim: ExternalQuotesPreviewSim =
          roleParam === "designer" || simParam === "unauthorized"
            ? "unauthorized"
            : simParam === "after_seen" ||
                simParam === "one_new_arrived" ||
                simParam === "prepare_reply" ||
                simParam === "ready_to_send" ||
                simParam === "empty"
              ? simParam
              : "two_new"
        setPreviewExternalQuotesSim(resolvedSim)
        setExternalQuotesReturnRoute("staff_home")
        setDeniedReason(null)
        setSession({
          status: "authenticated",
          role: roleParam === "designer" ? "staff" : "super_admin",
          userName: roleParam === "designer" ? "يوسف حسام" : "محمد الزناتي",
          companyName: "NileLink Logistics",
          accountStatus: "active",
        })
        setActiveRoute("staff_external_quotations")
        return
      }

      // MOB-043 direct preview shortcuts for Staff Permissions & Access Matrix
      // (`?screen=staff_permissions_access&role=super_admin|ops_wa_agent|accounts_staff|external_quotes_staff|designer_ro|customer_sub`)
      if (
        rawScreenParam === "staff_permissions_access" ||
        rawScreenParam === "staff_permissions" ||
        rawScreenParam === "team_permissions" ||
        rawScreenParam === "permissions" ||
        rawScreenParam === "mob-043"
      ) {
        const params =
          Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis
            ? new URLSearchParams(
                ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
              )
            : null
        const roleParam = params?.get("role")
        const resolvedRole: PermissionsPreviewRolePreset =
          roleParam === "super_admin" ||
          roleParam === "ops_wa_agent" ||
          roleParam === "accounts_staff" ||
          roleParam === "external_quotes_staff" ||
          roleParam === "designer_ro" ||
          roleParam === "customer_sub"
            ? roleParam
            : "ops_wa_agent"
        setPreviewPermissionsRole(resolvedRole)
        setDeniedReason(null)
        setSession({
          status: "authenticated",
          role:
            resolvedRole === "super_admin"
              ? "super_admin"
              : resolvedRole === "customer_sub"
                ? "customer"
                : "staff",
          userName:
            resolvedRole === "super_admin"
              ? "محمد الزناتي"
              : resolvedRole === "accounts_staff"
                ? "كريم عادل"
                : resolvedRole === "external_quotes_staff"
                  ? "ندى شريف"
                  : resolvedRole === "designer_ro"
                    ? "يوسف حسام"
                    : resolvedRole === "customer_sub"
                      ? "سلمى محمود"
                      : "أحمد طارق",
          companyName: resolvedRole === "customer_sub" ? "شركة الزناتي للاستيراد والتصدير" : "NileLink Logistics",
          accountStatus: "active",
        })
        setActiveRoute("staff_permissions_access")
        return
      }

      // MOB-042 direct preview shortcuts for Team Accounting
      // (`?screen=team_accounting&view=overview|directory|statement|add_entry|rates|close_month|preview_pdf&category=suppliers|carriers|brokers|customers&role=super_admin|accounts_staff|limited_accounts|designer|docs_staff|customer&multipage=1`)
      if (
        rawScreenParam === "team_accounting" ||
        rawScreenParam === "accounting" ||
        rawScreenParam === "staff_accounting"
      ) {
        const params =
          Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis
            ? new URLSearchParams(
                ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
              )
            : null
        const roleParam = params?.get("role")
        if (roleParam === "customer") {
          setSession({
            status: "authenticated",
            role: "customer_admin",
            userName: "معاذ الزناتي",
            companyName: "شركة الزناتي للاستيراد والتصدير",
            accountStatus: "active",
          })
          setDeniedReason("unauthorized_role_link")
          setActiveRoute("customer_home")
          return
        }
        const accRole: AccountingRolePreset =
          roleParam === "accounts_staff" ||
          roleParam === "limited_accounts" ||
          roleParam === "designer" ||
          roleParam === "docs_staff"
            ? roleParam
            : "super_admin"
        const viewParam = params?.get("view")
        const resolvedView: AccountingSubView =
          viewParam === "directory" ||
          viewParam === "statement" ||
          viewParam === "add_entry" ||
          viewParam === "rates" ||
          viewParam === "close_month" ||
          viewParam === "preview_pdf"
            ? viewParam
            : "overview"
        const catParam = params?.get("category")
        const resolvedCat: AccountingCategory =
          catParam === "carriers" || catParam === "brokers" || catParam === "customers"
            ? catParam
            : "suppliers"
        setPreviewAccountingRolePreset(accRole)
        setPreviewAccountingView(resolvedView)
        setPreviewAccountingCategory(resolvedCat)
        setPreviewAccountingMultiPage(params?.get("multipage") === "1")
        setAccountingReturnRoute("staff_more")
        setDeniedReason(null)
        setSession({
          status: "authenticated",
          role: accRole === "super_admin" ? "super_admin" : "staff",
          userName:
            accRole === "accounts_staff"
              ? "كريم عادل"
              : accRole === "limited_accounts"
                ? "سلمى طارق"
                : accRole === "designer"
                  ? "يوسف حسام"
                  : accRole === "docs_staff"
                    ? "نورهان سمير"
                    : "محمد الزناتي",
          companyName: "NileLink Logistics",
          accountStatus: "active",
        })
        setActiveRoute("staff_accounting")
        return
      }

      // MOB-034 direct preview shortcuts for Team Clients Directory
      // (`?screen=team_clients&q=...&sim=normal|search_error&role=super_admin|docs_staff|customer`)
      if (
        rawScreenParam === "team_clients" ||
        rawScreenParam === "team_customers" ||
        rawScreenParam === "staff_customers" ||
        rawScreenParam === "clients"
      ) {
        const params =
          Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis
            ? new URLSearchParams(
                ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
              )
            : null
        const roleParam = params?.get("role")
        if (roleParam === "customer") {
          setSession({
            status: "authenticated",
            role: "customer_admin",
            userName: "معاذ الزناتي",
            companyName: "شركة الزناتي للاستيراد والتصدير",
            accountStatus: "active",
          })
          setDeniedReason("unauthorized_role_link")
          setActiveRoute("customer_home")
          return
        }
        const preset: TeamPreviewRolePreset =
          roleParam === "docs_staff" ||
          roleParam === "accounts_staff" ||
          roleParam === "designer"
            ? roleParam
            : "super_admin"
        setPreviewTeamRolePreset(preset)
        setCachedStaffOverview(null)
        setDeniedReason(null)
        setPreviewClientsSim(params?.get("sim") === "search_error" ? "search_error" : "normal")
        setPreviewClientsInitialQuery(params?.get("q") || "")
        setSession({
          status: "authenticated",
          role: preset === "super_admin" ? "super_admin" : "staff",
          userName:
            preset === "docs_staff"
              ? "نورهان سمير"
              : preset === "accounts_staff"
                ? "كريم عادل"
                : preset === "designer"
                  ? "يوسف حسام"
                  : "محمد الزناتي",
          companyName: "NileLink Logistics",
          accountStatus: "active",
        })
        setActiveRoute("staff_customers")
        return
      }

      // MOB-033 direct preview shortcuts for Document Review Queue & Review Document
      // (`?screen=team_documents&role=docs_staff|super_admin|accounts_staff|designer|customer`,
      //  `?screen=review_document&id=doc_rev_001|doc_rev_002&sim=normal|conflict`)
      if (
        rawScreenParam === "team_documents" ||
        rawScreenParam === "document_review" ||
        rawScreenParam === "doc_review_queue" ||
        rawScreenParam === "staff_documents" ||
        rawScreenParam === "team_review_document" ||
        rawScreenParam === "review_document" ||
        rawScreenParam === "staff_review_document"
      ) {
        const params =
          Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis
            ? new URLSearchParams(
                ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
              )
            : null
        const roleParam = params?.get("role")
        if (roleParam === "customer") {
          setSession({
            status: "authenticated",
            role: "customer_admin",
            userName: "معاذ الزناتي",
            companyName: "شركة الزناتي للاستيراد والتصدير",
            accountStatus: "active",
          })
          setDeniedReason("unauthorized_role_link")
          setActiveRoute("customer_home")
          return
        }
        const preset: TeamPreviewRolePreset =
          roleParam === "super_admin" ||
          roleParam === "accounts_staff" ||
          roleParam === "designer"
            ? roleParam
            : "docs_staff"
        setPreviewTeamRolePreset(preset)
        setCachedStaffOverview(null)
        setDeniedReason(null)
        setProcessedReviewDocIds([])
        setReviewQueueBanner(null)
        setSession({
          status: "authenticated",
          role: preset === "super_admin" ? "super_admin" : "staff",
          userName:
            preset === "super_admin"
              ? "محمد الزناتي"
              : preset === "designer"
                ? "يوسف حسام"
                : preset === "accounts_staff"
                  ? "كريم عادل"
                  : "نورهان سمير",
          companyName: "NileLink Logistics",
          accountStatus: "active",
        })
        if (
          rawScreenParam === "team_review_document" ||
          rawScreenParam === "review_document" ||
          rawScreenParam === "staff_review_document"
        ) {
          const docId = params?.get("id") || "doc_rev_001"
          const previewList = createIsolatedWebPreviewReviewQueue(prefs.locale)
          const found = previewList.find((d) => d.id === docId) ?? previewList[0]
          setActiveReviewDocument(found)
          setPreviewReviewDocSim(params?.get("sim") === "conflict" ? "conflict" : "normal")
          setActiveRoute("staff_review_document")
          return
        }
        setActiveRoute("staff_documents")
        return
      }

      // MOB-031 direct preview shortcuts for Team Requests & Team Manage Request
      // (`?screen=team_requests&status=...&q=...`, `?screen=team_manage_request&id=req_team_0049&direct_locked=1`)
      if (
        rawScreenParam === "team_requests" ||
        rawScreenParam === "staff_requests" ||
        rawScreenParam === "team_manage_request" ||
        rawScreenParam === "staff_manage_request" ||
        rawScreenParam === "team_request_detail" ||
        rawScreenParam === "update_milestone" ||
        rawScreenParam === "team_update_milestone"
      ) {
        const params =
          Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis
            ? new URLSearchParams(
                ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
              )
            : null
        const roleParam = params?.get("role")
        if (roleParam === "customer") {
          setSession({
            status: "authenticated",
            role: "customer_admin",
            userName: "معاذ الزناتي",
            companyName: "شركة الزناتي للاستيراد والتصدير",
            accountStatus: "active",
          })
          setDeniedReason("unauthorized_role_link")
          setActiveRoute("customer_home")
          return
        }
        const preset: TeamPreviewRolePreset =
          roleParam === "docs_staff" ||
          roleParam === "accounts_staff" ||
          roleParam === "designer"
            ? roleParam
            : "super_admin"
        setPreviewTeamRolePreset(preset)
        setCachedStaffOverview(null)
        setDeniedReason(null)
        setSession({
          status: "authenticated",
          role: preset === "super_admin" ? "super_admin" : "staff",
          userName:
            preset === "designer"
              ? "يوسف حسام"
              : preset === "docs_staff"
                ? "نورهان سمير"
                : "محمد الزناتي",
          companyName: "NileLink Logistics",
          accountStatus: "active",
        })
        if (rawScreenParam === "team_requests" || rawScreenParam === "staff_requests") {
          const statusFilter = params?.get("status") || "all"
          const qFilter = params?.get("q") || ""
          setPreservedTeamRequests({
            filters: {
              q: qFilter,
              status: statusFilter,
              customerId: "all",
              assignedFilter: "all",
            },
            lastUpdatedRequestPatch: null,
          })
          setDirectStageAttemptParam(null)
          setActiveRoute("staff_requests")
          return
        }
        const targetReqId = params?.get("id") || "req_team_0049"
        setActiveTeamManageRequestId(targetReqId)
        setDirectStageAttemptParam(
          params?.get("direct_locked") === "1"
            ? {
                serviceId: "svc_49_customs",
                stageKey: "ucr",
                nextStatus: "completed",
              }
            : null,
        )
        const openSheet =
          rawScreenParam === "update_milestone" ||
          rawScreenParam === "team_update_milestone" ||
          params?.get("sheet") === "milestone"
        setPreviewOpenMilestoneSheet(openSheet)
        const mSim = params?.get("sim")
        setPreviewMilestoneSim(
          mSim === "conflict" || mSim === "error" ? mSim : "normal",
        )
        setActiveRoute("staff_manage_request")
        return
      }

      // MOB-030 direct preview shortcuts for Team Overview & Team More
      // (`?screen=team_overview&role=super_admin|docs_staff|accounts_staff|designer|customer`,
      //  `?screen=team_more&role=super_admin|docs_staff|accounts_staff|designer|customer`)
      if (
        rawScreenParam === "team_overview" ||
        rawScreenParam === "team" ||
        rawScreenParam === "staff_overview" ||
        rawScreenParam === "staff_home" ||
        rawScreenParam === "team_more" ||
        rawScreenParam === "staff_more"
      ) {
        const params =
          Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis
            ? new URLSearchParams(
                ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
              )
            : null
        const roleParam = params?.get("role")
        // Verify AC #1: Customer cannot open Team Overview / Team More link!
        if (roleParam === "customer") {
          setSession({
            status: "authenticated",
            role: "customer_admin",
            userName: "معاذ الزناتي",
            companyName: "شركة الزناتي للاستيراد والتصدير",
            accountStatus: "active",
          })
          setDeniedReason("unauthorized_role_link")
          setActiveRoute("customer_home")
          return
        }
        const preset: TeamPreviewRolePreset =
          roleParam === "docs_staff" ||
          roleParam === "accounts_staff" ||
          roleParam === "designer"
            ? roleParam
            : "super_admin"
        setPreviewTeamRolePreset(preset)
        setCachedStaffOverview(null)
        setDeniedReason(null)
        setSession({
          status: "authenticated",
          role: preset === "super_admin" ? "super_admin" : "staff",
          userName:
            preset === "docs_staff"
              ? "نورهان سمير"
              : preset === "accounts_staff"
                ? "كريم عادل"
                : preset === "designer"
                  ? "يوسف حسام"
                  : "محمد الزناتي",
          companyName: "NileLink Logistics",
          accountStatus: "active",
        })
        setActiveRoute(
          rawScreenParam === "team_more" || rawScreenParam === "staff_more"
            ? "staff_more"
            : "staff_home",
        )
        return
      }

      // MOB-029 direct preview shortcut for Settings (`?screen=settings&perm=granted|denied|undetermined`)
      if (rawScreenParam === "settings") {
        const params =
          Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis
            ? new URLSearchParams(
                ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
              )
            : null
        const permParam = params?.get("perm")
        if (permParam === "granted" || permParam === "denied" || permParam === "undetermined") {
          setPermissionState(permParam)
        }
        setSession({
          status: "authenticated",
          role: "customer_admin",
          userName: "معاذ الزناتي",
          companyName: "شركة الزناتي للاستيراد والتصدير",
          accountStatus: "active",
        })
        setSettingsReturnRoute("portal_account")
        setActiveRoute("settings")
        return
      }

      // MOB-028 direct preview shortcuts for Security & Communication Channels (`?screen=security`, `?screen=channels&sim=normal|duplicate_phone`)
      if (rawScreenParam === "security" || rawScreenParam === "change_password" || rawScreenParam === "portal_security") {
        setSession({
          status: "authenticated",
          role: "customer_admin",
          userName: "معاذ الزناتي",
          companyName: "شركة الزناتي للاستيراد والتصدير",
          accountStatus: "active",
        })
        setActiveRoute("portal_security")
        return
      }
      if (
        rawScreenParam === "channels" ||
        rawScreenParam === "communication_channels" ||
        rawScreenParam === "portal_communication_channels"
      ) {
        const params =
          Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis
            ? new URLSearchParams(
                ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
              )
            : null
        const sim = params?.get("sim")
        setPreviewChannelsSim(sim === "duplicate_phone" ? "duplicate_phone" : "normal")
        setChannelsReturnRoute("portal_security")
        setSession({
          status: "authenticated",
          role: "customer_admin",
          userName: "معاذ الزناتي",
          companyName: "شركة الزناتي للاستيراد والتصدير",
          accountStatus: "active",
        })
        setActiveRoute("portal_communication_channels")
        return
      }

      // MOB-027 direct preview shortcuts for Account & Company Info (`?screen=account&sim=normal|avatar_error|empty_phone|sub_account`, `?screen=company_info&sim=admin|sub_account`)
      if (rawScreenParam === "account" || rawScreenParam === "profile" || rawScreenParam === "portal_account") {
        const params =
          Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis
            ? new URLSearchParams(
                ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
              )
            : null
        const sim = params?.get("sim")
        const mapped: AccountPreviewSim =
          sim === "avatar_error" || sim === "empty_phone" || sim === "sub_account"
            ? sim
            : "normal"
        setPreviewAccountSim(mapped)
        setCachedProfileForCompany(null)
        setSession({
          status: "authenticated",
          role: mapped === "sub_account" ? "customer" : "customer_admin",
          userName: mapped === "sub_account" ? "سارة المهدي" : "معاذ الزناتي",
          companyName: "شركة الزناتي للاستيراد والتصدير",
          accountStatus: "active",
        })
        setActiveRoute("portal_account")
        return
      }
      // MOB-043 direct preview shortcut for Company Employee Sub-Accounts
      // (`?screen=portal_sub_accounts&sim=main|sub_account|empty`)
      if (
        rawScreenParam === "portal_sub_accounts" ||
        rawScreenParam === "sub_accounts" ||
        rawScreenParam === "sub-accounts"
      ) {
        const params =
          Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis
            ? new URLSearchParams(
                ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
              )
            : null
        const sim = params?.get("sim")
        const mapped: SubAccountPreviewSim =
          sim === "sub_account" || sim === "empty" ? sim : "main"
        setPreviewSubAccountsSim(mapped)
        setCachedProfileForCompany(null)
        setSession({
          status: "authenticated",
          role: mapped === "sub_account" ? "customer" : "customer_admin",
          userName: mapped === "sub_account" ? "سلمى محمود" : "معاذ الزناتي",
          companyName: "شركة الزناتي للاستيراد والتصدير",
          accountStatus: "active",
        })
        setActiveRoute("portal_sub_accounts")
        return
      }

      if (rawScreenParam === "company_info" || rawScreenParam === "company" || rawScreenParam === "portal_company_info") {
        const params =
          Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis
            ? new URLSearchParams(
                ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
              )
            : null
        const sim = params?.get("sim")
        const mapped: CompanyInfoPreviewSim = sim === "sub_account" ? "sub_account" : "admin"
        setPreviewCompanyInfoSim(mapped)
        setCachedProfileForCompany(null)
        setSession({
          status: "authenticated",
          role: mapped === "sub_account" ? "customer" : "customer_admin",
          userName: mapped === "sub_account" ? "سارة المهدي" : "معاذ الزناتي",
          companyName: "شركة الزناتي للاستيراد والتصدير",
          accountStatus: "active",
        })
        setActiveRoute("portal_company_info")
        return
      }

      // MOB-026 direct preview shortcuts for Messages Inbox & Live Chat (`?screen=messages&sim=normal|empty`, `?screen=chat&sim=normal|send_fail|revoked`)
      if (rawScreenParam === "messages" || rawScreenParam === "portal_messages") {
        const params =
          Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis
            ? new URLSearchParams(
                ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
              )
            : null
        const sim = params?.get("sim")
        setPreviewMessagesSim(sim === "empty" ? "empty" : "normal")
        setSession({
          status: "authenticated",
          role: "customer_admin",
          userName: "معاذ الزناتي",
          companyName: "Zanaty Company",
          accountStatus: "active",
        })
        setActiveRoute("portal_messages")
        return
      }
      if (rawScreenParam === "chat" || rawScreenParam === "portal_chat") {
        const params =
          Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis
            ? new URLSearchParams(
                ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
              )
            : null
        const sim = params?.get("sim")
        setPreviewChatSim(
          sim === "send_fail" || sim === "revoked" ? sim : "normal",
        )
        setActiveChatConversationId(params?.get("id") || "conv_prev_ops_1")
        setActiveChatTitle(undefined)
        setChatReturnRoute("portal_messages")
        setSession(previewCustomerSession("active"))
        setActiveRoute("portal_chat")
        return
      }

      // MOB-025 direct preview shortcuts for Review & Upload (`?screen=review_upload&sim=normal|request_doc|offline_queue|oversized|setup_checklist`)
      if (
        rawScreenParam === "review_upload" ||
        rawScreenParam === "upload_review" ||
        rawScreenParam === "portal_document_review_upload"
      ) {
        const params =
          Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis
            ? new URLSearchParams(
                ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
              )
            : null
        const simParam = params?.get("sim")
        const sim: ReviewUploadPreviewSim =
          simParam === "request_doc" ||
          simParam === "offline_queue" ||
          simParam === "oversized" ||
          simParam === "setup_checklist"
            ? simParam
            : "normal"
        setPreviewReviewUploadSim(sim)
        const isReq = sim === "request_doc"
        const isSetup = sim === "setup_checklist"
        setUploadReturnOrigin(isSetup ? "account_onboarding" : "portal_documents")
        if (isSetup) setPreviewOnboardingStage("setup_checklist")
        setActiveUploadContext(
          isReq
            ? {
                scope: "request",
                entityId: "req_prev_0041",
                category: "bill_of_lading",
                requestTrackingNumber: "NL20260041-1",
              }
            : {
                scope: "account",
                entityId: null,
                category: isSetup ? "commercial_register" : "tax_card",
              },
        )
        setScannedCandidateHandoff({
          captureId: `cap_prev_${sim}`,
          tempUri: `file:///tmp/nilelink_${sim}.pdf`,
          fileName:
            sim === "oversized"
              ? "uncompressed_archive_scan.pdf"
              : isReq
                ? "bill_of_lading_NL20260041.pdf"
                : isSetup
                  ? "commercial_register_2026.pdf"
                  : "tax_card_zanaty_2026.pdf",
          mimeType: "application/pdf",
          sizeBytes: sim === "oversized" ? 12_980_000 : 1_420_000,
          rotation: 0,
          enhancement: "high_contrast",
          quad: DEFAULT_DOCUMENT_QUAD,
          source: sim === "oversized" ? "file_picker" : "camera_scan",
          uploadStarted: false,
        })
        setSession(previewCustomerSession(isSetup ? "unverified" : "active"))
        setActiveRoute("portal_document_review_upload")
        return
      }

      // MOB-024 direct preview shortcuts for Camera Primer & Document Scanner
      if (rawScreenParam === "camera_permission" || rawScreenParam === "perm_camera" || rawScreenParam === "portal_camera_permission") {
        const params =
          Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis
            ? new URLSearchParams(
                ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
              )
            : null
        const stateParam = params?.get("state")
        const mappedPerm: CameraPermissionState =
          stateParam === "denied" || stateParam === "permanently_denied"
            ? "permanently_denied"
            : stateParam === "unavailable"
              ? "unavailable"
              : "undetermined"
        setCameraPermState(mappedPerm)
        setCameraPromptedBefore(mappedPerm === "permanently_denied")
        setActiveUploadContext({
          scope: "account",
          entityId: null,
          category: "tax_card",
        })
        setSession({
          status: "authenticated",
          role: "customer_admin",
          userName: "معاذ الزناتي",
          companyName: "Zanaty Company",
          accountStatus: "active",
        })
        setActiveRoute("portal_camera_permission")
        return
      }
      if (rawScreenParam === "scan_document" || rawScreenParam === "scan" || rawScreenParam === "portal_scan_document") {
        const params =
          Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis
            ? new URLSearchParams(
                ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
              )
            : null
        const simParam = params?.get("sim")
        setPreviewScanSim(
          simParam === "low_light" || simParam === "crop" ? simParam : "viewfinder",
        )
        setActiveUploadContext({
          scope: "request",
          entityId: "req_prev_0041",
          category: "bill_of_lading",
          requestTrackingNumber: "NL20260041-1",
        })
        setSession({
          status: "authenticated",
          role: "customer_admin",
          userName: "معاذ الزناتي",
          companyName: "Zanaty Company",
          accountStatus: "active",
        })
        setActiveRoute("portal_scan_document")
        return
      }

      // MOB-023 direct preview shortcuts for Documents Vault (`?screen=documents&tab=account|requests&doc=<id>&sim=normal|session_expired|empty`)
      if (rawScreenParam === "documents" || rawScreenParam === "portal_documents" || rawScreenParam === "docs") {
        const params =
          Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis
            ? new URLSearchParams(
                ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
              )
            : null
        const tabParam = params?.get("tab")
        const simParam = params?.get("sim")
        const docParam = params?.get("doc")
        setDocumentsScopeTab(tabParam === "requests" ? "request" : "account")
        setFocusedDocumentId(docParam || null)
        setPreviewDocumentsSim(
          simParam === "session_expired" || simParam === "empty" ? simParam : "normal",
        )
        setSession({
          status: "authenticated",
          role: "customer_admin",
          userName: "معاذ الزناتي",
          companyName: "Zanaty Company",
          accountStatus: "active",
        })
        setActiveRoute("portal_documents")
        return
      }

      // MOB-022 direct preview shortcuts for Invoices List & Invoice Details (`?screen=invoices&sim=normal|cached|empty`, `?screen=invoice_detail&sim=normal|pdf_error|cached`)
      if (rawScreenParam === "invoices" || rawScreenParam === "portal_invoices") {
        const params =
          Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis
            ? new URLSearchParams(
                ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
              )
            : null
        const sim = params?.get("sim")
        setPreviewInvoicesListSim(sim === "cached" || sim === "empty" ? sim : "normal")
        setSession(previewCustomerSession("active"))
        setActiveRoute("portal_invoices")
        return
      }
      if (rawScreenParam === "invoice_detail" || rawScreenParam === "portal_invoice_detail" || rawScreenParam === "invoice_details") {
        const params =
          Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis
            ? new URLSearchParams(
                ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
              )
            : null
        const sim = params?.get("sim")
        setPreviewInvoiceDetailSim(sim === "pdf_error" || sim === "cached" ? sim : "normal")
        setActiveInvoiceDetailId(params?.get("id") || "inv_prev_0041")
        setInvoiceDetailReturnRoute("portal_invoices")
        setSession({
          status: "authenticated",
          role: "customer_admin",
          userName: "معاذ الزناتي",
          companyName: "Zanaty Company",
          accountStatus: "active",
        })
        setActiveRoute("portal_invoice_detail")
        return
      }

      // MOB-020 direct preview shortcuts for Quotes List & Quote Details (`?screen=quotes`, `?screen=quote_detail&sim=active|expired|price_changed`)
      if (rawScreenParam === "quotes" || rawScreenParam === "portal_quotes") {
        setSession({
          status: "authenticated",
          role: "customer_admin",
          userName: "معاذ الزناتي",
          companyName: "Zanaty Company",
          accountStatus: "active",
        })
        setActiveRoute("portal_quotes")
        return
      }
      if (rawScreenParam === "quote_detail" || rawScreenParam === "portal_quote_detail" || rawScreenParam === "quote_details") {
        const params =
          Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis
            ? new URLSearchParams(
                ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
              )
            : null
        const sim = params?.get("sim")
        const sheet = params?.get("sheet")
        const resolvedSim: QuoteDetailPreviewSim =
          sim === "expired" || sim === "price_changed" ? sim : "active"
        setPreviewQuoteDetailSim(resolvedSim)
        setPreviewQuoteInitialSheet(sheet === "accept" || sheet === "decline" ? sheet : null)
        setPreviewQuoteSimulateConflict(sim === "conflict")
        setActiveQuoteDetailId(params?.get("id") || (resolvedSim === "expired" ? "qt_prev_0015" : "qt_prev_0019"))
        setQuoteDetailReturnRoute("portal_quotes")
        setSession(previewCustomerSession("active"))
        setActiveRoute("portal_quote_detail")
        return
      }

      // MOB-019 direct preview shortcuts for New Service Request (`?screen=new_request&step=1|2|submitted`)
      if (rawScreenParam === "new_request" || rawScreenParam === "portal_new_request") {
        const params =
          Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis
            ? new URLSearchParams(
                ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
              )
            : null
        const stepParam = params?.get("step")
        if (stepParam === "2") {
          setNewRequestInitialStep(2)
          setNewRequestSubmittedPreview(null)
          setNewRequestDraft((prev) => ({
            ...prev,
            selectedServices: ["sea_freight", "customs_clearance"],
            operationType: "import",
          }))
        } else if (stepParam === "submitted") {
          setNewRequestInitialStep("submitted")
          setNewRequestSubmittedPreview({
            id: "req_prev_0041",
            trackingNumber: "NL20260049-1",
            status: "document_required",
            serviceKeys: ["sea_freight", "customs_clearance"],
            operationType: "import",
            subject: "شحن بحري وتخليص جمركي — حاوية 40 قدم",
            replayed: false,
          })
        } else {
          setNewRequestInitialStep(1)
          setNewRequestSubmittedPreview(null)
        }
        setNewRequestReturnRoute("portal_requests")
        setSession({
          status: "authenticated",
          role: "customer_admin",
          userName: "معاذ الزناتي",
          companyName: "Zanaty Company",
          accountStatus: "active",
        })
        setActiveRoute("portal_new_request")
        return
      }

      // MOB-018 direct preview shortcuts for Request Details (`?screen=request_detail&sim=full|no_ucr`)
      if (rawScreenParam === "request_detail" || rawScreenParam === "portal_request_detail" || rawScreenParam === "request_details") {
        const params =
          Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis
            ? new URLSearchParams(
                ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
              )
            : null
        const sim = params?.get("sim")
        const reqId = params?.get("id") || (sim === "no_ucr" ? "req_prev_0039" : "req_prev_0041")
        setPreviewRequestDetailMode(sim === "no_ucr" ? "no_ucr" : "full")
        setActiveRequestDetailId(reqId)
        setRequestDetailReturnRoute("portal_requests")
        setSession(previewCustomerSession("active"))
        setActiveRoute("portal_request_detail")
        return
      }

      // MOB-017 direct preview shortcuts for Service Requests (`?screen=requests&filters=open&sim=empty_account`)
      if (rawScreenParam === "requests" || rawScreenParam === "portal_requests" || rawScreenParam === "service_requests") {
        const params =
          Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis
            ? new URLSearchParams(
                ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
              )
            : null
        setPreviewRequestsFiltersOpen(params?.get("filters") === "open")
        setPreviewRequestsEmptyAccount(params?.get("sim") === "empty_account")
        setSession({
          status: "authenticated",
          role: "customer_admin",
          userName: "معاذ الزناتي",
          companyName: "Zanaty Company",
          accountStatus: "active",
        })
        setActiveRoute("portal_requests")
        return
      }

      // MOB-016 direct preview shortcuts for Notifications Inbox (`?screen=notifications&sim=normal|empty|deleted|forbidden`)
      if (rawScreenParam === "notifications" || rawScreenParam === "portal_notifications") {
        const simParam =
          Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis
            ? new URLSearchParams(
                ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
              ).get("sim")
            : null
        const simMode: NotificationsPreviewSimulation =
          simParam === "empty" || simParam === "deleted" || simParam === "forbidden"
            ? simParam
            : "normal"
        setPreviewNotifSim(simMode)
        setActiveNotificationDeepLink(null)
        setSession({
          status: "authenticated",
          role: "customer_admin",
          userName: "معاذ الزناتي",
          companyName: "Zanaty Company",
          accountStatus: "active",
        })
        setActiveRoute("portal_notifications")
        return
      }

      // MOB-015 direct preview shortcuts for Notifications Permission Primer (undetermined / denied / granted)
      if (
        rawScreenParam === "notif_permission" ||
        rawScreenParam === "notifications_permission" ||
        rawScreenParam === "push_permission"
      ) {
        const stateParam =
          Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis
            ? new URLSearchParams(
                ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
              ).get("state")
            : null
        const previewPerm: PermissionState =
          stateParam === "denied"
            ? "denied"
            : stateParam === "granted"
              ? "granted"
              : "undetermined"
        setPreviewNotifState(previewPerm)
        setNotifPrimerError(null)
        setNotifPrimerStatus(null)
        setSession({
          status: "authenticated",
          role: "customer_admin",
          userName: "معاذ الزناتي",
          companyName: "Zanaty Company",
          accountStatus: "active",
        })
        setActiveRoute("notif_permission")
        return
      }

      // MOB-014 direct preview shortcut for Customer Home (including isolated financials fault mode)
      if (rawScreenParam === "customer_home") {
        const simParam =
          Platform.OS === "web" && typeof globalThis !== "undefined" && "location" in globalThis
            ? new URLSearchParams(
                ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
              ).get("sim")
            : null
        setPreviewSimulateFinancialsError(simParam === "financials_error")
        setSession(previewCustomerSession("active"))
        setActiveRoute("customer_home")
        return
      }

      if (requestedWebRoute && canAccessRoute(requestedWebRoute, resolvedSession.role)) {
        if (
          (requestedWebRoute === "guest_service_detail" || requestedWebRoute === "guest_quote") &&
          Platform.OS === "web"
        ) {
          const svcParam = new URLSearchParams(
            ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
          ).get("service")
          const matched = getServiceByKey(svcParam) ?? (requestedWebRoute === "guest_service_detail" ? getServiceByKey("sea_freight") : null)
          if (matched) {
            setGuestNav((prev) => ({
              ...prev,
              selectedServiceKey: matched.serviceKey,
              quoteHandoffServiceKey: matched.serviceKey,
              detailReturnRoute: "guest_services",
            }))
          }
        }
        if (requestedWebRoute === "guest_track" && Platform.OS === "web") {
          const refParam = new URLSearchParams(
            ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
          ).get("ref")
          if (refParam) {
            setGuestNav((prev) => ({ ...prev, trackQuery: refParam }))
          }
        }
        if (requestedWebRoute === "auth_register" && Platform.OS === "web") {
          const stepParam = new URLSearchParams(
            ((globalThis as unknown as { location?: { search?: string } }).location?.search ?? ""),
          ).get("step")
          if (stepParam === "2") setInitialRegisterStep(2)
          else if (stepParam === "3") setInitialRegisterStep(3)
          else setInitialRegisterStep(1)
        }
        setActiveRoute(requestedWebRoute)
        setPendingDestination(parsedPending)
        return
      }

      const decision = resolvePostBootstrapRoute({
        onboardingCompleted: savedOnboarding,
        session: resolvedSession,
        pendingDestination: parsedPending,
      })

      const coldDirectRequestId =
        decision.restoredDestination?.entityType === "request" &&
        decision.restoredDestination.entityId &&
        resolvedSession.status === "authenticated" &&
        resolvedSession.role &&
        (resolvedSession.role === "customer" || resolvedSession.role === "customer_admin")
          ? decision.restoredDestination.entityId
          : null
      const coldDirectQuoteId =
        decision.restoredDestination?.entityType === "quote" &&
        decision.restoredDestination.entityId &&
        resolvedSession.status === "authenticated" &&
        resolvedSession.role &&
        (resolvedSession.role === "customer" || resolvedSession.role === "customer_admin")
          ? decision.restoredDestination.entityId
          : null
      const coldDirectInvoiceId =
        decision.restoredDestination?.entityType === "invoice" &&
        decision.restoredDestination.entityId &&
        resolvedSession.status === "authenticated" &&
        resolvedSession.role &&
        (resolvedSession.role === "customer" || resolvedSession.role === "customer_admin")
          ? decision.restoredDestination.entityId
          : null
      const coldDirectDocumentId =
        decision.restoredDestination?.entityType === "document" &&
        decision.restoredDestination.entityId &&
        resolvedSession.status === "authenticated" &&
        resolvedSession.role &&
        (resolvedSession.role === "customer" || resolvedSession.role === "customer_admin")
          ? decision.restoredDestination.entityId
          : null
      const coldDirectMessageThreadId =
        decision.restoredDestination?.entityType === "message" &&
        decision.restoredDestination.entityId &&
        resolvedSession.status === "authenticated"
          ? decision.restoredDestination.entityId
          : null

      setActiveRoute(
        coldDirectRequestId
          ? "portal_request_detail"
          : coldDirectQuoteId
            ? "portal_quote_detail"
            : coldDirectInvoiceId
              ? "portal_invoice_detail"
              : coldDirectDocumentId
                ? "portal_documents"
                : coldDirectMessageThreadId
                  ? "portal_chat"
                  : decision.restoredDestination?.rawUrl &&
                      decision.restoredDestination.targetRoute === "customer_home" &&
                      decision.restoredDestination.entityType &&
                      resolvedSession.status === "authenticated"
                    ? "portal_notifications"
                    : decision.route,
      )
      if (coldDirectRequestId) {
        setActiveRequestDetailId(coldDirectRequestId)
        setRequestDetailReturnRoute("customer_home")
      } else if (coldDirectQuoteId) {
        setActiveQuoteDetailId(coldDirectQuoteId)
        setQuoteDetailReturnRoute("customer_home")
      } else if (coldDirectInvoiceId) {
        setActiveInvoiceDetailId(coldDirectInvoiceId)
        setInvoiceDetailReturnRoute("customer_home")
      } else if (coldDirectDocumentId) {
        setFocusedDocumentId(coldDirectDocumentId)
      } else if (coldDirectMessageThreadId) {
        setActiveChatConversationId(coldDirectMessageThreadId)
        setActiveChatTitle(undefined)
        setChatReturnRoute("portal_messages")
      }
      setRestoredDestination(decision.restoredDestination)
      setPendingDestination(decision.retainedPendingDestination)
      setDeniedReason(decision.deniedReason)
      if (decision.restoredDestination?.rawUrl && resolvedSession.status === "authenticated") {
        setActiveNotificationDeepLink(decision.restoredDestination.rawUrl)
      }
      if (decision.retainedPendingDestination?.rawUrl) {
        await savePendingDeepLink(decision.retainedPendingDestination.rawUrl)
      }

      if (!decision.retainedPendingDestination && savedPendingUrl) {
        await savePendingDeepLink(null)
      }
      syncWebQueryRoute(decision.route)
      } catch {
        if (!active) return
        const fallbackRoute = Platform.OS === "web" ? readRequestedWebRoute() : null
        setSession({ status: "unauthenticated", role: null })
        setActiveRoute(
          fallbackRoute && fallbackRoute !== "splash" && canAccessRoute(fallbackRoute, null)
            ? fallbackRoute
            : "onboarding",
        )
      }
    }

    void runBootstrap()
    return () => {
      active = false
    }
  }, [apiClient, bootNonce])

  // MOB-029 & MOB-015: Re-check actual OS notification permission when returning from Device Settings,
  // auto-register once when enabled, or revoke subscription when turned off at the OS level.
  const refreshOsNotificationPermission = useCallback(async () => {
    const nextPerm = await readOsNotificationPermission()
    setPermissionState(nextPerm)
    if (Platform.OS === "web" || !activeAuthRecord?.userId) return
    if (nextPerm === "granted") {
      void pushRegistrationManager
        .ensureRegisteredOnce(buildPushSyncContext(activeAuthRecord.userId))
        .then(() => {
          setSyncWarning(false)
          setNotifPrimerVisible(false)
        })
        .catch(() => setSyncWarning(true))
    } else if (nextPerm === "denied") {
      void pushRegistrationManager.revokeCurrentDevice(activeAuthRecord.userId)
    }
  }, [activeAuthRecord?.userId, buildPushSyncContext, pushRegistrationManager])

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      const prev = appStateRef.current
      appStateRef.current = nextState
      if (shouldRecheckNotificationPermissionOnResume(prev, nextState)) {
        void refreshOsNotificationPermission()
      }
    })
    return () => subscription.remove()
  }, [refreshOsNotificationPermission])

  // MOB-045: Sync live per-user WhatsApp unread count on staff sign-in, foreground resume, and 30s cadence.
  useEffect(() => {
    if (
      Platform.OS === "web" ||
      session.status !== "authenticated" ||
      (session.role !== "staff" && session.role !== "super_admin")
    ) {
      return
    }
    let disposed = false
    let inflight = false
    const syncSummary = async () => {
      if (disposed || inflight || appStateRef.current !== "active") return
      inflight = true
      try {
        const summary = await apiClient.getWhatsAppInboxSummary()
        if (!disposed) {
          setWhatsAppUnreadCount(
            summary.connected && typeof summary.unread === "number"
              ? Math.max(0, summary.unread)
              : 0,
          )
        }
      } catch {
        // Unauthorized / offline -> hide badge silently without blocking workspace
        if (!disposed) setWhatsAppUnreadCount(0)
      } finally {
        inflight = false
      }
    }
    void syncSummary()
    const timer = setInterval(() => void syncSummary(), WHATSAPP_SUMMARY_POLL_MS)
    const appSub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") void syncSummary()
    })
    return () => {
      disposed = true
      clearInterval(timer)
      appSub.remove()
    }
  }, [apiClient, session.role, session.status])

  // MOB-051: Sync live own-mailbox unread count on staff sign-in, foreground resume, and 60s cadence.
  useEffect(() => {
    if (
      Platform.OS === "web" ||
      session.status !== "authenticated" ||
      (session.role !== "staff" && session.role !== "super_admin")
    ) {
      return
    }
    let disposed = false
    let inflight = false
    const syncMailboxStatus = async () => {
      if (disposed || inflight || appStateRef.current !== "active") return
      inflight = true
      try {
        const raw = await apiClient.getMailboxStatus()
        const status = parseMailboxStatusResponse(raw)
        if (!disposed) {
          setMailboxUnreadCount(status.connected ? Math.max(0, status.unread) : 0)
        }
      } catch {
        if (!disposed) setMailboxUnreadCount(0)
      } finally {
        inflight = false
      }
    }
    void syncMailboxStatus()
    const timer = setInterval(() => void syncMailboxStatus(), MAILBOX_POLL_INTERVAL_MS)
    const appSub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") void syncMailboxStatus()
    })
    return () => {
      disposed = true
      clearInterval(timer)
      appSub.remove()
    }
  }, [apiClient, session.role, session.status])

  // MOB-056: Sync per-staff unseen external quotations count on staff sign-in, foreground resume, and 15s cadence.
  useEffect(() => {
    if (
      Platform.OS === "web" ||
      session.status !== "authenticated" ||
      (session.role !== "staff" && session.role !== "super_admin")
    ) {
      return
    }
    let disposed = false
    let inflight = false
    const syncExternalQuotesCount = async () => {
      if (disposed || inflight || appStateRef.current !== "active") return
      inflight = true
      try {
        const raw = await apiClient.getExternalQuotationsCount()
        if (!disposed) {
          setExternalQuotesUnreadCount(parseExternalQuotationsCountResponse(raw))
        }
      } catch {
        // Unauthorized (403) / offline -> hide badge silently without blocking workspace
        if (!disposed) setExternalQuotesUnreadCount(0)
      } finally {
        inflight = false
      }
    }
    void syncExternalQuotesCount()
    const timer = setInterval(() => void syncExternalQuotesCount(), EXTERNAL_QUOTATIONS_POLL_MS)
    const appSub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") void syncExternalQuotesCount()
    })
    return () => {
      disposed = true
      clearInterval(timer)
      appSub.remove()
    }
  }, [apiClient, session.role, session.status])

  // MOB-015: Listen for OS FCM/APNs push token rotation while authenticated.
  useEffect(() => {
    if (Platform.OS === "web" || !activeAuthRecord?.userId) return
    return subscribeToNativePushTokenRotation((newToken) => {
      void pushRegistrationManager
        .handleTokenRotation(buildPushSyncContext(activeAuthRecord.userId), newToken)
        .then(() => setSyncWarning(false))
        .catch(() => setSyncWarning(true))
    })
  }, [activeAuthRecord?.userId, buildPushSyncContext, pushRegistrationManager])

  // MOB-016 & MOB-058: Handle OS notification taps (foreground/background) & incoming `nilelink://` URLs
  // with active-account verification, granular staff permissions, and exact target-screen routing.
  const handleIncomingDeepLink = useCallback(
    async (
      rawUrl: string | null | undefined,
      notificationId?: string | null,
      meta?: Pick<NotificationTapPayload, "targetUserId" | "eventType">,
    ) => {
      if (!rawUrl && !notificationId) return
      const activeUserId = apiClient.scopeGuard.getScope()?.userId ?? activeAuthRecord?.userId ?? null
      const staffCapabilities =
        session.role === "staff" || session.role === "super_admin"
          ? (cachedStaffOverview?.capabilities ?? resolveStaffCapabilities({ role: session.role }))
          : null

      const resolution = resolveNotificationTapForActiveAccount({
        appLifecycleState: appStateRef.current === "active" ? "foreground" : "background",
        platform: Platform.OS === "ios" ? "ios" : "android",
        session,
        activeUserId,
        staffCapabilities,
        rawDeepLink: rawUrl,
        notificationId,
        payloadTargetUserId: meta?.targetUserId ?? null,
        payloadEventType: meta?.eventType ?? null,
      })

      if (resolution.clearPendingDeepLink) {
        setPendingDestination(null)
        await savePendingDeepLink(null)
      }

      if (resolution.status === "ignored" || !resolution.route) return

      if (resolution.status === "defer_until_signin" && resolution.parsedDestination) {
        setPendingDestination(resolution.parsedDestination)
        await savePendingDeepLink(resolution.parsedDestination.rawUrl)
        setActiveRoute("auth_signin")
        return
      }

      if (resolution.status === "blocked_wrong_account") {
        void clearPresentedNotificationsForAccountSwitch()
        setActiveNotificationDeepLink(null)
        setDeniedReason("unauthorized_role_link")
        setActiveRoute(resolution.route)
        return
      }

      if (
        resolution.status === "blocked_unauthorized_role" ||
        resolution.status === "blocked_missing_permission"
      ) {
        setActiveNotificationDeepLink(null)
        setDeniedReason("unauthorized_role_link")
        setActiveRoute(resolution.route)
        return
      }

      setDeniedReason(null)
      if (resolution.shouldMarkRead && notificationId && Platform.OS !== "web") {
        void apiClient.markNotificationsRead({ notificationId }).catch(() => undefined)
      }

      if (resolution.route === "portal_invoice_detail" && resolution.targetEntityId) {
        setActiveInvoiceDetailId(resolution.targetEntityId)
        setInvoiceDetailReturnRoute("portal_invoices")
        setActiveRoute("portal_invoice_detail")
        return
      }
      if (resolution.route === "portal_quote_detail" && resolution.targetEntityId) {
        setActiveQuoteDetailId(resolution.targetEntityId)
        setQuoteDetailReturnRoute("portal_quotes")
        setActiveRoute("portal_quote_detail")
        return
      }
      if (resolution.route === "portal_request_detail" && resolution.targetEntityId) {
        setActiveRequestDetailId(resolution.targetEntityId)
        setRequestDetailReturnRoute("portal_requests")
        setActiveRoute("portal_request_detail")
        return
      }
      if (resolution.route === "portal_documents" && resolution.targetEntityId) {
        setFocusedDocumentId(resolution.targetEntityId)
        setActiveRoute("portal_documents")
        return
      }
      if (resolution.route === "portal_chat" && resolution.targetEntityId) {
        setActiveChatConversationId(resolution.targetEntityId)
        setActiveChatTitle(undefined)
        setPreviewChatSim("normal")
        setChatReturnRoute("portal_messages")
        setActiveRoute("portal_chat")
        return
      }
      if (resolution.route === "portal_messages") {
        setPreviewMessagesSim("normal")
        setActiveRoute("portal_messages")
        return
      }
      if (resolution.route === "staff_whatsapp_inbox") {
        setPreviewWhatsAppOpenId(resolution.targetEntityId ?? null)
        setWhatsAppReturnRoute("staff_home")
        setActiveRoute("staff_whatsapp_inbox")
        return
      }
      if (resolution.route === "staff_mailbox") {
        setMailboxReturnRoute("staff_home")
        setActiveRoute("staff_mailbox")
        return
      }
      if (resolution.route === "staff_external_quotations") {
        setExternalQuotesReturnRoute("staff_home")
        setActiveRoute("staff_external_quotations")
        return
      }
      if (resolution.route === "staff_accounting") {
        setActiveRoute("staff_accounting")
        return
      }
      if (resolution.route === "staff_permissions_access") {
        setActiveRoute("staff_permissions_access")
        return
      }
      if (resolution.route === "legal_document") {
        setActiveLegalPage(
          isLegalPageKey(resolution.targetEntityId) ? resolution.targetEntityId : "privacy-policy",
        )
        setLegalReturnRoute(
          activeRoute === "splash" ? getHomeRouteForRole(session.role) : activeRoute,
        )
        setActiveRoute("legal_document")
        return
      }

      setActiveNotificationDeepLink(resolution.parsedDestination?.rawUrl ?? rawUrl ?? null)
      setActiveRoute(resolution.route)
    },
    [activeAuthRecord?.userId, activeRoute, apiClient, cachedStaffOverview?.capabilities, session],
  )

  useEffect(() => {
    if (Platform.OS === "web") return
    const unsubTap = subscribeToNotificationTapResponses(({ deepLink, notificationId, targetUserId, eventType }) => {
      void handleIncomingDeepLink(deepLink, notificationId, { targetUserId, eventType })
    })
    const urlSub = Linking.addEventListener("url", ({ url }) => {
      void handleIncomingDeepLink(url)
    })
    return () => {
      unsubTap()
      urlSub.remove()
    }
  }, [handleIncomingDeepLink])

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

  const openLegalPage = useCallback(
    (page: LegalPageKey, fromRoute: AppRouteId) => {
      setActiveLegalPage(page)
      setLegalReturnRoute(fromRoute)
      navigateTo("legal_document")
    },
    [navigateTo],
  )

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
      const previousUserId = apiClient.scopeGuard.getScope()?.userId ?? activeAuthRecord?.userId ?? null
      const switchedAccount = Boolean(previousUserId && previousUserId !== record.userId)
      if (switchedAccount) {
        // MOB-058: Never carry over Account A's OS notifications or pending deep link into Account B.
        void clearPresentedNotificationsForAccountSwitch()
        setActiveNotificationDeepLink(null)
        setRestoredDestination(null)
        await savePendingDeepLink(null)
      }
      await saveSessionMetadata(record)
      setActiveAuthRecord(record)
      setSignInBiometricNotice(null)
      const wipedPrevious = await mobileBiometricManager.enforceAccountSwitchIsolation(record.userId)
      if (wipedPrevious) {
        setBiometricBinding(null)
      }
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
      // MOB-029: Restore user-scoped local display preferences (locale & theme) on sign-in
      const scopedPrefs = await loadUserPreferences(record.userId)
      setPrefs(scopedPrefs)
      setSession(nextSession)
      setOtpChallenge(null)
      setPendingOtpSession(null)

      const effectivePending = switchedAccount ? null : pendingDestination
      const decision = resolvePostBootstrapRoute({
        onboardingCompleted: true,
        session: nextSession,
        pendingDestination: effectivePending,
      })
      const postAuthRoute =
        decision.restoredDestination?.rawUrl &&
        decision.restoredDestination.targetRoute === "customer_home" &&
        decision.restoredDestination.entityType
          ? "portal_notifications"
          : decision.route
      setActiveRoute(postAuthRoute)
      if (decision.restoredDestination?.rawUrl) {
        setActiveNotificationDeepLink(decision.restoredDestination.rawUrl)
      }
      setRestoredDestination(decision.restoredDestination)
      setPendingDestination(decision.retainedPendingDestination)
      setDeniedReason(decision.deniedReason)
      if (!decision.retainedPendingDestination) {
        await savePendingDeepLink(null)
      }
      syncWebQueryRoute(decision.route)

      // MOB-006: Prompt biometric enrollment once after verification unless already enabled or skipped
      const shouldPrompt = await mobileBiometricManager.shouldShowEnrollmentPrompt(
        record.userId,
        biometricCapability,
      )
      if (shouldPrompt) {
        setBiometricError(null)
        setBiometricInfo(null)
        setBiometricSheetMode("enroll")
      } else {
        // MOB-015: If biometric sheet is not shown, run push permission primer / silent device sync
        await maybePromptNotificationsAfterAuth(record.userId)
      }
    },
    [activeAuthRecord?.userId, apiClient, biometricCapability, maybePromptNotificationsAfterAuth, pendingDestination],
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
        const previousUserId = apiClient.scopeGuard.getScope()?.userId ?? activeAuthRecord?.userId
        if (Platform.OS !== "web") {
          // MOB-015: Revoke device push subscription BEFORE clearing session credentials on logout.
          void pushRegistrationManager
            .revokeCurrentDevice(previousUserId)
            .catch(() => undefined)
            .finally(() => {
              void apiClient.logout().catch(() => undefined)
            })
        } else {
          apiClient.scopeGuard.clearScope()
        }
        if (previousUserId) {
          void mobileOfflineCache.purgeAccount(previousUserId)
          void mobileUploadQueue.purgeAccountOnLogout(previousUserId)
          void mobileChatDraftStore.purgeAccount(previousUserId)
        }
        // MOB-006, MOB-008, MOB-009, MOB-015 & MOB-058: Unlink biometrics, clear OS notifications, close primer, and reset guest prefill
        void clearPresentedNotificationsForAccountSwitch()
        void savePendingDeepLink(null)
        setPendingDestination(null)
        setRestoredDestination(null)
        setActiveNotificationDeepLink(null)
        setPreviewWhatsAppOpenId(null)
        void mobileBiometricManager.revokeBinding()
        setBiometricBinding(null)
        setBiometricSheetMode(null)
        setCachedStaffOverview(null)
        setPreservedTeamRequests(INITIAL_PRESERVED_TEAM_REQUESTS_SNAPSHOT)
        setPreservedWhatsAppInbox(INITIAL_PRESERVED_WHATSAPP_INBOX_SNAPSHOT)
        setWhatsAppUnreadCount(0)
        setMailboxUnreadCount(0)
        setExternalQuotesUnreadCount(0)
        setDirectStageAttemptParam(null)
        setActiveReviewDocument(null)
        setProcessedReviewDocIds([])
        setReviewQueueBanner(null)
        setNotifPrimerVisible(false)
        setActiveAuthRecord(null)
        setGuestNav(createCleanGuestNavigationContext())
        setPreservedRequestsState(INITIAL_PRESERVED_REQUESTS_SNAPSHOT)
        setNewRequestDraft(createEmptyNewRequestDraft())
        setRegistrationPrefill(null)
        void clearSafeRegistrationDraft()
        void clearSessionMetadata()
        void loadUserPreferences("guest").then((guestPrefs) => setPrefs(guestPrefs))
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
      const postAuthRoute =
        decision.restoredDestination?.rawUrl &&
        decision.restoredDestination.targetRoute === "customer_home" &&
        decision.restoredDestination.entityType
          ? "portal_notifications"
          : decision.route
      setActiveRoute(postAuthRoute)
      if (decision.restoredDestination?.rawUrl) {
        setActiveNotificationDeepLink(decision.restoredDestination.rawUrl)
      }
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

  const persistAndSync = useCallback(
    async (next: UserAppPreferences) => {
      setPrefs(next)
      const scopeUserId = activeAuthRecord?.userId ?? "guest"
      await saveUserPreferences(next, scopeUserId)
      if (Platform.OS !== "web" && activeAuthRecord?.userId && permissionState === "granted") {
        void pushRegistrationManager
          .ensureRegisteredOnce({
            userId: activeAuthRecord.userId,
            platform: Platform.OS === "ios" ? "ios" : "android",
            channelVersion: ANDROID_CHANNELS.schemaVersion,
            soundEnabled: next.sound.soundEnabled,
            soundChoice: next.sound.soundChoice,
            locale: next.locale,
          })
          .then(() => setSyncWarning(false))
          .catch(() => setSyncWarning(true))
      }
    },
    [activeAuthRecord?.userId, permissionState, pushRegistrationManager],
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
    if (Platform.OS !== "web" && activeAuthRecord?.userId) {
      const result = await pushRegistrationManager.requestPermissionAndRegister(
        buildPushSyncContext(activeAuthRecord.userId),
      )
      setPermissionState(result.permission)
      if (result.registered) setSyncWarning(false)
      return
    }
    const nextState = await requestOsNotificationPermission()
    setPermissionState(nextState)
  }, [activeAuthRecord?.userId, buildPushSyncContext, pushRegistrationManager])

  const handleAllowNotificationsFromPrimer = useCallback(async () => {
    setNotifPrimerError(null)
    setNotifPrimerStatus(null)
    if (Platform.OS === "web") {
      // Never fake the native OS permission dialog in web preview!
      setNotifPrimerStatus(
        prefsRef.current.locale === "ar"
          ? "في تطبيق الهاتف الفعلي سيفتح هنا حوار إذن نظام Android/iOS الرسمي ويتم تسجيل الجهاز مرة واحدة في D1."
          : "On Android & iOS builds, the native OS permission dialog opens here and registers this device once in D1.",
      )
      return
    }
    const uid = activeAuthRecord?.userId
    setNotifPrimerBusy(true)
    try {
      if (uid) {
        const res = await pushRegistrationManager.requestPermissionAndRegister(
          buildPushSyncContext(uid),
        )
        setPermissionState(res.permission)
        if (res.permission === "granted") {
          setSyncWarning(false)
          setNotifPrimerStatus(
            prefsRef.current.locale === "ar"
              ? "تم تفعيل الإشعارات وتسجيل جهازك بنجاح."
              : "Notifications enabled and device registered.",
          )
          setTimeout(() => {
            setNotifPrimerVisible(false)
            setNotifPrimerStatus(null)
          }, 700)
        }
      } else {
        const nextPerm = await requestOsNotificationPermission()
        setPermissionState(nextPerm)
        if (nextPerm === "granted") setNotifPrimerVisible(false)
      }
    } catch {
      setNotifPrimerError(
        prefsRef.current.locale === "ar"
          ? "تعذر تسجيل الجهاز الآن، لكن يمكنك متابعة استخدام التطبيق بشكل طبيعي."
          : "Could not register this device right now, but you can continue using the app normally.",
      )
    } finally {
      setNotifPrimerBusy(false)
    }
  }, [activeAuthRecord?.userId, buildPushSyncContext, pushRegistrationManager])

  const handleContinueWithoutNotifications = useCallback(async () => {
    if (activeAuthRecord?.userId && Platform.OS !== "web") {
      await pushRegistrationManager.deferPrimer(activeAuthRecord.userId)
    }
    setNotifPrimerVisible(false)
    setNotifPrimerStatus(null)
    setNotifPrimerError(null)
    if (activeRoute === "notif_permission") {
      setPreviewNotifState(null)
      const next = session.status === "authenticated" ? getHomeRouteForRole(session.role) : "guest_home"
      setActiveRoute(next)
      syncWebQueryRoute(next)
    }
  }, [activeAuthRecord?.userId, activeRoute, pushRegistrationManager, session.role, session.status])

  const handleOpenDeviceSettingsFromPrimer = useCallback(async () => {
    await openDeviceNotificationSettings()
  }, [])

  // MOB-006: Handle biometric enrollment or biometric session unlock
  const handleConfirmBiometricSheet = useCallback(async () => {
    setBiometricError(null)
    setBiometricInfo(null)
    setBiometricBusy(true)
    try {
      if (biometricSheetMode === "enroll") {
        const targetRecord = activeAuthRecord ?? {
          userId: "usr_preview_biometric",
          email: "client@alexexport.test",
          role: session.role ?? "customer_admin",
          firstName: "Mohamed",
          lastName: "Preview",
          status: "active",
          customerId: "cust_preview_a",
          companyName: session.companyName ?? "Alexandria Exporting (Preview)",
          accountStatus: "active",
        }
        const hw =
          biometricCapability.hardwareType === "none" ? "face_id" : biometricCapability.hardwareType
        const enrolled = await mobileBiometricManager.enrollForUser({
          session: targetRecord,
          hardwareType: hw,
          authenticate: () =>
            promptNativeBiometricAuth({
              promptMessage: t.biometricSheetEnrollTitle,
              cancelLabel: t.biometricSkipBtn,
              fallbackLabel: t.biometricUsePasswordBtn,
            }),
        })
        if (!enrolled.ok) {
          setBiometricError(
            enrolled.reason === "cancelled"
              ? t.biometricErrorCancelled
              : enrolled.reason === "unavailable"
                ? t.biometricErrorUnavailable
                : t.biometricErrorFailed,
          )
          return
        }
        setBiometricBinding(enrolled.binding)
        setBiometricInfo(t.biometricEnabledNotice)
        const nextUid = targetRecord.userId
        setTimeout(() => {
          setBiometricSheetMode(null)
          setBiometricInfo(null)
          void maybePromptNotificationsAfterAuth(nextUid)
        }, 700)
        return
      }

      if (biometricSheetMode === "unlock") {
        const outcome = await mobileBiometricManager.unlockSession({
          authenticate: () =>
            promptNativeBiometricAuth({
              promptMessage: t.biometricSheetUnlockTitle,
              cancelLabel: t.biometricUsePasswordBtn,
              fallbackLabel: t.biometricUsePasswordBtn,
            }),
          refreshSession: async () => {
            if (Platform.OS === "web") return true
            return apiClient.refreshSession()
          },
          fetchAuthMe: async () => {
            if (Platform.OS === "web" && biometricBinding) {
              return {
                authenticated: true,
                user: {
                  id: biometricBinding.boundUserId,
                  email: "client@alexexport.test",
                  firstName: "Mohamed",
                  lastName: "Preview",
                  role: biometricBinding.role,
                  status: "active",
                },
                customer: {
                  id: "cust_preview_a",
                  companyName: "Alexandria Exporting (Preview)",
                  accountStatus: "active",
                },
              }
            }
            return apiClient.getAuthMe()
          },
        })

        if (!outcome.ok) {
          if (outcome.reason === "server_session_revoked" || outcome.reason === "account_mismatch") {
            setBiometricBinding(null)
          }
          const msg =
            outcome.reason === "biometric_cancelled"
              ? t.biometricErrorCancelled
              : outcome.reason === "server_session_revoked"
                ? t.biometricErrorServerRevoked
                : outcome.reason === "account_mismatch"
                  ? t.biometricErrorAccountMismatch
                  : outcome.reason === "biometric_unavailable"
                    ? t.biometricErrorUnavailable
                    : t.biometricErrorFailed
          setBiometricError(msg)
          setSignInBiometricNotice({ tone: "danger", message: msg })
          return
        }

        setBiometricSheetMode(null)
        await handleAuthenticatedSession(outcome.session)
      }
    } finally {
      setBiometricBusy(false)
    }
  }, [
    activeAuthRecord,
    apiClient,
    biometricBinding,
    biometricCapability.hardwareType,
    biometricSheetMode,
    handleAuthenticatedSession,
    session.companyName,
    session.role,
    t,
  ])

  const handleSkipOrPasswordFallback = useCallback(async () => {
    setBiometricError(null)
    if (biometricSheetMode === "enroll") {
      const uid = activeAuthRecord?.userId ?? "usr_preview_biometric"
      await mobileBiometricManager.skipForUser(uid)
      setBiometricSheetMode(null)
      if (activeAuthRecord?.userId) {
        void maybePromptNotificationsAfterAuth(activeAuthRecord.userId)
      }
      return
    }
    // Unlock mode fallback -> stay on Sign In with password input ready
    setBiometricSheetMode(null)
    setActiveRoute("auth_signin")
    syncWebQueryRoute("auth_signin")
  }, [activeAuthRecord?.userId, biometricSheetMode])

  const handleDisableBiometrics = useCallback(async () => {
    await mobileBiometricManager.revokeBinding()
    setBiometricBinding(null)
  }, [])

  const handleOpenServiceDetail = useCallback(
    (serviceKey: PortalRequestServiceKey, fromRoute: "guest_home" | "guest_services") => {
      setGuestNav((prev) => ({
        ...prev,
        selectedServiceKey: serviceKey,
        detailReturnRoute: fromRoute,
      }))
      navigateTo("guest_service_detail")
    },
    [navigateTo],
  )

  const handleRequestQuoteForService = useCallback(
    (serviceKey?: PortalRequestServiceKey) => {
      if (serviceKey) {
        const handoff = resolveQuoteServiceHandoff(serviceKey)
        setGuestNav((prev) => ({
          ...prev,
          selectedServiceKey: handoff.allowed ? handoff.sanitizedServiceKey : prev.selectedServiceKey,
          quoteHandoffServiceKey: handoff.allowed ? handoff.sanitizedServiceKey : null,
        }))
      } else {
        setGuestNav((prev) => ({ ...prev, quoteHandoffServiceKey: null }))
      }
      navigateTo("guest_quote")
    },
    [navigateTo],
  )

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
          biometricBinding={biometricBinding}
          biometricNotice={signInBiometricNotice}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBackToGuest={() => navigateTo("guest_home")}
          onGoToRegister={() => navigateTo("auth_register")}
          onGoToForgotPassword={() => navigateTo("auth_forgot_password")}
          onOpenLegalPage={(page) => openLegalPage(page, "auth_signin")}
          onRequestBiometricUnlock={() => {
            setBiometricError(null)
            setBiometricInfo(null)
            if (biometricBinding) {
              setBiometricSheetMode("unlock")
            } else if (Platform.OS === "web") {
              setBiometricSheetMode("enroll")
            } else {
              setSignInBiometricNotice({
                tone: "info",
                message: t.biometricErrorUnavailable,
              })
            }
          }}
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

    if (activeRoute === "guest_home") {
      return (
        <GuestHomeScreen
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          lastViewedServiceKey={guestNav.selectedServiceKey}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onOpenAllServices={() => navigateTo("guest_services")}
          onOpenServiceDetail={(key) => handleOpenServiceDetail(key, "guest_home")}
          onRequestQuoteForService={(key) => handleRequestQuoteForService(key)}
          onOpenTrackShipment={(query) => {
            if (typeof query === "string" && query.trim()) {
              setGuestNav((prev) => ({ ...prev, trackQuery: query.trim() }))
            }
            navigateTo("guest_track")
          }}
          onGoToSignIn={() => navigateTo("auth_signin")}
          onGoToRegister={() => navigateTo("auth_register")}
          onOpenSettings={() => {
            setSettingsReturnRoute("guest_home")
            navigateTo("settings")
          }}
          onOpenLegalPage={(page) => openLegalPage(page, "guest_home")}
        />
      )
    }

    if (activeRoute === "guest_services") {
      return (
        <GuestServicesScreen
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          selectedServiceKey={guestNav.selectedServiceKey}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBackToHome={() => navigateTo("guest_home")}
          onOpenServiceDetail={(key) => handleOpenServiceDetail(key, "guest_services")}
          onRequestQuoteForService={(key) => handleRequestQuoteForService(key)}
          onOpenTrackShipment={() => navigateTo("guest_track")}
          onGoToSignIn={() => navigateTo("auth_signin")}
        />
      )
    }

    if (activeRoute === "guest_service_detail") {
      return (
        <GuestServiceDetailScreen
          serviceKey={guestNav.selectedServiceKey ?? "sea_freight"}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBack={() => navigateTo(guestNav.detailReturnRoute)}
          onProceedToQuote={(key) => handleRequestQuoteForService(key)}
        />
      )
    }

    if (activeRoute === "guest_quote") {
      return (
        <GuestQuickQuoteScreen
          apiClient={apiClient}
          initialServiceKey={guestNav.quoteHandoffServiceKey ?? guestNav.selectedServiceKey}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBackToGuest={() => navigateTo("guest_home")}
          onOpenServices={() => navigateTo("guest_services")}
          onOpenTrack={() => navigateTo("guest_track")}
          onGoToSignIn={() => navigateTo("auth_signin")}
          onProceedToRegisterCompany={(prefill) => {
            setRegistrationPrefill(prefill)
            navigateTo("auth_register")
          }}
        />
      )
    }

    if (activeRoute === "guest_track") {
      return (
        <GuestTrackShipmentScreen
          apiClient={apiClient}
          initialReference={guestNav.trackQuery}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBackToHome={() => navigateTo("guest_home")}
          onOpenServices={() => navigateTo("guest_services")}
          onOpenQuote={() => handleRequestQuoteForService()}
          onGoToSignIn={() => navigateTo("auth_signin")}
        />
      )
    }

    if (activeRoute === "auth_register") {
      return (
        <RegisterCompanyScreen
          apiClient={apiClient}
          initialStep={initialRegisterStep}
          prefill={registrationPrefill}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBackToGuest={() => navigateTo("guest_home")}
          onGoToSignIn={() => navigateTo("auth_signin")}
          onOpenLegalPage={(page) => openLegalPage(page, "auth_register")}
          onRegistered={(record) => {
            setRegistrationPrefill(null)
            setPreviewOnboardingStage("verify_contact")
            void handleAuthenticatedSession(record)
          }}
        />
      )
    }

    if (activeRoute === "account_onboarding") {
      return (
        <AccountOnboardingScreen
          apiClient={apiClient}
          initialPreviewStage={previewOnboardingStage}
          companyNameFallback={session.companyName}
          emailFallback={activeAuthRecord?.email ?? null}
          recentUploadedDocs={onboardingUploadedDocs}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onLaunchDocumentUpload={(ctx) => {
            setUploadReturnOrigin("account_onboarding")
            setActiveUploadContext(ctx)
            setScannedCandidateHandoff(null)
            setPreviewReviewUploadSim("setup_checklist")
            void (async () => {
              const [perm, persisted] = await Promise.all([
                checkCameraPermission(),
                loadCameraPrimerState(),
              ])
              setCameraPermState(perm)
              setCameraPromptedBefore(persisted.hasPromptedBefore)
              const flow = resolveCameraPrimerFlow({
                permission: perm,
                hasPromptedBefore: persisted.hasPromptedBefore,
              })
              if (!flow.showPrimer) {
                setPreviewScanSim("viewfinder")
                navigateTo("portal_scan_document")
              } else {
                navigateTo("portal_camera_permission")
              }
            })()
          }}
          onApprovedEnterPortal={() => {
            setSession((prev) => ({ ...prev, accountStatus: "active" }))
            setActiveRoute("customer_home")
            syncWebQueryRoute("customer_home")
          }}
          onSignOut={() => handleSimulateSession("guest")}
        />
      )
    }

    if (activeRoute === "notif_permission") {
      return (
        <NotificationPermissionPrimer
          presentation="screen"
          visible
          permissionState={previewNotifState ?? permissionState}
          busy={notifPrimerBusy}
          statusMessage={notifPrimerStatus}
          errorMessage={notifPrimerError}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onAllowNotifications={() => void handleAllowNotificationsFromPrimer()}
          onOpenDeviceSettings={() => void handleOpenDeviceSettingsFromPrimer()}
          onContinueLater={() => void handleContinueWithoutNotifications()}
        />
      )
    }

    if (activeRoute === "portal_notifications") {
      return (
        <NotificationsScreen
          apiClient={apiClient}
          session={session}
          initialDeepLinkUrl={activeNotificationDeepLink}
          previewSimulation={previewNotifSim}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBack={() => {
            setActiveNotificationDeepLink(null)
            const home = getHomeRouteForRole(session.role)
            setActiveRoute(home)
            syncWebQueryRoute(home)
          }}
        />
      )
    }

    if (activeRoute === "portal_new_request") {
      return (
        <NewRequestScreen
          apiClient={apiClient}
          draft={newRequestDraft}
          onChangeDraft={setNewRequestDraft}
          initialStep={newRequestInitialStep}
          initialSubmittedPreview={newRequestSubmittedPreview}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBack={() => navigateTo(newRequestReturnRoute)}
          onTrackCreatedRequest={(reqId) => {
            setActiveRequestDetailId(reqId)
            setPreviewRequestDetailMode("full")
            setRequestDetailReturnRoute("portal_requests")
            navigateTo("portal_request_detail")
          }}
          onReturnToRequests={() => navigateTo("portal_requests")}
        />
      )
    }

    if (activeRoute === "portal_quotes") {
      return (
        <QuotesListScreen
          apiClient={apiClient}
          refreshNonce={quotesRefreshNonce}
          previewStatusOverrides={previewQuoteStatusOverrides}
          statusFeedbackBanner={quotesActionBanner}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onOpenQuoteDetail={(q) => {
            setQuotesActionBanner(null)
            setActiveQuoteDetailId(q.id)
            setPreviewQuoteDetailSim(q.isExpired ? "expired" : "active")
            setPreviewQuoteInitialSheet(null)
            setPreviewQuoteSimulateConflict(false)
            setQuoteDetailReturnRoute("portal_quotes")
            navigateTo("portal_quote_detail")
          }}
          onSelectBottomTab={(tab) => {
            if (tab === "portal_quotes") return
            if (tab === "customer_home") {
              navigateTo("customer_home")
              return
            }
            if (tab === "portal_requests") {
              navigateTo("portal_requests")
              return
            }
            if (tab === "portal_invoices") {
              setPreviewInvoicesListSim("normal")
              navigateTo("portal_invoices")
              return
            }
            if (tab === "portal_documents") {
              setFocusedDocumentId(null)
              setPreviewDocumentsSim("normal")
              navigateTo("portal_documents")
              return
            }
            if (tab === "portal_account") {
              setPreviewAccountSim("normal")
              navigateTo("portal_account")
              return
            }
            navigateTo("customer_home")
          }}
        />
      )
    }

    if (activeRoute === "portal_quote_detail") {
      return (
        <QuoteDetailsScreen
          apiClient={apiClient}
          quoteId={activeQuoteDetailId}
          previewSim={previewQuoteDetailSim}
          initialDecisionSheet={previewQuoteInitialSheet}
          simulateConflictPreview={previewQuoteSimulateConflict}
          previewStatusOverride={previewQuoteStatusOverrides[activeQuoteDetailId] ?? null}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBack={() => {
            setPreviewQuoteInitialSheet(null)
            setPreviewQuoteSimulateConflict(false)
            navigateTo(quoteDetailReturnRoute)
          }}
          onOpenLinkedRequest={(reqId) => {
            setPreviewQuoteInitialSheet(null)
            setPreviewQuoteSimulateConflict(false)
            setActiveRequestDetailId(reqId)
            setPreviewRequestDetailMode("full")
            setRequestDetailReturnRoute("portal_requests")
            navigateTo("portal_request_detail")
          }}
          onAcceptedNavigateToRequest={(result) => {
            setPreviewQuoteInitialSheet(null)
            setPreviewQuoteSimulateConflict(false)
            setQuotesRefreshNonce((n) => n + 1)
            setPreviewQuoteStatusOverrides((prev) => ({
              ...prev,
              [result.quoteId]: result.quoteStatus,
            }))
            setActiveRequestDetailId(result.requestId ?? "req_prev_0041")
            setPreviewRequestDetailMode("full")
            setRequestDetailReturnRoute("portal_requests")
            navigateTo("portal_request_detail")
          }}
          onDeclinedReturnToQuotes={(result) => {
            setPreviewQuoteInitialSheet(null)
            setPreviewQuoteSimulateConflict(false)
            setQuotesRefreshNonce((n) => n + 1)
            setPreviewQuoteStatusOverrides((prev) => ({
              ...prev,
              [result.quoteId]: "rejected",
            }))
            setQuotesActionBanner(
              prefs.locale === "ar"
                ? "تم تسجيل رفض عرض السعر وتحديث حالة العروض."
                : "Quote decline recorded and quotes list refreshed.",
            )
            navigateTo("portal_quotes")
          }}
        />
      )
    }

    if (activeRoute === "portal_invoices") {
      return (
        <InvoicesListScreen
          apiClient={apiClient}
          accountScopeUserId={activeAuthRecord?.userId ?? null}
          previewSim={previewInvoicesListSim}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onOpenInvoiceDetail={(inv) => {
            setActiveInvoiceDetailId(inv.id)
            setPreviewInvoiceDetailSim("normal")
            setInvoiceDetailReturnRoute("portal_invoices")
            navigateTo("portal_invoice_detail")
          }}
          onSelectBottomTab={(tab) => {
            if (tab === "portal_invoices") return
            if (tab === "customer_home") {
              navigateTo("customer_home")
              return
            }
            if (tab === "portal_requests") {
              navigateTo("portal_requests")
              return
            }
            if (tab === "portal_quotes") {
              navigateTo("portal_quotes")
              return
            }
            if (tab === "portal_documents") {
              setFocusedDocumentId(null)
              setPreviewDocumentsSim("normal")
              navigateTo("portal_documents")
              return
            }
            if (tab === "portal_account") {
              setPreviewAccountSim("normal")
              navigateTo("portal_account")
              return
            }
            navigateTo("customer_home")
          }}
        />
      )
    }

    if (activeRoute === "portal_documents") {
      return (
        <DocumentsVaultScreen
          apiClient={apiClient}
          accountScopeUserId={activeAuthRecord?.userId ?? null}
          initialScopeTab={documentsScopeTab}
          focusedDocumentId={focusedDocumentId}
          readyCandidateBanner={documentsUploadBanner}
          previewSim={previewDocumentsSim}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onOpenLinkedRequest={(reqId) => {
            setActiveRequestDetailId(reqId)
            setPreviewRequestDetailMode("full")
            setRequestDetailReturnRoute("portal_requests")
            navigateTo("portal_request_detail")
          }}
          onRequestUploadDocument={(ctx) => {
            setDocumentsUploadBanner(null)
            setUploadReturnOrigin("portal_documents")
            setPreviewReviewUploadSim(ctx.scope === "request" ? "request_doc" : "normal")
            setActiveUploadContext(ctx)
            setScannedCandidateHandoff(null)
            void (async () => {
              const [perm, persisted] = await Promise.all([
                checkCameraPermission(),
                loadCameraPrimerState(),
              ])
              setCameraPermState(perm)
              setCameraPromptedBefore(persisted.hasPromptedBefore)
              const flow = resolveCameraPrimerFlow({
                permission: perm,
                hasPromptedBefore: persisted.hasPromptedBefore,
              })
              if (!flow.showPrimer) {
                setPreviewScanSim("viewfinder")
                navigateTo("portal_scan_document")
              } else {
                navigateTo("portal_camera_permission")
              }
            })()
          }}
          onSessionExpired={() => {
            setSession({ status: "unauthenticated", role: null })
            navigateTo("auth_signin")
          }}
          onSelectBottomTab={(tab) => {
            if (tab === "portal_documents") return
            if (tab === "customer_home") {
              navigateTo("customer_home")
              return
            }
            if (tab === "portal_requests") {
              navigateTo("portal_requests")
              return
            }
            if (tab === "portal_quotes") {
              navigateTo("portal_quotes")
              return
            }
            if (tab === "portal_invoices") {
              setPreviewInvoicesListSim("normal")
              navigateTo("portal_invoices")
              return
            }
            if (tab === "portal_account") {
              setPreviewAccountSim("normal")
              navigateTo("portal_account")
              return
            }
            navigateTo("customer_home")
          }}
        />
      )
    }

    if (activeRoute === "portal_invoice_detail") {
      return (
        <InvoiceDetailsScreen
          apiClient={apiClient}
          invoiceId={activeInvoiceDetailId}
          accountScopeUserId={activeAuthRecord?.userId ?? null}
          previewSim={previewInvoiceDetailSim}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBack={() => {
            setPreviewInvoiceDetailSim("normal")
            navigateTo(invoiceDetailReturnRoute)
          }}
          onOpenLinkedRequest={(reqId) => {
            setActiveRequestDetailId(reqId)
            setPreviewRequestDetailMode("full")
            setRequestDetailReturnRoute("portal_requests")
            navigateTo("portal_request_detail")
          }}
        />
      )
    }

    if (activeRoute === "portal_camera_permission") {
      return (
        <CameraPermissionPrimerScreen
          uploadContext={activeUploadContext}
          initialPermissionState={cameraPermState}
          hasPromptedBefore={cameraPromptedBefore}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBack={() => navigateTo(uploadReturnOrigin)}
          onCameraGrantedOpenScanner={() => {
            setPreviewScanSim("viewfinder")
            navigateTo("portal_scan_document")
          }}
          onAlternativeFileSelected={(candidate) => {
            setScannedCandidateHandoff(candidate)
            navigateTo("portal_document_review_upload")
          }}
        />
      )
    }

    if (activeRoute === "portal_scan_document") {
      return (
        <ScanDocumentScreen
          uploadContext={activeUploadContext}
          previewSim={previewScanSim}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onCancel={() => {
            if (scannedCandidateHandoff?.tempUri) {
              revokeTemporaryLocalUri(scannedCandidateHandoff.tempUri)
            }
            setScannedCandidateHandoff(null)
            navigateTo(uploadReturnOrigin)
          }}
          onReadyForReview={(candidate) => {
            setScannedCandidateHandoff(candidate)
            navigateTo("portal_document_review_upload")
          }}
        />
      )
    }

    if (activeRoute === "portal_document_review_upload") {
      const activeCandidate: ScannedDocumentCandidate = scannedCandidateHandoff ?? {
        captureId: "cap_fallback_review",
        tempUri: "file:///tmp/nilelink_review_fallback.pdf",
        fileName: "company_document.pdf",
        mimeType: "application/pdf",
        sizeBytes: 840_000,
        rotation: 0,
        enhancement: "high_contrast",
        quad: DEFAULT_DOCUMENT_QUAD,
        source: "camera_scan",
        uploadStarted: false,
      }
      return (
        <ReviewUploadDocumentScreen
          apiClient={apiClient}
          accountScopeUserId={activeAuthRecord?.userId ?? null}
          candidate={activeCandidate}
          uploadContext={activeUploadContext}
          returnOrigin={uploadReturnOrigin}
          previewSim={previewReviewUploadSim}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBackToScanner={() => {
            setPreviewScanSim("viewfinder")
            navigateTo("portal_scan_document")
          }}
          onCancelAndDiscard={() => {
            if (scannedCandidateHandoff?.tempUri) {
              revokeTemporaryLocalUri(scannedCandidateHandoff.tempUri)
            }
            setScannedCandidateHandoff(null)
            navigateTo(uploadReturnOrigin)
          }}
          onUploadConfirmed={({ documents, scope, returnOrigin: origin }) => {
            setScannedCandidateHandoff(null)
            const first = documents[0]
            if (origin === "account_onboarding") {
              if (first) {
                setOnboardingUploadedDocs((prev) => [
                  ...prev.filter((d) => d.category !== first.category),
                  {
                    id: first.id,
                    category: first.category,
                    title: first.title,
                    fileName: first.fileName,
                    status: "pending_review",
                  },
                ])
              }
              navigateTo("account_onboarding")
              return
            }
            setDocumentsScopeTab(scope)
            if (first) {
              setDocumentsUploadBanner(
                prefs.locale === "ar"
                  ? `تم إقرار رفع «${first.title}» على الخادم — الحالة الحالية: قيد المراجعة.`
                  : `Server confirmed upload of "${first.title}" — status: Pending review.`,
              )
            }
            navigateTo("portal_documents")
          }}
          onOpenLinkedRequest={(reqId) => {
            setScannedCandidateHandoff(null)
            setActiveRequestDetailId(reqId)
            setPreviewRequestDetailMode("full")
            setRequestDetailReturnRoute("portal_requests")
            navigateTo("portal_request_detail")
          }}
          onSessionExpired={() => {
            setSession({ status: "unauthenticated", role: null })
            navigateTo("auth_signin")
          }}
        />
      )
    }

    if (activeRoute === "portal_request_detail") {
      return (
        <RequestDetailsScreen
          apiClient={apiClient}
          requestId={activeRequestDetailId}
          previewMode={previewRequestDetailMode}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBack={() => navigateTo(requestDetailReturnRoute)}
          onOpenLinkedQuote={(qId) => {
            setActiveQuoteDetailId(qId)
            setPreviewQuoteDetailSim("active")
            setQuoteDetailReturnRoute("portal_request_detail")
            navigateTo("portal_quote_detail")
          }}
          onOpenLinkedInvoice={(invId) => {
            setActiveInvoiceDetailId(invId)
            setPreviewInvoiceDetailSim("normal")
            setInvoiceDetailReturnRoute("portal_request_detail")
            navigateTo("portal_invoice_detail")
          }}
          onOpenLinkedDocument={(docId) => {
            setFocusedDocumentId(docId)
            setDocumentsScopeTab("request")
            setPreviewDocumentsSim("normal")
            navigateTo("portal_documents")
          }}
        />
      )
    }

    if (activeRoute === "portal_requests") {
      return (
        <ServiceRequestsScreen
          apiClient={apiClient}
          preservedState={preservedRequestsState}
          onPersistState={setPreservedRequestsState}
          initialFiltersSheetOpen={previewRequestsFiltersOpen}
          previewEmptyAccount={previewRequestsEmptyAccount}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onOpenRequestDetail={(req) => {
            setActiveRequestDetailId(req.id)
            setPreviewRequestDetailMode(req.id === "req_prev_0039" ? "no_ucr" : "full")
            setRequestDetailReturnRoute("portal_requests")
            navigateTo("portal_request_detail")
          }}
          onOpenNewRequest={() => {
            setNewRequestInitialStep(1)
            setNewRequestSubmittedPreview(null)
            setNewRequestReturnRoute("portal_requests")
            navigateTo("portal_new_request")
          }}
          onSelectBottomTab={(tab) => {
            if (tab === "portal_requests") return
            if (tab === "customer_home") {
              navigateTo("customer_home")
              return
            }
            if (tab === "portal_quotes") {
              navigateTo("portal_quotes")
              return
            }
            if (tab === "portal_invoices") {
              setPreviewInvoicesListSim("normal")
              navigateTo("portal_invoices")
              return
            }
            if (tab === "portal_documents") {
              setFocusedDocumentId(null)
              setPreviewDocumentsSim("normal")
              navigateTo("portal_documents")
              return
            }
            if (tab === "portal_account") {
              setPreviewAccountSim("normal")
              navigateTo("portal_account")
              return
            }
            navigateTo("customer_home")
          }}
        />
      )
    }

    if (activeRoute === "portal_messages") {
      return (
        <MessagesListScreen
          apiClient={apiClient}
          accountScopeUserId={activeAuthRecord?.userId ?? null}
          viewerRole={session.role}
          previewSim={previewMessagesSim}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBack={() => navigateTo(getHomeRouteForRole(session.role))}
          onOpenConversation={(conv) => {
            setActiveChatConversationId(conv.id)
            setActiveChatTitle(conv.title)
            setPreviewChatSim("normal")
            setChatReturnRoute("portal_messages")
            navigateTo("portal_chat")
          }}
          onSessionExpired={() => {
            setSession({ status: "unauthenticated", role: null })
            navigateTo("auth_signin")
          }}
        />
      )
    }

    if (activeRoute === "portal_chat") {
      return (
        <ChatThreadScreen
          apiClient={apiClient}
          conversationId={activeChatConversationId}
          conversationTitle={activeChatTitle}
          accountScopeUserId={activeAuthRecord?.userId ?? null}
          currentUserName={session.userName}
          previewSim={previewChatSim}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBack={() => navigateTo(chatReturnRoute)}
          onSessionExpired={() => {
            setSession({ status: "unauthenticated", role: null })
            navigateTo("auth_signin")
          }}
        />
      )
    }

    if (activeRoute === "portal_account") {
      return (
        <AccountScreen
          apiClient={apiClient}
          previewSim={previewAccountSim}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onOpenCompanyInfo={(profileData) => {
            setCachedProfileForCompany(profileData)
            setPreviewCompanyInfoSim(
              profileData?.user.isSubAccount || session.role === "customer"
                ? "sub_account"
                : "admin",
            )
            navigateTo("portal_company_info")
          }}
          onOpenSubAccounts={(profileData) => {
            setCachedProfileForCompany(profileData)
            setPreviewSubAccountsSim(
              profileData?.user.isSubAccount ? "sub_account" : "main",
            )
            navigateTo("portal_sub_accounts")
          }}
          onOpenSecurity={() => navigateTo("portal_security")}
          onOpenCommunicationChannels={() => {
            setPreviewChannelsSim("normal")
            setChannelsReturnRoute("portal_account")
            navigateTo("portal_communication_channels")
          }}
          onOpenMessages={() => {
            setPreviewMessagesSim("normal")
            navigateTo("portal_messages")
          }}
          onOpenSettings={() => {
            setSettingsReturnRoute("portal_account")
            navigateTo("settings")
          }}
          onProfileNameUpdated={(fullName) => {
            setSession((prev) => ({ ...prev, userName: fullName }))
          }}
          onSignOut={() => handleSimulateSession("guest")}
          onSessionExpired={() => {
            setSession({ status: "unauthenticated", role: null })
            navigateTo("auth_signin")
          }}
          onSelectBottomTab={(tab) => {
            if (tab === "portal_account") return
            if (tab === "customer_home") {
              navigateTo("customer_home")
              return
            }
            if (tab === "portal_requests") {
              navigateTo("portal_requests")
              return
            }
            if (tab === "portal_quotes") {
              navigateTo("portal_quotes")
              return
            }
            if (tab === "portal_invoices") {
              setPreviewInvoicesListSim("normal")
              navigateTo("portal_invoices")
              return
            }
            if (tab === "portal_documents") {
              setFocusedDocumentId(null)
              setPreviewDocumentsSim("normal")
              navigateTo("portal_documents")
              return
            }
            navigateTo("customer_home")
          }}
        />
      )
    }

    if (activeRoute === "portal_company_info") {
      return (
        <CompanyInfoScreen
          apiClient={apiClient}
          initialProfile={cachedProfileForCompany}
          previewSim={previewCompanyInfoSim}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBack={() => navigateTo("portal_account")}
          onCompanyNameUpdated={(companyName) => {
            setSession((prev) => ({ ...prev, companyName }))
          }}
          onSessionExpired={() => {
            setSession({ status: "unauthenticated", role: null })
            navigateTo("auth_signin")
          }}
        />
      )
    }

    if (activeRoute === "portal_security") {
      return (
        <SecurityScreen
          apiClient={apiClient}
          biometricEnabled={Boolean(biometricBinding)}
          canEnableBiometrics={biometricCapability.available && session.status === "authenticated"}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBack={() => navigateTo("portal_account")}
          onOpenCommunicationChannels={() => {
            setPreviewChannelsSim("normal")
            setChannelsReturnRoute("portal_security")
            navigateTo("portal_communication_channels")
          }}
          onToggleBiometrics={() => {
            if (biometricBinding) {
              void handleDisableBiometrics()
            } else {
              setBiometricError(null)
              setBiometricInfo(null)
              setBiometricSheetMode("enroll")
            }
          }}
          onSessionExpired={() => {
            setSession({ status: "unauthenticated", role: null })
            navigateTo("auth_signin")
          }}
        />
      )
    }

    if (activeRoute === "portal_communication_channels") {
      return (
        <CommunicationChannelsScreen
          apiClient={apiClient}
          previewSim={previewChannelsSim}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBack={() => navigateTo(channelsReturnRoute)}
          onSessionExpired={() => {
            setSession({ status: "unauthenticated", role: null })
            navigateTo("auth_signin")
          }}
        />
      )
    }

    if (activeRoute === "customer_home") {
      return (
        <CustomerHomeScreen
          apiClient={apiClient}
          session={session}
          simulateFinancialsError={previewSimulateFinancialsError}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          deniedReason={deniedReason}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onOpenNotifications={() => {
            setPreviewNotifSim("normal")
            setActiveNotificationDeepLink(null)
            navigateTo("portal_notifications")
          }}
          onOpenMessages={() => {
            setPreviewMessagesSim("normal")
            navigateTo("portal_messages")
          }}
          onOpenAccount={() => {
            setPreviewAccountSim("normal")
            navigateTo("portal_account")
          }}
          onOpenRequests={() => {
            setPreviewRequestsFiltersOpen(false)
            setPreviewRequestsEmptyAccount(false)
            navigateTo("portal_requests")
          }}
          onOpenRequestDetail={(reqId) => {
            setActiveRequestDetailId(reqId)
            setPreviewRequestDetailMode("full")
            setRequestDetailReturnRoute("customer_home")
            navigateTo("portal_request_detail")
          }}
          onOpenNewRequest={() => {
            setNewRequestInitialStep(1)
            setNewRequestSubmittedPreview(null)
            setNewRequestReturnRoute("customer_home")
            navigateTo("portal_new_request")
          }}
          onOpenQuotes={() => navigateTo("portal_quotes")}
          onOpenInvoices={() => {
            setPreviewInvoicesListSim("normal")
            navigateTo("portal_invoices")
          }}
          onOpenDocuments={() => {
            setFocusedDocumentId(null)
            setDocumentsScopeTab("account")
            setPreviewDocumentsSim("normal")
            navigateTo("portal_documents")
          }}
          onOpenSettings={() => {
            setSettingsReturnRoute("portal_account")
            navigateTo("settings")
          }}
          onSignOut={() => handleSimulateSession("guest")}
        />
      )
    }

    if (activeRoute === "staff_home") {
      return (
        <TeamOverviewScreen
          apiClient={apiClient}
          session={session}
          previewRolePreset={previewTeamRolePreset}
          onChangePreviewRolePreset={(preset) => {
            setPreviewTeamRolePreset(preset)
            setSession((prev) => ({
              ...prev,
              role: preset === "super_admin" ? "super_admin" : "staff",
            }))
          }}
          onOverviewLoaded={setCachedStaffOverview}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onOpenRequests={() => {
            setDirectStageAttemptParam(null)
            navigateTo("staff_requests")
          }}
          onOpenDocuments={() => {
            setReviewQueueBanner(null)
            navigateTo("staff_documents")
          }}
          onOpenCustomers={() => {
            setPreviewClientsSim("normal")
            setPreviewClientsInitialQuery("")
            navigateTo("staff_customers")
          }}
          onOpenAccounting={() => {
            setAccountingReturnRoute("staff_home")
            setPreviewAccountingView("overview")
            setPreviewAccountingMultiPage(false)
            setPreviewAccountingRolePreset(
              previewTeamRolePreset === "docs_staff"
                ? "docs_staff"
                : previewTeamRolePreset === "designer"
                  ? "designer"
                  : previewTeamRolePreset === "accounts_staff"
                    ? "accounts_staff"
                    : "super_admin",
            )
            navigateTo("staff_accounting")
          }}
          onOpenWhatsAppInbox={() => {
            setWhatsAppReturnRoute("staff_home")
            setPreviewWhatsAppSim(
              previewTeamRolePreset === "super_admin"
                ? "super_admin"
                : previewTeamRolePreset === "designer"
                  ? "unauthorized"
                  : "authorized",
            )
            navigateTo("staff_whatsapp_inbox")
          }}
          whatsAppUnreadCount={
            Platform.OS === "web" && previewTeamRolePreset === "designer"
              ? 0
              : whatsAppUnreadCount
          }
          onOpenMailbox={() => {
            setMailboxReturnRoute("staff_home")
            setPreviewMailboxSim("connected")
            setPreviewMailboxFolder("INBOX")
            setPreviewMailboxMode("chat")
            setPreviewMailboxSettings(false)
            setPreviewMailboxOpenUid(null)
            setPreviewMailboxReader("none")
            setPreviewMailboxCompose("none")
            setPreviewMailboxComposeSim("normal")
            navigateTo("staff_mailbox")
          }}
          mailboxUnreadCount={mailboxUnreadCount}
          onOpenExternalQuotations={() => {
            setExternalQuotesReturnRoute("staff_home")
            setPreviewExternalQuotesSim(
              previewTeamRolePreset === "super_admin" ? "two_new" : "unauthorized",
            )
            navigateTo("staff_external_quotations")
          }}
          externalQuotesUnreadCount={
            Platform.OS === "web" && previewTeamRolePreset !== "super_admin"
              ? 0
              : externalQuotesUnreadCount
          }
          onOpenMore={() => navigateTo("staff_more")}
          onOpenMessages={() => {
            setPreviewMessagesSim("normal")
            navigateTo("portal_messages")
          }}
          onOpenNotifications={() => {
            setPreviewNotifSim("normal")
            setActiveNotificationDeepLink(null)
            navigateTo("portal_notifications")
          }}
          onOpenSettings={() => {
            setSettingsReturnRoute("staff_home")
            navigateTo("settings")
          }}
          onSessionExpired={() => {
            setCachedStaffOverview(null)
            setSession({ status: "unauthenticated", role: null })
            navigateTo("auth_signin")
          }}
          onUnauthorizedAccess={() => {
            setCachedStaffOverview(null)
            setDeniedReason("unauthorized_role_link")
            navigateTo(getHomeRouteForRole(session.role))
          }}
        />
      )
    }

    if (activeRoute === "staff_requests") {
      const effectiveCapabilities =
        cachedStaffOverview?.capabilities ??
        (Platform.OS === "web"
          ? createIsolatedWebPreviewStaffOverview(previewTeamRolePreset, prefs.locale).capabilities
          : resolveStaffCapabilities({ role: session.role }))
      return (
        <TeamRequestsScreen
          apiClient={apiClient}
          session={session}
          currentStaffUserId={activeAuthRecord?.userId ?? "staff_me"}
          capabilities={effectiveCapabilities}
          preservedState={preservedTeamRequests}
          onPersistState={setPreservedTeamRequests}
          refreshNonce={teamRequestsRefreshNonce}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onOpenRequestManage={(item) => {
            setActiveTeamManageRequestId(item.id)
            setDirectStageAttemptParam(null)
            navigateTo("staff_manage_request")
          }}
          onSelectBottomTab={(tab) => {
            if (tab === "staff_requests") return
            if (tab === "staff_home") {
              navigateTo("staff_home")
              return
            }
            if (tab === "staff_documents") {
              setReviewQueueBanner(null)
              navigateTo("staff_documents")
              return
            }
            if (tab === "staff_customers") {
              setPreviewClientsSim("normal")
              navigateTo("staff_customers")
              return
            }
            if (tab === "staff_more") {
              navigateTo("staff_more")
              return
            }
            navigateTo("staff_home")
          }}
          onSessionExpired={() => {
            setCachedStaffOverview(null)
            setSession({ status: "unauthenticated", role: null })
            navigateTo("auth_signin")
          }}
          onUnauthorizedAccess={() => {
            setCachedStaffOverview(null)
            setDeniedReason("unauthorized_role_link")
            navigateTo(getHomeRouteForRole(session.role))
          }}
        />
      )
    }

    if (activeRoute === "staff_manage_request") {
      const effectiveCapabilities =
        cachedStaffOverview?.capabilities ??
        (Platform.OS === "web"
          ? createIsolatedWebPreviewStaffOverview(previewTeamRolePreset, prefs.locale).capabilities
          : resolveStaffCapabilities({ role: session.role }))
      return (
        <TeamManageRequestScreen
          apiClient={apiClient}
          requestId={activeTeamManageRequestId}
          session={session}
          currentStaffUserId={activeAuthRecord?.userId ?? "staff_me"}
          capabilities={effectiveCapabilities}
          initialDirectStageAttempt={directStageAttemptParam}
          initialOpenMilestoneSheet={previewOpenMilestoneSheet}
          previewMilestoneSim={previewMilestoneSim}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBack={() => {
            setDirectStageAttemptParam(null)
            setPreviewOpenMilestoneSheet(false)
            setTeamRequestsRefreshNonce((n) => n + 1)
            navigateTo("staff_requests")
          }}
          onOpenReviewDocuments={() => {
            setReviewQueueBanner(null)
            navigateTo("staff_documents")
          }}
          onOpenCreateQuote={(reqBundle) => {
            setActiveQuoteRequestBundle(reqBundle)
            setPreviewCreateQuoteSim("normal")
            navigateTo("staff_create_quote")
          }}
          onRequestStatusUpdated={(patch) => {
            setPreservedTeamRequests((prev) => ({
              ...prev,
              lastUpdatedRequestPatch: patch,
            }))
          }}
          onSessionExpired={() => {
            setCachedStaffOverview(null)
            setSession({ status: "unauthenticated", role: null })
            navigateTo("auth_signin")
          }}
          onUnauthorizedAccess={() => {
            setCachedStaffOverview(null)
            setDeniedReason("unauthorized_role_link")
            navigateTo(getHomeRouteForRole(session.role))
          }}
        />
      )
    }

    if (activeRoute === "staff_documents") {
      const effectiveCapabilities =
        cachedStaffOverview?.capabilities ??
        (Platform.OS === "web"
          ? createIsolatedWebPreviewStaffOverview(previewTeamRolePreset, prefs.locale).capabilities
          : resolveStaffCapabilities({ role: session.role }))
      return (
        <TeamDocumentReviewQueueScreen
          apiClient={apiClient}
          session={session}
          capabilities={effectiveCapabilities}
          processedDocumentIds={processedReviewDocIds}
          lastDecisionBanner={reviewQueueBanner}
          refreshNonce={reviewQueueRefreshNonce}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onOpenReviewDocument={(doc) => {
            setActiveReviewDocument(doc)
            setPreviewReviewDocSim("normal")
            navigateTo("staff_review_document")
          }}
          onSelectBottomTab={(tab) => {
            if (tab === "staff_documents") return
            if (tab === "staff_home") {
              navigateTo("staff_home")
              return
            }
            if (tab === "staff_requests") {
              navigateTo("staff_requests")
              return
            }
            if (tab === "staff_customers") {
              setPreviewClientsSim("normal")
              navigateTo("staff_customers")
              return
            }
            if (tab === "staff_more") {
              navigateTo("staff_more")
              return
            }
            navigateTo("staff_home")
          }}
          onSessionExpired={() => {
            setCachedStaffOverview(null)
            setSession({ status: "unauthenticated", role: null })
            navigateTo("auth_signin")
          }}
          onUnauthorizedAccess={() => {
            setDeniedReason("unauthorized_role_link")
            navigateTo(getHomeRouteForRole(session.role))
          }}
        />
      )
    }

    if (activeRoute === "staff_review_document") {
      const effectiveCapabilities =
        cachedStaffOverview?.capabilities ??
        (Platform.OS === "web"
          ? createIsolatedWebPreviewStaffOverview(previewTeamRolePreset, prefs.locale).capabilities
          : resolveStaffCapabilities({ role: session.role }))
      return (
        <TeamReviewDocumentScreen
          apiClient={apiClient}
          document={activeReviewDocument}
          capabilities={effectiveCapabilities}
          previewSim={previewReviewDocSim}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBack={() => navigateTo("staff_documents")}
          onDecisionCommitted={(info) => {
            setProcessedReviewDocIds((prev) =>
              prev.includes(info.documentId) ? prev : [...prev, info.documentId],
            )
            setReviewQueueBanner({
              tone: info.decision === "approved" ? "positive" : "warning",
              message:
                prefs.locale === "ar"
                  ? info.decision === "approved"
                    ? `تم اعتماد «${info.title}» وتحديث حالة الوثيقة على المنصتين.`
                    : `تم رفض «${info.title}» وإبلاغ العميل بسبب الرفض لإعادة الرفع.`
                  : info.decision === "approved"
                    ? `Approved "${info.title}" and updated status across platforms.`
                    : `Rejected "${info.title}" and notified client with re-upload path.`,
            })
            setReviewQueueRefreshNonce((n) => n + 1)
            navigateTo("staff_documents")
          }}
          onReloadQueueAfterConflict={() => {
            setReviewQueueBanner({
              tone: "warning",
              message:
                prefs.locale === "ar"
                  ? "تم إعادة تحميل الطابور بأحدث قرارات الزملاء."
                  : "Reloaded queue with latest colleague review decisions.",
            })
            setReviewQueueRefreshNonce((n) => n + 1)
            navigateTo("staff_documents")
          }}
        />
      )
    }

    if (activeRoute === "staff_customers") {
      const effectiveCapabilities =
        cachedStaffOverview?.capabilities ??
        (Platform.OS === "web"
          ? createIsolatedWebPreviewStaffOverview(previewTeamRolePreset, prefs.locale).capabilities
          : resolveStaffCapabilities({ role: session.role }))
      return (
        <TeamClientsScreen
          apiClient={apiClient}
          session={session}
          capabilities={effectiveCapabilities}
          initialQuery={previewClientsInitialQuery}
          previewSim={previewClientsSim}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onOpenCompanyRequests={(company) => {
            setPreservedTeamRequests({
              filters: {
                q: "",
                status: "all",
                customerId: company.id,
                assignedFilter: "all",
              },
              lastUpdatedRequestPatch: null,
            })
            setTeamRequestsRefreshNonce((n) => n + 1)
            navigateTo("staff_requests")
          }}
          onSelectBottomTab={(tab) => {
            if (tab === "staff_customers") return
            if (tab === "staff_home") {
              navigateTo("staff_home")
              return
            }
            if (tab === "staff_requests") {
              navigateTo("staff_requests")
              return
            }
            if (tab === "staff_documents") {
              setReviewQueueBanner(null)
              navigateTo("staff_documents")
              return
            }
            if (tab === "staff_more") {
              navigateTo("staff_more")
              return
            }
            navigateTo("staff_home")
          }}
          onSessionExpired={() => {
            setCachedStaffOverview(null)
            setSession({ status: "unauthenticated", role: null })
            navigateTo("auth_signin")
          }}
          onUnauthorizedAccess={() => {
            setDeniedReason("unauthorized_role_link")
            navigateTo(getHomeRouteForRole(session.role))
          }}
        />
      )
    }

    if (activeRoute === "staff_create_quote") {
      const effectiveCapabilities =
        cachedStaffOverview?.capabilities ??
        (Platform.OS === "web"
          ? createIsolatedWebPreviewStaffOverview(previewTeamRolePreset, prefs.locale).capabilities
          : resolveStaffCapabilities({ role: session.role }))
      return (
        <TeamCreateQuoteScreen
          apiClient={apiClient}
          requestBundle={activeQuoteRequestBundle}
          session={session}
          currentStaffUserId={activeAuthRecord?.userId ?? "staff_me"}
          capabilities={effectiveCapabilities}
          previewSim={previewCreateQuoteSim}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBack={() => navigateTo("staff_manage_request")}
          onQuotePublishedOrSaved={(info) => {
            if (info.requestPatch) {
              setPreservedTeamRequests((prev) => ({
                ...prev,
                lastUpdatedRequestPatch: info.requestPatch ?? null,
              }))
              setTeamRequestsRefreshNonce((n) => n + 1)
            }
          }}
        />
      )
    }

    if (activeRoute === "staff_accounting") {
      return (
        <TeamAccountingScreen
          apiClient={apiClient}
          session={session}
          initialView={previewAccountingView}
          initialCategory={previewAccountingCategory}
          initialMultiPagePreview={previewAccountingMultiPage}
          previewRolePreset={previewAccountingRolePreset}
          onChangePreviewRolePreset={(preset) => {
            setPreviewAccountingRolePreset(preset)
            setSession((prev) => ({
              ...prev,
              role: preset === "super_admin" ? "super_admin" : "staff",
            }))
          }}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBackToTeam={() => navigateTo(accountingReturnRoute)}
          onSessionExpired={() => {
            setCachedStaffOverview(null)
            setSession({ status: "unauthenticated", role: null })
            navigateTo("auth_signin")
          }}
          onUnauthorizedAccess={() => {
            setDeniedReason("unauthorized_role_link")
            navigateTo(getHomeRouteForRole(session.role))
          }}
        />
      )
    }

    if (activeRoute === "portal_sub_accounts") {
      return (
        <CompanySubAccountsScreen
          apiClient={apiClient}
          companyName={cachedProfileForCompany?.customer?.companyName ?? session.companyName}
          actorIsSubAccount={Boolean(activeAuthRecord?.isSubAccount ?? cachedProfileForCompany?.user.isSubAccount)}
          initialPreviewSim={previewSubAccountsSim}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBack={() => navigateTo("portal_account")}
          onSessionExpired={() => {
            setSession({ status: "unauthenticated", role: null })
            navigateTo("auth_signin")
          }}
        />
      )
    }

    if (activeRoute === "staff_whatsapp_inbox") {
      return (
        <StaffWhatsAppInboxScreen
          apiClient={apiClient}
          session={session}
          currentUserId={activeAuthRecord?.userId ?? "usr_staff_me"}
          staffOverview={cachedStaffOverview}
          preservedState={preservedWhatsAppInbox}
          onPersistState={setPreservedWhatsAppInbox}
          onUnreadCountChange={setWhatsAppUnreadCount}
          initialPreviewSim={previewWhatsAppSim}
          initialOpenConversationId={previewWhatsAppOpenId}
          initialReplyPreviewSim={previewWhatsAppReplySim}
          initialDiagnosticMessageId={previewWhatsAppDiagMsgId}
          initialVoicePreviewSim={previewWhatsAppVoiceSim}
          initialAttachmentPreviewSim={previewWhatsAppAttachSim}
          initialActionPreviewSim={previewWhatsAppActionSim}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBack={() => navigateTo(whatsAppReturnRoute)}
          onSelectBottomTab={(tab) => {
            if (tab === "staff_home") {
              navigateTo("staff_home")
              return
            }
            if (tab === "staff_requests") {
              navigateTo("staff_requests")
              return
            }
            if (tab === "staff_documents") {
              navigateTo("staff_documents")
              return
            }
            if (tab === "staff_customers") {
              navigateTo("staff_customers")
              return
            }
            if (tab === "staff_accounting") {
              navigateTo("staff_accounting")
              return
            }
            navigateTo("staff_more")
          }}
          onSessionExpired={() => {
            setSession({ status: "unauthenticated", role: null })
            navigateTo("auth_signin")
          }}
          onUnauthorizedAccess={() => navigateTo(getHomeRouteForRole(session.role))}
        />
      )
    }

    if (activeRoute === "staff_mailbox") {
      return (
        <StaffMailboxScreen
          apiClient={apiClient}
          session={session}
          staffOverview={cachedStaffOverview}
          whatsAppUnreadCount={
            Platform.OS === "web" && previewTeamRolePreset === "designer"
              ? 0
              : whatsAppUnreadCount
          }
          onUnreadCountChange={setMailboxUnreadCount}
          initialPreviewSim={previewMailboxSim}
          initialFolder={previewMailboxFolder}
          initialViewMode={previewMailboxMode}
          initialSettingsOpen={previewMailboxSettings}
          initialOpenUid={previewMailboxOpenUid}
          initialReaderOverlay={previewMailboxReader}
          initialComposeMode={previewMailboxCompose}
          initialComposeSim={previewMailboxComposeSim}
          initialSigPreviewOpen={previewMailboxSigOpen}
          initialPersonalActive={previewMailboxPersonalActive}
          initialEditPersonalOpen={previewMailboxEditPersonal}
          initialProgressSim={previewMailboxProgressSim}
          initialDeliverySim={previewMailboxDeliverySim}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBack={() => navigateTo(mailboxReturnRoute)}
          onGoHome={() => navigateTo("staff_home")}
          onSelectBottomTab={(tab) => {
            if (tab === "staff_home") {
              navigateTo("staff_home")
              return
            }
            if (tab === "staff_requests") {
              navigateTo("staff_requests")
              return
            }
            if (tab === "staff_documents") {
              navigateTo("staff_documents")
              return
            }
            if (tab === "staff_customers") {
              navigateTo("staff_customers")
              return
            }
            if (tab === "staff_accounting") {
              navigateTo("staff_accounting")
              return
            }
            navigateTo("staff_more")
          }}
          onSessionExpired={() => {
            setSession({ status: "unauthenticated", role: null })
            navigateTo("auth_signin")
          }}
          onUnauthorizedAccess={() => navigateTo(getHomeRouteForRole(session.role))}
        />
      )
    }

    if (activeRoute === "staff_external_quotations") {
      return (
        <StaffExternalQuotationsScreen
          apiClient={apiClient}
          session={session}
          staffOverview={cachedStaffOverview}
          whatsAppUnreadCount={
            Platform.OS === "web" && previewTeamRolePreset === "designer"
              ? 0
              : whatsAppUnreadCount
          }
          onUnreadCountChange={setExternalQuotesUnreadCount}
          initialPreviewSim={previewExternalQuotesSim}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBack={() => navigateTo(externalQuotesReturnRoute)}
          onGoHome={() => navigateTo("staff_home")}
          onSelectBottomTab={(tab) => {
            if (tab === "staff_home") {
              navigateTo("staff_home")
              return
            }
            if (tab === "staff_requests") {
              navigateTo("staff_requests")
              return
            }
            if (tab === "staff_documents") {
              navigateTo("staff_documents")
              return
            }
            if (tab === "staff_customers") {
              navigateTo("staff_customers")
              return
            }
            if (tab === "staff_accounting") {
              navigateTo("staff_accounting")
              return
            }
            navigateTo("staff_more")
          }}
          onSessionExpired={() => {
            setSession({ status: "unauthenticated", role: null })
            navigateTo("auth_signin")
          }}
          onUnauthorizedAccess={() => navigateTo(getHomeRouteForRole(session.role))}
        />
      )
    }

    if (activeRoute === "staff_permissions_access") {
      return (
        <StaffPermissionsAccessScreen
          apiClient={apiClient}
          session={session}
          initialPreviewRole={previewPermissionsRole}
          whatsAppUnreadBadge={whatsAppUnreadCount}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBack={() => navigateTo("staff_more")}
          onOpenSubAccountsPreview={() => {
            setPreviewSubAccountsSim("main")
            navigateTo("portal_sub_accounts")
          }}
          onSelectBottomTab={(tab) => {
            if (tab === "staff_home") {
              navigateTo("staff_home")
              return
            }
            if (tab === "staff_requests") {
              navigateTo("staff_requests")
              return
            }
            if (tab === "staff_documents") {
              navigateTo("staff_documents")
              return
            }
            if (tab === "staff_customers") {
              navigateTo("staff_customers")
              return
            }
            if (tab === "staff_accounting") {
              navigateTo("staff_accounting")
              return
            }
            navigateTo("staff_more")
          }}
          onSessionExpired={() => {
            setSession({ status: "unauthenticated", role: null })
            navigateTo("auth_signin")
          }}
          onUnauthorizedAccess={() => navigateTo(getHomeRouteForRole(session.role))}
        />
      )
    }

    if (activeRoute === "staff_more") {
      return (
        <TeamMoreScreen
          apiClient={apiClient}
          session={session}
          initialOverview={cachedStaffOverview}
          previewRolePreset={previewTeamRolePreset}
          onChangePreviewRolePreset={(preset) => {
            setPreviewTeamRolePreset(preset)
            setSession((prev) => ({
              ...prev,
              role: preset === "super_admin" ? "super_admin" : "staff",
            }))
          }}
          onOverviewUpdated={setCachedStaffOverview}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onOpenOverview={() => navigateTo("staff_home")}
          onOpenRequests={() => {
            setDirectStageAttemptParam(null)
            navigateTo("staff_requests")
          }}
          onOpenDocuments={() => {
            setReviewQueueBanner(null)
            navigateTo("staff_documents")
          }}
          onOpenCustomers={() => {
            setPreviewClientsSim("normal")
            setPreviewClientsInitialQuery("")
            navigateTo("staff_customers")
          }}
          onOpenAccounting={() => {
            setAccountingReturnRoute("staff_more")
            setPreviewAccountingView("overview")
            setPreviewAccountingMultiPage(false)
            setPreviewAccountingRolePreset(
              previewTeamRolePreset === "docs_staff"
                ? "docs_staff"
                : previewTeamRolePreset === "designer"
                  ? "designer"
                  : previewTeamRolePreset === "accounts_staff"
                    ? "accounts_staff"
                    : "super_admin",
            )
            navigateTo("staff_accounting")
          }}
          onOpenWhatsAppInbox={() => {
            setWhatsAppReturnRoute("staff_more")
            setPreviewWhatsAppSim(
              previewTeamRolePreset === "super_admin"
                ? "super_admin"
                : previewTeamRolePreset === "designer"
                  ? "unauthorized"
                  : "authorized",
            )
            navigateTo("staff_whatsapp_inbox")
          }}
          whatsAppUnreadCount={
            Platform.OS === "web" && previewTeamRolePreset === "designer"
              ? 0
              : whatsAppUnreadCount
          }
          onOpenMailbox={() => {
            setMailboxReturnRoute("staff_more")
            setPreviewMailboxSim("connected")
            setPreviewMailboxFolder("INBOX")
            setPreviewMailboxMode("chat")
            setPreviewMailboxSettings(false)
            setPreviewMailboxOpenUid(null)
            setPreviewMailboxReader("none")
            setPreviewMailboxCompose("none")
            setPreviewMailboxComposeSim("normal")
            navigateTo("staff_mailbox")
          }}
          mailboxUnreadCount={mailboxUnreadCount}
          onOpenExternalQuotations={() => {
            setExternalQuotesReturnRoute("staff_more")
            setPreviewExternalQuotesSim(
              previewTeamRolePreset === "super_admin" ? "two_new" : "unauthorized",
            )
            navigateTo("staff_external_quotations")
          }}
          externalQuotesUnreadCount={
            Platform.OS === "web" && previewTeamRolePreset !== "super_admin"
              ? 0
              : externalQuotesUnreadCount
          }
          onOpenPermissionsAccess={() => {
            setPreviewPermissionsRole(
              previewTeamRolePreset === "super_admin"
                ? "super_admin"
                : previewTeamRolePreset === "accounts_staff"
                  ? "accounts_staff"
                  : previewTeamRolePreset === "designer"
                    ? "designer_ro"
                    : "ops_wa_agent",
            )
            navigateTo("staff_permissions_access")
          }}
          onOpenMessages={() => {
            setPreviewMessagesSim("normal")
            navigateTo("portal_messages")
          }}
          onOpenNotifications={() => {
            setPreviewNotifSim("normal")
            setActiveNotificationDeepLink(null)
            navigateTo("portal_notifications")
          }}
          onOpenSettings={() => {
            setSettingsReturnRoute("staff_more")
            navigateTo("settings")
          }}
          onSignOut={() => handleSimulateSession("guest")}
          onSessionExpired={() => {
            setCachedStaffOverview(null)
            setSession({ status: "unauthenticated", role: null })
            navigateTo("auth_signin")
          }}
          onUnauthorizedAccess={() => {
            setCachedStaffOverview(null)
            setDeniedReason("unauthorized_role_link")
            navigateTo(getHomeRouteForRole(session.role))
          }}
        />
      )
    }

    if (activeRoute === "portal_delete_account") {
      const currentScopeId = activeAuthRecord?.userId ?? "preview_user"
      return (
        <DeleteAccountScreen
          apiClient={apiClient}
          userScopeId={currentScopeId}
          previewSim={previewDeleteAccountSim}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBack={() =>
            navigateTo(session.status === "authenticated" ? "settings" : "guest_home")
          }
          onOpenLegalPage={(page) => openLegalPage(page, "portal_delete_account")}
          onAccountDeletedAndWiped={async () => {
            await wipeAllLocalAccountData({
              clearSession: async () => {
                await clearSessionMetadata()
                setActiveAuthRecord(null)
                setSession({ status: "unauthenticated", role: null })
              },
              clearOfflineCache: async () => {
                await mobileOfflineCache.purgeAccount(currentScopeId)
              },
              clearUploadQueue: async () => {
                await mobileUploadQueue.purgeAccountOnLogout(currentScopeId)
              },
              clearBiometrics: async () => {
                await mobileBiometricManager.revokeBinding()
                setBiometricBinding(null)
              },
              clearChatDrafts: async () => {
                await mobileChatDraftStore.purgeAccount(currentScopeId)
              },
              clearPushSubscriptionLocal: async () => {
                await pushRegistrationManager.revokeCurrentDevice(currentScopeId).catch(() => {})
              },
            })
          }}
          onSessionExpired={() => {
            setSession({ status: "unauthenticated", role: null })
            navigateTo("auth_signin")
          }}
        />
      )
    }

    if (activeRoute === "legal_document") {
      return (
        <LegalDocumentScreen
          baseUrl={apiClient.getBaseUrl()}
          activePage={activeLegalPage}
          onSelectPage={setActiveLegalPage}
          isAuthenticated={session.status === "authenticated"}
          onOpenDeleteAccount={
            session.status === "authenticated"
              ? () => navigateTo("portal_delete_account")
              : undefined
          }
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBack={() => navigateTo(legalReturnRoute)}
        />
      )
    }

    if (activeRoute === "store_assets") {
      return (
        <StoreAssetsShowcaseScreen
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBack={() => navigateTo(fallbackWorkspaceRoute)}
        />
      )
    }

    if (activeRoute === "release_acceptance") {
      return (
        <ReleaseAcceptanceScreen
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          initialTab={releaseAcceptanceTab}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBack={() => navigateTo(fallbackWorkspaceRoute)}
        />
      )
    }

    if (activeRoute === "google_play_readiness") {
      return (
        <GooglePlayReadinessScreen
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBack={() => navigateTo(fallbackWorkspaceRoute)}
        />
      )
    }

    if (activeRoute === "app_store_readiness") {
      return (
        <AppStoreReadinessScreen
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onChangeLocale={handleChangeLocale}
          onChangeThemeMode={handleChangeThemeMode}
          onBack={() => navigateTo(fallbackWorkspaceRoute)}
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
          onBackPress={() => {
            const target =
              activeRoute === "settings" && settingsReturnRoute
                ? settingsReturnRoute
                : onboardingCompleted
                  ? fallbackWorkspaceRoute
                  : "onboarding"
            if (activeRoute === "settings") setSettingsReturnRoute(null)
            navigateTo(target)
          }}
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
              preferenceScopeLabel={
                session.status === "authenticated"
                  ? session.userName || activeAuthRecord?.email || "Authenticated Account"
                  : prefs.locale === "ar"
                    ? "زائر (الجهاز الحالي)"
                    : "Guest (this device)"
              }
              biometricBinding={biometricBinding}
              canEnableBiometrics={biometricCapability.available && session.status === "authenticated"}
              onEnableBiometrics={() => {
                setBiometricError(null)
                setBiometricInfo(null)
                setBiometricSheetMode("enroll")
              }}
              onDisableBiometrics={() => void handleDisableBiometrics()}
              onOpenSecurity={
                session.status === "authenticated" &&
                (session.role === "customer" || session.role === "customer_admin")
                  ? () => navigateTo("portal_security")
                  : undefined
              }
              onOpenLegalPage={(page) => openLegalPage(page, "settings")}
              onOpenDeleteAccount={
                session.status === "authenticated"
                  ? () => navigateTo("portal_delete_account")
                  : undefined
              }
              onRefreshPermissionStatus={() => void refreshOsNotificationPermission()}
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
        <BiometricPromptSheet
          visible={biometricSheetMode !== null}
          mode={biometricSheetMode ?? "enroll"}
          hardwareType={
            biometricCapability.hardwareType === "none" ? "face_id" : biometricCapability.hardwareType
          }
          maskedEmail={
            biometricBinding?.maskedEmail ??
            maskEmailForBiometricSheet(activeAuthRecord?.email ?? "client@alexexport.test")
          }
          busy={biometricBusy}
          errorMessage={biometricError}
          infoMessage={biometricInfo}
          locale={prefs.locale}
          resolvedTheme={resolvedTheme}
          onConfirmBiometric={() => void handleConfirmBiometricSheet()}
          onSkipOrPasswordFallback={() => void handleSkipOrPasswordFallback()}
          onClose={() => setBiometricSheetMode(null)}
          onPreviewSimulateFail={
            Platform.OS === "web"
              ? () => {
                  setBiometricInfo(null)
                  setBiometricError(t.biometricErrorFailed)
                }
              : undefined
          }
          onPreviewSimulateRevoked={
            Platform.OS === "web"
              ? () => {
                  void mobileBiometricManager.revokeBinding()
                  setBiometricBinding(null)
                  setBiometricInfo(null)
                  setBiometricError(t.biometricErrorServerRevoked)
                  setSignInBiometricNotice({
                    tone: "danger",
                    message: t.biometricErrorServerRevoked,
                  })
                }
              : undefined
          }
        />
        <NotificationPermissionPrimer
          presentation="sheet"
          visible={notifPrimerVisible && activeRoute !== "notif_permission"}
          permissionState={permissionState}
          busy={notifPrimerBusy}
          statusMessage={notifPrimerStatus}
          errorMessage={notifPrimerError}
          locale={prefs.locale}
          themeMode={prefs.themeMode}
          resolvedTheme={resolvedTheme}
          onAllowNotifications={() => void handleAllowNotificationsFromPrimer()}
          onOpenDeviceSettings={() => void handleOpenDeviceSettingsFromPrimer()}
          onContinueLater={() => void handleContinueWithoutNotifications()}
        />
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
