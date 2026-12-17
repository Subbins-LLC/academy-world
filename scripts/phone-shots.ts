// Portrait phone screenshots of the real app for the landing page (public/media/phone/*.jpg):
// a lesson with a live correction, the parent's report and the owner's board. Real GPU, like record-demo.ts.
// Needs emulators + seed + dev server. npx tsx scripts/phone-shots.ts [outDir]   (SOFT=1 for software rendering)
import { chromium, type Page } from 'playwright-core'
import { mkdirSync } from 'node:fs'

const BASE = process.env.APP_URL ?? 'http://localhost:5173'
const OUT = process.argv[2] ?? 'public/media/phone'
mkdirSync(OUT, { recursive: true })
const args = process.env.SOFT
  ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  : ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist']
const b = await chromium.launch({ channel: 'chrome', headless: true, args })
const phone = { viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }
const until = async (p: Page, f: () => Promise<boolean>, ms = 30000) => {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (await f().catch(() => false)) return true
    await p.waitForTimeout(300)
  }
  return false
}
const enter = async (who: string, extra = '') => {
  const ctx = await b.newContext(phone)
  const p = await ctx.newPage()
  await p.goto(`${BASE}/?e2e=1&as=demo-${who}@sunshine.demo&gfx=high${extra}`)
  await p.waitForFunction(() => Boolean((window as unknown as { __scene?: unknown }).__scene), null, { timeout: 90000 })
  await p.waitForTimeout(2500)
  return { ctx, p }
}
const shot = (p: Page, name: string) => p.screenshot({ path: `${OUT}/${name}.jpg`, type: 'jpeg', quality: 84 })

// 1. Lesson: walk to Ms. Kim, start this week's unit, answer with a mistake, wait for the correction.
{
  const { ctx, p } = await enter('student')
  await p.getByRole('button', { name: /Take me there/ }).first().click()
  await p.locator('[data-testid=start-lesson]').waitFor({ timeout: 60000 })
  await p.waitForTimeout(600)
  await p.locator('[data-testid=start-lesson]').click()
  await p.locator('[data-testid=lt-unit]').click()
  await until(p, async () => ((await p.locator('[data-testid=transcript]').textContent()) ?? '').length > 40, 30000)
  await p.waitForTimeout(6000)
  await p.locator('[data-testid=type-box]').fill('Last weekend I goed to the park with my sister.')
  await p.locator('[data-testid=type-box]').press('Enter')
  await until(p, async () => (await p.locator('[data-testid=correction]').count()) > 0, 30000)
  await p.waitForTimeout(5000)
  await shot(p, 'lesson')
  await ctx.close()
}
// 2. Parent: the child's weekly report.
{
  const { ctx, p } = await enter('parent')
  await p.locator('[data-testid=hud-parent-view]').click()
  await p.locator('[data-testid=parent-report]').waitFor({ timeout: 60000 })
  await p.locator('[data-testid=parent-fixes]').waitFor({ timeout: 30000 }).catch(() => {})
  await p.waitForTimeout(2500)
  await shot(p, 'parent')
  await ctx.close()
}
// 3. Owner: the board.
{
  const { ctx, p } = await enter('owner')
  await p.locator('[data-testid=hud-owner-board]').click()
  await p.locator('[data-testid=owner-board]').waitFor({ timeout: 30000 })
  await p.getByText('Ethan Hwang').first().waitFor({ timeout: 60000 }).catch(() => {})
  await p.waitForTimeout(2500)
  await shot(p, 'owner')
  await ctx.close()
}
await b.close()
console.log('saved to', OUT)
