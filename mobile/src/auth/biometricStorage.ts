/**
 * MOB-006 — AsyncStorage Adapter for Non-Sensitive Biometric Binding Metadata.
 *
 * Stores ONLY `boundUserId`, `maskedEmail`, `role`, `hardwareType`, and `skippedUserIds`.
 * NEVER stores passwords, raw tokens, or biometric templates.
 */

import AsyncStorage from "@react-native-async-storage/async-storage"
import { BiometricSessionManager } from "./biometricUnlockCore"

export * from "./biometricUnlockCore"

export const mobileBiometricManager = new BiometricSessionManager({
  getItem: (key) => AsyncStorage.getItem(key),
  setItem: (key, value) => AsyncStorage.setItem(key, value),
  removeItem: (key) => AsyncStorage.removeItem(key),
})
