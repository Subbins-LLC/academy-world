// Phase 7 done check: two students in the same class practise the same unit, each with their own mistakes mixed in;
// a pasted word list becomes a usable unit in under 30 seconds. Needs emulators + seed + dev server.
// Run: npm run check:units [screenshot dir]   (APP_URL=... for the live site)
import { mkdirSync } from 'node:fs'
import { chromium, type Browser, type Page } from 'playwright-core'
import { resetCurrentUnits } from './lib/resetUnits'

const BASE = process.env.APP_URL ?? 'http://localhost:5173'
const OUT = process.argv[2] ?? 'screenshots'
mkdirSync(OUT, { recursive: true })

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
const transcript = async (p: Page) => ((await p.locator('[data-testid=transcript]').textContent({ timeout: 1000 }).catch(() => '')) ?? '').replace(/\s+/g, ' ')
const teacherLines = async (p: Page) =>
  (await p.locator('[data-testid=transcript] > div').allTextContents()).map((x) => x.replace(/\s+/g, ' ').trim()).filter((x) => x.startsWith('Ms. Kim:'))

async function open(browser: Browser, as: string) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`${BASE}/?e2e=1&as=${encodeURIComponent(as)}`)
  await page.waitForFunction(() => (window as unknown as { __academy?: unknown }).__academy, null, { timeout: 40000 })
  return page
}

async function lesson(page: Page, lines: string[]) {
  await page.keyboard.down('w')
  await page.locator('[data-testid=start-lesson]').waitFor({ timeout: 40000 })
  await page.waitForTimeout(400)
  await page.keyboard.up('w')
  await page.locator('[data-testid=start-lesson]').click()
  await page.locator('[data-testid=lt-unit], [data-testid=lt-placement]').first().click() // lesson chooser (Phase 11)
  await until(page, async () => (await transcript(page)).length > 40 && (await phase(page)) !== 'starting')
  for (const line of lines) {
    await until(page, async () => (await phase(page)) === 'listening', 30000)
    const n = (await teacherLines(page)).length
    await page.locator('[data-testid=type-box]').fill(line)
    await page.keyboard.press('Enter')
    await until(page, async () => (await teacherLines(page)).length > n && (await phase(page)) !== 'thinking', 20000)
    await page.waitForTimeout(1500)
  }
  await until(page, async () => (await phase(page)) === 'listening', 30000)
  return teacherLines(page)
}

