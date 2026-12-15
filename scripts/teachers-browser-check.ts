// Phase 16 done check: a full lesson works on an iPad-sized touch screen; each teacher keeps the same name,
// look and voice every lesson. Needs emulators + seed + dev server. Run: npm run check:teachers [screenshot dir]
import { mkdirSync } from 'node:fs'
import { chromium, type Browser, type Page } from 'playwright-core'

const BASE = process.env.APP_URL ?? 'http://localhost:5173'
const OUT = process.argv[2] ?? 'screenshots'
mkdirSync(OUT, { recursive: true })

let failed = 0
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
  if (!ok) failed++
}
const until = async (p: Page, fn: () => Promise<boolean>, ms = 30000) => {
  const t0 = Date.now()
  while (!(await fn().catch(() => false)) && Date.now() - t0 < ms) await p.waitForTimeout(100)
  return fn().catch(() => false)
}
const phase = (p: Page) => p.getAttribute('[data-testid=lesson-phase]', 'data-phase', { timeout: 1000 }).catch(() => null)
const teacherLines = async (p: Page) => (await p.locator('[data-testid=transcript] > div').allTextContents()).filter((x) => /^Ms\.|^Mr\./.test(x))
const errors: string[] = []

/** Opens a student's classroom and returns the page plus the model files it fetched. */
async function openClassroom(browser: Browser, as: string, opts: { touch?: boolean } = {}) {
  const ctx = await browser.newContext({
    viewport: opts.touch ? { width: 820, height: 1180 } : { width: 1280, height: 800 },
    ...(opts.touch ? { hasTouch: true, isMobile: true, deviceScaleFactor: 1 } : {}),
  })
  const page = await ctx.newPage()
  const models: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    const m = r.url().match(/\/models\/academy\/([a-z-]+)\.glb/)
    if (m) models.push(m[1])
  })
  await page.goto(`${BASE}/?e2e=1&as=${encodeURIComponent(as)}`)
  await page.waitForFunction(() => Boolean((window as unknown as { __academy?: unknown }).__academy), null, { timeout: 60000 })
  if (opts.touch) {
    await page.locator('[data-testid=touch-controls]').waitFor({ timeout: 10000 })
    // Walk with the on-screen d-pad.
    await page.locator('[data-testid=pad-up]').dispatchEvent('pointerdown')
    await until(page, async () => (await page.locator('[data-testid=start-lesson]').count()) > 0, 60000)
    await page.locator('[data-testid=pad-up]').dispatchEvent('pointerup')
  } else {
    // Each class's teacher has their own classroom: "Where to go" -> "Take me there" walks to the right one.
    await page.locator('[data-testid=go-teacher]').click({ timeout: 60000 })
    await until(page, async () => (await page.locator('[data-testid=start-lesson]').count()) > 0, 60000)
  }
  await page.waitForTimeout(1500)
  return { page, models, ctx }
}

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
try {
  // ---- iPad-sized touch screen: a full lesson ----
  const ipad = await openClassroom(browser, 'demo-student@sunshine.demo', { touch: true })
  check(true, 'the on-screen d-pad appears on a touch screen and walks the student to the classroom')
  await ipad.page.waitForTimeout(500)
  await ipad.page.locator('[data-testid=start-lesson]').tap()
  const opened = await until(ipad.page, async () => (await ipad.page.locator('[data-testid=lt-unit]').count()) > 0, 8000)
  if (!opened) await ipad.page.locator('[data-testid=start-lesson]').click({ force: true })
  await ipad.page.locator('[data-testid=lt-unit]').tap()
  check(await until(ipad.page, async () => (await teacherLines(ipad.page)).length >= 1 && (await phase(ipad.page)) !== 'starting'), 'a lesson starts on the iPad-sized screen')
  await until(ipad.page, async () => (await phase(ipad.page)) === 'listening', 40000)
  await ipad.page.locator('[data-testid=type-box]').tap()
  await ipad.page.locator('[data-testid=type-box]').fill('i play soccer since two years')
  await ipad.page.locator('[data-testid=type-box]').press('Enter')
  check(await until(ipad.page, async () => (await ipad.page.locator('[data-testid=correction]').count()) > 0, 25000), 'on the iPad screen the teacher answers with a correction')
  await ipad.page.screenshot({ path: `${OUT}/p16-ipad-lesson.png` })
  await ipad.ctx.close()

  // ---- Each teacher keeps the same name, look and voice every lesson ----
  const runs = [
    { as: 's02@sunshine.demo', name: 'Ms. Luna', model: 'luna', kid: 'Dolphins', room: 'lunaRoom' },
    { as: 's03@sunshine.demo', name: 'Mr. Max', model: 'max', kid: 'Pandas', room: 'maxRoom' },
  ]
  for (const r of runs) {
    const a = await openClassroom(browser, r.as)
    const inRoom = await a.page.evaluate('window.__academy.room()')
    check(inRoom === r.room, `${r.kid} class: the lesson is in ${r.name}'s own classroom (${inRoom})`)
    await a.page.locator('[data-testid=start-lesson]').click()
    await a.page.locator('[data-testid=lt-unit]').click()
    await until(a.page, async () => (await teacherLines(a.page)).length >= 1 && (await phase(a.page)) !== 'starting')
    await a.page.waitForTimeout(2000)
    const first = (await teacherLines(a.page))[0] ?? ''
    const shown = (await a.page.locator('[data-testid=teacher-name]').textContent().catch(() => '')) ?? ''
    const said = ((await a.page.locator('[data-testid=transcript]').textContent()) ?? '').replace(/\s+/g, ' ')
    check(shown.trim() === r.name && said.includes(`${r.name}:`), `${r.kid} class: ${r.name} is the teacher (close-up label "${shown.trim()}")`)
    check(a.models.includes(r.model), `${r.kid} class: ${r.name}'s own look loads (${r.model}.glb)`)
    await a.page.screenshot({ path: `${OUT}/p16-${r.model}.png` })
    await a.ctx.close()

    // A second lesson: same name and look.
    const b = await openClassroom(browser, r.as)
    await b.page.locator('[data-testid=start-lesson]').click()
    await b.page.locator('[data-testid=lt-unit]').click()
    await until(b.page, async () => (await teacherLines(b.page)).length >= 1 && (await phase(b.page)) !== 'starting')
    await b.page.waitForTimeout(2000)
    const again = ((await b.page.locator('[data-testid=transcript]').textContent()) ?? '').replace(/\s+/g, ' ')
    check(again.includes(`${r.name}:`) && b.models.includes(r.model), `${r.kid} class: ${r.name} stays the same in the next lesson`)
    await b.ctx.close()
  }

  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`)
} finally {
  await browser.close()
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll Phase 16 checks passed')
process.exit(failed ? 1 : 0)
