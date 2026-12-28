import Link from "next/link"
import { getLocale } from "next-intl/server"
import { constructMetadata } from "@/lib/seo"

type Props = {
  params: Promise<{ locale: string }>
}

export async function generateMetadata({ params }: Props) {
  const { locale } = await params
  const ar = locale === "ar"
  return constructMetadata({
    title: ar ? "سياسة الخصوصية — نايل لينك لوجيستكس" : "Privacy Policy — Nile Link Logistics",
    description: ar
      ? "سياسة خصوصية تطبيق وموقع Nile Link Logistics وجرد البيانات والاحتفاظ والمحو وحذف الحساب."
      : "Official Nile Link Logistics mobile app and website privacy policy, data inventory, retention, and account deletion.",
    locale,
    path: "/privacy",
  })
}

const DATA_INVENTORY = [
  {
    categoryAr: "بيانات الهوية والحساب",
    categoryEn: "Identity & Account Profile",
    fieldsAr: "الاسم، البريد الإلكتروني، رقم الهاتف/واتساب، اسم المستخدم، الدور، والصورة الشخصية.",
    fieldsEn: "Name, email address, phone/WhatsApp number, username, role, and optional profile avatar.",
    purposeAr: "إنشاء الحساب والمصادقة وإرسال رموز التحقق وإدارة صلاحيات الشركة.",
    purposeEn: "Account authentication, channel verification (OTP), and company access control.",
    erasureAr: "محو فوري عند حذف الحساب (مع استبدال السجل ببصمة عدم استرجاع).",
    erasureEn: "Erased immediately upon account deletion (non-reversible tombstone retained to block backup resurrection).",
  },
  {
    categoryAr: "بيانات الشركة والامتثال القانوني",
    categoryEn: "Company & KYC Compliance",
    fieldsAr: "اسم الشركة، السجل التجاري، البطاقة الضريبية، العنوان، ووثائق الاعتماد القانوني.",
    fieldsEn: "Company legal name, commercial register, tax card number, address, and KYC documents.",
    purposeAr: "التخليص الجمركي وإصدار الفواتير الرسمية ومطابقة الامتثال.",
    purposeEn: "Customs clearance, statutory invoicing, and regulatory compliance.",
    erasureAr: "تبقى سجلات الشركة للأعضاء النشطين عند حذف حساب فرعي؛ وتُحفظ السجلات الضريبية مجهولة الهوية 5 سنوات قانونيًا.",
    erasureEn: "Preserved for remaining active company members when a sub-account deletes; statutory tax records retained 5 years anonymized.",
  },
  {
    categoryAr: "طلبات الشحن والعروض والفواتير",
    categoryEn: "Shipments, Quotes & Invoices",
    fieldsAr: "تفاصيل الشحنات، أرقام UCR والحجز والحاويات، عروض الأسعار، الفواتير، والمدفوعات.",
    fieldsEn: "Shipment details, UCR/booking/container numbers, itemized quotes, invoices, and payment receipts.",
    purposeAr: "تنفيذ الخدمات اللوجستية والتتبع اللحظي والتسوية المالية.",
    purposeEn: "Logistics execution, real-time tracking, quoting, and financial settlement.",
    erasureAr: "تُحفظ الفواتير وسجلات التخليص لمدة 5 سنوات بموجب القانون التجاري والضريبي المصري بعد نزع هوية الحساب المحذوف.",
    erasureEn: "Retained 5 years per Egyptian commercial & tax law after scrubbing the deleted user's personal identifiers.",
  },
  {
    categoryAr: "المحادثات والملفات المرفوعة",
    categoryEn: "Messages & Uploaded Documents",
    fieldsAr: "رسائل الدعم والتشغيل وملفات المستندات الجمركية والملاحية المرفوعة.",
    fieldsEn: "Operations chat messages and uploaded customs/shipping PDFs or images.",
    purposeAr: "التواصل المباشر مع فريق نايل لينك ومراجعة مستندات الشحن.",
    purposeEn: "Direct operations support and shipping document verification.",
    erasureAr: "إلغاء عضوية المستخدم المحذوف فورًا وإزالة ملفاته المؤقتة ومسوداته من الجهاز.",
    erasureEn: "Deleted user membership revoked immediately; local device drafts and temp scans wiped immediately.",
  },
  {
    categoryAr: "معرّفات الأجهزة والإشعارات والتشخيص",
    categoryEn: "Device Push Tokens & Diagnostics",
    fieldsAr: "معرّف الجهاز، رمز إشعارات FCM/APNs، تفضيل صوت الإشعار، وسجلات الأعطال غير الحساسة.",
    fieldsEn: "Device ID, FCM/APNs push token, notification sound preference, and non-sensitive diagnostics.",
    purposeAr: "إرسال تنبيهات مراحل الشحن والعروض والفواتير وتحسين استقرار التطبيق.",
    purposeEn: "Delivering shipment, quote, and invoice push alerts and maintaining app reliability.",
    erasureAr: "إبطال فوري لجميع اشتراكات الأجهزة عند تسجيل الخروج أو حذف الحساب (صفر إشعارات بعد الحذف).",
    erasureEn: "All device push registrations revoked immediately upon logout or deletion (zero post-deletion alerts).",
  },
]

