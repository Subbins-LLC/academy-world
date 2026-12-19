// Phase 8 done check: a teacher note shows up in the next lesson's greeting and practice.
// Also checks the teacher's room: transcripts, flagged moments, correcting Ms. Kim's notes.
// Needs emulators + seed + dev server. Run: npm run check:teacher [screenshot dir]   (APP_URL=... for live)
import { mkdirSync } from 'node:fs'
import { chromium, type Browser, type Page } from 'playwright-core'
import { resetCurrentUnits } from './lib/resetUnits'

const BASE = process.env.APP_URL ?? 'http://localhost:5173'
const OUT = process.argv[2] ?? 'screenshots'
mkdirSync(OUT, { recursive: true })
const NOTE = 'Focus on question word order with Mina: have her ask questions like "Where did you go?"'

let failed = 0
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
  if (!ok) failed++
}
const until = async (p: Page, fn: () => Promise<boolean>, ms = 25000) => {
  const t0 = Date.now()
  while (!(await fn().catch(() => false)) && Date.now() - t0 < ms) await p.waitForTimeout(80)
  return fn().catch(() => false)
}
const phase = (p: Page) => p.getAttribute('[data-testid=lesson-phase]', 'data-phase', { timeout: 1000 }).catch(() => null)
const teacherLines = async (p: Page) =>
  (await p.locator('[data-testid=transcript] > div').allTextContents()).map((x) => x.replace(/\s+/g, ' ').trim()).filter((x) => x.startsWith('Ms. Kim:'))

const errors: string[] = []
async function openAs(browser: Browser, url: string) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(url)
  return page
}

await resetCurrentUnits() // start from the seeded current units, whatever ran before
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
try {
  // ---- The teacher, with the one-click demo login ----
  const teacher = await openAs(browser, `${BASE}/?e2e=1`)
  await teacher.getByRole('button', { name: 'Teacher', exact: true }).click()
  await teacher.locator('[data-testid=hud-teacher-room]').click({ timeout: 40000 })
  await teacher.locator('[data-testid=teacher-room]').waitFor()
  await teacher.locator('[data-testid=tr-class-eagles]').click()
  check(await until(teacher, async () => (await teacher.locator('[data-testid=tr-student]').count()) >= 5), `teacher's room lists the class (${await teacher.locator('[data-testid=tr-student]').count()} students in Eagles)`)
  // Days-since figures come from real Firestore Timestamps: never an absurd "no lesson for 20066 days" (Dec 19).
  for (const cls of await teacher.locator('[data-testid^=tr-class-]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!))) {
    await teacher.locator(`[data-testid=${cls}]`).click()
    await teacher.waitForTimeout(400)
    const text = (await teacher.locator('[data-testid=teacher-room]').textContent()) ?? ''
    const days = [...text.matchAll(/no lesson for (\d+) days|(\d+)일째 수업 없음/g)].map((m) => Number(m[1] ?? m[2]))
    check(days.every((d) => d <= 60), `${cls}: "no lesson for N days" figures are plausible (${days.join(', ') || 'none'})`)
  }
  await teacher.locator('[data-testid=tr-class-eagles]').click()
  check((await teacher.locator('[data-testid=tr-flag]').count()) >= 1, `flagged moments are listed (${await teacher.locator('[data-testid=tr-flag]').count()})`)
  await teacher.locator('[data-testid=tr-student]', { hasText: 'Mina Park' }).click()
  await teacher.locator('[data-testid=tr-lesson]').first().click()
  check(await until(teacher, async () => ((await teacher.locator('[data-testid=tr-transcript]').textContent()) ?? '').includes('Ms. Kim:')), "a lesson's transcript opens")

  // Correct Ms. Kim's notes
  await teacher.locator('[data-testid=tr-edit-memory]').click()
  await teacher.locator('[data-testid=tr-goal]').fill('Ask and answer questions in the past tense')
  await teacher.locator('[data-testid=tr-save-memory]').click()
  check(await until(teacher, async () => ((await teacher.locator('[data-testid=teacher-room]').textContent()) ?? '').includes('Ask and answer questions in the past tense')), "the teacher corrects Ms. Kim's notes (next goal saved)")

  // Note for Ms. Kim
  await teacher.locator('[data-testid=tr-note-input]').fill(NOTE)
  await teacher.locator('[data-testid=tr-note-save]').click()
  check(await until(teacher, async () => (await teacher.locator('[data-testid=tr-note]').count()) > 0), 'the note for Ms. Kim is saved')
  await teacher.screenshot({ path: `${OUT}/p8-teacher-room.png` })

  // ---- Mina's next lesson ----
  const mina = await openAs(browser, `${BASE}/?e2e=1&as=demo-student@sunshine.demo`)
  await mina.waitForFunction(() => (window as unknown as { __academy?: unknown }).__academy, null, { timeout: 40000 })
  await mina.keyboard.down('w')
  await mina.locator('[data-testid=start-lesson]').waitFor({ timeout: 40000 })
  await mina.waitForTimeout(400)
  await mina.keyboard.up('w')
  await mina.locator('[data-testid=start-lesson]').click()
  await mina.locator('[data-testid=lt-unit], [data-testid=lt-placement]').first().click() // lesson chooser (Phase 11)
  await until(mina, async () => ((await teacherLines(mina))[0] ?? '').length > 60 && (await phase(mina)) !== 'starting')
  await mina.waitForTimeout(2500)
  const lines = ['last weekend i go to the zoo', 'i saw a big lion', 'yes it was fun']
  for (const line of lines) {
    await until(mina, async () => (await phase(mina)) === 'listening', 30000)
    const n = (await teacherLines(mina)).length
    await mina.locator('[data-testid=type-box]').fill(line)
    await mina.keyboard.press('Enter')
    await until(mina, async () => (await teacherLines(mina)).length > n && (await phase(mina)) !== 'thinking', 20000)
    await mina.waitForTimeout(1500)
  }
  await until(mina, async () => (await phase(mina)) === 'listening', 30000)
  const said = await teacherLines(mina)
  console.log(`      Ms. Kim:\n        ${said.join('\n        ')}`)
  check(/question|Ms\. Jo/i.test(said[0] ?? ''), "the greeting brings up the teacher's note")
  const practice = said.slice(2, 4).join(' ')
  check(/question|ask me|ask (a|your)|where did|what did|who did|word order/i.test(practice), "practice follows the note (Ms. Kim has Mina ask questions)")
  await mina.screenshot({ path: `${OUT}/p8-lesson.png` })

  // End and save the lesson; the note is marked as used.
  await mina.locator('[data-testid=end-lesson]').click()
  await until(mina, async () => ((await mina.locator('[data-testid=notes]').textContent()) ?? '').includes('Saved to memory'), 30000)
  check(await until(teacher, async () => ((await teacher.locator('[data-testid=tr-note]').first().textContent()) ?? '').includes('used in the lesson'), 15000), "the teacher sees the note was used in Mina's lesson")

  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`)
} finally {
  await browser.close()
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll Phase 8 checks passed')
process.exit(failed ? 1 : 0)
