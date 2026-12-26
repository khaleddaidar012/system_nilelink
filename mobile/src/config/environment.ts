/**
 * MOB-001 — Mobile Runtime Environment Resolver (Expo Constants + React Native Platform).
 */

import Constants from "expo-constants"
import { Platform } from "react-native"
import {
  buildRuntimeEnvironmentSnapshot,
  type MobileRuntimeEnvironment,
  type RawExpoConfigLike,
} from "./environmentCore"

export * from "./environmentCore"

export function resolveRuntimeEnvironment(
  overrides?: Partial<{
    expoConfig: RawExpoConfigLike | null
    platformOs: string
  }>,
): MobileRuntimeEnvironment {
  const cfg = (overrides?.expoConfig ?? Constants.expoConfig) as RawExpoConfigLike | null | undefined
  const platform = overrides?.platformOs ?? Platform.OS
  return buildRuntimeEnvironmentSnapshot(cfg, platform)
}
