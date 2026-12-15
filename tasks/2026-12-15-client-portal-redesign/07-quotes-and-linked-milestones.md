# CP-07 — عروض الأسعار ومراحل الطلبات المرتبطة (Quotes & Linked Milestones)

- **الحالة:** `DONE`
- **الأولوية:** `P1`
- **الاعتماديات:** `CP-01`, `CP-06`
- **شاشات Figma المرجعية:** `Client Portal / Quotes — Light & Dark`

---

## الهدف (Objective)

تنسيق صفحة عروض الأسعار (`/portal/quotes`) لتطابق شاشة Figma: بطاقات الملخص الثلاثية، دمج زر `Preview / print matches` داخل ترويسة بطاقة جدول العروض، تنسيق جدول العروض، وتحديث بطاقات المراحل المرتبطة بالطلبات في أسفل الصفحة.

---

## الفجوة الحالية مقارنة بالتصميم (Current Codebase Gap)

1. **`app/[locale]/portal/quotes/page.tsx`**:
   - زر `Preview / print matches` يظهر حاليًا فوق `.nl-table-panel` كزر معزول في سطر منفرد (`<div className="flex justify-end">`)، بينما في تصميم Figma يقع **داخل ترويسة بطاقة `Shipping quotes`** في الركن المقابل للعنوان والوصف (`8 quotes sent to your company`).
   - في أسفل الصفحة، كل طلب مرتبط بعرض مقبول يعرض `RequestTracking` بصيغة أبسط من التصميم؛ تصميم Figma يعرض بطاقة بعنوان `Request 123456-16 · Milestones` مع مرجع العرض `Linked to NL-QT-2026-000010`، كبسولة حالة (`Partially accepted`) على اليمين، وشبكة من عمودين لمربعات المراحل الدافئة (`1. Inland transportation` `Completed · 4/4` و`2. Sea Freight` `Ready to start · 0/6`).
2. **`components/portal/quotes/QuoteSummaryCards.tsx`**:
   - ضبط تنسيق البطاقات الثلاث (`TOTAL QUOTES`, `PENDING`, `ACCEPTED`) بعناوين uppercase خافتة، أرقام كبيرة، وأيقونات دائرية/مربعة ملونة في الطرف (أزرق، كهرماني، أخضر).
3. **`components/portal/quotes/QuotesTable.tsx` & `QuotesToolbar.tsx`**:
   - رقم العرض `QUOTE #` بلون Corten أحادي المسافة، شارات الحالة (`Partially accepted` أزرق ناعم، `Accepted` أخضر ناعم)، وزر `View` بإطار ناعم.

---

## نطاق العمل والتفاصيل التنفيذية (Detailed Scope & UI Specs)

- **بطاقات الملخص (`QuoteSummaryCards.tsx`)**:
  - 3 بطاقات متساوية: `TOTAL QUOTES` (أيقونة زرقاء)، `PENDING` (أيقونة ساعة كهرمانية)، `ACCEPTED` (أيقونة صح خضراء) داخل `.nl-card`.
- **بطاقة جدول عروض الأسعار (`quotes/page.tsx`, `QuotesToolbar.tsx`, `QuotesTable.tsx`)**:
  - ترويسة البطاقة: العنوان `Shipping quotes` + عدد العروض `X quotes sent to your company` في جهة، وزر `Preview / print matches` في الجهة المقابلة.
  - صف البحث والفلتر: حقل البحث `Search quote # or request #...` + قائمة `All Statuses`.
  - الجدول (6 أعمدة): `QUOTE #`, `REQUEST #`, `CREATED DATE`, `VALID UNTIL`, `STATUS`, `ACTIONS` (زر `View` يفتح `QuoteDetailsModal`).
- **بطاقات المراحل المرتبطة (`quotes/page.tsx` & `RequestTracking.tsx`)**:
  - ترويسة البطاقة: رابط `Request <no> · Milestones` + سطر فرعي `Linked to <quoteNumber>` + شارة حالة العرض في الطرف المقابل.
  - شبكة عمودين (`grid-cols-1 md:grid-cols-2 gap-4`) داخل البطاقة: كل خدمة داخل حاوية دافئة `--nl-bg-surface` تعرض اسم الخدمة المرقم، شارة الحالة الصغيرة (`Completed · 4/4` أخضر / `Ready to start · 0/6` أزرق)، وقائمة المراحل بنقاط/علامات صح.
- **الطباعة والنافذة المنبثقة**:
  - الحفاظ على `QuoteDetailsModal` و`ProfessionalPrintPage` بكامل خصائص القبول/الرفض والقبول الجزئي للخدمات.

---

## الملفات المستهدفة (Target Files)

- `app/[locale]/portal/quotes/page.tsx`
- `components/portal/quotes/QuoteSummaryCards.tsx`
- `components/portal/quotes/QuotesToolbar.tsx`
- `components/portal/quotes/QuotesTable.tsx`
- `components/portal/quotes/QuoteStatusBadge.tsx`
- `components/portal/quotes/QuoteDetailsModal.tsx`
- `components/portal/requests/RequestTracking.tsx`

---

## معايير القبول (Acceptance Criteria)

- [ ] زر `Preview / print matches` موضوع داخل ترويسة بطاقة `Shipping quotes` وليس في سطر منفصل فوقها.
- [ ] جدول العروض يظهر رقم العرض بلون Corten وكبسولات `Partially accepted` و`Accepted` بوضوح في Light وDark.
- [ ] قسم `Request · Milestones` بالأسفل يعرض الخدمات في عمودين بحاويات دافئة (`--nl-bg-surface`) وشارات عدّ المراحل.
- [ ] قبول/رفض العروض عبر `QuoteDetailsModal` ومعاينة الطباعة يعملان دون تغيير في منطق الأعمال.

---

## نقاط التحقق (Verification)

- فحص `/portal/quotes` مع عروض مقبولة جزئيًا وكليًا، وفتح `QuoteDetailsModal`، وتجربة زر `Preview / print matches`.
