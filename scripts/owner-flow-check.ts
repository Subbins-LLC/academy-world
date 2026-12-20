// New-owner flow check (Dec 20): the whole road from sign-up to a student's first lesson, as one owner lives it —
// the launch checklist ticks each step, "Choose this week's unit" opens Weekly units (with a way back), the unit
// shows the next step, and a student joining completes the checklist ("You're live!"). One real AI call (the unit
// draft); the throwaway academy is deleted afterwards. Needs emulators + seed + dev server.
// Run: npx tsx scripts/owner-flow-check.ts
import { chromium } from 'playwright-core'
import { initializeApp as adminInit, deleteApp, getApp } from 'firebase-admin/app'
import { getAuth as adminAuth } from 'firebase-admin/auth'
import { getFirestore as adminFirestore } from 'firebase-admin/firestore'

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080'
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099'
adminInit({ projectId: 'demo-academy-world' })
const db = adminFirestore()
const auth = adminAuth()

const BASE = process.env.APP_URL ?? 'http://localhost:5173'
const OUT = process.argv[2] ?? 'screenshots/owner-flow'
const RUN = Date.now().toString(36)
const ACADEMY = `Walk Academy ${RUN}`
mkdir()
import { mkdirSync } from 'node:fs'
function mkdir() { mkdirSync(OUT, { recursive: true }) }

let failed = 0
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
  if (!ok) failed++
}
const errs: string[] = []
const text = async (p: import('playwright-core').Page, sel: string) => ((await p.locator(sel).first().innerText().catch(() => '')) ?? '').replace(/\s+/g, ' ').slice(0, 300)
const prog = async (p: import('playwright-core').Page) => ((await text(p, '[data-testid=launch-progress]')).match(/(\d+) \/ 5/)?.[1] ?? '')

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
let ACAD = ''
let ownerUid = ''
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  await ctx.addInitScript('window.__name = (f) => f')
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errs.push(e.message))
  await p.goto(`${BASE}/?e2e=1`)
  await p.locator('[data-testid=start-academy]').first().click()
  await p.locator('[data-testid=su-academy]').fill(ACADEMY)
  await p.locator('[data-testid=su-owner]').fill('Wendy Walker')
  await p.locator('[data-testid=su-email]').fill(`walk-${RUN}@example.test`)
  await p.locator('[data-testid=su-password]').fill('walk-pass-123')
  await p.locator('[data-testid=su-submit]').click()
  check(await p.locator('[data-testid=setup-panel]').waitFor({ timeout: 60000 }).then(() => true, () => false), 'a new owner signs up and lands in Setup')
  await p.waitForTimeout(1500)
  await p.screenshot({ path: `${OUT}/02-after-signup.png` })
  const acSnap = await db.collection('academies').where('name', '==', ACADEMY).get()
  ACAD = acSnap.docs[0]?.id ?? ''
  ownerUid = String(acSnap.docs[0]?.get('ownerUid') ?? '')

  check((await prog(p)) === '0' && (await p.locator('[data-testid=launch-teacher]').count()) === 1, 'a brand-new academy starts with the checklist expanded, step 1 ready')
  await p.locator('[data-testid=set-save]').click()
  await p.waitForTimeout(1200)
  check((await prog(p)) === '1', 'naming the AI teacher ticks step 1')
  await p.locator('[data-testid=launch-class]').click()
  await p.locator('[data-testid=cls-name]').fill('Dolphins')
  await p.locator('[data-testid=cls-add]').click()
  await p.waitForTimeout(1200)
  check((await prog(p)) === '2', 'adding a class ticks step 2')
  await p.locator('[data-testid=launch-students]').click()
  await p.locator('[data-testid=pp-name]').fill('Sam Student')
  await p.locator('[data-testid=pp-class]').selectOption({ label: 'Dolphins' })
  await p.locator('[data-testid=pp-add]').click()
  await p.waitForTimeout(1500)
  check((await prog(p)) === '3', 'adding a student ticks step 3')

  await p.locator('[data-testid=launch-unit]').click()
  await p.locator('[data-testid^=class-tab-]').first().waitFor({ state: 'attached', timeout: 20000 })
  await p.waitForTimeout(600)
  check((await p.locator('[data-testid=setup-panel]').count()) === 0 && (await p.locator('[data-testid=units-back-to-setup]').count()) === 1, '"Choose this week\'s unit" opens Weekly units with a "Back to setup" button')
  await p.locator('[data-testid=unit-source]').fill('zoo, giraffe, elephant, monkey, tall, taller, the tallest, fast, faster, the fastest')
  await p.locator('[data-testid=draft-unit]').click()
  await p.locator('[data-testid=make-current], [data-testid=publish-unit]').first().waitFor({ timeout: 90000 })
  if (await p.locator('[data-testid=make-current]').count()) await p.locator('[data-testid=make-current]').click()
  await p.waitForTimeout(2000)
  check(/unit is set|단원이 정해졌/i.test(await text(p, '[data-testid=units-next-step]')), 'after the unit is set, Weekly units shows the next step ("a student joins")')
  await p.screenshot({ path: `${OUT}/06-unit-set.png` })
  await p.locator('[data-testid=units-back-to-setup]').click()
  await p.waitForTimeout(1000)
  check((await p.locator('[data-testid=setup-panel]').count()) === 1 && (await prog(p)) === '4', '"Back to setup" returns to Setup at 4/5')

  await p.locator('[data-testid=launch-joined]').click()
  await p.locator('[data-testid=pp-invite]').first().waitFor({ timeout: 20000 })
  const code = await p.locator('[data-testid=pp-invite][data-name="Sam Student"]').getAttribute('data-code')
  check(!!code, 'step 5 shows the student\'s invite link')
  const kidCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  await kidCtx.addInitScript('window.__name = (f) => f')
  const kid = await kidCtx.newPage()
  kid.on('pageerror', (e) => errs.push(`kid: ${e.message}`))
  await kid.goto(`${BASE}/join/${code}`)
  await kid.locator('[data-testid=join-btn]').click()
  await kid.locator('canvas').first().waitFor({ timeout: 60000 }).catch(() => undefined)
  await kid.waitForTimeout(8000)
  check(/Talk to Ms\. Kim|김 선생님과/.test((await kid.locator('body').innerText().catch(() => '')) ?? ''), 'the student joins and sees "Talk to Ms. Kim" from the start')
  await p.waitForTimeout(2500)
  check(/5/.test(await prog(p)) && /live!/i.test(await text(p, '[data-testid=launch-checklist]')), 'the student joining completes the checklist (5/5, "You\'re live!")')
  check(errs.length === 0, `no page errors${errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''}`)
} finally {
  if (ACAD) {
    const w = db.bulkWriter()
    for (const c of ['users', 'students', 'memory', 'lessons', 'reports', 'classes', 'units', 'skills', 'streaks', 'groupSessions', 'safetyLog', 'invites', 'teacherNotes', 'schedule', 'trialBookings', 'invoices', 'staffLog', 'missions', 'activationRequests']) {
      for (const d of (await db.collection(c).where('academyId', '==', ACAD).get()).docs) w.delete(d.ref)
    }
    await w.close()
    await db.doc(`academies/${ACAD}`).delete()
    if (ownerUid) await auth.deleteUser(ownerUid).catch(() => undefined)
  }
  await browser.close()
  await deleteApp(getApp()).catch(() => undefined)
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll owner-flow checks passed')
process.exit(failed ? 1 : 0)
