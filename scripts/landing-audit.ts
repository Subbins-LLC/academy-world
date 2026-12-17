// Screenshots the public pages (landing, pricing, built, privacy) in Safari's engine (WebKit) on iPhone sizes,
// plus Chrome on desktop, one screenful at a time, and reports anything wider than the screen.
// npx tsx scripts/landing-audit.ts <outDir> [baseUrl]
import { chromium, webkit, devices, type Browser } from 'playwright-core'
import { mkdirSync } from 'node:fs'

const OUT = process.argv[2] ?? 'screenshots/landing-audit'
const BASE = process.argv[3] ?? 'http://localhost:5173'
mkdirSync(OUT, { recursive: true })

const targets: { name: string; engine: 'webkit' | 'chromium'; opts: Parameters<Browser['newContext']>[0] }[] = [
  { name: 'iphone-se', engine: 'webkit', opts: { ...devices['iPhone SE'] } },
  { name: 'iphone-15', engine: 'webkit', opts: { ...devices['iPhone 15'] } },
  { name: 'iphone-15-pro-max', engine: 'webkit', opts: { ...devices['iPhone 15 Pro Max'] } },
  { name: 'ipad', engine: 'webkit', opts: { ...devices['iPad (gen 7)'] } },
  { name: 'desktop', engine: 'chromium', opts: { viewport: { width: 1440, height: 900 } } },
]
const pages = (process.env.PAGES ?? '/,/pricing,/built,/privacy').split(',')
const only = process.env.ONLY?.split(',')

const wk = await webkit.launch()
const cr = await chromium.launch({ channel: 'chrome', headless: true })
for (const t of targets) {
  if (only && !only.includes(t.name)) continue
  const ctx = await (t.engine === 'webkit' ? wk : cr).newContext(t.opts)
  for (const path of pages) {
    const p = await ctx.newPage()
    const errs: string[] = []
    p.on('pageerror', (e) => errs.push(e.message))
    await p.goto(BASE + path, { waitUntil: 'networkidle' }).catch(() => {})
    await p.waitForTimeout(1200)
    const slug = path === '/' ? 'landing' : path.slice(1)
    // Anything that sticks out past the right edge of the screen (causes sideways wobble on a phone).
    const wide = await p.evaluate(() => {
      const vw = document.documentElement.clientWidth
      const out: string[] = []
      document.querySelectorAll('body *').forEach((el) => {
        const r = (el as HTMLElement).getBoundingClientRect()
        if (r.width && r.right > vw + 1) out.push(`${el.tagName.toLowerCase()}.${String((el as HTMLElement).className).slice(0, 40)} right=${Math.round(r.right)}`)
      })
      return { vw, sw: document.documentElement.scrollWidth, out: out.slice(0, 8) }
    })
    const scroller = await p.evaluate(() => {
      const el = [...document.querySelectorAll('*')].find((e) => e.scrollHeight > e.clientHeight + 10 && /auto|scroll/.test(getComputedStyle(e).overflowY))
      return el ? 'inner' : 'document'
    })
    const vh = t.opts?.viewport?.height ?? 900
    const total = await p.evaluate(() => {
      const el = [...document.querySelectorAll('*')].find((e) => e.scrollHeight > e.clientHeight + 10 && /auto|scroll/.test(getComputedStyle(e).overflowY)) as HTMLElement | undefined
      return el ? el.scrollHeight : document.documentElement.scrollHeight
    })
    let i = 0
    for (let y = 0; y < total; y += Math.round(vh * 0.9)) {
      await p.evaluate((y) => {
        const el = [...document.querySelectorAll('*')].find((e) => e.scrollHeight > e.clientHeight + 10 && /auto|scroll/.test(getComputedStyle(e).overflowY)) as HTMLElement | undefined
        if (el) el.scrollTo(0, y); else window.scrollTo(0, y)
      }, y)
      await p.waitForTimeout(350)
      await p.screenshot({ path: `${OUT}/${t.name}-${slug}-${String(i++).padStart(2, '0')}.png` })
      if (i > 30) break
    }
    console.log(`${t.name} ${path}: ${i} shots, height ${total}, scroll=${scroller}, vw=${wide.vw} scrollWidth=${wide.sw}${wide.out.length ? ' WIDE: ' + wide.out.join(' | ') : ''}${errs.length ? ' ERR: ' + errs.join(' | ') : ''}`)
    await p.close()
  }
  await ctx.close()
}
await wk.close()
await cr.close()
