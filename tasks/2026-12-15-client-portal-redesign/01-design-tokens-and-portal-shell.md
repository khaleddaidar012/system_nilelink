# CP-01 — التوكنز وهيكلة البوابة والشريط الجانبي والرأس (Design Tokens & Portal Shell)

- **الحالة:** `DONE`
- **الأولوية:** `P0`
- **الاعتماديات:** لا يوجد
- **شاشات Figma المرجعية:** `Sidebar`, `Header`, `MobileBottomNav` عبر جميع شاشات Light / Dark / Arabic RTL / Mobile (`390px`)

---

## الهدف (Objective)

ضبط الأساس البصري لهيكل بوابة العميل (Portal Shell) وتوحيد الأسطح والبطاقات والشريط الجانبي والرأس وشريط التنقل السفلي للجوال لتطابق مواصفات نظام التصميم الجديد في Figma بدقة.

---

## الفجوة الحالية مقارنة بالتصميم (Current Codebase Gap)

1. **`components/internal-brand/components.css`**: الكلاسات `.nl-card` و`.nl-dialog` و`.nl-table-panel` تستخدم `background-color: var(--nl-surface)` الذي يشير إلى `--nl-bg-canvas` (`#FBF9F5` / `#121110`) بدل لون البطاقات المرتفع `--nl-bg-card` (`#FFFFFF` في النهاري و`#1E1C1A` في الليلي)، مما يجعل البطاقات تندمج مع خلفية الصفحة.
2. **`app/[locale]/portal/layout.tsx`**: يحتوي على طبقات إضاءة ضبابية زرقاء في الوضع الليلي (`bg-primary-500/10 blur-[130px]`، إلخ) تخالف الخلفية الدافئة النظيفة `#121110` في تصميم Figma.
3. **`components/portal/PortalSidebar.tsx`**:
   - العرض الحالي `w-64` (`256px`) بينما مواصفة Figma المحددة هي `264px`، بخلفية `#161616` وحد جانبي `1px solid #2C2825` وحشو `20px 14px` وتباعد `6px`.
   - بطاقة الشركة داخل الشريط الجانبي ما زالت تستخدم كلاسات قديمة (`bg-slate-50/90`, `border-slate-200/90`, `text-primary-600`) بدل سطح الحجر الدافئ (`#F2EEE6` في النهاري / `#262320` في الليلي).
   - شارات التنقل تحتاج لضبط ألوانها: شارة الإشعارات الزرقاء، وشارة `واتساب` الكهرمانية في `Communication Channels`، ورابط `Sign Out` بلون وردي خافت في الذيل.
4. **`components/portal/PortalHeader.tsx`**: يحتاج لضبط ارتفاع وتنسيق شريط الرأس على الجوال (`390px`) ليظهر في صفّين مدمجين (الصف الأول: عنوان الصفحة + شارة `Verified company`؛ الصف الثاني: أزرار `EN`، المحادثة، الإشعارات، الثيم، والأفاتار) مع الحفاظ على صف واحد مريح على سطح المكتب.
5. **`components/portal/MobileBottomNav.tsx`**: مراجعة تناسق الأيقونات والتبويبات الستة (`Home`, `Docs`, `Requests`, `Quotes`, `Invoices`, `Profile`) ومؤشر التبويب النشط بلون Corten (`#A4492A` / `#DF7B4F`).

---

## نطاق العمل والتفاصيل التنفيذية (Detailed Scope & UI Specs)

- **البطاقات والأسطح (`components.css` & `foundations.css`)**:
  - ربط `.nl-card` و`.nl-dialog` و`.nl-table-panel` بمتغير `--nl-bg-card` وحدود `--nl-border-default` (`1px solid #E6E0D5` / `#2C2825`).
  - استخدام `--nl-bg-surface` (`#F2EEE6` / `#161616`) للحاويات المدمجة (Inset boxes) ورؤوس الجداول، و`--nl-bg-subtle` (`#E8E2D7` / `#262320`) لحالات الـ hover والأشرطة الفرعية.
