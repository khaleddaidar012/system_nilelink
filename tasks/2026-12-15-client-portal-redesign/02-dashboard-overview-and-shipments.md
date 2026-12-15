# CP-02 — لوحة التحكم الرئيسية والشحنات وسجل النشاط (Dashboard Overview & Shipments)

- **الحالة:** `DONE`
- **الأولوية:** `P0`
- **الاعتماديات:** `CP-01`
- **شاشات Figma المرجعية:** `Client Portal / Dashboard — Light & Dark`, `Client Portal / Dashboard · Arabic RTL — Light & Dark`, `Mobile / Dashboard — Light & Dark`

---

## الهدف (Objective)

إعادة هيكلة وتنسيق صفحة لوحة التحكم الرئيسية (`/portal`) لتطابق توزيع Figma بدقة على سطح المكتب والجوال، بما يشمل بانر الامتثال، بانر عمليات الشحن، بطاقات المؤشرات الست، جدول الشحنات بعرض كامل، وسجل النشاط وبطاقة ملف الشركة.

---

## الفجوة الحالية مقارنة بالتصميم (Current Codebase Gap)

1. **`app/[locale]/portal/page.tsx`**:
   - الترتيب الحالي يضع `MyShipmentsCard` داخل عمود `2fr` بجانب `QuickUploadWidget` و`PortalCompanyFile`، بينما في تصميم Figma يمتد **`MyShipmentsCard` بعرض كامل (Full Width)** أسفل بطاقات المؤشرات مباشرة، ويأتي أسفله صف من عمودين: `RecentActivityFeed` (يمين/يسار حسب اللغة `2fr`) و`PortalCompanyFile` (`1fr`).
   - التصميم لا يتضمن `QuickUploadWidget` في لوحة التحكم الرئيسية (رفع المستندات مخصص لصفحة المستندات `/portal/documents`).
2. **`components/portal/DashboardMetricsCards.tsx`**:
   - بطاقة `Invoices` تستخدم `text-violet-600 bg-violet-50` وهو لون بنفسجي خارج نظام الألوان الدافئ (التصميم يستخدم درجة Corten/تيراكوتا دافئة).
   - حلقة شارة التنبيه الحمراء في الزاوية تستخدم `ring-slate-50 dark:ring-slate-950` بدل لون الخلفية `--nl-bg-canvas`.
3. **`components/portal/PortalOverviewPanels.tsx`**:
   - `PortalCompanyFile` تعرض `<dl>` نصيًا بسيطًا مع رابط مسطر `View documents`، بينما التصميم يعرض 3 صفوف ملونة بأيقونات (`Approved` أخضر، `Pending review` كهرماني، `Need renewal` وردي) وزرًا محددًا بعرض كامل `View documents`.
4. **`components/portal/MyShipmentsCard.tsx` & `RecentActivityFeed.tsx`**:
   - تحتاج لمواءمة فلاتر التاريخ السريعة (`All dates` نشط داكن، `Today`, `Last 7 days`, `This month`, `Last 30 days`)، شارات `3 shipments` و`4 containers`، زر `Print matches`، وتنسيق بطاقات الشحنات المكدسة في نسخة الجوال (`390px`).

---

## نطاق العمل والتفاصيل التنفيذية (Detailed Scope & UI Specs)

- **ترتيب الصفحة (`app/[locale]/portal/page.tsx`)**:
  1. `AccountHealthAlertBanner` (حالة الامتثال: خلفية خضراء ناعمة وحد أخضر مع أيقونة الدرع وعنوان `All Documents Valid` / `جميع المستندات صالحة`).
  2. `PortalOverviewActions` (بانر داكن `#161616` في النهاري / `#1E1C1A` في الليلي بعنوان `Shipping operations`، ووصف مختصر، وزر `View requests` فاتح، وزر `+ New service request` بلون Corten؛ على الجوال يتم ترتيب الزرين عموديًا بعرض كامل).
  3. `DashboardMetricsCards` (شبكة `3×2` على الشاشات الكبيرة، `2` على التابلت، وعمود واحد على الجوال `390px`).
  4. `MyShipmentsCard` بعرض الصفحة الكامل (`w-full`).
  5. صف ثنائي الأعمدة (`xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]`): `RecentActivityFeed` + `PortalCompanyFile`.
  - إزالة `QuickUploadWidget` من `portal/page.tsx` (أو إبقاء المكون متاحًا للاستيراد دون عرضه هنا) ما لم يُطلب غير ذلك.
