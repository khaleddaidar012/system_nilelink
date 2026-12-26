import React from "react"
import {
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native"
import { getPalette, LAYOUT, SPACING, type ResolvedTheme } from "../../theme/tokens"

export interface ScreenContainerProps {
  resolvedTheme: ResolvedTheme
  scrollable?: boolean
  refreshing?: boolean
  onRefresh?: () => void
  header?: React.ReactNode
  footer?: React.ReactNode
  children: React.ReactNode
  contentStyle?: StyleProp<ViewStyle>
}

export function ScreenContainer({
  resolvedTheme,
  scrollable = true,
  refreshing = false,
  onRefresh,
  header,
  footer,
  children,
  contentStyle,
}: ScreenContainerProps) {
  const palette = getPalette(resolvedTheme)

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      style={[styles.root, { backgroundColor: palette.canvas }]}
    >
      {header}
      {scrollable ? (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.scrollContent, contentStyle]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            onRefresh ? (
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={palette.accent}
                colors={[palette.accent]}
                progressBackgroundColor={palette.card}
              />
            ) : undefined
          }
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.staticContent, contentStyle]}>{children}</View>
      )}
      {footer ? (
        <View
          style={[
            styles.footer,
            {
              backgroundColor: palette.canvas,
              borderTopColor: palette.border,
            },
          ]}
        >
          {footer}
        </View>
      ) : null}
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: LAYOUT.screenPadding,
    paddingTop: LAYOUT.screenPadding,
    paddingBottom: SPACING.xxl + 16,
    gap: LAYOUT.sectionGap,
  },
  staticContent: {
    flex: 1,
    paddingHorizontal: LAYOUT.screenPadding,
    paddingTop: LAYOUT.screenPadding,
    gap: LAYOUT.sectionGap,
  },
  footer: {
    borderTopWidth: 1,
    paddingHorizontal: LAYOUT.screenPadding,
    paddingVertical: SPACING.md,
  },
})
