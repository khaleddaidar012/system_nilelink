/**
 * MOB-036 — NileLink Logistics Store Visual Assets & Marketing Screenshots Generator.
 *
 * Uses a SINGLE headless Chrome CDP session (`Emulation.setDeviceMetricsOverride`) + Sharp
 * to generate:
 * - Official opaque RGB iOS 1024x1024 App Icon & Google Play 512x512 Icon
 * - Android Adaptive Foreground, Background & Monochrome (strictly inside 66% safe circle)
 * - Zero-Jump Light (#fbf9f5) & Dark (#0d0c0b) 1284x2778 Splash Screens + Android 12+ Icon
 * - Google Play 1024x500 Feature Graphic
 * - 12 Canonical Store Screenshots (6 EN + 6 AR at 1290x2796) captured from LIVE app screens
 *   at exact 390x844 mobile viewport @ 2x (780x1688) with ZERO edge clipping
 * - 12 Android Play Store Phone Derivatives (1080x1920)
 */

import { spawn } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync } from "node:fs"
import { mkdir, readFile, rm, writeFile } from "node:fs/promises"
import http from "node:http"
import net from "node:net"
import os from "node:os"
import path from "node:path"
import sharp from "sharp"

const MOBILE_ROOT = path.resolve(import.meta.dirname, "..")
const REPO_ROOT = path.resolve(MOBILE_ROOT, "..")
const BRAND_ROOT = path.join(REPO_ROOT, "public", "brand", "nilelink")
const STORE_ROOT = path.join(MOBILE_ROOT, "assets", "store")
const ICONS_DIR = path.join(STORE_ROOT, "icons")
const SHOTS_EN_DIR = path.join(STORE_ROOT, "screenshots", "en")
const SHOTS_AR_DIR = path.join(STORE_ROOT, "screenshots", "ar")
const SHOTS_ANDROID_EN_DIR = path.join(STORE_ROOT, "screenshots", "android", "en")
const SHOTS_ANDROID_AR_DIR = path.join(STORE_ROOT, "screenshots", "android", "ar")
const TMP_DIR = path.join(os.tmpdir(), "nilelink-mob036-render")

const CHROME_CANDIDATES = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
]

const METRO_BASE = process.env.MOB036_METRO_BASE || "http://localhost:8181"

const SCREENSHOT_PLAN = [
  {
    index: "01",
    slug: "home",
    task: "MOB-014",
    screenQuery: "customer_home",
    enEyebrow: "CUSTOMER PORTAL",
    enTitle: "All Shipments & Updates in One Place",
    enSub: "Instant KPIs, live milestones, quotes and invoices at a glance.",
    arEyebrow: "بوابة العميل",
    arTitle: "شحناتك وطلباتك في مكان واحد",
    arSub: "ملخص فوري للشحنات والمراحل والعروض والفواتير لحظيًا.",
  },
  {
    index: "02",
    slug: "tracking",
    task: "MOB-018",
    screenQuery: "request_detail",
    enEyebrow: "LIVE TIMELINE",
    enTitle: "Track Every Customs & Freight Milestone",
    enSub: "Verified UCR, booking, containers and clearance progress.",
    arEyebrow: "التتبع اللحظي",
    arTitle: "تتبع كل مرحلة حتى التسليم",
    arSub: "متابعة UCR والحجز والحاويات والتخليص الجمركي خطوة بخطوة.",
  },
  {
    index: "03",
    slug: "quotes",
    task: "MOB-020",
    screenQuery: "quote_detail",
    enEyebrow: "TRANSPARENT QUOTES",
    enTitle: "Review Itemized Quotes & Decide Instantly",
    enSub: "Clear line-item pricing in EGP or USD with full breakdown.",
    arEyebrow: "عروض الأسعار",
    arTitle: "راجع العروض واعتمدها بضغطة واحدة",
    arSub: "تسعير واضح ومفصّل لكل خدمة بالجنيه أو الدولار.",
  },
  {
    index: "04",
    slug: "invoices",
    task: "MOB-022",
    screenQuery: "invoices",
    enEyebrow: "FINANCE & PDF",
    enTitle: "Clear Balances & Official PDF Invoices",
    enSub: "Separated currency totals, partial payments and instant PDFs.",
    arEyebrow: "الفواتير والمدفوعات",
    arTitle: "رصيد واضح وفواتير PDF رسمية",
    arSub: "أرصدة منفصلة لكل عملة وتنزيل فوري للفواتير الرسمية.",
  },
  {
    index: "05",
    slug: "documents",
    task: "MOB-025",
    screenQuery: "review_upload&sim=request_doc",
    enEyebrow: "SMART SCANNER",
    enTitle: "Scan & Upload Shipping Docs Securely",
    enSub: "Edge detection, PDF compression and resumable uploads.",
    arEyebrow: "مكتبة الوثائق",
    arTitle: "امسح وارفع مستندات الشحن بأمان",
    arSub: "قص تلقائي للحواف وضغط مقروء ورفع قابل للاستئناف.",
  },
  {
    index: "06",
    slug: "chat",
    task: "MOB-026",
    screenQuery: "chat",
    enEyebrow: "DIRECT OPERATIONS",
    enTitle: "Chat Directly With Your Operations Team",
    enSub: "Real-time bilingual messaging tied directly to your account.",
    arEyebrow: "التواصل المباشر",
    arTitle: "تواصل مباشرة مع فريق التشغيل",
    arSub: "محادثات فورية بالعربية والإنجليزية مرتبطة بحساب شركتك.",
  },
]

