/**
 * MOB-029 & MOB-041 — Scoped Per-User Preference Persistence.
 *
 * Keeps language, theme mode, and notification sound preferences scoped to the
 * active user account (falling back cleanly to "guest" when unauthenticated).
 */

import AsyncStorage from "@react-native-async-storage/async-storage"
import {
  DEFAULT_SOUND_PREFERENCES,
  type NotificationSoundPreferences,
  type SoundChoice,
} from "./soundConfig"
import type { AppLocale } from "../i18n/translations"
import type { ThemeMode } from "../theme/tokens"

export interface UserAppPreferences {
  locale: AppLocale
  themeMode: ThemeMode
  sound: NotificationSoundPreferences
}

export const DEFAULT_USER_APP_PREFERENCES: UserAppPreferences = {
  locale: "ar",
  themeMode: "system",
  sound: DEFAULT_SOUND_PREFERENCES,
}

function storageKey(userId: string): string {
  return `nilelink.prefs.v1.${userId || "guest"}`
}

function isValidSoundChoice(value: unknown): value is SoundChoice {
  return value === "nilelink_stamp" || value === "system_default" || value === "silent"
}

export async function loadUserPreferences(userId = "guest"): Promise<UserAppPreferences> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(userId))
    if (!raw) return DEFAULT_USER_APP_PREFERENCES
    const parsed = JSON.parse(raw) as Partial<UserAppPreferences>
    return {
      locale: parsed.locale === "en" ? "en" : "ar",
      themeMode:
        parsed.themeMode === "light" || parsed.themeMode === "dark" || parsed.themeMode === "system"
          ? parsed.themeMode
          : "system",
      sound: {
        soundEnabled:
          typeof parsed.sound?.soundEnabled === "boolean"
            ? parsed.sound.soundEnabled
            : DEFAULT_SOUND_PREFERENCES.soundEnabled,
        soundChoice: isValidSoundChoice(parsed.sound?.soundChoice)
          ? parsed.sound.soundChoice
          : DEFAULT_SOUND_PREFERENCES.soundChoice,
        channelSchemaVersion:
          typeof parsed.sound?.channelSchemaVersion === "number"
            ? parsed.sound.channelSchemaVersion
            : DEFAULT_SOUND_PREFERENCES.channelSchemaVersion,
        updatedAt:
          typeof parsed.sound?.updatedAt === "string"
            ? parsed.sound.updatedAt
            : DEFAULT_SOUND_PREFERENCES.updatedAt,
      },
    }
  } catch {
    return DEFAULT_USER_APP_PREFERENCES
  }
}

export async function saveUserPreferences(
  prefs: UserAppPreferences,
  userId = "guest",
): Promise<void> {
  await AsyncStorage.setItem(storageKey(userId), JSON.stringify(prefs))
}
