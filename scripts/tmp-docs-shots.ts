import { chromium, type Page } from 'playwright-core'
import { mkdirSync } from 'node:fs'
mkdirSync('screenshots/docs', { recursive: true })
const LIVE = 'https://academy-world-subbins.web.app'
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] })
const inGame = (p: Page) => p.waitForFunction(() => Boolean((window as any).__scene && (window as any).__academy), null, { timeout: 90000 })
{
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } })
  await p.goto(LIVE)
  await p.waitForTimeout(2500)
  await p.screenshot({ path: 'screenshots/docs/landing.png' })
  await p.close()
}
for (const [role, btn, out] of [['demo-owner@sunshine.demo', 'hud-owner-board', 'owner-board'], ['demo-parent@sunshine.demo', 'hud-parent-view', 'parent-view']] as const) {
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } })
  await p.goto(`${LIVE}/?e2e=1&as=${role}`)
  await inGame(p)
  await p.waitForTimeout(2500)
  await p.locator(`[data-testid=${btn}]`).click()
  await p.waitForTimeout(6000)
  await p.screenshot({ path: `screenshots/docs/${out}.png` })
  await p.close()
}
await b.close()
console.log('docs shots done')
