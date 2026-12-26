/**
 * MOB-013 — Platform AsyncStorage Adapter for Scoped Offline Cache & Upload Queue.
 */

import AsyncStorage from "@react-native-async-storage/async-storage"
import {
  ResumableUploadQueue,
  ScopedOfflineCache,
  type KeyValueStoreAdapter,
} from "./offlineEngineCore"

export * from "./offlineEngineCore"

const asyncStorageAdapter: KeyValueStoreAdapter = {
  getItem: (key) => AsyncStorage.getItem(key),
  setItem: (key, value) => AsyncStorage.setItem(key, value),
  removeItem: (key) => AsyncStorage.removeItem(key),
}

export const mobileOfflineCache = new ScopedOfflineCache(asyncStorageAdapter)
export const mobileUploadQueue = new ResumableUploadQueue({
  store: asyncStorageAdapter,
})
