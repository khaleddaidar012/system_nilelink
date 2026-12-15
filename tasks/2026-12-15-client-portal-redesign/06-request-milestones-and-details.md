# CP-06 — تفاصيل الطلب ومراحل التنفيذ والخدمات المطلوبة (Request Milestones & Details)

- **الحالة:** `DONE`
- **الأولوية:** `P1`
- **الاعتماديات:** `CP-01`
- **شاشات Figma المرجعية:** `Client Portal / Request Milestones — Light & Dark`

---

## الهدف (Objective)

تحديث شاشة تفاصيل الطلب ومراحل التنفيذ (`/portal/requests/[id]`) لتعرض خطوات كل خدمة بشكل بصري واضح (شريط تقدم أفقي للخدمات المكتملة أو الجارية، وقائمة مراحل عمودية للخدمات المنتظرة) وبطاقة ملخص `Requested Services` ثلاثية الأعمدة.

---

## الفجوة الحالية مقارنة بالتصميم (Current Codebase Gap)

1. **`app/[locale]/portal/requests/[id]/page.tsx`**:
   - البطاقة العلوية للطلب تحتاج لضبط بصري لعرض رقم التتبع بلون Corten أحادي المسافة بجانبه كبسولة الحالة (`Processing`، إلخ)، وأسفله عنوان الطلب، مع زر `‹ Back to requests` في الطرف المقابل.
   - في تصميم Figma، تظهر بطاقات المراحل المرقمة (`1. Inland transportation`, `2. Customs clearance`, `3. Air freight`) بعرض واضح وبطاقة `Requested Services` بالأسفل كشبكة 3 أعمدة.
2. **`components/portal/requests/ServiceProgress.tsx` & `RequestTimeline.tsx`**:
   - تحتاج لمواءمة الشكل الجديد الموضح في `Client Portal / Request Milestones`:
     - عنوان مرقّم لكل خدمة (`1. Inland transportation`) وتحته وصف التقدم (`Completed · 4/4` أو `Ready to start · 0/5` أو `Awaiting Customs clearance · 0/4`).
     - **داخل كل بطاقة خدمة**: صندوق داخلي دافئ (`--nl-bg-surface` في النهاري `#F2EEE6` / `#161616` في الليلي) بحواف ناعمة:
       - للخدمة المكتملة/النشطة: عنوان الخدمة + شريط تقدم أفقي بلون Corten + المحطات الأربعة مرصوصة أفقيًا بأيقونة صح خضراء (`Container pickup from port`, `Arrival at factory`, `Departure from factory`, `Return to port`).
       - للخدمات التالية: قائمة عمودية واضحة بالمراحل (`Obtaining UCR number`, `Opening import certificate (Form 46)`, إلخ) مع دوائر حالة دائرية.
   - بطاقة **`Requested Services`** بالأسفل: شبكة من 3 بطاقات فرعية بلون `--nl-bg-surface` تعرض اسم الخدمة، شارة الحالة (`Completed` أخضر / `Not started` كهرماني)، وتفاصيل `Container type` و`Origin / Pickup` و`Destination / Delivery`.

---

## نطاق العمل والتفاصيل التنفيذية (Detailed Scope & UI Specs)

- **شريط ملخص الطلب العلوي (`requests/[id]/page.tsx`)**:
  - Header بعنوان `Request <trackingNumber>` مع `Verified company` والوصف `subject`.
  - بطاقة الرأس العلوية: رقم التتبع بلون Corten + شارة الحالة + عنوان الموضوع، وزر `‹ Back to requests` على اليمين (أو اليسار في RTL).
- **بطاقات مراحل الخدمات (`ServiceProgress.tsx`)**:
  - لكل خدمة في `visibleServices`:
    - بطاقة `.nl-card` تحتوي على العنوان المرقم + ملخص العد (`4/4`, `0/5`, `0/4`).
    - صندوق داخلي بلون `--nl-bg-surface` وحدود `--nl-border-default`:
      - عندما تكون الخدمة مكتملة أو قيد التنفيذ الفعلي: شريط تقدم Corten أفقي مع محطات أفقية متجاوبة (تلتف بمرونة على الشاشات الصغيرة).
      - للخدمات المنتظرة أو التي تحتوي أكثر من 4 خطوات: قائمة مراحل عمودية نظيفة.
- **بطاقة `Requested Services` السفلية**:
  - شبكة متجاوبة `grid-cols-1 md:grid-cols-3 gap-3` داخل `.nl-card` تعرض لكل خدمة: العنوان، شارة الحالة، وصفوف البيانات (`Container type`, `Origin / Pickup`, `Destination / Delivery`).
- **الإبقاء على الأقسام الشرطية**:
  - قسم قبول عرض السعر (`QuoteServiceSelector`) إن وُجد عرض غير مقبول، قسم `UCRSection`، `FinalShipmentDocuments`، رفع/عرض المستندات، و`RequestInvoices` — كلها تستخدم نفس متغيرات `.nl-card` و`--nl-bg-surface` بدون تكسير للوظائف.

---

## الملفات المستهدفة (Target Files)

- `app/[locale]/portal/requests/[id]/page.tsx`
- `components/portal/requests/ServiceProgress.tsx`
- `components/portal/requests/RequestTimeline.tsx`
- `components/portal/requests/RequestTracking.tsx`
- `components/portal/requests/UCRSection.tsx`
- `components/portal/requests/FinalShipmentDocuments.tsx`

---

## معايير القبول (Acceptance Criteria)

- [ ] عرض المراحل المرقمة داخل حاويات دافئة (`--nl-bg-surface`) في الوضعين النهاري والليلي.
- [ ] عرض شريط التقدم الأفقي والمحطات للخدمة المكتملة/النشطة وقائمة الخطوات للخدمات التالية.
- [ ] بطاقة `Requested Services` بالأسفل تعرض 3 أعمدة متجاوبة بحقول النوع والمنشأ والوجهة.
- [ ] عمل إجراءات عرض السعر وUCR ورفع المستندات والتحديث اللحظي دون أي تراجع.

---

## نقاط التحقق (Verification)

- فحص طلب يحتوي 3 خدمات (واحدة مكتملة `4/4` واثنتان بانتظار التنفيذ) في `/en/portal/requests/[id]` و`/ar/portal/requests/[id]` في Light وDark.
