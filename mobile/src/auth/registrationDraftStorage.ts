/**
 * MOB-011 — Registration Draft Persistence Adapter.
 *
 * Strictly stores ONLY non-sensitive company & administrator fields via
 * `serializeSafeRegistrationDraft` — NEVER persists `password` or `confirmPassword`.
 */

import AsyncStorage from "@react-native-async-storage/async-storage"
import {
  deserializeSafeRegistrationDraft,
  serializeSafeRegistrationDraft,
  type RegistrationFormState,
} from "./registrationCore"

const DRAFT_STORAGE_KEY = "nilelink.mobile.registrationDraft.v1"

export async function loadSafeRegistrationDraft(): Promise<RegistrationFormState | null> {
  try {
    const raw = await AsyncStorage.getItem(DRAFT_STORAGE_KEY)
    if (!raw) return null
    return deserializeSafeRegistrationDraft(raw)
  } catch {
    return null
  }
}

export async function saveSafeRegistrationDraft(state: RegistrationFormState): Promise<void> {
  try {
    await AsyncStorage.setItem(DRAFT_STORAGE_KEY, serializeSafeRegistrationDraft(state))
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export async function clearSafeRegistrationDraft(): Promise<void> {
  try {
    await AsyncStorage.removeItem(DRAFT_STORAGE_KEY)
  } catch {
    // Ignore cleanup errors
  }
}
