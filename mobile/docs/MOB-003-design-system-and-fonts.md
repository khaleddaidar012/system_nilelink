# MOB-003 — NileLink Mobile Design System & Typography Licensing Record

## 1. Visual System Specification

Aligned directly with `app/globals.css` and the Figma `390×844` mobile system:

- **Reference Canvas:** `390×844` (responsive across narrow phones & tablets, respects OS safe areas).
- **Spacing & Geometry (`mobile/src/theme/tokens.ts`):**
  - Screen horizontal padding: `16`
  - Section vertical gap: `16`
  - Standard Card radius: `16` · Elevated/Hero Card radius: `20`
  - Primary Button height: `52` · radius: `12`
  - Input height: `52` · radius: `12`
  - Minimum touch target: `44×44` across all interactive controls
- **Semantic Palettes:**
  - **Light:** Canvas `#fbf9f5`, Surface `#f2eee6`, Card `#ffffff`, Border `#e6e0d5`, Text `#161616` / `#4a4540`, Accent `#a4492a` (`#f2e2d9` soft), Positive `#2f6b45`, Warning `#9a6412`, Danger `#9e2b25`, Info `#35587a`.
  - **Dark:** Canvas `#121110`, Surface `#161616`, Card `#1e1c1a`, Border `#2c2825`, Text `#f2eee6` / `#c7bfb3`, Accent `#df7b4f` (`#3a2419` soft), Positive `#7fc79a`, Warning `#e3ad55`, Danger `#e8877d`, Info `#93b4d4`.

## 2. Typography & Font Licensing Verification

Per `MOB-003`, custom fonts must only be bundled **after verifying their font files and licenses**:

| Target Font | Intended Role | License Status | Current Action |
|---|---|---|---|
| **Safiro Medium** | English headings / brand display | Commercial license required — font files are **not** present in the repository (`public/fonts/` contains only Amiri, Arial, and Noto Kufi Arabic). | Reserved via `FONT_SLOTS.englishDisplay`; system sans fallback active until licensed `.otf`/`.ttf` files and license proof are supplied. |
| **IBM Plex Sans Arabic** | Arabic UI & body copy | Open-source **SIL Open Font License 1.1** — `.ttf` binaries are not yet stored in `mobile/assets/fonts/`. | Reserved via `FONT_SLOTS.arabicUi`; system Arabic sans fallback active until verified `.ttf` files are placed in `mobile/assets/fonts/` and registered with `expo-font`. |

## 3. Accessibility, RTL & Latin Numerals

- **RTL Mirroring:** Layout rows, headers, navigation arrows (`←`/`→`, `‹`/`›`), and text alignment flip cleanly between Arabic (`ar`) and English (`en`).
- **Latin Numerals (`mobile/src/theme/formatting.ts`):** All numbers, shipment/invoice IDs, monetary figures (`formatCurrencyAmount` hiding `.00` on whole amounts), and dates (`DD/MM/YYYY`) strictly output Latin digits (`0–9`).
- **Font Scaling & Keyboard Protection:** `AppText` supports OS font scaling capped cleanly (`maxFontSizeMultiplier={1.4}`) to avoid clipping, while `ScreenContainer` and `BottomSheet` use `KeyboardAvoidingView` so primary CTA buttons never hide behind the on-screen keyboard.

## 4. Reusable Component Kit (`mobile/src/components/ui/`)

- `ScreenContainer` — SafeArea + KeyboardAvoidingView + scrollable body + pinned footer slot.
- `AppHeader` — Directional back action (≥ `44×44`), title, subtitle, trailing slot.
- `AppText` — Typed typography scale (`display`, `h1`, `h2`, `title`, `body`, `bodyStrong`, `caption`, `label`, `mono`).
- `AppButton` — 5 variants (`primary`, `secondary`, `outline`, `ghost`, `danger`), height `52`, radius `12`, loading & disabled states.
- `AppCard` — Standard (`16`) and elevated (`20`) cards with optional accessible press state.
- `AppInput` — Height `52`, radius `12`, focus highlight, error/helper copy, trailing action ≥ `44×44`.
- `StatusBadge` & `StateBanner` — Semantic status indicators and accessible feedback banners.
- `BottomSheet` — Modal sheet with backdrop, drag handle, keyboard avoidance, safe-area inset, and ≥ `44×44` dismiss control.
