// Entry paths check (release pass, Dec 19): every way into a free pilot, the join page, odd addresses and hostile
// browsers. No AI calls.
//  1. Shared demo → Setup → "Start your free pilot" (and /pricing's button while signed in as demo) opens a fresh
//     sign-up sheet, not the campus.
//  2. A real owner opening /?start=1 is asked (never silently signed out); "Back" returns to the campus.
//  3. A new US academy is in US dollars, and saving only the teacher name keeps it (no switch to ₩).
//  4. A spent invite link in a fresh browser shows one clear message on the first click; Home goes somewhere usable.
//  5. /join, /join/<junk>, unknown pages, /#100%, a stored "en-US" language and blocked storage never crash or blank.
//  6. The public mobile menu fits a very short screen.
// Needs emulators + seed + dev server. Run: npx tsx scripts/entry-browser-check.ts [screenshot dir]
import { mkdirSync } from 'node:fs'
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright-core'
import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { headless, chromeArgs } from './lib/launch'

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080'
initializeApp({ projectId: 'demo-academy-world' })
const db = getFirestore()
const BASE = process.env.APP_URL ?? 'http://localhost:5173'
const OUT = process.argv[2] ?? 'screenshots/entry'
mkdirSync(OUT, { recursive: true })
const RUN = Date.now().toString(36)

let failed = 0
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
  if (!ok) failed++
}
const until = async (fn: () => Promise<boolean>, ms = 15000) => {
  const t0 = Date.now()
  while (!(await fn().catch(() => false)) && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 100))
  return fn().catch(() => false)
}
const errors: string[] = []
async function open(browser: Browser, path: string, opts: BrowserContextOptions = {}, init?: string) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, timezoneId: 'America/Boise', ...opts })
  if (init) await ctx.addInitScript(init)
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`${path}: ${e.message}`))
  await page.goto(BASE + path)
  return page
}
const visible = (p: Page, sel: string) => p.locator(sel).first().isVisible().catch(() => false)

