# MOB-041 — Deployment, EAS Build, D1 Migration & Physical Device QA Runbook

> **Scope:** Operational checklist to activate live push delivery for **NileLink Logistics** (`MOB-041` / `MOB-015` / `MOB-016` / `MOB-029`), build installable Android APK/AAB and iOS IPA packages via **Expo EAS Build**, and execute the physical-device QA sign-off required to transition `MOB-041` from `awaiting_verification` to `completed`.

---

## 1. Approved Sound Integrity Check (Pre-Build Gate)

Run before every build or release:

```bash
npm --prefix mobile run verify:sound
```

Expected verified asset:
- File: `Stamp-362622.wav` (`android/app/src/main/res/raw/stamp_362622.wav`, `ios/NileLinkLogistics/Resources/Stamp-362622.wav`, `assets/notifications/Stamp-362622.wav`)
- Size: `30,872` bytes · `RIFF/WAVE` · `Linear PCM 16-bit Mono 24,000 Hz` · `642 ms`
- SHA-256: `d8838d1409cabab660e834f782db50652f0f0c16acf8852039ccab3467f70330`
- License: **CC0 1.0 Universal** (`Stamp` by `kermite607`, documented in `docs/notifications/MOB-041-sound-license.md`)

---

## 2. Cloudflare D1 Migration (`0017_mobile_push_notifications.sql`)

### Local Rehearsal (Safe — Local SQLite only)

```bash
npm run d1:migrate:local
```

Verify tables and pre-grouping deduplication index locally:

```bash
npx wrangler d1 execute DB --local --config wrangler.d1.local.jsonc --command "SELECT name, type FROM sqlite_master WHERE name LIKE 'mobile_%' OR name LIKE 'idx_mobile_%' ORDER BY type, name;"
```

### Staging / Production D1 Application

Replace `<TARGET_DB_NAME>` and `<TARGET_WRANGLER_CONFIG>` with the target staging or production Worker config:

```bash
npx wrangler d1 migrations list <TARGET_DB_NAME> --remote --config <TARGET_WRANGLER_CONFIG>
npx wrangler d1 migrations apply <TARGET_DB_NAME> --remote --config <TARGET_WRANGLER_CONFIG>
```

Expected objects created by `migrations/d1/0017_mobile_push_notifications.sql`:
- Table `mobile_push_devices`
- Table `mobile_notification_deliveries`
- Unique index `mobile_notification_deliveries_dedupe` on `(userId, deviceId, eventId)`
- Indexes `mobile_notification_deliveries_device_state`, `mobile_notification_deliveries_pending`, `mobile_push_devices_active_token`, `mobile_push_devices_active_user_device`, `mobile_push_devices_user_active`

---

## 3. Server-Side Push Secrets (FCM HTTP v1 & APNs)

Never commit credentials or place them inside `wrangler.jsonc` `vars` or mobile bundles. Inject them with `wrangler secret put` on **both** the main app Worker (`system-nilelink`) and the Cron companion Worker (`nilelink-mobile-push-flush`, when running in Direct D1 Binding mode).

### 3.1 Generate a Flush Secret

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

### 3.2 Configure Secrets on the Main App Worker (`system-nilelink`)

```bash
# Firebase Cloud Messaging (HTTP v1 Service Account JSON)
npx wrangler secret put FCM_PROJECT_ID
npx wrangler secret put FCM_CLIENT_EMAIL
npx wrangler secret put FCM_PRIVATE_KEY

# Apple Push Notification service (APNs .p8 Auth Key from Apple Developer Portal)
npx wrangler secret put APNS_TEAM_ID
npx wrangler secret put APNS_KEY_ID
npx wrangler secret put APNS_BUNDLE_ID
npx wrangler secret put APNS_PRIVATE_KEY
npx wrangler secret put APNS_USE_SANDBOX   # "true" for staging/dev builds, "false" for TestFlight/App Store

# Shared constant-time Bearer secret for /api/mobile/notifications/flush
npx wrangler secret put MOBILE_PUSH_FLUSH_SECRET
```

> **Private Key Formatting:** When pasting PEM keys (`FCM_PRIVATE_KEY` or `APNS_PRIVATE_KEY`), either pipe the file directly (`Get-Content apns-key.p8 -Raw | npx wrangler secret put APNS_PRIVATE_KEY`) or escape newlines as `\n` — `readPushProviderConfigFromEnv()` normalizes `\\n` automatically.

---

## 4. Two-Layer Smart Grouping Flush on Cloudflare Workers

1. **Layer A — Fast ~1.1s Delivery (`ctx.waitUntil`):**
   - `lib/notifications/mobile-dispatch.ts` automatically attaches a non-blocking `ctx.waitUntil()` wakeup (`debounceWindowMs + 100 ms`, default `1,100 ms`) whenever a single notification enters the trailing-debounce buffer.
   - If no follow-up event arrives within `1,000 ms`, the notification delivers immediately with `Stamp-362622.wav`.
   - If another event arrives during the quiet window, `enqueueSingle` flushes the previous event silently and resets `flushAfter` on the newer event, guaranteeing a single sound for the final notification.
