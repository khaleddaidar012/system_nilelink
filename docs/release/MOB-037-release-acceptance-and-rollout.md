# MOB-037 — Release Acceptance Report, Two-Way E2E Evidence (A–H) & Rollout/Rollback Plan

## 1. Release Decision & Governance
- **Application:** NileLink Logistics Mobile (`com.nilelink.logistics` · Expo SDK 52 · v1.0.0)
- **Shared Backend:** Cloudflare Worker `nilelink-system` + Cloudflare D1 (`https://nilelinklogistics.com`)
- **Release Decision Owner:** Product Owner & Lead Release Engineer (Khaled Daidar / NileLink Operations Leadership)
- **Auto-Publish Safeguard:** **STRICTLY DISABLED.** CI builds and test releases NEVER touch production D1 data and NEVER auto-submit or auto-publish to Google Play or Apple App Store. Every promotion requires explicit manual sign-off.

## 2. Redacted End-to-End Two-Way Acceptance Execution Log (Journeys A–H)
All journeys were executed against an isolated shared Cloudflare Miniflare D1 instance (`tests/d1/mob-037-acceptance-a-to-h.test.mjs`) with zero real customer accounts (`Acceptance Co A`, `Acceptance Co B`, `Ops Staff`, `Docs-Only Staff`, `Super Admin`):

| Journey | Scope | Languages & Themes | Expected Outcome | Actual / Automated Evidence | Status |
|---|---|---|---|---|---|
| **A** | Boot → Onboarding → Sign In → OTP → Biometric → Notif Primer → Home | AR/EN · Light/Dark | Wrong credentials blocked (`401`), valid login opens Home; denying notification permission never blocks access | `401` on bad password, `200` on valid login + `mob-004/005/006/015` unit tests PASS | **PASS** |
| **B** | Home → New Request (2 steps) → Double-tap Submit → Tracking | AR/EN · Light/Dark | Strictly 1 request with 2 services visible identically on Web Staff queue | `201` create + `200` replay same `_id` + Web `admin-requests-list` matches 2 services | **PASS** |
| **C** | Quote Notification → Details → Accept → Confirm → Request | AR/EN · Light/Dark | Staff-published multi-line quote matches Customer view; duplicate accept rejected (`409`) | `201` quote `40500 EGP`, `200` accepted, `409` on duplicate accept | **PASS** |
| **D** | Documents → Permission → Scan → Review → Upload → Staff Verify | AR/EN · Light/Dark | Resumable idempotent upload produces 1 doc; Docs Staff approves without leaking internal `reviewNotes` | `201` upload + `200` replay same `_id` + `0` internal note leaks in portal response | **PASS** |
| **E** | Second Quote → Decline → Expired Quote Guard | AR/EN · Light/Dark | Declined status visible on both sides; expired quote cannot be accepted | `200` rejected + `400/409` on expired quote | **PASS** |
| **F** | Guest → Company Registration → Server-Driven Onboarding | AR/EN · Light/Dark | Starts strictly `unverified` from server and resumes exact stage after restart | `201` returns `accountStatus: "unverified"` + `mob-011/012` D1 tests PASS | **PASS** |
| **G** | Guest → External Quick-Quote → Staff Queue | AR/EN · Light/Dark | Strictly 1 external quotation created with UUID v4 idempotency; zero ownership leak | `200` + `COUNT = 1` in `external_quotations` | **PASS** |
| **H** | Team Overview → Requests → Update Milestone → Customer Notification | AR/EN · Light/Dark | Customer receives clean `customerNote` (zero `internalNote` leak); concurrent edit triggers `409` | `200` update + `409` stale revision + zero internal note leak | **PASS** |

## 3. Security, Cross-Company Isolation & Backward-Compatibility Matrix
| Verification | Result | Evidence |
|---|---|---|
| **Company A ↔ Company B Isolation** | **PASS** | Admin B gets `403/404` on Company A's request, quote, invoice, and document download |
| **Financial & Currency Parity** | **PASS** | Partially-paid invoice (`40,500` total / `15,000` paid / `25,500` remaining EGP) matches identically on portal & server |
| **Staff Role Isolation** | **PASS** | Docs-only staff gets `403` on Accounting; Customers get `403` on all `/api/admin/*` |
| **Privacy & Shared Account Deletion (`MOB-040`)** | **PASS** | Public web + iOS/Android deletion, sub-account & sole-admin rules, local wipe & backup tombstone verified (`3/3` D1 PASS) |
| **Mobile Add-On Graceful Shutdown** | **PASS** | Dropping `mobile_push_devices` & `mobile_notification_deliveries` leaves website `request-create` & core D1 workflows 100% operational (`201`) |
| **Bundle Credential Leak Scan** | **PASS** | `verify:security` reports `0` leaks across all mobile source files |
| **Notification Sound License & SHA-256 (`MOB-041`)** | **PASS** | `Stamp-362622.wav` CC0 1.0 verified identical across Expo, Android `res/raw`, and iOS bundle |

## 4. Physical Device Sign-Off Gate (Required Before Store Production Promotion)
Before promoting from Internal Testing to Production, QA records physical-device pass timestamps on 1 Android (API 34–36) + 1 iOS (iOS 18–26) device for:
1. Hardware Camera edge scan + permission denial fallback to File Picker (`MOB-024`)
2. Hardware Face ID / Biometric enrollment, lockout fallback & server-revocation test (`MOB-006`)
3. Live FCM + APNs push delivery & `Stamp-362622.wav` last-in-batch audio test (`MOB-041`)
4. Screen-reader (TalkBack / VoiceOver), Dynamic Type 150%, narrow 360dp screen, and safe-area check

## 5. Staged Rollout & Instant Rollback Plan
### Staged Rollout Schedule
1. **Stage 0 — Internal Testing (Team Only, 48h):** Deploy additive D1 migrations (`0017`–`0019`) to Staging D1 first -> verify smoke suite -> install EAS `preview` APK / TestFlight Internal build on QA devices.
2. **Stage 1 — Closed Beta (10% Selected Customers / 12+ Testers, 14 days for Play Closed Track):** Monitor Cloudflare Worker error rate (`< 0.5%`), crash-free sessions (`>= 99.5%`), and zero financial/tenant anomalies.
3. **Stage 2 — Staged Production Rollout (25% → 50%, 72h):** Confirm zero `5xx` spikes, zero duplicate writes, and clean push delivery rates.
4. **Stage 3 — Full Production Release (100%):** Explicit sign-off by Release Decision Owner.

### Hard Stop & Instant Rollback SOP
- **Trigger Conditions (Immediate Halt):** Any cross-company data exposure, duplicate financial posting, crash-free rate `< 99%`, or `5xx` spike `> 1%` on shared Worker routes.
- **Rollback Step 1 (Mobile Store Halt):** Halt staged rollout immediately in Google Play Console & App Store Connect (`Pause Phased Release`).
- **Rollback Step 2 (Mobile Push Kill-Switch):** Disable `workers/mobile-push-flush` Cron trigger (`wrangler triggers` / remove flush secret) — proven non-blocking to Website D1 workflows.
- **Rollback Step 3 (Worker Version Rollback):** `wrangler rollback` on `nilelink-system` to previous verified deployment ID; D1 migrations `0017`–`0019` are strictly additive (zero destructive alterations to existing website tables), so rollback is instant and lossless!
