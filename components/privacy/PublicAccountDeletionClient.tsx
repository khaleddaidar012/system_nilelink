"use client"

import React, { useMemo, useState } from "react"
import Link from "next/link"

interface EligibleSuccessor {
  id: string
  displayName: string
  role: string
}

interface DeletionReceipt {
  trackingReference: string
  status: string
  sourceChannel: string
  accountKind: string
  transferredAdmin?: boolean
  expectedCompletionDays: number
  requestedAt: string
  completedAt: string | null
  replayed?: boolean
}

export function PublicAccountDeletionClient({
  locale,
  initialRef = "",
}: {
  locale: "ar" | "en"
  initialRef?: string
}) {
  const ar = locale === "ar"
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [soleAdminConfirmed, setSoleAdminConfirmed] = useState(false)
  const [nominatedEmail, setNominatedEmail] = useState("")
  const [eligibleSuccessors, setEligibleSuccessors] = useState<EligibleSuccessor[]>([])
  const [selectedSuccessorId, setSelectedSuccessorId] = useState("")
  const [needsSoleConfirm, setNeedsSoleConfirm] = useState(false)
  const [impactConfirmed, setImpactConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [receipt, setReceipt] = useState<DeletionReceipt | null>(null)

  const [lookupRef, setLookupRef] = useState(initialRef)
  const [lookupResult, setLookupResult] = useState<DeletionReceipt | null>(null)
  const [lookupError, setLookupError] = useState<string | null>(null)
  const [lookupBusy, setLookupBusy] = useState(false)

  // Stable per-attempt idempotency key so retrying after disconnect never duplicates side effects
  const idempotencyKey = useMemo(() => {
    const clean = email.trim().toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 16) || "webuser"
    return `mob040_web_${clean}_${new Date().toISOString().slice(0, 10).replace(/-/g, "")}_01`
  }, [email])

  const handleSubmitDeletion = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    if (!email.trim() || !password) {
      setErrorMsg(ar ? "أدخل البريد الإلكتروني وكلمة المرور للتحقق من ملكية الحساب." : "Enter your email and password to verify account ownership.")
      return
    }
    if (!impactConfirmed) {
      setErrorMsg(ar ? "يرجى تأكيد قراءة أثر الحذف على الموقع والتطبيق أولًا." : "Please confirm that you understand the impact across both web and mobile.")
      return
    }
    setBusy(true)
    try {
      const res = await fetch("/api/public/account-deletion", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({
          email: email.trim(),
          password,
          transferAdminToUserId: selectedSuccessorId || undefined,
          nominatedSuccessorEmail: nominatedEmail.trim() || undefined,
          soleAdminClosureConfirmed: soleAdminConfirmed,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.status === 409 && data.code === "ADMIN_TRANSFER_REQUIRED") {
        setEligibleSuccessors(Array.isArray(data.eligibleSuccessors) ? data.eligibleSuccessors : [])
        setErrorMsg(
          ar
            ? "أنت المسؤول الوحيد لشركتك — اختر أحد أعضاء الشركة لنقل الإدارة إليه قبل إتمام الحذف."
            : "You are your company's sole administrator — choose an active company member to receive administration before deleting.",
        )
        return
      }
      if (res.status === 409 && data.code === "SOLE_ADMIN_CONFIRMATION_REQUIRED") {
        setNeedsSoleConfirm(true)
        setErrorMsg(
          ar
            ? "لا يوجد أعضاء آخرون في الشركة. فعّل خيار تأكيد إغلاق حساب المسؤول الوحيد أو اكتب بريد بديل للمتابعة بدون تعطيل طلبك."
            : "No other active members exist in your company. Check the sole-admin confirmation or nominate a successor email to proceed.",
        )
        return
      }
      if (!res.ok) {
        setErrorMsg(data.error || (ar ? "تعذر تنفيذ طلب الحذف." : "Could not process deletion request."))
        return
      }
      setReceipt(data as DeletionReceipt)
      setPassword("")
    } catch {
      setErrorMsg(ar ? "تعذر الاتصال بالخادم. يمكنك إعادة المحاولة بأمان دون تكرار الطلب." : "Network error. You may safely retry with the same request.")
    } finally {
      setBusy(false)
    }
  }

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault()
    setLookupError(null)
    setLookupResult(null)
    if (!lookupRef.trim()) return
    setLookupBusy(true)
    try {
      const res = await fetch(`/api/public/account-deletion/status?ref=${encodeURIComponent(lookupRef.trim())}`)
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setLookupError(data.error || (ar ? "لم يتم العثور على رقم المتابعة." : "Tracking reference not found."))
        return
      }
      setLookupResult(data as DeletionReceipt)
    } catch {
      setLookupError(ar ? "تعذر التحقق من الحالة حاليًا." : "Unable to check status right now.")
    } finally {
      setLookupBusy(false)
    }
  }

  return (
    <div style={{ display: "grid", gap: 20 }}>
      {/* Impact & Retention Summary */}
      <section style={{ background: "#ffffff", border: "1px solid #e6e0d5", borderRadius: 16, padding: 20 }}>
        <h2 style={{ margin: "0 0 10px", fontSize: 18, fontWeight: 700, color: "#9e2b25" }}>
          {ar ? "أثر حذف الحساب المشترك (الموقع + تطبيق iOS وAndroid)" : "Impact of Deleting Your Shared Account (Web + iOS & Android)"}
        </h2>
        <ul style={{ margin: 0, paddingInlineStart: 20, lineHeight: 1.8, color: "#4a4540", fontSize: 14 }}>
          <li>
            {ar
              ? "يؤدي الحذف إلى إغلاق حسابك نهائيًا على الموقع الإلكتروني وتطبيق الهاتف معًا وإبطال جميع الجلسات وإشعارات الأجهزة فورًا."
              : "Permanently deletes your personal account across BOTH the Nile Link Logistics website and mobile app, revoking all sessions and push devices immediately."}
          </li>
          <li>
            {ar
              ? "الحساب الفرعي: يُحذف حسابك الشخصي فقط وتبقى بيانات الشركة وباقي الأعضاء كما هي دون أي تأثير."
              : "Sub-accounts: Only your personal user profile and push registrations are erased; company records and other members remain untouched."}
          </li>
          <li>
            {ar
              ? "المسؤول الوحيد: يتم نقل إدارة الشركة لعضو آخر من نفس الشركة أو إتمام الحذف مع حفظ السجلات القانونية والضريبية لمدة 5 سنوات مجهولة الهوية وفق القانون المصري."
              : "Sole company admin: Transfer admin rights to a same-company member or confirm closure; statutory invoices and customs records remain anonymized for 5 years per Egyptian law."}
          </li>
        </ul>
      </section>

      {/* Main Deletion Form or Receipt */}
      {receipt ? (
        <section style={{ background: "#e4f0e8", border: "1px solid #2f6b45", borderRadius: 16, padding: 22 }}>
          <h2 style={{ margin: "0 0 8px", fontSize: 20, fontWeight: 800, color: "#2f6b45" }}>
            {ar ? "تم تنفيذ طلب حذف الحساب بنجاح" : "Account Deletion Request Completed"}
          </h2>
          <p style={{ margin: "0 0 12px", fontSize: 14, color: "#161616" }}>
            {ar
              ? "احتفظ برقم المتابعة غير الحساس أدناه لمراجعة حالة طلبك في أي وقت بدون تسجيل دخول:"
              : "Save the non-sensitive tracking reference below to check your deletion record at any time without signing in:"}
          </p>
          <div
            style={{
              background: "#ffffff",
              border: "1px solid #2f6b45",
              borderRadius: 12,
              padding: "12px 16px",
              fontFamily: "monospace",
              fontSize: 18,
              fontWeight: 700,
              color: "#161616",
              direction: "ltr",
              textAlign: "center",
            }}
          >
            {receipt.trackingReference}
          </div>
          <p style={{ margin: "12px 0 0", fontSize: 13, color: "#4a4540" }}>
            {ar
              ? `الحالة: مكتمل فورًا · إبطال الجلسات وأجهزة الإشعارات تم بنجاح · مدة المعالجة المتوقعة: فوري (0 أيام).`
              : `Status: Completed immediately · All web/mobile sessions & push devices revoked · Expected SLA: Immediate (0 days).`}
          </p>
        </section>
      ) : (
        <form
          onSubmit={handleSubmitDeletion}
          style={{ background: "#ffffff", border: "1px solid #e6e0d5", borderRadius: 16, padding: 22, display: "grid", gap: 14 }}
        >
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>
            {ar ? "التحقق من الهوية وبدء طلب الحذف" : "Verify Ownership & Request Account Deletion"}
          </h2>

          {errorMsg ? (
            <div style={{ background: "#f8e2e0", border: "1px solid #9e2b25", color: "#9e2b25", padding: 12, borderRadius: 10, fontSize: 14 }}>
              {errorMsg}
            </div>
          ) : null}

          <label style={{ display: "grid", gap: 6, fontSize: 14, fontWeight: 600 }}>
            {ar ? "البريد الإلكتروني المسجّل" : "Registered Account Email"}
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              style={{ minHeight: 44, padding: "10px 12px", borderRadius: 10, border: "1px solid #d8d0c3", direction: "ltr" }}
            />
          </label>

          <label style={{ display: "grid", gap: 6, fontSize: 14, fontWeight: 600 }}>
            {ar ? "كلمة المرور الحالية (لإعادة التحقق)" : "Current Password (Re-Verification)"}
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={{ minHeight: 44, padding: "10px 12px", borderRadius: 10, border: "1px solid #d8d0c3" }}
            />
          </label>

          {eligibleSuccessors.length > 0 ? (
            <label style={{ display: "grid", gap: 6, fontSize: 14, fontWeight: 600 }}>
              {ar ? "اختر عضو الشركة لنقل صلاحية المسؤول إليه *" : "Select Company Member for Admin Handoff *"}
              <select
                value={selectedSuccessorId}
                onChange={(e) => setSelectedSuccessorId(e.target.value)}
                style={{ minHeight: 44, padding: "10px 12px", borderRadius: 10, border: "1px solid #a4492a" }}
              >
                <option value="">{ar ? "— اختر عضوًا —" : "— Select member —"}</option>
                {eligibleSuccessors.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.displayName} ({s.role})
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          {needsSoleConfirm ? (
            <div style={{ background: "#f7ecd9", border: "1px solid #9a6412", borderRadius: 12, padding: 14, display: "grid", gap: 10 }}>
              <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14 }}>
                <input
                  type="checkbox"
                  checked={soleAdminConfirmed}
                  onChange={(e) => setSoleAdminConfirmed(e.target.checked)}
                />
                <span>
                  {ar
                    ? "أؤكد أنني المسؤول الوحيد وأوافق على إغلاق الحساب وحفظ السجلات الضريبية القانونية مجهولة الهوية."
                    : "I confirm I am the sole company admin and authorize account deletion with anonymized statutory tax retention."}
                </span>
              </label>
              <input
                type="email"
                value={nominatedEmail}
                onChange={(e) => setNominatedEmail(e.target.value)}
                placeholder={ar ? "بريد إلكتروني مقترح لإدارة الشركة (اختياري)" : "Optional successor admin email"}
                style={{ minHeight: 42, padding: "8px 12px", borderRadius: 10, border: "1px solid #d8d0c3", direction: "ltr" }}
              />
            </div>
          ) : null}

          <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 14, color: "#4a4540" }}>
            <input
              type="checkbox"
              checked={impactConfirmed}
              onChange={(e) => setImpactConfirmed(e.target.checked)}
              style={{ marginTop: 4 }}
            />
            <span>
              {ar
                ? "أفهم أن حذف الحساب نهائي ويسري على الموقع وتطبيق الهاتف معًا ولا يمكن التراجع عنه."
                : "I understand this permanently deletes my shared web and mobile account and cannot be undone."}
            </span>
          </label>

          <button
            type="submit"
            disabled={busy}
            style={{
              minHeight: 48,
              borderRadius: 12,
              border: 0,
              background: "#9e2b25",
              color: "#ffffff",
              fontWeight: 700,
              fontSize: 15,
              cursor: busy ? "wait" : "pointer",
            }}
          >
            {busy
              ? ar ? "جاري التحقق وتنفيذ الحذف..." : "Verifying & Deleting..."
              : ar ? "تأكيد حذف حسابي نهائيًا" : "Permanently Delete My Account"}
          </button>
        </form>
      )}

      {/* Non-sensitive Tracking Reference Status Lookup */}
      <form
        onSubmit={handleLookup}
        style={{ background: "#f2eee6", border: "1px solid #d8d0c3", borderRadius: 16, padding: 20, display: "grid", gap: 10 }}
      >
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
          {ar ? "متابعة حالة طلب حذف سابق (بدون تسجيل دخول)" : "Check Existing Deletion Request Status (No Sign-In)"}
        </h3>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input
            type="text"
            value={lookupRef}
            onChange={(e) => setLookupRef(e.target.value)}
            placeholder="NL-DEL-20261228-XXXXXX"
            style={{ flex: 1, minWidth: 220, minHeight: 42, padding: "8px 12px", borderRadius: 10, border: "1px solid #d8d0c3", direction: "ltr" }}
          />
          <button
            type="submit"
            disabled={lookupBusy}
            style={{ minHeight: 42, padding: "0 18px", borderRadius: 10, border: 0, background: "#161616", color: "#ffffff", fontWeight: 700 }}
          >
            {ar ? "استعلام" : "Check"}
          </button>
        </div>
        {lookupError ? <div style={{ color: "#9e2b25", fontSize: 13 }}>{lookupError}</div> : null}
        {lookupResult ? (
          <div style={{ background: "#ffffff", borderRadius: 10, padding: 12, fontSize: 13, color: "#161616" }}>
            <strong>{lookupResult.trackingReference}</strong> — {lookupResult.status.toUpperCase()} ({lookupResult.sourceChannel})
          </div>
        ) : null}
        <div style={{ fontSize: 13, color: "#4a4540" }}>
          <Link href={`/${locale}/privacy`} style={{ color: "#a4492a", fontWeight: 600 }}>
            {ar ? "العودة إلى سياسة الخصوصية" : "Read Privacy Policy"}
          </Link>
        </div>
      </form>
    </div>
  )
}
