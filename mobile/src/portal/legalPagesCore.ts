/**
 * MOB-057 — Privacy Policy, Terms of Use & Data Deletion Instructions Core.
 *
 * Pure TypeScript domain module (zero React Native dependency -> fast deterministic tests):
 * - Mirrors website `v1.0` (`components/legal/documents.ts` & `components/legal/LegalPage.tsx`)
 *   for all 6 public localized URLs:
 *   - `/ar/privacy-policy`, `/ar/terms`, `/ar/data-deletion`
 *   - `/en/privacy-policy`, `/en/terms`, `/en/data-deletion`
 * - Strictly separates Data Deletion INSTRUCTIONS (`/ar|en/data-deletion` — public guide &
 *   email draft that NEVER executes deletion on open) from MOB-040 In-App Account Deletion
 *   EXECUTION (`portal_delete_account` — authenticated, password-verified immediate wipe).
 */

import type { AppLocale } from "../i18n/translations"

export const LEGAL_PAGE_KEYS = ["privacy-policy", "terms", "data-deletion"] as const
export type LegalPageKey = (typeof LEGAL_PAGE_KEYS)[number]

export const LEGAL_CONTACT_EMAIL = "info@nilelinklogistics.com"
export const DEFAULT_LEGAL_BASE_URL = "https://nilelinklogistics.com"

export interface LegalDocumentSection {
  id: string
  ar: readonly [title: string, ...paragraphs: string[]]
  en: readonly [title: string, ...paragraphs: string[]]
}

export interface LegalDocumentDefinition {
  key: LegalPageKey
  ar: readonly [title: string, description: string]
  en: readonly [title: string, description: string]
  shortLabelAr: string
  shortLabelEn: string
  sections: readonly LegalDocumentSection[]
}

export function isLegalPageKey(value: string | null | undefined): value is LegalPageKey {
  return value === "privacy-policy" || value === "terms" || value === "data-deletion"
}

export function buildPublicLegalPagePath(locale: AppLocale, page: LegalPageKey): string {
  const safeLocale: AppLocale = locale === "en" ? "en" : "ar"
  return `/${safeLocale}/${page}`
}

export function buildPublicLegalPageUrl(
  baseUrl: string,
  locale: AppLocale,
  page: LegalPageKey,
): string {
  const cleanBase = (baseUrl || DEFAULT_LEGAL_BASE_URL).trim().replace(/\/+$/, "")
  return `${cleanBase}${buildPublicLegalPagePath(locale, page)}`
}

export interface PublicLegalUrlEntry {
  locale: AppLocale
  page: LegalPageKey
  path: string
  url: string
  title: string
}

/**
 * Returns all 6 official localized legal URLs (`ar` & `en` × `privacy-policy`, `terms`, `data-deletion`)
 * matching website `v1.0` verbatim.
 */
export function getAllSixPublicLegalUrls(
  baseUrl = DEFAULT_LEGAL_BASE_URL,
): readonly PublicLegalUrlEntry[] {
  const locales: readonly AppLocale[] = ["ar", "en"]
  const entries: PublicLegalUrlEntry[] = []
  for (const locale of locales) {
    for (const page of LEGAL_PAGE_KEYS) {
      entries.push({
        locale,
        page,
        path: buildPublicLegalPagePath(locale, page),
        url: buildPublicLegalPageUrl(baseUrl, locale, page),
        title: LEGAL_DOCUMENTS[page][locale][0],
      })
    }
  }
  return entries
}

/**
 * Explicitly distinguishes informational deletion instructions (`data-deletion`)
 * from authenticated in-app account deletion execution (`portal_delete_account` / MOB-040).
 */
