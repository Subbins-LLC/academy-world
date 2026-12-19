// Phase 17 done check: the owner's board shows this month's lesson minutes and cost estimate, matching the lessons
// actually run; the landing and pricing pages are in English and Korean.
// Needs emulators + seed + dev server. Run: npm run check:pricing [screenshot dir]
import { mkdirSync } from 'node:fs'
import { initializeApp as adminApp } from 'firebase-admin/app'
import { getFirestore as adminDb } from 'firebase-admin/firestore'
import { chromium, type Page } from 'playwright-core'
import { KST, kstDayStart } from '../functions/src/kst'
import { withDebugToken } from './lib/launch'

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080'
const BASE = process.env.APP_URL ?? 'http://localhost:5173'
const LIVE = !BASE.includes('localhost') // live run: expected minutes come from the local database, so only check a figure is shown
const OUT = process.argv[2] ?? 'screenshots'
mkdirSync(OUT, { recursive: true })
let failed = 0
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
  if (!ok) failed++
}
const until = async (p: Page, fn: () => Promise<boolean>, ms = 25000) => {
  const t0 = Date.now()
  while (!(await fn().catch(() => false)) && Date.now() - t0 < ms) await p.waitForTimeout(100)
  return fn().catch(() => false)
}

adminApp({ projectId: 'demo-academy-world' })
const db = adminDb()
const monthStart = kstDayStart(Date.now()) - (new Date(Date.now() + 9 * 3600_000).getUTCDate() - 1) * KST.DAY
const lessons = await db.collection('lessons').where('academyId', '==', 'sunshine').get()
const expectedMinutes = lessons.docs.filter((d) => (d.get('date')?.toMillis?.() ?? 0) >= monthStart).reduce((n, d) => n + (Number(d.get('minutes')) || 0), 0)

const browser = withDebugToken(await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }))
try {
  // Landing and pricing, both languages
  const p = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  const errors: string[] = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto(`${BASE}/`)
  check(await until(p, async () => p.getByText('Demo, enter as:').isVisible().catch(() => false), 20000), 'the landing page is in English')
  await p.getByRole('button', { name: '한국어' }).first().click()
  check(await p.getByText('데모로 입장:').isVisible(), 'the landing page is in Korean')
  await p.getByRole('link', { name: '요금', exact: true }).first().click()
  await p.locator('[data-testid=pricing-page]').waitFor()
  check(((await p.locator('[data-testid=pricing-page]').textContent()) ?? '').includes('학생 1명') && ((await p.locator('[data-testid=price]').textContent()) ?? '').includes('25,000'), 'the pricing page is in Korean with the per-student price (₩25,000)')
  await p.screenshot({ path: `${OUT}/p17-pricing-ko.png` })
  await p.getByRole('button', { name: 'English' }).click()
  check(((await p.locator('[data-testid=price]').textContent()) ?? '').includes('$20') && ((await p.locator('[data-testid=price-alt]').textContent()) ?? '').includes('25,000'), 'the pricing page is in English ($20, or ₩25,000)')

  // Owner's board: this month's minutes and cost estimate
  const owner = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  owner.on('pageerror', (e) => errors.push(e.message))
  await owner.goto(`${BASE}/?e2e=1&as=demo-owner@sunshine.demo`)
  await owner.locator('[data-testid=hud-owner-board]').click({ timeout: 40000 })
  if (LIVE) check(await until(owner, async () => (await owner.locator('[data-testid=usage-card] [data-loaded=true]').count()) > 0 && /\d+ /.test((await owner.locator('[data-testid=usage-card]').textContent()) ?? '')), `the board shows this month's lesson minutes (${((await owner.locator('[data-testid=usage-card]').textContent()) ?? '').slice(0, 40)})`)
  else check(await until(owner, async () => ((await owner.locator('[data-testid=usage-card]').textContent()) ?? '').includes(String(expectedMinutes))), `the board shows this month's lesson minutes (${expectedMinutes} expected)`)
  check(await until(owner, async () => /AI cost estimate: \$\d+\.\d{2,3}/.test((await owner.locator('[data-testid=usage-card]').textContent()) ?? '')), 'the board shows an AI cost estimate')
  await owner.screenshot({ path: `${OUT}/p17-usage.png` })
  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 2).join(' | ') : ''}`)
} finally {
  await browser.close()
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll Phase 17 checks passed')
process.exit(failed ? 1 : 0)
