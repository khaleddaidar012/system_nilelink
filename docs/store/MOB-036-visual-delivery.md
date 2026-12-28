# MOB-036 — Store Visual Assets, App Icons & Zero-Jump Splash Delivery

## Summary
All iOS, Android, Splash, Feature Graphic, and bilingual store screenshot assets for **NileLink Logistics** are generated deterministically from the official vector brand identity (`public/brand/nilelink/`) and live app UI (`mobile/`) with **zero real customer accounts or personal data** (all screenshots use consistent fictitious demo company `"Delta Trade Exports"` / `"شركة الدلتا للتجارة"`).

## 1. App Icons (`mobile/assets/store/icons/`)
| Asset | Resolution | Format / Alpha | Purpose |
|---|---|---|---|
| `ios-app-icon-1024.png` (+ `mobile/assets/icon.png`) | `1024×1024` | Opaque RGB PNG (no alpha) | Apple App Store & iOS app bundle icon |
| `play-store-icon-512.png` | `512×512` | Opaque RGB PNG | Google Play Console listing icon |
| `android-adaptive-foreground.png` | `1024×1024` | RGBA transparent | Android Adaptive Icon foreground (strictly inside 66% safe circle) |
| `android-adaptive-background.png` | `1024×1024` | Opaque RGB (`#A4492A`) | Android Adaptive Icon background layer |
| `android-adaptive-monochrome.png` | `1024×1024` | RGBA white glyph | Android 13+ Material You Themed Icon (inside 66% safe circle) |
| `mobile/assets/favicon.png` | `48×48` | RGBA PNG | Web preview favicon |

## 2. Zero-Jump System Splash Screens (`mobile/app.config.ts` ↔ `SplashScreen.tsx`)
- **Light Launch Screen:** `mobile/assets/splash-light.png` (`1284×2778`, `#fbf9f5`) — exact canvas & lockup proportions matching `SplashScreen.tsx` Light theme.
- **Dark Launch Screen:** `mobile/assets/splash-dark.png` (`1284×2778`, `#0d0c0b`) — exact canvas & lockup proportions matching `SplashScreen.tsx` Dark theme.
- **Android 12+ Splash Icon:** `mobile/assets/splash-icon.png` (`1024×1024`, centered inside 288dp safe area).

## 3. Google Play Feature Graphic
- `mobile/assets/store/feature-graphic-1024x500.png` (`1024×500`, opaque RGB PNG, zero alpha).

## 4. Store Marketing Screenshots (12 Reference + 12 Android Derivatives)
Canonical reference boards saved at **`1290×2796` (1x)** (App Store 6.7" reference) plus separate Google Play phone derivatives at **`1080×1920` (9:16)** in identical narrative order:

| Order | Feature | Task | English (`1290×2796`) | Arabic (`1290×2796`) |
|---|---|---|---|---|
| 01 | Customer Dashboard | MOB-014 | `store_ios_6.7_1290x2796_en_01_home.png` | `store_ios_6.7_1290x2796_ar_01_home.png` |
| 02 | Request Timeline & Tracking | MOB-018 | `store_ios_6.7_1290x2796_en_02_tracking.png` | `store_ios_6.7_1290x2796_ar_02_tracking.png` |
| 03 | Quotes & Itemized Pricing | MOB-020 | `store_ios_6.7_1290x2796_en_03_quotes.png` | `store_ios_6.7_1290x2796_ar_03_quotes.png` |
| 04 | Invoices & PDF Statements | MOB-022 | `store_ios_6.7_1290x2796_en_04_invoices.png` | `store_ios_6.7_1290x2796_ar_04_invoices.png` |
| 05 | Document Scan & Upload | MOB-025 | `store_ios_6.7_1290x2796_en_05_documents.png` | `store_ios_6.7_1290x2796_ar_05_documents.png` |
| 06 | Direct Operations Chat | MOB-026 | `store_ios_6.7_1290x2796_en_06_chat.png` | `store_ios_6.7_1290x2796_ar_06_chat.png` |

## 5. Verification Commands
- Regenerate all assets: `npm --prefix mobile run generate:store-assets`
- Automated geometry, alpha, safe-zone & manifest check: `npm --prefix mobile run verify:store-assets`
- Live visual gallery preview: `http://localhost:8181/?screen=store_assets`
