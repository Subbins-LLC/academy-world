// Phase 10 done check (browser part): the safety log, per-student export and delete, the monthly AI cap, the privacy page.
// The other half of the done check is the safety suite (npm run safety, must be 100%).
// Needs emulators + seed + dev server. Run: npm run check:privacy [screenshot dir]
import { mkdirSync, readFileSync } from 'node:fs'
import { initializeApp as adminApp } from 'firebase-admin/app'
import { getFirestore as adminDb } from 'firebase-admin/firestore'
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions'
import { chromium, type Page } from 'playwright-core'
import { kstMonthId } from '../functions/src/kst'
import { DEMO_PASSWORD } from '../src/lib/demoAccounts'
import { resetCurrentUnits } from './lib/resetUnits'

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080'
const BASE = process.env.APP_URL ?? 'http://localhost:5173'
const OUT = process.argv[2] ?? 'screenshots'
mkdirSync(OUT, { recursive: true })
const SID = 's10' // Ryan Shin (made up)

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
const count = async (col: string) => (await db.collection(col).where('studentId', '==', SID).get()).size

// A real safety event: Ryan shares his phone number in a lesson turn.
const app = initializeApp({ apiKey: 'demo-key', projectId: 'demo-academy-world', appId: 'demo-app' })
const auth = getAuth(app)
connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
const fns = getFunctions(app, 'us-central1')
connectFunctionsEmulator(fns, '127.0.0.1', 5001)
await signInWithEmailAndPassword(auth, `${SID}@sunshine.demo`, DEMO_PASSWORD)
await httpsCallable(fns, 'teacherTurn')({ text: 'my phone number is 010-9876-5432', history: [{ role: 'teacher', text: 'What did you do last weekend?' }] })

const errors: string[] = []
await resetCurrentUnits() // start from the seeded current units, whatever ran before
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, acceptDownloads: true })
  const owner = await ctx.newPage()
  owner.on('pageerror', (e) => errors.push(e.message))
  await owner.goto(`${BASE}/?e2e=1&as=demo-owner@sunshine.demo`)

  // Reports exist for Ryan before the delete (so we can prove they go).
  await owner.locator('[data-testid=hud-owner-board]').click({ timeout: 40000 })
  await owner.locator('[data-testid=write-reports]').click()
  await until(owner, async () => ((await owner.locator('[data-testid=board-result]').textContent().catch(() => '')) ?? '').includes('20/20'), 90000)
  const before = { memory: (await db.doc(`memory/${SID}`).get()).exists, lessons: await count('lessons'), reports: await count('reports') }
  console.log(`      before delete: memory ${before.memory}, lessons ${before.lessons}, reports ${before.reports}`)

  // Privacy & safety tab
  await owner.locator('[data-testid=hud-setup]').click()
  await owner.locator('[data-testid=setup-tab-privacy]').click()
  check(await until(owner, async () => (await owner.locator('[data-testid=safety-row][data-kind=personal-info]').count()) > 0), 'the safety log shows the removed personal detail')
  const row = (await owner.locator('[data-testid=safety-row]').first().textContent()) ?? ''
  check(!/9876|5432/.test(row), 'the safety log never shows the phone number itself')
  check(await until(owner, async () => Number(await owner.locator('[data-testid=usage-cost]').getAttribute('data-cost')) > 0), `AI usage this month is metered (${(await owner.locator('[data-testid=usage-cost]').textContent())?.trim()})`)
  await owner.screenshot({ path: `${OUT}/p10-privacy-safety.png` })

  // Export
  const ryan = owner.locator('[data-testid=pv-student][data-name="Ryan Shin"]')
  const dl = owner.waitForEvent('download')
  await ryan.locator('[data-testid=pv-export]').click()
  const file = await (await dl).path()
  const exported = JSON.parse(readFileSync(file!, 'utf8'))
  check(exported.student === 'Ryan Shin' && exported.records.some((r: { path: string }) => r.path === `memory/${SID}`) && exported.records.some((r: { path: string }) => r.path.startsWith('lessons/')),
    `export downloads all of Ryan's data (${exported.records.length} records)`)

  // Delete
  await ryan.locator('[data-testid=pv-delete]').click()
  await owner.locator('[data-testid=pv-confirm]').fill('Ryan')
  await owner.locator('[data-testid=pv-confirm-btn]').click()
  await until(owner, async () => ((await owner.locator('[data-testid=privacy-msg]').textContent()) ?? '').includes('Deleted'), 30000)
  const after = { skills: (await db.doc(`skills/${SID}`).get()).exists, streaks: (await db.doc(`streaks/${SID}`).get()).exists, student: (await db.doc(`students/${SID}`).get()).exists, memory: (await db.doc(`memory/${SID}`).get()).exists, lessons: await count('lessons'), reports: await count('reports'), safety: await count('safetyLog') }
  check(before.memory && before.lessons > 0 && before.reports > 0 && !after.skills && !after.streaks && !after.student && !after.memory && after.lessons === 0 && after.reports === 0 && after.safety === 0,
    `deleting Ryan removes his record, memory, lessons and reports (after: ${JSON.stringify(after)})`)
  let loginGone = false
  try {
    await signInWithEmailAndPassword(auth, `${SID}@sunshine.demo`, DEMO_PASSWORD)
  } catch {
    loginGone = true
  }
  check(loginGone, "Ryan's login is deleted too")

  // Monthly AI cap
  await db.doc(`usage/sunshine_${kstMonthId(Date.now())}`).set({ academyId: 'sunshine', costUsd: 999 }, { merge: true })
  const mina = await ctx.newPage()
  await mina.goto(`${BASE}/?e2e=1`)
  const minaCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  const student = await minaCtx.newPage()
  student.on('pageerror', (e) => errors.push(e.message))
  await student.goto(`${BASE}/?e2e=1&as=demo-student@sunshine.demo`)
  await student.waitForFunction(() => (window as unknown as { __academy?: unknown }).__academy, null, { timeout: 40000 })
  await student.keyboard.down('w')
  await student.locator('[data-testid=start-lesson]').waitFor({ timeout: 40000 })
  await student.waitForTimeout(300)
  await student.keyboard.up('w')
  await student.locator('[data-testid=start-lesson]').click()
  await student.locator('[data-testid=lt-unit], [data-testid=lt-placement]').first().click() // lesson chooser (Phase 11)
  check(await until(student, async () => ((await student.locator('[data-testid=lesson-error]').textContent()) ?? '').includes("this month's AI"), 20000), 'when the monthly AI cap is reached, the lesson shows a clear message')
  await db.doc(`usage/sunshine_${kstMonthId(Date.now())}`).set({ costUsd: 0 }, { merge: true })

  // Privacy page
  const pp = await ctx.newPage()
  await pp.goto(`${BASE}/privacy`)
  check(await until(pp, async () => ((await pp.locator('[data-testid=privacy-page]').textContent()) ?? '').includes('AI is always labelled')), 'the privacy page loads')
  await pp.getByRole('button', { name: '한국어' }).click()
  check(((await pp.locator('[data-testid=privacy-page]').textContent()) ?? '').includes('개인정보'), 'the privacy page is in Korean too')

  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`)
} finally {
  await browser.close()
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll Phase 10 browser checks passed')
process.exit(failed ? 1 : 0)
