// Native push is disabled in the browser preview.
export const initializePlatformNotificationChannels = async () => null
export const registerForegroundNotificationHandler = () => {}
export const readOsNotificationPermission = async () => "undetermined" as const
export async function requestOsNotificationPermission() {
  globalThis.alert("إشعارات الجهاز متاحة في تطبيق الهاتف فقط.\nUse the mobile app to test push notifications.")
  return readOsNotificationPermission()
}
export const getNativePushToken = async () => null
export const subscribeToNativePushTokenRotation = (_onTokenRotated: (token: string) => void) => () => {}
export const subscribeToNotificationTapResponses = (
  _onTap: (payload: { deepLink: string | null; notificationId: string | null }) => void,
) => () => {}
export const getInitialNotificationDeepLink = async () => null
