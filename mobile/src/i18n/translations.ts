export type AppLocale = "ar" | "en"

export interface MobileTranslationStrings {
  settingsTitle: string
  settingsSubtitle: string
  sectionAppearance: string
  languageLabel: string
  languageArabic: string
  languageEnglish: string
  themeLabel: string
  themeSystem: string
  themeLight: string
  themeDark: string
  sectionNotifications: string
  permissionStatusLabel: string
  permissionGranted: string
  permissionDenied: string
  permissionUndetermined: string
  enableNotificationsAction: string
  soundEnabledTitle: string
  soundEnabledSubtitle: string
  soundChoiceLabel: string
  soundNileLinkTitle: string
  soundNileLinkDesc: string
  soundSystemTitle: string
  soundSystemDesc: string
  soundSystemUnavailableNote: string
  previewSoundButton: string
  previewSoundPlaying: string
  previewSoundError: string
  previewSoundMutedHint: string
  deviceSettingsButton: string
  deviceSettingsHint: string
  smartGroupingTitle: string
  smartGroupingBody: string
  licenseLabel: string
  licenseValue: string
  savedIndicator: string
  syncErrorBanner: string
  navDiagnostics: string
  navSettings: string
  navDesignSystem: string
  navContract: string
  contractTitle: string
  contractSubtitle: string
  contractPreviewBannerTitle: string
  contractPreviewBannerBody: string
  contractSectionIsolation: string
  contractActiveScopeLabel: string
  contractNoScope: string
  contractCachedEntriesLabel: string
  contractAbortedCountLabel: string
  contractIdempotencyLabel: string
  contractSwitchCompanyA: string
  contractSwitchCompanyB: string
  contractClearScopeBtn: string
  contractSectionErrors: string
  contractErrorHint: string
  contractAutoRetryLabel: string
  contractAutoRetryYes: string
  contractAutoRetryNo: string
  contractSectionCatalog: string
  contractFilterAll: string
  contractFilterCustomer: string
  contractFilterStaff: string
  contractFilterAuth: string
  contractIdempotentBadge: string
  contractFinancialBadge: string
  contractTenantBadge: string
  contractAccountingNote: string
  splashTagline: string
  splashCheckingSession: string
  onboardingSkip: string
  onboardingNext: string
  onboardingBack: string
  onboardingHaveAccount: string
  onboardingRegisterCompany: string
  onboardingStartGuest: string
  onboardingSlide1Eyebrow: string
  onboardingSlide1Title: string
  onboardingSlide1Body: string
  onboardingSlide1Point1: string
  onboardingSlide1Point2: string
  onboardingSlide2Eyebrow: string
  onboardingSlide2Title: string
  onboardingSlide2Body: string
  onboardingSlide2Point1: string
  onboardingSlide2Point2: string
  onboardingSlide3Eyebrow: string
  onboardingSlide3Title: string
  onboardingSlide3Body: string
  onboardingSlide3Point1: string
  onboardingSlide3Point2: string
  workspaceGuestBadge: string
  workspaceGuestTitle: string
  workspaceGuestSubtitle: string
  workspaceCustomerBadge: string
  workspaceCustomerTitle: string
  workspaceCustomerSubtitle: string
  workspaceStaffBadge: string
  workspaceStaffTitle: string
  workspaceStaffSubtitle: string
  workspaceAuthSignInBadge: string
  workspaceAuthSignInTitle: string
  workspaceAuthSignInSubtitle: string
  workspaceAuthRegisterBadge: string
  workspaceAuthRegisterTitle: string
  workspaceAuthRegisterSubtitle: string
  workspaceUnauthorizedLinkTitle: string
  workspaceUnauthorizedLinkBody: string
  workspaceRestoredLinkTitle: string
  workspaceRestoredLinkBody: string
  workspacePendingLinkNotice: string
  workspaceGoToSignIn: string
  workspaceGoToRegister: string
  workspaceExploreGuest: string
  workspaceSignOut: string
  workspaceOpenSettings: string
  workspaceOpenDiagnostics: string
  workspacePreviewControlsTitle: string
  workspacePreviewControlsBody: string
  workspaceReplaySplash: string
  workspaceReplayOnboarding: string
  workspaceSimulateCustomer: string
  workspaceSimulateStaff: string
  workspaceTestBlockedAdminLink: string
  signInTitle: string
  signInSubtitle: string
  signInIdentifierLabel: string
  signInIdentifierPlaceholder: string
  signInPasswordLabel: string
  signInPasswordPlaceholder: string
  signInShowPassword: string
  signInHidePassword: string
  signInForgotPassword: string
  signInForgotPasswordSoon: string
  signInSubmitButton: string
  signInSubmittingButton: string
  signInNoAccountPrompt: string
  signInErrorIdentifierRequired: string
  signInErrorPasswordRequired: string
  signInErrorPasswordShort: string
  signInErrorInvalidCreds: string
  signInErrorSuspendedTitle: string
  signInErrorSuspendedBody: string
  signInErrorRateLimited: string
  signInErrorOffline: string
  signInPreviewBannerTitle: string
  signInPreviewBannerBody: string
  signInPreviewDirectCustomer: string
  signInPreviewOtpFlow: string
  signInPreviewDirectStaff: string
  signInPreviewSuspended: string
  otpTitle: string
  otpSubtitle: string
  otpDestinationPrefix: string
  otpCodeLabel: string
  otpCodePlaceholder: string
  otpExpiresLabel: string
  otpVerifyButton: string
  otpVerifyingButton: string
  otpResendButton: string
  otpResendCountdown: string
  otpResentNotice: string
  otpErrorIncomplete: string
  otpErrorInvalid: string
  otpErrorExpired: string
  otpErrorReused: string
  otpErrorWrongPurpose: string
  otpErrorLocked: string
  otpAttemptsRemaining: string
  otpPreviewHintTitle: string
  otpPreviewHintBody: string
  otpPreviewTestWrong: string
  otpPreviewTestExpired: string
  otpPreviewTestResetPurpose: string
  forgotTitle: string
  forgotSubtitle: string
  forgotStepChannel: string
  forgotStepOtp: string
  forgotStepPassword: string
  forgotChooseChannelLabel: string
  forgotChannelEmail: string
  forgotChannelEmailDesc: string
  forgotChannelWhatsapp: string
  forgotChannelWhatsappDesc: string
  forgotEmailLabel: string
  forgotEmailPlaceholder: string
  forgotCountryCodeLabel: string
  forgotPhoneLabel: string
  forgotPhonePlaceholder: string
  forgotPhoneHelper: string
  forgotPhonePreviewPrefix: string
  forgotCountryPickerTitle: string
  forgotCountryPickerSubtitle: string
  forgotCountrySearchLabel: string
  forgotCountrySearchPlaceholder: string
  forgotSendCodeBtn: string
  forgotSendingCodeBtn: string
  forgotGenericSentNotice: string
  forgotChannelLockedLabel: string
  forgotChangeDestinationBtn: string
  forgotVerifyCodeBtn: string
  forgotVerifyingCodeBtn: string
  forgotNewPasswordLabel: string
  forgotNewPasswordPlaceholder: string
  forgotConfirmPasswordLabel: string
  forgotConfirmPasswordPlaceholder: string
  forgotPasswordsMatch: string
  forgotPasswordsMismatch: string
  forgotRuleMinLength: string
  forgotRuleUpper: string
  forgotRuleLower: string
  forgotRuleNumber: string
  forgotRuleSpecial: string
  forgotResetSubmitBtn: string
  forgotResetSubmittingBtn: string
  forgotSuccessTitle: string
  forgotSuccessBody: string
  forgotBackToSignInBtn: string
  forgotErrorEmailInvalid: string
  forgotErrorPhoneInvalid: string
  forgotErrorInvalidCode: string
  forgotErrorWeakPassword: string
  forgotErrorMismatch: string
  forgotErrorRateLimited: string
  forgotErrorOffline: string
  forgotPreviewTitle: string
  forgotPreviewBody: string
  forgotPreviewPasteEg: string
  forgotPreviewPasteSa: string
  forgotPreviewTestWrongCode: string
  biometricHardwareFaceId: string
  biometricHardwareTouchId: string
  biometricHardwareAndroid: string
  biometricSheetEnrollTitle: string
  biometricSheetEnrollSubtitle: string
  biometricSheetUnlockTitle: string
  biometricSheetUnlockSubtitle: string
  biometricEnableBtnPrefix: string
  biometricUnlockBtnPrefix: string
  biometricBusyBtn: string
  biometricSkipBtn: string
  biometricUsePasswordBtn: string
  biometricRuleNoStorage: string
  biometricRuleServerVerify: string
  biometricRuleLogoutUnlink: string
  biometricQuickUnlockTitle: string
  biometricQuickUnlockSubtitle: string
  biometricQuickUnlockBtn: string
  biometricErrorFailed: string
  biometricErrorCancelled: string
  biometricErrorServerRevoked: string
  biometricErrorAccountMismatch: string
  biometricErrorUnavailable: string
  biometricEnabledNotice: string
  biometricSkippedNotice: string
  biometricSettingsTitle: string
  biometricSettingsEnabledDesc: string
  biometricSettingsDisabledDesc: string
  biometricSettingsDisableBtn: string
  biometricSettingsEnableBtn: string
  biometricPreviewControlsTitle: string
  biometricPreviewTestFailBtn: string
  biometricPreviewTestRevokedBtn: string
  guestHeroBadge: string
  guestHeroTitle: string
  guestHeroSubtitle: string
  guestQuickQuoteCta: string
  guestTrackShipmentCta: string
  guestBrowseAllServicesBtn: string
  guestFeaturedTitle: string
  guestLastViewedBadge: string
  guestViewDetailsBtn: string
  guestRequestServiceQuoteBtn: string
  guestPortalAccessTitle: string
  guestPortalAccessSubtitle: string
  guestContactTitle: string
  guestContactSubtitle: string
  guestServicesTitle: string
  guestServicesSubtitle: string
  guestServicesSearchLabel: string
  guestServicesSearchPlaceholder: string
  guestCatAll: string
  guestCatFreight: string
  guestCatClearance: string
  guestCatStorageSpecial: string
  guestServicesEmptyTitle: string
  guestServicesEmptyBody: string
  guestServicesResetFiltersBtn: string
  guestDetailTitle: string
  guestDetailServiceKeyLabel: string
  guestDetailFeaturesTitle: string
  guestDetailDocumentsTitle: string
  guestDetailBestForLabel: string
  guestDetailTransitLabel: string
  guestDetailUnavailableBanner: string
  guestDetailQuoteCta: string
  guestQuoteHandoffTitle: string
  guestQuoteHandoffSubtitle: string
  guestQuoteSelectedServiceLabel: string
  guestQuoteNoServiceSelected: string
  guestQuoteMob009Notice: string
  guestTrackHandoffTitle: string
  guestTrackHandoffSubtitle: string
  guestTrackMob010Notice: string
  quoteScreenTitle: string
  quoteScreenSubtitle: string
  quoteStepForm: string
  quoteStepSummary: string
  quoteServicePickerLabel: string
  quoteOriginLabel: string
  quoteOriginPlaceholder: string
  quoteDestinationLabel: string
  quoteDestinationPlaceholder: string
  quoteFullNameLabel: string
  quoteFullNamePlaceholder: string
  quoteEmailLabel: string
  quoteEmailPlaceholder: string
  quotePhoneLabel: string
  quotePhonePlaceholder: string
  quoteCargoLabel: string
  quoteCargoPlaceholder: string
  quoteReviewSummaryBtn: string
  quoteEditDetailsBtn: string
  quoteConfirmSendBtn: string
  quoteSendingBtn: string
  quoteSummaryTitle: string
  quoteSummarySubtitle: string
  quoteSummaryRouteLabel: string
  quoteSummaryServiceLabel: string
  quoteSummaryContactLabel: string
  quoteSummaryCargoLabel: string
  quoteSummaryIdempotencyNote: string
  quoteSentTitle: string
  quoteSentSubtitle: string
  quoteSentRegisterCta: string
  quoteSentRegisterNote: string
  quoteSentBackHomeBtn: string
  quoteSentAnotherBtn: string
  quoteErrService: string
  quoteErrFrom: string
  quoteErrTo: string
  quoteErrPhone: string
  quoteErrEmail: string
  quoteErrNetworkRetry: string
  quoteErrDeliveryUnavailable: string
  quoteErrConflict: string
  quotePreviewTitle: string
  quotePreviewBody: string
  quotePreviewDropRetryBtn: string
  quotePreviewRecordsCounter: string
  registerPrefillBannerTitle: string
  registerPrefillBannerBody: string
  navSharedStates: string
  stateRetryButton: string
  offlineFirstRunTitle: string
  offlineFirstRunBody: string
  offlineCachedTitle: string
  offlineCachedSubtitle: string
  offlineCachedBalancesWarning: string
  offlineBarBadge: string
  offlineSyncingBadge: string
  offlineQueuedCountLabel: string
  statesScreenTitle: string
  statesScreenSubtitle: string
  statesTabLoading: string
  statesTabEmpty: string
  statesTabOfflineFirst: string
  statesTabOfflineCached: string
  statesTabError: string
  statesEmptySampleTitle: string
  statesEmptySampleBody: string
  statesEmptySampleAction: string
  statesErrorSampleTitle: string
  statesErrorSampleBody: string
  statesCachedSampleInvoiceTitle: string
  statesCachedSampleInvoiceNote: string
  statesQueueSectionTitle: string
  statesNetworkOnline: string
  statesNetworkOffline: string
  statesToggleAirplaneBtn: string
  statesEnqueueDocBtn: string
  statesTryDeferFinancialBtn: string
  statesResumeUploadBtn: string
  statesCancelUploadBtn: string
  statesLogoutPurgeBtn: string
  statesQueueEmptyNote: string
  statesFinancialBlockedNotice: string
  statesLogoutPurgedNotice: string
  dsTitle: string
  dsSubtitle: string
  dsGeometryNote: string
  dsSectionColors: string
  dsSectionTypography: string
  dsSectionFormatting: string
  dsSectionButtons: string
  dsSectionBadges: string
  dsSectionInputs: string
  dsSectionSheet: string
  dsSectionFonts: string
  dsSampleHeading: string
  dsSampleBody: string
  dsSampleShipmentLabel: string
  dsSampleWholeAmountLabel: string
  dsSampleDecimalAmountLabel: string
  dsSampleDateLabel: string
  dsSampleDirectionLabel: string
  dsBtnPrimary: string
  dsBtnSecondary: string
  dsBtnOutline: string
  dsBtnGhost: string
  dsBtnDanger: string
  dsBtnToggleLoading: string
  dsBtnDisabled: string
  dsInputRefLabel: string
  dsInputRefPlaceholder: string
  dsInputRefHelper: string
  dsInputRefError: string
  dsInputClear: string
  dsToggleErrorBtn: string
  dsOpenSheetBtn: string
  dsSheetTitle: string
  dsSheetSubtitle: string
  dsSheetBody: string
  dsSheetConfirmBtn: string
  dsSheetConfirmedBanner: string
  dsFontLicenseTitle: string
  dsFontLicenseBody: string
  dsBadgeApproved: string
  dsBadgePending: string
  dsBadgeRejected: string
  dsBadgeInTransit: string
  dsBadgeAccent: string
  diagnosticsTitle: string
  diagnosticsSubtitle: string
  diagnosticsWebPreviewBadge: string
  diagnosticsWebPreviewNote: string
  diagnosticsSectionBuild: string
  diagnosticsEnvLabel: string
  diagnosticsEnvStaging: string
  diagnosticsEnvProduction: string
  diagnosticsVersionLabel: string
  diagnosticsAndroidBuildLabel: string
  diagnosticsIosBuildLabel: string
  diagnosticsPlatformLabel: string
  diagnosticsSectionIdentity: string
  diagnosticsAndroidPackageLabel: string
  diagnosticsIosBundleLabel: string
  diagnosticsExpoProjectLabel: string
  diagnosticsSectionNetwork: string
  diagnosticsApiBaseUrlLabel: string
  diagnosticsHttpsLabel: string
  diagnosticsHttpsEnforced: string
  diagnosticsHttpsWarning: string
  diagnosticsAllowlistLabel: string
  diagnosticsAllowlistApproved: string
  diagnosticsAllowlistBlocked: string
  diagnosticsTestButton: string
  diagnosticsTestingButton: string
  diagnosticsStateIdle: string
  diagnosticsStateSuccess: string
  diagnosticsStatePreviewIsolated: string
  diagnosticsStateOffline: string
  diagnosticsStateError: string
  diagnosticsLatencyLabel: string
  diagnosticsEndpointLabel: string
  diagnosticsSectionSecurity: string
  diagnosticsNoServerSecretsTitle: string
  diagnosticsNoServerSecretsBody: string
  diagnosticsSoundAssetTitle: string
  diagnosticsSoundAssetVerified: string
}

