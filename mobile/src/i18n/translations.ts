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
  },
}

export function isRtlLocale(locale: AppLocale): boolean {
  return locale === "ar"
}
