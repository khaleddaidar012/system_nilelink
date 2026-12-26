/**
 * MOB-015 — AsyncStorage Persistence & Installation Device ID for Push Registration.
 */

import AsyncStorage from "@react-native-async-storage/async-storage"
import {
  getNativePushToken,
  readOsNotificationPermission,
  requestOsNotificationPermission,
} from "./expoNotificationsRuntime"
import {
  PushDeviceRegistrationManager,
  type PushDeviceApiAdapter,
  type PushKeyValueStore,
} from "./pushRegistrationCore"

const DEVICE_ID_STORAGE_KEY = "nl-device-id"

const asyncStorageAdapter: PushKeyValueStore = {
  getItem: (key) => AsyncStorage.getItem(key),
  setItem: (key, value) => AsyncStorage.setItem(key, value),
  removeItem: (key) => AsyncStorage.removeItem(key),
}

export async function getOrCreateInstallationDeviceId(): Promise<string> {
  const existing = await AsyncStorage.getItem(DEVICE_ID_STORAGE_KEY)
  if (existing && existing.trim().length >= 4) {
    return existing.trim()
  }
  const generated = `nl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  await AsyncStorage.setItem(DEVICE_ID_STORAGE_KEY, generated)
  return generated
}

export function createMobilePushRegistrationManager(
  api: PushDeviceApiAdapter,
): PushDeviceRegistrationManager {
  return new PushDeviceRegistrationManager({
    store: asyncStorageAdapter,
    api,
    runtime: {
      getOrCreateDeviceId: getOrCreateInstallationDeviceId,
      readPermission: readOsNotificationPermission,
      requestPermission: requestOsNotificationPermission,
      getNativePushToken,
    },
  })
}