function findChromePath() {
  for (const candidate of CHROME_CANDIDATES) {
    if (existsSync(candidate)) return candidate
  }
  throw new Error("Chrome/Edge executable not found on host.")
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address()
      srv.close(() => resolve(port))
    })
    srv.on("error", reject)
  })
}

async function launchCdpSession(chromePath) {
  const port = await getFreePort()
  const userDataDir = path.join(TMP_DIR, "chrome-profile")
  await mkdir(userDataDir, { recursive: true })
  const proc = spawn(
    chromePath,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--hide-scrollbars",
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userDataDir}`,
      "about:blank",
    ],
    { stdio: "ignore" },
  )

  let wsUrl = null
  const deadline = Date.now() + 20000
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`)
      if (res.ok) {
        const targets = await res.json()
        const pageTarget = targets.find((t) => t.type === "page" && t.webSocketDebuggerUrl)
        if (pageTarget) {
          wsUrl = pageTarget.webSocketDebuggerUrl
          break
        }
      }
    } catch {
      // keep polling until Chrome CDP is listening
    }
    await new Promise((r) => setTimeout(r, 150))
  }
  if (!wsUrl) {
    proc.kill()
    throw new Error("Failed to attach to Chrome CDP target.")
  }

  const ws = new WebSocket(wsUrl)
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true })
    ws.addEventListener("error", reject, { once: true })
  })

  let msgId = 0
  const pending = new Map()
  ws.addEventListener("message", (event) => {
    const parsed = JSON.parse(String(event.data))
    if (parsed.id && pending.has(parsed.id)) {
      const { resolve, reject } = pending.get(parsed.id)
      pending.delete(parsed.id)
      if (parsed.error) reject(new Error(parsed.error.message))
      else resolve(parsed.result)
    }
  })

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++msgId
      pending.set(id, { resolve, reject })
      ws.send(JSON.stringify({ id, method, params }))
    })

  await send("Page.enable")
  await send("Runtime.enable")

  const captureUrl = async (url, { width, height, scale = 1, mobile = false, waitAppReady = false }) => {
    await send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: scale,
      mobile,
    })
    await send("Page.navigate", { url })
    // Wait until document ready + (if Expo app) past splash screen with real content mounted
    const start = Date.now()
    while (Date.now() - start < 25000) {
      const evalRes = await send("Runtime.evaluate", {
        expression: `(() => {
          if (document.readyState !== 'complete') return 'loading';
          const text = (document.body?.innerText || '').trim();
          ${
            waitAppReady
              ? `if (text.length < 40) return 'empty';
                 if (text.includes('Your Link to Global Trade.') && text.length < 90) return 'splash';
                 if (text.includes('حلقة وصل تجارتك بالعالم.') && text.length < 90) return 'splash';`
              : ""
          }
          return 'ready';
        })()`,
        returnByValue: true,
      })
      if (evalRes?.result?.value === "ready") break
      await new Promise((r) => setTimeout(r, 180))
    }
    // Wait for fonts + animations settle
    await send("Runtime.evaluate", {
      expression: "document.fonts ? document.fonts.ready.then(() => true) : true",
      awaitPromise: true,
      returnByValue: true,
    })
    await new Promise((r) => setTimeout(r, waitAppReady ? 650 : 200))
    const shot = await send("Page.captureScreenshot", {
      format: "png",
      fromSurface: true,
    })
    return Buffer.from(shot.data, "base64")
  }

  const close = async () => {
    try {
      ws.close()
    } catch {
      // ignore
    }
    try {
      proc.kill()
    } catch {
      // ignore
    }
  }

  return { captureUrl, close }
}

