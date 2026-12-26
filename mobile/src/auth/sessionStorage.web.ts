/**
 * MOB-005 — Isolated In-Memory Session Metadata Storage for Local Browser Preview.
 *
 * Keeps browser preview session state strictly ephemeral and isolated from
 * production credentials or cookies.
 */

import type { AuthenticatedSessionRecord } from "./authSessionCore"

let previewSession: AuthenticatedSessionRecord | null = null

export async function saveSessionMetadata(session: AuthenticatedSessionRecord): Promise<void> {
  previewSession = { ...session }
}

export async function loadSessionMetadata(): Promise<AuthenticatedSessionRecord | null> {
  return previewSession ? { ...previewSession } : null
}

export async function clearSessionMetadata(): Promise<void> {
  previewSession = null
}
