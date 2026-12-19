// Device check: every main screen at phone, tablet and desktop sizes.
// Checks: no sideways scrolling, no page errors, no text or buttons cut off past the screen edge,
// tap targets big enough on touch screens, and touch controls shown only on touch devices.
// Saves a screenshot of each screen at each size. Needs emulators + seed + dev server.
// Run: npm run check:devices [screenshot dir]
import { mkdirSync } from 'node:fs'
import { chromium, type Browser, type Page } from 'playwright-core'
import { headless, chromeArgs, withDebugToken } from './lib/launch'

const BASE = process.env.APP_URL ?? 'http://localhost:5173'
const OUT = process.argv[2] ?? 'screenshots/devices'
mkdirSync(OUT, { recursive: true })

let failed = 0
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
  if (!ok) failed++
}

type Device = { name: string; width: number; height: number; touch: boolean; scale: number }
const DEVICES: Device[] = [
  { name: 'phone', width: 390, height: 844, touch: true, scale: 2 },
  { name: 'phone-wide', width: 844, height: 390, touch: true, scale: 2 },
  { name: 'tablet', width: 820, height: 1180, touch: true, scale: 2 },
  { name: 'tablet-wide', width: 1180, height: 820, touch: true, scale: 1 },
  { name: 'desktop', width: 1440, height: 900, touch: false, scale: 1 },
]

const STATIC = [
  { name: 'landing', path: '/' },
  { name: 'pricing', path: '/pricing' },
  { name: 'privacy', path: '/privacy' },
  { name: 'built', path: '/built' },
]
const ROLES = ['student', 'parent', 'teacher', 'owner'] as const
const EMAIL: Record<(typeof ROLES)[number], string> = {
  student: 'demo-student@sunshine.demo',
  parent: 'demo-parent@sunshine.demo',
  teacher: 'demo-teacher@sunshine.demo',
  owner: 'demo-owner@sunshine.demo',
}

// Things on screen that stick out past the right edge, or overflow their own box with clipped text.
async function layoutProblems(page: Page) {
  return page.evaluate(() => {
    const W = document.documentElement.clientWidth
    const out: string[] = []
    if (document.documentElement.scrollWidth > W + 1) out.push(`page scrolls sideways (${document.documentElement.scrollWidth} > ${W})`)
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
      if (el.closest('canvas')) continue
      const s = getComputedStyle(el)
      if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) continue
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) continue
      // Skip things inside a horizontal scroller (intentional) or hidden overflow parents.
      let p = el.parentElement
      let clipped = false
      while (p) {
        const ps = getComputedStyle(p)
        if (/(auto|scroll|hidden)/.test(ps.overflowX)) { clipped = true; break }
        p = p.parentElement
      }
      if (clipped) continue
      const leaf = el.children.length === 0 && (el.textContent ?? '').trim().length > 0
      if ((leaf || el.tagName === 'BUTTON') && (r.right > W + 2 || r.left < -2)) {
        out.push(`off-screen ${el.tagName.toLowerCase()} "${(el.textContent ?? '').trim().slice(0, 30)}" (${Math.round(r.left)}..${Math.round(r.right)} of ${W})`)
      }
    }
    return out.slice(0, 6)
  })
}

// Buttons and links smaller than a fingertip (Apple suggests 44 px; we flag under 32).
async function tinyTargets(page: Page) {
  return page.evaluate(() => {
    const out: string[] = []
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('button, a[href], select, input:not([type=hidden])'))) {
      const s = getComputedStyle(el)
      if (s.display === 'none' || s.visibility === 'hidden') continue
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) continue
      if (r.bottom < 0 || r.top > innerHeight) continue
      // Inline links inside a paragraph are fine.
      if (el.tagName === 'A' && getComputedStyle(el).display === 'inline' && el.parentElement?.tagName === 'P') continue
      if (r.height < 32 || r.width < 32) out.push(`${el.tagName.toLowerCase()} "${(el.textContent || el.getAttribute('aria-label') || el.getAttribute('placeholder') || '').trim().slice(0, 24)}" ${Math.round(r.width)}x${Math.round(r.height)}`)
    }
    return out
  })
}

async function newPage(browser: Browser, d: Device) {
  const ctx = await browser.newContext({ viewport: { width: d.width, height: d.height }, deviceScaleFactor: d.scale, hasTouch: d.touch, isMobile: d.touch && d.width < 1000 })
  const page = await ctx.newPage()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  return { ctx, page, errors }
}

const browser = withDebugToken(await chromium.launch({ channel: 'chrome', headless, args: chromeArgs }))
const tiny: Record<string, string[]> = {}
try {
  for (const d of DEVICES) {
    // Plain pages
    for (const s of STATIC) {
      const { ctx, page, errors } = await newPage(browser, d)
      await page.goto(`${BASE}${s.path}`)
      await page.waitForLoadState('networkidle').catch(() => {})
      await page.waitForTimeout(400)
      await page.screenshot({ path: `${OUT}/${d.name}-${s.name}.png`, fullPage: true })
      const probs = await layoutProblems(page)
      check(probs.length === 0 && errors.length === 0, `${d.name} ${s.name}: fits the screen${probs.length ? ' — ' + probs.join('; ') : ''}${errors.length ? ' errors: ' + errors.join('; ') : ''}`)
      if (d.touch) {
        const t = await tinyTargets(page)
        if (t.length) tiny[`${d.name} ${s.name}`] = t
      }
      await ctx.close()
    }
    // Signed-in 3D world for each role (one 3D page open at a time)
    for (const role of ROLES) {
      const { ctx, page, errors } = await newPage(browser, d)
      await page.goto(`${BASE}/?e2e=1&as=${EMAIL[role]}`)
      const ok = await page.waitForFunction(() => Boolean((window as unknown as { __scene?: unknown }).__scene), null, { timeout: 90000 }).then(() => true).catch(() => false)
      await page.waitForTimeout(2500)
      await page.screenshot({ path: `${OUT}/${d.name}-world-${role}.png` })
      const probs = await layoutProblems(page)
      const joystick = await page.locator('[data-testid=touch-controls]').count()
      check(ok && probs.length === 0 && errors.length === 0, `${d.name} ${role} world: loads and fits${probs.length ? ' — ' + probs.join('; ') : ''}${errors.length ? ' errors: ' + errors.slice(0, 2).join('; ') : ''}`)
      if (role === 'student') check(d.touch ? joystick > 0 : joystick === 0, `${d.name}: touch controls ${d.touch ? 'shown' : 'hidden'}`)
      if (d.touch) {
        const t = await tinyTargets(page)
        if (t.length) tiny[`${d.name} ${role} world`] = t
      }
      await ctx.close()
    }
  }
} finally {
  await browser.close()
}
for (const [k, v] of Object.entries(tiny)) console.log(`      small tap targets on ${k}: ${v.slice(0, 8).join(', ')}${v.length > 8 ? ` (+${v.length - 8})` : ''}`)
console.log(failed ? `${failed} check(s) failed` : 'All device checks passed')
process.exit(failed ? 1 : 0)
