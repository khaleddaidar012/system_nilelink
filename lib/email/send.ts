import { getEmailConfig } from "./config"
import { getProvider } from "./providers"
import type { SendEmailOptions } from "./types"
import { getCompanyEmailSignature } from "./templates/company-signature"
import { plainTextFromHtml } from "./message"

export async function sendEmail(options: SendEmailOptions): Promise<void> {
  await sendEmailWithReceipt(options)
}

export async function sendEmailWithReceipt(options: SendEmailOptions): Promise<string> {
  const config = getEmailConfig()
  const provider = getProvider(config)
  const locale = options.locale || "en"
  const signature = getCompanyEmailSignature(locale, config.signatureProfile)
  const sourceText = options.text || plainTextFromHtml(options.html)
  const htmlMain = options.html.slice(0, quotedHtmlIndex(options.html))
  const textMain = sourceText.slice(0, quotedTextIndex(sourceText))
  const htmlAlreadySigned = htmlMain.includes('data-nilelink-signature="v1"') || htmlMain.includes("wa.me/201000018549") || htmlMain.includes("data-nilelink-signature=v1")
  const textAlreadySigned = textMain.includes("https://nilelinklogistics.com/ar/request-quote") || textMain.includes("https://nilelinklogistics.com/en/request-quote") || textMain.includes("wa.me/201000018549")
  const html = options.includeSignature === false || htmlAlreadySigned ? options.html : insertBeforeQuotedContent(options.html, signature.html)
  const text = options.includeSignature === false || textAlreadySigned ? sourceText : insertBeforeQuotedText(sourceText, signature.text)

  const result = await provider.send({
    to: options.to || config.to,
    subject: options.subject,
    html,
    text,
    replyTo: options.replyTo,
    attachments: options.attachments,
    idempotencyKey: options.idempotencyKey,
  })

  if (!result.success) {
    throw new Error(`Email send failed: ${result.error}`)
  }
  if (!result.messageId) throw new Error("Email provider returned no receipt")
  return result.messageId
}

function insertBeforeQuotedContent(message: string, signature: string): string {
  const quoteIndex = quotedHtmlIndex(message)
  if (quoteIndex < message.length) return `${message.slice(0, quoteIndex)}${signature}${message.slice(quoteIndex)}`
  const closing = /<\/body\s*>/i.exec(message) || /<\/html\s*>/i.exec(message)
  if (closing && closing.index >= 0) return `${message.slice(0, closing.index)}${signature}${message.slice(closing.index)}`
  return `${message}${signature}`
}

function quotedHtmlIndex(message: string): number {
  const marker = /<blockquote\b|<div\b(?=[^>]*(?:class=["'][^"']*(?:gmail_quote|yahoo_quoted)|id=["'](?:divRplyFwdMsg|mail-editor-reference-message-container)))[^>]*>|(?:-{2,}\s*Original Message\s*-{2,})/i
  const quote = marker.exec(message)
  return quote && quote.index >= 0 ? quote.index : message.length
}

function insertBeforeQuotedText(message: string, signature: string): string {
  const quoteIndex = quotedTextIndex(message)
  if (quoteIndex < message.length) return `${message.slice(0, quoteIndex).trimEnd()}\n\n${signature}\n\n${message.slice(quoteIndex).trimStart()}`
  return `${message.trimEnd()}\n\n${signature}`
}

function quotedTextIndex(message: string): number {
  const marker = /^(?:-{2,}\s*Original Message\s*-{2,}|On .+wrote:|From:\s.+\nSent:\s.+)$/im
  const quote = marker.exec(message)
  return quote && quote.index >= 0 ? quote.index : message.length
}