2. **Layer B — Durable 1-Minute Cron Safety Net (`workers/mobile-push-flush/`):**
   - Guarantees zero stuck buffered notifications if an isolate ever recycles before `waitUntil` finishes.
   - Supports two deployment modes (precedence order):
     1. **Direct D1 Binding (`DB`) — Preferred:** attach `d1_databases` (`binding: "DB"`) in a deployment override config + push secrets so Cron drains D1 directly with zero HTTP hop.
     2. **Service Binding (`APP_SERVICE`) or HTTPS (`NILELINK_FLUSH_URL`):** bind `APP_SERVICE` to `system-nilelink` + set `MOBILE_PUSH_FLUSH_SECRET`.

### Dry-Run & Deploy Cron Worker

```bash
# Validate bundle & Cron trigger (* * * * *) without deploying
npx wrangler deploy --dry-run --config workers/mobile-push-flush/wrangler.jsonc

# Deploy Cron companion Worker (after adding target D1 or Service Binding & secrets)
npx wrangler deploy --config workers/mobile-push-flush/wrangler.jsonc
```

### Health & Manual Flush Verification

```bash
# Readiness check (exposes no secret values)
curl https://<cron-worker-domain>/health

# Authenticated manual flush trigger
curl -X POST https://<app-or-cron-domain>/api/mobile/notifications/flush \
  -H "Authorization: Bearer <MOBILE_PUSH_FLUSH_SECRET>"
```

---

## 5. Expo EAS Build (Android APK/AAB & iOS IPA)

Configuration files:
- [`mobile/eas.json`](../../mobile/eas.json) — `development`, `preview` (Android APK + iOS internal), `preview-ios-simulator`, and `production` (Android AAB + iOS store) profiles.
- [`mobile/app.config.ts`](../../mobile/app.config.ts) — embeds `Stamp-362622.wav`, configures `nilelink_general_stamp_v1`, blocks `ACCESS_NOTIFICATION_POLICY`, excludes iOS Critical Alerts, and automatically picks up `GOOGLE_SERVICES_JSON` and `EAS_PROJECT_ID` when provided.

### One-Time EAS Project Setup

```bash
cd mobile
npx eas-cli login
npx eas-cli init
```

Upload Firebase's `google-services.json` (for Android FCM token issuance) as an EAS file environment variable (never commit it to git — it is listed in `mobile/.gitignore`):

```bash
npx eas-cli env:create --scope project --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --environment preview
npx eas-cli env:create --scope project --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --environment production
```

### Build Installable Binaries for Physical Device Testing

```bash
# 1. Verify audio integrity before building
npm --prefix mobile run verify:sound

# 2. Android installable APK (sideload directly on physical Android device)
npm --prefix mobile run eas:android:preview

# 3. iOS internal/TestFlight build (requires Apple Developer account credentials)
npm --prefix mobile run eas:ios:preview

# 4. Production store binaries (Google Play AAB & App Store IPA)
npm --prefix mobile run eas:android:prod
npm --prefix mobile run eas:ios:prod
```

---

## 6. Physical Device QA Sign-Off Matrix (Required Before `MOB-041` -> `completed`)

Execute every row on **at least one physical Android device (Android 13+)** and **at least one physical iOS device (iOS 16+)** using the `preview` build connected to live FCM & APNs credentials:

| # | Scenario | Expected Result | Android Pass/Notes | iOS Pass/Notes |
|---|---|---|---|---|
| 1 | Single notification | 1 visible alert + **1** `Stamp-362622.wav` sound (~1s after send) | [ ] | [ ] |
| 2 | Batch of 5 simultaneous notifications | **5** visible alerts in order + **1** sound on #5 only | [ ] | [ ] |
| 3 | Batch of 20 simultaneous notifications | **20** visible alerts in order + **1** sound on #20 only (summary silent on Android) | [ ] | [ ] |
| 4 | Rapid consecutive events (< 1,000 ms apart) | All alerts visible + **1** sound after 1,000 ms quiet window | [ ] | [ ] |
| 5 | Two independent groups (> 1,000 ms gap) | Group 1 plays **1** sound, Group 2 plays **1** new sound | [ ] | [ ] |
| 6 | Duplicate delivery of same `eventId` / redelivery of final event | Deduplicated — no duplicate alert and no second sound | [ ] | [ ] |
| 7 | App states: Foreground, Background, Terminated | Identical single-sound smart grouping in all 3 states; zero manual double-ring | [ ] | [ ] |
| 8 | System Silent Mode & Do Not Disturb / Focus | Sound fully suppressed; system policy respected (no bypass / no Critical Alerts) | [ ] | [ ] |
| 9 | Notifications disabled / permission denied | Graceful banner + Device Settings shortcut; zero crashes or forced audio | [ ] | [ ] |
| 10 | Fresh install, upgrade over previous install, and Settings UI (AR RTL / EN LTR / Light / Dark / Preview / System Default / Mute) | User channel customizations preserved on Android; Preview plays `Stamp-362622.wav` only on user tap and respects iOS silent switch | [ ] | [ ] |

Once all 10 rows pass on both platforms, attach device model/OS versions and evidence to `MOB-041.md` in `khaleddaidar012/tasks`, check the 4 acceptance boxes, and update status to `completed`.
