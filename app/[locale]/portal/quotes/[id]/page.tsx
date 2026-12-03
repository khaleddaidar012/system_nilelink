"use client"
import {useCallback,useEffect,useState} from "react"
import {useParams} from "next/navigation"
import {useLocale} from "next-intl"
import {Link} from "@/navigation"
import {PortalHeader} from "@/components/portal/PortalHeader"
import {QuoteDetails} from "@/components/portal/quotes/QuoteDetailsModal"
import {usePortalLiveRefresh} from "@/hooks/useLiveUpdates"
export default function PortalQuotePage(){
 const {id}=useParams(),ar=useLocale()==="ar"
 const [quote,setQuote]=useState<any>(null),[loading,setLoading]=useState(true),[error,setError]=useState(false)
 const load=useCallback(async()=>{try{const response=await fetch('/api/portal/quotes/'+id,{cache:'no-store'});if(!response.ok)throw new Error();const result=await response.json();setQuote({...result.quote,items:result.items||[]});setError(false)}catch{setError(true)}finally{setLoading(false)}},[id])
 useEffect(()=>{void load()},[load]);usePortalLiveRefresh(()=>{void load()},['quote_updated'])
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
