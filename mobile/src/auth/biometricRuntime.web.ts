/**
 * MOB-006 — Isolated Local Browser Preview Biometric Runtime.
 *
 * Web browsers do not expose iOS Face ID or Android BiometricPrompt.
 * Exposes simulated Face ID capability strictly inside localhost browser preview
 * so designers and reviewers can inspect the Face ID prompt sheet and test
 * enable, skip, failure, server-revocation, and account-switch behaviors safely.
 */

import type {
  BiometricCapabilityInfo,
  BiometricChallengeResult,
} from "./biometricUnlockCore"

export async function detectBiometricCapability(): Promise<BiometricCapabilityInfo> {
  return {
    available: true,
    enrolled: true,
    hardwareType: "face_id",
  }
}

export async function promptNativeBiometricAuth(_options: {
  promptMessage: string
  cancelLabel: string
  fallbackLabel: string
}): Promise<BiometricChallengeResult> {
  return { success: true }
}
