/**
 * MOB-026 — Platform AsyncStorage Adapter for Account-Scoped Encrypted Chat Drafts.
 */

import AsyncStorage from "@react-native-async-storage/async-storage"
import { ScopedChatDraftStore } from "./chatCore"
import type { KeyValueStoreAdapter } from "../offline/offlineEngineCore"

export * from "./chatCore"

const asyncStorageAdapter: KeyValueStoreAdapter = {
  getItem: (key) => AsyncStorage.getItem(key),
  setItem: (key, value) => AsyncStorage.setItem(key, value),
  removeItem: (key) => AsyncStorage.removeItem(key),
}

export const mobileChatDraftStore = new ScopedChatDraftStore(asyncStorageAdapter)
