// Judge-path robustness check (Dec 19 live bugs):
//  1. The lesson never locks on the voice: with audio that never starts or ends (simulated by stubbing the browser's
//     audio and speech), the student can still answer and the lesson goes on: greeting, answer, correction, second answer.
//  2. Reply time: the greeting and each reply's first text arrive within a few seconds (reported in ms).
//  3. The greeting never reads lesson-note templates aloud ('"I'm into…"').
//  4. In narrow windows (about 540 px wide) the lesson board never covers Ms. Kim's face.
// Needs emulators + seed + dev server, or APP_URL for the live site (plus APPCHECK_DEBUG_TOKEN or HEADED=1).
// Run: npx tsx scripts/lesson-robust-check.ts [screenshot dir]
import { mkdirSync } from 'node:fs'
import { chromium, type Browser, type Page } from 'playwright-core'
import { headless, chromeArgs, withDebugToken } from './lib/launch'

const URL = (process.env.APP_URL ?? 'http://localhost:5173') + '/?e2e=1'
const OUT = process.argv[2] ?? 'screenshots/robust'
mkdirSync(OUT, { recursive: true })

let failed = 0
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
  if (!ok) failed++
}
const until = async (p: Page, fn: () => Promise<boolean>, ms = 15000) => {
  const t0 = Date.now()
  while (!(await fn().catch(() => false)) && Date.now() - t0 < ms) await p.waitForTimeout(50)
  return fn().catch(() => false)
}
const phase = (p: Page) => p.getAttribute('[data-testid=lesson-phase]', 'data-phase').catch(() => null)
const transcript = async (p: Page) => (await p.locator('[data-testid=transcript]').textContent().catch(() => '')) ?? ''
const teacherLines = async (p: Page) => (await transcript(p)).split(/(?=Ms\. Kim:)|(?=Mina:)/).filter((x) => x.startsWith('Ms. Kim:'))

/** The browser's voice never starts or ends: Web Audio sources never play, speech synthesis never speaks. */
const STUCK_AUDIO = () => {
  AudioBufferSourceNode.prototype.start = function () { /* never plays, never ends */ }
  AudioBufferSourceNode.prototype.stop = function () { /* nothing was started */ }
  if ('speechSynthesis' in window) window.speechSynthesis.speak = () => undefined
  HTMLMediaElement.prototype.play = () => new Promise<void>(() => undefined)
}

async function openLesson(browser: Browser, width: number, height: number, stuck: boolean): Promise<{ page: Page; greetMs: number }> {
  const ctx = await browser.newContext({ viewport: { width, height } })
  if (stuck) await ctx.addInitScript(STUCK_AUDIO)
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(URL)
  await page.getByRole('button', { name: 'Demo Student' }).first().click()
  await page.waitForFunction(() => (window as unknown as { __academy?: unknown }).__academy, null, { timeout: 40000 })
  await page.waitForTimeout(500)
  await page.keyboard.down('w')
  await until(page, async () => (await page.locator('[data-testid=start-lesson]').count()) > 0, 40000)
  await page.keyboard.up('w')
  await page.waitForTimeout(800)
  const t0 = Date.now()
  await page.locator('[data-testid=start-lesson]').click()
  await page.locator('[data-testid=lt-unit], [data-testid=lt-placement]').first().click()
  await until(page, async () => (await teacherLines(page)).some((l) => l.length > 20), 30000)
  return { page, greetMs: Date.now() - t0 }
}

/** Type an answer and wait for the teacher's next reply text; returns ms to the first reply text. */
async function answer(page: Page, text: string): Promise<number> {
  const before = (await teacherLines(page)).length
  await page.locator('[data-testid=type-box]').fill(text)
  const t0 = Date.now()
  await page.locator('[data-testid=send]').click()
  await until(page, async () => (await teacherLines(page)).length > before && ((await teacherLines(page)).at(-1)?.length ?? 0) > 12, 30000)
  return Date.now() - t0
}