export const TRANSLATIONS: Record<AppLocale, MobileTranslationStrings> = {
  ar: {
    settingsTitle: "الإعدادات",
    settingsSubtitle: "اللغة والمظهر وصوت إشعارات نايل لينك",
    sectionAppearance: "اللغة والمظهر",
    languageLabel: "لغة التطبيق",
    languageArabic: "العربية",
    languageEnglish: "English",
    themeLabel: "مظهر التطبيق",
    themeSystem: "النظام",
    themeLight: "فاتح",
    themeDark: "داكن",
    sectionNotifications: "إشعارات التطبيق والصوت",
    permissionStatusLabel: "حالة إذن الإشعارات على الجهاز",
    permissionGranted: "مفعّلة",
    permissionDenied: "موقوفة من الجهاز",
    permissionUndetermined: "غير محددة بعد",
    enableNotificationsAction: "تفعيل الإشعارات",
    soundEnabledTitle: "صوت الإشعارات",
    soundEnabledSubtitle: "تشغيل الصوت للتنبيهات العادية مع احترام وضع الصامت وعدم الإزعاج.",
    soundChoiceLabel: "نغمة الإشعارات",
    soundNileLinkTitle: "صوت نايل لينك الافتراضي (الختم)",
    soundNileLinkDesc: "صوت الختم الطبيعي المعتمد Stamp-362622.wav (0.64 ثانية)",
    soundSystemTitle: "صوت النظام الافتراضي",
    soundSystemDesc: "استخدام نغمة الإشعارات الافتراضية لهاتفك",
    soundSystemUnavailableNote: "يُدار صوت القنوات على Android 8+ من إعدادات الجهاز عند تعديله يدويًا.",
    previewSoundButton: "معاينة صوت الختم",
    previewSoundPlaying: "جارٍ تشغيل المعاينة…",
    previewSoundError: "تعذر تشغيل المعاينة الصوتية على هذا الجهاز.",
    previewSoundMutedHint: "فعّل صوت الإشعارات لتجربة المعاينة أو اضغط للاستماع يدويًا.",
    deviceSettingsButton: "إعدادات إشعارات الجهاز",
    deviceSettingsHint: "افتح إعدادات النظام للتحكم في الصامت أو عدم الإزعاج أو قنوات Android.",
    smartGroupingTitle: "منع تكرار الصوت في الدفعات",
    smartGroupingBody: "عند وصول عدة إشعارات معًا، يظهر كل إشعار بوضوح، ويصدر الصوت مرة واحدة فقط مع آخر إشعار في الدفعة.",
    licenseLabel: "ترخيص الصوت المعتمد",
    licenseValue: "Stamp — kermite607 (CC0 1.0)",
    savedIndicator: "تم حفظ التفضيلات",
    syncErrorBanner: "تم الحفظ محليًا؛ ستتزامن الإعدادات مع الخادم عند عودة الاتصال.",
    navDiagnostics: "التشخيص",
    navSettings: "الإعدادات",
    navDesignSystem: "التصميم",
    navContract: "العقد",
    contractTitle: "عقد الربط وعزل الشركات",
    contractSubtitle: "مصدر بيانات موحّد على Cloudflare D1، تصنيف الأخطاء، منع التكرار، وعزل الجلسات",
    contractPreviewBannerTitle: "معاينة محاكاة معزولة (بدون كتابة على الإنتاج)",
    contractPreviewBannerBody: "كل التجارب هنا محلية لمعاينة قواعد MOB-002 (عزل الحسابات، مفتاح Idempotency-Key، وتصنيف أخطاء الخادم) دون المساس بحسابات العملاء الحقيقية.",
    contractSectionIsolation: "عزل الشركات وتبديل الحساب (AccountScopeGuard)",
    contractActiveScopeLabel: "النطاق النشط حاليًا",
    contractNoScope: "لا توجد جلسة نشطة (تم مسح الذاكرة)",
    contractCachedEntriesLabel: "سجلات الكاش المعزولة",
    contractAbortedCountLabel: "طلبات معلّقة أُلغيت عند التبديل",
    contractIdempotencyLabel: "مفتاح منع التكرار (Idempotency-Key)",
    contractSwitchCompanyA: "شركة A",
    contractSwitchCompanyB: "شركة B",
    contractClearScopeBtn: "خروج ومسح الكاش",
    contractSectionErrors: "تصنيف أخطاء الخادم ومنع إعادة القرارات المالية",
    contractErrorHint: "اختر حالة خطأ لمراجعة التصنيف وسياسة إعادة المحاولة للقرارات المالية مقابل القراءة:",
    contractAutoRetryLabel: "إعادة الإرسال التلقائي",
    contractAutoRetryYes: "مسموح (قراءة/تجديد واحد)",
    contractAutoRetryNo: "ممنوع تلقائيًا (حماية من التكرار)",
    contractSectionCatalog: "مسارات العقد الموحّد (Worker + D1)",
    contractFilterAll: "الكل",
    contractFilterCustomer: "العميل",
    contractFilterStaff: "الفريق",
    contractFilterAuth: "الجلسة",
    contractIdempotentBadge: "Idempotency-Key",
    contractFinancialBadge: "قرار مالي",
    contractTenantBadge: "معزول بالشركة",
    contractAccountingNote: "فرع codex/accounting-workspace",
    splashTagline: "خدمات لوجستية متكاملة",
    splashCheckingSession: "جارٍ تجهيز مساحتك…",
    onboardingSkip: "تخطي",
    onboardingNext: "التالي",
    onboardingBack: "السابق",
    onboardingHaveAccount: "لدي حساب",
    onboardingRegisterCompany: "إنشاء حساب شركة",
    onboardingStartGuest: "تصفح كزائر",
    onboardingSlide1Eyebrow: "الشحن والتخليص الجمركي",
    onboardingSlide1Title: "إدارة شحناتك من الميناء حتى التسليم",
    onboardingSlide1Body: "اطلب خدمات الشحن البحري والجوي والتخليص الجمركي والنقل الداخلي من تطبيق واحد مرتبط بحساب شركتك.",
    onboardingSlide1Point1: "استيراد وتصدير وترانزيت عبر الموانئ المصرية",
    onboardingSlide1Point2: "معرّفات موحّدة بين الموقع وتطبيق الهاتف",
    onboardingSlide2Eyebrow: "التتبع الفوري والوثائق",
    onboardingSlide2Title: "خط زمني مباشر ومكتبة مستندات مؤمّنة",
    onboardingSlide2Body: "تابع كل مرحلة في لحظتها، وارفع مستندات الشحنة ومستندات الشركة مع إشعارات فورية بصوت نايل لينك المعتمد.",
    onboardingSlide2Point1: "تحديث فوري لكل مرحلة وتنبيهات ذكية بلا تكرار",
    onboardingSlide2Point2: "عزل كامل لملفات وبيانات كل شركة على Cloudflare D1",
    onboardingSlide3Eyebrow: "عروض الأسعار والفواتير",
    onboardingSlide3Title: "قرارات مالية واضحة وتواصل مباشر مع الفريق",
    onboardingSlide3Body: "راجع بنود عروض الأسعار والفواتير بوضوح وتواصل مباشرة مع فريق العمليات من داخل نفس الطلب.",
    onboardingSlide3Point1: "فصل واضح للعملات وملفات PDF معتمدة",
    onboardingSlide3Point2: "مساحة مخصصة للعميل ومساحة مستقلة لفريق نايل لينك",
    workspaceGuestBadge: "مساحة الزائر (عام)",
    workspaceGuestTitle: "مرحبًا بك في نايل لينك لوجيستكس",
    workspaceGuestSubtitle: "تصفّح الخدمات أو اطلب عرض سعر سريع أو سجّل الدخول لمتابعة شحنات شركتك.",
    workspaceCustomerBadge: "مساحة العميل",
    workspaceCustomerTitle: "بوابة عملاء نايل لينك",
    workspaceCustomerSubtitle: "تم توجيهك إلى مساحة العميل المصرح بها وفق جلسة شركتك.",
    workspaceStaffBadge: "مساحة فريق نايل لينك",
    workspaceStaffTitle: "لوحة تشغيل وإدارة نايل لينك",
    workspaceStaffSubtitle: "تم توجيهك إلى مساحة الموظفين مع صلاحيات التشغيل والمراجعة والحسابات.",
    workspaceAuthSignInBadge: "تسجيل الدخول (MOB-005)",
    workspaceAuthSignInTitle: "تسجيل الدخول إلى حسابك",
    workspaceAuthSignInSubtitle: "أنت الآن في مسار الدخول الآمن. سيتم بناء نموذج الدخول والتحقق الكامل في التاسك القادمة MOB-005.",
    workspaceAuthRegisterBadge: "حساب شركة جديد (MOB-011)",
    workspaceAuthRegisterTitle: "تسجيل شركة ومسؤول حساب",
    workspaceAuthRegisterSubtitle: "تم توجيهك إلى مسار تسجيل الشركات الجديدة المقرر تنفيذه في MOB-011.",
    workspaceUnauthorizedLinkTitle: "تم رفض رابط غير مصرح به",
    workspaceUnauthorizedLinkBody: "لا يمكن فتح رابط إداري أو خاص بالحسابات باستخدام حساب عميل. تم توجيهك بأمان إلى مساحة العميل فقط.",
    workspaceRestoredLinkTitle: "تم استعادة الوجهة المؤجلة",
    workspaceRestoredLinkBody: "الوجهة المستعادة بعد التحقق من الدور والصلاحية:",
    workspacePendingLinkNotice: "لديك رابط معلّق سيتم فتحه تلقائيًا بعد تسجيل الدخول والتحقق من صلاحيتك:",
    workspaceGoToSignIn: "لدي حساب — تسجيل الدخول",
    workspaceGoToRegister: "تسجيل شركة جديدة",
    workspaceExploreGuest: "المتابعة كزائر",
    workspaceSignOut: "تسجيل الخروج والعودة للزائر",
    workspaceOpenSettings: "الإعدادات",
    workspaceOpenDiagnostics: "التشخيص",
    workspacePreviewControlsTitle: "أدوات معاينة التوجيه والأدوار (محليًا فقط)",
    workspacePreviewControlsBody: "جرّب دورة الإقلاع (1.5 ثانية) وشرائح التعريف الثلاث وتبديل الدور واختبار حظر الرابط الإداري على العميل دون أي تأثير على الإنتاج:",
    workspaceReplaySplash: "إعادة الإقلاع (1.5s)",
    workspaceReplayOnboarding: "إعادة التعريف (1/3)",
    workspaceSimulateCustomer: "محاكاة عميل",
    workspaceSimulateStaff: "محاكاة فريق",
    workspaceTestBlockedAdminLink: "اختبار حظر رابط إداري لعميل",
    signInTitle: "تسجيل الدخول",
    signInSubtitle: "ادخل بحساب شركتك المسجّل على نايل لينك لمتابعة شحناتك ووثائقك",
    signInIdentifierLabel: "البريد الإلكتروني أو اسم المستخدم",
    signInIdentifierPlaceholder: "name@company.com",
    signInPasswordLabel: "كلمة المرور",
    signInPasswordPlaceholder: "أدخل كلمة المرور",
    signInShowPassword: "إظهار",
    signInHidePassword: "إخفاء",
    signInForgotPassword: "نسيت كلمة المرور؟",
    signInForgotPasswordSoon: "مسار استرداد كلمة المرور بالبريد أو واتساب يُنفَّذ في التاسك MOB-007.",
    signInSubmitButton: "تسجيل الدخول",
    signInSubmittingButton: "جارٍ التحقق من الجلسة…",
    signInNoAccountPrompt: "ليس لديك حساب شركة بعد؟",
    signInErrorIdentifierRequired: "يرجى إدخال البريد الإلكتروني أو اسم المستخدم.",
    signInErrorPasswordRequired: "يرجى إدخال كلمة المرور.",
    signInErrorPasswordShort: "كلمة المرور يجب أن لا تقل عن 6 أحرف.",
    signInErrorInvalidCreds: "بيانات الدخول غير صحيحة. تأكد من البريد وكلمة المرور وأعد المحاولة.",
    signInErrorSuspendedTitle: "الحساب موقوف مؤقتًا",
    signInErrorSuspendedBody: "لا يمكن الوصول إلى البيانات المحمية لحساب موقوف أو غير نشط. تواصل مع إدارة نايل لينك.",
    signInErrorRateLimited: "تم تجاوز عدد محاولات الدخول المسموح بها. انتظر قليلًا ثم أعد المحاولة.",
    signInErrorOffline: "لا يوجد اتصال بالإنترنت حاليًا. راجع الشبكة وأعد المحاولة.",
    signInPreviewBannerTitle: "معاينة محلية معزولة (MOB-005)",
    signInPreviewBannerBody: "لا تُرسل كلمات مرور حقيقية للإنتاج من معاينة المتصفح. جرّب جميع سيناريوهات الدخول والتحقق والحساب الموقوف من الأزرار التالية:",
    signInPreviewDirectCustomer: "دخول عميل مباشر",
    signInPreviewOtpFlow: "تجربة تحدي OTP",
    signInPreviewDirectStaff: "دخول فريق نايل لينك",
    signInPreviewSuspended: "اختبار حساب موقوف",
    otpTitle: "التحقق من رمز الدخول",
    otpSubtitle: "أدخل الرمز المخصّص لتسجيل الدخول المكون من 6 أرقام للمتابعة بأمان",
    otpDestinationPrefix: "تم إرسال الرمز إلى",
    otpCodeLabel: "رمز التحقق (6 أرقام لاتينية)",
    otpCodePlaceholder: "000000",
    otpExpiresLabel: "صلاحية الرمز",
    otpVerifyButton: "تأكيد الدخول",
    otpVerifyingButton: "جارٍ التحقق من الرمز…",
    otpResendButton: "إعادة إرسال رمز جديد",
    otpResendCountdown: "إعادة الإرسال متاحة خلال",
    otpResentNotice: "تم إصدار رمز دخول جديد محدود الصلاحية.",
    otpErrorIncomplete: "يرجى إدخال جميع الأرقام الستة للرمز.",
    otpErrorInvalid: "الرمز غير صحيح. لم يتم فتح أي جلسة محمية.",
    otpErrorExpired: "انتهت صلاحية هذا الرمز. اطلب رمز دخول جديدًا.",
    otpErrorReused: "تم استخدام هذا الرمز مسبقًا ولا يمكن إعادة استخدامه.",
    otpErrorWrongPurpose: "هذا الرمز غير مخصّص لتسجيل الدخول (لا يُقبل رمز استعادة كلمة المرور).",
    otpErrorLocked: "تم تجاوز الحد الأقصى للمحاولات. يرجى طلب رمز دخول جديد.",
    otpAttemptsRemaining: "المحاولات المتبقية",
    otpPreviewHintTitle: "معاينة تحدي OTP المحلي (صالح لمرة واحدة)",
    otpPreviewHintBody: "رمز المعاينة الصحيح: 482910 — جرّب إدخاله أو اختبار الرمز الخاطئ أو المنتهي أو رمز استعادة كلمة السر:",
    otpPreviewTestWrong: "اختبار رمز خاطئ",
    otpPreviewTestExpired: "اختبار رمز منتهي",
    otpPreviewTestResetPurpose: "رفض رمز استعادة كلمة السر",
    forgotTitle: "استرداد كلمة المرور",
    forgotSubtitle: "استعد الوصول لحسابك عبر البريد الإلكتروني أو رقم واتساب المسجل على الموقع",
    forgotStepChannel: "الوسيلة",
    forgotStepOtp: "التحقق",
    forgotStepPassword: "كلمة جديدة",
    forgotChooseChannelLabel: "اختر وسيلة الاسترداد",
    forgotChannelEmail: "البريد الإلكتروني",
    forgotChannelEmailDesc: "رمز من 6 أرقام إلى البريد",
    forgotChannelWhatsapp: "واتساب",
    forgotChannelWhatsappDesc: "رمز من 6 أرقام عبر واتساب",
    forgotEmailLabel: "البريد الإلكتروني المسجل",
    forgotEmailPlaceholder: "name@company.com",
    forgotCountryCodeLabel: "مفتاح الدولة",
    forgotPhoneLabel: "رقم واتساب المحلي أو الدولي",
    forgotPhonePlaceholder: "010 1234 5678 أو +2010...",
    forgotPhoneHelper: "يقبل الأرقام العربية ولصق الرقم الدولي مع إزالة التكرار تلقائيًا.",
    forgotPhonePreviewPrefix: "الرقم المُعتمد للإرسال",
    forgotCountryPickerTitle: "اختر مفتاح الدولة",
    forgotCountryPickerSubtitle: "مطابق لمرجع أرقام التسجيل على موقع نايل لينك",
    forgotCountrySearchLabel: "ابحث عن الدولة أو المفتاح",
    forgotCountrySearchPlaceholder: "مثال: مصر أو +20 أو السعودية",
    forgotSendCodeBtn: "إرسال رمز التحقق",
    forgotSendingCodeBtn: "جارٍ إرسال الرمز…",
    forgotGenericSentNotice: "إذا وُجد حساب مطابق لهذه البيانات، فقد تم إرسال رمز استرداد من 6 أرقام.",
    forgotChannelLockedLabel: "القناة المحفوظة",
    forgotChangeDestinationBtn: "تغيير البريد أو الرقم",
    forgotVerifyCodeBtn: "التحقق من الرمز والمتابعة",
    forgotVerifyingCodeBtn: "جارٍ التحقق من الرمز…",
    forgotNewPasswordLabel: "كلمة المرور الجديدة",
    forgotNewPasswordPlaceholder: "أدخل كلمة مرور قوية",
    forgotConfirmPasswordLabel: "تأكيد كلمة المرور الجديدة",
    forgotConfirmPasswordPlaceholder: "أعد إدخال كلمة المرور",
    forgotPasswordsMatch: "كلمتا المرور متطابقتان ✓",
    forgotPasswordsMismatch: "كلمتا المرور غير متطابقتين",
    forgotRuleMinLength: "8 أحرف على الأقل",
    forgotRuleUpper: "حرف إنجليزي كبير (A-Z)",
    forgotRuleLower: "حرف إنجليزي صغير (a-z)",
    forgotRuleNumber: "رقم واحد على الأقل (0-9)",
    forgotRuleSpecial: "رمز خاص واحد على الأقل (!@#$%)",
    forgotResetSubmitBtn: "تحديث كلمة المرور وتأمين الحساب",
    forgotResetSubmittingBtn: "جارٍ تحديث كلمة المرور…",
    forgotSuccessTitle: "تم تحديث كلمة المرور بنجاح",
    forgotSuccessBody: "يمكنك الآن تسجيل الدخول على التطبيق والموقع بكلمة المرور الجديدة؛ تم إبطال كلمة المرور القديمة فورًا.",
    forgotBackToSignInBtn: "العودة لتسجيل الدخول",
    forgotErrorEmailInvalid: "يرجى إدخال بريد إلكتروني صحيح.",
    forgotErrorPhoneInvalid: "يرجى إدخال رقم واتساب صحيح (مفتاح الدولة + الرقم المحلي).",
    forgotErrorInvalidCode: "رمز التحقق غير صحيح أو منتهي الصلاحية. لا يمكن المتابعة لنموذج كلمة المرور.",
    forgotErrorWeakPassword: "يجب استيفاء جميع شروط قوة كلمة المرور قبل التأكيد.",
    forgotErrorMismatch: "تأكيد كلمة المرور غير مطابق.",
    forgotErrorRateLimited: "تم تجاوز الحد المسموح للمحاولات. انتظر انتهاء المهلة وأعد المحاولة.",
    forgotErrorOffline: "لا يوجد اتصال بالإنترنت حاليًا. تحقق من الشبكة وأعد المحاولة.",
    forgotPreviewTitle: "معاينة محلية معزولة لاسترداد كلمة المرور",
    forgotPreviewBody: "رمز المعاينة الصالح: 739154 (بدون إرسال بيانات للإنتاج). جرّب لصق رقم دولي/عربي أو إدخال رمز خاطئ للتأكد من رفضه قبل نموذج كلمة المرور:",
    forgotPreviewPasteEg: "لصق رقم مصري عربي",
    forgotPreviewPasteSa: "لصق رقم دولي (+966)",
    forgotPreviewTestWrongCode: "اختبار رمز خاطئ (verifyOnly)",
    biometricHardwareFaceId: "Face ID",
    biometricHardwareTouchId: "Touch ID",
    biometricHardwareAndroid: "البصمة الحيوية",
    biometricSheetEnrollTitle: "فتح التطبيق بسرعة وأمان",
    biometricSheetEnrollSubtitle: "فعّل الفتح بالبصمة أو الوجه لاستئناف جلستك الموثّقة على هذا الجهاز، أو تخطَّ هذه الخطوة.",
    biometricSheetUnlockTitle: "استئناف الجلسة بالبصمة أو الوجه",
    biometricSheetUnlockSubtitle: "يتحقق النظام من هويتك محليًا ثم يجدد جلستك عبر خادم نايل لينك.",
    biometricEnableBtnPrefix: "تفعيل",
    biometricUnlockBtnPrefix: "فتح باستخدام",
    biometricBusyBtn: "جارٍ التحقق…",
    biometricSkipBtn: "تخطي الآن (عدم السؤال مجددًا)",
    biometricUsePasswordBtn: "استخدام كلمة المرور بدلًا من ذلك",
    biometricRuleNoStorage: "لا يتم تخزين أي بصمة أو كلمة مرور على الجهاز مطلقًا.",
    biometricRuleServerVerify: "يتم استئناف الجلسة عبر تجديد الخادم والتحقق من الحساب في كل مرة.",
    biometricRuleLogoutUnlink: "يُلغى الارتباط تلقائيًا عند تسجيل الخروج أو تغيير الحساب.",
    biometricQuickUnlockTitle: "الفتح السريع بالبصمة أو الوجه",
    biometricQuickUnlockSubtitle: "مرتبط بجهازك للحساب",
    biometricQuickUnlockBtn: "فتح الجلسة بالبصمة / الوجه",
    biometricErrorFailed: "تعذر التحقق بالبصمة أو الوجه. لم يتم فتح الحساب — يمكنك استخدام كلمة المرور.",
    biometricErrorCancelled: "تم إلغاء التحقق الحيوي. يمكنك تسجيل الدخول بكلمة المرور في أي وقت.",
    biometricErrorServerRevoked: "انتهت الجلسة أو تم إبطالها على الخادم، وتم إلغاء ربط البصمة. سجّل الدخول بكلمة المرور.",
    biometricErrorAccountMismatch: "تم تغيير الحساب على هذا الجهاز؛ تم إلغاء ربط البصمة لحماية بياناتك.",
    biometricErrorUnavailable: "البصمة أو الوجه غير متاح حاليًا على هذا الجهاز. استخدم كلمة المرور.",
    biometricEnabledNotice: "تم تفعيل فتح الجلسة بالبصمة/الوجه لهذا الحساب بنجاح.",
    biometricSkippedNotice: "تم التخطي — لن نطلب التفعيل مجددًا لهذا الحساب، ويمكنك تفعيله لاحقًا من الإعدادات.",
    biometricSettingsTitle: "الفتح بالبصمة أو الوجه (MOB-006)",
    biometricSettingsEnabledDesc: "مفعّل لاستئناف جلسة الحساب المرتبط بعد التحقق من الخادم",
    biometricSettingsDisabledDesc: "غير مفعّل حاليًا على هذا الجهاز. لا يتم تخزين كلمات مرور أو بصمات.",
    biometricSettingsDisableBtn: "إلغاء ربط البصمة",
    biometricSettingsEnableBtn: "تفعيل الآن",
    biometricPreviewControlsTitle: "اختبار شروط القبول (معاينة محلية معزولة)",
    biometricPreviewTestFailBtn: "محاكاة فشل / إلغاء البصمة",
    biometricPreviewTestRevokedBtn: "محاكاة جلسة مبطلة بالخادم",
    guestHeroBadge: "نايل لينك · بوابة الزائر",
    guestHeroTitle: "خدمات لوجستية متكاملة من دمياط للعالم",
    guestHeroSubtitle: "شحن بحري وجوي وبري وتخليص جمركي بوضوح كامل لكل بند قبل التنفيذ. استكشف خدماتنا أو اطلب عرض سعر مباشر.",
    guestQuickQuoteCta: "طلب عرض سعر",
    guestTrackShipmentCta: "تتبع شحنة",
    guestBrowseAllServicesBtn: "عرض كل الخدمات",
    guestFeaturedTitle: "الخدمات الرئيسية",
    guestLastViewedBadge: "آخر خدمة مفتوحة",
    guestViewDetailsBtn: "التفاصيل",
    guestRequestServiceQuoteBtn: "طلب تسعير",
    guestPortalAccessTitle: "هل لديك حساب شركة؟",
    guestPortalAccessSubtitle: "سجّل الدخول لمتابعة شحناتك وعروض الأسعار والفواتير أو أنشئ حساب شركة جديدًا.",
    guestContactTitle: "تواصل مباشر — دمياط، مصر",
    guestContactSubtitle: "مراجعة تفاصيل الشحنة والمستندات مع فريق العمليات قبل الاتفاق.",
    guestServicesTitle: "دليل خدمات نايل لينك",
    guestServicesSubtitle: "اختر الخدمة المناسبة لشحنتك للاطلاع على تفاصيلها والانتقال مباشرة لنموذج عرض السعر.",
    guestServicesSearchLabel: "ابحث عن خدمة",
    guestServicesSearchPlaceholder: "مثال: بحري، تخليص، جوي، مخازن...",
    guestCatAll: "الكل",
    guestCatFreight: "الشحن والنقل",
    guestCatClearance: "التخليص الجمركي",
    guestCatStorageSpecial: "التخزين والتأمين",
    guestServicesEmptyTitle: "لا توجد خدمات مطابقة للبحث",
    guestServicesEmptyBody: "جرّب كلمة بحث أخرى أو أعِد عرض جميع خدمات نايل لينك المتاحة.",
    guestServicesResetFiltersBtn: "عرض جميع الخدمات",
    guestDetailTitle: "تفاصيل الخدمة",
    guestDetailServiceKeyLabel: "مفتاح الخدمة المعتمد",
    guestDetailFeaturesTitle: "ماذا تشمل الخدمة؟",
    guestDetailDocumentsTitle: "المستندات الأساسية المعتادة",
    guestDetailBestForLabel: "الأنسب لـ",
    guestDetailTransitLabel: "الجدولة والمدة",
    guestDetailUnavailableBanner: "هذه الخدمة غير متاحة حاليًا لطلب عرض سعر جديد ولا يُمرَّر معرّفها للنموذج.",
    guestDetailQuoteCta: "اطلب عرض سعر لهذه الخدمة",
    guestQuoteHandoffTitle: "طلب عرض سعر للزائر",
    guestQuoteHandoffSubtitle: "تم تمرير مفتاح الخدمة المعتمد جاهزًا لنموذج التسعير الخارجي (MOB-009).",
    guestQuoteSelectedServiceLabel: "الخدمة المختارة (serviceKey)",
    guestQuoteNoServiceSelected: "لم يتم تحديد خدمة بعد — يمكنك اختيار خدمة من الدليل أو المتابعة بطلب عام.",
    guestQuoteMob009Notice: "نموذج الإرسال الكامل المرتبط بـ POST /api/quick-quote سيُستكمل في المهمة التالية MOB-009 مع الاحتفاظ بنفس مفتاح الخدمة.",
    guestTrackHandoffTitle: "تتبع شحنة للزائر",
    guestTrackHandoffSubtitle: "استعلام عام معزول عن بوابة العملاء (يُستكمل في MOB-010).",
    guestTrackMob010Notice: "هذه الواجهة عامة تمامًا ولا تعرض أي بيانات عملاء سابقين أو مسارات إدارة.",
    quoteScreenTitle: "طلب عرض سعر للزائر",
    quoteScreenSubtitle: "أرسل تفاصيل شحنتك دون الحاجة لحساب، وسيقوم فريق نايل لينك بمراجعة البنود والرد عليك.",
    quoteStepForm: "البيانات",
    quoteStepSummary: "مراجعة الملخص",
    quoteServicePickerLabel: "اختر الخدمة المتاحة",
    quoteOriginLabel: "من (ميناء أو مدينة الشحن)",
    quoteOriginPlaceholder: "مثال: ميناء دمياط، مصر",
    quoteDestinationLabel: "إلى (ميناء أو مدينة الوصول)",
    quoteDestinationPlaceholder: "مثال: ميناء جدة الإسلامي، السعودية",
    quoteFullNameLabel: "الاسم الكامل (اختياري)",
    quoteFullNamePlaceholder: "مثال: محمد حسن",
    quoteEmailLabel: "البريد الإلكتروني (اختياري)",
    quoteEmailPlaceholder: "name@company.com",
    quotePhoneLabel: "رقم الهاتف / واتساب",
    quotePhonePlaceholder: "010 1234 5678 أو +2010...",
    quoteCargoLabel: "تفاصيل البضاعة والكمية (اختياري)",
    quoteCargoPlaceholder: "نوع البضاعة، حجم الحاوية (20/40 قدم)، الوزن التقريبي...",
    quoteReviewSummaryBtn: "مراجعة الملخص قبل الإرسال",
    quoteEditDetailsBtn: "تعديل البيانات",
    quoteConfirmSendBtn: "تأكيد وإرسال طلب التسعير",
    quoteSendingBtn: "جارٍ الإرسال إلى نايل لينك…",
    quoteSummaryTitle: "ملخص طلب عرض السعر",
    quoteSummarySubtitle: "راجع البيانات قبل الإرسال — لن تظهر شاشة النجاح إلا بعد إقرار الخادم باستلام الطلب.",
    quoteSummaryRouteLabel: "المسار",
    quoteSummaryServiceLabel: "الخدمة (serviceKey)",
    quoteSummaryContactLabel: "بيانات التواصل",
    quoteSummaryCargoLabel: "تفاصيل البضاعة",
    quoteSummaryIdempotencyNote: "محمي بمفتاح Idempotency-Key (UUID v4) ثابت لمنع تكرار الطلب عند إعادة المحاولة.",
    quoteSentTitle: "تم استلام طلب عرض السعر بنجاح",
    quoteSentSubtitle: "أقرّ الخادم تسجيل طلبك في قائمة العروض الخارجية لفريق العمليات. يمكنك الآن إنشاء حساب شركة لمتابعة شحناتك.",
    quoteSentRegisterCta: "تسجيل الشركة (الخطوة الأولى)",
    quoteSentRegisterNote: "يُنقل اسمك وبيانات التواصل المسموح بها فقط لبدء تسجيل الشركة، ولا يُربط أي عرض زائر إلا بعد التحقق من الملكية.",
    quoteSentBackHomeBtn: "العودة لرئيسية الزائر",
    quoteSentAnotherBtn: "طلب عرض سعر آخر",
    quoteErrService: "يرجى اختيار خدمة متاحة من دليل نايل لينك.",
    quoteErrFrom: "يرجى إدخال نقطة الشحن (من).",
    quoteErrTo: "يرجى إدخال وجهة الوصول (إلى).",
    quoteErrPhone: "يرجى إدخال رقم هاتف / واتساب صحيح مع مفتاح الدولة.",
    quoteErrEmail: "يرجى إدخال بريد إلكتروني صحيح أو تركه فارغًا.",
    quoteErrNetworkRetry: "انقطع الاتصال قبل إقرار الخادم. اضغط إعادة المحاولة وسيُرسل نفس مفتاح Idempotency-Key لإنشاء طلب واحد فقط.",
    quoteErrDeliveryUnavailable: "خدمة استلام العروض متوقفة مؤقتًا على الخادم. أعد المحاولة بعد لحظات بنفس المحاولة دون تكرار.",
    quoteErrConflict: "تم تعديل البيانات لمحاولة سابقة؛ تم توليد مفتاح جديد — اضغط إرسال مرة أخرى.",
    quotePreviewTitle: "معاينة محلية معزولة (MOB-009 · بدون كتابة على الإنتاج)",
    quotePreviewBody: "اختبر إرسال نفس المحاولة بعد انقطاع شبكة وهمي للتأكد من تسجيل طلب واحد فقط بنفس UUID v4 في لوحة الموظف:",
    quotePreviewDropRetryBtn: "محاكاة انقطاع الشبكة ثم إعادة الإرسال",
    quotePreviewRecordsCounter: "سجلات External Quotations المسجلة",
    registerPrefillBannerTitle: "بداية تسجيل الشركة (الخطوة 1)",
    registerPrefillBannerBody: "تم نقل بيانات التواصل المسموح بها من طلبك فقط؛ لا يتم ربط أي عرض خارجي إلا بعد التحقق من الملكية.",
    navSharedStates: "الحالات والانقطاع",
    stateRetryButton: "إعادة المحاولة",
    offlineFirstRunTitle: "لا يوجد اتصال بالإنترنت",
    offlineFirstRunBody: "تعذر تحميل البيانات في أول تشغيل. اتصل بالإنترنت واضغط «إعادة المحاولة» للمتابعة.",
    offlineCachedTitle: "عرض آخر نسخة محفوظة (دون اتصال)",
    offlineCachedSubtitle: "هذه بيانات محفوظة محليًا منذ آخر مزامنة",
    offlineCachedBalancesWarning: "الأرصدة والمبالغ المعروضة من آخر مزامنة محفوظة وليست رصيدًا لحظيًا",
    offlineBarBadge: "وضع عدم الاتصال",
    offlineSyncingBadge: "مزامنة الطابور",
    offlineQueuedCountLabel: "ملفات بانتظار الرفع",
    statesScreenTitle: "الحالات المشتركة والعمل دون اتصال",
    statesScreenSubtitle: "هيكل التحميل، الفراغ، الانقطاع، الخطأ، وطابور رفع المستندات دون تكرار",
    statesTabLoading: "تحميل",
    statesTabEmpty: "فراغ",
    statesTabOfflineFirst: "انقطاع أولي",
    statesTabOfflineCached: "نسخة مؤرخة",
    statesTabError: "خطأ",
    statesEmptySampleTitle: "لا توجد طلبات خدمة بعد",
    statesEmptySampleBody: "هذه حالة فراغ واضحة ومنفصلة عن الأخطاء. يمكنك إنشاء أول طلب شحن أو تخليص الآن.",
    statesEmptySampleAction: "إنشاء طلب جديد",
    statesErrorSampleTitle: "تعذر تحميل القائمة من الخادم",
    statesErrorSampleBody: "حدث خطأ مؤقت في الخادم — تظل هذه الحالة منفصلة عن الفراغ مع زر إعادة المحاولة.",
    statesCachedSampleInvoiceTitle: "فاتورة مخزّنة مؤقتًا (INV-2026-0041)",
    statesCachedSampleInvoiceNote: "المتبقي المسجّل بآخر مزامنة (غير لحظي)",
    statesQueueSectionTitle: "طابور رفع المستندات القابل للاستئناف (MOB-013)",
    statesNetworkOnline: "متصل بالشبكة",
    statesNetworkOffline: "وضع الطيران (دون اتصال)",
    statesToggleAirplaneBtn: "تبديل وضع الطيران",
    statesEnqueueDocBtn: "إضافة مستند للطابور",
    statesTryDeferFinancialBtn: "اختبار منع تأجيل قرار مالي",
    statesResumeUploadBtn: "استئناف الرفع الآن",
    statesCancelUploadBtn: "إلغاء",
    statesLogoutPurgeBtn: "تنظيف الخروج (مسح الكاش والطابور)",
    statesQueueEmptyNote: "لا توجد مستندات معلّقة في الطابور حاليًا.",
    statesFinancialBlockedNotice: "مرفوض: لا يجوز تأجيل القرارات المالية أو الموافقات الحساسة دون اتصال.",
    statesLogoutPurgedNotice: "تم إلغاء المحاولات ومسح الملفات المؤقتة والكاش الخاص بالحساب بنجاح.",
    dsTitle: "نظام تصميم نايل لينك",
    dsSubtitle: "مكونات موحّدة بالعربية والإنجليزية والمظهر الفاتح والداكن على مرجع 390×844",
    dsGeometryNote: "هوامش 16 · فواصل 16 · بطاقات 16–20 · أزرار 52/12 · لمس ≥ 44",
    dsSectionColors: "لوحة الألوان الدلالية",
    dsSectionTypography: "تدرّج الخطوط وتكبير النص",
    dsSectionFormatting: "الأرقام اللاتينية وعكس اتجاه RTL",
    dsSectionButtons: "الأزرار وحالات التفاعل (ارتفاع 52)",
    dsSectionBadges: "الشارات والتنبيهات الموحّدة",
    dsSectionInputs: "الحقول وحماية لوحة المفاتيح",
    dsSectionSheet: "النافذة السفلية (Bottom Sheet)",
    dsSectionFonts: "توثيق ملفات الخطوط والتراخيص",
    dsSampleHeading: "شحنة تخليص جمركي نشطة",
    dsSampleBody: "تتبع مراحل التخليص والفواتير والوثائق بتباين واضح ومساحات مريحة للمس دون قصّ للنص.",
    dsSampleShipmentLabel: "رقم الطلب",
    dsSampleWholeAmountLabel: "مبلغ صحيح (إخفاء .00)",
    dsSampleDecimalAmountLabel: "مبلغ بكسور",
    dsSampleDateLabel: "تاريخ الإصدار",
    dsSampleDirectionLabel: "أسهم التنقل (RTL)",
    dsBtnPrimary: "متابعة الإجراء",
    dsBtnSecondary: "معاينة التفاصيل",
    dsBtnOutline: "إلغاء أو رجوع",
    dsBtnGhost: "خيار إضافي",
    dsBtnDanger: "رفض العرض",
    dsBtnToggleLoading: "تبديل حالة التحميل",
    dsBtnDisabled: "زر غير متاح",
    dsInputRefLabel: "رقم المرجع (أرقام لاتينية تلقائيًا)",
    dsInputRefPlaceholder: "مثال: NL-REQ-2026-0148",
    dsInputRefHelper: "تُحوَّل الأرقام العربية تلقائيًا إلى أرقام لاتينية 0-9.",
    dsInputRefError: "يرجى إدخال رقم مرجع لا يقل عن 4 أحرف.",
    dsInputClear: "مسح",
    dsToggleErrorBtn: "تبديل حالة الخطأ",
    dsOpenSheetBtn: "فتح النافذة السفلية (Bottom Sheet)",
    dsSheetTitle: "تأكيد إجراء تجريبي",
    dsSheetSubtitle: "معاينة مكون Bottom Sheet مع احترام المساحة الآمنة ولوحة المفاتيح",
    dsSheetBody: "تُستخدم هذه النافذة لتأكيد القرارات، تصفية القوائم، وعرض تفاصيل الحركة في شاشات العميل والفريق والحسابات.",
    dsSheetConfirmBtn: "تأكيد وإغلاق",
    dsSheetConfirmedBanner: "تم تأكيد الإجراء داخل النافذة السفلية بنجاح.",
    dsFontLicenseTitle: "حالة خطوط Safiro Medium وIBM Plex Sans Arabic",
    dsFontLicenseBody: "تم حجز مسارات الخطين في نظام التصميم وتطبيق خط النظام الآمن لحين إرفاق ملفات الخطوط المرخصة داخل mobile/assets/fonts/ وفق شرط MOB-003.",
    dsBadgeApproved: "معتمد",
    dsBadgePending: "قيد المراجعة",
    dsBadgeRejected: "مرفوض",
    dsBadgeInTransit: "قيد التخليص",
    dsBadgeAccent: "إجراء مطلوب",
    diagnosticsTitle: "تشخيص التطبيق والبيئة",
    diagnosticsSubtitle: "إصدار التطبيق، فصل بيئة الاختبار عن الإنتاج، وسلامة الاتصال",
    diagnosticsWebPreviewBadge: "معاينة محلية بالمتصفح",
    diagnosticsWebPreviewNote: "المعاينة المحلية معزولة عن كتابات الإنتاج. فحص الاتصال الحي والإشعارات الأصلية يعملان على تطبيق الهاتف.",
    diagnosticsSectionBuild: "الإصدار وبيئة التشغيل",
    diagnosticsEnvLabel: "البيئة النشطة",
    diagnosticsEnvStaging: "تجريبية (Staging)",
    diagnosticsEnvProduction: "إنتاجية (Production)",
    diagnosticsVersionLabel: "رقم الإصدار",
    diagnosticsAndroidBuildLabel: "نسخة Android (versionCode)",
    diagnosticsIosBuildLabel: "نسخة iOS (buildNumber)",
    diagnosticsPlatformLabel: "منصة التشغيل الحالية",
    diagnosticsSectionIdentity: "معرّفات الحزمة ومشروع Expo",
    diagnosticsAndroidPackageLabel: "حزمة Android",
    diagnosticsIosBundleLabel: "معرّف iOS",
    diagnosticsExpoProjectLabel: "مشروع Expo EAS",
    diagnosticsSectionNetwork: "عقد الاتصال وقائمة المضيفين المعتمدة",
    diagnosticsApiBaseUrlLabel: "عنوان API المعتمد",
    diagnosticsHttpsLabel: "بروتوكول الاتصال الآمن",
    diagnosticsHttpsEnforced: "HTTPS مفعّل وإلزامي",
    diagnosticsHttpsWarning: "اتصال غير مشفر (تطوير محلي فقط)",
    diagnosticsAllowlistLabel: "التحقق من المضيف المعتمد",
    diagnosticsAllowlistApproved: "مضيف معتمد في القائمة البيضاء",
    diagnosticsAllowlistBlocked: "مضيف غير معتمد",
    diagnosticsTestButton: "اختبار الاتصال بالبيئة",
    diagnosticsTestingButton: "جارٍ فحص البيئة…",
    diagnosticsStateIdle: "اضغط على «اختبار الاتصال بالبيئة» للتحقق من الجاهزية دون إرسال أي بيانات حساسة.",
    diagnosticsStateSuccess: "تم الاتصال بنجاح بالبيئة المحددة (قراءة فقط).",
    diagnosticsStatePreviewIsolated: "تم التحقق محليًا من إعدادات البيئة والمضيف المعتمد وHTTPS في وضع المعاينة المعزولة.",
    diagnosticsStateOffline: "تعذر الوصول للشبكة حاليًا. تأكد من الاتصال بالإنترنت وأعد المحاولة.",
    diagnosticsStateError: "فشل فحص الاتصال بالبيئة. راجع المضيف المعتمد أو حالة الخادم.",
    diagnosticsLatencyLabel: "زمن الاستجابة",
    diagnosticsEndpointLabel: "نقطة الفحص",
    diagnosticsSectionSecurity: "عزل الأسرار وسلامة الحزمة",
    diagnosticsNoServerSecretsTitle: "خلو الحزمة من أسرار الخادم",
    diagnosticsNoServerSecretsBody: "لا تحتوي حزمتا iOS وAndroid على مفاتيح Cloudflare D1 أو R2 أو JWT أو FCM/APNs الخاصة.",
    diagnosticsSoundAssetTitle: "صوت الإشعارات المعتمد (MOB-041)",
    diagnosticsSoundAssetVerified: "مضمّن محليًا ومطابق ببصمة SHA-256",
  },
  en: {
    settingsTitle: "Settings",
    settingsSubtitle: "Language, appearance, and NileLink notification sound",
    sectionAppearance: "Language & Appearance",
    languageLabel: "App Language",
    languageArabic: "العربية",
    languageEnglish: "English",
    themeLabel: "Appearance",
    themeSystem: "System",
    themeLight: "Light",
    themeDark: "Dark",
    sectionNotifications: "Notifications & Sound",
    permissionStatusLabel: "Device notification permission",
    permissionGranted: "Allowed",
    permissionDenied: "Disabled on device",
    permissionUndetermined: "Not requested yet",
    enableNotificationsAction: "Allow notifications",
    soundEnabledTitle: "Notification sound",
    soundEnabledSubtitle: "Play alert sound for standard notifications while respecting Silent mode and Do Not Disturb.",
    soundChoiceLabel: "Alert tone",
    soundNileLinkTitle: "NileLink default sound (Stamp)",
    soundNileLinkDesc: "Approved natural stamp sound Stamp-362622.wav (0.64s)",
    soundSystemTitle: "System default sound",
    soundSystemDesc: "Use your device's default notification sound",
    soundSystemUnavailableNote: "On Android 8+, user-edited channel sound settings are controlled in device notification settings.",
    previewSoundButton: "Preview stamp sound",
    previewSoundPlaying: "Playing preview…",
    previewSoundError: "Unable to play audio preview on this device.",
    previewSoundMutedHint: "Enable notification sound or tap Preview to hear the approved stamp sound.",
    deviceSettingsButton: "Device notification settings",
    deviceSettingsHint: "Open OS settings to adjust Silent mode, Do Not Disturb, or Android channels.",
    smartGroupingTitle: "Single sound per notification burst",
    smartGroupingBody: "When multiple notifications arrive together, every alert displays individually while sound plays once on the final notification.",
    licenseLabel: "Approved sound license",
    licenseValue: "Stamp — kermite607 (CC0 1.0)",
    savedIndicator: "Preferences saved",
    syncErrorBanner: "Saved locally; settings will sync with the server when online.",
    navDiagnostics: "Diagnostics",
    navSettings: "Settings",
    navDesignSystem: "Design",
    navContract: "Contract",
    contractTitle: "API Contract & Tenant Isolation",
    contractSubtitle: "Single Cloudflare D1 source of truth, error taxonomy, idempotency, and account isolation",
    contractPreviewBannerTitle: "Isolated Local Contract Preview (No Production Writes)",
    contractPreviewBannerBody: "Interactive local verification of MOB-002 rules (account switch cache wipe, deterministic Idempotency-Key, and HTTP error handling) without touching live customer records.",
    contractSectionIsolation: "Tenant Isolation & Account Switch Guard",
    contractActiveScopeLabel: "Active account scope",
    contractNoScope: "No active session (cache wiped)",
    contractCachedEntriesLabel: "Scoped cache entries",
    contractAbortedCountLabel: "In-flight requests aborted on switch",
    contractIdempotencyLabel: "Deterministic Idempotency-Key",
    contractSwitchCompanyA: "Company A",
    contractSwitchCompanyB: "Company B",
    contractClearScopeBtn: "Sign out & wipe cache",
    contractSectionErrors: "Error Taxonomy & Financial Non-Retry Guard",
    contractErrorHint: "Select any server/network error to verify classification and automatic retry policy:",
    contractAutoRetryLabel: "Automatic retry",
    contractAutoRetryYes: "Allowed (safe read / single refresh)",
    contractAutoRetryNo: "Blocked (prevents duplicate decisions)",
    contractSectionCatalog: "Unified Worker + D1 Endpoint Catalog",
    contractFilterAll: "All",
    contractFilterCustomer: "Customer",
    contractFilterStaff: "Staff",
    contractFilterAuth: "Auth",
    contractIdempotentBadge: "Idempotency-Key",
    contractFinancialBadge: "Financial",
    contractTenantBadge: "Tenant-scoped",
    contractAccountingNote: "codex/accounting-workspace",
    splashTagline: "Integrated Logistics Services",
    splashCheckingSession: "Preparing your workspace…",
    onboardingSkip: "Skip",
    onboardingNext: "Next",
    onboardingBack: "Back",
    onboardingHaveAccount: "I have an account",
    onboardingRegisterCompany: "Register company",
    onboardingStartGuest: "Explore as guest",
    onboardingSlide1Eyebrow: "Freight & Customs Clearance",
    onboardingSlide1Title: "Manage Shipments From Port to Delivery",
    onboardingSlide1Body: "Request sea freight, air freight, customs clearance, and inland transport from one app linked to your company account.",
    onboardingSlide1Point1: "Import, export & transit across Egyptian ports",
    onboardingSlide1Point2: "Unified record IDs across web and mobile",
    onboardingSlide2Eyebrow: "Live Tracking & Documents",
    onboardingSlide2Title: "Real-Time Timeline & Verified Document Vault",
    onboardingSlide2Body: "Follow every milestone live, upload compliance documents, and receive smart non-repeating NileLink alerts.",
    onboardingSlide2Point1: "Instant stage updates with smart single-sound bursts",
    onboardingSlide2Point2: "Strict company tenant isolation on Cloudflare D1",
    onboardingSlide3Eyebrow: "Quotes, Invoices & Support",
    onboardingSlide3Title: "Clear Pricing Decisions & Direct Team Chat",
    onboardingSlide3Body: "Review itemized quotes and invoices clearly and communicate directly with operations inside each request.",
    onboardingSlide3Point1: "Separate currency totals and branded PDF statements",
    onboardingSlide3Point2: "Dedicated Customer portal and Staff workspace separation",
    workspaceGuestBadge: "Guest Space (Public)",
    workspaceGuestTitle: "Welcome to NileLink Logistics",
    workspaceGuestSubtitle: "Browse services, request a quick quote, or sign in to manage your company shipments.",
    workspaceCustomerBadge: "Customer Workspace",
    workspaceCustomerTitle: "NileLink Customer Portal",
    workspaceCustomerSubtitle: "Routed to your authorized customer workspace based on your company session.",
    workspaceStaffBadge: "NileLink Staff Workspace",
    workspaceStaffTitle: "NileLink Operations & Team Hub",
    workspaceStaffSubtitle: "Routed to the staff workspace with operations, document review, and accounting access.",
    workspaceAuthSignInBadge: "Sign In (MOB-005)",
    workspaceAuthSignInTitle: "Sign In to Your Account",
    workspaceAuthSignInSubtitle: "You reached the protected sign-in route. Full sign-in, OTP verification, and token refresh come next in MOB-005.",
    workspaceAuthRegisterBadge: "New Company Account (MOB-011)",
    workspaceAuthRegisterTitle: "Register Company & Account Admin",
    workspaceAuthRegisterSubtitle: "You reached the company onboarding registration route scheduled in MOB-011.",
    workspaceUnauthorizedLinkTitle: "Unauthorized Role Link Blocked",
    workspaceUnauthorizedLinkBody: "Admin and accounting links cannot open under a customer account. You were safely routed to the Customer workspace.",
    workspaceRestoredLinkTitle: "Deferred Destination Restored",
    workspaceRestoredLinkBody: "Restored destination after verifying role & permissions:",
    workspacePendingLinkNotice: "A deferred destination will open automatically once you sign in with an authorized role:",
    workspaceGoToSignIn: "I have an account — Sign in",
    workspaceGoToRegister: "Register a new company",
    workspaceExploreGuest: "Continue as guest",
    workspaceSignOut: "Sign out to guest view",
    workspaceOpenSettings: "Settings",
    workspaceOpenDiagnostics: "Diagnostics",
    workspacePreviewControlsTitle: "Local Role & Boot Preview Controls",
    workspacePreviewControlsBody: "Replay the 1.5s Splash, reset 3-slide Onboarding, simulate Customer/Staff sessions, or test blocking an admin link as a customer (100% local, zero production calls):",
    workspaceReplaySplash: "Replay Splash (1.5s)",
    workspaceReplayOnboarding: "Replay Onboarding",
    workspaceSimulateCustomer: "Simulate Customer",
    workspaceSimulateStaff: "Simulate Staff",
    workspaceTestBlockedAdminLink: "Test Blocked Admin Link (Customer)",
    signInTitle: "Sign In",
    signInSubtitle: "Sign in with your NileLink company account to track shipments and documents",
    signInIdentifierLabel: "Email or username",
    signInIdentifierPlaceholder: "name@company.com",
    signInPasswordLabel: "Password",
    signInPasswordPlaceholder: "Enter your password",
    signInShowPassword: "Show",
    signInHidePassword: "Hide",
    signInForgotPassword: "Forgot password?",
    signInForgotPasswordSoon: "Email/WhatsApp password recovery is scheduled in MOB-007.",
    signInSubmitButton: "Sign In",
    signInSubmittingButton: "Verifying session…",
    signInNoAccountPrompt: "Don't have a company account yet?",
    signInErrorIdentifierRequired: "Enter your email address or username.",
    signInErrorPasswordRequired: "Enter your password.",
    signInErrorPasswordShort: "Password must be at least 6 characters.",
    signInErrorInvalidCreds: "Invalid credentials. Check your email and password and try again.",
    signInErrorSuspendedTitle: "Account Suspended",
    signInErrorSuspendedBody: "Protected data cannot be accessed for a suspended or inactive account. Contact NileLink support.",
    signInErrorRateLimited: "Too many sign-in attempts. Wait briefly before trying again.",
    signInErrorOffline: "No internet connection right now. Check your network and retry.",
    signInPreviewBannerTitle: "Isolated Local Preview (MOB-005)",
    signInPreviewBannerBody: "Real production credentials are never sent from browser preview. Test every sign-in, OTP, and suspended-account scenario below:",
    signInPreviewDirectCustomer: "Direct Customer Login",
    signInPreviewOtpFlow: "Test Login OTP Flow",
    signInPreviewDirectStaff: "Direct Staff Login",
    signInPreviewSuspended: "Test Suspended Account",
    otpTitle: "Verify Login Code",
    otpSubtitle: "Enter the 6-digit login challenge code to unlock your protected session",
    otpDestinationPrefix: "Code sent to",
    otpCodeLabel: "Verification code (6 Latin digits)",
    otpCodePlaceholder: "000000",
    otpExpiresLabel: "Code expires in",
    otpVerifyButton: "Verify & Sign In",
    otpVerifyingButton: "Verifying code…",
    otpResendButton: "Resend new code",
    otpResendCountdown: "Resend available in",
    otpResentNotice: "A fresh single-use login code has been issued.",
    otpErrorIncomplete: "Enter all 6 digits of your login code.",
    otpErrorInvalid: "Incorrect code. No protected session was granted.",
    otpErrorExpired: "This code has expired. Request a new login code.",
    otpErrorReused: "This code was already used and cannot be replayed.",
    otpErrorWrongPurpose: "This code is not valid for sign-in (password-reset codes are rejected).",
    otpErrorLocked: "Maximum attempts reached. Request a new login code.",
    otpAttemptsRemaining: "Attempts remaining",
    otpPreviewHintTitle: "Local Single-Use OTP Preview",
    otpPreviewHintBody: "Valid preview code: 482910 — test entering it, or verify wrong, expired, and password-reset code rejections:",
    otpPreviewTestWrong: "Test Wrong Code",
    otpPreviewTestExpired: "Test Expired Code",
    otpPreviewTestResetPurpose: "Reject Reset-Password Code",
    forgotTitle: "Reset Password",
    forgotSubtitle: "Recover account access using your registered Email or WhatsApp channel",
    forgotStepChannel: "Channel",
    forgotStepOtp: "Verify",
    forgotStepPassword: "New Password",
    forgotChooseChannelLabel: "Choose recovery channel",
    forgotChannelEmail: "Email",
    forgotChannelEmailDesc: "6-digit code via Email",
    forgotChannelWhatsapp: "WhatsApp",
    forgotChannelWhatsappDesc: "6-digit code via WhatsApp",
    forgotEmailLabel: "Registered Email",
    forgotEmailPlaceholder: "name@company.com",
    forgotCountryCodeLabel: "Country Code",
    forgotPhoneLabel: "Local or International WhatsApp Number",
    forgotPhonePlaceholder: "010 1234 5678 or +2010...",
    forgotPhoneHelper: "Accepts Arabic numerals and international paste with automatic prefix deduplication.",
    forgotPhonePreviewPrefix: "Normalized E.164 destination",
    forgotCountryPickerTitle: "Select Country Code",
    forgotCountryPickerSubtitle: "Matches NileLink website registration-phone directory",
    forgotCountrySearchLabel: "Search country or dial code",
    forgotCountrySearchPlaceholder: "e.g. Egypt, +20, Saudi",
    forgotSendCodeBtn: "Send Verification Code",
    forgotSendingCodeBtn: "Sending code…",
    forgotGenericSentNotice: "If an account matches these details, a 6-digit reset code has been sent.",
    forgotChannelLockedLabel: "Locked channel",
    forgotChangeDestinationBtn: "Change email or phone",
    forgotVerifyCodeBtn: "Verify Code & Continue",
    forgotVerifyingCodeBtn: "Verifying code…",
    forgotNewPasswordLabel: "New Password",
    forgotNewPasswordPlaceholder: "Enter a strong password",
    forgotConfirmPasswordLabel: "Confirm New Password",
    forgotConfirmPasswordPlaceholder: "Re-enter new password",
    forgotPasswordsMatch: "Passwords match ✓",
    forgotPasswordsMismatch: "Passwords do not match",
    forgotRuleMinLength: "At least 8 characters",
    forgotRuleUpper: "One uppercase letter (A-Z)",
    forgotRuleLower: "One lowercase letter (a-z)",
    forgotRuleNumber: "One number (0-9)",
    forgotRuleSpecial: "One special character (!@#$%)",
    forgotResetSubmitBtn: "Update Password & Secure Account",
    forgotResetSubmittingBtn: "Updating password…",
    forgotSuccessTitle: "Password Updated Successfully",
    forgotSuccessBody: "You can now sign in on Mobile and Web using your new password. The previous password is no longer valid.",
    forgotBackToSignInBtn: "Back to Sign In",
    forgotErrorEmailInvalid: "Please enter a valid email address.",
    forgotErrorPhoneInvalid: "Please enter a valid WhatsApp number (country code + local digits).",
    forgotErrorInvalidCode: "Invalid or expired verification code. Cannot proceed to password reset.",
    forgotErrorWeakPassword: "Please satisfy all password security rules before confirming.",
    forgotErrorMismatch: "Password confirmation does not match.",
    forgotErrorRateLimited: "Too many attempts. Please wait for the cooldown timer to finish.",
    forgotErrorOffline: "You are offline. Check your connection and try again.",
    forgotPreviewTitle: "Isolated Local Password Recovery Preview",
    forgotPreviewBody: "Valid preview code: 739154 (zero production writes). Test Arabic/international phone paste or verify that a wrong code fails BEFORE the password form:",
    forgotPreviewPasteEg: "Paste Arabic EG Phone",
    forgotPreviewPasteSa: "Paste Intl (+966)",
    forgotPreviewTestWrongCode: "Test Wrong Code (verifyOnly)",
    biometricHardwareFaceId: "Face ID",
    biometricHardwareTouchId: "Touch ID",
    biometricHardwareAndroid: "Biometrics",
    biometricSheetEnrollTitle: "Unlock Faster with Biometrics",
    biometricSheetEnrollSubtitle: "Enable Face ID or Biometric unlock to resume your verified session on this device, or skip.",
    biometricSheetUnlockTitle: "Resume Session with Biometrics",
    biometricSheetUnlockSubtitle: "Verifies your device locally, then refreshes and confirms your account with NileLink.",
    biometricEnableBtnPrefix: "Enable",
    biometricUnlockBtnPrefix: "Unlock with",
    biometricBusyBtn: "Verifying…",
    biometricSkipBtn: "Skip for now (don't ask again)",
    biometricUsePasswordBtn: "Use password instead",
    biometricRuleNoStorage: "Zero biometric templates or passwords are ever stored on device.",
    biometricRuleServerVerify: "Every unlock re-verifies your session via NileLink server refresh.",
    biometricRuleLogoutUnlink: "Automatically unlinked on Sign Out or switching accounts.",
    biometricQuickUnlockTitle: "Quick Biometric Unlock",
    biometricQuickUnlockSubtitle: "Linked on this device for",
    biometricQuickUnlockBtn: "Unlock with Face ID / Biometrics",
    biometricErrorFailed: "Biometric verification failed. Home screen remains locked — sign in with password.",
    biometricErrorCancelled: "Biometric prompt was cancelled. Continue anytime with your password.",
    biometricErrorServerRevoked: "Session was revoked on the server; biometric link was cleared. Sign in with password.",
    biometricErrorAccountMismatch: "Account changed on this device; previous biometric binding was cleared for safety.",
    biometricErrorUnavailable: "Biometric authentication is unavailable on this device. Use password.",
    biometricEnabledNotice: "Biometric session unlock enabled for this account.",
    biometricSkippedNotice: "Skipped — we won't prompt again for this account. You can enable it later in Settings.",
    biometricSettingsTitle: "Biometric App Unlock (MOB-006)",
    biometricSettingsEnabledDesc: "Active for resuming the bound session via server verification",
    biometricSettingsDisabledDesc: "Currently off on this device. No passwords or biometric data are stored.",
    biometricSettingsDisableBtn: "Unlink Biometrics",
    biometricSettingsEnableBtn: "Enable Now",
    biometricPreviewControlsTitle: "Acceptance Scenarios (Isolated Local Preview)",
    biometricPreviewTestFailBtn: "Simulate Biometric Fail",
    biometricPreviewTestRevokedBtn: "Simulate Revoked Server Session",
    guestHeroBadge: "NileLink · Guest Portal",
    guestHeroTitle: "Integrated Logistics from Damietta Worldwide",
    guestHeroSubtitle: "Sea, air, land freight, and customs clearance with every cost on its own line. Explore services or request a quote.",
    guestQuickQuoteCta: "Request Quote",
    guestTrackShipmentCta: "Track Shipment",
    guestBrowseAllServicesBtn: "Browse All Services",
    guestFeaturedTitle: "Core Services",
    guestLastViewedBadge: "Last Viewed",
    guestViewDetailsBtn: "Details",
    guestRequestServiceQuoteBtn: "Get Quote",
    guestPortalAccessTitle: "Already have a company account?",
    guestPortalAccessSubtitle: "Sign in to manage shipments, quotes, and invoices, or register a new business account.",
    guestContactTitle: "Direct Operations Desk · Damietta, Egypt",
    guestContactSubtitle: "Every shipment scope and document list is reviewed before finalizing terms.",
    guestServicesTitle: "NileLink Services Directory",
    guestServicesSubtitle: "Explore every published logistics service and carry its exact serviceKey straight into a quote.",
    guestServicesSearchLabel: "Search services",
    guestServicesSearchPlaceholder: "e.g. sea freight, customs, air, warehouse...",
    guestCatAll: "All",
    guestCatFreight: "Freight & Transport",
    guestCatClearance: "Customs Clearance",
    guestCatStorageSpecial: "Storage & Insurance",
    guestServicesEmptyTitle: "No Matching Services Found",
    guestServicesEmptyBody: "Try a different keyword or reset filters to browse all published NileLink services.",
    guestServicesResetFiltersBtn: "Show All Services",
    guestDetailTitle: "Service Details",
    guestDetailServiceKeyLabel: "Canonical Service Key",
    guestDetailFeaturesTitle: "What This Service Covers",
    guestDetailDocumentsTitle: "Typical Required Documents",
    guestDetailBestForLabel: "Best For",
    guestDetailTransitLabel: "Scheduling & Transit",
    guestDetailUnavailableBanner: "This service is currently unavailable for new quotes and its legacy key will not be forwarded.",
    guestDetailQuoteCta: "Request Quote for This Service",
    guestQuoteHandoffTitle: "Guest Quick Quote",
    guestQuoteHandoffSubtitle: "Verified canonical serviceKey received cleanly for the external quote form (MOB-009).",
    guestQuoteSelectedServiceLabel: "Selected Service (serviceKey)",
    guestQuoteNoServiceSelected: "No specific service selected yet — pick one from Services or continue with a general quote.",
    guestQuoteMob009Notice: "Full submission form connected to POST /api/quick-quote will be completed in MOB-009 while preserving this exact serviceKey handoff.",
    guestTrackHandoffTitle: "Guest Shipment Tracking",
    guestTrackHandoffSubtitle: "Public inquiry screen isolated from the customer portal (completed in MOB-010).",
    guestTrackMob010Notice: "This public surface never exposes previous customer records or admin endpoints.",
    quoteScreenTitle: "Get a Quick Quote",
    quoteScreenSubtitle: "Submit your shipment route without an account — NileLink's desk reviews every line before quoting.",
    quoteStepForm: "Details",
    quoteStepSummary: "Review",
    quoteServicePickerLabel: "Select an available service",
    quoteOriginLabel: "From (Origin port or city)",
    quoteOriginPlaceholder: "e.g. Damietta Port, Egypt",
    quoteDestinationLabel: "To (Destination port or city)",
    quoteDestinationPlaceholder: "e.g. Jeddah Islamic Port, Saudi Arabia",
    quoteFullNameLabel: "Full Name (optional)",
    quoteFullNamePlaceholder: "e.g. Mohamed Hassan",
    quoteEmailLabel: "Email Address (optional)",
    quoteEmailPlaceholder: "name@company.com",
    quotePhoneLabel: "Phone / WhatsApp Number",
    quotePhonePlaceholder: "010 1234 5678 or +2010...",
    quoteCargoLabel: "Cargo Details & Volume (optional)",
    quoteCargoPlaceholder: "Cargo type, container size (20ft/40ft), estimated weight...",
    quoteReviewSummaryBtn: "Review Summary Before Sending",
    quoteEditDetailsBtn: "Edit Details",
    quoteConfirmSendBtn: "Confirm & Submit Quote Request",
    quoteSendingBtn: "Sending to NileLink…",
    quoteSummaryTitle: "Quote Request Summary",
    quoteSummarySubtitle: "Verify your shipment details — success only appears after server confirmation.",
    quoteSummaryRouteLabel: "Route",
    quoteSummaryServiceLabel: "Service (serviceKey)",
    quoteSummaryContactLabel: "Contact Details",
    quoteSummaryCargoLabel: "Cargo Notes",
    quoteSummaryIdempotencyNote: "Protected by a fixed RFC 4122 UUID v4 Idempotency-Key so retries never create duplicates.",
    quoteSentTitle: "Quote Request Sent",
    quoteSentSubtitle: "The server confirmed your inquiry in External Quotations. Register your company next to track requests and quotes.",
    quoteSentRegisterCta: "Register Company (Step 1)",
    quoteSentRegisterNote: "Only your permitted contact inputs carry over to Step 1 — no external quotation is auto-linked before ownership verification.",
    quoteSentBackHomeBtn: "Back to Guest Home",
    quoteSentAnotherBtn: "Submit Another Quote",
    quoteErrService: "Please choose an available published NileLink service.",
    quoteErrFrom: "Please enter the origin port or city.",
    quoteErrTo: "Please enter the destination port or city.",
    quoteErrPhone: "Please enter a valid Phone / WhatsApp number with country code.",
    quoteErrEmail: "Please enter a valid email address or leave it blank.",
    quoteErrNetworkRetry: "Network dropped before server acknowledgement. Retry safely with the exact same Idempotency-Key to create only ONE record.",
    quoteErrDeliveryUnavailable: "Quote intake is temporarily unavailable on the server. Retry safely without duplicating.",
    quoteErrConflict: "Form fields changed since the prior key; a fresh key was issued — tap submit again.",
    quotePreviewTitle: "Isolated Local Preview (MOB-009 · Zero Production Writes)",
    quotePreviewBody: "Simulate a network drop + retry to verify the exact same UUID v4 creates ONE External Quotation record:",
    quotePreviewDropRetryBtn: "Simulate Network Drop & Retry",
    quotePreviewRecordsCounter: "Recorded External Quotations",
    registerPrefillBannerTitle: "Company Registration (Step 1)",
    registerPrefillBannerBody: "Carried over only permitted contact fields; external quotes are never auto-linked before ownership verification.",
    navSharedStates: "States & Offline",
    stateRetryButton: "Try again",
    offlineFirstRunTitle: "No Internet Connection",
    offlineFirstRunBody: "Unable to load initial data while offline. Reconnect to the internet and tap Try again.",
    offlineCachedTitle: "Viewing Last Saved Snapshot (Offline)",
    offlineCachedSubtitle: "Showing locally cached data from your last sync",
    offlineCachedBalancesWarning: "Displayed balances come from your last sync and are NOT live figures",
    offlineBarBadge: "Offline mode",
    offlineSyncingBadge: "Syncing queue",
    offlineQueuedCountLabel: "Queued uploads",
    statesScreenTitle: "Shared States & Offline Resilience",
    statesScreenSubtitle: "Skeleton loading, empty, offline snapshots, errors, and deduplicated upload queue",
    statesTabLoading: "Loading",
    statesTabEmpty: "Empty",
    statesTabOfflineFirst: "First Offline",
    statesTabOfflineCached: "Dated Cache",
    statesTabError: "Error",
    statesEmptySampleTitle: "No Service Requests Yet",
    statesEmptySampleBody: "Clean empty state strictly separated from errors. Start by creating your first shipment request.",
    statesEmptySampleAction: "Create new request",
    statesErrorSampleTitle: "Couldn't Load Requests",
    statesErrorSampleBody: "A temporary server error occurred — kept distinct from empty state with an explicit retry button.",
    statesCachedSampleInvoiceTitle: "Cached Invoice (INV-2026-0041)",
    statesCachedSampleInvoiceNote: "Last synced balance (non-live snapshot)",
    statesQueueSectionTitle: "Resumable Document Upload Queue (MOB-013)",
    statesNetworkOnline: "Online",
    statesNetworkOffline: "Airplane Mode (Offline)",
    statesToggleAirplaneBtn: "Toggle Airplane Mode",
    statesEnqueueDocBtn: "Queue Document Upload",
    statesTryDeferFinancialBtn: "Block Offline Financial Decision",
    statesResumeUploadBtn: "Resume Queue Now",
    statesCancelUploadBtn: "Cancel",
    statesLogoutPurgeBtn: "Sign-Out Cleanup (Wipe Cache & Queue)",
    statesQueueEmptyNote: "No pending document uploads in queue.",
    statesFinancialBlockedNotice: "Blocked: Financial decisions and sensitive approvals cannot be deferred offline.",
    statesLogoutPurgedNotice: "Cancelled pending uploads, removed temporary files, and purged scoped account cache.",
    dsTitle: "NileLink Design System",
    dsSubtitle: "Unified Arabic RTL & English LTR components across Light & Dark on 390×844",
    dsGeometryNote: "Margin 16 · Gap 16 · Cards 16–20 · Buttons 52/12 · Touch ≥ 44",
    dsSectionColors: "Semantic Color Tokens",
    dsSectionTypography: "Typography Scale & Font Scaling",
    dsSectionFormatting: "Latin Numerals & RTL Mirroring",
    dsSectionButtons: "Buttons & Interactive States (52px)",
    dsSectionBadges: "Status Badges & State Banners",
    dsSectionInputs: "Inputs & Keyboard Protection",
    dsSectionSheet: "Bottom Sheet Modal",
    dsSectionFonts: "Font Files & License Verification",
    dsSampleHeading: "Active Customs Clearance Order",
    dsSampleBody: "Track clearance milestones, invoices, and documents with high contrast and comfortable touch targets.",
    dsSampleShipmentLabel: "Request ID",
    dsSampleWholeAmountLabel: "Whole amount (.00 hidden)",
    dsSampleDecimalAmountLabel: "Fractional amount",
    dsSampleDateLabel: "Issue date",
    dsSampleDirectionLabel: "Navigation arrows (LTR)",
    dsBtnPrimary: "Continue action",
    dsBtnSecondary: "Inspect details",
    dsBtnOutline: "Cancel or back",
    dsBtnGhost: "Secondary action",
    dsBtnDanger: "Reject quote",
    dsBtnToggleLoading: "Toggle loading state",
    dsBtnDisabled: "Disabled action",
    dsInputRefLabel: "Reference number (auto Latin digits)",
    dsInputRefPlaceholder: "e.g. NL-REQ-2026-0148",
    dsInputRefHelper: "Arabic-Indic numerals are automatically normalized to Latin 0-9.",
    dsInputRefError: "Enter a reference code of at least 4 characters.",
    dsInputClear: "Clear",
    dsToggleErrorBtn: "Toggle validation error",
    dsOpenSheetBtn: "Open Bottom Sheet",
    dsSheetTitle: "Confirm Sample Action",
    dsSheetSubtitle: "Keyboard-aware Bottom Sheet with safe-area footer protection",
    dsSheetBody: "Used across Customer, Staff, and Accounting flows for confirmations, filters, and entry inspection.",
    dsSheetConfirmBtn: "Confirm & close",
    dsSheetConfirmedBanner: "Confirmed inside the Bottom Sheet successfully.",
    dsFontLicenseTitle: "Safiro Medium & IBM Plex Sans Arabic Status",
    dsFontLicenseBody: "Font slots are reserved in the theme tokens with safe OS fallbacks until verified licensed font binaries are added to mobile/assets/fonts/ per MOB-003.",
    dsBadgeApproved: "Approved",
    dsBadgePending: "Under review",
    dsBadgeRejected: "Rejected",
    dsBadgeInTransit: "In clearance",
    dsBadgeAccent: "Action needed",
    diagnosticsTitle: "App & Environment Diagnostics",
    diagnosticsSubtitle: "App version, staging/production separation, and API readiness",
    diagnosticsWebPreviewBadge: "Local Browser Preview",
    diagnosticsWebPreviewNote: "Browser preview is isolated from production writes. Live HTTPS probing and native push run on Android & iOS devices.",
    diagnosticsSectionBuild: "Version & Runtime Environment",
    diagnosticsEnvLabel: "Active environment",
    diagnosticsEnvStaging: "Staging",
    diagnosticsEnvProduction: "Production",
    diagnosticsVersionLabel: "App version",
    diagnosticsAndroidBuildLabel: "Android versionCode",
    diagnosticsIosBuildLabel: "iOS buildNumber",
    diagnosticsPlatformLabel: "Current platform",
    diagnosticsSectionIdentity: "Bundle Identifiers & Expo Project",
    diagnosticsAndroidPackageLabel: "Android package",
    diagnosticsIosBundleLabel: "iOS bundle ID",
    diagnosticsExpoProjectLabel: "Expo EAS project",
    diagnosticsSectionNetwork: "API Contract & Host Allowlist",
    diagnosticsApiBaseUrlLabel: "Configured API URL",
    diagnosticsHttpsLabel: "Transport security",
    diagnosticsHttpsEnforced: "HTTPS enforced",
    diagnosticsHttpsWarning: "Local development HTTP only",
    diagnosticsAllowlistLabel: "Approved host check",
    diagnosticsAllowlistApproved: "Host verified on allowlist",
    diagnosticsAllowlistBlocked: "Unapproved host",
    diagnosticsTestButton: "Test environment connection",
    diagnosticsTestingButton: "Checking environment…",
    diagnosticsStateIdle: "Tap \"Test environment connection\" to verify readiness with a safe read-only check.",
    diagnosticsStateSuccess: "Connected successfully to the configured environment (read-only).",
    diagnosticsStatePreviewIsolated: "Verified HTTPS rules, allowlist, and build metadata locally in isolated browser preview.",
    diagnosticsStateOffline: "Network unreachable. Check your internet connection and try again.",
    diagnosticsStateError: "Environment probe failed. Check the configured host or server availability.",
    diagnosticsLatencyLabel: "Response time",
    diagnosticsEndpointLabel: "Probe endpoint",
    diagnosticsSectionSecurity: "Bundle Isolation & Security Hygiene",
    diagnosticsNoServerSecretsTitle: "Zero server credentials in bundle",
    diagnosticsNoServerSecretsBody: "Neither iOS nor Android bundles contain Cloudflare D1, R2, JWT, or FCM/APNs server secrets.",
    diagnosticsSoundAssetTitle: "Approved notification sound (MOB-041)",
    diagnosticsSoundAssetVerified: "Bundled locally with verified SHA-256",
  },
}

export function isRtlLocale(locale: AppLocale): boolean {
  return locale === "ar"
}
