# CP-11 — مراجعة العربية RTL والجوال 390px وضمان الجودة (Arabic RTL, Mobile & QA Verification)

- **الحالة:** `IN_PROGRESS` (`tsc --noEmit` والاختبارات الآلية للبوابة نجحت؛ متبقي المراجعة البصرية الحية على المتصفح للـ RTL و390px)
- **الأولوية:** `P0`
- **الاعتماديات:** `CP-01` .. `CP-10`
- **شاشات Figma المرجعية:** `Client Portal / Dashboard · Arabic RTL — Light & Dark`, `Mobile / Dashboard — Light & Dark`, `Mobile / Service Requests — Light & Dark` وكافة شاشات بوابة العميل

---

## الهدف (Objective)

إجراء مراجعة شاملة للتجربة العربية (RTL)، ونسخة الجوال (`390px`)، وتباين الألوان في الوضعين النهاري والليلي، وتشغيل فحوصات الكود والاختبارات الآلية قبل اعتبار إعادة تصميم بوابة العميل مكتملة.

---

## نطاق المراجعة والاختبار (Verification Scope)

1. **التحقق من العربية والاتجاه (`Arabic RTL`)**:
   - مراجعة ملفات الترجمة (`messages/ar.json` و`messages/en.json`) لاستكمال أي نصوص جديدة أو محدثة ظهرت في تصميم Figma (مثل عناوين الأزرار، التسميات الجديدة، وصف البطاقات).
   - التأكد من تموضع الشريط الجانبي في اليمين بالنسخة العربية، وانعكاس الأيقونات الاتجاهية (`ChevronLeft`, `ArrowRight`, `ArrowUpRight`, `LogOut`) عبر `rtl:rotate-180` أو `rtl:-rotate-90`.
   - التأكد من إحاطة أرقام الحجوزات، أرقام الفواتير، أرقام التتبع، أرقام `UCR`، التواريخ، والمبالغ والعملات بوسم `<bdi dir="ltr">` حتى لا ينقلب ترتيبها داخل الجمل العربية.
   - التحقق من خط `IBM Plex Sans Arabic` في الوضع العربي.
2. **التحقق من الجوال (`390px` Viewport)**:
   - فحص كافة مسارات البوابة العشرة (`/portal`, `/portal/documents`, `/portal/requests`, `/portal/requests/new`, `/portal/requests/new/details`, `/portal/requests/[id]`, `/portal/quotes`, `/portal/financials`, `/portal/notifications`, `/portal/chat`, `/portal/profile`, `/portal/verification`) على عرض `390px`:
     - عدم وجود أي تمرير أفقي على مستوى الصفحة (`document.documentElement.scrollWidth <= window.innerWidth`).
     - مساحات لمس لا تقل عن `44px` للأزرار والروابط التفاعلية.
     - عدم تداخل المحتوى مع `MobileBottomNav` الثابت في الأسفل.
3. **التباين والثيم وحيادية الطباعة**:
   - التحقق من تباين النصوص والأزرار والشارات في كل من Light Mode (`#FBF9F5` / `#FFFFFF`) وDark Mode (`#121110` / `#1E1C1A`).
   - التحقق من أن `InvoiceDetailsModal` وتقارير `ProfessionalPrintPage` وملفات PDF المصدرة تحتفظ بمظهر الورقة البيضاء النقية في كلا الوضعين.
4. **الفحوصات الآلية (`Tests, Types, Lint`)**:
   - تشغيل فحص TypeScript (`npx tsc --noEmit`) وESLint واختبارات بوابة العميل الموجودة في `tests/` والتأكد من نجاحها كلها بعد آخر تعديل.

---

## الملفات المستهدفة (Target Files)

- `messages/ar.json`
- `messages/en.json`
- `tests/` (اختبارات مكونات ومسارات بوابة العميل ذات الصلة)

---

## معايير القبول (Acceptance Criteria)

- [ ] نجاح `100%` من مسارات البوابة العشرة بصريًا في الأوضاع الأربعة: `EN Light`, `EN Dark`, `AR Light`, `AR Dark` على Desktop (`1440px`) وMobile (`390px`).
- [ ] خلو كامل الصفحات من التمرير الأفقي غير المقصود أو النصوص المقطوعة أو انعكاس الأكواد والأرقام في العربية.
- [ ] نجاح `npx tsc --noEmit` والاختبارات الآلية للبوابة بعد إغلاق جميع المهام `CP-01`..`CP-10`.

---

## نقاط التحقق (Verification)

- توثيق لقطات أو تقرير الفحص النهائي في ملاحظات التنفيذ وتحديث حالة جميع التذاكر في `README.md` إلى `DONE`.