export function describeDataDeletionSeparation(locale: AppLocale): {
  instructionsTitle: string
  instructionsSummary: string
  executionTitle: string
  executionSummary: string
} {
  if (locale === "ar") {
    return {
      instructionsTitle: "تعليمات طلب حذف البيانات (إرشادات فقط)",
      instructionsSummary:
        "هذه الصفحة تشرح كيفية طلب حذف محادثة واتساب أو استفسار أو سجلات عبر البريد الإلكتروني دون تسجيل دخول — فتحها أو فتح مسودة البريد لا ينفّذ حذفًا فوريًا لحسابك.",
      executionTitle: "تنفيذ حذف الحساب نهائيًا من التطبيق (MOB-040)",
      executionSummary:
        "للتنفيذ الفوري لحذف حسابك المسجّل ومسح الجلسات والبيانات المحلية على الهاتف والموقع بعد تأكيد كلمة المرور.",
    }
  }
  return {
    instructionsTitle: "Data Deletion Instructions (Guide Only)",
    instructionsSummary:
      "This page explains how to request removal of a WhatsApp chat, quote enquiry, or account records by email without signing in — opening this page or an email draft does not delete your account.",
    executionTitle: "Execute Permanent Account Deletion (MOB-040)",
    executionSummary:
      "Immediately delete your signed-in account across mobile and web and wipe local device data after password confirmation.",
  }
}

export function buildDataDeletionEmailDraft(locale: AppLocale): {
  email: string
  subject: string
  body: string
  mailtoUrl: string
  disclaimer: string
} {
  const ar = locale === "ar"
  const subject = ar ? "طلب حذف بياناتي" : "Request to delete my data"
  const body = ar
    ? "أرجو حذف البيانات التالية من سجلات نايل لينك\n\nالبيانات المطلوب حذفها\n\nرقم واتساب أو بريد الحساب المرتبط بها\n\nأرجو تأكيد النتيجة عبر البريد."
    : "Please delete the following data from NileLink records.\n\nRecords to delete\n\nAssociated WhatsApp number or account email\n\nPlease confirm the outcome by email."
  const disclaimer = ar
    ? "راجع المسودة وأرسلها من تطبيق البريد. فتحها وحده لا يقدّم الطلب ولا يحذف حسابك."
    : "Review and send from your email app. Opening the draft alone does not submit a request or delete your account."

  return {
    email: LEGAL_CONTACT_EMAIL,
    subject,
    body,
    mailtoUrl: `mailto:${LEGAL_CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`,
    disclaimer,
  }
}

