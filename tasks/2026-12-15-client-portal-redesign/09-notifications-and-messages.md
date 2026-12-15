# CP-09 — الإشعارات ومركز المحادثات (Notifications & Messages)

- **الحالة:** `DONE`
- **الأولوية:** `P1`
- **الاعتماديات:** `CP-01`
- **شاشات Figma المرجعية:** `Client Portal / Notifications — Light & Dark`, `Client Portal / Messages — Light & Dark`

---

## الهدف (Objective)

تحديث واجهة صفحة الإشعارات (`/portal/notifications`) ومركز المحادثات (`/portal/chat`) لتتخلص من الألوان الزرقاء القديمة (`primary-50/40`, `primary-950/20`) وتتبع أسلوب القوائم الدافئة والنظيفة المعتمد في Figma.

---

## الفجوة الحالية مقارنة بالتصميم (Current Codebase Gap)

1. **`app/[locale]/portal/notifications/page.tsx`**:
   - تبويبات `All` و`Unread` تحتاج لتنسيق كبسولات واضح بحيث تكون الكبسولة النشطة بلون `--nl-accent-soft` وحدود ونص Corten.
   - عناصر الإشعارات غير المقروءة تستخدم حاليًا `border-primary-200 bg-primary-50/40 dark:border-primary-900/40 dark:bg-primary-950/20` (لون أزرق سماوي قديم)، بينما التصميم يعرض قائمة موحدة نظيفة بصفوف مفصولة بخطوط خفيفة (`divide-y`) وأيقونات دائرية دلالية (أخضر للمكتمل، أزرق للمعلومات، برتقالي/أحمر للتنبيه) مع تمييز خفيف دافئ لغير المقروء.
   - عناوين التواريخ المجمعة (`15 DEC 2026`) تظهر بخط صغير uppercase خافت، والوقت (`21:34`) محاذى للطرف المقابل.
2. **`app/[locale]/portal/chat/page.tsx` & `components/chat/ChatWorkspace.tsx`**:
   - `chat/page.tsx` لا يمرر `subtitle` إلى `PortalHeader`، بينما في تصميم Figma يظهر العنوان `Messages` وتحته الوصف `Keep every conversation with the Nile Link team together`.
   - في `ChatWorkspace`: لوحة المحادثات المقسمة إلى عمودين (قائمة المحادثات يمين/يسار مع حقل `Find a person or group...` + لوحة المحادثة الرئيسية وحالة الفراغ `A place for every conversation` / `Select a conversation from the list`) تحتاج لضبط خلفيات البطاقة الدافئة (`#FFFFFF` / `#1E1C1A`) والأيقونة المربعة الزرقاء الهادئة في حالة الفراغ.

---

## نطاق العمل والتفاصيل التنفيذية (Detailed Scope & UI Specs)

- **صفحة الإشعارات (`notifications/page.tsx`)**:
  - شريط علوي داخل `.nl-card`: أزرار `All` و`Unread` (الكبسولة النشطة بتعبئة `--nl-accent-soft` وحد Corten)، وزر `✓ Mark all as read` في الطرف المقابل.
  - تجميع زمني بعناوين تاريخ خافتة `uppercase` (`15 DEC 2026`).
  - صفوف الإشعارات داخل حاويات محددة أو قائمة مفصولة بفواصل خفيفة، مع أيقونة حالة دائرية (`CheckCircle2`, `Info`, `AlertTriangle`) ووقت بـ 24 ساعة في الطرف المقابل، واستبدال خلفية غير المقروء الزرقاء بلمسة دافئة `--nl-accent-soft/40`.
- **صفحة المحادثات (`chat/page.tsx` & `ChatWorkspace.tsx`)**:
  - تمرير `subtitle={ar ? "اجمع كل محادثاتك مع فريق نايل لينك في مكان واحد" : "Keep every conversation with the Nile Link team together"}` إلى `PortalHeader`.
  - ضبط التخطيط ثنائي الأجزاء داخل `.nl-card`: عمود القائمة بعرض ثابت (`~300px–340px` على سطح المكتب) مع حقل بحث `Find a person or group...` وحالة فارغة هادئة `Your conversations with the team will appear here`، ومنطقة المحادثة الفارغة بتوسط نظيف وأيقونة محادثة مربعة ناعمة مع العنوان `A place for every conversation`.
- **جرس الإشعارات بالهيدر (`NotificationBellPopover.tsx`)**:
  - التأكد من تناسق القائمة المنبثقة مع متغيرات `--nl-bg-card` و`--nl-border-default` في Light وDark.

---

## الملفات المستهدفة (Target Files)

- `app/[locale]/portal/notifications/page.tsx`
- `app/[locale]/portal/chat/page.tsx`
- `components/chat/ChatWorkspace.tsx`
- `components/portal/NotificationBellPopover.tsx`

---

## معايير القبول (Acceptance Criteria)

- [ ] عدم وجود أي كلاسات `primary-50` أو `primary-950` الزرقاء القديمة في صفحة الإشعارات.
- [ ] ترويسة المحادثات تعرض العنوان والوصف الفرعي وتخطيط اللوحة المقسمة متطابق في Light وDark.
- [ ] زر `Mark all as read` وفلتر `All` / `Unread` والبحث في المحادثات تعمل بشكل سليم.

---

## نقاط التحقق (Verification)

- فحص `/portal/notifications` (تبديل `All`/`Unread` وتحديد الكل كمقروء) و`/portal/chat` (حالة الفراغ وحالة وجود محادثات) في Light وDark.
