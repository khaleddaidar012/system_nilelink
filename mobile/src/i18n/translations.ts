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
