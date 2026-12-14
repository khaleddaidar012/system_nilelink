import {getEmailConfig} from "@/lib/email/config"
import {sendEmailWithReceipt} from "@/lib/email/send"
import {createQuickQuoteHandler} from "@/lib/public/quick-quote"
import {getDatabaseProvider} from "@/lib/db/provider"
import {recordExternalQuotation} from "@/lib/quotation-invitations/external"

export const POST = createQuickQuoteHandler(async message => {
  const config = getEmailConfig()
  if (!config.enabled) throw new Error("Email delivery disabled")
  return sendEmailWithReceipt({...message, to: config.to, includeSignature: false})
}, (key, fingerprint, data) => getDatabaseProvider() === "d1" ? recordExternalQuotation(key, fingerprint, data) : Promise.resolve(true))
