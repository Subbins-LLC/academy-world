// Phase 2 browser check: walk to Ms. Kim, start a lesson, say a sentence (typed: headless Chrome has no microphone),
// and check that the teacher answers quickly with the transcript and a correction on the board.
// Needs: npm run emulators, npm run seed, npm run dev. Then: npm run check:lesson [screenshot dir]
import { mkdirSync } from 'node:fs'
import { chromium, type Page } from 'playwright-core'
import { resetCurrentUnits } from './lib/resetUnits'

const URL = (process.env.APP_URL ?? 'http://localhost:5173') + '/?e2e=1'
const OUT = process.argv[2] ?? 'screenshots'
const SENTENCE = process.env.SENTENCE ?? 'i play soccer since two years'
mkdirSync(OUT, { recursive: true })

let failed = 0
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
  if (!ok) failed++
}
const until = async (p: Page, fn: () => Promise<boolean>, ms = 15000) => {
  const t0 = Date.now()
  while (!(await fn()) && Date.now() - t0 < ms) await p.waitForTimeout(50)
  return fn()
}
const phase = (p: Page) => p.getAttribute('[data-testid=lesson-phase]', 'data-phase').catch(() => null)

await resetCurrentUnits() // start from the seeded current units, whatever ran before
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'],
})
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const errors: string[] = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => m.type() === 'error' && !m.text().includes('404') && errors.push(m.text()))

