# NileLink Logistics — Mobile Application (Android & iOS)

React Native + Expo TypeScript workspace for the NileLink Logistics mobile application (`MOB-001`, `MOB-015`, `MOB-016`, `MOB-029`, `MOB-041`).

## Approved Notification Sound (`MOB-041`)

- **Approved Asset:** `assets/notifications/Stamp-362622.wav` (`30,872` bytes · `642 ms` · 24 kHz 16-bit Mono Linear PCM WAV · SHA-256 `d8838d1409cabab660e834f782db50652f0f0c16acf8852039ccab3467f70330`)
- **Android Raw Resource:** `android/app/src/main/res/raw/stamp_362622.wav`
- **iOS Bundle Resource:** `ios/NileLinkLogistics/Resources/Stamp-362622.wav`
- **License & Source:** `Stamp` by `kermite607` ([Freesound #362622](https://freesound.org/people/kermite607/sounds/362622/)) — **CC0 1.0 Universal** (`assets/notifications/LICENSE-Stamp-362622.md`).

## Smart Notification Grouping Architecture

1. **Backend delivery grouping** (`../lib/notifications/smart-grouper.ts` & `../lib/notifications/mobile-device-store.ts`):
   - Deduplicates by `(userId, deviceId, eventId)` before grouping.
   - Known batches send preceding notifications silently and ONLY the final alert with sound.
   - Rapid independent notifications use a configurable trailing debounce window (`1,000 ms` default): incoming notifications flush any buffered previous alert silently and arm the timer for the newest alert.
   - Works identically in foreground, background, and terminated states because grouping runs at the server push delivery layer.
2. **Android channels** (`android/.../NileLinkNotificationChannels.kt` & `src/notifications/notificationManager.ts`):
   - `nilelink_general_stamp_v1` — bound to `res/raw/stamp_362622.wav`, `bypassDnd = false`.
   - `nilelink_general_silent_v1` — visible silent channel (`sound = null`, vibration off) for preceding notifications in a group.
   - `nilelink_general_system_v1` — system default notification tone.
   - Group summary notifications enforce `GROUP_ALERT_CHILDREN` + `setSilent(true)` so summaries never ring.
3. **iOS APNs & foreground delegate** (`ios/NileLinkLogistics/NileLinkNotificationDelegate.swift`):
   - Final alert carries `aps.sound = "Stamp-362622.wav"` (or `"default"`).
   - Preceding alerts **omit** `aps.sound` completely.
   - Never requests Critical Alert privileges; respects Silent switch and Focus/DND.
   - Never plays a manual sound on top of OS notifications.

## Commands

```bash
npm install
npm run typecheck
npm test
# Native builds (requires Android SDK / Xcode or Expo EAS Build):
npx expo prebuild
npx expo run:android
npx expo run:ios
```
