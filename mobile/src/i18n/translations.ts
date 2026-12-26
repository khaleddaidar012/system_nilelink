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
