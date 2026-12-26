/**
 * MOB-015 — Notifications Permission Primer (Sheet & Standalone Screen)
 * (100% Pixel-Faithful to Official Figma `Permission · Notifications (primer)` `4:54881..55067`).
 *
 * Strict MOB-015 compliance:
 * - Presented BEFORE invoking the real native OS permission dialog (`requestPermissionsAsync`).
 * - NEVER fakes or imitates the native iOS/Android system permission alert.
 * - Includes "Later / لاحقًا" dismissal that never blocks login or reading in-app notifications.
 * - When OS permission is `denied`, replaces the request button with a direct shortcut
 *   to OS Device Settings (`openDeviceNotificationSettings`) + "Continue without notifications".
 * - Full Arabic RTL / English LTR and Light / Dark support using NileLink tokens.
 */

import React from "react"
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"
import { FigmaActionButton } from "../navigation/StickyActionBar"
import { AppIcon, type AppIconName } from "../ui/AppIcon"
import { AppText } from "../ui/AppText"
import { StateBanner } from "../ui/StateBanner"
import { isRtlLocale, type AppLocale } from "../../i18n/translations"
import type { PushPermissionState } from "../../notifications/pushRegistrationCore"
import {
  getPalette,
  LAYOUT,
  RADIUS,
  type ResolvedTheme,
  type ThemeMode,
} from "../../theme/tokens"

export interface NotificationPermissionPrimerProps {
  /** When `presentation="sheet"`, renders as a bottom-sheet Modal over the active workspace. */
  presentation?: "sheet" | "screen"
  visible: boolean
  permissionState: PushPermissionState
  busy?: boolean
  statusMessage?: string | null
  errorMessage?: string | null
  locale: AppLocale
  themeMode?: ThemeMode
  resolvedTheme: ResolvedTheme
  onChangeLocale?: (locale: AppLocale) => void
  onChangeThemeMode?: (mode: ThemeMode) => void
  /** Invokes REAL native OS permission dialog (or reports native-only notice on web). */
  onAllowNotifications: () => void
  /** Opens real native OS notification settings (`Linking.openSettings()` / `app-settings:`). */
  onOpenDeviceSettings: () => void
  /** Dismisses primer cleanly (`Later / لاحقًا` or `Continue without notifications`). */
  onContinueLater: () => void
}

interface BenefitRow {
  icon: AppIconName
  titleAr: string
  titleEn: string
  subtitleAr: string
  subtitleEn: string
}

const ALERT_BENEFITS: readonly BenefitRow[] = [
  {
    icon: "ship",
    titleAr: "تحديثات مراحل الشحنة والتخليص",
    titleEn: "Shipment & customs milestones",
    subtitleAr: "تنبيه فوري عند كل مرحلة تنفيذ جديدة من الميناء حتى التسليم.",
    subtitleEn: "Instant updates as each clearance and freight milestone completes.",
  },
  {
    icon: "quotes",
    titleAr: "عروض الأسعار وموعد انتهائها",
    titleEn: "Quotes & expiry reminders",
    subtitleAr: "اعرف فور صدور عرض سعر جديد أو قبل انتهاء صلاحيته.",
    subtitleEn: "Know the moment a new quote arrives or nears expiration.",
  },
  {
    icon: "invoice",
    titleAr: "الفواتير والمستندات والرسائل",
    titleEn: "Invoices, documents & messages",
    subtitleAr: "إشعارات إصدار الفواتير أو طلب استكمال مستندات ورسائل فريق التشغيل.",
    subtitleEn: "Alerts for issued invoices, document requests, and team replies.",
  },
]

