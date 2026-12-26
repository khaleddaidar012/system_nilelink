import Foundation
import UserNotifications

/// MOB-041 — Native iOS Notification Delegate for NileLink Logistics.
///
/// Guarantees:
/// - Requests ONLY standard `.alert`, `.sound`, `.badge` permissions — NEVER `.criticalAlert`.
/// - Uses bundled `Stamp-362622.wav` exclusively via APNs `aps.sound` (duration 642 ms < 30 s).
/// - In foreground (`willPresent`), mirrors the backend APNs sound decision:
///   - If `aps.sound` is omitted (preceding alert in a group or muted user preference),
///     presents banner + list + badge WITHOUT `.sound`.
///   - If `aps.sound` is present and user preference allows sound, allows system `.sound`
///     (which automatically respects the hardware Silent switch and iOS Focus / Do Not Disturb).
/// - NEVER plays an additional manual audio file (`AVAudioPlayer` / `AudioServicesPlaySystemSound`)
///   when a notification arrives.
final class NileLinkNotificationDelegate: NSObject, UNUserNotificationCenterDelegate {
    static let approvedSoundFilename = "Stamp-362622.wav"
    static let soundEnabledDefaultsKey = "nilelink.notifications.soundEnabled"

    /// Requests standard notification authorization (no critical alerts).
    func requestStandardAuthorization(completion: @escaping (Bool, Error?) -> Void) {
        let options: UNAuthorizationOptions = [.alert, .sound, .badge]
        UNUserNotificationCenter.current().requestAuthorization(options: options, completionHandler: completion)
    }

    /// Presents notifications while app is in the foreground without double-playing sound.
    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        let userInfo = notification.request.content.userInfo
        let aps = userInfo["aps"] as? [String: Any]
        let hasApnsSound = (aps?["sound"] as? String)?.isEmpty == false
        let playSoundFlag = (userInfo["playSound"] as? String) != "false"

        let defaults = UserDefaults.standard
        let userSoundEnabled = defaults.object(forKey: Self.soundEnabledDefaultsKey) == nil
            ? true
            : defaults.bool(forKey: Self.soundEnabledDefaultsKey)

        let shouldPlaySystemSound = hasApnsSound && playSoundFlag && userSoundEnabled

        if #available(iOS 14.0, *) {
            var options: UNNotificationPresentationOptions = [.banner, .list, .badge]
            if shouldPlaySystemSound {
                options.insert(.sound)
            }
            completionHandler(options)
        } else {
            var options: UNNotificationPresentationOptions = [.alert, .badge]
            if shouldPlaySystemSound {
                options.insert(.sound)
            }
            completionHandler(options)
        }
    }
}
