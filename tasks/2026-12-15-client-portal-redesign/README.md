# خطة تنفيذ تصميم بوابة العميل (Client Portal Redesign)

حزمة مهام مستقلة وقابلة للمراجعة لتنفيذ التصميم المعتمد لبوابة العميل (`02 · Client Portal`) في ملف Figma:
`Nile Link Logistics — Design System / Portal` (`oKUwyFfuTJl3mPkzlBaJF5`).

تغطي هذه الخطة جميع مجموعات الشاشات السبعة عشر (17) عبر أوضاع العرض الأربعة المعتمدة:
**Light Mode**، و**Dark Mode**، والواجهة العربية **Arabic RTL**، ونسخة الجوال **Mobile (390px)**.

---

## ملخص نظام التصميم (Design Tokens & Layout)

| العنصر | الوضع النهاري (Light) | الوضع الليلي (Dark) | الملاحظات / المتغيرات |
| --- | --- | --- | --- |
| خلفية الصفحة (Canvas) | `#FBF9F5` | `#121110` | `--nl-bg-canvas` |
| السطح الثانوي / الشريط الجانبي (Surface / Sidebar) | `#F2EEE6` (سطح) / `#161616` (شريط جانبي) | `#161616` | `--nl-bg-surface` / `--nl-steel` |
| خلفية البطاقات (Card) | `#FFFFFF` | `#1E1C1A` | `--nl-bg-card` |
| السطح الفرعي المدمج (Subtle / Inset) | `#E8E2D7` | `#262320` | `--nl-bg-subtle` |
| الحدود الافتراضية / القوية | `#E6E0D5` / `#D8D0C3` | `#2C2825` / `#3D3732` | `--nl-border-default` / `--nl-border-strong` |
| النصوص (أساسي / ثانوي / خافت) | `#161616` / `#4A4540` / `#8A847C` | `#F2EEE6` / `#C7BFB3` / `#8F887F` | `--nl-text-primary` / `secondary` / `tertiary` |
| لون العلامة (Corten Accent / Soft) | `#A4492A` / `#F2E2D9` | `#DF7B4F` / `#3A2419` | `--nl-accent-default` / `--nl-accent-soft` |
| الحالات الدلالية (Positive / Warning / Danger / Info) | `#2F6B45` / `#9A6412` / `#9E2B25` / `#35587A` | `#7FC79A` / `#E3AD55` / `#E8877D` / `#93B4D4` | `--nl-status-*` |

- **مواصفات الشريط الجانبي (`Sidebar`)**: عرض ثابت `264px`، حد جانبي `1px solid #2C2825`، حشو داخلي `20px 14px`، تباعد بيني `6px` (`gap: 6px`).
- **مستندات الطباعة والفواتير الرسمية**: تظل مستقلة عن الثيم (ورقة بيضاء `#FFFFFF` بحبر داكن `#161616` وهوية Corten) سواء في الوضع النهاري أو الليلي.

---

## جدول المهام (Task Breakdown)