function extractMarkPath(svgText) {
  const match = /<path[^>]*d="([^"]+)"/i.exec(svgText)
  if (!match) throw new Error("Could not extract NileLink stencil N path from mark-primary.svg")
  return match[1]
}

async function renderSvgToPng(svgContent, width, height, options = {}) {
  let pipeline = sharp(Buffer.from(svgContent, "utf8"), { density: 300 }).resize(width, height, {
    fit: "fill",
  })
  if (options.flatten) {
    pipeline = pipeline.flatten({ background: options.flatten }).removeAlpha()
  }
  return pipeline.png({ compressionLevel: 9 }).toBuffer()
}

async function generateIconsAndSplash() {
  const markSvg = await readFile(path.join(BRAND_ROOT, "logos", "mark-primary.svg"), "utf8")
  const lockupLightSvg = await readFile(path.join(BRAND_ROOT, "logos", "lockup-en-on-light.svg"), "utf8")
  const lockupDarkSvg = await readFile(path.join(BRAND_ROOT, "logos", "lockup-en-on-dark.svg"), "utf8")
  const stencilPath = extractMarkPath(markSvg)

  const iosIconSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
    <rect width="1024" height="1024" fill="#A4492A"/>
    <g transform="translate(80 80) scale(1.5567567568)">
      <path d="${stencilPath}" fill="#F2EEE6"/>
    </g>
  </svg>`
  const iosIconBuf = await renderSvgToPng(iosIconSvg, 1024, 1024, { flatten: "#A4492A" })
  await writeFile(path.join(ICONS_DIR, "ios-app-icon-1024.png"), iosIconBuf)
  await writeFile(path.join(MOBILE_ROOT, "assets", "icon.png"), iosIconBuf)

  const play512Buf = await sharp(iosIconBuf).resize(512, 512).removeAlpha().png({ compressionLevel: 9 }).toBuffer()
  await writeFile(path.join(ICONS_DIR, "play-store-icon-512.png"), play512Buf)

  const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="555" height="555" viewBox="0 0 555 555">
    <rect width="555" height="555" rx="131" fill="#A4492A"/>
    <path d="${stencilPath}" fill="#F2EEE6"/>
  </svg>`
  const faviconBuf = await renderSvgToPng(faviconSvg, 48, 48)
  await writeFile(path.join(MOBILE_ROOT, "assets", "favicon.png"), faviconBuf)

  const adaptiveFgSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
    <g transform="translate(512 512) scale(1.18) translate(-277.5 -277.5)">
      <path d="${stencilPath}" fill="#F2EEE6"/>
    </g>
  </svg>`
  const adaptiveFgBuf = await renderSvgToPng(adaptiveFgSvg, 1024, 1024)
  await writeFile(path.join(ICONS_DIR, "android-adaptive-foreground.png"), adaptiveFgBuf)

  const adaptiveBgSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
    <rect width="1024" height="1024" fill="#A4492A"/>
  </svg>`
  const adaptiveBgBuf = await renderSvgToPng(adaptiveBgSvg, 1024, 1024, { flatten: "#A4492A" })
  await writeFile(path.join(ICONS_DIR, "android-adaptive-background.png"), adaptiveBgBuf)

  const adaptiveMonoSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
    <g transform="translate(512 512) scale(1.18) translate(-277.5 -277.5)">
      <path d="${stencilPath}" fill="#FFFFFF"/>
    </g>
  </svg>`
  const adaptiveMonoBuf = await renderSvgToPng(adaptiveMonoSvg, 1024, 1024)
  await writeFile(path.join(ICONS_DIR, "android-adaptive-monochrome.png"), adaptiveMonoBuf)

  const lockupLightPng = await renderSvgToPng(lockupLightSvg, 768, 147)
  const lockupDarkPng = await renderSvgToPng(lockupDarkSvg, 768, 147)

  const splashLightBuf = await sharp({
    create: { width: 1284, height: 2778, channels: 3, background: "#fbf9f5" },
  })
    .composite([{ input: lockupLightPng, left: Math.round((1284 - 768) / 2), top: Math.round((2778 - 147) / 2) - 48 }])
    .flatten({ background: "#fbf9f5" })
    .removeAlpha()
    .png({ compressionLevel: 9 })
    .toBuffer()
  await writeFile(path.join(MOBILE_ROOT, "assets", "splash-light.png"), splashLightBuf)
  await writeFile(path.join(ICONS_DIR, "splash-light-1284x2778.png"), splashLightBuf)

  const splashDarkBuf = await sharp({
    create: { width: 1284, height: 2778, channels: 3, background: "#0d0c0b" },
  })
    .composite([{ input: lockupDarkPng, left: Math.round((1284 - 768) / 2), top: Math.round((2778 - 147) / 2) - 48 }])
    .flatten({ background: "#0d0c0b" })
    .removeAlpha()
    .png({ compressionLevel: 9 })
    .toBuffer()
  await writeFile(path.join(MOBILE_ROOT, "assets", "splash-dark.png"), splashDarkBuf)
  await writeFile(path.join(ICONS_DIR, "splash-dark-1284x2778.png"), splashDarkBuf)

  const splashIconLightSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
    <g transform="translate(262 262) scale(0.9009009)">
      <rect width="555" height="555" rx="131" fill="#A4492A"/>
      <path d="${stencilPath}" fill="#F2EEE6"/>
    </g>
  </svg>`
  const splashIconBuf = await renderSvgToPng(splashIconLightSvg, 1024, 1024)
  await writeFile(path.join(MOBILE_ROOT, "assets", "splash-icon.png"), splashIconBuf)
  await writeFile(path.join(ICONS_DIR, "android-splash-icon-1024.png"), splashIconBuf)
}

