# CP-03 — سجل المستندات القانونية للشركة (Legal Documents Registry)

- **الحالة:** `DONE`
- **الأولوية:** `P1`
- **الاعتماديات:** `CP-01`
- **شاشات Figma المرجعية:** `Client Portal / Legal Documents — Light & Dark`

---

## الهدف (Objective)

تحديث شاشة سجل المستندات القانونية (`/portal/documents`) لتطابق بطاقات التصميم الجديد في Figma (تخطيط عمودين واسع، أيقونات دافئة، زر رفع بلون Corten، وفلاتر منسقة).

---

## الفجوة الحالية مقارنة بالتصميم (Current Codebase Gap)

1. **`app/[locale]/portal/documents/page.tsx`**:
   - زر رفع المستندات يستخدم كلاسات قديمة `bg-primary-600 text-white hover:bg-primary-700` (أزرق سماوي) بدل لون العلامة الأساسي Corten (`.nl-action`).
2. **`components/portal/documents/DocumentTable.tsx`**:
   - شبكة البطاقات الحالية `sm:grid-cols-2 xl:grid-cols-3` (3 أعمدة على الشاشات الكبيرة)، بينما تصميم Figma يعرضها في **عمودين (2-column grid)** بمساحات داخلية أوسع وأكثر وضوحًا.
   - أيقونة المستند معروضة كأيقونة مسطحة بدون حاوية مربعة دافئة، وترتيب الأزرار والبيانات يحتاج لضبط ليتطابق مع النموذج.

---

## نطاق العمل والتفاصيل التنفيذية (Detailed Scope & UI Specs)

- **شريط الرأس العلوي للمستندات (`documents/page.tsx`)**:
  - بطاقة `Company Documents Registry` مع وصف `X of 20 documents registered` على اليسار، وزر `Upload Official Documents` بلون Corten `.nl-action` وأيقونة الرفع على اليمين.
  - شريط الملخص المدمج أسفله: `Approved documents X · Need renewal Y` في بطاقة رفيعة بحاوية أيقونة دافئة.
  - الحفاظ على منطقة الرفع القابلة للفتح والإغلاق `MultiFileUploadZone` متناسقة مع البطاقات الدافئة.
- **البحث والفلاتر (`DocumentTable.tsx`)**:
  - حقل بحث بعرض مرن (`Search documents by name or file...`)، وبجانبه قائمتا تصفية على شكل كبسولات: `All Categories` و`All Statuses`.
- **بطاقات المستندات (`DocumentTable.tsx`)**:
  - تحويل الشبكة إلى عمودين على التابلت وسطح المكتب (`grid-cols-1 md:grid-cols-2`) وعمود واحد على الجوال.
  - كل بطاقة تتضمن:
    1. حاوية مربعة ناعمة بلون `--nl-accent-soft` بداخلها أيقونة الملف بلون `--nl-accent`، وبجانبها اسم الملف (مثل `Import-Export License 2026.pdf`) وتحته الفئة والحجم (`Import / Export License · 1.24 MB`).
    2. شارة الحالة (`ExpiryStatusBadge`) مثل كبسولة خضراء `Valid (321d left)` أو تحذيرية/منتهية.
    3. صف تاريخين مفصول بحد علوي خفيف: `Issued` و`Expires`.
    4. أزرار إجراءات مدمجة بالأسفل: `Preview` و`Download` بإطار ناعم، مع الإبقاء على زر `Rejection reason` و`Renew` للحالات المستحقة.

---

## الملفات المستهدفة (Target Files)

- `app/[locale]/portal/documents/page.tsx`
- `components/portal/documents/DocumentTable.tsx`
- `components/portal/documents/MultiFileUploadZone.tsx`
- `components/portal/documents/RejectionReasonModal.tsx`
- `components/shared/ExpiryStatusBadge.tsx`

---

## معايير القبول (Acceptance Criteria)

- [ ] زر `Upload Official Documents` يستخدم لون Corten الأساسي `.nl-action` بدل الأزرق القديم.
- [ ] شبكة بطاقات المستندات تعرض عمودين على سطح المكتب وعمودًا واحدًا على الجوال مع أيقونة ملف داخل مربع ناعم.
- [ ] الفلاتر، المعاينة (`LiveDocumentViewerModal`)، التنزيل، ونافذة سبب الرفض تعمل كاملة في Light وDark وRTL.

---

## نقاط التحقق (Verification)

- فحص `/portal/documents` مع 3+ مستندات وحالات مختلفة (`approved`, `expiring_soon`, `rejected`) والتأكد من فتح منطقة الرفع والمعاينة.
