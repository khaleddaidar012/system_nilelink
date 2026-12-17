"use client"
import {useCallback,useEffect,useState} from "react"
import {Clock, FileText, UploadCloud} from "lucide-react"
import {useLocale} from "next-intl"
import {usePortalLiveRefresh} from "@/hooks/useLiveUpdates"
export function UCRSection({requestId,admin=false,onUpdated}:{requestId:string;admin?:boolean;onUpdated?:()=>void}){
 const ar=useLocale()==="ar",url=`/api/${admin?"admin":"portal"}/requests/${requestId}/ucr`
 const [state,setState]=useState<any>(null),[mode,setMode]=useState<"provide"|"request">("provide"),[value,setValue]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState("")
 const [uploadingBooking,setUploadingBooking]=useState(false),[bookingMsg,setBookingMsg]=useState("")
 const load=useCallback(async()=>{try{const response=await fetch(url,{cache:"no-store"});if(!response.ok)throw new Error();const data=await response.json();setState(data);if(admin)setMode(data.canProvide?"provide":"request");setError("")}catch{setError(ar?"تعذّر تحميل حالة UCR":"Unable to load UCR status")}},[url,ar,admin])
 useEffect(()=>{void load()},[load]);usePortalLiveRefresh(()=>{void load()},["request_updated"])
 const save=async()=>{
  setBusy(true);setError("");setMessage("")
  try{const response=await fetch(url,{method:admin?"PUT":"POST",headers:{"content-type":"application/json"},body:JSON.stringify({revision:state.revision,...(admin?{mode}:{}),...((!admin||mode==="provide")?{value}:{})})});const result=await response.json();if(!response.ok)throw new Error(result.error||"Unable to save");setMessage(ar?"تم الحفظ وإرسال الإشعار":"Saved and notification sent");setValue("");await load();onUpdated?.()}catch(failure){await load();setError(failure instanceof Error?failure.message:"Unable to save")}finally{setBusy(false)}
 }
 if(!state)return error?<div className="rounded-xl border border-amber-200 p-3 text-xs"><p role="alert">{error}</p><button onClick={()=>void load()} className="underline">{ar?"إعادة المحاولة":"Retry"}</button></div>:null
 if(!state.required)return null
 const labels:Record<string,string>=ar?{pending:"لم يُحدد الرقم بعد",requested_from_customer:"في انتظار رقم UCR من العميل",submitted_by_customer:"تم استلام الرقم من العميل",provided_by_admin:"تم توفير الرقم من الفريق"}:{pending:"Reference pending",requested_from_customer:"Waiting for the customer's UCR",submitted_by_customer:"Customer reference received",provided_by_admin:"Reference provided by our team"}
 return <section className="space-y-3 rounded-2xl border border-sky-200 bg-white p-5 dark:border-sky-900 dark:bg-app-card"><h2 className="font-bold">{ar?"المرجع الجمركي — UCR":"Customs reference — UCR"}</h2><p className={state.status==="requested_from_customer"?"ucr-waiting inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-bold":"text-sm text-slate-500 dark:text-app-text-secondary"}>{state.status==="requested_from_customer"&&<Clock aria-hidden="true" className="h-4 w-4 shrink-0"/>}{labels[state.status]||state.status}</p>{state.value&&<p className="font-mono text-lg font-bold text-emerald-600" dir="ltr">{state.value}</p>}{error&&<p role="alert" className="text-xs text-rose-600">{error}</p>}{message&&<p role="status" className="text-xs text-emerald-600">{message}</p>}
  {admin&&state.canManage&&<p className="text-xs text-slate-500">{state.canProvide?(ar?"التخليص مقبول ضمن العرض؛ أدخل الرقم ليظهر للعميل.":"Customs clearance was accepted. Provide the reference for the customer."):(ar?"التخليص غير مشمول؛ يمكنك طلب الرقم من العميل اختياريًا، أو متابعة العمل دون طلبه.":"Customs clearance is not included. Request the customer's reference optionally, or continue without requesting it.")}</p>}
  {(admin&&state.canManage||!admin&&!state.canProvide&&state.status==="requested_from_customer")&&<div className="flex flex-wrap gap-2">{(!admin||mode==="provide")&&<label className="min-w-48 flex-1 text-xs">{ar?"رقم UCR من وكيلك الجمركي":"UCR from your customs broker"}<input maxLength={100} value={value} onChange={event=>setValue(event.target.value)} disabled={busy} dir="ltr" className="mt-1 w-full rounded-lg border bg-transparent px-3 py-2 text-sm" /></label>}<button disabled={busy||((!admin||mode==="provide")&&!value.trim())} onClick={()=>void save()} className="self-end rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">{busy?ar?"جارٍ الحفظ":"Saving":admin&&mode==="request"?ar?"إرسال طلب للعميل":"Request from customer":ar?"حفظ وإرسال":"Save and send"}</button></div>}
  {/* Task 86: Right after UCR is entered, prompt to upload Booking PDF */}
  {state.value && (
    <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-700 dark:bg-slate-900/40">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
          <FileText className="h-4 w-4 text-primary-600" />
          <span>{ar ? "الخطوة التالية: رفع ملف Booking (PDF)" : "Next Step: Upload Booking (PDF)"}</span>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-primary-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-primary-700">
          <UploadCloud className="h-3.5 w-3.5" />
          <span>{uploadingBooking ? (ar ? "جارٍ الرفع…" : "Uploading…") : (ar ? "رفع Booking PDF" : "Upload Booking PDF")}</span>
          <input
            type="file"
            accept="application/pdf"
            className="sr-only"
            disabled={uploadingBooking}
            onChange={async (e) => {
              const file = e.target.files?.[0]
              e.target.value = ""
              if (!file) return
              if (file.type !== "application/pdf" || file.size === 0 || file.size > 10 * 1024 * 1024) {
                setBookingMsg(ar ? "يرجى اختيار ملف PDF صالح (بحد أقصى 10MB)." : "Please select a valid PDF file (max 10MB).")
                return
              }
              setUploadingBooking(true)
              setBookingMsg("")
              try {
                const fd = new FormData()
                fd.append("files", file)
                fd.append("categories", "other")
                fd.append("titles", `Booking PDF — UCR ${state.value}`)
                fd.append("entityId", requestId)
                const res = await fetch("/api/portal/documents/upload", { method: "POST", body: fd })
                const data = await res.json()
                if (!res.ok || !data.success) throw new Error(data.error || "Upload failed")
                setBookingMsg(ar ? "تم رفع ملف Booking (PDF) بنجاح." : "Booking PDF uploaded successfully.")
                onUpdated?.()
              } catch {
                setBookingMsg(ar ? "تعذر رفع ملف الـ Booking، حاول مرة أخرى." : "Failed to upload Booking PDF.")
              } finally {
                setUploadingBooking(false)
              }
            }}
          />
        </label>
      </div>
      {bookingMsg && <p className="mt-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">{bookingMsg}</p>}
    </div>
  )}
 </section>
}
