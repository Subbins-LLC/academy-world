// Phase 1 browser done check: drives the real app in headless Chrome.
// Needs: npm run emulators, npm run seed, npm run dev. Then: npm run check:browser
// Screenshots go to the folder given as the first argument (default: ./screenshots, git-ignored).
import { mkdirSync } from 'node:fs'
import { chromium, type Page } from 'playwright-core'

const URL = (process.env.APP_URL ?? 'http://localhost:5173') + '/?e2e=1'
const OUT = process.argv[2] ?? 'screenshots'
mkdirSync(OUT, { recursive: true })

let failed = 0
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
  if (!ok) failed++
}

type Hook = { pos: () => [number, number]; room: () => string }
const pos = (p: Page) => p.evaluate(() => (window as unknown as { __academy: Hook }).__academy.pos())
const hudRoom = (p: Page) => p.getAttribute('[data-testid=room]', 'data-room')

async function holdUntil(p: Page, key: string, done: () => Promise<boolean>, extraMs = 0, timeoutMs = 12000) {
  await p.keyboard.down(key)
  const t0 = Date.now()
  while (!(await done()) && Date.now() - t0 < timeoutMs) await p.waitForTimeout(50)
  if (extraMs) await p.waitForTimeout(extraMs)
  await p.keyboard.up(key)
  await p.waitForTimeout(150)
}
const inRoom = (p: Page, r: string) => async () => (await hudRoom(p)) === r

async function waitRoom(p: Page, r: string, timeoutMs = 10000) {
  const t0 = Date.now()
  while ((await hudRoom(p)) !== r && Date.now() - t0 < timeoutMs) await p.waitForTimeout(100)
  return (await hudRoom(p)) === r
}

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const errors: string[] = []
page.on('pageerror', (e) => errors.push(e.message))

try {
  // Landing + one-click demo login
  await page.goto(URL)
  await page.getByText('Demo, enter as:').waitFor()
  await page.getByRole('button', { name: '한국어' }).click()
  check(await page.getByText('데모로 입장:').isVisible(), 'landing page switches to Korean')
  await page.screenshot({ path: `${OUT}/1-landing-ko.png` })
  await page.getByRole('button', { name: 'English' }).click()
  await page.screenshot({ path: `${OUT}/1-landing.png` })

  await page.getByRole('button', { name: 'Demo Student' }).click()
  await page.locator('[data-testid=room]').waitFor({ timeout: 15000 })
  await page.waitForTimeout(1500)
  check(await page.getByText('Mina Park').isVisible(), 'one click on "Demo Student" signs in as Mina Park')
  check((await hudRoom(page)) === 'courtyard', 'campus opens in the courtyard')
  await page.screenshot({ path: `${OUT}/2-courtyard.png` })

  // Click to move: click the ground ahead (north) -> classroom; click behind (south) -> courtyard
  await page.mouse.click(640, 60) // classroom floor, seen past the courtyard wall
  check(await waitRoom(page, 'classroom'), 'click to move: courtyard -> classroom')
  await page.waitForTimeout(1500)
  await page.screenshot({ path: `${OUT}/3-classroom.png` })
  await page.mouse.click(640, 700)
  check(await waitRoom(page, 'courtyard'), 'click to move: classroom -> courtyard')

  // WASD, from the spawn point: reload resets the avatar
  await page.reload()
  await page.locator('[data-testid=room]').waitFor({ timeout: 15000 })
  // The HUD shows before the 3D scene (and its keyboard listener) has loaded: wait for the scene first.
  await page.waitForFunction(() => Boolean((window as unknown as { __academy?: unknown }).__academy), null, { timeout: 60000 })
  await page.waitForTimeout(800)
  await holdUntil(page, 'w', inRoom(page, 'classroom'), 600)
  check((await hudRoom(page)) === 'classroom', 'WASD: courtyard -> classroom')
  await holdUntil(page, 's', inRoom(page, 'courtyard'), 600)
  check((await hudRoom(page)) === 'courtyard', 'WASD: classroom -> courtyard')
  // line up with the side doors (z = 1)
  await holdUntil(page, 's', async () => (await pos(page))[1] > 9, 300)
  await holdUntil(page, 'w', async () => (await pos(page))[1] <= 1.2)
  await holdUntil(page, 'd', inRoom(page, 'office'), 600)
  check((await hudRoom(page)) === 'office', 'WASD: courtyard -> front office')
  await page.screenshot({ path: `${OUT}/4-office.png` })
  await holdUntil(page, 'a', inRoom(page, 'courtyard'), 300)
  check((await hudRoom(page)) === 'courtyard', 'WASD: front office -> courtyard')
  await holdUntil(page, 'a', inRoom(page, 'owner'), 600)
  check((await hudRoom(page)) === 'owner', "WASD: courtyard -> owner's room")
  await page.screenshot({ path: `${OUT}/5-owner.png` })
  await holdUntil(page, 'd', inRoom(page, 'courtyard'), 300)
  check((await hudRoom(page)) === 'courtyard', "WASD: owner's room -> courtyard")

  // Korean in-game
  await page.getByRole('button', { name: '한국어' }).click()
  check(await page.getByText('현재 위치').isVisible(), 'in-game HUD switches to Korean')
  await page.screenshot({ path: `${OUT}/6-courtyard-ko.png` })

  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`)
} finally {
  await browser.close()
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll Phase 1 browser checks passed')
process.exit(failed ? 1 : 0)
