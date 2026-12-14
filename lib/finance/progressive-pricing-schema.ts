import { z } from "zod"
const price=z.string().regex(/^(0|[1-9]\d{0,9})(\.\d{1,2})?$/)
export const progressivePricingSchema=z.object({
 unit:z.enum(["shipment","day","night","hour","container","other"]),unitLabel:z.string().trim().max(40).optional(),
 quantity:z.number().int().min(1).max(1000000),
 tiers:z.array(z.object({from:z.number().int().min(1).max(1000000),to:z.number().int().min(1).max(1000000).nullable(),unitPrice:price,label:z.string().trim().max(160).optional()}).strict()).min(1).max(30),
}).strict().superRefine((input,context)=>{
 let next=1
 for(const [index,tier] of input.tiers.entries()){
  if(tier.from!==next)context.addIssue({code:"custom",path:["tiers",index,"from"],message:"Tiers must start at one and cover consecutive units without gaps or overlaps"})
  if(tier.to!==null&&tier.to<tier.from)context.addIssue({code:"custom",path:["tiers",index,"to"],message:"Tier end must follow its start"})
  if(tier.to===null&&index!==input.tiers.length-1)context.addIssue({code:"custom",path:["tiers",index,"to"],message:"Only the last tier can be open ended"})
  next=(tier.to??1000000)+1
 }
 const last=input.tiers.at(-1)
 if(last?.to!==null&&input.quantity>(last?.to??0))context.addIssue({code:"custom",path:["quantity"],message:"Pricing tiers must cover the full quantity"})
 if(input.unit==="other"&&!input.unitLabel)context.addIssue({code:"custom",path:["unitLabel"],message:"Enter the unit name"})
})
export type ProgressivePricing=z.infer<typeof progressivePricingSchema>