const errors: string[] = []
const browser = withDebugToken(await chromium.launch({ channel: 'chrome', headless, args: chromeArgs }))
try {
  // ---------- 1 + 2 + 3: stuck voice, full typed lesson ----------
  const { page, greetMs } = await openLesson(browser, 1280, 720, true)
  const greeting = (await teacherLines(page))[0] ?? ''
  console.log(`      greeting (${greetMs} ms from "Talk to Ms. Kim" to text): ${greeting.slice(0, 200)}`)
  check(greeting.length > 20, 'the greeting arrives even though the voice never plays')
  check(!/["“][^"”]{0,60}?(?:…|\.\.\.)\s*\??["”]/.test(greeting), 'the greeting reads no lesson-note template (no quoted "…" phrase stem)')
  // Send works as soon as the text is complete, even while the (stuck) voice is "talking".
  await page.locator('[data-testid=type-box]').fill('Last weekend I go to the park with my brother.')
  check(await until(page, async () => page.locator('[data-testid=send]').isEnabled(), 6000), `Send is enabled while the voice is still "talking" (phase: ${await phase(page)})`)
  check(await until(page, async () => (await phase(page)) === 'listening', 20000), `with a stuck voice the turn is handed to the student within seconds (phase: ${await phase(page)})`)
  await page.screenshot({ path: `${OUT}/r1-stuck-voice-unlocked.png` })
  const first = await answer(page, 'Last weekend I go to the park with my brother.')
  check(first > 0 && (await page.locator('[data-testid=correction]').count()) > 0, `answer 1 gets a reply and a correction on the board (${first} ms to the reply text)`)
  check(await until(page, async () => (await page.locator('[data-testid=type-box]').isEnabled()) && (await phase(page)) !== 'thinking', 20000), 'after the reply the student can answer again')
  const second = await answer(page, 'I went to the park and we played soccer.')
  check(second > 0, `answer 2 gets a reply (${second} ms to the reply text)`)
  check(await until(page, async () => ['listening', 'speaking', 'done'].includes(String(await phase(page))), 20000), `the lesson is not locked after the second answer (phase: ${await phase(page)})`)
  console.log(`      reply times: greeting ${greetMs} ms, answer 1 ${first} ms, answer 2 ${second} ms`)
  check(first < 8000 && second < 8000, 'each reply\'s text arrives within 8 s (local emulator; see the live run for production times)')
  await page.screenshot({ path: `${OUT}/r2-two-answers.png` })
  await page.context().close()

  // ---------- 4: narrow windows keep her face visible ----------
  for (const [w, h] of [[540, 960], [540, 720], [540, 600], [390, 844], [1280, 720]] as const) {
    const { page: p } = await openLesson(browser, w, h, false)
    await p.waitForTimeout(2500) // the camera glides into the close-up
    const face = await p.evaluate(() => (window as unknown as { __academy: { face: () => { x: number; y: number; inFront: boolean } } }).__academy.face())
    const boards = await p.locator('[data-testid=transcript]').evaluate((el) => {
      let n: HTMLElement | null = el as HTMLElement
      while (n && !n.className.includes('border-amber-800')) n = n.parentElement
      const r = (n ?? (el as HTMLElement)).getBoundingClientRect()
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
    })
    const controls = await p.locator('[data-testid=type-box]').boundingBox()
    // The corner badges (where she is, her name, the phase and speed chips) must not sit on her face either.
    const badges = await p.evaluate(() => ['room', 'teacher-name', 'lesson-phase', 'latency'].flatMap((id) => {
      const el = document.querySelector(`[data-testid=${id}]`)
      const box = id === 'teacher-name' ? el?.parentElement : el
      const r = box?.getBoundingClientRect()
      return r ? [{ id, left: r.left, top: r.top, right: r.right, bottom: r.bottom }] : []
    }))
    const underBadge = badges.filter((b) => face.x >= b.left - 25 && face.x <= b.right + 25 && face.y >= b.top - 25 && face.y <= b.bottom + 25).map((b) => b.id)
    const inside = (b: { left: number; top: number; right: number; bottom: number }) => face.x >= b.left - 10 && face.x <= b.right + 10 && face.y >= b.top - 30 && face.y <= b.bottom + 10
    const onScreen = face.inFront && face.x > 0 && face.x < w && face.y > 40 && face.y < h
    const covered = inside(boards) || (!!controls && face.y >= controls.y - 30) || underBadge.length > 0
    check(onScreen && !covered, `${w}×${h}: Ms. Kim's face (${Math.round(face.x)}, ${Math.round(face.y)}) is on screen, not under the board (top ${Math.round(boards.top)}) or a badge${underBadge.length ? ` (under: ${underBadge.join(', ')})` : ''}`)
    await p.screenshot({ path: `${OUT}/r3-face-${w}x${h}.png` })
    await p.context().close()
  }

  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`)
} finally {
  await browser.close()
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll lesson robustness checks passed')
process.exit(failed ? 1 : 0)
