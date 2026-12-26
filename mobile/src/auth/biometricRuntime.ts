/**
 * MOB-006 — Native Biometric Runtime (iOS Face ID / Touch ID & Android BiometricPrompt).
 *
 * Uses official `expo-local-authentication` to verify device ownership ONLY.
 * Never reads, stores, or transmits biometric templates or user passwords.
 */

import { Platform } from "react-native"
import * as LocalAuthentication from "expo-local-authentication"
import type {
  BiometricCapabilityInfo,
  BiometricChallengeResult,
  BiometricHardwareType,
} from "./biometricUnlockCore"

export async function detectBiometricCapability(): Promise<BiometricCapabilityInfo> {
  try {
    const [hasHardware, isEnrolled, supportedTypes] = await Promise.all([
      LocalAuthentication.hasHardwareAsync(),
      LocalAuthentication.isEnrolledAsync(),
      LocalAuthentication.supportedAuthenticationTypesAsync(),
    ])

    if (!hasHardware || !isEnrolled || supportedTypes.length === 0) {
      return { available: hasHardware, enrolled: isEnrolled, hardwareType: "none" }
    }

    let hardwareType: BiometricHardwareType = "biometric_prompt"
    if (Platform.OS === "ios") {
      if (supportedTypes.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)) {
        hardwareType = "face_id"
      } else if (supportedTypes.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)) {
        hardwareType = "touch_id"
      }
    } else {
      hardwareType = "biometric_prompt"
    }

    return { available: true, enrolled: true, hardwareType }
  } catch {
    return { available: false, enrolled: false, hardwareType: "none" }
  }
}

export async function promptNativeBiometricAuth(options: {
  promptMessage: string
  cancelLabel: string
  fallbackLabel: string
}): Promise<BiometricChallengeResult> {
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: options.promptMessage,
      cancelLabel: options.cancelLabel,
      fallbackLabel: options.fallbackLabel,
      disableDeviceFallback: false,
    })

    if (result.success) {
      return { success: true }
    }

    const err = (result as { error?: string }).error ?? "failed"
    if (err === "user_cancel" || err === "system_cancel" || err === "app_cancel" || err === "user_fallback") {
      return { success: false, reason: "cancelled" }
    }
    if (err === "lockout") {
      return { success: false, reason: "lockout" }
    }
    if (err === "not_available" || err === "not_enrolled") {
      return { success: false, reason: "unavailable" }
    }
    return { success: false, reason: "failed" }
  } catch {
    return { success: false, reason: "unavailable" }
  }
}
