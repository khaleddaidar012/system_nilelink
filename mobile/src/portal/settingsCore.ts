/**
 * MOB-029 — Scoped Display Preferences, Theme Resolution, RTL/Latin Formatting,
 * Context-Preserving Locale Switching & OS Notification Permission Re-check Core.
 *
 * Pure TypeScript domain module (zero React Native dependency -> fast deterministic tests):
 * - Defaults to `themeMode: "system"` and guarantees OS theme changes ONLY affect
 *   the resolved theme while `themeMode === "system"` (never overrides explicit Light/Dark).
 * - Persists display preferences (`locale`, `themeMode`, `sound`) locally strictly scoped
 *   per `userId` (isolated between Account A, Account B, and Guest — never assumes web sync).
 * - Separates display language from commercial/business data: switching AR <-> EN while
 *   viewing an invoice preserves its exact `id`, `amount`, `currency`, and route context!
 * - Detects returning from Device Settings (`background`/`inactive` -> `active`) to
 *   trigger a real OS notification permission re-check.
 */

import type { AppLocale } from "../i18n/translations"
import { isRtlLocale } from "../i18n/translations"
import type { KeyValueStoreAdapter } from "../offline/offlineEngineCore"
import {
  DEFAULT_SOUND_PREFERENCES,
  type NotificationSoundPreferences,
  type SoundChoice,
} from "../notifications/soundConfig"
import { formatCurrencyAmount } from "../theme/formatting"
import type { ResolvedTheme, ThemeMode } from "../theme/tokens"

export interface ScopedUserPreferences {
  locale: AppLocale
  themeMode: ThemeMode
  sound: NotificationSoundPreferences
}

export const DEFAULT_SCOPED_PREFERENCES: ScopedUserPreferences = {
  locale: "ar",
  themeMode: "system",
  sound: DEFAULT_SOUND_PREFERENCES,
}

export type SystemColorScheme = "light" | "dark" | null | undefined

/**
 * Resolves the active UI theme (`light` | `dark`) from user preference & OS scheme.
 * MOB-029 AC #2: OS system theme changes affect the app ONLY when `themeMode === "system"`.
 */
export function resolveEffectiveTheme(
  themeMode: ThemeMode,
  systemScheme: SystemColorScheme,
): ResolvedTheme {
  if (themeMode === "light") return "light"
  if (themeMode === "dark") return "dark"
  return systemScheme === "dark" ? "dark" : "light"
}

/**
 * Determines whether returning to active foreground should re-check OS notification permission
 * (e.g. after the user tapped "Open Device Settings" and returned to NileLink).
 */
export function shouldRecheckNotificationPermissionOnResume(
  previousAppState: string,
  nextAppState: string,
): boolean {
  return (
    (previousAppState === "background" || previousAppState === "inactive") &&
    nextAppState === "active"
  )
}

/**
 * Context-preserving display locale helper (MOB-029 AC #1):
 * Switching UI language (`ar` <-> `en`) while viewing a business entity (such as an invoice)
 * NEVER alters the entity's route, ID, numeric amount, or currency, and always formats
 * figures with Latin numerals (`0-9`).
 */
export function switchLocalePreservingEntityContext<
  TEntity extends { id: string; amount: number; currency: string },
>(params: {
  currentRoute: string
  entity: TEntity
  nextLocale: AppLocale
}): {
  route: string
  locale: AppLocale
  isRtl: boolean
  entity: TEntity
  formattedAmount: string
} {
  return {
    route: params.currentRoute,
    locale: params.nextLocale,
    isRtl: isRtlLocale(params.nextLocale),
    entity: { ...params.entity },
    formattedAmount: formatCurrencyAmount(
      params.entity.amount,
      params.entity.currency,
      params.nextLocale,
    ),
  }
}

function prefKey(userId: string): string {
  const scope = userId.trim() || "guest"
  return `nilelink.prefs.v1.${scope}`
}

function isValidSoundChoice(value: unknown): value is SoundChoice {
  return value === "nilelink_stamp" || value === "system_default" || value === "silent"
}

/**
 * Pure per-user scoped preferences store (backed by AsyncStorage on device,
 * InMemoryKeyValueStore in Node tests). Strictly local-only; never assumes web sync.
 */
export class ScopedPreferencesManager {
  private readonly store: KeyValueStoreAdapter

  constructor(store: KeyValueStoreAdapter) {
    this.store = store
  }

  async load(userId = "guest"): Promise<ScopedUserPreferences> {
    try {
      const raw = await this.store.getItem(prefKey(userId))
      if (!raw) return DEFAULT_SCOPED_PREFERENCES
      const parsed = JSON.parse(raw) as Partial<ScopedUserPreferences>
      return {
        locale: parsed.locale === "en" ? "en" : "ar",
        themeMode:
          parsed.themeMode === "light" ||
          parsed.themeMode === "dark" ||
          parsed.themeMode === "system"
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
      return DEFAULT_SCOPED_PREFERENCES
    }
  }

  async save(prefs: ScopedUserPreferences, userId = "guest"): Promise<void> {
    await this.store.setItem(prefKey(userId), JSON.stringify(prefs))
  }
}