- **بطاقات المؤشرات (`DashboardMetricsCards.tsx`)**:
  - ضبط الشارات الدائرية في الزاوية (`ring-4 ring-app-canvas`)، واستبدال لون `violet` لبطاقة الفواتير بلون Corten دافئ، وضبط محاذاة سهم `ArrowUpRight` في LTR وRTL.
- **بطاقة شحناتي (`MyShipmentsCard.tsx`)**:
  - الترويسة: `My Shipments` + الوصف + شارات `X shipments` و`Y containers` + زر `Print matches`.
  - شريط البحث + مدخلات `From date` و`To date` + أزرار الفلترة السريعة (`All dates` مميز بلون داكن في النهاري أو أبيض/فاتح في الليلي).
  - الجدول (سطح المكتب): رأس دافئ `#F2EEE6` / `#262320`، عمود `BOOKING` و`INVOICE` بخط monospace ولون Corten.
  - الجوال (`< md`): عرض بطاقات مضغوطة داخل `My Shipments` (رقم الحجز + التاريخ في السطر الأول، المسار `Alexandria -> Jeddah` في السطر الثاني، ورقم الفاتورة في السطر الثالث).
- **ملف الشركة وسجل النشاط (`PortalCompanyFile` & `RecentActivityFeed.tsx`)**:
  - `PortalCompanyFile`: 3 صفوف بحواف دائرية وخلفيات دلالية ناعمة (`Approved`, `Pending review`, `Need renewal`) مع الأيقونة والعدد، متبوعة بزر `View documents` محدد بإطار بعرض كامل.
  - `RecentActivityFeed`: عنوان `Recent Activity Timeline` مع رابط `View all`، ونقاط زمنية ملونة بجانب كل حدث مع التوقيت على الطرف المقابل.

---

## الملفات المستهدفة (Target Files)

- `app/[locale]/portal/page.tsx`
- `components/portal/AccountHealthAlertBanner.tsx`
- `components/portal/PortalOverviewPanels.tsx`
- `components/portal/DashboardMetricsCards.tsx`
- `components/portal/MyShipmentsCard.tsx`
- `components/portal/RecentActivityFeed.tsx`

---

## معايير القبول (Acceptance Criteria)

- [ ] `MyShipmentsCard` يظهر بعرض كامل أسفل بطاقات المؤشرات الست مباشرة، يليه `RecentActivityFeed` و`PortalCompanyFile`.
- [ ] ألوان بطاقات المؤشرات الست متسقة مع لوحة ألوان التصميم الجديد دون درجات بنفسجية أو حلقات رمادية غريبة.
- [ ] `PortalCompanyFile` يعرض 3 صفوف حالة ملونة وزر `View documents` بعرض كامل.
- [ ] نسخة الجوال (`390px`) تعرض زرّي عمليات الشحن عموديًا وبطاقات المؤشرات في عمود واحد وشحناتي كبطاقات مدمجة بدون تمرير أفقي.
- [ ] النسخة العربية RTL تحافظ على اتجاه الأرقام والتواريخ وأكواد الحجز/الفاتورة بشكل سليم (`dir="ltr"` / `<bdi>`).

---

## نقاط التحقق (Verification)

- مقارنة بصرية لـ `/en/portal` و`/ar/portal` في Light وDark على Desktop (`1440px`) وMobile (`390px`).
- التأكد من عمل فلاتر التاريخ السريعة والبحث وزر `Print matches` بنفس السلوك السابق.
