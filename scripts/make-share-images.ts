// Builds the link-preview card (public/og.png, 1200x630) and the home-screen icons (apple-touch-icon.png 180,
// icon-512.png) from HTML, using the app's own screenshots and logo. Run: npx tsx scripts/make-share-images.ts
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const b64 = (p: string) => readFileSync(p).toString('base64')
const logo = readFileSync('public/favicon.svg', 'utf8')
const lesson = `data:image/jpeg;base64,${b64('public/media/phone/lesson.jpg')}`
const campus = `data:image/jpeg;base64,${b64('public/media/shots/courtyard.jpg')}`

const card = `<!doctype html><html><head><style>
  *{box-sizing:border-box;margin:0}
  body{width:1200px;height:630px;overflow:hidden;font-family:Inter,-apple-system,'Segoe UI',Roboto,'Apple SD Gothic Neo',sans-serif;background:#0f1430;color:#fff;position:relative}
  .glow1{position:absolute;left:-160px;top:-160px;width:520px;height:520px;border-radius:50%;background:rgba(79,70,229,.35);filter:blur(110px)}
  .glow2{position:absolute;right:-80px;bottom:-220px;width:600px;height:600px;border-radius:50%;background:rgba(249,115,22,.3);filter:blur(120px)}
  .left{position:absolute;left:72px;top:64px;width:600px}
  .brand{display:flex;align-items:center;gap:14px;font-weight:800;font-size:28px}
  .brand svg{width:52px;height:52px}
  h1{margin-top:44px;font-size:62px;line-height:1.04;font-weight:800;letter-spacing:-.02em}
  h1 span{background:linear-gradient(90deg,#fdba74,#fde68a);-webkit-background-clip:text;color:transparent}
  p{margin-top:24px;font-size:25px;line-height:1.4;color:#cbd5e1;word-break:keep-all;width:580px}
  .pill{position:absolute;left:72px;bottom:56px;display:flex;gap:12px}
  .pill div{border-radius:999px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.14);padding:9px 18px;font-size:19px;font-weight:700;color:#fed7aa}
  .campus{position:absolute;right:-40px;top:90px;width:520px;height:340px;border-radius:18px;background:url(${campus}) center/cover;box-shadow:0 30px 80px rgba(0,0,0,.5);border:1px solid rgba(255,255,255,.12)}
  .phone{position:absolute;right:300px;top:150px;width:220px;height:450px;border-radius:34px;background:#0b0f1f;padding:9px;box-shadow:0 30px 70px rgba(0,0,0,.6);border:1px solid rgba(255,255,255,.15)}
  .phone div{width:100%;height:100%;border-radius:26px;background:url(${lesson}) top/cover}
</style></head><body>
  <div class="glow1"></div><div class="glow2"></div>
  <div class="campus"></div><div class="phone"><div></div></div>
  <div class="left">
    <div class="brand">${logo}Academy World</div>
    <h1>Every student gets a speaking teacher <span>who remembers them.</span></h1>
    <p>AI voice lessons, weekly parent reports in English and 한국어, and an after-hours front desk for your academy.</p>
  </div>
  <div class="pill"><div>Free pilot</div><div>$20 / ₩25,000 per student</div></div>
</body></html>`

const icon = (size: number) => `<!doctype html><html><head><style>*{margin:0}body{width:${size}px;height:${size}px}svg{width:${size}px;height:${size}px;display:block}</style></head><body>${
  // Full-bleed tile: iOS rounds the corners itself.
  logo.replace('rx="14"', 'rx="0"')}</body></html>`

const b = await chromium.launch({ channel: 'chrome', headless: true })
const p = await b.newPage({ viewport: { width: 1200, height: 630 } })
await p.setContent(card)
await p.waitForTimeout(300)
await p.screenshot({ path: 'public/og.png' })
for (const [size, file] of [[180, 'public/apple-touch-icon.png'], [512, 'public/icon-512.png']] as const) {
  await p.setViewportSize({ width: size, height: size })
  await p.setContent(icon(size))
  await p.screenshot({ path: file })
}
await b.close()
console.log('wrote public/og.png, public/apple-touch-icon.png, public/icon-512.png')
