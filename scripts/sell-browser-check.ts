// "Would a customer pay?" check: the public pages read well on iPhones (Safari's engine, WebKit) and desktop,
// and each role lands on the screen it pays for, with the value shown. Needs emulators + seed + dev server.
// Run: npm run check:sell [screenshot dir]
import { mkdirSync } from 'node:fs'
import { chromium, devices, firefox, webkit, type Page } from 'playwright-core'
import { headless, chromeArgs, withDebugToken } from './lib/launch'

const BASE = process.env.APP_URL ?? 'http://localhost:5173'
const OUT = process.argv[2] ?? 'screenshots/sell'
mkdirSync(OUT, { recursive: true })

let failed = 0
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
  if (!ok) failed++
}
const until = async (p: Page, f: () => Promise<boolean>, ms = 20000) => {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (await f().catch(() => false)) return true
    await p.waitForTimeout(250)
  }
  return false
}

/** Text that runs past the screen edge, or is cut off by a box that hides overflow (the old landing's clipped heading). */
async function clippedText(p: Page) {
  return p.evaluate(() => {
    const W = document.documentElement.clientWidth
    const out: string[] = []
    if (document.documentElement.scrollWidth > W + 1) out.push(`page scrolls sideways (${document.documentElement.scrollWidth} > ${W})`)
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('h1, h2, h3, p, a, button, span, li, dt, dd, div'))) {
      const own = Array.from(el.childNodes).some((n) => n.nodeType === 3 && (n.textContent ?? '').trim().length > 1)
      if (!own) continue
      const s = getComputedStyle(el)
      if (s.visibility === 'hidden' || s.display === 'none' || s.textOverflow === 'ellipsis' || el.closest('[aria-hidden=true]')) continue
      const r = el.getBoundingClientRect()
      if (!r.width || !r.height) continue
      let a = el.parentElement
      while (a && a !== document.body) {
        const as = getComputedStyle(a)
        if (/(auto|scroll)/.test(as.overflowX)) { a = null; break } // inside a sideways scroller: fine
        if (/(hidden|clip)/.test(as.overflowX)) break
        a = a.parentElement
      }
      const box = a && a !== document.body ? a.getBoundingClientRect() : { left: 0, right: W }
      if (a === null) continue
      if (r.right > box.right + 2 || r.left < box.left - 2) out.push(`"${(el.textContent ?? '').trim().slice(0, 32)}" ${Math.round(r.left)}..${Math.round(r.right)} in ${Math.round(box.left)}..${Math.round(box.right)}`)
    }
    return out.slice(0, 5)
  })
}


/** Text covered by something else (e.g. a phone mockup over a paragraph): for every visible text element on the
 *  current screen, asks the browser which element is on top at three points of it. */
async function coveredText(p: Page) {
  return p.evaluate(() => {
    const header = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0
    const out: string[] = []
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement
      if (!el || (n.textContent ?? '').trim().length < 2) continue
      if (el.closest('header, [aria-hidden=true], video, script, style')) continue
      // Answers inside a closed <details> aren't drawn.
      const d = el.closest('details')
      if (d && !d.open && !el.closest('summary')) continue
      const s = getComputedStyle(el)
      if (s.visibility === 'hidden' || Number(s.opacity) === 0) continue
      // The glyphs themselves (one rectangle per line), not the element's padding box.
      const range = document.createRange()
      range.selectNodeContents(n)
      for (const r of Array.from(range.getClientRects())) {
        if (r.width < 4 || r.top < header + 2 || r.bottom > innerHeight - 2) continue
        const y = r.top + r.height / 2
        const hitAt = [r.left + 2, r.left + r.width / 2, r.right - 2].map((x) => document.elementFromPoint(x, y))
        const bad = hitAt.find((hit) => hit && hit !== el && !el.contains(hit) && !hit.contains(el))
        if (bad) {
          out.push(`"${(n.textContent ?? '').trim().slice(0, 30)}" under <${bad.tagName.toLowerCase()} ${String((bad as HTMLElement).className).slice(0, 40)}>`)
          break
        }
      }
    }
    return out.slice(0, 4)
  })
}