async function startLocalHtmlServer(filesMap) {
  const server = http.createServer((req, res) => {
    const cleanUrl = (req.url || "/").split("?")[0]
    const entry = filesMap.get(cleanUrl)
    if (!entry) {
      res.writeHead(404)
      res.end("Not found")
      return
    }
    res.writeHead(200, { "Content-Type": entry.contentType })
    res.end(entry.content)
  })
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve))
  const addr = server.address()
  return { server, baseUrl: `http://127.0.0.1:${addr.port}` }
}

async function generateFeatureGraphicAndScreenshots(cdp) {
  const fontArabic = (await readFile(path.join(BRAND_ROOT, "fonts", "noto-kufi-arabic-arabic.woff2"))).toString("base64")
  const fontLatin = (await readFile(path.join(BRAND_ROOT, "fonts", "noto-kufi-arabic-latin.woff2"))).toString("base64")
  const lockupEnDark = await readFile(path.join(BRAND_ROOT, "logos", "lockup-en-on-dark.svg"), "utf8")
  const lockupArDark = await readFile(path.join(BRAND_ROOT, "logos", "lockup-ar-on-dark.svg"), "utf8")
  const lockupEnLight = await readFile(path.join(BRAND_ROOT, "logos", "lockup-en-on-light.svg"), "utf8")
  const lockupArLight = await readFile(path.join(BRAND_ROOT, "logos", "lockup-ar-on-light.svg"), "utf8")

  const fontFaceCss = `
    @font-face {
      font-family: 'NileKufi';
      src: url(data:font/woff2;base64,${fontArabic}) format('woff2');
      font-weight: 400 800;
      unicode-range: U+0600-06FF, U+0750-077F, U+08A0-08FF, U+FB50-FDFF, U+FE70-FEFF;
    }
    @font-face {
      font-family: 'NileKufi';
      src: url(data:font/woff2;base64,${fontLatin}) format('woff2');
      font-weight: 400 800;
    }
  `

  // Step A: Capture exact 390x844 @2x (780x1688) live mobile views directly via CDP!
  const rawCaptures = {}
  for (const item of SCREENSHOT_PLAN) {
    for (const loc of ["en", "ar"]) {
      const targetUrl = `${METRO_BASE}/?screen=${item.screenQuery}&locale=${loc}&theme=light&store_demo=1`
      const pngBuf = await cdp.captureUrl(targetUrl, {
        width: 390,
        height: 844,
        scale: 2,
        mobile: true,
        waitAppReady: true,
      })
      rawCaptures[`${loc}_${item.index}`] = pngBuf.toString("base64")
    }
  }

  // Step B: Build local HTML boards (Feature Graphic 1024x500 + 12 Store Boards 1290x2796)
  const filesMap = new Map()

  const featureHtml = `<!doctype html>
  <html><head><meta charset="utf-8"><style>
    ${fontFaceCss}
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      width: 1024px; height: 500px; overflow: hidden;
      background: linear-gradient(135deg, #161616 0%, #1e1b18 62%, #3a2419 100%);
      color: #f2eee6; font-family: 'NileKufi', 'Segoe UI', sans-serif;
      display: flex; align-items: center; justify-content: space-between;
      padding: 40px 54px; position: relative;
    }
    .stripe { position: absolute; top: 0; left: 0; right: 0; height: 8px; background: #a4492a; }
    .left { width: 575px; display: flex; flex-direction: column; gap: 16px; z-index: 2; }
    .lockups svg { height: 48px; width: auto; display: block; }
    h1 { font-size: 38px; line-height: 1.18; font-weight: 700; color: #fbf9f5; letter-spacing: -0.5px; }
    .ar-tag { font-size: 22px; line-height: 1.5; color: #df7b4f; font-weight: 700; direction: rtl; text-align: left; }
    .chips { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 4px; }
    .chip { background: rgba(251,249,245,0.09); border: 1px solid rgba(251,249,245,0.18); color: #f2eee6; border-radius: 999px; padding: 8px 15px; font-size: 13px; font-weight: 600; }
    .phone-wrap {
      width: 284px; height: 448px; border-radius: 36px; background: #0d0c0b;
      padding: 10px; border: 2px solid rgba(242,238,230,0.22);
      box-shadow: 0 28px 60px rgba(0,0,0,0.55); transform: translateY(28px);
      overflow: hidden;
    }
    .phone-screen { width: 100%; height: 100%; border-radius: 26px; overflow: hidden; background: #fbf9f5; }
    .phone-screen img { width: 100%; height: auto; display: block; }
  </style></head><body>
    <div class="stripe"></div>
    <div class="left">
      <div class="lockups">${lockupEnDark}</div>
      <h1>Your Link to Global Trade.</h1>
      <div class="ar-tag">حلقة وصل تجارتك بالعالم · تتبع، تسعير، فواتير ووثائق</div>
      <div class="chips">
        <span class="chip">Customs Clearance</span>
        <span class="chip">Sea & Air Freight</span>
        <span class="chip">Live Tracking</span>
        <span class="chip">AR & EN</span>
      </div>
    </div>
    <div class="phone-wrap">
      <div class="phone-screen">
        <img src="data:image/png;base64,${rawCaptures.en_01}" alt="App Preview"/>
      </div>
    </div>
  </body></html>`
  filesMap.set("/feature.html", { contentType: "text/html; charset=utf-8", content: featureHtml })

  for (const item of SCREENSHOT_PLAN) {
    for (const loc of ["en", "ar"]) {
      const isAr = loc === "ar"
      const isDarkCard = item.index === "01" || item.index === "04"
      const bg = isDarkCard
        ? "linear-gradient(180deg, #161616 0%, #201c19 52%, #2c1e17 100%)"
        : "linear-gradient(180deg, #fbf9f5 0%, #f2eee6 68%, #e8e0d5 100%)"
      const fg = isDarkCard ? "#fbf9f5" : "#161616"
      const subFg = isDarkCard ? "#c7bfb3" : "#4a4540"
      const eyebrowBg = isDarkCard ? "rgba(223,123,79,0.20)" : "#f2e2d9"
      const eyebrowFg = isDarkCard ? "#df7b4f" : "#a4492a"
      const lockupSvg = isDarkCard
        ? isAr ? lockupArDark : lockupEnDark
        : isAr ? lockupArLight : lockupEnLight
      const eyebrow = isAr ? item.arEyebrow : item.enEyebrow
      const title = isAr ? item.arTitle : item.enTitle
      const sub = isAr ? item.arSub : item.enSub

      const boardHtml = `<!doctype html>
      <html lang="${loc}" dir="${isAr ? "rtl" : "ltr"}"><head><meta charset="utf-8"><style>
        ${fontFaceCss}
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body {
          width: 1290px; height: 2796px; overflow: hidden;
          background: ${bg}; color: ${fg};
          font-family: 'NileKufi', 'Segoe UI', sans-serif;
          display: flex; flex-direction: column; align-items: center;
          padding: 88px 82px 0 82px; position: relative;
        }
        .accent-bar { position: absolute; top: 0; left: 0; right: 0; height: 14px; background: #a4492a; }
        .top-row { width: 100%; display: flex; align-items: center; justify-content: space-between; margin-bottom: 40px; }
        .logo-box svg { height: 64px; width: auto; display: block; }
        .badge {
          background: ${eyebrowBg}; color: ${eyebrowFg};
          padding: 15px 30px; border-radius: 999px;
          font-size: 27px; font-weight: 700; letter-spacing: ${isAr ? "0" : "1.5px"};
        }
        .copy { width: 100%; text-align: center; margin-bottom: 50px; display: flex; flex-direction: column; align-items: center; gap: 20px; }
        h1 {
          font-size: ${isAr ? "64px" : "66px"}; line-height: ${isAr ? "1.34" : "1.16"};
          font-weight: 800; max-width: 1090px; color: ${fg};
        }
        p {
          font-size: ${isAr ? "33px" : "32px"}; line-height: 1.5;
          color: ${subFg}; max-width: 990px; font-weight: 500;
        }
        .device {
          width: 946px; height: 2096px; border-radius: 92px;
          background: #121110; padding: 24px;
          box-shadow: 0 42px 110px rgba(0,0,0,${isDarkCard ? "0.62" : "0.24"}), 0 0 0 4px rgba(164,73,42,0.28);
          display: flex; flex-direction: column;
        }
        .screen-shell {
          width: 898px; height: 2048px; border-radius: 68px; overflow: hidden;
          background: #fbf9f5; display: flex; flex-direction: column;
        }
        .status-bar {
          height: 82px; width: 100%; background: #fbf9f5;
          display: flex; align-items: center; justify-content: space-between;
          padding: 0 56px; direction: ltr; flex-shrink: 0;
        }
        .sb-time { font-size: 26px; font-weight: 700; color: #161616; font-family: 'Segoe UI', sans-serif; }
        .sb-island { width: 210px; height: 48px; border-radius: 26px; background: #121110; }
        .sb-bar { width: 32px; height: 18px; border-radius: 5px; border: 2.5px solid #161616; padding: 2px; display: flex; align-items: center; }
        .sb-bar-fill { width: 100%; height: 100%; background: #161616; border-radius: 2px; }
        .app-frame { width: 898px; height: 1944px; overflow: hidden; flex-shrink: 0; }
        .app-frame img { width: 898px; height: 1944px; display: block; object-fit: fill; }
      </style></head><body>
        <div class="accent-bar"></div>
        <div class="top-row">
          <div class="logo-box">${lockupSvg}</div>
          <div class="badge">${eyebrow}</div>
        </div>
        <div class="copy">
          <h1>${title}</h1>
          <p>${sub}</p>
        </div>
        <div class="device">
          <div class="screen-shell">
            <div class="status-bar">
              <span class="sb-time">9:41</span>
              <div class="sb-island"></div>
              <div class="sb-bar"><div class="sb-bar-fill"></div></div>
            </div>
            <div class="app-frame">
              <img src="data:image/png;base64,${rawCaptures[`${loc}_${item.index}`]}" alt="${title}"/>
            </div>
          </div>
        </div>
      </body></html>`

      filesMap.set(`/board_${loc}_${item.index}.html`, {
        contentType: "text/html; charset=utf-8",
        content: boardHtml,
      })
    }
  }

  const { server, baseUrl } = await startLocalHtmlServer(filesMap)
  try {
    const rawFeatureBuf = await cdp.captureUrl(`${baseUrl}/feature.html`, { width: 1024, height: 500, scale: 1 })
    const featureBuf = await sharp(rawFeatureBuf)
      .resize(1024, 500, { fit: "fill" })
      .flatten({ background: "#161616" })
      .removeAlpha()
      .png({ compressionLevel: 9 })
      .toBuffer()
    await writeFile(path.join(STORE_ROOT, "feature-graphic-1024x500.png"), featureBuf)

    for (const item of SCREENSHOT_PLAN) {
      for (const loc of ["en", "ar"]) {
        const rawBoardBuf = await cdp.captureUrl(`${baseUrl}/board_${loc}_${item.index}.html`, {
          width: 1290,
          height: 2796,
          scale: 1,
        })
        const refBuf = await sharp(rawBoardBuf)
          .resize(1290, 2796, { fit: "fill" })
          .removeAlpha()
          .png({ compressionLevel: 9 })
          .toBuffer()

        const refName = `store_ios_6.7_1290x2796_${loc}_${item.index}_${item.slug}.png`
        const refDir = loc === "en" ? SHOTS_EN_DIR : SHOTS_AR_DIR
        await writeFile(path.join(refDir, refName), refBuf)

        const androidName = `store_android_1080x1920_${loc}_${item.index}_${item.slug}.png`
        const androidDir = loc === "en" ? SHOTS_ANDROID_EN_DIR : SHOTS_ANDROID_AR_DIR
        const androidBuf = await sharp(refBuf)
          .resize(1080, 1920, { fit: "cover", position: "top" })
          .removeAlpha()
          .png({ compressionLevel: 9 })
          .toBuffer()
        await writeFile(path.join(androidDir, androidName), androidBuf)
      }
    }
  } finally {
    server.closeAllConnections?.()
    await new Promise((resolve) => server.close(resolve))
  }
}

