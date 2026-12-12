"use client"

import { Suspense, useEffect, useState, type FormEvent } from "react"
import { useLocale } from "next-intl"
import { useRouter } from "@/navigation"
import { MailboxPanel } from "@/components/admin/mailbox/MailboxPanel"

type Profile = { firstName: string; lastName: string; email: string; username: string }
const fieldClass = "mt-1 w-full rounded-xl border border-app-border bg-app-card p-2.5 text-app-text"

export default function MySettingsPage() {
  const ar = useLocale() === "ar"
  const router = useRouter()
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ error: boolean; text: string } | null>(null)
  const label = (arabic: string, english: string) => ar ? arabic : english

  useEffect(() => {
    const controller = new AbortController()
    fetch("/api/auth/me", { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error()
        const { user } = await response.json()
        setProfile({ firstName: user.firstName ?? "", lastName: user.lastName ?? "", email: user.email ?? "", username: user.username ?? "" })
      })
      .catch(() => { if (!controller.signal.aborted) setLoadFailed(true) })
    return () => controller.abort()
  }, [])

  async function save(event: FormEvent<HTMLFormElement>, changePassword = false) {
    event.preventDefault()
    if (busy || !profile) return
    const form = event.currentTarget
    const fields = new FormData(form)
    const currentPassword = fields.get("currentPassword")
    const newPassword = fields.get("newPassword")
    setBusy(true)
    setFeedback(null)
    try {
      if (changePassword && newPassword !== fields.get("confirmPassword")) {
        setFeedback({ error: true, text: label("كلمتا المرور غير متطابقتين.", "The new passwords do not match.") })
        return
      }
      const response = await fetch(changePassword ? "/api/auth/change-password" : "/api/auth/staff-profile", {
        method: changePassword ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(changePassword ? { currentPassword, newPassword } : { ...profile, currentPassword }),
      })
      const result = await response.json()
      if (!response.ok) {
        const message = response.status === 409
          ? label("البريد أو اسم المستخدم مستخدم بالفعل، أو تغيّرت بيانات الحساب. حدّث الصفحة وحاول مرة أخرى.", "The email or username is taken, or your account changed. Refresh and try again.")
          : label("تعذر الحفظ. راجع البيانات وكلمة المرور الحالية وحاول مرة أخرى.", "Could not save. Check your details and current password and try again.")
        setFeedback({ error: true, text: message })
        return
      }
      if (result.signInAgain) { router.replace("/login"); return }
      if (result.user) setProfile(current => current && ({ ...current, ...Object.fromEntries(Object.keys(current).map(key => [key, result.user[key] ?? ""])) }))
      form.reset()
      router.refresh()
      setFeedback({ error: false, text: label("تم حفظ التغييرات.", "Changes saved.") })
    } catch {
      setFeedback({ error: true, text: label("تعذر الاتصال. حاول مرة أخرى.", "Could not connect. Try again.") })
    } finally {
      setBusy(false)
    }
  }

  const fields: { key: keyof Profile; title: string; type: string }[] = [
    { key: "firstName", title: label("الاسم الأول", "First name"), type: "text" },
    { key: "lastName", title: label("اسم العائلة", "Last name"), type: "text" },
    { key: "email", title: label("بريد تسجيل الدخول", "Sign-in email"), type: "email" },
    { key: "username", title: label("اسم المستخدم", "Username"), type: "text" },
  ]
  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6" dir={ar ? "rtl" : "ltr"}>
      <h1 className="mb-5 text-2xl font-black">{label("إعداداتي", "My settings")}</h1>
      {feedback && <p role={feedback.error ? "alert" : "status"} className="mb-4">{feedback.text}</p>}
      {!profile && <p>{loadFailed ? label("تعذر تحميل بيانات الحساب.", "Could not load your account.") : label("جاري التحميل…", "Loading…")}</p>}
      {profile && <div className="grid gap-4 md:grid-cols-2">
        <form className="nl-card space-y-4 p-5" onSubmit={event => void save(event)}>
          <h2 className="text-lg font-bold">{label("بيانات الحساب", "Account details")}</h2>
          {fields.map(({ key, title, type }) => (
            <label key={key} className="block text-sm font-semibold">
              {title}
              <input className={fieldClass} type={type} value={profile[key]} required={key !== "username"}
                dir={key === "email" || key === "username" ? "ltr" : "auto"}
                pattern={key === "username" ? "[A-Za-z0-9_][A-Za-z0-9_.\\-]{2,49}" : undefined}
                onChange={event => setProfile({ ...profile, [key]: event.target.value })} />
            </label>
          ))}
          <label className="block text-sm font-semibold">{label("كلمة المرور الحالية", "Current password")}<input className={fieldClass} name="currentPassword" type="password" autoComplete="current-password" required /></label>
          <button className="rounded-xl bg-primary-600 px-4 py-2 font-semibold text-white disabled:opacity-50" disabled={busy}>{label("حفظ البيانات", "Save details")}</button>
        </form>
        <form className="nl-card space-y-4 p-5" onSubmit={event => void save(event, true)}>
          <h2 className="text-lg font-bold">{label("تغيير كلمة المرور", "Change password")}</h2>
          <label className="block text-sm font-semibold">{label("كلمة المرور الحالية", "Current password")}<input className={fieldClass} name="currentPassword" type="password" autoComplete="current-password" required /></label>
          <label className="block text-sm font-semibold">{label("كلمة المرور الجديدة", "New password")}<input className={fieldClass} name="newPassword" type="password" autoComplete="new-password" minLength={8} required /></label>
          <label className="block text-sm font-semibold">{label("تأكيد كلمة المرور", "Confirm password")}<input className={fieldClass} name="confirmPassword" type="password" autoComplete="new-password" minLength={8} required /></label>
          <button className="rounded-xl bg-primary-600 px-4 py-2 font-semibold text-white disabled:opacity-50" disabled={busy}>{label("تغيير كلمة المرور", "Change password")}</button>
        </form>
      </div>}
      <Suspense><MailboxPanel connectionOnly /></Suspense>
    </div>
  )
}