| الكود | المهمة | الأولوية | الاعتماديات | الحالة | شاشات Figma المغطاة |
| --- | --- | --- | --- | --- | --- |
| `CP-01` | [التوكنز وهيكلة البوابة والشريط الجانبي والرأس](./01-design-tokens-and-portal-shell.md) | P0 | — | `DONE` | `Sidebar`, `Header`, `MobileBottomNav` (Light/Dark/RTL/Mobile) |
| `CP-02` | [لوحة التحكم الرئيسية والشحنات وسجل النشاط](./02-dashboard-overview-and-shipments.md) | P0 | `CP-01` | `DONE` | `Dashboard (Light/Dark/RTL)`, `Mobile / Dashboard` |
| `CP-03` | [سجل المستندات القانونية للشركة](./03-legal-documents-registry.md) | P1 | `CP-01` | `DONE` | `Client Portal / Legal Documents — Light & Dark` |
| `CP-04` | [قائمة طلبات الخدمات ونسخة الجوال](./04-service-requests-list-and-mobile.md) | P0 | `CP-01` | `DONE` | `Service Requests — Light & Dark`, `Mobile / Service Requests` |
| `CP-05` | [معالج إنشاء طلب خدمة جديد (الخطوة 1 و2)](./05-new-service-request-wizard.md) | P1 | `CP-01` | `DONE` | `New Service Request · Step 1 & Step 2 — Light & Dark` |
| `CP-06` | [تفاصيل الطلب ومراحل التنفيذ والخدمات المطلوبة](./06-request-milestones-and-details.md) | P1 | `CP-01` | `DONE` | `Client Portal / Request Milestones — Light & Dark` |
| `CP-07` | [عروض الأسعار ومراحل الطلبات المرتبطة](./07-quotes-and-linked-milestones.md) | P1 | `CP-01`, `CP-06` | `DONE` | `Client Portal / Quotes — Light & Dark` |
| `CP-08` | [الماليات والفواتير ونافذة معاينة الفاتورة](./08-financials-and-invoice-preview-modal.md) | P0 | `CP-01` | `DONE` | `Financials — Light & Dark`, `Invoice Preview (modal) — Light & Dark` |
| `CP-09` | [الإشعارات ومركز المحادثات](./09-notifications-and-messages.md) | P1 | `CP-01` | `DONE` | `Notifications — Light & Dark`, `Messages — Light & Dark` |
| `CP-10` | [ملف الشركة وتبويباته الفرعية الأربعة](./10-company-profile-and-subtabs.md) | P1 | `CP-01` | `DONE` | `Company Profile`, `Communication Channels`, `Security & Credentials`, `Document Compliance` |
| `CP-11` | [مراجعة العربية RTL والجوال 390px وضمان الجودة](./11-arabic-rtl-mobile-and-qa-verification.md) | P0 | `CP-01`..`CP-10` | `IN_PROGRESS` | `Dashboard · Arabic RTL`, `Mobile (390px)`, كافة المسارات الـ 10 |

---

## ترتيب التنفيذ الموصى به

1. **المرحلة الأولى (التأسيس):** البدء بـ **`CP-01`** لأنها تضبط خلفيات البطاقات (`--nl-bg-card`)، إزالة الهالات اللونية القديمة في Dark Mode، مواصفات الـ Sidebar (`264px`) والـ Header والـ Mobile Bottom Nav.
2. **المرحلة الثانية (الشاشات الأساسية — بالتوازي بعد `CP-01`):**
   - المسار الأعلى أولوية (`P0`): **`CP-02`** (لوحة التحكم)، **`CP-04`** (طلبات الخدمات)، **`CP-08`** (الماليات ومعاينة الفاتورة).
   - المسار المكمل (`P1`): **`CP-03`**، **`CP-05`**، **`CP-06`** (قبل `CP-07`)، **`CP-07`**، **`CP-09`**، **`CP-10`**.
3. **المرحلة الثالثة (الإغلاق وضمان الجودة):** **`CP-11`** لمراجعة الـ RTL والترجمات، شاشات الجوال `390px`، التباين، واختبارات النوع والوحدة.

---

## قواعد عامة وتعريف الإنجاز (Definition of Done)

- **الحفاظ على المنطق الخلفي والصلاحيات:** عدم كسر أي عقود API قائمة، أو حالات قفل الحساب (`unverified` / `under_review` / `inactive`)، أو التحديث اللحظي (`usePortalLiveRefresh`)، أو مسارات الطباعة وتنزيل PDF (`ProfessionalPrintPage`).
- **الحياد اللوني للمطبوعات:** نوافذ معاينة الفواتير وتقارير الطباعة تحافظ على ورقة بيضاء نقية (`#FFFFFF`) بغض النظر عن وضع الواجهة.
- **التكافؤ الكامل:** كل شاشة تعمل بدقة متطابقة في **Light** و**Dark** و**EN LTR** و**AR RTL** وعلى **Desktop** و**Mobile (390px)** بدون تمرير أفقي غير مقصود.
