# تجربة دعوات عروض الأسعار وتنظيم البريد

## ما الذي يتغير؟

داخل `/ar/admin/quotes` أو `/en/admin/quotes` يوجد قسم «عروض أسعار لعملاء بدون حساب». جهّز العرض وحدد بريد المستلم والخدمات والأسعار ومدة الصلاحية، ثم اضغط «حفظ وتجهيز رابط التسجيل». ضع الرابط في رد الإيميل للعميل. نسخ الرابط ليس إرسالًا للبريد.

الرابط يفتح شاشة تعريف فقط. بعد تسجيل العميل وتوثيق نفس البريد ينتقل إلى تفاصيل عرضه تلقائيًا. توثيق البريد لا يعتمد الشركة ولا يتجاوز متطلبات المستندات أو التشغيل. يمكن للحساب المسجل الموثق استلام الدعوة مباشرةً بشرط تطابق البريد. البريد المختلف يُرفض دون كشف تفاصيل العرض.

الدعوة منتهية الصلاحية تحتاج عرضًا جديدًا. «إنشاء رابط بديل» للعرض الساري يلغي رابطه السابق؛ بعد ربط العرض بحساب العميل لا يعاد إصدار دعوة له. لا تحفظ رموز الدعوات في سجلات عامة أو صور منشورة.

## تجربة محلية دون إرسال بريد

1. استخدم `wrangler.d1.local.jsonc` فقط، ومعه `--local`. معرّف القاعدة صفر ولا يشير إلى الإنتاج.
2. طبّق migrations المحلية. شغّل:
   `node --import ./tests/d1/register-typescript.mjs scripts/d1/quotation-invitation-fixture.mjs`
3. طبّق الملف الناتج فقط على القاعدة المحلية:
   `node node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config wrangler.d1.local.jsonc --file .private/quotation-invitations/local-fixture.sql`
4. شغّل dev مع `DATABASE_PROVIDER=d1` و`D1_MIGRATION_PREVIEW=true` و`EMAIL_DELIVERY_ENABLED=false` وJWT محلي، وافتح `http://localhost:3120/ar/login`.
5. حساب الموظف المصطنع: `quotation-review-staff@example.test`. العميل: `quotation-review-customer@example.test`. كلمة مرور الحسابين المحليين فقط: `LocalQuoteReview2026!`.
6. كموظف افتح عروض الأسعار، وجهّز عرضًا للعميل التجريبي وانسخ رابطه. افتحه في جلسة عميل منفصلة وسجّل الدخول.
7. لتوثيق حساب fixture محليًا، افتح `http://localhost:3120/ar/verify-email?token=quotation-local-review-only`. لا تحتاج إرسال بريد. هذا الرمز خاص بالـfixture المحلي فقط، وليس مسارًا أو تجاوزًا في الإنتاج.
8. ارجع لتبويب التفعيل: يفحص الاستكمال التوثيق وينقلك للعرض تلقائيًا. افتح الرابط مرة أخرى: يبقى عرضًا واحدًا.
9. جرّب بريدًا مختلفًا، رابطًا قديمًا بعد إنشاء بديل، ورابطًا منتهيًا؛ يجب ألا تظهر تفاصيل العرض.

الـfixture يستخدم INSERT OR IGNORE، فلا يعيد ضبط حساب جُرّب من قبل ولا يمسح بيانات أخرى.

## البريد

افتح `/ar/admin/mailbox`. المجلدات أصبحت أعلى مساحة البريد، وأزرار المظهر والعودة والإعدادات بجوار العنوان. افتح رسالة HTML في المحادثات ثم في الرسائل الفردية: يظهر التصميم الأصلي افتراضيًا وبعرض أكبر، وتظل المرفقات والردود متاحة. النص العادي يبقى نصًا قابلًا للقراءة.

اختبر سطح المكتب والموبايل، RTL/LTR، التبويب بالكيبورد، مجلدًا فارغًا، فقد الاتصال، رسالة عريضة وصورة كبيرة. لا ترسل رسالة حقيقية ضمن هذه المراجعة.

## حدود التحقق الحالية

- نجحت 85 حالة للحسابات والطلبات والدعوات و9 حالات لوظائف البريد وعرض المحتوى.
- TypeScript وESLint نجحا بعد اكتمال التعديلات الثلاثة. تجربة HTTP على Next المحلي نجحت لتسجيل الدخول وحفظ الدعوة وتوثيق البريد والمطالبة وقراءة العرض وصفحتي الإدارة والبريد (200/201).
- لم تتوفر نافذة متصفح قابلة للتحكم عند محاولة المراجعة؛ لا توجد لقطات أو شهادة فحص بصري مكتملة حتى الآن.
- Mongo transactions لم تُختبر على قاعدة حقيقية؛ اختبارات المطالبة الذرية نفذت على D1 مصطنعة.
- يُسجل نجاح النشر وترحيل 0015 صراحةً بعد تنفيذهما والتحقق منهما. رفع Git وحده لا يثبت النشر.

## Release status — 13 December 2026
Code pushed: c6a72f20b. All 94 tests, TypeScript, ESLint and local HTTP checks passed. The isolated OpenNext Worker build passed with 414 pages and 193 isolated trace files; no dotenv files were copied. Production migration 0015 and deployment require renewing the expired NileLink Cloudflare session. Visual review was unavailable. Shutdown was not executed because deployment is incomplete. Build receipt: .private/quotation-invitations/worker-build.json.

