# CP-08 — الماليات والفواتير ونافذة معاينة الفاتورة (Financials & Invoice Preview Modal)

- **الحالة:** `DONE`
- **الأولوية:** `P0`
- **الاعتماديات:** `CP-01`
- **شاشات Figma المرجعية:** `Client Portal / Financials — Light & Dark`, `Client Portal / Invoice Preview (modal) — Light & Dark`

---

## الهدف (Objective)

إعادة تصميم صفحة الماليات والفواتير (`/portal/financials`) ونافذة معاينة الفاتورة (`InvoiceDetailsModal`) لتطابق Figma بدقة: بطاقات الملخص المالي، شريط كشف الحساب الموحد، جدول الفواتير بأشرطة السداد، وإطار معاينة الفاتورة المزدوج (إطار متكيف مع Light/Dark حول ورقة فاتورة بيضاء مستقلة).

---

## الفجوة الحالية مقارنة بالتصميم (Current Codebase Gap)

1. **`app/[locale]/portal/financials/page.tsx` & `FinancialsToolbar.tsx`**:
   - صف أدوات كشف الحساب (`Statement from`, `To date`, `Currency`, `Account statement PDF`, `Preview statement`, `Preview / print matches`) يحتاج لتنظيم أدق لمنع التمدد الزائد أو الالتفاف غير المتوازن في الشاشات المتوسطة، مع تحويل زر `Account statement PDF` إلى زر Corten الأساسي (`.nl-action`)، والأزرار الأخرى إلى أزرار محددة بإطار.
2. **`components/portal/financials/FinancialsSummaryCards.tsx`**:
   - مواءمة بطاقات `TOTAL INVOICED VALUE`، و`TOTAL PAID`، و`TOTAL REMAINING` مع العناوين uppercase، والأرقام العريضة، والنصوص الفرعية (`4 Invoices`, `Payments received`, `Outstanding balance`)، وحاويات الأيقونات (أزرق، أخضر، أحمر ناعم).
3. **`components/portal/financials/InvoicesTable.tsx`**:
   - ضبط عرض رقم الفاتورة بلون Corten أحادي المسافة مع رقم عرض السعر أو الشحنة تحته بخط خافت، وعمود `PAYMENT` الذي يعرض شريط التقدم الرفيع ونص `0% Paid · 165,000.00 EGP remaining`، وعمود `ACTIONS` بزرّي `View` و`PDF`.
4. **`components/portal/financials/InvoiceDetailsModal.tsx` & `InvoiceLivePreview.tsx`**:
   - تصميم Figma (`Client Portal / Invoice Preview (modal) — Light & Dark`) يوضح تفاصيل مهمة:
     - **إطار المودال العلوي (Modal Chrome)** يتغير حسب الثيم: شريط علوي دافئ (`#F2EEE6` في النهاري / `#161616` في الليلي) يضم على اليسار شارة الحالة (`PUBLISHED`) ونسبة السداد (`0% Paid` + شريط تقدم)، وعلى اليمين 3 أزرار (`Copy Link`, `Print`, وزر أزرق بارز `Download PDF`)، مع زر إغلاق دائري `×` عائم في الزاوية الخارجية.
     - **ورقة الفاتورة الداخلية** تبقى دائمًا **بيضاء نقية (`#FFFFFF`) بحبر داكن (`#161616`)** في كلا الوضعين: شعار `[N] Nile Link Logistics` باللون Corten، عنوان `LOGISTICS SERVICE INVOICE` بلون Corten، صندوق معلومات `SHIPMENT & CUSTOMER DETAILS` بخلفية بيج دافئة (`#F2EEE6`)، جدول `FINANCIAL BREAKDOWN` برأس `#F2EEE6`، وصندوق `Total Amount` باللون الدافئ في الأسفل مع تذييل الشركة.

---

## نطاق العمل والتفاصيل التنفيذية (Detailed Scope & UI Specs)

- **بطاقات الملخص المالي (`FinancialsSummaryCards.tsx`)**:
  - شبكة 3 أعمدة: `TOTAL INVOICED VALUE`, `TOTAL PAID`, `TOTAL REMAINING` بتباعد وأحجام خطوط متطابقة مع Figma.
- **بطاقة الفواتير وكشف الحساب (`financials/page.tsx` & `FinancialsToolbar.tsx` & `InvoicesTable.tsx`)**:
  - الصف 1: بحث `Search invoice #...` + قائمة `All Statuses`.
  - الصف 2: حقول `Statement from`، `To date`، `Currency` (`EGP`/`USD`/`EUR`)، زر `Account statement PDF` بلون Corten، زر `Preview statement`، وزر `Preview / print matches` على خط واحد منظم يلتف بسلاسة على الشاشات الأصغر.
  - الجدول (7 أعمدة): `INVOICE #`, `ISSUE DATE`, `DUE DATE`, `TOTAL`, `PAYMENT`, `STATUS`, `ACTIONS` (`View` و`PDF`).
- **نافذة معاينة الفاتورة (`InvoiceDetailsModal.tsx` & `InvoiceLivePreview.tsx`)**:
  - تحويل رأس شريط الأدوات داخل المودال ليعكس ثيم البوابة (Light `#F2EEE6` / Dark `#1E1C1A` و`#161616`) مع خلفية معتمة مريحة للمودال وزر `×` دائري عائم في الأعلى.
  - التأكد من أن ورقة الفاتورة نفسها معزولة عن `.dark` (`bg-white text-[#161616]`) وتستخدم ألوان Figma الدقيقة (`#F2EEE6` لصناديق التفاصيل ورأس الجدول وإجمالي المبلغ، و`#A4492A` للعنوان والعلامة).

---

## الملفات المستهدفة (Target Files)

- `app/[locale]/portal/financials/page.tsx`
- `components/portal/financials/FinancialsSummaryCards.tsx`
- `components/portal/financials/FinancialsToolbar.tsx`
- `components/portal/financials/InvoicesTable.tsx`
- `components/portal/financials/InvoiceStatusBadge.tsx`
- `components/portal/financials/InvoiceDetailsModal.tsx`
- `components/portal/financials/InvoiceLivePreview.tsx`

---

## معايير القبول (Acceptance Criteria)

- [ ] بطاقات الملخص وشريط كشف الحساب وجدول الفواتير مطابقة لتصميم Figma في Light وDark بدون قصّ أفقي على سطح المكتب.
- [ ] مودال الفاتورة يظهر الشريط العلوي بثيم الواجهة، بينما ورقة الفاتورة تظل بيضاء نقية بصندوق تفاصيل بيج `#F2EEE6` في الوضعين Light وDark.
- [ ] أزرار `Copy Link` و`Print` و`Download PDF` وتنزيل كشف الحساب `Account statement PDF` و`Preview statement` تعمل جميعها بشكل سليم.

---

## نقاط التحقق (Verification)

- فحص `/portal/financials` وفتح `InvoiceDetailsModal` في Light Mode وDark Mode، والتحقق من كشف الحساب PDF ومعاينة الطباعة.