async function fileMeta(absPath) {
  const buf = await readFile(absPath)
  const meta = await sharp(buf).metadata()
  return {
    relPath: path.relative(MOBILE_ROOT, absPath).replace(/\\/g, "/"),
    width: meta.width,
    height: meta.height,
    channels: meta.channels,
    hasAlpha: Boolean(meta.hasAlpha),
    bytes: buf.byteLength,
    sha256: createHash("sha256").update(buf).digest("hex"),
  }
}

async function writeDeliveryManifest() {
  const icons = {
    iosAppIcon: await fileMeta(path.join(ICONS_DIR, "ios-app-icon-1024.png")),
    expoIcon: await fileMeta(path.join(MOBILE_ROOT, "assets", "icon.png")),
    androidAdaptiveForeground: await fileMeta(path.join(ICONS_DIR, "android-adaptive-foreground.png")),
    androidAdaptiveBackground: await fileMeta(path.join(ICONS_DIR, "android-adaptive-background.png")),
    androidAdaptiveMonochrome: await fileMeta(path.join(ICONS_DIR, "android-adaptive-monochrome.png")),
    playStoreIcon: await fileMeta(path.join(ICONS_DIR, "play-store-icon-512.png")),
    webFavicon: await fileMeta(path.join(MOBILE_ROOT, "assets", "favicon.png")),
  }
  const splash = {
    light: await fileMeta(path.join(MOBILE_ROOT, "assets", "splash-light.png")),
    dark: await fileMeta(path.join(MOBILE_ROOT, "assets", "splash-dark.png")),
    androidIcon: await fileMeta(path.join(MOBILE_ROOT, "assets", "splash-icon.png")),
    lightBackgroundColor: "#fbf9f5",
    darkBackgroundColor: "#0d0c0b",
  }
  const featureGraphic = await fileMeta(path.join(STORE_ROOT, "feature-graphic-1024x500.png"))

  const screenshots = { en: [], ar: [], androidEn: [], androidAr: [] }
  for (const item of SCREENSHOT_PLAN) {
    screenshots.en.push({
      order: Number(item.index),
      slug: item.slug,
      task: item.task,
      title: item.enTitle,
      ...(await fileMeta(path.join(SHOTS_EN_DIR, `store_ios_6.7_1290x2796_en_${item.index}_${item.slug}.png`))),
    })
    screenshots.ar.push({
      order: Number(item.index),
      slug: item.slug,
      task: item.task,
      title: item.arTitle,
      ...(await fileMeta(path.join(SHOTS_AR_DIR, `store_ios_6.7_1290x2796_ar_${item.index}_${item.slug}.png`))),
    })
    screenshots.androidEn.push({
      order: Number(item.index),
      slug: item.slug,
      task: item.task,
      ...(await fileMeta(path.join(SHOTS_ANDROID_EN_DIR, `store_android_1080x1920_en_${item.index}_${item.slug}.png`))),
    })
    screenshots.androidAr.push({
      order: Number(item.index),
      slug: item.slug,
      task: item.task,
      ...(await fileMeta(path.join(SHOTS_ANDROID_AR_DIR, `store_android_1080x1920_ar_${item.index}_${item.slug}.png`))),
    })
  }

  const manifest = {
    task: "MOB-036",
    generatedAt: new Date().toISOString(),
    referenceResolution: "1290x2796",
    androidDerivativeResolution: "1080x1920",
    containsRealCustomerData: false,
    icons,
    splash,
    featureGraphic,
    screenshots,
  }
  await writeFile(path.join(STORE_ROOT, "store-delivery-manifest.json"), JSON.stringify(manifest, null, 2))
  return manifest
}