export const LEGAL_DOCUMENTS: Record<LegalPageKey, LegalDocumentDefinition> = {
  "privacy-policy": {
    key: "privacy-policy",
    shortLabelAr: "الخصوصية",
    shortLabelEn: "Privacy",
    ar: [
      "سياسة الخصوصية",
      "كيف نستخدم بياناتك عند طلب عرض سعر أو متابعة شحنتك أو التواصل معنا عبر واتساب.",
    ],
    en: [
      "Privacy policy",
      "How we use your information when you request a quote, track a shipment or message us on WhatsApp.",
    ],
    sections: [
      {
        id: "scope",
        ar: [
          "نطاق السياسة",
          "توضح هذه السياسة كيف تتعامل نايل لينك للخدمات اللوجستية في دمياط، مصر، مع بيانات عملائها وممثلي الشركات عند استخدام الموقع وبوابة العملاء وقنوات التواصل معنا.",
          "إذا كنت تتواصل بالنيابة عن شركة، شارك فقط البيانات التي يحق لك تقديمها لتنفيذ الخدمة.",
        ],
        en: [
          "Who this policy covers",
          "This policy explains how NileLink Logistics in Damietta, Egypt, handles information about customers and company representatives who use our website, client portal and communication channels.",
          "If you represent a company, share only the details you are authorised to provide for the service.",
        ],
      },
      {
        id: "information",
        ar: [
          "البيانات التي نجمعها",
          "عند طلب عرض سعر، قد نطلب اسمك واسم الشركة وبريدك الإلكتروني ورقم هاتفك وميناء الشحن والوجهة ووصف البضاعة.",
          "عند تنفيذ الشحنة، قد نحتاج إلى أرقام الحجز والحاويات وبوالص الشحن والمستندات الجمركية والفواتير وسجلات السداد. تختلف البيانات حسب الخدمة.",
        ],
        en: [
          "Information we collect",
          "For a quote, we may ask for your name, company, email address, phone number, origin, destination and cargo description.",
          "For an active shipment, we may need booking and container numbers, bills of lading, customs documents, invoices and payment records. The details depend on the service.",
        ],
      },
      {
        id: "uses",
        ar: [
          "كيف نستخدم بياناتك",
          "نستخدم بياناتك لإعداد عروض الأسعار وتنسيق النقل والتخليص الجمركي ومتابعة المستندات وإرسال تحديثات الشحنة والرد على استفساراتك. نستخدم أيضًا بيانات الاتصال للتحقق من الحساب واستعادته عند الطلب.",
        ],
        en: [
          "How we use your data",
          "We use this information to prepare quotes, arrange transport and customs clearance, check documents, send shipment updates and answer questions. We also use contact details to verify your account and help you recover access on request.",
        ],
      },
      {
        id: "whatsapp",
        ar: [
          "محادثات واتساب",
          "عندما تراسل رقم الشركة، تنقل منصة واتساب للأعمال التابعة لشركة ميتا رسالتك إلى صندوق الشركة. نحفظ رقم واتساب واسم الملف الشخصي عند توفره ونص الرسالة ووقت وصولها ومعرّفها وردود الفريق وحالة تسليمها لمتابعة طلبك.",
          "يظهر نوع الرسالة غير المدعومة في الصندوق بدلًا من محتوى الملف. لا تشارك كلمة المرور أو رمز التحقق في المحادثة. حذف المحادثة من هاتفك لا يحذف نسخة الشركة.",
        ],
        en: [
          "WhatsApp conversations",
          "When you message our business number, Meta’s WhatsApp Business Platform routes the message to our inbox. We keep your WhatsApp number, available profile name, message text, timestamp, message ID, team replies and their delivery status to follow up on your request.",
          "For unsupported messages, the inbox records the message type in place of the file content. Never share passwords or verification codes in chat. Deleting a chat on your phone does not remove our copy.",
        ],
      },
      {
        id: "sharing",
        ar: [
          "من يمكنه الاطّلاع على بياناتك؟",
          "يطلع الموظفون المصرّح لهم على البيانات حسب دورهم. وقد نشارك ما يلزم لتنفيذ طلبك مع الناقل أو المخلّص أو الجهة الجمركية المختصة، أو استجابةً لطلب قانوني ملزم.",
          "نستخدم خدمات كلاودفلير للاستضافة وتخزين البيانات، وميتا لمراسلات واتساب، ومزوّدي البريد لإيصال الرسائل. قد تتطلب هذه الخدمات أو الشحنات الدولية معالجة بيانات خارج مصر.",
        ],
        en: [
          "Who can access your data?",
          "Authorised staff access information according to their roles. We may disclose relevant details to a carrier, customs broker or customs authority to fulfil your request, or in response to a binding legal requirement.",
          "We use Cloudflare for hosting and data storage, Meta for WhatsApp and email providers for correspondence. These services and international shipments may involve processing data outside Egypt.",
        ],
      },
      {
        id: "cookies",
        ar: [
          "ملفات الارتباط والتفضيلات",
          "يستخدم الموقع والتطبيق التخزين المحلي الآمن لإدارة جلسة تسجيل الدخول وتفضيلات اللغة والمظهر. يمكنك إدارة التخزين والأذونات من إعدادات الجهاز أو المتصفح.",
        ],
        en: [
          "Cookies and preferences",
          "The website and mobile app use secure storage to maintain your sign-in session and local preferences such as language and theme. You can manage storage and permissions from your device or browser settings.",
        ],
      },
      {
        id: "retention",
        ar: [
          "الاحتفاظ بالبيانات وحمايتها",
          "تعتمد مدة الاحتفاظ على الغرض من السجل. قد نحتاج إلى مستندات الشحن والفواتير بعد التسليم لتسوية الحسابات أو الوفاء بمتطلبات الجمارك والضرائب أو معالجة نزاع قائم.",
          "نقيّد الوصول إلى الحسابات والمحادثات بالصلاحيات. إذا لاحظت نشاطًا غير معتاد في حسابك، تواصل معنا فورًا.",
        ],
        en: [
          "Retention and security",
          "How long we keep a record depends on its purpose. We may need shipment documents and invoices after delivery to settle accounts, meet customs or tax requirements, or resolve an ongoing dispute.",
          "Permissions restrict access to accounts and conversations. Please contact us promptly if you notice unusual account activity.",
        ],
      },
      {
        id: "rights",
        ar: [
          "حقوقك وطلباتك",
          "يمكنك طلب الاطّلاع على بياناتك أو تصحيحها أو حذفها أو تقييد استخدامها، والاعتراض على المعالجة أو سحب موافقتك عندما تعتمد المعالجة عليها. نتعامل مع طلبك وفق القانون المنطبق وقد نتحقق من هويتك لحماية بياناتك.",
          "راسلنا على البريد أدناه لطلب المساعدة أو لتقديم شكوى. لطلب إزالة بيانات محددة، اتبع خطوات حذف البيانات.",
        ],
        en: [
          "Your rights and requests",
          "You can ask to access, correct, delete or restrict use of your data, object to processing or withdraw consent where we rely on it. We handle requests under applicable law and may verify your identity to protect your data.",
          "Email us below for assistance or to raise a concern. To remove specific records, follow the data deletion instructions.",
        ],
      },
    ],
  },
  terms: {
    key: "terms",
    shortLabelAr: "الشروط",
    shortLabelEn: "Terms",
    ar: [
      "شروط الاستخدام",
      "ما تحتاج إلى معرفته عند استخدام بوابة العملاء وطلب عروض الأسعار ومتابعة الشحنات.",
    ],
    en: [
      "Terms of use",
      "What to know when using our client portal, requesting a quote or following a shipment.",
    ],
    sections: [
      {
        id: "scope",
        ar: [
          "استخدام خدماتنا",
          "تسري هذه الشروط على استخدام موقع نايل لينك للخدمات اللوجستية وبوابة العملاء وتطبيق الهاتف وقنوات التواصل معنا. إذا كنت تستخدم حساب شركة، تأكد أن لديك صلاحية تقديم الطلبات والاطّلاع على مستنداتها.",
          "تحدد مستندات الحجز واتفاق الخدمة المعتمد تفاصيل كل شحنة، بما فيها التكاليف والمسؤوليات والمواعيد المتفق عليها.",
        ],
        en: [
          "Using our services",
          "These terms cover the NileLink Logistics website, client portal, mobile app and communication channels. If you use a company account, make sure you are authorised to submit requests and view its documents.",
          "The booking documents and agreed service terms set out the costs, responsibilities and dates for each shipment.",
        ],
      },
      {
        id: "account",
        ar: [
          "حماية حسابك",
          "استخدم بيانات اتصال صحيحة، وحافظ على سرية كلمة المرور ورموز التحقق. أخطرنا إذا فقدت الوصول إلى حسابك أو تغيّرت صلاحية أحد ممثلي شركتك.",
        ],
        en: [
          "Account security",
          "Keep your contact details current and your password and verification codes private. Tell us if you lose access to your account or if a representative’s authority changes.",
        ],
      },
      {
        id: "quotes",
        ar: [
          "عروض الأسعار والحجز",
          "تقديم طلب عرض سعر لا يحجز مساحة على وسيلة النقل. راجع العملة وفترة الصلاحية والبنود المشمولة والمستثناة قبل القبول، وانتظر تأكيد الحجز.",
          "إذا تغيّرت الأوزان أو الأبعاد أو خط السير أو طبيعة البضاعة، فقد يلزم تحديث السعر أو الموعد. تواصل مع الفريق قبل الشحن لمراجعة التغييرات.",
        ],
        en: [
          "Quotes and bookings",
          "Requesting a quote does not reserve cargo space. Review the currency, validity period, included services and exclusions before accepting, then wait for booking confirmation.",
          "Changes to weight, dimensions, route or cargo type may require a revised price or schedule. Contact the team to review changes before dispatch.",
        ],
      },
      {
        id: "cargo",
        ar: [
          "البضائع والمستندات",
          "قدّم وصفًا دقيقًا للبضاعة وأبلغنا مسبقًا عن المواد الخطرة أو المقيّدة أو التي تتطلب تبريدًا. راجع تطابق بيانات الفاتورة وقائمة التعبئة والتصاريح قبل رفعها. قد تؤخر البيانات الناقصة التخليص أو التسليم.",
        ],
        en: [
          "Cargo and documents",
          "Describe your goods accurately and flag dangerous, restricted or temperature-controlled goods in advance. Check that details on invoices, packing lists and permits match before uploading them. Missing details can delay clearance or delivery.",
        ],
      },
      {
        id: "tracking",
        ar: [
          "التتبّع والمواعيد",
          "تعكس حالة الشحنة آخر تحديث متاح من الفريق أو الناقل. قد تتغير مواعيد الوصول بسبب ظروف التشغيل أو إجراءات الموانئ والجمارك. تأكد من الموعد مع فريقنا قبل ترتيب الاستلام.",
        ],
        en: [
          "Tracking and timing",
          "Shipment status reflects the latest update available from our team or the carrier. Operations, port procedures or customs checks may change arrival estimates. Confirm timing with us before arranging collection.",
        ],
      },
      {
        id: "billing",
        ar: [
          "الفواتير والمدفوعات",
          "راجع رقم الشحنة والمبلغ والعملة وتاريخ الاستحقاق في الفاتورة المعتمدة. إذا وجدت اختلافًا، أرسل رقم الفاتورة وتفاصيل الملاحظة إلى فريقنا. تحقّق من أي تغيير في بيانات السداد عبر وسيلة اتصال معروفة قبل التحويل.",
        ],
        en: [
          "Invoices and payments",
          "Check the shipment reference, amount, currency and due date on the approved invoice. If something looks wrong, send us the invoice number and a description of the issue. Verify changes to payment details through a known contact before transferring funds.",
        ],
      },
      {
        id: "conduct",
        ar: [
          "الاستخدام المسموح",
          "استخدم البوابة وتطبيق الهاتف وواتساب في شؤون الخدمة فقط. يُحظر الدخول إلى حسابات الغير دون إذن أو رفع مستندات مضللة أو إرسال ملفات ضارة أو تعطيل الخدمة. قد نقيّد الوصول عند وجود خطر على الحسابات أو البيانات.",
        ],
        en: [
          "Acceptable use",
          "Use the portal, mobile app and WhatsApp for service matters. Do not access another account without permission, upload misleading documents, send harmful files or disrupt the service. We may restrict access when accounts or data are at risk.",
        ],
      },
      {
        id: "support",
        ar: [
          "الاستفسارات والشكاوى",
          "للاستفسار عن بند أو تقديم شكوى، راسلنا مع رقم الطلب أو الشحنة إن وجد ووصف مختصر للمشكلة. يمكنك مراجعة سياسة الخصوصية لمعرفة كيف نتعامل مع بياناتك.",
        ],
        en: [
          "Questions and complaints",
          "If a term is unclear or you have a complaint, email us a brief description and the request or shipment reference if available. See our privacy policy for details on how we handle your data.",
        ],
      },
    ],
  },
  "data-deletion": {
    key: "data-deletion",
    shortLabelAr: "حذف البيانات",
    shortLabelEn: "Data deletion",
    ar: [
      "طلب حذف البيانات",
      "حدّد البيانات التي تريد حذفها، ثم أرسل طلبك بالبريد الإلكتروني. يمكنك تقديم الطلب دون تسجيل الدخول.",
    ],
    en: [
      "Data deletion request",
      "Choose the records you want removed, then email your request. You can do this without signing in.",
    ],
    sections: [
      {
        id: "scope",
        ar: [
          "حدّد ما تريد حذفه",
          "يمكنك طلب حذف محادثة واتساب أو استفسار عن سعر أو بيانات حسابك لدى نايل لينك. اذكر إذا كان الطلب يخص محادثة واحدة أو جميع المحادثات المرتبطة برقمك.",
          "حذف المحادثة على هاتفك أو إلغاء تثبيت التطبيق لا يحذف السجلات الموجودة لدينا. يخص هذا الطلب نسخة نايل لينك فقط.",
        ],
        en: [
          "Choose what to delete",
          "You can request deletion of a WhatsApp chat, a quote enquiry or your NileLink account data. Tell us whether you mean a specific conversation or all conversations linked to your number.",
          "Deleting a chat on your phone or uninstalling an app does not remove our records. This request covers the copy held by NileLink only.",
        ],
      },
      {
        id: "request",
        ar: [
          "أرسل طلبك بالبريد",
          "استخدم بريدك المسجّل إن أمكن. اذكر رقم واتساب مع مفتاح الدولة إذا كان الطلب يخص محادثة، أو بريد الحساب إذا كان الطلب يخص حسابك. أضف تاريخًا تقريبيًا أو رقم طلب عند الحاجة فقط.",
          "لا تُرسل كلمة المرور أو رمز التحقق أو صور الهوية أو بيانات الدفع مع الطلب.",
        ],
        en: [
          "Send your request by email",
          "Use your registered email if possible. Include the WhatsApp number with country code for a chat, or the account email for account data. Add an approximate date or request reference only if needed.",
          "Do not include passwords, verification codes, identity documents or payment details.",
        ],
      },
      {
        id: "verification",
        ar: [
          "التحقق من الطلب",
          "قد نتواصل معك عبر وسيلة الاتصال المسجلة للتأكد من أن البيانات تخصك. إذا كنت تمثل شركة، فقد نحتاج إلى التأكد من صلاحيتك قبل التعامل مع سجلاتها.",
        ],
        en: [
          "Verifying the request",
          "We may contact you through a registered channel to check that the records belong to you. For company records, we may need to confirm your authority to act on its behalf.",
        ],
      },
      {
        id: "outcome",
        ar: [
          "ما الذي يمكن حذفه؟",
          "نراجع السجلات المحددة ونحذف البيانات التي يمكن إزالتها. قد نحتاج إلى الاحتفاظ بجزء من ملفات شحنة جارية أو فواتير أو مستندات جمركية للوفاء بالتزامات قانونية أو تسوية نزاع. قد تبقى نسخ احتياطية إلى حين استبدالها في دورة النسخ المعتادة.",
        ],
        en: [
          "What can be deleted?",
          "We review the records you identify and delete eligible data. We may need to retain parts of active shipment files, invoices or customs records to meet legal obligations or resolve a dispute. Backup copies may remain until replaced in the normal backup cycle.",
        ],
      },
      {
        id: "follow-up",
        ar: [
          "متابعة النتيجة",
          "نرد على بريدك بنتيجة المراجعة ونوضّح أي بيانات يلزم الاحتفاظ بها والسبب. لمتابعة الطلب، رُد على نفس رسالة البريد حتى نتمكن من الرجوع إلى التفاصيل.",
        ],
        en: [
          "Following up",
          "We reply by email with the outcome and explain which records, if any, we need to keep and why. To follow up, reply in the same email thread so we can refer to the details.",
        ],
      },
    ],
  },
}
