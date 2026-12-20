// Deterministic lesson layout + race check (release pass, Dec 19). No AI calls: the teacher's reply stream and the
// lesson save are answered by a local stub in the browser (same wire format as the real callable), so every run sees
// the same greeting, the same correction and the same timing.
//  1. On every phone, tablet and laptop size the transcript keeps a readable height after a correction and a second
//     answer, the latest correction sits inside the visible transcript, Talk/Send/End fit on screen, the board stays
//     above the controls, and the lesson chooser's close button and every lesson card can be reached and tapped.
//  2. End during a slow reply: the scorecard stays, points don't change, phase stays "done", exactly one save with
//     the points shown (the late reply must not reopen the lesson).
//  3. A greeting that fails offers "Start again", which starts the same lesson once (no duplicate bubbles).
//  4. A reply stream that ends without its final result hands the turn back to the student instead of locking.
// Needs emulators + seed + dev server. Run: npx tsx scripts/lesson-layout-check.ts [screenshot dir]
import { mkdirSync } from 'node:fs'
import { chromium, type Browser, type Page, type Route } from 'playwright-core'
import { headless, chromeArgs } from './lib/launch'

const URL = (process.env.APP_URL ?? 'http://localhost:5173') + '/?e2e=1'
const OUT = process.argv[2] ?? 'screenshots/lesson-layout'
mkdirSync(OUT, { recursive: true })

let failed = 0
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
  if (!ok) failed++
}
const until = async (fn: () => Promise<boolean>, ms = 15000) => {
  const t0 = Date.now()
  while (!(await fn().catch(() => false)) && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 50))
  return fn().catch(() => false)
}

const DEMO = 'Last weekend I go to the park with my brother.'
const BETTER = 'Last weekend I went to the park with my brother.'
const WHY = 'Use the past tense "went" for something that already happened last weekend.'

interface Stub { delayMs: number; failGreeting: number; noResult: boolean; saves: { score: number; turns: number }[] }
const sse = (events: object[], result: object | null) =>
  events.map((m) => `data: ${JSON.stringify({ message: m })}\n\n`).join('') + (result ? `data: ${JSON.stringify({ result })}\n\n` : '')

async function stubTeacher(page: Page, stub: Stub) {
  let turn = 0
  await page.route('**/teacherTurn', async (route: Route) => {
    const body = JSON.parse(route.request().postData() ?? '{}') as { data?: { warm?: boolean; start?: boolean; text?: string } }
    const d = body.data ?? {}
    if (d.warm) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ result: { ok: true } }) })
    if (d.start) {
      if (stub.failGreeting > 0) {
        stub.failGreeting--
        return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { status: 'INTERNAL', message: 'stub failure' } }) })
      }
      turn = 0
      return route.fulfill({ status: 200, contentType: 'text/event-stream', body: sse([
        { type: 'say', text: "Hi Mina! I'm Ms. Kim, an AI teacher. Last time we practised the past tense." },
        { type: 'say', text: 'What did you do last weekend?' },
        { type: 'hints', items: ['I played soccer.', 'I visited my grandma.', 'I watched a movie.'] },
      ], { end: false, turn: 0, total: 6, ms: { first: 100, total: 200 } }) })
    }
    turn++
    if (stub.delayMs) {
      const ms = stub.delayMs
      stub.delayMs = 0
      await new Promise((r) => setTimeout(r, ms))
    }
    const fix = /\bgo to the park\b/i.test(d.text ?? '')
    const events = fix
      ? [{ type: 'fix', better: BETTER, why: WHY }, { type: 'say', text: `Good try! We say: "${BETTER}"` }, { type: 'say', text: 'What did you and your brother do at the park?' }]
      : [{ type: 'ok' }, { type: 'say', text: 'Great sentence! That is exactly right.' }, { type: 'say', text: 'Who else was there with you?' }]
    try {
      await route.fulfill({ status: 200, contentType: 'text/event-stream', body: sse(events, stub.noResult ? null : { end: false, turn, total: 6, ms: { first: 100, total: 200 } }) })
    } catch { /* the page aborted the request (End or leave): expected */ }
  })
  await page.route('**/finishLesson', async (route: Route) => {
    const body = JSON.parse(route.request().postData() ?? '{}') as { data?: { score: number; turns: unknown[] } }
    stub.saves.push({ score: body.data?.score ?? -1, turns: body.data?.turns?.length ?? 0 })
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ result: {
      lessonId: 'stub', placement: null, habit: null,
      notes: { summary: 'Talked about last weekend.', improved: 'Used "went".', needsWork: 'Past tense of go.', nextGoal: 'Use past tense verbs.', newPhrase: 'went to the park' },
    } }) })
  })
}


