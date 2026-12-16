// Captures the opening fly-over and the lesson close-up on the real GPU. npx tsx scripts/gfx-intro.ts <outDir> [w] [h]
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
const OUT = process.argv[2] ?? 'screenshots/gfx/intro'
const W = Number(process.argv[3] ?? 1440), H = Number(process.argv[4] ?? 900)
mkdirSync(OUT, { recursive: true })
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: W, height: H } })
await p.goto(`http://localhost:5173/?e2e=1&intro=1&as=demo-student@sunshine.demo`)
await p.waitForFunction(() => Boolean((window as any).__scene), null, { timeout: 90000 })
for (const t of [300, 1500, 2600]) {
  await p.waitForTimeout(t === 300 ? 300 : 1100)
  await p.screenshot({ path: `${OUT}/intro-${t}.png` })
}
await p.waitForTimeout(3000)
// walk into the classroom and open the lesson close-up (no AI call: just the camera)
await p.evaluate(() => (window as any).__academy.go(0, -12.5))
await p.locator('[data-testid=start-lesson]').waitFor({ timeout: 30000 })
await p.screenshot({ path: `${OUT}/teacher-approach.png` })
await b.close()
