"use client"
import {useCallback,useEffect,useState} from "react"
import {useParams,useSearchParams} from "next/navigation"
import {useLocale} from "next-intl"
import {Link} from "@/navigation"
import {PortalHeader} from "@/components/portal/PortalHeader"
import {QuoteDetails} from "@/components/portal/quotes/QuoteDetailsModal"
import {usePortalLiveRefresh} from "@/hooks/useLiveUpdates"
import {ProfessionalPrintPage} from "@/components/shared/ProfessionalPrintPage"
export default function PortalQuotePage(){
 const {id}=useParams(),ar=useLocale()==="ar"
 const search=useSearchParams(),printMode=search.get("print")==="1"
 const [quote,setQuote]=useState<any>(null),[loading,setLoading]=useState(true),[error,setError]=useState(false)
 const load=useCallback(async()=>{try{const response=await fetch('/api/portal/quotes/'+id,{cache:'no-store'});if(!response.ok)throw new Error();const result=await response.json();setQuote({...result.quote,items:result.items||[]});setError(false)}catch{setError(true)}finally{setLoading(false)}},[id])
 useEffect(()=>{void load()},[load]);usePortalLiveRefresh(()=>{void load()},['quote_updated'])
 if(!loading&&!error&&quote&&printMode){
  const statusLabels:Record<string,string>={draft:ar?"مسودة":"Draft",pending:ar?"قيد المراجعة":"Pending",sent:ar?"مرسل":"Sent",viewed:ar?"تمت المشاهدة":"Viewed",accepted:ar?"مقبول":"Accepted",partially_accepted:ar?"مقبول جزئيًا":"Partially accepted",rejected:ar?"مرفوض":"Rejected",expired:ar?"منتهي":"Expired"}
  return <ProfessionalPrintPage title={ar?"عرض سعر":"Quotation"} subtitle={quote.requestId?.subject||undefined} recordNumber={quote.quoteNumber} dateRange={`${ar?"تاريخ الإصدار":"Issued"}: ${quote.createdAt?new Date(quote.createdAt).toLocaleDateString(ar?"ar-EG":"en-US"):"—"} · ${ar?"ساري حتى":"Valid until"}: ${quote.validUntil?new Date(quote.validUntil).toLocaleDateString(ar?"ar-EG":"en-US"):"—"}`} filters={[statusLabels[quote.status]||quote.status]} footerNote={ar?"نايل لينك للخدمات اللوجستية · عرض سعر صادر لحسابك":"Nile Link Logistics · Quotation issued to your account"}>
   {quote.requestId?.origin||quote.requestId?.destination?<p className="mb-4 text-sm"><strong>{ar?"المسار":"Route"}:</strong> {quote.requestId?.origin||"—"} → {quote.requestId?.destination||"—"}</p>:null}
   <table><thead><tr>{[ar?"الخدمة":"Service",ar?"السعر الأساسي":"Base price",ar?"رسوم إضافية":"Additional charges",ar?"الخصم":"Discount",ar?"الإجمالي":"Total"].map(label=><th key={label}>{label}</th>)}</tr></thead><tbody>{(quote.items||[]).map((item:any,index:number)=><tr key={item._id||`${item.serviceKey}-${index}`}><td><strong>{String(item.serviceKey||"—").replace(/_/g," ")}</strong>{item.breakdown?.length>0&&<ul>{item.breakdown.map((part:any,row:number)=><li key={`${part.description}-${row}`}>{part.description}: {Number(part.basePrice||0).toLocaleString(ar?"ar-EG":"en-US",{minimumFractionDigits:2})} {item.currency||quote.currency}</li>)}</ul>}{item.note&&<p className="mt-1 text-xs">{item.note}</p>}</td><td>{Number(item.basePrice||0).toLocaleString(ar?"ar-EG":"en-US",{minimumFractionDigits:2})} {item.currency||quote.currency}</td><td>{Number(item.additionalCharges||0).toLocaleString(ar?"ar-EG":"en-US",{minimumFractionDigits:2})} {item.currency||quote.currency}</td><td>{Number(item.discount||0).toLocaleString(ar?"ar-EG":"en-US",{minimumFractionDigits:2})} {item.currency||quote.currency}</td><td><strong>{Number(item.finalPrice||0).toLocaleString(ar?"ar-EG":"en-US",{minimumFractionDigits:2})} {item.currency||quote.currency}</strong></td></tr>)}</tbody><tfoot><tr className="nl-print-total"><td colSpan={4}>{ar?"الإجمالي الكلي":"Grand total"}</td><td>{Number(quote.totalAmount||0).toLocaleString(ar?"ar-EG":"en-US",{minimumFractionDigits:2})} {quote.currency||"EGP"}</td></tr></tfoot></table>
   {quote.notes&&<section className="mt-5"><h2 className="mb-2 text-sm font-bold">{ar?"الشروط والملاحظات":"Terms and notes"}</h2><p className="whitespace-pre-wrap text-sm">{quote.notes}</p></section>}
   <div className="nl-no-print mt-5 flex justify-end"><Link href={`/portal/quotes/${id}`} className="rounded-lg border px-3 py-2 text-sm">{ar?"العودة للعرض":"Back to quotation"}</Link></div>
  </ProfessionalPrintPage>
 }
 return <div>
  <PortalHeader title={ar ? "تفاصيل عرض السعر" : "Quotation details"} />
  <div className="mx-auto w-full max-w-[var(--nl-grid-content-max)] space-y-4 p-4 sm:p-8">
    <Link href="/portal/quotes" className="inline-flex font-semibold text-[var(--nl-accent)] underline">{ar ? "العودة للعروض" : "Back to quotes"}</Link>
    {loading ? <p className="nl-state" role="status">{ar ? "جارٍ التحميل…" : "Loading…"}</p> : error ? (
      <div className="nl-alert space-y-2 p-4">
        <p role="alert">{ar ? "تعذّر تحميل العرض" : "Unable to load quotation"}</p>
        <button type="button" onClick={() => void load()} className="nl-control px-3">{ar ? "إعادة المحاولة" : "Retry"}</button>
      </div>
    ) : quote && <QuoteDetails quote={quote} onQuoteUpdated={() => void load()} />}
  </div>
 </div>
}
