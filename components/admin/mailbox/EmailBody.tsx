"use client"

import { Fragment, useLayoutEffect, useMemo, useRef, useState } from "react"
import { defaultTreeAdapter, parse, parseFragment, serialize, type DefaultTreeAdapterTypes } from "parse5"

const externalLinkProps = { target: "_blank", rel: "noopener noreferrer" } as const
// The frame policy permits this exact script and blocks sender JavaScript.
const measureScript = `(() => {
  const reportHeight = () => {
    const body = document.body;
    if (!body) return;
    const range = document.createRange();
    range.selectNodeContents(body);
    const bodyRect = body.getBoundingClientRect();
    const contentRect = range.getBoundingClientRect();
    const bottomMargin = parseFloat(getComputedStyle(body).marginBottom) || 0;
    const height = Math.ceil(Math.max(bodyRect.bottom, contentRect.bottom) + scrollY + bottomMargin);
    parent.postMessage({ type: "nilelink-email-height", height }, "*");
  };
  addEventListener("DOMContentLoaded", () => {
    if (!document.body) return;
    new ResizeObserver(reportHeight).observe(document.body);
    addEventListener("resize", reportHeight);
    document.addEventListener("load", reportHeight, true);
    reportHeight();
  });
  addEventListener("load", reportHeight);
  addEventListener("message", event => {
    if (event.source === parent && event.data === "nilelink-measure-email") reportHeight();
  });
})();`
const measureScriptHash = "sha256-ZuPYhpnmjmFcl9F0qIgZS5zCaEwFvXGcExlPzRtVMXo="

const blockedElements = new Set(["base", "iframe", "embed", "object", "script"])
const navigationAttributes = new Set(["href", "target", "rel", "download", "ping", "referrerpolicy", "attributionsrc"])

function externalUrl(value: string): string | undefined {
  try {
    const candidate = value.trim()
    const url = new URL(candidate.startsWith("//") ? `https:${candidate}` : candidate)
    if (url.protocol === "mailto:" || url.protocol === "tel:") return url.href
    if ((url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password) return url.href
  } catch {
    return undefined
  }
}

function updateLinks(parent: DefaultTreeAdapterTypes.ParentNode) {
  parent.childNodes = parent.childNodes.filter(node => {
    if (!defaultTreeAdapter.isElementNode(node)) return true
    if (blockedElements.has(node.tagName)) return false
    if (node.tagName === "meta" && node.attrs.some(attr => attr.name === "http-equiv")) return false

    if (node.tagName === "a" || node.tagName === "area") {
      const href = node.attrs.find(attr => attr.name === "href" && !attr.namespace)
        ?? node.attrs.find(attr => attr.name === "href" && attr.prefix === "xlink")
      const url = href && externalUrl(href.value)
      node.attrs = node.attrs.filter(attr => !navigationAttributes.has(attr.name))
      if (url) {
        node.attrs.push({ name: "href", value: url })
        for (const [name, value] of Object.entries(externalLinkProps)) node.attrs.push({ name, value })
      }
    }

    updateLinks(node)
    return true
  })
}

/** Email remains isolated. Only validated links can leave the frame. */
export function emailDocument(html: string) {
  const document = parse(`<!doctype html>${html}`, { scriptingEnabled: false })
  updateLinks(document)
  const root = document.childNodes.find(defaultTreeAdapter.isElementNode)!
  const head = root.childNodes.find(defaultTreeAdapter.isElementNode)!
  const trustedHead = parseFragment(`<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src '${measureScriptHash}'; script-src-attr 'none'; connect-src 'none'; frame-src 'none'; object-src 'none'; img-src https: data:; style-src 'unsafe-inline'; font-src data:; media-src https: data:; form-action 'none'; base-uri 'none'"><style>:where(html){color-scheme:light;background:#fff}</style><script>${measureScript}</script>`)
  const firstChild = head.childNodes[0]
  for (const node of trustedHead.childNodes) {
    if (firstChild) defaultTreeAdapter.insertBefore(head, node, firstChild)
    else defaultTreeAdapter.appendChild(head, node)
  }
  return serialize(document, { scriptingEnabled: false })
}

function plainTextLinks(text: string) {
  const links = Array.from(text.matchAll(/\b(?:https?:\/\/|mailto:|tel:)[^\s<>"']+/gi))
  let cursor = 0
  const parts = links.map(({ 0: match, index }) => {
    const label = match.replace(/[.,!?;]+$/, "")
    const url = externalUrl(label)
    const before = text.slice(cursor, index)
    cursor = index + match.length
    return (
      <Fragment key={index}>
        {before}
        {url ? <><a href={url} {...externalLinkProps} className="underline">{label}</a>{match.slice(label.length)}</> : match}
      </Fragment>
    )
  })
  return <>{parts}{text.slice(cursor)}</>
}

export function EmailBody({ html, text, title, emptyText }: { html?: string; text?: string; title: string; emptyText: string }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [height, setHeight] = useState<{ source: string; pixels: number }>()
  const srcDoc = useMemo(() => html?.trim() ? emailDocument(html) : undefined, [html])

  useLayoutEffect(() => {
    const source = srcDoc ?? ""
    if (!source) return
    function resize(event: MessageEvent) {
      if (event.origin !== "null" || event.source !== frame.current?.contentWindow) return
      if (event.data?.type !== "nilelink-email-height" || !Number.isSafeInteger(event.data.height) || event.data.height < 0) return
      const pixels = Math.min(822, Math.max(46, event.data.height + 2))
      setHeight(previous => previous && previous.source === source && previous.pixels === pixels ? previous : { source, pixels })
    }

    window.addEventListener("message", resize)
    return () => window.removeEventListener("message", resize)
  }, [srcDoc])

  if (!srcDoc) {
    return <div dir="auto" className="whitespace-pre-wrap break-words text-sm leading-7 [overflow-wrap:anywhere]">{text ? plainTextLinks(text) : emptyText}</div>
  }

  return (
    <iframe
      ref={frame}
      title={title}
      sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
      referrerPolicy="no-referrer"
      className="block max-h-[min(72dvh,822px)] w-full min-w-0 rounded-xl border border-slate-200 bg-white dark:border-app-border-strong"
      style={{ height: height?.source === srcDoc ? height.pixels : "min(54dvh, 420px)" }}
      onLoad={event => event.currentTarget.contentWindow?.postMessage("nilelink-measure-email", "*")}
      srcDoc={srcDoc}
    />
  )
}
