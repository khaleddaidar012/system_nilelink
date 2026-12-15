# CP-10 — ملف الشركة وتبويباته الفرعية الأربعة (Company Profile & Subtabs)

- **الحالة:** `DONE`
- **الأولوية:** `P1`
- **الاعتماديات:** `CP-01`
- **شاشات Figma المرجعية:**
  - `Client Portal / Company Profile — Light & Dark`
  - `Client Portal / Communication Channels — Light & Dark`
  - `Client Portal / Profile · Security & Credentials — Light & Dark`
  - `Client Portal / Profile · Document Compliance — Light & Dark`

---

## الهدف (Objective)

إعادة تصميم صفحة ملف الشركة والعمليات (`/portal/profile`) بما يشمل قسم الملخص المشترك العلوي والتبويبات الأربعة (`Corporate Legal Info`, `Communication Channels`, `Security & Credentials`, `Document Compliance & Expirations`) لتطابق شاشات Figma الأربع في الوضعين النهاري والليلي.

---

## الفجوة الحالية مقارنة بالتصميم (Current Codebase Gap)

1. **`app/[locale]/portal/profile/page.tsx`**:
   - التبويب النشط يُقرأ من `tabParam` عند التحميل الأولي فقط (`useState(...)`) دون مزامنة تفاعلية عند تنقل المستخدم بين `Company Profile` و`Communication Channels` من الشريط الجانبي (`/portal/profile?tab=channels`).
   - أزرار الحفظ والتبويبات وتصميم بطاقات كل تبويب تحتاج لضبط لتطابق الهوية البصرية الجديدة.
2. **`components/portal/profile/ShipmentServicesSummary.tsx`**:
   - البطاقات الثلاث العلوية (`TOTAL OPERATIONS / SHIPMENTS`, `ACTIVE OPERATIONS IN TRANSIT`, `COMPLETED DELIVERIES`) وبطاقة `Subscribed Logistics Services` (`View All Services >`) تحتاج لتنسيق شبكة `2×2` بخلفيات دافئة (`--nl-bg-surface` `#F2EEE6` / `#161616`) وأيقونة زرقاء ناعمة وعلامة `Active Service`.
3. **`components/portal/profile/ExpiringDocumentsList.tsx`**:
   - تحتاج لمواءمة بطاقة `Expiring Soon Documents` مع زر `Manage Registry` في الرأس وصفوف المستندات الدافئة التي تعرض أيقونة خضراء، واسم الملف مع شارة الفئة (`COMMERCIAL REGISTER`, `LICENSE`, `TAX CARD`)، وتاريخ الانتهاء، وكبسولة `X Days Remaining`، وزر `Renew File` بلون Corten.

---

## نطاق العمل والتفاصيل التنفيذية (Detailed Scope & UI Specs)

- **القسم العلوي المشترك (`ShipmentServicesSummary.tsx` & `profile/page.tsx`)**:
  - 3 بطاقات مؤشرات (`TOTAL OPERATIONS / SHIPMENTS`, `ACTIVE OPERATIONS IN TRANSIT`, `COMPLETED DELIVERIES`) بحاويات أيقونات دلالية (أزرق، كهرماني، أخضر).
  - بطاقة `Subscribed Logistics Services` مع رابط `View All Services >` وشبكة `2×2` من صناديق الخدمات الدافئة (`--nl-bg-surface`) وأيقونة زرقاء ووصف `Active Service`.
  - شريط التبويبات الأربعة على شكل كبسولات: `Corporate Legal Info`، `Communication Channels`، `Security & Credentials`، `Document Compliance & Expirations` (مع شارة عدد كهرمانية). الكبسولة النشطة تستخدم خلفية `--nl-accent-soft` وحد `--nl-accent`.
  - مزامنة `activeTab` عبر `useEffect` مع `searchParams.get("tab")` لتعمل روابط الشريط الجانبي بسلاسة.
- **التبويب 1: `Corporate Legal Info`**:
  - بطاقة `Official Commercial Registry & Tax Data` مع شارة خضراء `✓ Verified Entity`.
  - حقول ثنائية الأعمدة: الحقول المقفولة (`Commercial Register No. (Locked)*`, `Tax Card No. (Locked)*`) بخلفية `--nl-bg-surface` وأيقونة قفل في الطرف، وزر `✓ Save Company Changes` بلون Corten.
- **التبويب 2: `Communication Channels`**:
  - بانر معلوماتي أزرق ناعم: `At Least One Channel Verified & Active` مع الشرح.
  - بطاقتان متجاورتان: `Corporate Work Email` (بشارة `✓ Verified` خضراء) و`WhatsApp Business Notifications` (بشارة `Not Verified` وزر `→ Verify Now` بلون Corten عند عدم التوثيق).
- **التبويب 3: `Security & Credentials`**:
  - بطاقتان مكدستان:
    1. `Authorized Manager & Username` (Login Username*، First Name/Last Name، Business Email مع شارة `Verified`، Mobile Phone / WhatsApp مع شارة `Pending`، وزر `Save Username & Contact` بعرض كامل بلون Corten).
    2. `Change Password` (الحقول الثلاثة + `PasswordRequirements` + زر `Update Password` بعرض كامل بلون Corten).
- **التبويب 4: `Document Compliance & Expirations` (`ExpiringDocumentsList.tsx`)**:
  - ترويسة `Expiring Soon Documents` ووصف `Sorted in strict ascending order of urgency (closest expiry first)` وزر `Manage Registry` على الطرف المقابل.
  - صفوف مدمجة دافئة لكل مستند مع كبسولة `X Days Remaining` وزر `Renew File` بلون Corten.

---

## الملفات المستهدفة (Target Files)

- `app/[locale]/portal/profile/page.tsx`
- `components/portal/profile/ShipmentServicesSummary.tsx`
- `components/portal/profile/ExpiringDocumentsList.tsx`

---

## معايير القبول (Acceptance Criteria)

- [ ] التنقل بين `Company Profile` و`Communication Channels` من الشريط الجانبي يبدّل التبويب النشط فورًا.
- [ ] كل تبويب من التبويبات الأربعة يطابق شاشة Figma المقابلة له في Light وDark.
- [ ] الحقول المقفولة تعرض مظهرًا بصريًا مقفولًا وأيقونة القفل بوضوح، وإجراءات حفظ البيانات وتغيير كلمة المرور وتوثيق القنوات تعمل دون أخطاء.

---

## نقاط التحقق (Verification)

- فحص `/portal/profile` عبر التبويبات الأربعة (`corporate`, `channels`, `security`, `compliance`) واختبار رابط الشريط الجانبي `/portal/profile?tab=channels`.