export default async function PrivacyPolicyPage() {
  const locale = await getLocale()
  const ar = locale === "ar"
  const otherLocale = ar ? "en" : "ar"

  return (
    <main
      dir={ar ? "rtl" : "ltr"}
      style={{
        minHeight: "100vh",
        backgroundColor: "#fbf9f5",
        color: "#161616",
        padding: "32px 20px 64px",
        fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif",
      }}
    >
      <div style={{ maxWidth: 880, margin: "0 auto" }}>
        <header
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderBottom: "2px solid #a4492a",
            paddingBottom: 16,
            marginBottom: 28,
            flexWrap: "wrap",
            gap: 12,
          }}
        >
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#a4492a", letterSpacing: 0.8 }}>
              NILE LINK LOGISTICS
            </div>
            <h1 style={{ fontSize: 28, fontWeight: 800, margin: "4px 0 0" }}>
              {ar ? "سياسة الخصوصية وحماية البيانات" : "Privacy Policy & Data Protection"}
            </h1>
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <Link
              href={`/${otherLocale}/privacy`}
              style={{
                padding: "8px 14px",
                borderRadius: 10,
                border: "1px solid #d8d0c3",
                background: "#ffffff",
                color: "#161616",
                textDecoration: "none",
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              {ar ? "English" : "العربية"}
            </Link>
            <Link
              href={`/${locale}/delete-account`}
              style={{
                padding: "8px 14px",
                borderRadius: 10,
                background: "#9e2b25",
                color: "#ffffff",
                textDecoration: "none",
                fontSize: 13,
                fontWeight: 700,
              }}
            >
              {ar ? "طلب حذف الحساب" : "Delete Account"}
            </Link>
          </div>
        </header>

        <section style={{ background: "#ffffff", border: "1px solid #e6e0d5", borderRadius: 16, padding: 20, marginBottom: 20 }}>
          <p style={{ margin: 0, lineHeight: 1.7, color: "#4a4540" }}>
            {ar
              ? "تنطبق هذه السياسة على تطبيق الهاتف (iOS وAndroid) والموقع الإلكتروني لشركة Nile Link Logistics. لا نبيع بياناتك الشخصية، ولا نستخدم إعلانات طرف ثالث أو تتبعًا عبر التطبيقات (ATT)، وتُعالج كافة البيانات عبر البنية التحتية المؤمّنة للشركة على Cloudflare."
              : "This policy applies to the Nile Link Logistics mobile application (iOS & Android) and website. We never sell your personal data, run third-party ad SDKs, or track users across apps. All account and logistics records are processed securely on Nile Link Logistics Cloudflare infrastructure."}
          </p>
          <p style={{ margin: "10px 0 0", fontSize: 13, color: "#8a847c" }}>
            {ar ? "آخر تحديث: 28 ديسمبر 2026 · للتواصل: info@nilelinklogistics.com" : "Last updated: 28 December 2026 · Contact: info@nilelinklogistics.com"}
          </p>
        </section>

        <section style={{ marginBottom: 24 }}>
          <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 12 }}>
            {ar ? "جرد البيانات والغرض وسياسة المحو والاحتفاظ" : "Data Inventory, Purpose, Retention & Erasure"}
          </h2>
          <div style={{ display: "grid", gap: 12 }}>
            {DATA_INVENTORY.map((item) => (
              <div
                key={item.categoryEn}
                style={{
                  background: "#ffffff",
                  border: "1px solid #e6e0d5",
                  borderRadius: 14,
                  padding: 16,
                }}
              >
                <h3 style={{ margin: "0 0 8px", fontSize: 16, fontWeight: 700, color: "#a4492a" }}>
                  {ar ? item.categoryAr : item.categoryEn}
                </h3>
                <p style={{ margin: "0 0 6px", fontSize: 14, color: "#161616" }}>
                  <strong>{ar ? "البيانات: " : "Collected: "}</strong>
                  {ar ? item.fieldsAr : item.fieldsEn}
                </p>
                <p style={{ margin: "0 0 6px", fontSize: 14, color: "#4a4540" }}>
                  <strong>{ar ? "الغرض: " : "Purpose: "}</strong>
                  {ar ? item.purposeAr : item.purposeEn}
                </p>
                <p style={{ margin: 0, fontSize: 14, color: "#2f6b45" }}>
                  <strong>{ar ? "الاحتفاظ والمحو: " : "Retention & Erasure: "}</strong>
                  {ar ? item.erasureAr : item.erasureEn}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section style={{ background: "#f2eee6", border: "1px solid #d8d0c3", borderRadius: 16, padding: 20, marginBottom: 24 }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, margin: "0 0 10px" }}>
            {ar ? "مقدمو الخدمات التقنية والنسخ الاحتياطية" : "Third-Party Processors & Backups"}
          </h2>
          <ul style={{ margin: 0, paddingInlineStart: 20, lineHeight: 1.8, color: "#4a4540", fontSize: 14 }}>
            <li>
              {ar
                ? "Cloudflare (Workers وD1 وR2): استضافة الخادم وقاعدة البيانات وتخزين الوثائق المشفرة."
                : "Cloudflare (Workers, D1, R2): Application API hosting, relational database, and encrypted document storage."}
            </li>
            <li>
              {ar
                ? "Google Firebase Cloud Messaging (FCM) وApple Push Notification service (APNs): توصيل تنبيهات التطبيق فقط دون تضمين بيانات مالية حساسة في نص الإشعار."
                : "Google Firebase Cloud Messaging (FCM) & Apple Push Notification service (APNs): Push alert delivery only, with zero sensitive invoice/shipment details in notification payloads."}
            </li>
            <li>
              {ar
                ? "حماية النسخ الاحتياطية: نحتفظ ببصمة محو مشفرة غير قابلة للاسترجاع (SHA-256 Tombstone) تمنع إعادة إنشاء بيانات المستخدم المحذوف تلقائيًا عند استعادة أي نسخة احتياطية."
                : "Backup resurrection guard: A non-reversible SHA-256 deletion tombstone is maintained so restoring an older backup can never recreate deleted personal data."}
            </li>
          </ul>
        </section>

        <section style={{ background: "#161616", color: "#fbf9f5", borderRadius: 16, padding: 22 }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, margin: "0 0 8px" }}>
            {ar ? "حذف الحساب من التطبيق أو من الويب" : "Delete Your Account (In-App or Web)"}
          </h2>
          <p style={{ margin: "0 0 14px", fontSize: 14, color: "#c7bfb3", lineHeight: 1.6 }}>
            {ar
              ? "يمكنك حذف حسابك في أي وقت من داخل التطبيق (الحساب ← الإعدادات ← حذف الحساب) أو مباشرة من صفحة الويب العامة حتى بعد إزالة التطبيق من هاتفك. يشمل الحذف الحساب المشترك على الموقع والتطبيق معًا."
              : "You can permanently delete your Nile Link Logistics account at any time from inside the app (Account -> Settings -> Delete Account) or directly from the public web page even after uninstalling the app. Deletion applies to your shared web and mobile account."}
          </p>
          <Link
            href={`/${locale}/delete-account`}
            style={{
              display: "inline-block",
              padding: "10px 18px",
              borderRadius: 12,
              background: "#a4492a",
              color: "#ffffff",
              textDecoration: "none",
              fontWeight: 700,
              fontSize: 14,
            }}
          >
            {ar ? "فتح صفحة حذف الحساب العامة" : "Open Public Account Deletion Page"}
          </Link>
        </section>
      </div>
    </main>
  )
}