- **خلفية البوابة (`app/[locale]/portal/layout.tsx`)**:
  - إزالة طبقات `blur-[130px]` / `blur-[140px]` الزرقاء من الوضع الليلي والاعتماد على `--nl-bg-canvas` (`#121110`) مباشرة.
- **الشريط الجانبي (`PortalSidebar.tsx`)**:
  - عرض ثابت عند التوسيع `md:w-[264px]`، وخلفية `#161616`، وحد جانبي `border-inline-end: 1px solid #2C2825`، وحشو `py-5 px-3.5` وتباعد `gap-1.5` (`6px`).
  - شعار `NILE LINK LOGISTICS` في الأعلى مع زر الطي `<`.
  - بطاقة الشركة: خلفية `#F2EEE6` (Light) / `#262320` (Dark)، اسم الشركة، `Client ID · <code>` بخط mono، شارة `Verified company` الخضراء (`CompanyStatusBadge`)، ومؤشر `X of 20 documents registered` مع شريط التقدم.
  - العنصر النشط في القائمة بخلفية Corten `#A4492A` ونص أبيض دافئ `#F2EEE6`.
  - الإبقاء الكامل على منطق القفل (`isLocked`)، وتنبيه `under_review`، وتنبيه `unverified`، ورابط `/portal/verification`.
- **الرأس وشريط الجوال (`PortalHeader.tsx` & `MobileBottomNav.tsx`)**:
  - سطح الرأس متوافق مع `--nl-bg-surface` أو `--nl-bg-card` وحد سفلي `--nl-border-default`.
  - ضبط عناصر التحكم اليمنى: مبدّل اللغة، أيقونة المحادثة، جرس الإشعارات مع الشارة الحمراء، مؤشر `Live` الأخضر، مبدّل الثيم `Light / Dark`، وقائمة الحساب (`Moaz elShenawy · My account`).
  - على الجوال (`< md`): عرض صفين منظمين بدون التفاف عشوائي أو كسر للتخطيط، وتوحيد ارتفاع شريط التنقل السفلي `MobileBottomNav` مع مساحة الأمان السفلية.

---

## الملفات المستهدفة (Target Files)

- `app/globals.css`
- `components/internal-brand/foundations.css`
- `components/internal-brand/shell.css`
- `components/internal-brand/components.css`
- `components/portal/customer-workspace.css`
- `app/[locale]/portal/layout.tsx`
- `components/portal/PortalSidebar.tsx`
- `components/portal/PortalHeader.tsx`
- `components/portal/MobileBottomNav.tsx`
- `components/portal/CompanyStatusBadge.tsx`

---

## معايير القبول (Acceptance Criteria)

- [ ] البطاقات في الوضعين النهاري (`#FFFFFF` فوق `#FBF9F5`) والليلي (`#1E1C1A` فوق `#121110`) واضحة ومفصولة بصريًا بحدود ناعمة.
- [ ] عدم وجود أي هالات ضبابية زرقاء في خلفية الوضع الليلي لبوابة العميل.
- [ ] الشريط الجانبي بعرض `264px`، بلون `#161616`، وحد `1px solid #2C2825`، وبطاقة الشركة متوافقة مع التوكنز الدافئة.
- [ ] ترويسة الجوال (`390px`) تعرض العنوان وشارة الشركة في صف، وأدوات التحكم في صف مضغوط دون قصّ أو تمرير أفقي.
- [ ] شريط التنقل السفلي للجوال يبرز التبويب النشط بلون Corten ويعمل في الاتجاهين LTR وRTL.
- [ ] كافة حالات القفل (`unverified`, `under_review`, `inactive`) وطي الشريط الجانبي تعمل دون تغيير وظيفي.

---

## نقاط التحقق (Verification)

- فحص البوابة في Chrome DevTools على مقاس `1440×900` ومقاس `390×844` في الوضعين Light وDark وفي اللغتين EN وAR.
- التحقق من قيم CSS المحسوبة (`getComputedStyle`) للـ Sidebar (`264px`, `#161616`) والبطاقات (`#FFFFFF` / `#1E1C1A`).