async function main() {
  for (const dir of [ICONS_DIR, SHOTS_EN_DIR, SHOTS_AR_DIR, SHOTS_ANDROID_EN_DIR, SHOTS_ANDROID_AR_DIR, TMP_DIR]) {
    await mkdir(dir, { recursive: true })
  }
  const chromePath = findChromePath()
  console.log(`[MOB-036] Generating official iOS, Android Adaptive, Monochrome, Favicon & Zero-Jump Splash assets...`)
  await generateIconsAndSplash()
  console.log(`[MOB-036] Launching single CDP session (${chromePath}) for exact 390x844@2x captures & 1290x2796 boards...`)
  const cdp = await launchCdpSession(chromePath)
  try {
    await generateFeatureGraphicAndScreenshots(cdp)
  } finally {
    await cdp.close()
  }
  const manifest = await writeDeliveryManifest()
  await rm(TMP_DIR, { recursive: true, force: true })
  console.log(
    JSON.stringify(
      {
        ok: true,
        iosIcon: manifest.icons.iosAppIcon.relPath,
        featureGraphic: manifest.featureGraphic.relPath,
        enCount: manifest.screenshots.en.length,
        arCount: manifest.screenshots.ar.length,
        androidDerivativeCount: manifest.screenshots.androidEn.length + manifest.screenshots.androidAr.length,
      },
      null,
      2,
    ),
  )
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
