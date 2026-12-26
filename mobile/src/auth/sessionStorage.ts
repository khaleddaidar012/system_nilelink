/**
 * MOB-005 — Native Session Metadata Storage.
 *
 * Persists only non-sensitive account summary metadata (never passwords, OTPs,
 * or raw tokens; actual session cookies live in platform-protected storage).
 * Always wiped cleanly on logout or account switch.
 */

import AsyncStorage from "@react-native-async-storage/async-storage"
import type { AuthenticatedSessionRecord } from "./authSessionCore"

const SESSION_META_KEY = "nilelink.mob005.session_meta.v1"

export async function saveSessionMetadata(session: AuthenticatedSessionRecord): Promise<void> {
  try {
    const safeSummary: AuthenticatedSessionRecord = {
      userId: session.userId,
      email: session.email,
      role: session.role,
      firstName: session.firstName,
      lastName: session.lastName,
      status: session.status,
      customerId: session.customerId,
      companyName: session.companyName,
      accountStatus: session.accountStatus,
    }
    await AsyncStorage.setItem(SESSION_META_KEY, JSON.stringify(safeSummary))
  } catch {
    // Non-fatal storage error
  }
}

export async function loadSessionMetadata(): Promise<AuthenticatedSessionRecord | null> {
  try {
    const raw = await AsyncStorage.getItem(SESSION_META_KEY)
    if (!raw) return null
    return JSON.parse(raw) as AuthenticatedSessionRecord
  } catch {
    return null
  }
}

export async function clearSessionMetadata(): Promise<void> {
  try {
    await AsyncStorage.removeItem(SESSION_META_KEY)
  } catch {
    // Non-fatal storage error
  }
}
