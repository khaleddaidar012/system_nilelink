# MOB-041 — Approved Notification Sound Asset & Licensing Record

## Approved Asset Decision

- **Product:** NileLink Logistics (Android, iOS & Backend Push Delivery)
- **Task Reference:** `MOB-041` (`khaleddaidar012/tasks`, commit `2eca8bf490b4720e3e749f13bb5401a4c4108ef7`)
- **Selected Sound:** Natural rubber stamp impression sound (`Stamp-362622.wav`), unmodified original selection (not softened, no music, no instruments, no artificial effects).

## File Verification & Technical Properties

| Property | Verified Value |
|---|---|
| Canonical Filename (iOS Bundle & Shared) | `Stamp-362622.wav` |
| Android Raw Resource Filename | `stamp_362622.wav` (`res/raw/stamp_362622.wav`) |
| Android Resource Identifier | `stamp_362622` |
| File Size | `30,872` bytes |
| SHA-256 Digest | `d8838d1409cabab660e834f782db50652f0f0c16acf8852039ccab3467f70330` |
| Container / Codec | RIFF / WAVE — Uncompressed Linear PCM (`audioFormat = 1`) |
| Channels / Sample Rate / Bit Depth | 1 channel (Mono), `24,000 Hz`, `16-bit` |
| Duration | `642 ms` (`0.642 s` — meets `< 1 s` design target and `< 30 s` Apple APNs / Android raw notification requirements) |

## Source, Author & Commercial Licensing Proof

- **Original Work Title:** `Stamp`
- **Author:** `kermite607`
- **Source URL:** https://freesound.org/people/kermite607/sounds/362622/
- **Derivation Note:** WAV conversion of the high-quality Freesound preview committed in `khaleddaidar012/tasks` at `projects/nilelink/tasks/موبايل ابليكشن/assets/notifications/Stamp-362622.wav` (commit `2eca8bf490b4720e3e749f13bb5401a4c4108ef7`).
- **License:** Creative Commons Zero 1.0 Universal (**CC0 1.0** — Public Domain Dedication)
- **License Text URL:** https://creativecommons.org/publicdomain/zero/1.0/
- **Commercial Embedding Rights:** CC0 1.0 explicitly grants unrestricted worldwide permission to copy, modify, distribute, and embed the audio asset inside commercial Android (Google Play) and iOS (Apple App Store) application bundles without royalties or mandatory attribution. Attribution is preserved here for App Store / Play Store legal audit compliance.

## Bundled Locations (All Byte-Identical)

1. `mobile/assets/notifications/Stamp-362622.wav` (React Native / Expo shared asset & user preview)
2. `mobile/android/app/src/main/res/raw/stamp_362622.wav` (Android notification channel resource)
3. `mobile/ios/NileLinkLogistics/Resources/Stamp-362622.wav` (iOS bundle resource for APNs `aps.sound`)
4. `public/sounds/Stamp-362622.wav` (Backend/Web reference copy)