/** A stand-in for the browser's speech recogniser, behaving like Chrome: words arrive late (the end of a sentence
 *  only after release), a run can end on its own mid-hold, and (mode=android) finals arrive as the whole sentence so far. */
const FAKE_STT = (mode: string) => {
  type Ev = { resultIndex: number; results: { isFinal: boolean; 0: { transcript: string }; length: number }[] }
  let runs = 0
  class FakeRec {
    lang = ''; continuous = false; interimResults = false
    onresult: ((e: Ev) => void) | null = null; onerror: ((e: { error: string }) => void) | null = null; onend: (() => void) | null = null
    private res: Ev['results'] = []; private timers: number[] = []; private run = 0; private closed = false
    private emit(final: boolean, t: string) {
      if (this.closed) return
      const last = this.res[this.res.length - 1]
      if (last && !last.isFinal) this.res.pop()
      this.res.push({ isFinal: final, 0: { transcript: t }, length: 1 })
      this.onresult?.({ resultIndex: Math.max(0, this.res.length - 1), results: this.res })
    }
    private end() { if (this.closed) return; this.closed = true; this.timers.forEach(clearTimeout); setTimeout(() => this.onend?.(), 30) }
    start() {
      this.run = ++runs
      ;(window as unknown as { __sttRuns: number }).__sttRuns = runs
      const at = (ms: number, f: () => void) => this.timers.push(window.setTimeout(f, ms))
      if (mode === 'silent') {
        // hears nothing at all
      } else if (mode === 'android') {
        at(100, () => this.emit(false, 'Last weekend'))
        at(250, () => this.emit(true, 'Last weekend I went'))
        at(400, () => this.emit(true, 'Last weekend I went to the park'))
      } else if (this.run % 2 === 1) {
        at(100, () => this.emit(false, 'Last weekend I'))
        at(300, () => this.emit(true, 'Last weekend I go to the park'))
        if (mode === 'restart') at(500, () => this.end()) // a pause: Chrome ends the run while Talk is still held
      } else {
        at(150, () => this.emit(true, 'and we played soccer'))
      }
    }
    // Releasing: the last words still arrive (about half a second later), then the run ends.
    stop() { setTimeout(() => { if (mode === 'basic') this.emit(true, 'with my brother'); this.end() }, 450) }
    abort() { this.end() }
  }
  ;(window as unknown as Record<string, unknown>).webkitSpeechRecognition = FakeRec
  ;(window as unknown as Record<string, unknown>).SpeechRecognition = FakeRec
}

const newStub = (): Stub => ({ delayMs: 0, failGreeting: 0, noResult: false, saves: [] })
const phase = (p: Page) => p.getAttribute('[data-testid=lesson-phase]', 'data-phase').catch(() => null)

async function toTeacher(browser: Browser, w: number, h: number, stub: Stub, touch = false, stt?: string) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch && w < 900 })
  await ctx.addInitScript('window.__name = (f) => f') // tsx/esbuild names helpers inside evaluate callbacks
  if (stt) await ctx.addInitScript(FAKE_STT, stt) // (after the shim above: the fake uses it)
  const page = await ctx.newPage()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await stubTeacher(page, stub)
  await page.goto(URL)
  await page.getByRole('button', { name: 'Demo Student' }).first().click()
  await page.waitForFunction(() => (window as unknown as { __academy?: unknown }).__academy, null, { timeout: 40000 })
  await page.waitForTimeout(500)
  await page.keyboard.down('w')
  await until(async () => (await page.locator('[data-testid=start-lesson]').count()) > 0, 40000)
  await page.keyboard.up('w')
  await page.waitForTimeout(600)
  return { page, errors }
}

/** The element's box is fully in the viewport and a tap at its centre lands on it. */
async function tappable(page: Page, sel: string): Promise<{ ok: boolean; box: string }> {
  return page.locator(sel).first().evaluate((el) => {
    const r = el.getBoundingClientRect()
    const inView = r.width > 0 && r.height > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return { ok: inView && !!hit && (hit === el || el.contains(hit)), box: `${Math.round(r.left)},${Math.round(r.top)}–${Math.round(r.right)},${Math.round(r.bottom)}` }
  })
}

