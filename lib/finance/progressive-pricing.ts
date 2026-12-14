import {minor,decimal,type PricingTier} from "../shipments/accounting"

import { progressivePricingSchema, type ProgressivePricing } from "./progressive-pricing-schema"
export { progressivePricingSchema, type ProgressivePricing } from "./progressive-pricing-schema"
export const progressiveUnitLabels={shipment:["شحنة","shipment"],day:["يوم","day"],night:["ليلة بياتة","overnight stay"],hour:["ساعة","hour"],container:["حاوية","container"],other:["وحدة","unit"]} as const
export function calculateProgressivePricing(value:ProgressivePricing){
 const input=progressivePricingSchema.parse(value)
 const tiers=input.tiers.map(tier=>{const quantity=Math.max(0,Math.min(input.quantity,tier.to??input.quantity)-tier.from+1);return {...tier,quantity,subtotal:decimal(minor(tier.unitPrice)*BigInt(quantity)),label:tier.label||`${tier.from}${tier.to===null?"+":tier.to===tier.from?"":`–${tier.to}`}`}})
 const total=decimal(tiers.reduce((sum,tier)=>sum+minor(tier.subtotal),BigInt(0)));minor(total)
 return {total,tiers}
}
export type QuotePriceRow={description:string;basePrice:number;additionalCharges:number;progressivePricing?:ProgressivePricing}
/** The server, rather than the submitted line total, prices each configured row. */
export function priceQuoteRows(rows:QuotePriceRow[],discount=0){
 let base=BigInt(0),extra=BigInt(0);const tiers:PricingTier[]=[]
 const breakdown=rows.map(row=>{
  const result=row.progressivePricing?calculateProgressivePricing(row.progressivePricing):null
  const basePrice=result?Number(result.total):row.basePrice
  base+=minor(String(basePrice));extra+=minor(String(row.additionalCharges))
  if(result)tiers.push(...result.tiers.filter(tier=>tier.quantity>0).map(tier=>({label:`${row.description} · ${tier.label}`.slice(0,160),quantity:String(tier.quantity),unitPrice:tier.unitPrice})))
  else if(basePrice>0)tiers.push({label:row.description.slice(0,160),quantity:"1",unitPrice:decimal(minor(String(basePrice)))})
  if(row.additionalCharges>0)tiers.push({label:`${row.description} · رسوم إضافية / Extra charges`.slice(0,160),quantity:"1",unitPrice:decimal(minor(String(row.additionalCharges)))})
  return {...row,basePrice}
 })
 const total=base+extra-minor(String(discount));if(total<BigInt(0))throw new Error("Discount exceeds row prices")
 const finalPrice=decimal(total);minor(finalPrice)
 return {breakdown,basePrice:Number(decimal(base)),additionalCharges:Number(decimal(extra)),finalPrice:Number(finalPrice),tiers}
}
