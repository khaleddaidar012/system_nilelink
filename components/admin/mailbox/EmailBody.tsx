/** Original email stays in an opaque-origin sandbox, without scripts, forms or parent access. */
export function emailDocument(html: string, hideCompanySignature = false) {
  const signatureStyle = hideCompanySignature ? '[data-nilelink-signature]{display:none!important}' : ''
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'none'; connect-src 'none'; frame-src 'none'; object-src 'none'; img-src https: data:; style-src 'unsafe-inline'; font-src data:; media-src https: data:; form-action 'none'; base-uri 'none'"><style>html{color-scheme:light;background:#fff}body{margin:0;padding:12px;font:14px/1.6 system-ui,sans-serif;overflow-wrap:anywhere;color:#111827}img{max-width:100%;height:auto}table{max-width:100%;border-collapse:collapse}pre{white-space:pre-wrap;overflow-wrap:anywhere}a{overflow-wrap:anywhere}${signatureStyle}</style></head><body>${html}</body></html>`
}

export function EmailBody({ html, text, title, emptyText, hideCompanySignature = false }: { html?: string; text?: string; title: string; emptyText: string; hideCompanySignature?: boolean }) {
  if (!html?.trim()) return <div dir="auto" className="whitespace-pre-wrap break-words text-sm leading-7 [overflow-wrap:anywhere]">{text || emptyText}</div>
  return <iframe title={title} sandbox="" referrerPolicy="no-referrer" className="block h-[min(72dvh,820px)] min-h-80 w-full min-w-0 rounded-xl border border-slate-200 bg-white dark:border-app-border-strong" srcDoc={emailDocument(html, hideCompanySignature)} />
}
