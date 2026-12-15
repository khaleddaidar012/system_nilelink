# CP-04 — قائمة طلبات الخدمات ونسخة الجوال (Service Requests List & Mobile View)

- **الحالة:** `DONE`
- **الأولوية:** `P0`
- **الاعتماديات:** `CP-01`
- **شاشات Figma المرجعية:** `Client Portal / Service Requests — Light & Dark`, `Mobile / Service Requests — Light & Dark`

---

## الهدف (Objective)

تحديث شاشة طلبات الخدمات (`/portal/requests`) لتجميع الهيدر والفلاتر والجدول داخل حاوية موحدة أنيقة على سطح المكتب، وبناء عرض البطاقات المخصص للجوال (`390px`) مطابقًا لتصميم `Mobile / Service Requests`.

---

## الفجوة الحالية مقارنة بالتصميم (Current Codebase Gap)

1. **`app/[locale]/portal/requests/page.tsx`**:
   - حاليًا يظهر عنوان `Active Service Requests` والأزرار وحقل البحث والفلتر خارج الجدول كعناصر منفصلة فوق `.nl-table-panel`، بينما في Figma تقع كلها داخل **بطاقة واحدة موحدة** (عنوان + أزرار `+ New Service Request` و`Print matches`، ثم صف البحث وفلتر الحالة، ثم الجدول).
   - على الجوال (`< md`): الصفحة حاليًا تجبر الجدول على تمرير أفقي (`min-w-[720px]`) ولا توفر عرض البطاقات المكدسة المصمم خصيصًا لشاشة الجوال.
2. **أعمدة الجدول والشارات**:
   - تحتاج كبسولات تقدم الخدمات (`SERVICE TYPE`) لتنسيق مرقّم متراص: أخضر للمكتمل (`✓ 1. Inland transportation 4/4`)، أزرق للجاري (`1. Land freight 1/4`)، وحجر دافئ للمعلق/المقفل (`2. Customs clearance 0/5` مع أيقونة قفل).
   - رقم التتبع بلون Corten أحادي المسافة مع إظهار سطر ثانوي اختياري للفاتورة المرتبطة (`Invoice · 123456-11-01`).

---

## نطاق العمل والتفاصيل التنفيذية (Detailed Scope & UI Specs)

- **الحاوية الموحدة لسطح المكتب (`requests/page.tsx`)**:
  - وضع العنوان (`Active Service Requests` + الوصف) وأزرار الإجراءات (`+ New Service Request` بلون Corten و`Print matches` محدد بإطار) في أعلى البطاقة.
  - أسفلها مباشرة: حقل البحث `Search by title or reference` بعرض واسع، وبجانبه قائمة `All statuses`.
  - الجدول بخمسة أعمدة (`TRACKING NUMBER`, `SERVICE TYPE`, `SUBJECT`, `STATUS`, `TIMELINE`):
    - `TRACKING NUMBER`: رقم التتبع بلون Corten `font-mono` وأسفله مرجع الفاتورة بخط خافت إن وُجد.
    - `SERVICE TYPE`: قائمة عمودية لكبسولات المراحل المرقمة لكل خدمة (أخضر مع `✓` للمكتمل، أزرق للجاري، حجر دافئ مع أيقونة قفل للانتظار).
    - `STATUS`: كبسولات حالة واضحة (`Processing` أزرق، `Completed` أخضر، `Action Required` أحمر، `Document Under Review` كهرماني).
    - `TIMELINE`: زر محدد بإطار `View Milestones` يفتح `/portal/requests/[id]`.
- **عرض الجوال المخصص (`md:hidden` مطابق لـ `Mobile / Service Requests`)**:
  - عنوان `Active Service Requests`، تحته زر `+ New Service Request` بعرض كامل (`w-full`) بلون Corten، تحته حقل البحث `Search by title or reference` (مع إتاحة فلتر الحالة/الطباعة بشكل مرتب دون ازدحام).
  - قائمة بطاقات الطلبات: كل بطاقة تحتوي على (1) رقم التتبع بلون Corten في الطرف الأول وشارة الحالة في الطرف الثاني، (2) عنوان/موضوع الطلب بخط عريض، (3) كبسولات الخدمات المرقمة، (4) زر `View Milestones` محدد بإطار بعرض كامل في أسفل البطاقة.
- **الحفاظ على الوظائف الحالية**:
  - الإبقاء على مزامنة فلاتر الرابط (`q`, `status`) والتحديث اللحظي (`usePortalLiveRefresh`) وتقرير الطباعة (`ProfessionalPrintPage`).

---

## الملفات المستهدفة (Target Files)

- `app/[locale]/portal/requests/page.tsx`
- `components/portal/requests/ServiceProgress.tsx`

---

## معايير القبول (Acceptance Criteria)

- [ ] شاشة سطح المكتب تجمع الترويسة والفلاتر والجدول في حاوية `.nl-table-panel` واحدة مطابقة لتصميم Figma.
- [ ] عمود الخدمات يعرض الكبسولات المرقمة بألوان الحالة الصحيحة (مكتمل / جاري / بانتظار المرحلة السابقة).
- [ ] شاشة الجوال (`390px`) تعرض قائمة بطاقات مكدسة بدون جدول ذي تمرير أفقي.
- [ ] أزرار `+ New Service Request` و`Print matches` و`View Milestones` تعمل في Light/Dark وEN/AR.

---

## نقاط التحقق (Verification)

- فحص `/portal/requests` على `1440px` و`390px`، والتأكد من البحث والفلترة بالرابط (`?q=&status=`) ومعاينة الطباعة.
