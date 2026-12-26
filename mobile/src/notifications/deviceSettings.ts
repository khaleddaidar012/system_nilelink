/**
 * MOB-041 & MOB-029 — Shortcut to Device OS Notification Settings.
 *
 * Allows users on both Android (including Android 8+ notification channels)
 * and iOS (`app-settings:`) to open native system notification settings directly
 * from the NileLink Settings screen.
 */

import { Linking, Platform } from "react-native"

export async function openDeviceNotificationSettings(): Promise<boolean> {
  try {
    if (Platform.OS === "ios") {
      const canOpen = await Linking.canOpenURL("app-settings:")
      if (canOpen) {
        await Linking.openURL("app-settings:")
        return true
      }
    }
    await Linking.openSettings()
    return true
  } catch {
    return false
  }
}