const browser = await chromium.launch({ channel: 'chrome', headless, args: chromeArgs })
try {
  // ---------- 1: layout at every size ----------
  const SIZES = process.env.TALK_ONLY ? [] : [[320, 568], [375, 667], [390, 844], [414, 896], [540, 600], [667, 320], [844, 390], [768, 1024], [1024, 720], [1366, 768]] as const
  for (const [w, h] of SIZES) {
    const stub = newStub()
    const { page, errors } = await toTeacher(browser, w, h, stub, w < 900)
    const tag = `${w}×${h}`
    await page.locator('[data-testid=start-lesson]').click()
    await page.locator('[data-testid=lesson-chooser]').waitFor({ timeout: 5000 })
    const close = await tappable(page, '[data-testid=chooser-close]')
    check(close.ok, `${tag}: the lesson chooser's close button is on screen and tappable (${close.box})`)
    const cards = await page.locator('[data-testid^=lt-]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!))
    let reachable = 0
    for (const c of cards) {
      await page.locator(`[data-testid=${c}]`).scrollIntoViewIfNeeded()
      if ((await tappable(page, `[data-testid=${c}]`)).ok) reachable++
    }
    check(cards.length > 0 && reachable === cards.length, `${tag}: every lesson choice can be scrolled to and tapped (${reachable}/${cards.length})`)
    await page.screenshot({ path: `${OUT}/${w}x${h}-chooser.png` })
    if (close.ok) await page.locator('[data-testid=chooser-close]').click()
    else await page.keyboard.press('Escape') // keep measuring the rest even when the close button is out of reach
    check(await until(async () => (await page.locator('[data-testid=lesson-chooser]').count()) === 0, 3000), `${tag}: the chooser closes`)
    await page.locator('[data-testid=start-lesson]').click()
    await page.locator('[data-testid=lt-unit], [data-testid=lt-placement]').first().click()
    await until(async () => ((await page.locator('[data-testid=transcript]').textContent()) ?? '').includes('last weekend?'), 15000)
    await until(async () => (await page.locator('[data-testid=send]').count()) > 0)
    await page.locator('[data-testid=type-box]').fill(DEMO)
    await page.locator('[data-testid=send]').click()
    await until(async () => (await page.locator('[data-testid=correction]').count()) > 0, 10000)
    await until(async () => (await page.locator('[data-testid=type-box]').isEnabled()) && (await phase(page)) !== 'thinking', 10000)
    await page.locator('[data-testid=type-box]').fill('I went to the park and we played soccer.')
    await page.locator('[data-testid=send]').click()
    await until(async () => ((await page.locator('[data-testid=transcript]').textContent()) ?? '').includes('Who else was there'), 10000)
    await page.waitForTimeout(400)
    const m = await page.evaluate(() => {
      const box = (sel: string) => {
        const el = document.querySelector(sel)
        const r = el?.getBoundingClientRect()
        return r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom, height: r.height } : null
      }
      const tr = document.querySelector('[data-testid=transcript]') as HTMLElement
      const lh = parseFloat(getComputedStyle(tr).lineHeight) || 20
      // The student scrolls to the latest correction: is it fully inside the transcript's visible area?
      const corr = [...document.querySelectorAll('[data-testid=correction]')].at(-1) as HTMLElement | undefined
      corr?.scrollIntoView({ block: 'nearest' })
      const t = tr.getBoundingClientRect()
      const c = corr?.getBoundingClientRect()
      const contained = !!c && c.top >= t.top - 1 && c.bottom <= t.bottom + 1 && c.left >= t.left - 1 && c.right <= t.right + 1
      // Scrolled to the bottom, the latest teacher line is visible.
      tr.scrollTop = tr.scrollHeight
      return {
        transcript: box('[data-testid=transcript]'), lines: t.height / lh, scrollable: tr.scrollHeight > tr.clientHeight,
        contained, correctionTaller: !!c && c.height > t.height,
        board: box('[data-testid=lesson-board]'), controls: box('[data-testid=lesson-controls]'),
        talk: box('[data-testid=talk-btn]'), send: box('[data-testid=send]'), end: box('[data-testid=end-lesson]'),
        vw: innerWidth, vh: innerHeight,
      }
    })
    const inView = (b: { left: number; top: number; right: number; bottom: number } | null) => !!b && b.left >= 0 && b.top >= 0 && b.right <= m.vw + 0.5 && b.bottom <= m.vh + 0.5
    check(!!m.transcript && m.transcript.height >= 56 && m.lines >= 2.5, `${tag}: the transcript stays readable after a correction and a second answer (${Math.round(m.transcript?.height ?? 0)} px ≈ ${m.lines.toFixed(1)} lines)`)
    check(m.contained || m.correctionTaller, `${tag}: the latest correction sits inside the visible transcript (no spill over the floor or controls)`)
    check(inView(m.talk) && inView(m.send) && inView(m.end), `${tag}: Talk, Send and End are fully on screen (send ${m.send ? `${Math.round(m.send.left)}–${Math.round(m.send.right)}` : 'missing'} of ${m.vw})`)
    check(!!m.board && !!m.controls && m.board.bottom <= m.controls.top + 1, `${tag}: the board sits above the controls (board bottom ${Math.round(m.board?.bottom ?? 0)}, controls top ${Math.round(m.controls?.top ?? 0)})`)
    check(inView(m.board), `${tag}: the board is fully on screen`)
    await page.screenshot({ path: `${OUT}/${w}x${h}-after-two-answers.png` })
    check(errors.length === 0, `${tag}: no page errors${errors.length ? ': ' + errors.slice(0, 2).join(' | ') : ''}`)
    await page.context().close()
  }

  // ---------- 2: End during a slow reply ----------
  if (!process.env.TALK_ONLY) {
    const stub = newStub()
    const { page } = await toTeacher(browser, 1280, 720, stub)
    await page.locator('[data-testid=start-lesson]').click()
    await page.locator('[data-testid=lt-unit], [data-testid=lt-placement]').first().click()
    await until(async () => ((await page.locator('[data-testid=transcript]').textContent()) ?? '').includes('last weekend?'))
    await until(async () => (await phase(page)) !== 'starting')
    await page.locator('[data-testid=type-box]').fill(DEMO)
    await page.locator('[data-testid=send]').click()
    await until(async () => (await page.locator('[data-testid=correction]').count()) > 0)
    await until(async () => (await page.locator('[data-testid=type-box]').isEnabled()) && (await phase(page)) !== 'thinking')
    stub.delayMs = 6500
    await page.locator('[data-testid=type-box]').fill('I went to the park and we played soccer.')
    await page.locator('[data-testid=send]').click()
    await page.waitForTimeout(300)
    await page.locator('[data-testid=end-lesson]').click()
    await page.locator('[data-testid=end-lesson]').click({ timeout: 500 }).catch(() => undefined) // a double End
    await page.locator('[data-testid=scorecard]').waitFor({ timeout: 3000 })
    const scoreAtEnd = await page.locator('[data-testid=score]').textContent()
    await page.waitForTimeout(8000) // the delayed reply arrives meanwhile
    check((await page.locator('[data-testid=scorecard]').count()) === 1, 'End during a slow reply: the scorecard stays after the late reply arrives')
    check((await phase(page).catch(() => null)) === null || (await phase(page)) === 'done', `the lesson stays finished (phase ${await phase(page)})`)
    check((await page.locator('[data-testid=score]').textContent()) === scoreAtEnd, `points don't change after End (${scoreAtEnd})`)
    check(stub.saves.length === 1 && `${stub.saves[0].score}` === (scoreAtEnd ?? '').replace(/\D+/g, ''), `exactly one save, with the points shown (saves: ${JSON.stringify(stub.saves)})`)
    await page.screenshot({ path: `${OUT}/race-end-during-reply.png` })
    await page.context().close()
  }

  // ---------- 3: a failed greeting offers "Start again" ----------
  if (!process.env.TALK_ONLY) {
    const stub = newStub()
    stub.failGreeting = 1
    const { page } = await toTeacher(browser, 1280, 720, stub)
    await page.locator('[data-testid=start-lesson]').click()
    await page.locator('[data-testid=lt-unit], [data-testid=lt-placement]').first().click()
    check(await until(async () => (await page.locator('[data-testid=retry-start]').count()) > 0, 10000), 'a failed greeting shows an error and "Start again"')
    const emptyBubbles = await page.locator('[data-testid=transcript] .animate-pulse').count()
    check(emptyBubbles === 0, `no empty "…" bubble is left behind (${emptyBubbles})`)
    await page.locator('[data-testid=retry-start]').click()
    check(await until(async () => ((await page.locator('[data-testid=transcript]').textContent()) ?? '').includes('last weekend?'), 10000), '"Start again" starts the same lesson')
    const greetings = ((await page.locator('[data-testid=transcript]').textContent()) ?? '').split("I'm Ms. Kim").length - 1
    check(greetings === 1, `the greeting appears once (${greetings})`)
    await page.context().close()
  }

  // ---------- 4: a reply without its final result never locks the lesson ----------
  if (!process.env.TALK_ONLY) {
    const stub = newStub()
    const { page } = await toTeacher(browser, 1280, 720, stub)
    await page.locator('[data-testid=start-lesson]').click()
    await page.locator('[data-testid=lt-unit], [data-testid=lt-placement]').first().click()
    await until(async () => ((await page.locator('[data-testid=transcript]').textContent()) ?? '').includes('last weekend?'))
    await until(async () => (await phase(page)) !== 'starting')
    stub.noResult = true
    await page.locator('[data-testid=type-box]').fill('I played soccer with my friends.')
    await page.locator('[data-testid=send]').click()
    check(await until(async () => (await phase(page)) === 'listening' && (await page.locator('[data-testid=type-box]').isEnabled()), 25000), `a reply that never sends its final result hands the turn back (phase ${await phase(page)})`)
    await page.context().close()
  }
  // ---------- 5: hold Talk and speak (fake recogniser: late words, a pause mid-hold, Android duplicates) ----------
  for (const [mode, want, label] of [
    ['basic', 'Last weekend I go to the park with my brother', 'the words spoken just before letting go are kept'],
    ['restart', 'Last weekend I go to the park and we played soccer', 'a pause mid-hold doesn\'t stop listening (the run restarts)'],
    ['android', 'Last weekend I went to the park', 'Android-style repeated finals are not doubled'],
  ] as const) {
    const stub = newStub()
    const { page } = await toTeacher(browser, 1280, 720, stub, false, mode)
    await page.locator('[data-testid=start-lesson]').click()
    await page.locator('[data-testid=lt-unit], [data-testid=lt-placement]').first().click()
    await until(async () => ((await page.locator('[data-testid=transcript]').textContent()) ?? '').includes('last weekend?'))
    await until(async () => (await phase(page)) !== 'starting')
    const btn = await page.locator('[data-testid=talk-btn]').boundingBox()
    await page.mouse.move(btn!.x + btn!.width / 2, btn!.y + btn!.height / 2)
    await page.mouse.down()
    // Slide off the button while holding (a finger drifting): the hold must continue.
    await page.waitForTimeout(300)
    await page.mouse.move(btn!.x + btn!.width / 2, btn!.y - 60)
    await page.waitForTimeout(mode === 'restart' ? 900 : 500)
    await page.mouse.up()
    const sent = await until(async () => (await page.locator('[data-testid=transcript] .text-sky-200').count()) > 0, 5000)
    // The student's own words only (not the "You:" label or the correction card under them).
    const said = sent ? await page.locator('[data-testid=transcript] .text-sky-200').first().evaluate((el) =>
      [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent).join('').trim()) : ''
    if (!said) console.log('      transcript:', ((await page.locator('[data-testid=transcript]').textContent()) ?? '').slice(0, 300), '| phase', await phase(page), '| runs', await page.evaluate(() => (window as unknown as { __sttRuns?: number }).__sttRuns), '| talk disabled', await page.locator('[data-testid=talk-btn]').isDisabled())
    check(said.startsWith(want) && !said.slice(want.length).trim(), `talk (${mode}): ${label} ("${said}")`)
    await page.context().close()
  }
  // ---------- 6: a hold where nothing is heard says so (instead of silently doing nothing) ----------
  {
    const stub = newStub()
    const { page } = await toTeacher(browser, 1280, 720, stub, false, 'silent')
    await page.locator('[data-testid=start-lesson]').click()
    await page.locator('[data-testid=lt-unit], [data-testid=lt-placement]').first().click()
    await until(async () => ((await page.locator('[data-testid=transcript]').textContent()) ?? '').includes('last weekend?'))
    await until(async () => (await phase(page)) !== 'starting')
    const btn = await page.locator('[data-testid=talk-btn]').boundingBox()
    await page.mouse.move(btn!.x + btn!.width / 2, btn!.y + btn!.height / 2)
    await page.mouse.down()
    await page.waitForTimeout(1400)
    await page.mouse.up()
    const hint = await until(async () => /didn't catch that/i.test((await page.locator('[data-testid=lesson-error]').textContent().catch(() => '')) ?? ''), 5000)
    check(hint && (await page.locator('[data-testid=transcript] > div.text-sky-200').count()) === 0, 'talk (silent): nothing heard shows "I didn\'t catch that…" with how to retry or type, and sends nothing')
    await page.context().close()
  }
} finally {
  await browser.close()
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll lesson layout checks passed')
process.exit(failed ? 1 : 0)
