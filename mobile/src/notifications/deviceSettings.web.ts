import {requestOsNotificationPermission} from "./expoNotificationsRuntime.web"
export async function openDeviceNotificationSettings(){
  await requestOsNotificationPermission()
  return false
}
