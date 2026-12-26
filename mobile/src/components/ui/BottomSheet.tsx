import React from "react"
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"
import { isRtlLocale, type AppLocale } from "../../i18n/translations"
import { getPalette, LAYOUT, RADIUS, SPACING, type ResolvedTheme } from "../../theme/tokens"
import { AppText } from "./AppText"

export interface BottomSheetProps {
  visible: boolean
  title: string
  subtitle?: string
  locale: AppLocale
  resolvedTheme: ResolvedTheme
  onClose: () => void
  closeLabel?: string
  children: React.ReactNode
  footer?: React.ReactNode
}

export function BottomSheet({
  visible,
  title,
  subtitle,
  locale,
  resolvedTheme,
  onClose,
  closeLabel,
  children,
  footer,
}: BottomSheetProps) {
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={styles.modalRoot}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={closeLabel ?? (rtl ? "إغلاق النافذة" : "Close sheet")}
          onPress={onClose}
          style={[styles.backdrop, { backgroundColor: palette.overlayBackdrop }]}
        />

        <SafeAreaView
          edges={["bottom", "left", "right"]}
          style={[
            styles.sheet,
            {
              backgroundColor: palette.card,
              borderColor: palette.borderStrong,
            },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: palette.muted }]} />

          <View style={[styles.headerRow, { flexDirection: rowDirection }]}>
            <View style={styles.headerText}>
              <AppText variant="h2" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
                {title}
              </AppText>
              {subtitle ? (
                <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
                  {subtitle}
                </AppText>
              ) : null}
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={closeLabel ?? (rtl ? "إغلاق" : "Close")}
              onPress={onClose}
              style={[
                styles.closeButton,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme} align="center">
                ✕
              </AppText>
            </Pressable>
          </View>

          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.bodyContent}
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>

          {footer ? (
            <View style={[styles.footer, { borderTopColor: palette.border }]}>{footer}</View>
          ) : null}
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
    justifyContent: "flex-end",
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
  },
  sheet: {
    maxHeight: "86%",
    borderTopLeftRadius: LAYOUT.sheetTopRadius,
    borderTopRightRadius: LAYOUT.sheetTopRadius,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    paddingTop: SPACING.sm,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: RADIUS.pill,
    alignSelf: "center",
    marginBottom: SPACING.sm,
  },
  headerRow: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.md,
    paddingHorizontal: LAYOUT.screenPadding,
    paddingBottom: SPACING.md,
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  closeButton: {
    width: LAYOUT.minTouchTarget,
    height: LAYOUT.minTouchTarget,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  bodyContent: {
    paddingHorizontal: LAYOUT.screenPadding,
    paddingBottom: SPACING.lg,
    gap: LAYOUT.sectionGap,
  },
  footer: {
    borderTopWidth: 1,
    paddingHorizontal: LAYOUT.screenPadding,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.md,
  },
})