try {
  await page.goto(URL)
  await page.getByRole('button', { name: 'Demo Student' }).click()
  await page.locator('[data-testid=room]').waitFor({ timeout: 15000 })
  await page.waitForFunction(() => (window as unknown as { __academy?: unknown }).__academy, null, { timeout: 40000 })
  await page.waitForTimeout(500)

  // Walk north into the classroom and up to the teacher's desk
  await page.keyboard.down('w')
  await until(page, async () => (await page.locator('[data-testid=start-lesson]').count()) > 0, 40000)
  await page.waitForTimeout(500)
  await page.keyboard.up('w')
  await page.waitForTimeout(1200)
  check(await page.locator('[data-testid=start-lesson]').isVisible(), 'walking up to Ms. Kim shows "Talk to Ms. Kim"')
  await page.screenshot({ path: `${OUT}/p2-1-approach.png` })

  // Start: camera moves in, teacher greets
  const tStart = Date.now()
  await page.locator('[data-testid=start-lesson]').click()
  await page.locator('[data-testid=lt-unit], [data-testid=lt-placement]').first().click() // lesson chooser (Phase 11)
  check(await until(page, async () => (await page.locator('[data-testid=transcript] div').first().textContent())?.includes('Ms. Kim:') === true &&
    (await page.locator('[data-testid=transcript]').textContent())!.length > 30), 'teacher greets the student')
  const greetMs = Date.now() - tStart
  await page.waitForTimeout(1500)
  const greeting = (await page.locator('[data-testid=transcript]').textContent()) ?? ''
  console.log(`      greeting (${greetMs} ms): ${greeting.slice(0, 220)}`)
  check(/Mina/.test(greeting), 'greeting uses the student\'s name')
  check(/AI teacher/i.test(greeting), 'first lesson includes the "AI teacher" intro')
  await page.screenshot({ path: `${OUT}/p2-2-closeup-greeting.png` })

  // Wait for the teacher to finish talking (or a few seconds in headless with no voices)
  await until(page, async () => (await phase(page)) === 'listening', 20000)
  check((await page.locator('[data-testid=remembers]').count()) > 0, '"What Ms. Kim remembers" is on the board')
  check((await page.locator('[data-testid=say-slower]').count()) > 0, '"Say it slower" is offered')
  await page.locator('[data-testid=say-slower]').click()
  await page.waitForTimeout(700)

  // Student sentence with a mistake
  await page.locator('[data-testid=type-box]').fill(SENTENCE)
  const t0 = Date.now()
  await page.keyboard.press('Enter')
  check((await page.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? '')) !== 'type-box', 'the answer box lets go after sending, so holding Space talks again')
  check(await until(page, async () => (await page.locator('[data-testid=latency]').count()) > 0 && (await phase(page)) !== 'thinking', 10000), 'teacher starts answering')
  const firstMs = Date.now() - t0
  const shown = await page.locator('[data-testid=latency]').textContent()
  check(firstMs < 2500, `teacher's voice starts within about 2 s (measured ${firstMs} ms in the page; on-screen chip says "${shown?.trim()}")`)
  check(await until(page, async () => (await page.locator('[data-testid=correction]').count()) > 0, 8000), 'a correction appears on the board')
  await page.waitForTimeout(2500)
  const board = (await page.locator('[data-testid=transcript]').textContent()) ?? ''
  check(board.includes(SENTENCE), "the student's sentence is on the transcript")
  console.log(`      correction: ${(await page.locator('[data-testid=correction]').first().textContent())?.trim()}`)
  console.log(`      score: ${(await page.locator('[data-testid=score]').textContent())?.trim()}`)
  check((await page.locator('[data-testid=hint]').count()) >= 2, 'one-click sample replies are offered')
  await page.screenshot({ path: `${OUT}/p2-3-correction.png` })

  // One-click sample reply works too
  await until(page, async () => (await phase(page)) === 'listening', 20000)
  const hint = await page.locator('[data-testid=hint]').first().textContent()
  await page.locator('[data-testid=hint]').first().click()
  check(await until(page, async () => ((await page.locator('[data-testid=transcript]').textContent()) ?? '').includes(hint ?? '###'), 5000), `sample reply sends: "${hint}"`)
  await until(page, async () => (await phase(page)) === 'listening', 20000)
  await page.screenshot({ path: `${OUT}/p2-4-after-hint.png` })

  // Hold Space on a browser without speech recognition (e.g. Firefox): the lesson says so plainly instead of
  // ignoring the key, the Talk button is off, and Space never scrolls the page or throws.
  // This part runs in its own fresh browser process: a second page in the same process competes with the first
  // page's software-rendered 3D scene as it shuts down, which is what once made the guide take over 40 s to load.
  {
    await page.close()
    await browser.close()
    const b2 = await chromium.launch({
      channel: 'chrome',
      headless: true,
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'],
    })
    const ctx = await b2.newContext({ viewport: { width: 1280, height: 720 } })
    const p = await ctx.newPage()
    const noVoiceErrs: string[] = []
    p.on('pageerror', (e) => noVoiceErrs.push(e.message))
    await p.addInitScript(() => {
      for (const k of ['SpeechRecognition', 'webkitSpeechRecognition']) {
        try { Object.defineProperty(window, k, { value: undefined, configurable: true }) } catch { /* ignore */ }
      }
    })
    await p.goto(URL)
    await p.getByRole('button', { name: 'Demo Student' }).click()
    // Wait until the app has finished signing in (the loading text is gone) before looking for the campus guide.
    await p.waitForFunction(() => !document.body.innerText.trim().startsWith('Loading'), null, { timeout: 30000 }).catch(() => undefined)
    await p.locator('[data-testid=guide]').waitFor({ timeout: 60000 })
    await p.locator('[data-testid=go-teacher]').click()
    await p.locator('[data-testid=start-lesson]').waitFor({ timeout: 40000 })
    await p.locator('[data-testid=start-lesson]').click()
    await p.locator('[data-testid=lt-unit]').click()
    await until(p, async () => (await phase(p)) === 'listening', 30000)
    const label = (await p.locator('[data-testid=lesson-phase]').textContent())?.trim()
    check(label === 'Your turn: type your answer', `no voice input: the phase says what to do ("${label}")`)
    check((await p.locator('[data-testid=no-voice-hint]').count()) > 0, 'no voice input: a visible hint says so (not only a tooltip)')
    check(await p.locator('[data-testid=talk-btn]').isDisabled(), 'no voice input: the Talk button is off')
    const before = await p.evaluate(() => window.scrollY)
    await p.keyboard.down('Space')
    await p.waitForTimeout(250)
    await p.keyboard.up('Space')
    const after = await p.evaluate(() => window.scrollY)
    check(before === after && noVoiceErrs.length === 0, 'no voice input: holding Space does nothing harmful (no scroll, no errors)')
    await b2.close()
    check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`)
    console.log(failed ? `\n${failed} check(s) failed` : '\nAll Phase 2 browser checks passed')
    process.exit(failed ? 1 : 0)
  }

} finally {
  await browser.close().catch(() => undefined)
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll Phase 2 browser checks passed')
process.exit(failed ? 1 : 0)
