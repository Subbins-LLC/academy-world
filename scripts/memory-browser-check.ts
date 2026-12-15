// Phase 3 done check: two lessons in a row as the demo student; the second greeting brings up something from the first.
// Replies must stay within about 2 seconds. Needs emulators + seed + dev server. Run: npm run check:memory [screenshot dir]
import { mkdirSync } from 'node:fs'
import { chromium, type Page } from 'playwright-core'
import { resetCurrentUnits } from './lib/resetUnits'

const URL = (process.env.APP_URL ?? 'http://localhost:5173') + '/?e2e=1'
const OUT = process.argv[2] ?? 'screenshots'
mkdirSync(OUT, { recursive: true })
// Lesson 1 is about things that are NOT in the seeded memory, so a recall can only come from lesson 1.
const LESSON1 = ['yesterday i go to the aquarium with my grandma', 'i seed a big shark and many fish', 'i have liked sharks since i was six']
const RECALL = /aquarium|shark|grandma|fish/i

let failed = 0
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
  if (!ok) failed++
}
const until = async (p: Page, fn: () => Promise<boolean>, ms = 20000) => {
  const t0 = Date.now()
  while (!(await fn().catch(() => false)) && Date.now() - t0 < ms) await p.waitForTimeout(60)
  return fn().catch(() => false)
}
const phase = (p: Page) => p.getAttribute('[data-testid=lesson-phase]', 'data-phase', { timeout: 1000 }).catch(() => null)
const transcript = async (p: Page) => (await p.locator('[data-testid=transcript]').textContent({ timeout: 1000 }).catch(() => '')) ?? ''

await resetCurrentUnits() // start from the seeded current units, whatever ran before
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const errors: string[] = []
page.on('pageerror', (e) => errors.push(e.message))
const latencies: number[] = []

async function say(text: string) {
  await until(page, async () => (await phase(page)) === 'listening', 25000)
  const before = (await transcript(page)).length
  await page.locator('[data-testid=type-box]').fill(text)
  const t0 = Date.now()
  await page.keyboard.press('Enter')
  await until(page, async () => (await phase(page)) === 'speaking' || (await phase(page)) === 'done', 15000)
  const ms = Date.now() - t0
  latencies.push(ms)
  await until(page, async () => (await transcript(page)).length > before + text.length + 20, 8000)
  console.log(`      student: "${text}" -> voice started in ${ms} ms`)
}

try {
  await page.goto(URL)
  await page.getByRole('button', { name: 'Demo Student' }).click()
  await page.waitForFunction(() => (window as unknown as { __academy?: unknown }).__academy, null, { timeout: 30000 })
  await page.keyboard.down('w')
  await page.locator('[data-testid=start-lesson]').waitFor({ timeout: 30000 })
  await page.waitForTimeout(400)
  await page.keyboard.up('w')

  // ---- Lesson 1 ----
  await page.locator('[data-testid=start-lesson]').click()
  await page.locator('[data-testid=lt-unit], [data-testid=lt-placement]').first().click() // lesson chooser (Phase 11)
  await until(page, async () => (await transcript(page)).length > 40)
  console.log(`      lesson 1 greeting: ${(await transcript(page)).replace(/\s+/g, ' ').slice(0, 200)}`)
  for (const line of LESSON1) await say(line)
  check((await page.locator('[data-testid=correction]').count()) >= 2, `lesson 1: corrections on the board (${await page.locator('[data-testid=correction]').count()})`)
  await until(page, async () => (await phase(page)) === 'listening', 25000)
  await page.locator('[data-testid=end-lesson]').click()
  check(await until(page, async () => (await page.locator('[data-testid=scorecard]').count()) > 0, 5000), 'lesson 1: scorecard appears')
  check(await until(page, async () => ((await page.locator('[data-testid=notes]').textContent()) ?? '').includes('Saved to memory'), 20000), 'lesson 1: notes written back to memory')
  const notes = ((await page.locator('[data-testid=notes]').textContent()) ?? '').replace(/\s+/g, ' ')
  console.log(`      notes: ${notes.slice(0, 400)}`)
  check(RECALL.test(notes), 'lesson 1 notes mention what Mina talked about')
  await page.screenshot({ path: `${OUT}/p3-1-scorecard.png` })

  // ---- Lesson 2 ----
  const t2 = Date.now()
  await page.locator('[data-testid=new-lesson]').click()
  await until(page, async () => (await transcript(page)).length > 40 && (await phase(page)) !== 'starting')
  const greetMs = Date.now() - t2
  await page.waitForTimeout(2500)
  const greeting = (await transcript(page)).replace(/\s+/g, ' ')
  console.log(`      lesson 2 greeting (${greetMs} ms to first words): ${greeting.slice(0, 260)}`)
  check(RECALL.test(greeting), 'lesson 2 greeting brings up something from lesson 1')
  await page.screenshot({ path: `${OUT}/p3-2-recall.png` })
  await say('i have liked sharks for six years')

  const max = Math.max(...latencies)
  const avg = Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
  check(max <= 2500, `replies stay within about 2 s (avg ${avg} ms, max ${max} ms over ${latencies.length} replies)`)
  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`)
} finally {
  await browser.close()
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll Phase 3 checks passed')
process.exit(failed ? 1 : 0)
