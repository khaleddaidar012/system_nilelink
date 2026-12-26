/**
 * MOB-004 — Local Onboarding & Deferred Destination Persistence.
 *
 * Persists whether the user finished or skipped onboarding so slides never
 * reappear on subsequent app launches, plus optional deferred deep-link intent.
 */

import AsyncStorage from "@react-native-async-storage/async-storage"

const ONBOARDING_COMPLETED_KEY = "nilelink.mob004.onboarding_completed.v1"
const PENDING_DEEP_LINK_KEY = "nilelink.mob004.pending_deep_link.v1"

export async function loadOnboardingCompleted(): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(ONBOARDING_COMPLETED_KEY)
    return raw === "true"
  } catch {
    return false
  }
}

export async function saveOnboardingCompleted(completed: boolean): Promise<void> {
  try {
    await AsyncStorage.setItem(ONBOARDING_COMPLETED_KEY, completed ? "true" : "false")
  } catch {
    // Non-fatal storage error
  }
}

export async function loadPendingDeepLink(): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem(PENDING_DEEP_LINK_KEY)
    return raw && raw.trim() ? raw.trim() : null
  } catch {
    return null
  }
}

export async function savePendingDeepLink(url: string | null): Promise<void> {
  try {
    if (!url || !url.trim()) {
      await AsyncStorage.removeItem(PENDING_DEEP_LINK_KEY)
    } else {
      await AsyncStorage.setItem(PENDING_DEEP_LINK_KEY, url.trim())
    }
  } catch {
    // Non-fatal storage error
  }
}