/** Images and videos covered by another element (the old hero phone over the browser preview). */
async function coveredMedia(p: Page) {
  return p.evaluate(() => {
    const W = document.documentElement.clientWidth
    const H = innerHeight
    const out: string[] = []
    for (const m of Array.from(document.querySelectorAll<HTMLElement>('video, img'))) {
      const s = getComputedStyle(m)
      if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) continue
      const r = m.getBoundingClientRect()
      if (r.width < 60 || r.height < 60) continue
      const top = Math.max(r.top, 0)
      const bottom = Math.min(r.bottom, H)
      if (bottom - top < 20) continue
      let bad = false
      for (const fy of [0.2, 0.5, 0.8]) {
        for (const fx of [0.1, 0.3, 0.5, 0.7, 0.9]) {
          const x = r.left + r.width * fx
          const y = top + (bottom - top) * fy
          if (x < 0 || x > W) continue
          const hit = document.elementFromPoint(x, y)
          if (hit && hit !== m && !m.contains(hit) && !hit.contains(m)) {
            out.push(`${m.tagName.toLowerCase()} ${(m.getAttribute('src') ?? '').split('/').pop()} covered by <${hit.tagName.toLowerCase()} ${String((hit as HTMLElement).className).slice(0, 40)}>`)
            bad = true
            break
          }
        }
        if (bad) break
      }
    }
    return out.slice(0, 4)
  })
}

