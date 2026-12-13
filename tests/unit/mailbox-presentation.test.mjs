import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { EmailBody, emailDocument } from '../../components/admin/mailbox/EmailBody.tsx'

test('original HTML is rendered by default in an opaque sandbox without scripts or referrers', () => {
  const original = '<table style="width:640px"><tr><td><img src="data:image/png;base64,AAA" alt="Fixture logo"><h1>Original fixture</h1></td></tr></table>'
  const document = emailDocument(original)
  assert.ok(document.includes(original)); assert.ok(document.includes("script-src 'none'")); assert.ok(document.includes("connect-src 'none'")); assert.ok(document.includes("form-action 'none'"))
  const rendered = renderToStaticMarkup(createElement(EmailBody, { html: original, text: 'Alternative text', title: 'Fixture email', emptyText: 'Empty' }))
  assert.match(rendered, /sandbox=""/); assert.match(rendered, /referrerPolicy="no-referrer"/); assert.match(rendered, /w-full/)
  assert.ok(!rendered.includes('allow-scripts')); assert.ok(!rendered.includes('allow-same-origin')); assert.ok(!rendered.includes('Alternative text'))
})
test('plain text and empty email remain readable and HTML-escaped', () => {
  const rendered = renderToStaticMarkup(createElement(EmailBody, { text: '<script>not markup</script>\nSecond line', title: 'Text', emptyText: 'Empty' }))
  assert.ok(!rendered.includes('<iframe')); assert.ok(rendered.includes('&lt;script&gt;')); assert.ok(rendered.includes('Second line'))
  assert.ok(renderToStaticMarkup(createElement(EmailBody, { html: '  ', title: 'Empty', emptyText: 'No message content' })).includes('No message content'))
})
