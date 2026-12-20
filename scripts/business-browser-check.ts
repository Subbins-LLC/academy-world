// Business check (Dec 19): the landing hero sells to the academy owner (price, 30-day free pilot, demo / pilot /
// savings buttons, cited sources), and the owner's board shows Plan & billing (the Academy World subscription) and
// Pilot results from real records; "Request paid activation" saves one request that appears only in the admin list.
// Needs emulators + a fresh seed + dev server. Run: npx tsx scripts/business-browser-check.ts [screenshot dir]
import { mkdirSync } from 'node:fs'
import { initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { chromium, type Browser, type Page } from 'playwright-core'

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080'
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099'
const BASE = process.env.APP_URL ?? 'http://localhost:5173'
const OUT = process.argv[2] ?? 'screenshots/business'
mkdirSync(OUT, { recursive: true })
initializeApp({ projectId: 'demo-academy-world' })
const db = getFirestore()

let failed = 0
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
  if (!ok) failed++
}
const until = async (p: Page, fn: () => Promise<boolean>, ms = 20000) => {
  const t0 = Date.now()
  while (!(await fn().catch(() => false)) && Date.now() - t0 < ms) await p.waitForTimeout(100)
  return fn().catch(() => false)
}
const text = (p: Page, sel: string) => p.locator(sel).first().textContent({ timeout: 3000 }).catch(() => '').then((x) => (x ?? '').trim())
const errors: string[] = []
const page = async (browser: Browser, width = 1280, height = 800) => {
  const ctx = await browser.newContext({ viewport: { width, height } })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(e.message))
  return p
}

