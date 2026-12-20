// Live pilot path (Dec 19, after a pilot owner's invite failed): a throwaway academy on the LIVE site signs up, adds a
// class and a student, the student joins from a fresh browser with the invite link and reaches the campus, a parent
// joins too, and the academy is then closed (every record and login deleted). Real browser (headed, so App Check
// passes like for a person). Uses made-up names and an example.test address; nothing is sent to anyone.
// Run: HEADED=1 npx tsx scripts/live-pilot-check.ts
import { chromium, type Page } from 'playwright-core'
import { withDebugToken } from './lib/launch'

const BASE = process.env.APP_URL ?? 'https://academy-world-subbins.web.app'
const RUN = Date.now().toString(36)
const ACADEMY = `Pilot Check ${RUN}`
let failed = 0
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
  if (!ok) failed++
}
const until = async (p: Page, fn: () => Promise<boolean>, ms = 20000) => {
  const t0 = Date.now()
  while (!(await fn().catch(() => false)) && Date.now() - t0 < ms) await p.waitForTimeout(200)
  return fn().catch(() => false)
}
const visible = (p: Page, sel: string) => p.locator(sel).first().isVisible().catch(() => false)

const browser = withDebugToken(await chromium.launch({ channel: 'chrome', headless: process.env.HEADED !== '1', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }))
const errors: string[] = []
try {
  const owner = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
  owner.on('pageerror', (e) => errors.push(`owner: ${e.message}`))
  await owner.goto(`${BASE}/?start=1`)
  await owner.locator('[data-testid=su-academy]').fill(ACADEMY)
  await owner.locator('[data-testid=su-owner]').fill('Pat Pilot')
  await owner.locator('[data-testid=su-email]').fill(`pilot-${RUN}@example.test`)
  await owner.locator('[data-testid=su-password]').fill(`pilot-${RUN}-pass`)
  await owner.locator('[data-testid=su-submit]').click()
  const signedUp = await until(owner, () => visible(owner, '[data-testid=setup-panel]'), 60000)
  if (!signedUp) {
    await owner.screenshot({ path: '/private/tmp/claude-501/s/848554848503/scratchpad/live-signup.png' })
    console.log('      page says:', ((await owner.locator('body').innerText().catch(() => '')) ?? '').replace(/\s+/g, ' ').slice(0, 400))
  }
  check(signedUp, 'live: a new owner signs up and lands in Setup')
  if (!signedUp) throw new Error('sign-up failed')

  await owner.locator('[data-testid=setup-tab-classes]').click()
  await owner.locator('[data-testid=cls-name]').fill('Starfish')
  await owner.locator('[data-testid=cls-add]').click()
  check(await until(owner, async () => (await owner.locator('[data-testid=cls-row]').count()) === 1), 'live: a class is added')

  await owner.locator('[data-testid=setup-tab-people]').click()
  await owner.locator('[data-testid=pp-name]').fill('Jiho Test')
  await owner.locator('[data-testid=pp-class]').selectOption({ label: 'Starfish' })
  await owner.locator('[data-testid=pp-add]').click()
  check(await until(owner, async () => (await owner.locator('[data-testid=pp-invite]').count()) >= 1), 'live: the student gets an invite link')
  await owner.locator('[data-testid=pp-role]').selectOption('parent')
  await owner.locator('[data-testid=pp-name]').fill('Minji Test')
  await owner.getByPlaceholder(/child/i).first().fill('Jiho Test')
  await owner.locator('[data-testid=pp-add]').click()
  await until(owner, async () => (await owner.locator('[data-testid=pp-invite]').count()) >= 2)
  const codes = await owner.locator('[data-testid=pp-invite]').evaluateAll((els) => els.map((e) => ({ code: e.getAttribute('data-code')!, name: e.getAttribute('data-name')! })))
  const kidCode = codes.find((c) => c.name === 'Jiho Test')?.code
  const parentCode = codes.find((c) => c.name === 'Minji Test')?.code

  // The student, on a brand-new device.
  const kid = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage()
  kid.on('pageerror', (e) => errors.push(`student: ${e.message}`))
  console.log('      invite codes:', JSON.stringify(codes))
  await kid.goto(`${BASE}/join/${kidCode}`)
  if (!(await until(kid, () => visible(kid, '[data-testid=join-btn]'), 30000))) {
    await kid.screenshot({ path: '/private/tmp/claude-501/s/848554848503/scratchpad/live-join.png' })
    console.log('      join page says:', ((await kid.locator('body').innerText().catch(() => '')) ?? '').replace(/\s+/g, ' ').slice(0, 300))
  }
  await kid.locator('[data-testid=join-btn]').click({ timeout: 5000 })
  const joined = await until(kid, async () => (await kid.locator('canvas').count()) > 0 || (await visible(kid, '[data-testid=join-error]')), 60000)
  const err = (await kid.locator('[data-testid=join-error]').textContent().catch(() => '')) ?? ''
  check(joined && !err, `live: the student joins with the invite link and reaches the campus${err ? ` (error: ${err})` : ''}`)

  if (parentCode) {
    const par = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage()
    par.on('pageerror', (e) => errors.push(`parent: ${e.message}`))
    await par.goto(`${BASE}/join/${parentCode}`)
    await par.locator('[data-testid=join-btn]').click({ timeout: 30000 })
    const ok = await until(par, async () => (await par.locator('canvas').count()) > 0 || (await visible(par, '[data-testid=join-error]')), 60000)
    const perr = (await par.locator('[data-testid=join-error]').textContent().catch(() => '')) ?? ''
    check(ok && !perr, `live: the parent joins too${perr ? ` (error: ${perr})` : ''}`)
  }

  // Close the throwaway academy: every record and login goes.
  await owner.locator('[data-testid=setup-tab-privacy]').click()
  await owner.locator('[data-testid=close-academy-start]').click()
  await owner.locator('[data-testid=close-academy-name]').fill(ACADEMY)
  await owner.locator('[data-testid=close-academy-confirm]').click()
  check(await until(owner, async () => /closed/i.test(owner.url()) || (await visible(owner, '[data-testid=start-academy]')), 120000), 'live: the throwaway academy is closed and deleted')
  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`)
} finally {
  await browser.close()
}
console.log(failed ? `\n${failed} check(s) failed` : '\nLive pilot path passed')
process.exit(failed ? 1 : 0)
