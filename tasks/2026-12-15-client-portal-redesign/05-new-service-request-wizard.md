# CP-05 — معالج إنشاء طلب خدمة جديد (الخطوة 1 و2) (New Service Request Wizard)

- **الحالة:** `DONE`
- **الأولوية:** `P1`
- **الاعتماديات:** `CP-01`
- **شاشات Figma المرجعية:** `Client Portal / New Service Request · Step 1 — Light & Dark`, `Client Portal / New Service Request · Step 2 — Light & Dark`

---

## الهدف (Objective)

إعادة تنسيق رحلة إنشاء طلب خدمة جديد عبر خطوتي المعالج (`/portal/requests/new` و`/portal/requests/new/details`) لتطابق بطاقات التصميم الدافئ في Figma من حيث شريط الخطوات، شبكة الخدمات الثنائية، وتنظيم بطاقات نموذج التفاصيل.

---

## الفجوة الحالية مقارنة بالتصميم (Current Codebase Gap)

1. **`app/[locale]/portal/requests/new/page.tsx` (الخطوة 1 — `Select a Service`)**:
   - الشبكة الحالية تستخدم 3 أعمدة (`lg:grid-cols-3`) بينما تصميم Figma يعرض الخدمات السبع في **شبكة من عمودين (`sm:grid-cols-2`)** ببطاقات أوسع وأوضح.
   - حالة الاختيار الحالية تضع دائرة صغيرة في الزاوية (`Check`), بينما تصميم Figma يعرض كبسولة كاملة **`✓ Selected`** بلون Corten في الزاوية العلوية، مع خلفية `--nl-accent-soft` (`#F2E2D9` / `#3A2419`) وحدود Corten واضحة.
   - عنوان الصفحة في الرأس وفق التصميم: `Select a Service` ووصف `Choose the type of logistics operation you need.`، مع زر `→ Continue to Details`.
2. **`components/portal/requests/RequestWizardSteps.tsx`**:
   - يحتاج لتوحيد شكله داخل بطاقة بيضاء/داكنة بحواف ناعمة ومؤشر مرقم دائري (`1 Choose services` بلون Corten عند النشاط أو أخضر `✓` عند الاكتمال، و`2 Request details`).
3. **`app/[locale]/portal/requests/new/details/page.tsx` و`request-forms.css` (الخطوة 2 — `Request Details`)**:
   - مراجعة وتنظيم النموذج في بطاقات مستقلة ومنفصلة بوضوح كما في Figma:
     - بطاقة `General Information` (Subject*, Description*, صفوف ثنائية: Origin/Destination، Operation Type/Container type، Weight (kg)/Container size، ثم حقل كامل العرض `Number of containers*`).
     - بطاقات ديناميكية لكل خدمة مختارة (مثل `Sea Freight Details`, `Customs Clearance Details` بحقل `Additional Notes`).
     - بطاقة `Shipment Invoice` الاختيارية مع زر `Upload shipment invoice` بلون Corten.
     - بطاقة `Selected services` السفلية التي تعرض شرائح الخدمات المختارة بلون `--nl-accent-soft` وزر `← Back` وزر `Submit Request` بلون Corten.

---

## نطاق العمل والتفاصيل التنفيذية (Detailed Scope & UI Specs)

- **شريط خطوات المعالج (`RequestWizardSteps.tsx`)**:
  - بطاقة `.nl-card` تحتوي على خطوتين موزعتين أفقيًا: دائرة برقم الخطوة (Corten للخطوة النشطة، أخضر بأيقونة صح للخطوة المكتملة، حجر خافت للخطوة القادمة) مع النص المحاذي.
- **الخطوة 1 (`requests/new/page.tsx`)**:
  - شريط إجراءات أعلى الشبكة يعرض عدد الخدمات المختارة (`2 service(s) selected`) وزر `→ Continue to Details` بلون Corten.
  - شبكة من عمودين (`grid-cols-1 sm:grid-cols-2 gap-4`) للبطاقات السبع: `Sea Freight`, `Air Freight`, `Land Freight`, `Customs Clearance`, `Warehousing & Storage`, `Inland Transportation`, `General Logistics Inquiry`.
  - إزالة ألوان الـ rainbow/inline المتفرقة واستبدالها بحاوية أيقونة موحدة هادئة في الوضع غير المحدد، وخلفية `--nl-accent-soft` + حد `--nl-accent` + كبسولة `✓ Selected` عند التحديد.
- **الخطوة 2 (`requests/new/details/page.tsx` & `request-forms.css`)**:
  - تنسيق الحقول والـ labels والقوائم المنسدلة بمتغيرات `--nl-bg-card` / `--nl-bg-surface` / `--nl-border-default` لضمان تباين ممتاز في الوضعين النهاري والليلي.
  - الحفاظ على `ContainerCountPicker` ومنطق التحقق ورفع فاتورة الشحنة الاختيارية كما هو.

---

## الملفات المستهدفة (Target Files)

- `app/[locale]/portal/requests/new/page.tsx`
- `app/[locale]/portal/requests/new/details/page.tsx`
- `components/portal/requests/RequestWizardSteps.tsx`
- `components/portal/requests/ContainerCountPicker.tsx`
- `components/portal/requests/request-forms.css`

---

## معايير القبول (Acceptance Criteria)

- [ ] الخطوة 1 تعرض بطاقات الخدمات في شبكة عمودين، وتظهر كبسولة `✓ Selected` عند التحديد في Light وDark.
- [ ] الخطوة 2 تعرض البطاقات المفصولة (`General Information`، تفاصيل كل خدمة، `Shipment Invoice`، و`Selected services` مع أزرار `Back` و`Submit Request`).
- [ ] حفظ الاختيارات عبر query params (`?services=...`) وإرسال الطلب يعملان بدون أخطاء.

---

## نقاط التحقق (Verification)

- تجربة اختيار خدمتين في الخطوة 1 والانتقال للخطوة 2 والعودة وتعديل الاختيار ثم إرسال طلب تجريبي في Light/Dark وAR/EN.