// A clean start: no activation request yet for the demo academy.
await db.doc('activationRequests/sunshine').delete()

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
try {
  // ---------- Landing hero, English ----------
  const land = await page(browser)
  await land.goto(`${BASE}/?e2e=1`)
  await land.locator('[data-testid=hero-price]').waitFor()
  const price = await text(land, '[data-testid=hero-price]')
  check(price.includes('$20 per student/month') && price.includes('₩25,000 in Korea') && price.includes('30-day free pilot, no credit card'), `hero shows the price and pilot terms: "${price}"`)
  const h1 = await text(land, 'h1')
  check(/personal speaking teacher/i.test(h1), `hero headline speaks to the owner: "${h1}"`)
  check(await land.getByRole('button', { name: /Try the live demo/ }).first().isVisible(), 'hero button: Try the live demo')
  check(await land.locator('[data-testid=start-academy]').isVisible() && /Start a free pilot/.test(await text(land, '[data-testid=start-academy]')), 'hero button: Start a free pilot')
  check(/Calculate your savings/.test(await text(land, '[data-testid=hero-calc]')), 'hero link: Calculate your savings')
  const sources = await text(land, '[data-testid=math-sources]')
  check(/TALIS 2024/.test(sources) && /core\.ac\.uk/.test(sources), 'the comparison table cites its sources')
  await land.screenshot({ path: `${OUT}/b1-hero-en.png` })
  await land.locator('[data-testid=hero-calc]').click()
  await land.waitForURL(/\/pricing#roi/)
  check(await until(land, async () => {
    const box = await land.locator('#roi').boundingBox()
    return !!box && box.y >= 0 && box.y < 400
  }, 5000), 'Calculate your savings opens the calculator in view (/pricing#roi)')

  // ---------- Landing hero, Korean ----------
  const ko = await page(browser, 390, 844)
  await ko.goto(`${BASE}/?e2e=1`)
  await ko.locator('[data-testid=lang-toggle]').first().click()
  check(await until(ko, async () => /₩25,000/.test(await text(ko, '[data-testid=hero-price]')) && /30일 무료 파일럿/.test(await text(ko, '[data-testid=hero-price]')), 5000), `Korean hero shows ₩25,000 and the 30-day pilot: "${await text(ko, '[data-testid=hero-price]')}"`)
  await ko.screenshot({ path: `${OUT}/b2-hero-ko-phone.png` })

  // ---------- Owner's board: Plan & billing + Pilot results ----------
  const owner = await page(browser)
  await owner.goto(`${BASE}/?e2e=1`)
  await owner.getByRole('button', { name: 'Academy Owner', exact: true }).click()
  await owner.waitForFunction(() => (window as unknown as { __academy?: unknown }).__academy, null, { timeout: 30000 })
  await owner.locator('[data-testid=hud-owner-board]').click()
  await owner.locator('[data-testid=plan-card]').waitFor({ timeout: 30000 })
  check(/Free pilot \(30 days\)/.test(await text(owner, '[data-testid=plan-name]')), `plan: ${await text(owner, '[data-testid=plan-name]')}`)
  const days = Number((await text(owner, '[data-testid=plan-days]')).match(/\d+/)?.[0] ?? -1)
  check(days > 0 && days <= 30, `days left in the pilot: ${days}`)
  check(await until(owner, async () => (await text(owner, '[data-testid=plan-students]')) === '20'), `enrolled students: ${await text(owner, '[data-testid=plan-students]')}`)
  check((await text(owner, '[data-testid=plan-monthly]')).includes('₩500,000'), `monthly price after the pilot = 20 × ₩25,000: ${await text(owner, '[data-testid=plan-monthly]')}`)
  check((await text(owner, '[data-testid=plan-due]')) === '₩0' && (await text(owner, '[data-testid=plan-autocharge]')) === 'Off until you subscribe', 'amount due today ₩0, automatic charging off until the owner subscribes')
  // Shared demo: card checkout is explained but never offered (no judge can buy a live subscription by accident).
  const testHref = (await owner.locator('[data-testid=stripe-test-checkout]').getAttribute('href').catch(() => null)) ?? ''
  check((await owner.locator('[data-testid=stripe-subscribe]').count()) === 0 && /^https:\/\/buy\.stripe\.com\/test_/.test(testHref) && /client_reference_id=sunshine/.test(testHref),
    `shared demo: no live checkout, only a Stripe TEST-mode checkout to try (${testHref.slice(0, 48)}…)`)
  check(/what your academy pays Subbins LLC/.test(await text(owner, '[data-testid=plan-card]')), 'Plan & billing is labelled as the subscription paid to Subbins LLC')
  check(/Tuition invoices to parents/.test(await text(owner, '[data-testid=tuition-flow-note]')), "Ben's card is labelled as tuition invoices to parents, test mode")

  const num = async (id: string) => Number((await text(owner, `[data-testid=${id}]`)).replace(/[^\d.]/g, '') || 'NaN')
  check(await until(owner, async () => (await num('pr-lessons')) > 0), `pilot results from real records: ${await num('pr-practised')} students practised, ${await num('pr-lessons')} lessons, ${await num('pr-minutes')} min, ${await num('pr-reports')} reports, ${await num('pr-trials')} trials`)
  // Reports and trials arrive on their own listeners, a moment after the lessons: wait for them.
  check(await until(owner, async () => (await num('pr-trials')) >= 1 && (await num('pr-reports')) >= 1, 10000), `pilot results count trial bookings and parent reports (${await num('pr-trials')} trials, ${await num('pr-reports')} reports)`)
  const est = (await text(owner, '[data-testid=pr-estimate-speaking]')) + ' ' + (await text(owner, '[data-testid=pr-estimate-parents]'))
  check(/Estimate/.test(est) && /1\.5 minutes/.test(est) && /65–75%/.test(est) && /1\.8 hours/.test(est) && /TALIS 2024/.test(est), 'estimates are labelled, with their assumptions and sources')
  check((await text(owner, '[data-testid=pr-cost]')).includes('₩500,000'), 'the subscription cost sits next to the results')
  await owner.locator('[data-testid=plan-card]').scrollIntoViewIfNeeded()
  await owner.screenshot({ path: `${OUT}/b3-owner-cards.png` })

  // ---------- Request paid activation ----------
  await owner.locator('[data-testid=request-activation]').click()
  check(await until(owner, async () => /Request received, Subbins will contact you/.test(await text(owner, '[data-testid=activation-received]')), 15000), 'Request paid activation: "Request received, Subbins will contact you"')
  const req = (await db.doc('activationRequests/sunshine').get()).data()
  check(!!req && req.students === 20 && req.monthly === 500000 && req.currency === 'KRW' && !!req.ownerUid && !!req.requestedAt, `the request is saved (academy, owner, ${req?.students} students, date)`)
  await owner.reload()
  await owner.waitForFunction(() => (window as unknown as { __academy?: unknown }).__academy, null, { timeout: 30000 })
  await owner.locator('[data-testid=hud-owner-board]').click()
  check(await until(owner, async () => (await owner.locator('[data-testid=activation-received]').count()) > 0, 20000), 'after a reload the board still shows the request as received')
  // A second judge on the shared demo can press it too: the reset is local, the request stays one record with its date.
  const firstAt = (await db.doc('activationRequests/sunshine').get()).get('requestedAt')?.toMillis?.()
  await owner.locator('[data-testid=activation-demo-reset]').click()
  check(await until(owner, async () => (await owner.locator('[data-testid=request-activation]').count()) > 0, 5000), 'shared demo: "reset button to test again" shows the button again')
  await owner.locator('[data-testid=request-activation]').click()
  check(await until(owner, async () => (await owner.locator('[data-testid=activation-received]').count()) > 0, 15000), 'pressing it again shows the existing receipt')
  const after = await db.collection('activationRequests').where('academyId', '==', 'sunshine').get()
  check(after.size === 1 && after.docs[0].get('requestedAt')?.toMillis?.() === firstAt, 'still one request with the original date (nothing duplicated, nothing charged)')

  // ---------- Admin-only list ----------
  await owner.goto(`${BASE}/admin`)
  check(await until(owner, async () => (await owner.locator('[data-testid=admin-denied]').count()) > 0, 15000), 'the academy owner cannot open the admin list')
  const email = 'staff@subbins.test'
  const auth = getAuth()
  const staff = await auth.getUserByEmail(email).catch(() => auth.createUser({ email, password: 'staff-pass-123' }))
  await auth.setCustomUserClaims(staff.uid, { subbinsAdmin: true })
  const admin = await page(browser)
  await admin.goto(`${BASE}/?e2e=1`)
  await admin.locator('[data-testid=open-signin]').click()
  await admin.locator('[data-testid=si-email]').fill(email)
  await admin.locator('[data-testid=si-password]').fill('staff-pass-123')
  await admin.locator('[data-testid=si-submit]').click()
  await admin.waitForTimeout(2500)
  await admin.goto(`${BASE}/admin`)
  check(await until(admin, async () => /Sunshine English Academy/.test(await text(admin, '[data-testid=admin-requests]')), 20000), 'Subbins staff see the request in the admin list')
  await admin.screenshot({ path: `${OUT}/b4-admin-list.png` })

  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`)
} finally {
  await browser.close()
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll business checks passed')
process.exit(failed ? 1 : 0)
