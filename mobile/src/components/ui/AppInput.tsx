import React, { useState } from "react"
import {
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type StyleProp,
  type ViewStyle,
} from "react-native"
import { isRtlLocale, type AppLocale } from "../../i18n/translations"
import { enforceLatinNumerals } from "../../theme/formatting"
import { getPalette, LAYOUT, SPACING, type ResolvedTheme } from "../../theme/tokens"
import { AppText } from "./AppText"

export interface AppInputProps {
  label: string
  value: string
  onChangeText: (text: string) => void
  locale: AppLocale
  resolvedTheme: ResolvedTheme
  placeholder?: string
  helperText?: string
  errorText?: string
  secureTextEntry?: boolean
  keyboardType?: KeyboardTypeOptions
  autoCapitalize?: "none" | "sentences" | "words" | "characters"
  editable?: boolean
  multiline?: boolean
  numberOfLines?: number
  latinDigitsOnly?: boolean
  trailingActionLabel?: string
  onTrailingActionPress?: () => void
  style?: StyleProp<ViewStyle>
}

export function AppInput({
  label,
  value,
  onChangeText,
  locale,
  resolvedTheme,
  placeholder,
  helperText,
  errorText,
  secureTextEntry = false,
  keyboardType = "default",
  autoCapitalize = "none",
  editable = true,
  multiline = false,
  numberOfLines = 3,
  latinDigitsOnly = false,
  trailingActionLabel,
  onTrailingActionPress,
  style,
}: AppInputProps) {
  const [focused, setFocused] = useState(false)
  const palette = getPalette(resolvedTheme)
  const rtl = isRtlLocale(locale)
  const rowDirection = rtl ? "row-reverse" : "row"
  const textAlign = rtl ? "right" : "left"

  const borderColor = errorText
    ? palette.danger
    : focused
      ? palette.accent
      : palette.borderStrong

  const handleChange = (next: string) => {
    onChangeText(latinDigitsOnly ? enforceLatinNumerals(next) : next)
  }

  return (
    <View style={[styles.container, style]}>
      <AppText variant="bodyStrong" tone="primary" locale={locale} resolvedTheme={resolvedTheme}>
        {label}
      </AppText>

      <View
        style={[
          styles.inputFrame,
          {
            flexDirection: rowDirection,
            backgroundColor: editable ? palette.card : palette.subtle,
            borderColor,
          },
        ]}
      >
        <TextInput
          accessibilityLabel={label}
          value={value}
          onChangeText={handleChange}
          placeholder={placeholder}
          placeholderTextColor={palette.textTertiary}
          secureTextEntry={secureTextEntry}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          autoCorrect={false}
          editable={editable}
          multiline={multiline}
          numberOfLines={multiline ? numberOfLines : 1}
          textAlignVertical={multiline ? "top" : "center"}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[
            styles.input,
            multiline && styles.multilineInput,
            {
              color: editable ? palette.textPrimary : palette.textDisabled,
              textAlign,
            },
          ]}
        />

        {trailingActionLabel && onTrailingActionPress && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={trailingActionLabel}
            onPress={onTrailingActionPress}
            style={styles.trailingButton}
          >
            <AppText variant="label" tone="accent" locale={locale} resolvedTheme={resolvedTheme}>
              {trailingActionLabel}
            </AppText>
          </Pressable>
        )}
      </View>

      {errorText ? (
        <AppText
          variant="caption"
          tone="danger"
          locale={locale}
          resolvedTheme={resolvedTheme}
          accessibilityRole="alert"
        >
          {errorText}
        </AppText>
      ) : helperText ? (
        <AppText variant="caption" tone="secondary" locale={locale} resolvedTheme={resolvedTheme}>
          {helperText}
        </AppText>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    gap: 6,
  },
  inputFrame: {
    minHeight: LAYOUT.inputHeight,
    borderRadius: LAYOUT.inputRadius,
    borderWidth: 1.25,
    paddingHorizontal: SPACING.md,
    alignItems: "center",
    gap: SPACING.sm,
  },
  input: {
    flex: 1,
    minHeight: LAYOUT.minTouchTarget,
    fontSize: 14,
    paddingVertical: SPACING.sm,
  },
  multilineInput: {
    minHeight: 88,
  },
  trailingButton: {
    minHeight: LAYOUT.minTouchTarget,
    minWidth: LAYOUT.minTouchTarget,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: SPACING.xs,
  },
})
