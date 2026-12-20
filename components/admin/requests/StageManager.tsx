"use client"

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react"
import { useLocale } from "next-intl"
import { serviceStyle } from "@/lib/requests/service-colors"
import { serviceLabels } from "@/lib/requests/progress"
import { serviceTheme } from "@/lib/requests/execution"
import type { ServiceStage } from "@/lib/requests/tracking"
import { usePortalLiveRefresh } from "@/hooks/useLiveUpdates"
import { ExecutionPanel, useExecutionAccordion } from "@/components/shared/ExecutionAccordion"

type TrackingRow = {
  serviceId: string
  serviceKey: string
  executionOrder: number
  executionLocked: boolean
  waitingForService: string | null
  isCompleted: boolean
  revision: number
  currentStageIndex: number
  stages: ServiceStage[]
}

type TrackingState = {
  viewerId: string
  canManage: boolean
  canReconcile: boolean
  requestRevision: number
  processing: boolean
  completed: boolean
  needsReconciliation: boolean
  serviceTracking: TrackingRow[]
}

export function StageManager({ requestId, onUpdated }: { requestId: string; onUpdated: () => void }) {
  const ar = useLocale() === "ar"
  const text = (arabic: string, english: string) => ar ? arabic : english
  const [reviewReason, setReviewReason] = useState("")
  const [state, setState] = useState<TrackingState | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")
  const pendingLoad = useRef<AbortController | null>(null)
  const base = `/api/admin/requests/${requestId}`
  const rows = state?.serviceTracking ?? []
  const current = rows.find(row => !row.executionLocked && !row.isCompleted)?.serviceId ?? null
  const { open, toggle } = useExecutionAccordion(
    state?.viewerId ? `staff:${state.viewerId}:${requestId}` : undefined,
    rows.map(row => row.serviceId),
    current,
  )

  const load = useCallback(async () => {
    pendingLoad.current?.abort()
    const controller = new AbortController()
    pendingLoad.current = controller
    try {
      const response = await fetch(`${base}/tracking`, { cache: "no-store", signal: controller.signal })
      const data = await response.json()
      if (!response.ok) throw Error(data.error)
      if (!controller.signal.aborted) setState(data)
    } catch (error) {
      if (!controller.signal.aborted) setError((error as Error).message)
    }
  }, [base])

  useEffect(() => {
    void load()
    return () => pendingLoad.current?.abort()
  }, [load])
  usePortalLiveRefresh(() => { void load() }, ["request_updated"])

  async function reconcile() {
    if (!state) return
    setBusy(true)
    setError("")
    try {
      const response = await fetch(`${base}/reconcile`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ revision: state.requestRevision, reason: reviewReason }),
      })
      const data = await response.json()
      if (!response.ok) throw Error(data.error)
      await load()
      onUpdated()
    } catch (error) {
      setError((error as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function save(event: FormEvent<HTMLFormElement>, row: TrackingRow) {
    event.preventDefault()
    if (busy || !state?.canManage || !state.processing || row.executionLocked || row.isCompleted) return
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setError("")
    setMessage("")
    try {
      const response = await fetch(`${base}/tracking`, {
        method: "PUT", headers: { "content-type": "application/json" },
        body: JSON.stringify({
          serviceId: row.serviceId, revision: row.revision, stageKey: form.get("stageKey"),
          status: form.get("status"), staffNote: form.get("staffNote"),
        }),
      })
      const result = await response.json()
      if (!response.ok) throw Error(result.error)
      setMessage(result.changed === false ? text("لا يوجد تغيير جديد", "No new change") : text("تم حفظ تحديث المرحلة", "Stage update saved"))
      await load()
      onUpdated()
    } catch (error) {
      setError((error as Error).message)
      await load()
    } finally {
      setBusy(false)
    }
  }

  return (
    <section id="service-execution" className="nl-card scroll-mt-24 space-y-4 p-4" aria-labelledby="service-execution-title">
      <h2 id="service-execution-title" className="font-bold">{text("مراحل تنفيذ الخدمات بالترتيب", "Service execution sequence")}</h2>
      {!state && !error && <p role="status" className="text-sm">{text("جاري تحميل مراحل التنفيذ", "Loading execution stages")}</p>}
      {state?.completed && <p className="rounded-xl bg-emerald-50 p-4 font-bold text-emerald-700">{text("تم الانتهاء من الطلب", "Request completed")}</p>}
      {state?.needsReconciliation && (
        <div className="space-y-2 rounded-xl border border-amber-300 p-3 text-sm">
          <p>{text("الخدمات مسجلة مكتملة لكن حالة الطلب قديمة؛ يلزم تأكيد إداري دون تغيير سجل الخدمات.", "Services are recorded as complete, but the request status is stale. Administrative confirmation preserves the service history.")}</p>
          {state.canReconcile && <>
            <label>{text("سبب التصحيح", "Correction reason")}
              <input value={reviewReason} maxLength={500} disabled={busy} onChange={event => setReviewReason(event.target.value)} className="mt-1 w-full rounded-lg border bg-transparent p-2" />
            </label>
            <button type="button" disabled={busy || reviewReason.trim().length < 3} onClick={() => void reconcile()} className="rounded-lg bg-amber-600 px-3 py-2 font-bold text-white disabled:opacity-50">
              {text("تأكيد مراجعة اكتمال الطلب", "Confirm reviewed completion")}
            </button>
          </>}
        </div>
      )}
      {error && <div role="alert" className="space-y-2 text-sm text-rose-600">
        <p>{error}</p>
        {!state && <button type="button" className="nl-control px-3" onClick={() => { setError(""); void load() }}>{text("إعادة المحاولة", "Retry")}</button>}
      </div>}
      {message && <p role="status" className="text-emerald-600">{message}</p>}
      {state && rows.map(row => {
        const title = serviceLabels[row.serviceKey]?.[ar ? 0 : 1] || row.serviceKey
        const waitingFor = row.waitingForService
        const status = row.executionLocked && waitingFor
          ? text("مقفلة — في انتظار اكتمال ", "Locked — awaiting ") + (serviceLabels[waitingFor]?.[ar ? 0 : 1] || waitingFor)
          : row.isCompleted ? text("مكتملة", "Completed")
          : !state.processing ? text("في انتظار تأكيد بدء التنفيذ", "Awaiting processing confirmation")
          : row.stages.some(stage => stage.status === "in_progress") ? text("قيد التنفيذ", "In progress") : text("متاحة للتنفيذ", "Ready for processing")
        return (
          <div style={serviceStyle(row.serviceKey)} key={row.serviceId} className={`rounded-2xl border p-4 ${serviceTheme(row.serviceKey)}`}>
            <ExecutionPanel title={`${row.executionOrder}. ${title}`} status={status} open={open === row.serviceId} onToggle={() => toggle(row.serviceId)}>
              <ol className="mb-3 space-y-2 text-sm">
                {row.stages.map(stage => (
                  <li key={stage.stageKey}>
                    <div className="flex justify-between gap-3">
                      <span>{text(stage.labelAr, stage.labelEn)}</span>
                      <span>{stage.status === "completed" ? "✓" : stage.status === "in_progress" ? text("قيد التنفيذ", "In progress") : "○"}</span>
                    </div>
                    {stage.staffNote && <p className="mt-1 whitespace-pre-wrap text-xs">{stage.staffNote}</p>}
                  </li>
                ))}
              </ol>
              {state.canManage && !row.isCompleted && (
                <form key={`${row.serviceId}:${row.revision}`} onSubmit={event => void save(event, row)}>
                  <fieldset disabled={busy || row.executionLocked || !state.processing} className="grid gap-2 sm:grid-cols-2 disabled:opacity-50">
                    <select name="stageKey" defaultValue={row.stages[Math.max(0, row.currentStageIndex)]?.stageKey}
                      aria-label={text("المرحلة", "Stage")} className="nl-control min-w-0 p-2 text-sm">
                      {row.stages.map(stage => <option key={stage.stageKey} value={stage.stageKey}>{text(stage.labelAr, stage.labelEn)}</option>)}
                    </select>
                    <select name="status" defaultValue="in_progress" aria-label={text("حالة المرحلة", "Stage status")} className="nl-control min-w-0 p-2 text-sm">
                      <option value="in_progress">{text("قيد التنفيذ", "In progress")}</option>
                      <option value="completed">{text("مكتملة", "Completed")}</option>
                      <option value="not_started">{text("لم تبدأ / تصحيح", "Not started / correction")}</option>
                    </select>
                    <textarea name="staffNote" maxLength={1000} placeholder={text("ملاحظة ظاهرة للعميل (اختياري)", "Customer-visible note (optional)")}
                      className="rounded-lg border bg-white p-2 text-sm sm:col-span-2 dark:bg-app-card" />
                    <button type="submit" className="nl-action p-2 font-bold">{text("حفظ التحديث", "Save update")}</button>
                  </fieldset>
                </form>
              )}
            </ExecutionPanel>
          </div>
        )
      })}
    </section>
  )
}