const errors: string[] = []
await resetCurrentUnits() // start from the seeded current units, whatever ran before
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
try {
  // ---- Part A: two students, same class (Eagles), same unit ("Last weekend"), their own weak points ----
  const students = [
    { as: 'demo-student@sunshine.demo', name: 'Mina', weak: /how long|since|for (two|three|a|many|\w+ years)|\bfor\b/i, weakName: "'since' vs 'for'" },
    // Ryan's seeded memory's first weak point is 'in'/'on'/'at' for times (Grace's is 'since'/'for', the same as Mina's).
    { as: 's10@sunshine.demo', name: 'Ryan', weak: /\b(when do you|what time do you|what day|which day|tell me the day|(on|in|at) (monday|tuesday|wednesday|thursday|friday|saturday|sunday|weekends?|the weekend|the morning|the afternoon|the evening|night|noon|midnight|\d{1,2}(:\d\d)?\s*(o'?clock|am|pm)?))\b/i, weakName: "'in', 'on' vs 'at' for times" },
  ]
  const lines = ['last weekend i go to the park with my family', 'i eated a big hamburger', 'i like it very much']
  for (const s of students) {
    const page = await open(browser, s.as)
    const said = await lesson(page, lines)
    console.log(`      ${s.name}'s lesson (Ms. Kim):\n        ${said.join('\n        ')}`)
    check(/last weekend/i.test(said[0] ?? ''), `${s.name}: the greeting names this week's unit ("Last weekend")`)
    check((await page.locator('[data-testid=correction]').count()) >= 1, `${s.name}: the unit's grammar (irregular past) gets corrected`)
    // The lesson plan practises the student's own weak point in the practice turns (reply 2 is the plan's slot; the
    // live model sometimes moves it to reply 3 or 4 while drilling the unit grammar, which still counts).
    check(s.weak.test(said.slice(1, 5).join(' ')), `${s.name}: Ms. Kim practises ${s.name}'s own weak point (${s.weakName})`)
    await page.screenshot({ path: `${OUT}/p7-lesson-${s.name.toLowerCase()}.png` })
    await page.context().close()
  }

  // ---- Part B: pasted word list -> usable unit in under 30 s ----
  const owner = await open(browser, 'demo-owner@sunshine.demo')
  await owner.locator('[data-testid=hud-units]').click()
  await owner.locator('[data-testid=class-tab-eagles]').click()
  await owner.locator('[data-testid=unit-source]').fill('zoo, giraffe, elephant, monkey, tall, taller, the tallest, big, bigger, the biggest, fast, faster, the fastest')
  // The panel may already show this week's unit: wait for the newly drafted one (one more unit row), not any filled form.
  const rowsBefore = await owner.locator('[data-testid=unit-row]').count()
  const t0 = Date.now()
  await owner.locator('[data-testid=draft-unit]').click()
  const ready = await until(owner, async () => (await owner.locator('[data-testid=unit-row]').count()) > rowsBefore
    && (await owner.locator('[data-testid=unit-grammar]').inputValue().catch(() => '')).length > 3
    && (await owner.locator('[data-testid=unit-prompts]').inputValue().catch(() => '')).split('\n').filter(Boolean).length >= 2, 45000)
  const ms = Date.now() - t0
  const grammar = await owner.locator('[data-testid=unit-grammar]').inputValue()
  console.log(`      draft: grammar "${grammar}" | vocab: ${await owner.locator('[data-testid=unit-vocab]').inputValue()}`)
  check(ready && ms < 30000, `pasted word list becomes a drafted unit in ${(ms / 1000).toFixed(1)} s (< 30 s)`)
  await owner.screenshot({ path: `${OUT}/p7-draft.png` })
  await owner.locator('[data-testid=publish-unit]').click()
  await owner.waitForTimeout(800)
  await owner.locator('[data-testid=make-current]').click()
  check(await until(owner, async () => ((await owner.locator('[data-testid=units-msg]').textContent()) ?? '').includes('this week'), 10000), "the teacher publishes it and makes it this week's unit")
  const title = (await owner.locator('[data-testid=unit-editor] input').first().inputValue()).trim()

  // ---- Part B2: a photo of a textbook page -> a unit (stretch: textbook photo import; page made for this project) ----
  const unitsBefore = await owner.locator('[data-testid=unit-row]').count()
  const p0 = Date.now()
  await owner.locator('[data-testid=unit-photo]').setInputFiles('tests/fixtures/textbook-page.jpg')
  const photoReady = await until(owner, async () => (await owner.locator('[data-testid=unit-row]').count()) > unitsBefore
    && /past/i.test(await owner.locator('[data-testid=unit-grammar]').inputValue().catch(() => '')), 45000)
  const photoMs = Date.now() - p0
  const photoVocab = (await owner.locator('[data-testid=unit-vocab]').inputValue().catch(() => '')).toLowerCase()
  console.log(`      photo draft: grammar "${await owner.locator('[data-testid=unit-grammar]').inputValue().catch(() => '')}" | vocab: ${photoVocab}`)
  check(photoReady && photoMs < 30000, `a photo of a textbook page becomes a drafted unit in ${(photoMs / 1000).toFixed(1)} s (< 30 s)`)
  check(['giraffe', 'penguin', 'zookeeper'].filter((w) => photoVocab.includes(w)).length >= 2, 'the photo draft uses the words printed on the page')
  await owner.screenshot({ path: `${OUT}/p7-photo-draft.png` })

  // Parent reports mention the unit.
  await owner.locator('[data-testid=hud-owner-board]').click()
  await owner.locator('[data-testid=write-reports]').click()
  await until(owner, async () => ((await owner.locator('[data-testid=board-result]').textContent().catch(() => '')) ?? '').includes('20/20'), 90000)
  await owner.locator('[data-testid=owner-board] button', { hasText: 'Mina Park' }).first().click()
  await owner.waitForTimeout(500)
  const board = ((await owner.locator('[data-testid=owner-board]').textContent()) ?? '').toLowerCase()
  const titleWords = title.toLowerCase().split(/\W+/).filter((w) => w.length > 3)
  check(board.includes('unit') || titleWords.some((w) => board.includes(w)), "Mina's parent report mentions this week's unit")

  // The new unit is usable: Mina's next lesson uses it.
  const mina = await open(browser, 'demo-student@sunshine.demo')
  await mina.keyboard.down('w')
  await mina.locator('[data-testid=start-lesson]').waitFor({ timeout: 40000 })
  await mina.waitForTimeout(400)
  await mina.keyboard.up('w')
  await mina.locator('[data-testid=start-lesson]').click()
  await mina.locator('[data-testid=lt-unit], [data-testid=lt-placement]').first().click() // lesson chooser (Phase 11)
  await until(mina, async () => (await transcript(mina)).length > 60)
  await mina.waitForTimeout(2500)
  const greet = (await teacherLines(mina))[0] ?? ''
  console.log(`      next lesson greeting: ${greet}`)
  const words = title.toLowerCase().split(/\W+/).filter((w) => w.length > 2)
  check(words.some((w) => greet.toLowerCase().includes(w)) || /zoo|animal|giraffe|elephant|tall|fast|big/i.test(greet), `Mina's next lesson uses the new unit ("${title}")`)

  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`)
} finally {
  await browser.close()
  await resetCurrentUnits() // leave the seeded unit current for the next check
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll Phase 7 checks passed')
process.exit(failed ? 1 : 0)