const wk = await webkit.launch()
const ff = await firefox.launch()
const cr = withDebugToken(await chromium.launch({ channel: 'chrome', headless, args: chromeArgs }))
try {
  // ---------- Public pages: iPhone SE, iPhone 15, iPad (WebKit) and a laptop (Chrome), English and Korean ----------
  const targets = [
    ['iphone-se', wk, devices['iPhone SE']],
    ['iphone-15', wk, devices['iPhone 15']],
    ['ipad', wk, devices['iPad (gen 7)']],
    ['laptop', cr, { viewport: { width: 1366, height: 860 } }],
    ['firefox-laptop', ff, { viewport: { width: 1280, height: 800 } }],
  ] as const
  for (const [name, browser, opts] of targets) {
    const ctx = await browser.newContext(opts)
    for (const path of ['/', '/pricing', '/privacy', '/terms', '/contact', '/built']) {
      for (const lang of ['en', 'ko'] as const) {
        const p = await ctx.newPage()
        const errors: string[] = []
        p.on('pageerror', (e) => errors.push(e.message))
        await p.addInitScript((l) => localStorage.setItem('lang', l), lang)
        await p.goto(`${BASE}${path}`)
        await p.waitForLoadState('networkidle').catch(() => {})
        await p.waitForTimeout(500)
        // Document scroll (not an inner box): Safari collapses its toolbars and tap-the-clock scrolls to the top.
        const docScroll = await p.evaluate(() => ![...document.querySelectorAll('body *')].some((e) => e.scrollHeight > e.clientHeight + 200 && /auto|scroll/.test(getComputedStyle(e).overflowY)))
        const clipped = await clippedText(p)
        // Scroll the whole page too: text further down is checked by the same pass (positions are page-wide).
        const slug = path === '/' ? 'landing' : path.slice(1)
        if (lang === 'en') await p.screenshot({ path: `${OUT}/${name}-${slug}.png` })
        check(docScroll && clipped.length === 0 && errors.length === 0, `${name} ${slug} (${lang}): scrolls as a page, no text cut off${clipped.length ? ' — ' + clipped.join('; ') : ''}${!docScroll ? ' — scrolls in an inner box' : ''}${errors.length ? ' — errors: ' + errors.join('; ') : ''}`)
        if (path === '/') {
          // "What it is · how to use it": each of the four roles says what it is, has 3 steps, and its own entry button.
          const guide = await p.evaluate(() => {
            const cards = [...document.querySelectorAll('[data-testid^=howto-]')]
            return {
              n: cards.length,
              steps: cards.map((c) => c.querySelectorAll('ol li').length),
              ctas: cards.map((c) => (c.querySelector('button')?.innerText ?? '').trim().length > 4),
            }
          })
          check(guide.n === 4 && guide.steps.every((s) => s === 3) && guide.ctas.every(Boolean), `${name} landing (${lang}): "What it is · how to use it" shows all 4 roles, 3 steps each, each with its own button`)
        }
        await p.close()
      }
    }
    // The landing's main call to action is on the first screen (no scrolling needed to try a lesson).
    const p = await ctx.newPage()
    await p.addInitScript(() => localStorage.setItem('lang', 'en'))
    await p.goto(`${BASE}/`)
    const cta = p.getByRole('button', { name: /Try the live demo/ }).first()
    await cta.waitFor()
    const box = await cta.boundingBox()
    const vh = p.viewportSize()?.height ?? 800
    check(!!box && box.y + box.height <= vh, `${name}: "Try the live demo" is on the first screen (${box ? Math.round(box.y + box.height) : '?'} of ${vh} px)`)
    await p.close()
    await ctx.close()
  }


  // ---------- Nothing covers text, screen by screen, at every common screen size (Chrome and Safari's engine) ----------
  {
    const sizes: [string, number, number][] = [
      ['768x1024', 768, 1024], ['834x1194', 834, 1194], ['1024x768', 1024, 768], ['1180x820', 1180, 820], ['1280x800', 1280, 800],
      ['1366x768', 1366, 768], ['1440x900', 1440, 900], ['1512x982', 1512, 982], ['1728x1117', 1728, 1117], ['1920x1080', 1920, 1080],
    ]
    for (const [engine, browser] of [['chrome', cr], ['webkit', wk], ['firefox', ff]] as const) {
      for (const [name, w, h] of sizes) {
        if (engine === 'webkit' && !['768x1024', '1180x820', '1512x982'].includes(name)) continue
        if (engine === 'firefox' && !['1024x768', '1366x768', '1512x982', '1920x1080'].includes(name)) continue
        const ctx = await browser.newContext({ viewport: { width: w, height: h } })
        for (const path of ['/', '/pricing']) {
          const p = await ctx.newPage()
          await p.addInitScript(() => localStorage.setItem('lang', 'en'))
          await p.goto(`${BASE}${path}`)
          await p.waitForLoadState('networkidle').catch(() => {})
          await p.waitForTimeout(400)
          const total = await p.evaluate(() => document.documentElement.scrollHeight)
          const problems: string[] = []
          for (let y = 0; y < total; y += Math.round(h * 0.8)) {
            await p.evaluate((yy) => window.scrollTo({ top: yy, behavior: 'instant' as ScrollBehavior }), y)
            await p.waitForTimeout(120)
            for (const c of await coveredText(p)) if (!problems.includes(c)) problems.push(c)
            for (const c of await clippedText(p)) if (!problems.includes(c)) problems.push(c)
            for (const c of await coveredMedia(p)) if (!problems.includes(c)) problems.push(c)
          }
          if (path === '/') await p.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })).then(() => p.waitForTimeout(150)).then(() => p.screenshot({ path: `${OUT}/${engine}-${name}-landing-top.png` }))
          check(problems.length === 0, `${engine} ${name} ${path === '/' ? 'landing' : path.slice(1)}: no text or media covered, nothing cut off${problems.length ? ' — ' + problems.slice(0, 3).join('; ') : ''}`)
          await p.close()
        }
        await ctx.close()
      }
    }
  }

  // ---------- Pricing: the does-it-pay calculator answers from the visitor's own numbers ----------
  {
    const p = await cr.newPage({ viewport: { width: 1366, height: 860 } })
    await p.addInitScript(() => localStorage.setItem('lang', 'en'))
    await p.goto(`${BASE}/pricing`)
    await p.locator('[data-testid=roi-result]').waitFor()
    const before = await p.locator('[data-testid=roi-result]').innerText()
    await p.locator('[data-testid=pricing-calc] input[type=number]').first().fill('50')
    const after = await p.locator('[data-testid=roi-result]').innerText()
    check(/keeps 1 of 40/.test(before) && /keeps 4 of 40/.test(after), `pricing: tuition changes the answer ("${before}" → "${after}")`)
    await p.close()
  }

  // ---------- Each role lands on its own screen (phone and laptop) ----------
  const PHONE = { viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }
  const LAPTOP = { viewport: { width: 1366, height: 860 } }
  const homes = [
    ['parent', 'parent-view', ['role-howto', 'parent-month', 'parent-fixes', 'parent-report']],
    ['owner', 'owner-board', ['role-howto', 'value-strip']],
    ['teacher', 'teacher-room', ['role-howto', 'tr-overview']],
  ] as const
  for (const [size, opts] of [['phone', PHONE], ['laptop', LAPTOP]] as const) {
    for (const [role, panel, parts] of homes) {
      const ctx = await cr.newContext(opts)
      const p = await ctx.newPage()
      const errors: string[] = []
      p.on('pageerror', (e) => errors.push(e.message))
      await p.goto(`${BASE}/?e2e=1&home=1&as=demo-${role}@sunshine.demo`)
      const opened = await until(p, async () => (await p.locator(`[data-testid=${panel}]`).count()) > 0, 90000)
      const shown: string[] = []
      for (const part of parts) if (await until(p, async () => (await p.locator(`[data-testid=${part}]`).count()) > 0, 45000)) shown.push(part)
      await p.waitForTimeout(800)
      await p.screenshot({ path: `${OUT}/${size}-${role}-home.png` })
      const clipped = await clippedText(p)
      check(opened && shown.length === parts.length && errors.length === 0, `${size} ${role}: lands on the ${panel.replace('-', ' ')} with ${parts.join(', ')}${shown.length < parts.length ? ` — missing ${parts.filter((x) => !shown.includes(x)).join(', ')}` : ''}${errors.length ? ' — errors: ' + errors.join('; ') : ''}`)
      if (clipped.length) console.log(`      note: ${size} ${role} clipped: ${clipped.join('; ')}`)
      if (size === 'phone') {
        // Phones: role buttons are a labelled dock at the bottom, and the open panel ends above it.
        const dock = await p.evaluate((pid) => {
          const btn = document.querySelector('[data-testid^=hud-]:not([data-testid=hud-menu])') as HTMLElement | null
          const pnl = document.querySelector(`[data-testid=${pid}]`) as HTMLElement | null
          if (!btn || !pnl) return null
          const b = btn.getBoundingClientRect()
          return { bottom: innerHeight - b.bottom, label: (btn.innerText || '').trim().length > 1, gap: b.top - pnl.getBoundingClientRect().bottom }
        }, panel)
        check(!!dock && dock.bottom < 40 && dock.label && dock.gap >= 0, `phone ${role}: labelled dock at the bottom, panel ends above it ${dock ? JSON.stringify(dock) : ''}`)
      }
      if (role === 'parent' && size === 'phone') {
        const fixes = await p.locator('[data-testid=parent-fixes] li').count()
        check(fixes > 0, `parent: "Sentences Mina fixed" lists ${fixes} before → after pairs from real lessons`)
      }
      await ctx.close()
    }
  }
  // Students stay on the campus (no panel, no dock) and see the way to their teacher.
  {
    const ctx = await cr.newContext(PHONE)
    const p = await ctx.newPage()
    await p.goto(`${BASE}/?e2e=1&home=1&as=demo-student@sunshine.demo`)
    await p.waitForFunction(() => Boolean((window as unknown as { __scene?: unknown }).__scene), null, { timeout: 90000 })
    await p.waitForTimeout(3000)
    const panels = await p.locator('[data-testid=parent-view], [data-testid=owner-board], [data-testid=teacher-room]').count()
    const dock = await p.evaluate(() => document.querySelector('.has-dock') !== null)
    check(panels === 0 && !dock && (await p.locator('[data-testid=guide]').count()) > 0, 'phone student: lands on the campus with "Where to go", no panel and no dock')
    const guideText = await p.locator('[data-testid=guide]').innerText().catch(() => '')
    check(/This 3D campus is your academy/.test(guideText), 'student: "Where to go" says what the campus is and how to move')
    await ctx.close()
  }
} finally {
  await wk.close()
  await cr.close()
  await ff.close()
}
console.log(failed ? `${failed} check(s) failed` : 'All sell checks passed')
process.exit(failed ? 1 : 0)
