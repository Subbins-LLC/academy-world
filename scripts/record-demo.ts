// Records the landing page's product videos from the real app (real GPU, real AI replies, real time; nothing sped up)
// and its screenshots. Needs emulators + a fresh seed + the dev server.
//   npx tsx scripts/record-demo.ts [lesson|office|owner|shots ...]   (default: all)
// Output: public/media/{lesson,office,owner}.mp4 + .jpg posters, public/media/shots/*.jpg
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { chromium, type Browser, type Page } from 'playwright-core'

const BASE = process.env.APP_URL ?? 'http://localhost:5173'
const MEDIA = process.env.REC_OUT ?? 'public/media' // REC_OUT: write somewhere else (e.g. raw clips for the demo video)
const TMP = process.env.REC_TMP ?? '/tmp/aw-rec'
const W = 1440
const H = 900
mkdirSync(`${MEDIA}/shots`, { recursive: true })
const want = process.argv.slice(2)
const doIt = (k: string) => !want.length || want.includes(k)

const until = async (p: Page, fn: () => Promise<boolean>, ms = 30000) => {
  const t0 = Date.now()
  while (!(await fn().catch(() => false)) && Date.now() - t0 < ms) await p.waitForTimeout(100)
  return fn().catch(() => false)
}
const phase = (p: Page) => p.getAttribute('[data-testid=lesson-phase]', 'data-phase', { timeout: 1000 }).catch(() => null)

/** Starts a CDP screencast; stop() writes an H.264 mp4 (constant 30 fps, real timing) and a poster frame. */
async function record(page: Page, name: string) {
  const dir = `${TMP}/${name}`
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  const cdp = await page.context().newCDPSession(page)
  const frames: { file: string; t: number }[] = []
  cdp.on('Page.screencastFrame', async (f: { data: string; sessionId: number; metadata: { timestamp?: number } }) => {
    const file = `${dir}/${String(frames.length).padStart(5, '0')}.jpg`
    writeFileSync(file, Buffer.from(f.data, 'base64'))
    frames.push({ file, t: f.metadata.timestamp ?? Date.now() / 1000 })
    await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {})
  })
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: W, maxHeight: H, everyNthFrame: 1 })
  return async (opts: { posterAt?: number; trimStart?: number } = {}) => {
    await page.waitForTimeout(400)
    await cdp.send('Page.stopScreencast').catch(() => {})
    const end = frames[frames.length - 1].t + 0.6
    const start = frames[0].t + (opts.trimStart ?? 0)
    const kept = frames.filter((f, i) => f.t >= start || frames[i + 1]?.t > start)
    // concat list: each frame shown until the next one arrived (the screencast only sends frames when pixels change)
    const lines = kept.map((f, i) => `file '${f.file}'\nduration ${Math.max(0.001, (kept[i + 1]?.t ?? end) - Math.max(f.t, start)).toFixed(4)}`)
    lines.push(`file '${kept[kept.length - 1].file}'`)
    writeFileSync(`${dir}/list.txt`, lines.join('\n'))
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', `${dir}/list.txt`,
      '-vf', `fps=30,scale=${W}:${H}:flags=lanczos,format=yuv420p`, '-c:v', 'libx264', '-preset', 'slow', '-crf', '24',
      '-movflags', '+faststart', '-an', `${MEDIA}/${name}.mp4`])
    const posterT = opts.posterAt ?? 1
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(posterT), '-i', `${MEDIA}/${name}.mp4`, '-frames:v', '1', '-q:v', '3', `${MEDIA}/${name}.jpg`])
    const secs = end - start
    console.log(`  ${name}.mp4: ${secs.toFixed(1)} s, ${kept.length} frames`)
  }
}