const browser = await chromium.launch({ channel: 'chrome', headless, args: chromeArgs })
try {
  // ---------- 1: the shared demo's ways to a real pilot ----------
  {
    // The live demo is locked (seed:live); lock the local copy for this step only.
    await db.doc('academies/sunshine').set({ demoLocked: true }, { merge: true })
    const p = await open(browser, '/?e2e=1')
    await p.getByRole('button', { name: 'Academy Owner' }).last().click()
    await p.locator('[data-testid=hud-setup]').click({ timeout: 40000 })
    await p.locator('[data-testid=demo-start-pilot]').click()
    check(await until(async () => visible(p, '[data-testid=su-academy]'), 20000), 'demo owner → Setup → "Start your free pilot" opens a fresh sign-up sheet')
    check(!(await visible(p, '[data-testid=hud-setup]')), 'the demo campus is gone (signed out of the shared demo)')
    await p.screenshot({ path: `${OUT}/demo-to-pilot.png` })
    await p.context().close()
    await db.doc('academies/sunshine').set({ demoLocked: false }, { merge: true })
  }
  {
    const p = await open(browser, '/?e2e=1')
    await p.getByRole('button', { name: 'Demo Student' }).first().click()
    await p.waitForFunction(() => (window as unknown as { __academy?: unknown }).__academy, null, { timeout: 40000 })
    await p.goto(`${BASE}/pricing`)
    await p.locator('[data-testid=pricing-start]').click()
    check(await until(async () => visible(p, '[data-testid=su-academy]'), 20000), "signed in as the demo student, /pricing's \"Start a free pilot\" opens the sign-up sheet")
    await p.context().close()
  }

  // ---------- 2 + 3: a real owner (signing up from the pricing page's /?start=1 link) ----------
  {
    const p = await open(browser, '/?e2e=1&start=1')
    check(await until(async () => visible(p, '[data-testid=su-academy]')), '/?start=1 opens the sign-up sheet')
    check(!/start=1/.test(p.url()) && /e2e=1/.test(p.url()), `the start flag is removed from the address, other parts kept (${p.url().replace(BASE, '')})`)
    await p.locator('[data-testid=su-academy]').fill(`Entry Check Academy ${RUN}`)
    await p.locator('[data-testid=su-owner]').fill('Robin Owner')
    await p.locator('[data-testid=su-email]').fill(`entry-${RUN}@example.test`)
    await p.locator('[data-testid=su-password]').fill('test-password-1')
    await p.locator('[data-testid=su-submit]').click()
    check(await until(async () => visible(p, '[data-testid=setup-panel]'), 40000) && !(await visible(p, '[data-testid=pilot-gate]')), 'a new owner signs up and lands in Setup (not the "already signed in" screen)')
    check(await until(async () => (await p.locator('[data-testid=set-currency]').inputValue()) === 'USD', 10000), `a new US academy is in US dollars (${await p.locator('[data-testid=set-currency]').inputValue().catch(() => '?')})`)
    await p.locator('[data-testid=set-teacher-name]').fill('Ms. Rivera')
    await p.locator('[data-testid=set-save]').click()
    await until(async () => visible(p, '[data-testid=set-saved]'))
    const ac = (await db.collection('academies').where('name', '==', `Entry Check Academy ${RUN}`).get()).docs[0]
    check(ac?.get('settings.currency') === 'USD', `saving only the teacher name keeps US dollars (stored ${ac?.get('settings.currency')})`)
    // A real academy's Plan & billing offers card checkout on Stripe, tagged with this academy's id and the owner's email.
    await p.keyboard.press('Escape')
    await p.locator('[data-testid=hud-owner-board]').click({ timeout: 30000 })
    await until(async () => (await p.locator('[data-testid=stripe-subscribe]').count()) > 0, 20000)
    const href = (await p.locator('[data-testid=stripe-subscribe]').getAttribute('href').catch(() => null)) ?? ''
    const u = href ? new URL(href) : null
    check(!!u && u.host === 'buy.stripe.com' && u.searchParams.get('client_reference_id') === ac?.id && u.searchParams.get('prefilled_email') === `entry-${RUN}@example.test`,
      `a real academy's Plan & billing links to Stripe checkout with its academy id and email (${href.slice(0, 60)}…)`)
    await p.goto(`${BASE}/?start=1`)
    check(await until(async () => visible(p, '[data-testid=pilot-gate-who]')), 'a real owner opening a pilot link is asked first, not signed out')
    check(/Robin Owner \(owner\)/.test((await p.locator('[data-testid=pilot-gate-who]').textContent()) ?? ''), 'the gate says who is signed in and as what')
    await p.locator('[data-testid=pilot-gate-back]').click()
    check(await until(async () => visible(p, '[data-testid=hud-setup]'), 40000), '"Back to my academy" returns to the campus, still signed in')
    await p.context().close()
  }

  // ---------- 4: a spent invite in a fresh browser ----------
  {
    const code = `SPENT${RUN.toUpperCase()}`.slice(0, 20)
    await db.doc(`invites/${code}`).set({ academyId: 'sunshine', role: 'student', name: 'Someone Else', createdAt: new Date(), acceptedUids: ['someone-else'], studentId: 'nobody' })
    const p = await open(browser, `/join/${code}`)
    check(await until(async () => (await p.title()) === 'Join · Academy World'), `the join page has its own title (${await p.title()})`)
    await p.locator('[data-testid=join-btn]').click()
    check(await until(async () => (await p.locator('[data-testid=join-error]').count()) === 1, 15000), 'the first click on a spent link shows one clear message')
    check(/already used/i.test((await p.locator('[data-testid=join-error]').textContent()) ?? ''), 'it says the link was already used')
    await p.locator('[data-testid=join-btn]').click().catch(() => undefined)
    await p.waitForTimeout(2500)
    check((await p.locator('[data-testid=join-error]').count()) === 1, 'a second attempt still shows a single message (no duplicates)')
    await p.locator('[data-testid=join-error] a, a:has-text("Go to Academy World")').first().click()
    await p.waitForTimeout(3000)
    check(!(await visible(p, '[data-testid=finish-setup]')) && !(await visible(p, '[data-testid=guest-no-academy]')), 'Home after a failed join is the normal home page (no "finish setting up your academy")')
    await p.screenshot({ path: `${OUT}/spent-invite-home.png` })
    await p.context().close()
    await db.doc(`invites/${code}`).delete()
  }

  // ---------- 5: odd addresses and hostile browsers ----------
  for (const [path, sel, label] of [
    ['/join', '[data-testid=join-error]', '/join with no code says the invite is invalid'],
    ['/join/!!bad', '[data-testid=join-error]', '/join/<junk> says the invite is invalid'],
    ['/nowhere', '[data-testid=not-found]', 'an unknown page says "Page not found"'],
    ['/Pricing', '[data-testid=pricing-start]', '/Pricing (capital P) opens pricing'],
  ] as const) {
    const p = await open(browser, path)
    check(await until(async () => visible(p, sel)), label)
    await p.context().close()
  }
  {
    const p = await open(browser, '/#100%')
    check(await until(async () => visible(p, '[data-testid=start-academy]')) && !(await visible(p, '[data-testid=crash-screen]')), '/#100% shows the home page, not a crash')
    await p.context().close()
  }
  {
    const p = await open(browser, '/', {}, "localStorage.setItem('lang', 'en-US')")
    check(await until(async () => visible(p, '[data-testid=start-academy]')) && !(await visible(p, '[data-testid=crash-screen]')), 'a stored "en-US" language shows the home page, not a crash')
    await p.context().close()
  }
  {
    const blocked = `for (const k of ['localStorage', 'sessionStorage']) Object.defineProperty(window, k, { get() { throw new DOMException('denied', 'SecurityError') } })`
    const p = await open(browser, '/', {}, blocked)
    check(await until(async () => visible(p, '[data-testid=start-academy]')), 'blocked browser storage still shows the home page (not blank)')
    await p.getByRole('button', { name: 'Demo Student' }).first().click()
    check(await until(async () => (await p.locator('canvas').count()) > 0 || (await visible(p, '[data-testid=crash-screen]')), 40000) && !(await visible(p, '[data-testid=crash-screen]')), 'and the demo campus opens with storage blocked')
    await p.context().close()
  }

  // ---------- 6: the public menu on a very short screen ----------
  {
    const p = await open(browser, '/pricing', { viewport: { width: 320, height: 320 }, hasTouch: true, isMobile: true })
    await p.locator('[data-testid=public-menu]').click()
    const box = await p.locator('[data-testid=public-menu-list]').boundingBox()
    const scrollable = await p.locator('[data-testid=public-menu-list]').evaluate((el) => el.scrollHeight > el.clientHeight || el.getBoundingClientRect().bottom <= innerHeight)
    check(!!box && box.y + box.height <= 320 + 1 && scrollable, `the mobile menu fits a 320 px tall screen (bottom ${box ? Math.round(box.y + box.height) : '?'})`)
    await p.context().close()
  }

  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`)
} finally {
  await db.doc('academies/sunshine').set({ demoLocked: false }, { merge: true }).catch(() => undefined)
  await browser.close()
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll entry checks passed')
process.exit(failed ? 1 : 0)
