// Phase 14 done check: the whole judge path has sound and reactions and still runs smoothly in a normal browser.
// Checks: no missing sounds, mute button works, doors open as you approach, a chime/sparkle on a correct sentence,
// confetti on the scorecard, and a sane rendering budget (draw calls / triangles).
// Needs emulators + seed + dev server. Run: npm run check:look [screenshot dir]
import { mkdirSync } from 'node:fs'
import { chromium, type Page } from 'playwright-core'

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
  while (!(await fn().catch(() => false)) && Date.now() - t0 < ms) await p.waitForTimeout(100)
  return fn().catch(() => false)
}
const phase = (p: Page) => p.getAttribute('[data-testid=lesson-phase]', 'data-phase', { timeout: 1000 }).catch(() => null)
const teacherLines = async (p: Page) => (await p.locator('[data-testid=transcript] > div').allTextContents()).filter((x) => x.startsWith('Ms. Kim:')).length

const errors: string[] = []
const missing: string[] = []
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', (r) => r.url().includes('/audio/') && r.status() >= 400 && missing.push(r.url()))
  await page.goto(`${BASE}/?e2e=1&as=demo-student@sunshine.demo`)
  await page.waitForFunction(() => Boolean((window as unknown as { __scene?: unknown }).__scene), null, { timeout: 60000 })
  await page.waitForTimeout(1500)

  // Rendering budget
  // Median of five frames: a single frame right after load can spike (one-off environment and shader warm-up passes).
  const samples: { calls: number; triangles: number }[] = []
  for (let i = 0; i < 5; i++) {
    samples.push((await page.evaluate('window.__scene.info()')) as { calls: number; triangles: number })
    await page.waitForTimeout(300)
  }
  const info = samples.sort((a, b) => a.calls - b.calls)[2]
  console.log(`      render: ${info.calls} draw calls, ${info.triangles.toLocaleString()} triangles`)
  // A laptop or iPad GPU handles this comfortably (well under 500 including the shadow pass).
  check(info.calls > 0 && info.calls < 350, `draw calls are in budget (${info.calls})`)
  check(info.triangles < 700000, `triangles are in budget (${info.triangles.toLocaleString()})`)

  // Mute button
  await page.locator('[data-testid=mute]').click()
  const mutedNow = (await page.locator('[data-testid=mute]').textContent())?.includes('🔇')
  await page.reload()
  await page.waitForFunction(() => Boolean((window as unknown as { __scene?: unknown }).__scene), null, { timeout: 60000 })
  const stillMuted = (await page.locator('[data-testid=mute]').textContent())?.includes('🔇')
  check(Boolean(mutedNow && stillMuted), 'the mute button works and is remembered')
  await page.locator('[data-testid=mute]').click() // back on

  // Campus music is off by default and only plays when the user turns it on
  const musicOffByDefault = (await page.evaluate(() => localStorage.getItem('music'))) !== '1'
  await page.locator('[data-testid=music-toggle]').click()
  const musicRemembered = (await page.evaluate(() => localStorage.getItem('music'))) === '1'
  await page.locator('[data-testid=music-toggle]').click()
  check(Boolean(musicOffByDefault && musicRemembered), 'campus music is off by default and the toggle remembers the choice')

  // Doors open as you walk up
  const doorsBefore = (await page.evaluate('window.__scene.doors()')) as Record<string, number>
  await page.keyboard.down('w')
  await until(page, async () => ((await page.evaluate('window.__academy.pos()')) as [number, number])[1] < -4.2, 60000)
  await page.waitForTimeout(800)
  await page.keyboard.up('w')
  const doorsAfter = (await page.evaluate('window.__scene.doors()')) as Record<string, number>
  const opened = Object.keys(doorsAfter).filter((k) => (doorsAfter[k] ?? 0) > 0.6)
  console.log(`      doors before: ${JSON.stringify(doorsBefore)} after: ${JSON.stringify(doorsAfter)}`)
  check(opened.length > 0, `a door swings open as the student walks up (${opened.join('; ')})`)
  await page.screenshot({ path: `${OUT}/p14-door-open.png` })

  // A lesson: correct sentence -> chime + sparkle; scorecard -> confetti
  await page.keyboard.down('w')
  await page.locator('[data-testid=start-lesson]').waitFor({ timeout: 40000 })
  await page.waitForTimeout(300)
  await page.keyboard.up('w')
  await page.locator('[data-testid=start-lesson]').click()
  await page.locator('[data-testid=lt-unit]').click()
  await until(page, async () => (await teacherLines(page)) >= 1 && (await phase(page)) !== 'starting')
  await until(page, async () => (await phase(page)) === 'listening', 40000)
  await page.locator('[data-testid=type-box]').fill('I have lived here for three years')
  await page.keyboard.press('Enter')
  const praised = await until(page, async () => Number(await page.evaluate('window.__scene.praised()')) > 0, 25000)
  check(praised, 'a correct sentence triggers the praise reaction (sparkles + chime)')
  await page.waitForTimeout(300)
  const sp = (await page.evaluate('window.__scene.sparkles()')) as { bursts: number; peakRadius: number; maxRadius: number }
  check(sp.bursts > 0 && sp.peakRadius > 0 && sp.peakRadius <= 0.05, `praise sparkles stay little stars and never cover the screen (largest ${sp.peakRadius.toFixed(3)} m; was 2.8 m)`)
  await page.screenshot({ path: `${OUT}/p14-praise.png` })
  await until(page, async () => (await phase(page)) === 'listening', 40000)
  await page.locator('[data-testid=end-lesson]').click()
  check(await until(page, async () => (await page.locator('[data-testid=scorecard] .confetti').count()) > 0, 8000), 'the scorecard celebrates with confetti')
  await page.screenshot({ path: `${OUT}/p14-scorecard.png` })

  // Every effect is synthesized in the browser now (no audio files): check that the ones this run needed really played.
  const played = ((await page.evaluate('window.__sound?.played()')) ?? {}) as Record<string, number>
  const want = ['click', 'door', 'stepGrass', 'stepCarpet', 'correct', 'bell']
  const absent = want.filter((k) => !played[k])
  console.log(`      sounds played: ${JSON.stringify(played)}`)
  check(absent.length === 0, `every sound effect plays (synthesized, no files)${absent.length ? ': missing ' + absent.join(', ') : ''}`)
  check(missing.length === 0, 'no missing audio files')
  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`)
} finally {
  await browser.close()
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll Phase 14 checks passed')
process.exit(failed ? 1 : 0)
