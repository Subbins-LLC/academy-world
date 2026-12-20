// Phase 13 done check: finishing a mission updates the streak, badge and parent view the same day.
// Also: the daily limit (optional, off by default) and the class practice board toggle.
// Needs emulators + seed + dev server. Run: npm run check:habits [screenshot dir]
import { mkdirSync } from 'node:fs'
import { initializeApp as adminApp } from 'firebase-admin/app'
import { getFirestore as adminDb } from 'firebase-admin/firestore'
import { chromium, type Page } from 'playwright-core'
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions'
import { kstDateId } from '../functions/src/kst'

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080'
const BASE = process.env.APP_URL ?? 'http://localhost:5173'
const OUT = process.argv[2] ?? 'screenshots'
mkdirSync(OUT, { recursive: true })
const SID = 's01' // the demo student, Mina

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
const phase = (p: Page) => p.getAttribute('[data-testid=lesson-phase]', 'data-phase', { timeout: 1000 }).catch(() => null)
const teacherLines = async (p: Page) => (await p.locator('[data-testid=transcript] > div').allTextContents()).filter((x) => x.startsWith('Ms. Kim:')).length

adminApp({ projectId: 'demo-academy-world' })
const db = adminDb()
const errors: string[] = []
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const student = await ctx.newPage()
  student.on('pageerror', (e) => errors.push(e.message))
  await student.goto(`${BASE}/?e2e=1&as=demo-student@sunshine.demo`)
  await student.waitForFunction(() => (window as unknown as { __academy?: unknown }).__academy, null, { timeout: 40000 })
  await until(student, async () => (await student.locator('[data-testid=mission-card]').count()) > 0)
  check((await student.locator('[data-testid=mission-card]').count()) > 0, "the student sees today's mission card")
  check((await student.locator('[data-testid=streak]').textContent())?.includes('0') ?? false, 'the streak starts at 0')
  // Pick a cosmetic (blue cap) and check it is saved.
  await student.locator('[data-testid=cosmetic-cap-blue]').click()
  check(await until(student, async () => (await db.doc(`streaks/${SID}`).get()).get('cosmetic') === 'cap-blue'), 'a cosmetic item is saved for the avatar')

  // Start the mission and finish it.
  await student.locator('[data-testid=start-mission]').click()
  await until(student, async () => (await teacherLines(student)) >= 1 && (await phase(student)) !== 'starting')
  await student.waitForTimeout(3000) // let the whole greeting arrive
  const intro = ((await student.locator('[data-testid=transcript]').textContent()) ?? '').replace(/\s+/g, ' ')
  check(/mission/i.test(intro), `Ms. Kim opens the mission (${intro.slice(0, 120)}…)`)
  await student.screenshot({ path: `${OUT}/p13-mission.png` })
  for (const line of ['i play soccer since two years', 'i have played soccer for two years', 'i have lived here for three years']) {
    await until(student, async () => (await phase(student)) === 'listening', 30000)
    const n = await teacherLines(student)
    await student.locator('[data-testid=type-box]').fill(line)
    await student.keyboard.press('Enter')
    await until(student, async () => (await teacherLines(student)) > n && (await phase(student)) !== 'thinking', 20000)
    await student.waitForTimeout(1000)
  }
  await until(student, async () => (await phase(student)) === 'listening' || (await phase(student)) === 'done', 30000)
  if ((await phase(student)) !== 'done') await student.locator('[data-testid=end-lesson]').click()
  check(await until(student, async () => (await student.locator('[data-testid=habit-result]').count()) > 0, 30000), 'the scorecard shows the streak')
  const habit = ((await student.locator('[data-testid=habit-result]').textContent()) ?? '').trim()
  check(/1/.test(habit) && /First mission/.test(habit), `finishing the mission gives a 1-day streak and the first badge (${habit})`)
  const streak = (await db.doc(`streaks/${SID}`).get()).data()!
  check((streak.days ?? []).includes(kstDateId(Date.now())) && (streak.badges ?? []).some((b: { id: string }) => b.id === 'first-mission'), 'the database has today marked and the badge')
  await student.screenshot({ path: `${OUT}/p13-scorecard.png` })
  await student.locator('[data-testid=close-scorecard]').click()
  // Card now says done.
  check(await until(student, async () => ((await student.locator('[data-testid=start-mission]').textContent()) ?? '').includes('✅'), 10000), "the mission card says it's done today")

  // Parent sees the streak and badge the same day. One 3D page at a time: several at once starve headless software rendering.
  await student.close()
  const parent = await ctx.newPage()
  parent.on('pageerror', (e) => errors.push(e.message))
  await parent.goto(`${BASE}/?e2e=1&as=demo-parent@sunshine.demo`)
  await parent.locator('[data-testid=hud-parent-view]').click({ timeout: 40000 })
  check(await until(parent, async () => ((await parent.locator('[data-testid=parent-habits]').textContent()) ?? '').includes('1 day streak'), 15000), 'the parent sees the streak and badge the same day')
  await parent.screenshot({ path: `${OUT}/p13-parent-habits.png` })

  await parent.close()
  // Daily limit (off by default; turned on here): the card is disabled, and the server refuses a second mission today.
  await db.doc('academies/sunshine').update({ 'settings.dailyPracticeLimit': 1 })
  const again = await ctx.newPage()
  await again.goto(`${BASE}/?e2e=1&as=demo-student@sunshine.demo`)
  await again.waitForFunction(() => (window as unknown as { __academy?: unknown }).__academy, null, { timeout: 40000 })
  await until(again, async () => (await again.locator('[data-testid=start-mission]').count()) > 0)
  check(await again.locator('[data-testid=start-mission]').isDisabled(), "with today's mission done, the card's button is disabled")
  const app = initializeApp({ apiKey: 'demo-key', projectId: 'demo-academy-world', appId: 'demo-app' })
  const auth = getAuth(app)
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  const fns = getFunctions(app, 'us-central1')
  connectFunctionsEmulator(fns, '127.0.0.1', 5001)
  await signInWithEmailAndPassword(auth, 'demo-student@sunshine.demo', 'academy-world-demo')
  // The refusal comes at the start, before any paid model or voice call (since Dec 19); a second save that still
  // arrives keeps the practice but adds no mission credit.
  const refused = await httpsCallable(fns, 'teacherTurn')({ start: true, lessonType: 'mission', history: [] })
    .then(() => '', (e: { message?: string }) => e.message ?? '')
  check(/mission is done/i.test(refused), `with a daily limit on, the server refuses to start a second mission today (${refused.slice(0, 80)})`)
  const before = Number((await db.doc(`streaks/${SID}`).get()).get('missions') ?? 0)
  await httpsCallable(fns, 'finishLesson')({ turns: [{ who: 'teacher', text: 'Hi!' }, { who: 'student', text: 'i like cats' }, { who: 'student', text: 'i have two cats' }, { who: 'student', text: 'they are black' }], score: 30, startedAt: Date.now() - 60000, lessonType: 'mission', lessonKey: `second-${Date.now()}` }).catch(() => undefined)
  const after = Number((await db.doc(`streaks/${SID}`).get()).get('missions') ?? 0)
  check(after === before, `and a second mission saved anyway adds no credit (missions ${before} → ${after})`)
  await db.doc('academies/sunshine').update({ 'settings.dailyPracticeLimit': 0 })

  // Practice board toggle
  await db.doc('academies/sunshine').update({ 'settings.showPracticeBoard': false })
  // Close the earlier 3D pages first: three live WebGL scenes at once starve the headless browser and make clicks flaky.
  await parent.close().catch(() => undefined)
  await again.close().catch(() => undefined)
  const owner = await ctx.newPage()
  await owner.goto(`${BASE}/?e2e=1&as=demo-owner@sunshine.demo`)
  await owner.waitForFunction(() => Boolean((window as unknown as { __academy?: unknown }).__academy), null, { timeout: 60000 })
  await owner.locator('[data-testid=hud-owner-board]').click({ timeout: 40000, noWaitAfter: true })
  check(await until(owner, async () => ((await owner.locator('[data-testid=owner-board]').textContent()) ?? '').includes('turned this off'), 30000), 'the academy can turn the class practice board off')
  await db.doc('academies/sunshine').update({ 'settings.showPracticeBoard': true })

  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 2).join(' | ') : ''}`)
} finally {
  await browser.close()
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll Phase 13 checks passed')
process.exit(failed ? 1 : 0)