export function NotificationPermissionPrimer({
  presentation = "sheet",
  visible,
  permissionState,
  busy = false,
  statusMessage = null,
  errorMessage = null,
  locale,
  themeMode = "dark",
  resolvedTheme,
  onChangeLocale,
  onChangeThemeMode,
  onAllowNotifications,
  onOpenDeviceSettings,
  onContinueLater,
}: NotificationPermissionPrimerProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const isDenied = permissionState === "denied"
  const isGranted = permissionState === "granted"

  const titleText = isGranted
    ? locale === "ar"
      ? "الإشعارات مفعّلة على هذا الجهاز"
      : "Notifications are enabled"
    : isDenied
      ? locale === "ar"
        ? "الإشعارات متوقفة من إعدادات الجهاز"
        : "Notifications are turned off"
      : locale === "ar"
        ? "لا تفوّت تحديثات شحناتك"
        : "Stay updated on every shipment"

  const subtitleText = isGranted
    ? locale === "ar"
      ? "تم ربط جهازك بنجاح لاستقبال تنبيهات نايل لينك بصوت الختم المعتمد دون تكرار."
      : "This device is registered to receive NileLink alerts with the approved Stamp sound."
    : isDenied
      ? locale === "ar"
        ? "يمكنك متابعة استخدام التطبيق وقراءة كل التنبيهات داخليًا، أو تفعيل إشعارات الجهاز من إعدادات النظام في أي وقت."
        : "You can continue reading all alerts inside the app, or re-enable push alerts in your device settings anytime."
      : locale === "ar"
        ? "نرسل فقط التنبيهات التشغيلية المهمة لطلباتك وفواتيرك. يمكنك تعديل الصوت أو إيقاف الإشعارات في أي وقت."
        : "We only send essential operational alerts for your requests and invoices. You can adjust sound or turn them off anytime."

  const contentBody = (
    <View style={styles.contentWrap}>
      {/* Centered Figma Icon Tile + Title + Subtitle */}
      <View style={styles.heroCenter}>
        <View
          style={[
            styles.iconTile,
            {
              backgroundColor: isGranted
                ? palette.positiveSoft
                : isDenied
                  ? palette.warningSoft
                  : palette.accentSoft,
            },
          ]}
        >
          <AppIcon
            name={isGranted ? "check-circle" : isDenied ? "settings" : "bell"}
            size={28}
            color={
              isGranted
                ? palette.positive
                : isDenied
                  ? palette.warning
                  : palette.accent
            }
          />
        </View>

        <AppText
          variant="h1"
          tone="primary"
          locale={locale}
          resolvedTheme={resolvedTheme}
          align="center"
          style={styles.title}
        >
          {titleText}
        </AppText>

        <AppText
          variant="body"
          tone="secondary"
          locale={locale}
          resolvedTheme={resolvedTheme}
          align="center"
          style={styles.subtitle}
        >
          {subtitleText}
        </AppText>
      </View>

      {/* Operational Alert Benefits List (Figma clean card list) */}
      <View
        style={[
          styles.benefitsCard,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        {ALERT_BENEFITS.map((item, idx) => (
          <View
            key={item.icon}
            style={[
              styles.benefitRow,
              {
                flexDirection: rowDirection,
                borderTopColor: palette.border,
                borderTopWidth: idx === 0 ? 0 : StyleSheet.hairlineWidth,
              },
            ]}
          >
            <View style={[styles.benefitIcon, { backgroundColor: palette.accentSoft }]}>
              <AppIcon name={item.icon} size={18} color={palette.accent} />
            </View>
            <View style={styles.flexOne}>
              <AppText
                variant="bodyStrong"
                tone="primary"
                locale={locale}
                resolvedTheme={resolvedTheme}
              >
                {locale === "ar" ? item.titleAr : item.titleEn}
              </AppText>
              <AppText
                variant="caption"
                tone="secondary"
                locale={locale}
                resolvedTheme={resolvedTheme}
              >
                {locale === "ar" ? item.subtitleAr : item.subtitleEn}
              </AppText>
            </View>
          </View>
        ))}
      </View>

      {/* Status / Error / Denied Notice Banners */}
      {isDenied ? (
        <StateBanner
          tone="warning"
          message={
            locale === "ar"
              ? "رفض الإذن لا يمنعك من الدخول أو قراءة كل تنبيهات شركتك من مركز الإشعارات داخل التطبيق."
              : "Keeping notifications off never blocks access or reading your company alerts inside the app."
          }
          locale={locale}
          resolvedTheme={resolvedTheme}
        />
      ) : null}

      {statusMessage ? (
        <StateBanner
          tone="positive"
          message={statusMessage}
          locale={locale}
          resolvedTheme={resolvedTheme}
        />
      ) : null}

      {errorMessage ? (
        <StateBanner
          tone="danger"
          message={errorMessage}
          locale={locale}
          resolvedTheme={resolvedTheme}
        />
      ) : null}

      {Platform.OS === "web" && !isGranted ? (
        <StateBanner
          tone="info"
          message={
            locale === "ar"
              ? "معاينة المتصفح: نافذة إذن النظام الفعلية وربط FCM/APNs يعملان تلقائيًا على تطبيق Android وiOS دون تقليد نافذة النظام."
              : "Browser preview: the real OS permission dialog and FCM/APNs device binding run natively on Android & iOS without mimicking the OS dialog."
          }
          locale={locale}
          resolvedTheme={resolvedTheme}
        />
      ) : null}

      {/* Primary + Secondary CTAs */}
      <View style={styles.actions}>
        {isGranted ? (
          <FigmaActionButton
            label={locale === "ar" ? "متابعة إلى حسابي" : "Continue to workspace"}
            variant="primary"
            icon="check-circle"
            locale={locale}
            resolvedTheme={resolvedTheme}
            onPress={onContinueLater}
          />
        ) : isDenied ? (
          <>
            <FigmaActionButton
              label={locale === "ar" ? "فتح إعدادات الجهاز" : "Open device settings"}
              variant="primary"
              icon="settings"
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={onOpenDeviceSettings}
            />
            <FigmaActionButton
              label={locale === "ar" ? "المتابعة بدون إشعارات" : "Continue without notifications"}
              variant="ghost"
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={onContinueLater}
            />
          </>
        ) : (
          <>
            <FigmaActionButton
              label={
                busy
                  ? locale === "ar"
                    ? "جارٍ طلب الإذن..."
                    : "Requesting permission..."
                  : locale === "ar"
                    ? "السماح بالإشعارات"
                    : "Enable notifications"
              }
              variant="primary"
              icon="bell"
              loading={busy}
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={onAllowNotifications}
            />
            <FigmaActionButton
              label={locale === "ar" ? "لاحقًا" : "Not now"}
              variant="ghost"
              disabled={busy}
              locale={locale}
              resolvedTheme={resolvedTheme}
              onPress={onContinueLater}
            />
          </>
        )}
      </View>
    </View>
  )

  if (presentation === "screen") {
    if (!visible) return null
    return (
      <View style={[styles.screenRoot, { backgroundColor: palette.canvas }]}>
        {/* Top bar with quick AR/EN + Theme toggles for Figma 4-mode review */}
        <View style={[styles.topBar, { flexDirection: rowDirection }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={locale === "ar" ? "إغلاق" : "Close"}
            onPress={onContinueLater}
            style={[
              styles.circleBtn,
              { backgroundColor: palette.card, borderColor: palette.borderStrong },
            ]}
          >
            <AppIcon name="x" size={18} color={palette.textPrimary} />
          </Pressable>

          <View style={[styles.topControls, { flexDirection: rowDirection }]}>
            {onChangeLocale ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => onChangeLocale(locale === "ar" ? "en" : "ar")}
                style={[
                  styles.chipBtn,
                  { backgroundColor: palette.card, borderColor: palette.borderStrong },
                ]}
              >
                <AppIcon name="globe" size={14} color={palette.textSecondary} />
                <AppText variant="caption" tone="primary" locale="en" resolvedTheme={resolvedTheme}>
                  {locale === "ar" ? "EN" : "عربي"}
                </AppText>
              </Pressable>
            ) : null}

            {onChangeThemeMode ? (
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  onChangeThemeMode(resolvedTheme === "dark" ? "light" : "dark")
                }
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
            ) : null}
          </View>
        </View>

        <ScrollView
          contentContainerStyle={styles.screenScroll}
          showsVerticalScrollIndicator={false}
        >
          {contentBody}
        </ScrollView>
      </View>
    )
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onContinueLater}
      statusBarTranslucent
    >
      <View style={styles.modalRoot}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={locale === "ar" ? "إغلاق" : "Close"}
          onPress={onContinueLater}
          style={styles.scrim}
        />

        <SafeAreaView
          edges={["bottom", "left", "right"]}
          style={[styles.sheet, { backgroundColor: palette.card }]}
        >
          <View style={styles.handleWrap}>
            <View style={[styles.handle, { backgroundColor: palette.muted }]} />
          </View>
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.sheetScroll}
          >
            {contentBody}
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
  },
  topBar: {
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 10,
  },
  topControls: {
    alignItems: "center",
    gap: 8,
  },
  circleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  chipBtn: {
    height: 36,
    paddingHorizontal: 12,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  screenScroll: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: 16,
  },
  modalRoot: {
    flex: 1,
    justifyContent: "flex-end",
  },
  scrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(8, 8, 8, 0.50)",
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 12,
    paddingHorizontal: 20,
    paddingBottom: 14,
    maxHeight: "90%",
  },
  handleWrap: {
    alignItems: "center",
    marginBottom: 12,
  },
  handle: {
    width: 40,
    height: 5,
    borderRadius: RADIUS.pill,
  },
  sheetScroll: {
    paddingBottom: 6,
  },
  contentWrap: {
    gap: 18,
  },
  heroCenter: {
    alignItems: "center",
    gap: 10,
    paddingTop: 4,
  },
  iconTile: {
    width: 72,
    height: 72,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontSize: 24,
    lineHeight: 34,
    fontWeight: "600",
  },
  subtitle: {
    maxWidth: 332,
  },
  benefitsCard: {
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    overflow: "hidden",
  },
  benefitRow: {
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  benefitIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  flexOne: {
    flex: 1,
    gap: 2,
  },
  actions: {
    gap: 8,
    paddingTop: 4,
  },
})
