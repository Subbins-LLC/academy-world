// Ms. Kim close-up inspection: lesson camera at 2x resolution, several frames while idle and talking.
// npx tsx scripts/kim-closeup.ts <outDir>
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
const OUT = process.argv[2] ?? 'screenshots/kim'
mkdirSync(OUT, { recursive: true })
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] })
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
const p = await ctx.newPage()
await p.goto('http://localhost:5173/?e2e=1&as=demo-student@sunshine.demo' + (process.argv[3] ?? ''))
await p.waitForFunction(() => Boolean((window as any).__scene && (window as any).__academy), null, { timeout: 90000 })
await p.evaluate(() => (window as any).__academy.go(0, -12.5))
await p.locator('[data-testid=start-lesson]').waitFor({ timeout: 30000 })
await p.waitForTimeout(1500)
await p.screenshot({ path: `${OUT}/approach.png` })
await p.locator('[data-testid=start-lesson]').click()
await p.locator('[data-testid=lt-unit], [data-testid=lt-placement]').first().click()
for (let i = 0; i < 8; i++) {
  await p.waitForTimeout(700)
  await p.screenshot({ path: `${OUT}/close-${i}.png`, clip: { x: 0, y: 80, width: 860, height: 820 } })
}
await b.close()
