import { chromium } from 'playwright-core'
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const p = await b.newPage({ viewport: { width: 1280, height: 720 } })
p.on('console', (m) => m.type() === 'error' && !/GL Driver|unmount a root|404/.test(m.text()) && console.log('ERR:', m.text().slice(0, 300)))
p.on('pageerror', (e) => console.log('pageerror', e.message))
await p.goto('http://localhost:5173')
await p.getByRole('button', { name: 'Demo Student' }).click()
await p.waitForFunction(() => (window as any).__academy, null, { timeout: 20000 })
await p.keyboard.down('w'); await p.locator('[data-testid=start-lesson]').waitFor({ timeout: 20000 }); await p.waitForTimeout(800); await p.keyboard.up('w')
await p.locator('[data-testid=start-lesson]').click({ timeout: 5000 })
for (let i = 0; i < 6; i++) { await p.waitForTimeout(1000); console.log('phase', await p.getAttribute('[data-testid=lesson-phase]', 'data-phase', { timeout: 500 }).catch(() => 'none'), (await p.locator('[data-testid=transcript]').textContent({ timeout: 500 }).catch(() => ''))?.slice(0, 160)) }
await p.screenshot({ path: '/private/tmp/claude-501/s/205014828778/scratchpad/shots/probe.png' })
await b.close()
