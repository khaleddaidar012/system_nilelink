/**
 * MOB-024 — Camera Permission Primer Screen
 * (Matched to Official Figma `Permission · Camera (primer)` `4:63726..63888`).
 *
 * Guarantees:
 * - Explains WHY NileLink requests camera access before triggering the OS dialog.
 * - NEVER repeats the permission dialog once granted or permanently dismissed.
 * - Permanent denial gracefully offers Device Settings + Alternative File Picker
 *   without ever closing or crashing the app (MOB-024 AC #1).
 * - Unavailable camera gracefully routes to Alternative File Picker (PDF / Image <= 10 MiB).
 */

import React, { useEffect, useState } from "react"
import { AppState, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native"
import { FigmaActionButton } from "../components/navigation/StickyActionBar"
import { StateBanner } from "../components/ui"
import { AppIcon } from "../components/ui/AppIcon"
import { AppText } from "../components/ui/AppText"
import {
  getDocumentCategoryLabel,
  type DocumentUploadContext,
} from "../portal/documentsCore"
import {
  resolveCameraPrimerFlow,
  type CameraPermissionState,
  type ScannedDocumentCandidate,
  DEFAULT_DOCUMENT_QUAD,
} from "../scanner/documentScannerCore"
import {
  checkCameraPermission,
  openDeviceCameraSettings,
  pickAlternativeDocumentFile,
  requestCameraPermission,
} from "../scanner/cameraRuntime"
import { isRtlLocale, type AppLocale } from "../i18n/translations"
import { getPalette, LAYOUT, RADIUS, type ResolvedTheme, type ThemeMode } from "../theme/tokens"

export interface CameraPermissionPrimerScreenProps {
  uploadContext: DocumentUploadContext | null
  initialPermissionState?: CameraPermissionState
  hasPromptedBefore?: boolean
  locale: AppLocale
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale: (locale: AppLocale) => void
  onChangeThemeMode: (mode: ThemeMode) => void
  onBack: () => void
  onCameraGrantedOpenScanner: () => void
  onAlternativeFileSelected: (candidate: ScannedDocumentCandidate) => void
}

export function CameraPermissionPrimerScreen({
  uploadContext,
  initialPermissionState = "undetermined",
  hasPromptedBefore = false,
  locale,
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onBack,
  onCameraGrantedOpenScanner,
  onAlternativeFileSelected,
}: CameraPermissionPrimerScreenProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"

  const [permission, setPermission] = useState<CameraPermissionState>(initialPermissionState)
  const [prompted, setPrompted] = useState(hasPromptedBefore)
  const [busy, setBusy] = useState(false)
  const [banner, setBanner] = useState<{
    tone: "info" | "warning" | "danger" | "positive"
    message: string
  } | null>(null)

  useEffect(() => {
    setPermission(initialPermissionState)
    setPrompted(hasPromptedBefore)
  }, [hasPromptedBefore, initialPermissionState])

  // Re-check OS camera permission automatically when returning from Device Settings
  useEffect(() => {
    if (Platform.OS === "web") return
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") {
        void checkCameraPermission().then((nextPerm) => {
          setPermission(nextPerm)
          if (nextPerm === "granted") {
            onCameraGrantedOpenScanner()
          }
        })
      }
    })
    return () => sub.remove()
  }, [onCameraGrantedOpenScanner])

  const decision = resolveCameraPrimerFlow({
    permission,
    hasPromptedBefore: prompted,
  })

  const handleRequestCamera = async () => {
    if (busy) return
    setBusy(true)
    setBanner(null)
    try {
      if (Platform.OS === "web") {
        setPrompted(true)
        setPermission("granted")
        onCameraGrantedOpenScanner()
        return
      }
      const next = await requestCameraPermission()
      setPrompted(true)
      setPermission(next)
      if (next === "granted") {
        onCameraGrantedOpenScanner()
      } else if (next === "unavailable") {
        setBanner({
          tone: "warning",
          message:
            locale === "ar"
              ? "الكاميرا غير متوفرة على هذا الجهاز — يمكنك اختيار ملف PDF أو صورة مباشرة."
              : "Camera is unavailable on this device — you can pick a PDF or image directly.",
        })
      } else {
        setBanner({
          tone: "warning",
          message:
            locale === "ar"
              ? "تم رفض إذن الكاميرا — يمكنك فتح الإعدادات لتفعيله أو اختيار ملف من جهازك بدون إغلاق التطبيق."
              : "Camera permission was denied — open settings to enable it or choose a file without leaving the app.",
        })
      }
    } finally {
      setBusy(false)
    }
  }

  const handleOpenSettings = async () => {
    if (Platform.OS === "web") {
      setBanner({
        tone: "info",
        message:
          locale === "ar"
            ? "في التطبيق المثبّت يفتح هذا الزر إعدادات الكاميرا مباشرة؛ يمكنك الآن اختبار اختيار ملف بديل."
            : "On a mobile device this opens OS Camera Settings directly; you can test picking an alternative file below.",
      })
      return
    }
    await openDeviceCameraSettings()
  }

  const handlePickFile = async () => {
    setBanner(null)
    const result = await pickAlternativeDocumentFile()
    if (result.status === "cancelled") return
    if (result.status === "invalid") {
      setBanner({
        tone: "danger",
        message:
          result.reason === "too_large"
            ? locale === "ar"
              ? "حجم الملف أكبر من الحد المسموح (10 ميجابايت)."
              : "File exceeds the 10 MiB maximum limit."
            : result.reason === "empty"
              ? locale === "ar"
                ? "الملف المختار فارغ ولا يمكن رفعه."
                : "Selected file is empty."
              : locale === "ar"
                ? "صيغة الملف غير مدعومة. الصيغ المقبولة: PDF, JPEG, PNG, WebP."
                : "Unsupported file format. Accepted: PDF, JPEG, PNG, WebP.",
      })
      return
    }
    onAlternativeFileSelected({
      captureId: `file_${Date.now()}`,
      tempUri: result.file.tempUri,
      fileName: result.file.fileName,
      mimeType: result.file.mimeType,
      sizeBytes: result.file.sizeBytes,
      rotation: 0,
      enhancement: "color",
      quad: DEFAULT_DOCUMENT_QUAD,
      source: "file_picker",
      uploadStarted: false,
    })
  }

  const contextLabel = uploadContext
    ? uploadContext.scope === "request"
      ? locale === "ar"
        ? `مستند للطلب ${uploadContext.requestTrackingNumber ?? uploadContext.entityId ?? ""} · ${getDocumentCategoryLabel(uploadContext.category, locale)}`
        : `Request ${uploadContext.requestTrackingNumber ?? uploadContext.entityId ?? ""} · ${getDocumentCategoryLabel(uploadContext.category, locale)}`
      : locale === "ar"
        ? `مستند الشركة · ${getDocumentCategoryLabel(uploadContext.category, locale)}`
        : `Company document · ${getDocumentCategoryLabel(uploadContext.category, locale)}`
    : null

  const features = [
    {
      icon: "camera" as const,
      ar: "كشف تلقائي لحواف المستند وتعديل الميل قبل الرفع",
      en: "Automatic document edge detection & skew straightening",
    },
    {
      icon: "shield-check" as const,
      ar: "ضغط ذكي حتى 10 ميجابايت (PDF أو JPEG) مع الحفاظ على وضوح النص",
      en: "Smart compression up to 10 MiB (PDF or JPEG) keeping text crisp",
    },
    {
      icon: "legal-documents" as const,
      ar: "معالجة مؤقتة على الجهاز فقط — لا يبدأ الرفع إلا بعد تأكيدك",
      en: "Temporary on-device processing — nothing uploads until you confirm",
    },
  ]

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      {/* Header */}
      <View
        style={[
          styles.headerBar,
          { flexDirection: rowDirection, borderBottomColor: palette.border },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={locale === "ar" ? "رجوع" : "Back"}
          onPress={onBack}
          style={[
            styles.circleBtn,
            { backgroundColor: palette.card, borderColor: palette.borderStrong },
          ]}
        >
          <AppIcon name={rtl ? "arrow-right" : "arrow-left"} size={18} color={palette.textPrimary} />
        </Pressable>

        <View style={styles.flexOne}>
          <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
            {locale === "ar" ? "مسح المستند بالكاميرا" : "Scan document"}
          </AppText>
        </View>

        <View style={[styles.headerControls, { flexDirection: rowDirection }]}>
          <Pressable
            accessibilityRole="button"
            onPress={() => onChangeLocale(locale === "ar" ? "en" : "ar")}
            style={[
              styles.langChip,
              { backgroundColor: palette.card, borderColor: palette.borderStrong },
            ]}
          >
            <AppText variant="caption" tone="primary" locale="en" resolvedTheme={resolvedTheme}>
              {locale === "ar" ? "EN" : "عربي"}
            </AppText>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => onChangeThemeMode(resolvedTheme === "dark" ? "light" : "dark")}
            style={[
              styles.circleBtn,
              { backgroundColor: palette.card, borderColor: palette.borderStrong },
            ]}
          >
            <AppIcon
              name={resolvedTheme === "dark" ? "sun" : "moon"}
              size={16}
              color={palette.textPrimary}
            />
          </Pressable>
        </View>
      </View>

      <ScrollView
        style={styles.root}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {contextLabel ? (
          <View style={[styles.contextPill, { backgroundColor: palette.accentSoft }]}>
            <AppText variant="caption" tone="accent" locale={locale} resolvedTheme={resolvedTheme} align="center">
              {contextLabel}
            </AppText>
          </View>
        ) : null}

        {/* Hero Icon & Primer Copy */}
        <View style={styles.heroCenter}>
          <View
            style={[
              styles.heroTile,
              {
                backgroundColor:
                  decision.nextAction === "open_settings_or_file"
                    ? palette.warningSoft
                    : palette.accentSoft,
              },
            ]}
          >
            <AppIcon
              name="camera"
              size={34}
              color={
                decision.nextAction === "open_settings_or_file"
                  ? palette.warning
                  : palette.accent
              }
            />
          </View>

          <AppText variant="h1" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align="center">
            {decision.nextAction === "open_settings_or_file"
              ? locale === "ar"
                ? "إذن الكاميرا متوقف في الإعدادات"
                : "Camera access is disabled"
              : decision.nextAction === "file_only_fallback"
                ? locale === "ar"
                  ? "الكاميرا غير متوفرة حاليًا"
                  : "Camera unavailable"
                : locale === "ar"
                  ? "اسمح بالكاميرا لمسح مستنداتك بوضوح"
                  : "Allow camera to scan documents clearly"}
          </AppText>

          <AppText variant="body" tone="secondary" locale={locale} resolvedTheme={resolvedTheme} align="center">
            {decision.nextAction === "open_settings_or_file"
              ? locale === "ar"
                ? "يمكنك تفعيل الكاميرا من إعدادات الجهاز للمسح الفوري، أو اختيار ملف PDF أو صورة من جهازك مباشرة دون إغلاق التطبيق."
                : "Enable camera access in device settings for instant scanning, or pick a PDF/image file directly without leaving the app."
              : decision.nextAction === "file_only_fallback"
                ? locale === "ar"
                  ? "لا تتوفر كاميرا نشطة على هذا الجهاز. يمكنك اختيار ملف PDF أو صورة (حتى 10 ميجابايت) وسنجهزه للمراجعة."
                  : "No active camera was found on this device. Choose an existing PDF or image (up to 10 MiB) to proceed to review."
                : locale === "ar"
                  ? "نستخدم الكاميرا فقط لتصوير الوثائق الجمركية والتجارية وتعديل حوافها لتصل لفريق المراجعة واضحة ومقروءة."
                  : "NileLink uses the camera only to scan shipping and customs documents with crisp edges before you review and upload."}
          </AppText>
        </View>

        {banner ? (
          <StateBanner
            tone={banner.tone}
            message={banner.message}
            locale={locale}
            resolvedTheme={resolvedTheme}
          />
        ) : null}

        {/* Benefits Card */}
        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
          {features.map((item, idx) => (
            <View
              key={idx}
              style={[
                styles.featureRow,
                {
                  flexDirection: rowDirection,
                  borderTopColor: palette.border,
                  borderTopWidth: idx === 0 ? 0 : StyleSheet.hairlineWidth,
                },
              ]}
            >
              <View style={[styles.featureIcon, { backgroundColor: palette.accentSoft }]}>
                <AppIcon name={item.icon} size={17} color={palette.accent} />
              </View>
              <AppText variant="caption" tone="primary" locale={locale} resolvedTheme={resolvedTheme} style={styles.flexOne}>
                {locale === "ar" ? item.ar : item.en}
              </AppText>
            </View>
          ))}
        </View>
      </ScrollView>

      {/* Bottom Action Stack */}
      <View style={[styles.footerBar, { backgroundColor: palette.surface, borderTopColor: palette.border }]}>
        {decision.canRequestOsPermission ? (
          <FigmaActionButton
            label={
              busy
                ? locale === "ar"
                  ? "جارٍ طلب إذن الكاميرا..."
                  : "Requesting camera access..."
                : locale === "ar"
                  ? "السماح بالكاميرا وبدء المسح"
                  : "Allow camera & start scan"
            }
            variant="primary"
            icon="camera"
            loading={busy}
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => void handleRequestCamera()}
          />
        ) : null}

        {decision.showOpenSettings ? (
          <FigmaActionButton
            label={locale === "ar" ? "فتح إعدادات الجهاز" : "Open device settings"}
            variant="primary"
            icon="settings"
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={() => void handleOpenSettings()}
          />
        ) : null}

        <FigmaActionButton
          label={locale === "ar" ? "اختيار ملف من الجهاز (PDF / صورة)" : "Choose file from device (PDF / Image)"}
          variant={decision.nextAction === "file_only_fallback" ? "primary" : "secondary"}
          icon="legal-documents"
          locale={locale}
          resolvedTheme={resolvedTheme}
          onPress={() => void handlePickFile()}
        />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  headerBar: {
    alignItems: "center",
    gap: 12,
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerControls: { alignItems: "center", gap: 8 },
  langChip: {
    height: 34,
    paddingHorizontal: 10,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  circleBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  scrollContent: {
    padding: LAYOUT.screenPadding,
    gap: 18,
    paddingBottom: 24,
  },
  contextPill: {
    alignSelf: "center",
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
  },
  heroCenter: {
    alignItems: "center",
    gap: 10,
    paddingTop: 10,
  },
  heroTile: {
    width: 76,
    height: 76,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  card: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  featureRow: {
    alignItems: "center",
    gap: 12,
    paddingTop: 10,
  },
  featureIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  footerBar: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 12,
    gap: 10,
  },
  flexOne: { flex: 1 },
})
