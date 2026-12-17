"use client"

import { useCallback, useEffect, useState } from "react"
import { useLocale } from "next-intl"
import {
  Users,
  UserPlus,
  ShieldCheck,
  Clock,
  Ban,
  CheckCircle2,
  Mail,
  Phone,
  Briefcase,
  Loader2,
  X,
  RefreshCw,
  Info,
} from "lucide-react"
import { PortalHeader } from "@/components/portal/PortalHeader"
import { usePortal } from "@/components/portal/PortalContext"
import { Button } from "@/components/ui/Button"

interface SubAccountItem {
  id: string
  firstName: string
  lastName: string
  name: string
  email: string
  phone: string
  jobTitle: string
  role: string
  status: string
  emailVerified: boolean
  verifiedByCompany: boolean
  verifiedByCompanyAt: string | null
  lastLoginAt: string | null
  createdAt: string | null
}

export default function PortalSubAccountsPage() {
  const ar = useLocale() === "ar"
  const t = useCallback((a: string, b: string) => (ar ? a : b), [ar])
  const { user, customer } = usePortal()

  const [subAccounts, setSubAccounts] = useState<SubAccountItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [mutatingId, setMutatingId] = useState<string | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [formError, setFormError] = useState("")
  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    jobTitle: "",
    password: "",
    verifyNow: true,
  })

  const loadSubAccounts = useCallback(async () => {
    setLoading(true)
    setError("")
    try {
      const res = await fetch("/api/portal/sub-accounts", { cache: "no-store" })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || t("تعذر تحميل الحسابات الفرعية", "Failed to load sub-accounts"))
      setSubAccounts(Array.isArray(data.subAccounts) ? data.subAccounts : [])
    } catch (err) {
      setError(err instanceof Error ? err.message : t("تعذر تحميل الحسابات الفرعية", "Failed to load sub-accounts"))
    } finally {
      setLoading(false)
    }
  }, [t])

  useEffect(() => {
    if (!user?.isSubAccount) {
      void loadSubAccounts()
    } else {
      setLoading(false)
    }
  }, [user?.isSubAccount, loadSubAccounts])

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError("")
    setCreating(true)
    try {
      const res = await fetch("/api/portal/sub-accounts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(form),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || t("تعذر إنشاء الحساب الفرعي", "Failed to create sub-account"))
      setSubAccounts((prev) => [data.subAccount, ...prev])
      setModalOpen(false)
      setForm({ firstName: "", lastName: "", email: "", phone: "", jobTitle: "", password: "", verifyNow: true })
    } catch (err) {
      setFormError(err instanceof Error ? err.message : t("تعذر إنشاء الحساب الفرعي", "Failed to create sub-account"))
    } finally {
      setCreating(false)
    }
  }

  const handleAction = async (subAccountId: string, action: "verify" | "unverify" | "activate" | "suspend") => {
    setMutatingId(subAccountId)
    setError("")
    try {
      const res = await fetch("/api/portal/sub-accounts", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ subAccountId, action }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || t("تعذر تحديث الحساب الفرعي", "Failed to update sub-account"))
      setSubAccounts((prev) => prev.map((item) => (item.id === subAccountId ? data.subAccount : item)))
    } catch (err) {
      setError(err instanceof Error ? err.message : t("تعذر تحديث الحساب الفرعي", "Failed to update sub-account"))
    } finally {
      setMutatingId(null)
    }
  }

  const verifiedCount = subAccounts.filter((s) => s.verifiedByCompany && s.status === "active").length
  const pendingCount = subAccounts.filter((s) => !s.verifiedByCompany && s.status !== "suspended").length
  const suspendedCount = subAccounts.filter((s) => s.status === "suspended").length

  return (
    <div className="flex flex-col">
      <PortalHeader
        title={t("الحسابات الفرعية للموظفين", "Employee Sub-Accounts")}
        subtitle={t(
          "أنشئ حسابات فرعية لموظفي شركتك وقم بتوثيقها وإدارتها مباشرة من حسابك الرئيسي",
          "Create, verify, and manage employee sub-accounts directly from your main company account"
        )}
      />

      <div className="space-y-6 p-6 sm:p-8">
        {user?.isSubAccount ? (
          <div className="nl-card p-6 text-center">
            <Users className="mx-auto mb-3 h-10 w-10 text-secondary-400" />
            <h3 className="text-base font-bold text-secondary-900 dark:text-app-text">
              {t("إدارة الحسابات الفرعية متاحة للحساب الرئيسي فقط", "Sub-account management is available to the main company account only")}
            </h3>
            <p className="mt-1 text-sm text-secondary-500">
              {t("يرجى التواصل مع مسؤول الحساب الرئيسي لشركتك.", "Please contact your company's main account administrator.")}
            </p>
          </div>
        ) : (
          <>
            {/* Governance note */}
            <div className="flex flex-col gap-3 rounded-2xl border border-primary-200/70 bg-primary-50/70 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-primary-900/50 dark:bg-primary-950/30">
              <div className="flex items-start gap-3">
                <Info className="mt-0.5 h-5 w-5 shrink-0 text-primary-600 dark:text-primary-400" />
                <div className="text-xs leading-6 text-secondary-700 dark:text-app-text-secondary">
                  <p className="font-bold text-secondary-900 dark:text-app-text">
                    {t(
                      "توثيق الحسابات الفرعية يتم من خلالك مباشرة",
                      "Sub-account verification is managed directly by your company"
                    )}
                  </p>
                  <p>
                    {t(
                      "نايل لينك توثّق الحساب الرئيسي للشركة فقط، ويمكنك إنشاء حسابات لموظفيك وتوثيقها أو إيقافها في أي وقت.",
                      "NileLink verifies only the main company account. You verify, activate, or suspend your employee sub-accounts anytime."
                    )}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => void loadSubAccounts()} disabled={loading}>
                  <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
                </Button>
                <Button onClick={() => setModalOpen(true)} className="rounded-xl">
                  <UserPlus className="me-1.5 h-4 w-4" />
                  <span>{t("إضافة حساب فرعي", "Add Sub-Account")}</span>
                </Button>
              </div>
            </div>

            {/* KPIs */}
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div className="nl-card p-4">
                <p className="text-xs text-secondary-500">{t("إجمالي الحسابات", "Total Sub-Accounts")}</p>
                <p className="mt-1 text-2xl font-black text-secondary-900 dark:text-app-text">{subAccounts.length}</p>
              </div>
              <div className="nl-card p-4">
                <p className="text-xs text-emerald-600 dark:text-emerald-400">{t("موثق ونشط", "Verified & Active")}</p>
                <p className="mt-1 text-2xl font-black text-emerald-600 dark:text-emerald-400">{verifiedCount}</p>
              </div>
              <div className="nl-card p-4">
                <p className="text-xs text-amber-600 dark:text-amber-400">{t("بانتظار التوثيق", "Pending Verification")}</p>
                <p className="mt-1 text-2xl font-black text-amber-600 dark:text-amber-400">{pendingCount}</p>
              </div>
              <div className="nl-card p-4">
                <p className="text-xs text-rose-600 dark:text-rose-400">{t("موقوف", "Suspended")}</p>
                <p className="mt-1 text-2xl font-black text-rose-600 dark:text-rose-400">{suspendedCount}</p>
              </div>
            </div>

            {error && (
              <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">
                {error}
              </div>
            )}

            {/* Cards Grid */}
            {loading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="h-6 w-6 animate-spin text-primary-500" />
              </div>
            ) : subAccounts.length === 0 ? (
              <div className="nl-card flex flex-col items-center justify-center py-16 text-center">
                <Users className="mb-3 h-10 w-10 text-secondary-300 dark:text-app-text-tertiary" />
                <h3 className="text-base font-bold text-secondary-900 dark:text-app-text">
                  {t("لا توجد حسابات فرعية بعد", "No employee sub-accounts yet")}
                </h3>
                <p className="mt-1 max-w-md text-xs text-secondary-500">
                  {t(
                    "أضف أول حساب فرعي لموظف في شركتك ليتمكن من متابعة الشحنات والطلبات باسم الشركة.",
                    "Create your first employee sub-account so your team can track shipments and requests under your company."
                  )}
                </p>
                <Button onClick={() => setModalOpen(true)} className="mt-4 rounded-xl">
                  <UserPlus className="me-1.5 h-4 w-4" />
                  <span>{t("إنشاء أول حساب فرعي", "Create First Sub-Account")}</span>
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {subAccounts.map((sub) => {
                  const isSuspended = sub.status === "suspended"
                  const isVerified = sub.verifiedByCompany && sub.emailVerified && !isSuspended
                  return (
                    <div
                      key={sub.id}
                      className="nl-card flex flex-col justify-between gap-4 p-5 transition-shadow hover:shadow-md"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <h4 className="truncate text-sm font-bold text-secondary-900 dark:text-app-text">
                              {sub.name}
                            </h4>
                            {sub.jobTitle && (
                              <p className="mt-0.5 flex items-center gap-1 text-xs text-secondary-500">
                                <Briefcase className="h-3.5 w-3.5 shrink-0" />
                                <span className="truncate">{sub.jobTitle}</span>
                              </p>
                            )}
                          </div>
                          {isSuspended ? (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-0.5 text-[11px] font-bold text-rose-600 dark:text-rose-400">
                              <Ban className="h-3 w-3" />
                              {t("موقوف", "Suspended")}
                            </span>
                          ) : isVerified ? (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                              <ShieldCheck className="h-3 w-3" />
                              {t("موثق من الشركة", "Verified")}
                            </span>
                          ) : (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-bold text-amber-600 dark:text-amber-400">
                              <Clock className="h-3 w-3" />
                              {t("بانتظار التوثيق", "Pending")}
                            </span>
                          )}
                        </div>

                        <div className="mt-3 space-y-1.5 text-xs text-secondary-600 dark:text-app-text-secondary">
                          <p className="flex items-center gap-2 truncate">
                            <Mail className="h-3.5 w-3.5 shrink-0 text-secondary-400" />
                            <span className="truncate" dir="ltr">
                              {sub.email}
                            </span>
                          </p>
                          {sub.phone && (
                            <p className="flex items-center gap-2">
                              <Phone className="h-3.5 w-3.5 shrink-0 text-secondary-400" />
                              <span dir="ltr">{sub.phone}</span>
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 border-t border-secondary-100 pt-3 dark:border-app-border-strong">
                        {!isVerified && !isSuspended && (
                          <Button
                            size="sm"
                            disabled={mutatingId === sub.id}
                            onClick={() => void handleAction(sub.id, "verify")}
                            className="h-8 rounded-lg bg-emerald-600 text-xs text-white hover:bg-emerald-700"
                          >
                            <CheckCircle2 className="me-1 h-3.5 w-3.5" />
                            <span>{t("توثيق الحساب", "Verify Account")}</span>
                          </Button>
                        )}
                        {isVerified && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={mutatingId === sub.id}
                            onClick={() => void handleAction(sub.id, "unverify")}
                            className="h-8 rounded-lg text-xs"
                          >
                            <span>{t("إلغاء التوثيق", "Unverify")}</span>
                          </Button>
                        )}
                        {isSuspended ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={mutatingId === sub.id}
                            onClick={() => void handleAction(sub.id, "activate")}
                            className="h-8 rounded-lg text-xs text-emerald-600"
                          >
                            <span>{t("إعادة تفعيل", "Reactivate")}</span>
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={mutatingId === sub.id}
                            onClick={() => void handleAction(sub.id, "suspend")}
                            className="h-8 rounded-lg text-xs text-rose-600"
                          >
                            <span>{t("إيقاف", "Suspend")}</span>
                          </Button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </>
        )}
      </div>

      {/* Create Sub-Account Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          onClick={() => {
            if (!creating) setModalOpen(false)
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-secondary-200 bg-white p-6 shadow-2xl dark:border-app-border-strong dark:bg-app-canvas"
          >
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-secondary-900 dark:text-app-text">
                  {t("إنشاء حساب فرعي لموظف", "Create Employee Sub-Account")}
                </h3>
                {customer?.companyName && (
                  <p className="text-xs text-secondary-500">{customer.companyName}</p>
                )}
              </div>
              <button
                type="button"
                disabled={creating}
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-secondary-400 hover:bg-secondary-100 dark:hover:bg-app-subtle"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-secondary-700 dark:text-app-text-secondary">
                    {t("الاسم الأول *", "First Name *")}
                  </label>
                  <input
                    required
                    minLength={2}
                    value={form.firstName}
                    onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                    className="w-full rounded-xl border border-secondary-200 bg-white px-3 py-2 text-sm text-secondary-900 dark:border-app-border-strong dark:bg-app-subtle dark:text-app-text"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-secondary-700 dark:text-app-text-secondary">
                    {t("الاسم الأخير *", "Last Name *")}
                  </label>
                  <input
                    required
                    minLength={1}
                    value={form.lastName}
                    onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                    className="w-full rounded-xl border border-secondary-200 bg-white px-3 py-2 text-sm text-secondary-900 dark:border-app-border-strong dark:bg-app-subtle dark:text-app-text"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-secondary-700 dark:text-app-text-secondary">
                  {t("البريد الإلكتروني للموظف *", "Employee Email *")}
                </label>
                <input
                  required
                  type="email"
                  dir="ltr"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full rounded-xl border border-secondary-200 bg-white px-3 py-2 text-sm text-secondary-900 dark:border-app-border-strong dark:bg-app-subtle dark:text-app-text"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-secondary-700 dark:text-app-text-secondary">
                    {t("رقم الهاتف", "Phone")}
                  </label>
                  <input
                    type="tel"
                    dir="ltr"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full rounded-xl border border-secondary-200 bg-white px-3 py-2 text-sm text-secondary-900 dark:border-app-border-strong dark:bg-app-subtle dark:text-app-text"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-secondary-700 dark:text-app-text-secondary">
                    {t("المسمى الوظيفي", "Job Title")}
                  </label>
                  <input
                    value={form.jobTitle}
                    onChange={(e) => setForm({ ...form, jobTitle: e.target.value })}
                    placeholder={t("مثال: منسق عمليات", "e.g. Operations Coordinator")}
                    className="w-full rounded-xl border border-secondary-200 bg-white px-3 py-2 text-sm text-secondary-900 dark:border-app-border-strong dark:bg-app-subtle dark:text-app-text"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-secondary-700 dark:text-app-text-secondary">
                  {t("كلمة المرور (8 أحرف على الأقل) *", "Password (min 8 chars) *")}
                </label>
                <input
                  required
                  type="password"
                  minLength={8}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="w-full rounded-xl border border-secondary-200 bg-white px-3 py-2 text-sm text-secondary-900 dark:border-app-border-strong dark:bg-app-subtle dark:text-app-text"
                />
              </div>

              <label className="flex items-center gap-2 rounded-xl border border-secondary-200 bg-secondary-50/70 p-3 text-xs dark:border-app-border-strong dark:bg-app-subtle/40">
                <input
                  type="checkbox"
                  checked={form.verifyNow}
                  onChange={(e) => setForm({ ...form, verifyNow: e.target.checked })}
                  className="h-4 w-4 rounded accent-primary-600"
                />
                <span className="font-semibold text-secondary-800 dark:text-app-text">
                  {t("توثيق وتفعيل الحساب الفرعي فورًا", "Verify and activate this sub-account immediately")}
                </span>
              </label>

              {formError && (
                <p role="alert" className="text-xs font-semibold text-rose-600">
                  {formError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" disabled={creating} onClick={() => setModalOpen(false)}>
                  {t("إلغاء", "Cancel")}
                </Button>
                <Button type="submit" disabled={creating}>
                  {creating ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    t("إنشاء الحساب الفرعي", "Create Sub-Account")
                  )}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
