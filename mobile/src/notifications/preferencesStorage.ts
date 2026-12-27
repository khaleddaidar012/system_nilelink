/**
 * MOB-029 & MOB-041 — Scoped Per-User Preference Persistence (AsyncStorage Adapter).
 *
 * Keeps language, theme mode, and notification sound preferences scoped strictly
 * to the active user account (falling back cleanly to "guest" when unauthenticated).
 */

import AsyncStorage from "@react-native-async-storage/async-storage"
import {
  DEFAULT_SCOPED_PREFERENCES,
  ScopedPreferencesManager,
  type ScopedUserPreferences,
} from "../portal/settingsCore"

export type UserAppPreferences = ScopedUserPreferences
export const DEFAULT_USER_APP_PREFERENCES: UserAppPreferences = DEFAULT_SCOPED_PREFERENCES

const manager = new ScopedPreferencesManager({
  getItem: (key) => AsyncStorage.getItem(key),
  setItem: (key, value) => AsyncStorage.setItem(key, value),
  removeItem: (key) => AsyncStorage.removeItem(key),
})

export async function loadUserPreferences(userId = "guest"): Promise<UserAppPreferences> {
  return manager.load(userId)
}

export async function saveUserPreferences(
  prefs: UserAppPreferences,
  userId = "guest",
): Promise<void> {
  return manager.save(prefs, userId)
}