async function open(browser: Browser, who: string, extra = '') {
  const ctx = await browser.newContext({ viewport: { width: W, height: H } })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log(`  page error (${who}): ${e.message}`))
  await page.goto(`${BASE}/?e2e=1&as=${who}${extra}`)
  return page
}
const inGame = (p: Page) => p.waitForFunction(() => Boolean((window as any).__scene && (window as any).__academy), null, { timeout: 90000 })

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] })
try {
  if (doIt('lesson')) {
    // A student arrives: fly-over, walks to Ms. Kim, she remembers last week, a mistake gets corrected, scorecard.
    const p = await open(browser, 'demo-student@sunshine.demo', '&intro=1')
    await p.waitForFunction(() => Boolean((window as any).__scene), null, { timeout: 90000 })
    const stop = await record(p, 'lesson')
    await p.waitForTimeout(4600) // the fly-over
    await p.locator('button', { hasText: 'Take me there' }).first().click()
    await p.locator('[data-testid=start-lesson]').waitFor({ timeout: 40000 })
    await p.waitForTimeout(900)
    await p.locator('[data-testid=start-lesson]').click()
    await p.waitForTimeout(700)
    await p.locator('[data-testid=lt-unit], [data-testid=lt-placement]').first().click()
    await until(p, async () => (await phase(p)) === 'listening', 40000)
    await p.waitForTimeout(2200) // let viewers read the greeting and the memory card
    await p.locator('[data-testid=type-box]').click()
    await p.keyboard.type('Yesterday I goed to the park with my sister.', { delay: 55 })
    await p.keyboard.press('Enter')
    await until(p, async () => (await p.locator('[data-testid=correction]').count()) > 0, 20000)
    await until(p, async () => (await phase(p)) === 'listening', 30000)
    await p.waitForTimeout(1200)
    await p.screenshot({ path: `${MEDIA}/shots/lesson-closeup.jpg`, quality: 88 })
    await p.waitForTimeout(1300)
    await p.locator('[data-testid=type-box]').click()
    await p.keyboard.type('Yesterday I went to the park with my sister.', { delay: 55 })
    await p.keyboard.press('Enter')
    await until(p, async () => (await phase(p)) === 'listening', 30000)
    await p.waitForTimeout(2000)
    await p.locator('[data-testid=end-lesson]').click()
    await until(p, async () => (await phase(p)) === 'done', 30000)
    await p.waitForTimeout(3500)
    await p.screenshot({ path: `${MEDIA}/shots/scorecard.jpg`, quality: 88 })
    await stop({ posterAt: 18 })
    await p.context().close()
  }

  if (doIt('office')) {
    // A parent walks into the front office, books a trial with Sunny; the job is handed to Ben in billing.
    const p = await open(browser, 'demo-parent@sunshine.demo')
    await inGame(p)
    await p.waitForTimeout(2500)
    const stop = await record(p, 'office')
    await p.waitForTimeout(800)
    const pos = () => p.evaluate('window.__academy.pos()') as Promise<[number, number]>
    await p.keyboard.down('w')
    await until(p, async () => (await pos())[1] <= 1.2, 20000)
    await p.keyboard.up('w')
    await p.keyboard.down('d')
    await until(p, async () => (await p.locator('[data-testid=open-desk]').count()) > 0, 20000)
    await p.keyboard.up('d')
    await p.waitForTimeout(700)
    await p.locator('[data-testid=open-desk]').click()
    await p.locator('[data-testid=desk-chat]').waitFor()
    const ask = async (msg: string) => {
      const n = await p.locator('[data-testid=desk-chat] .bg-slate-100').count()
      await p.locator('[data-testid=desk-input]').click()
      await p.keyboard.type(msg, { delay: 28 })
      await p.keyboard.press('Enter')
      await until(p, async () => (await p.locator('[data-testid=desk-chat] .bg-slate-100').count()) > n && !(await p.getByText('is typing').count()), 25000)
      await p.waitForTimeout(1800)
    }
    await ask('Hi! Can I book a free trial class for my son Leo? He is 9. The earliest time this week, please.')
    if (!(await p.locator('[data-testid=desk-done]').count())) await ask('Yes, please book that.')
    await p.waitForTimeout(3800) // the paper flies to billing, Ben's bubble confirms
    await p.screenshot({ path: `${MEDIA}/shots/front-desk.jpg`, quality: 88 })
    await stop({ posterAt: 14 })
    await p.context().close()
  }

  if (doIt('owner')) {
    // The owner's board: the new trial and the hand-off are already logged; one click writes 20 reports in EN + KO.
    const p = await open(browser, 'demo-owner@sunshine.demo')
    await inGame(p)
    await p.waitForTimeout(2500)
    // The board is static once loaded and the 3D view pauses behind it, so the screencast would send almost no frames
    // (and could drop the loaded board). A 1-pixel, nearly invisible animation keeps frames coming.
    await p.addStyleTag({ content: '@keyframes rec-tick{to{opacity:.02}} #rec-tick{position:fixed;left:0;bottom:0;width:1px;height:1px;background:#000;opacity:.01;animation:rec-tick .2s linear infinite alternate;z-index:99}' })
    await p.evaluate(() => { const d = document.createElement('div'); d.id = 'rec-tick'; document.body.appendChild(d) })
    const stop = await record(p, 'owner')
    const recStart = Date.now()
    await p.waitForTimeout(1200)
    await p.locator('[data-testid=hud-owner-board]').click()
    await p.locator('[data-testid=owner-board]').waitFor()
    // Hold on the loaded board (the "what your AI staff did" strip), not the second of loading placeholders.
    await p.locator('[data-testid=value-strip]').waitFor({ timeout: 60000 })
    const boardAt = (Date.now() - recStart) / 1000
    await p.waitForTimeout(4500)
    await p.screenshot({ path: `${MEDIA}/shots/owner-board.jpg`, quality: 88 })
    await p.locator('[data-testid=write-reports]').scrollIntoViewIfNeeded()
    await p.waitForTimeout(600)
    await p.locator('[data-testid=write-reports]').click()
    await until(p, async () => ((await p.locator('[data-testid=board-result]').textContent().catch(() => '')) ?? '').length > 5, 90000)
    await p.waitForTimeout(1500)
    const mina = p.locator('[data-testid=owner-board] button', { hasText: 'Mina Park' }).first()
    await mina.scrollIntoViewIfNeeded()
    await mina.click()
    await p.waitForTimeout(4000)
    await p.screenshot({ path: `${MEDIA}/shots/report.jpg`, quality: 88 })
    await stop({ posterAt: boardAt + 1.5 })
    await p.context().close()
  }

  if (doIt('shots')) {
    // Stills: the fly-over, the classroom, the lesson close-up, the parent's view, an iPad lesson.
    const p = await open(browser, 'demo-student@sunshine.demo', '&intro=1')
    await p.waitForFunction(() => Boolean((window as any).__scene), null, { timeout: 90000 })
    await p.waitForTimeout(600)
    await p.screenshot({ path: `${MEDIA}/shots/flyover.jpg`, quality: 88 })
    await p.waitForTimeout(5000)
    await p.screenshot({ path: `${MEDIA}/shots/courtyard.jpg`, quality: 88 })
    await p.evaluate(() => (window as any).__academy.go(0, -10))
    await p.waitForTimeout(3000)
    await p.screenshot({ path: `${MEDIA}/shots/classroom.jpg`, quality: 88 })
    await p.context().close()

    const par = await open(browser, 'demo-parent@sunshine.demo')
    await inGame(par)
    await par.waitForTimeout(2000)
    await par.locator('[data-testid=hud-parent-view]').click()
    await par.waitForTimeout(5000)
    await par.screenshot({ path: `${MEDIA}/shots/parent.jpg`, quality: 88 })
    await par.context().close()

    const ctx = await browser.newContext({ viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
    const ip = await ctx.newPage()
    await ip.goto(`${BASE}/?e2e=1&as=demo-student@sunshine.demo&gfx=medium`)
    await inGame(ip)
    await ip.waitForTimeout(2500)
    await ip.evaluate(() => (window as any).__academy.go(0, -12.5))
    await ip.locator('[data-testid=start-lesson]').waitFor({ timeout: 30000 })
    await ip.locator('[data-testid=start-lesson]').tap()
    await ip.locator('[data-testid=lt-unit], [data-testid=lt-placement]').first().tap()
    await until(ip, async () => (await phase(ip)) === 'listening', 40000)
    await ip.waitForTimeout(1500)
    await ip.screenshot({ path: `${MEDIA}/shots/ipad-lesson.jpg`, quality: 85 })
    await ctx.close()
  }
} finally {
  await browser.close()
}
console.log('recording done')
