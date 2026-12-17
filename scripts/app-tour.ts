// Enters the app as each demo role on a phone and a laptop (real GPU) and screenshots the first screens,
// for a look-and-feel review. Needs emulators + seed + dev server.
// npx tsx scripts/app-tour.ts <outDir>   (ROLES=student,parent  SIZES=phone,desktop)
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'

const BASE = process.env.APP_URL ?? 'http://localhost:5173'
const OUT = process.argv[2] ?? 'screenshots/tour'
mkdirSync(OUT, { recursive: true })
const ROLES = (process.env.ROLES ?? 'student,parent,teacher,owner').split(',')
const SIZES = (process.env.SIZES ?? 'phone,desktop').split(',')
const DEV = {
  phone: { viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
} as const

const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
for (const size of SIZES) {
  for (const role of ROLES) {
    const ctx = await b.newContext(DEV[size as keyof typeof DEV])
    const p = await ctx.newPage()
    const errs: string[] = []
    p.on('pageerror', (e) => errs.push(e.message))
    await p.goto(`${BASE}/?e2e=1&as=demo-${role}@sunshine.demo`)
    await p.waitForFunction(() => Boolean((window as unknown as { __scene?: unknown }).__scene), null, { timeout: 90000 }).catch(() => {})
    for (const [i, wait] of [3000, 6000].entries()) {
      await p.waitForTimeout(wait)
      await p.screenshot({ path: `${OUT}/${size}-${role}-${i}.png` })
    }
    // Open the screen each role pays for.
    const open: Record<string, RegExp> = { parent: /My child/, owner: /Owner's board/, teacher: /Teacher's room/ }
    if (open[role]) {
      await p.getByRole('button', { name: open[role] }).first().click().catch((e) => console.log('open failed', String(e).slice(0, 80)))
      await p.waitForTimeout(4000)
      await p.screenshot({ path: `${OUT}/${size}-${role}-panel.png` })
      for (let k = 1; k <= 3; k++) {
        await p.evaluate(() => {
          const el = [...document.querySelectorAll('*')].reverse().find((e) => e.scrollHeight > e.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(e).overflowY)) as HTMLElement | undefined
          el?.scrollBy(0, el.clientHeight * 0.85)
        })
        await p.waitForTimeout(600)
        await p.screenshot({ path: `${OUT}/${size}-${role}-panel-${k}.png` })
      }
    }
    if (role === 'student') {
      await p.getByRole('button', { name: /Take me there/ }).first().click()
      await p.locator('[data-testid=start-lesson]').waitFor({ timeout: 60000 }).catch(() => {})
      await p.waitForTimeout(800)
      await p.screenshot({ path: `${OUT}/${size}-${role}-approach.png` })
      await p.locator('[data-testid=start-lesson]').click().catch(() => {})
      await p.waitForTimeout(1200)
      await p.screenshot({ path: `${OUT}/${size}-${role}-chooser.png` })
      await p.locator('[data-testid=lt-unit], [data-testid=lt-placement]').first().click().catch(() => {})
      await p.waitForTimeout(12000)
      await p.screenshot({ path: `${OUT}/${size}-${role}-lesson.png` })
      await p.locator('[data-testid=hint]').first().click().catch(() => {})
      await p.waitForTimeout(9000)
      await p.screenshot({ path: `${OUT}/${size}-${role}-lesson-2.png` })
      await p.locator('[data-testid=type-box]').fill('Yesterday I eated pizza with my brother.')
      await p.locator('[data-testid=type-box]').press('Enter')
      await p.waitForTimeout(9000)
      await p.locator('[data-testid=end-lesson]').click().catch(() => {})
      await p.locator('[data-testid=scorecard]').waitFor({ timeout: 30000 }).catch(() => {})
      await p.waitForTimeout(12000)
      await p.screenshot({ path: `${OUT}/${size}-${role}-scorecard.png` })
    }
    const buttons =await p.$$eval('button', (bs) => bs.filter((x) => (x as HTMLElement).offsetParent).map((x) => (x.textContent || x.getAttribute('aria-label') || '').trim().slice(0, 30)))
    console.log(size, role, errs.length ? 'ERR ' + errs.join('|') : '', '\n  buttons:', buttons.join(' · '))
    await ctx.close()
  }
}
await b.close()
