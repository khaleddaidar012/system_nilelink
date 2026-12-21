import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { getMailboxEmailSignature } from '../../lib/email/templates/company-signature.ts'
import { EmailBody, emailDocument } from '../../components/admin/mailbox/EmailBody.tsx'

test('original HTML is rendered by default in an opaque sandbox with only the sizing script', () => {
  const original = '<table style="width:640px"><tr><td><img src="data:image/png;base64,AAA" alt="Fixture logo"><h1>Original fixture</h1></td></tr></table>'
  const document = emailDocument(original)
  assert.ok(document.includes('<table style="width:640px">')); assert.ok(document.includes('<h1>Original fixture</h1>')); const script = document.match(/<script>([\s\S]*?)<\/script>/)?.[1]; assert.ok(script); assert.ok(document.includes(`script-src 'sha256-${createHash("sha256").update(script).digest("base64")}'`)); assert.ok(document.includes("script-src-attr 'none'")); assert.ok(document.includes("connect-src 'none'")); assert.ok(document.includes("form-action 'none'"))
  const rendered = renderToStaticMarkup(createElement(EmailBody, { html: original, text: 'Alternative text', title: 'Fixture email', emptyText: 'Empty' }))
  assert.match(rendered, /sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"/); assert.match(rendered, /referrerPolicy="no-referrer"/); assert.match(rendered, /w-full/)
  assert.ok(!rendered.includes('allow-forms')); assert.ok(!rendered.includes('allow-same-origin')); assert.ok(!rendered.includes('Alternative text'))
})
test('plain text and empty email remain readable and HTML-escaped', () => {
  const rendered = renderToStaticMarkup(createElement(EmailBody, { text: '<script>not markup</script>\nSecond line', title: 'Text', emptyText: 'Empty' }))
  assert.ok(!rendered.includes('<iframe')); assert.ok(rendered.includes('&lt;script&gt;')); assert.ok(rendered.includes('Second line'))
  assert.ok(renderToStaticMarkup(createElement(EmailBody, { html: '  ', title: 'Empty', emptyText: 'No message content' })).includes('No message content'))
})

test('email HTML opens approved web and contact links outside the message frame', () => {
  const original = `<html lang="ar"><body dir="rtl" style="background:#f0f0f0">
    <a href="https://nilelinklogistics.com" target="_self" ping="https://example.test/track"><img src="https://example.test/logo.png" alt="Logo"></a>
    <a href="//wa.me/201000018549" target="_parent">WhatsApp</a>
    <a href="mailto:info@nilelinklogistics.com">Email</a><a href="tel:+20572222008">Phone</a>
    </body></html>`
  const document = emailDocument(original)
  assert.match(document, /<body dir="rtl" style="background:#f0f0f0">/)
  assert.match(document, /<img src="https:\/\/example\.test\/logo\.png" alt="Logo">/)
  for (const url of ['https://nilelinklogistics.com/', 'https://wa.me/201000018549', 'mailto:info@nilelinklogistics.com', 'tel:+20572222008']) {
    assert.ok(document.includes(`href="${url}" target="_blank" rel="noopener noreferrer"`))
  }
  assert.doesNotMatch(document, /\bping=|target="_(self|parent)"/)
})

test('message content cannot set navigation or open disallowed destinations', () => {
  const document = emailDocument(`<base href="https://untrusted.example/" target="_blank">
    <meta http-equiv="refresh" content="0;url=https://untrusted.example/">
    <a href="/admin">Relative path</a><a href="data:text/html,content">Embedded file</a>
    <iframe srcdoc="Nested content"></iframe><script>Untrusted script</script>
    <form action="https://example.test/" target="_blank"><button>Submit</button></form>`)
  assert.doesNotMatch(document, /<base|http-equiv="refresh"|<iframe|Untrusted script/)
  assert.match(document, /<a>Relative path<\/a><a>Embedded file<\/a>/)
  assert.match(document, /form-action 'none'/)
})

test('plain-text URLs and signature previews use the same new-tab behavior', () => {
  const rendered = renderToStaticMarkup(createElement(EmailBody, {
    text: 'Visit https://nilelinklogistics.com, or use tel:+20572222008.',
    title: 'Plain email',
    emptyText: 'Empty',
  }))
  assert.match(rendered, /href="https:\/\/nilelinklogistics\.com\/" target="_blank" rel="noopener noreferrer"/)
  assert.match(rendered, /href="tel:\+20572222008" target="_blank" rel="noopener noreferrer"/)
  const preview = getMailboxEmailSignature(true).html
  assert.match(preview, /href="https:\/\/nilelinklogistics\.com" target="_blank" rel="noopener noreferrer"[^>]*><img/)
  assert.match(preview, /href="mailto:info@nilelinklogistics\.com" target="_blank" rel="noopener noreferrer"/)
})

test('original design rules, image dimensions and signature are left intact', () => {
  const original = '<html lang="ar"><head><style>table{border-collapse:separate}body{color:#2a467c}</style></head><body dir="rtl" bgcolor="#dceefa"><table cellspacing="8"><tr><td><img src="https://example.test/banner.png" width="480" height="160"><p data-nilelink-signature="v1">Sender signature</p></td></tr></table></body></html>'
  const document = emailDocument(original)
  assert.match(document, /<html lang="ar">/)
  assert.match(document, /table{border-collapse:separate}body{color:#2a467c}/)
  assert.match(document, /<body dir="rtl" bgcolor="#dceefa">/)
  assert.match(document, /<table cellspacing="8">/)
  assert.match(document, /width="480" height="160"/)
  assert.match(document, /<p data-nilelink-signature="v1">Sender signature<\/p>/)
  assert.doesNotMatch(document, /border-collapse:collapse|data-nilelink-signature]{display:none/)
})
