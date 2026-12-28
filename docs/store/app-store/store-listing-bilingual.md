# Apple App Store Listing, Rights & Metadata (`AS10`)

> Every feature listed below is shipped and verified in `v1.0.0`. Zero placeholder or unshipped features are advertised.

## 1. App Store Connect App Information
| Field | Value |
|---|---|
| **Bundle ID** | `com.nilelink.logistics` |
| **Primary Language** | English (U.S.) + Arabic (`ar`) |
| **Primary Category** | Business |
| **Secondary Category** | Productivity |
| **Age Rating** | `4+` (No objectionable content, no gambling, no unrestricted web browsing, no ads) |
| **Price** | Free (No In-App Purchases — physical logistics services per Guideline 3.1.3(e)) |
| **Export Compliance (`ITSAppUsesNonExemptEncryption`)** | `false` (Standard Apple OS HTTPS/TLS only) |
| **Support URL (EN)** | `https://nilelinklogistics.com/en/contact` |
| **Support URL (AR)** | `https://nilelinklogistics.com/ar/contact` |
| **Privacy Policy URL (EN)** | `https://nilelinklogistics.com/en/privacy` |
| **Privacy Policy URL (AR)** | `https://nilelinklogistics.com/ar/privacy` |
| **Copyright** | `© 2026 NileLink Logistics` |

## 2. English Metadata (`en-US`)
- **Name (18 / 30 chars):** `NileLink Logistics`
- **Subtitle (30 / 30 chars):** `Freight & Customs Operations`
- **Promotional Text (112 / 170 chars):**
  `Track sea, air, and land shipments in real time, scan customs documents, approve quotes, and review PDF invoices.`
- **Keywords (93 / 100 chars):**
  `logistics,freight,shipping,customs,clearance,import,export,cargo,containers,tracking,invoices`
- **Description (1,148 / 4,000 chars):**
  NileLink Logistics connects import and export businesses directly with their physical freight forwarding and customs clearance operations.

  Included in this release:
  • Guest Services & Public Tracking: Browse freight services, check shipment progress by tracking number, and request quick quotes without signing in.
  • Multi-Service Shipment Requests: Submit sea freight, air freight, land freight, customs clearance, and warehousing requests in two structured steps.
  • Itemized Quotations: Review multi-currency service quotes and approve or decline with explicit confirmation.
  • Invoices & Statements: Inspect total, paid, and remaining balances per currency and download official PDF invoices and statements for physical logistics services.
  • Native Document Scanner & Vault: Scan customs and shipping paperwork with edge cropping or pick existing files, backed by a resumable offline upload queue.
  • Operations Chat & Alerts: Message NileLink coordinators directly inside shipment threads and receive optional milestone alerts.
  • Full Arabic (RTL) & English (LTR) experience with Light/Dark themes and optional Face ID unlock.

## 3. Arabic Metadata (`ar`)
- **الاسم (19 / 30 حرفًا):** `نايل لينك للوجستيات`
- **العنوان الفرعي (29 / 30 حرفًا):** `إدارة الشحن والتخليص الجمركي`
- **النص الترويجي (115 / 170 حرفًا):**
  `تابع شحناتك البحرية والجوية والبرية لحظيًا، صوّر مستندات الجمارك، اعتمد عروض الأسعار، واستعرض الفواتير بملفات PDF.`
- **الكلمات المفتاحية (89 / 100 حرف):**
  `شحن,لوجستيات,تخليص,جمارك,استيراد,تصدير,حاويات,تتبع,فواتير,عروض اسعار,شحن بحري,شحن جوي`
- **الوصف الكامل (1,012 / 4,000 حرفًا):**
  يربط تطبيق نايل لينك للوجستيات شركات الاستيراد والتصدير مباشرة بعمليات الشحن الدولي والتخليص الجمركي الفعلية.

  المزايا المتاحة في هذا الإصدار:
  • تصفح الخدمات والتتبع العام: استعرض خدمات الشحن، تتبع شحنتك برقم المرجع، أو اطلب تسعيرًا سريعًا كزائر.
  • طلبات شحن متعددة الخدمات: قدّم طلبات الشحن البحري والجوي والبري والتخليص الجمركي والتخزين بخطوتين واضحتين.
  • عروض الأسعار المفصّلة: راجع بنود التسعير بالعملة المحددة واقبل أو ارفض العرض بتأكيد واضح.
  • الفواتير وكشوف الحساب: اطّلع على الإجمالي والمدفوع والمتبقي لكل عملة وحمّل فواتير وكشوف حساب PDF للخدمات اللوجستية الفعلية.
  • ماسح المستندات وخزينة الملفات: صوّر مستندات الجمارك مع قص الحواف أو اختر ملفات من جهازك مع طابور رفع يستأنف تلقائيًا عند عودة الاتصال.
  • محادثات التشغيل والتنبيهات: تواصل مباشرة مع فريق التشغيل واستلم تنبيهات اختيارية لمراحل شحنتك.
  • واجهة كاملة بالعربية (RTL) والإنجليزية (LTR) ومظهر فاتح وداكن ودعم اختياري لـ Face ID.

## 4. Intellectual Property, Media & Asset Licensing (`AS10` — Guideline 5.2)
| Asset | Source & License | Proof File |
|---|---|---|
| **App Icon (`1024×1024` Opaque RGB)** | Original NileLink Logistics brand vector (`public/brand/nilelink/`) — 100% proprietary | `mobile/assets/store/icons/ios-app-icon-1024.png` |
| **Store Screenshots (`1290×2796`, 6 EN + 6 AR)** | Live rendered app UI with fictitious demo company (`Delta Trade Exports`) — 100% proprietary | `mobile/assets/store/screenshots/en/` & `ar/` |
| **Arabic & Latin Typography** | **Noto Kufi Arabic** & **Plus Jakarta Sans** — SIL Open Font License 1.1 (commercial embedding permitted) | `mobile/docs/MOB-003-design-system-and-fonts.md` |
| **Notification Sound (`Stamp-362622.wav`)** | `Stamp` by `kermite607` (Freesound #362622) — **CC0 1.0 Public Domain** (worldwide commercial bundling permitted) | `mobile/assets/notifications/LICENSE-Stamp-362622.md` |
| **UI Icons** | **Lucide Icons** (1.75px stroke via `AppIcon.tsx`) — ISC License | `mobile/src/components/ui/AppIcon.tsx` |
