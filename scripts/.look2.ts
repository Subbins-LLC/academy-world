import { chromium } from 'playwright-core'
const OUT = '/private/tmp/claude-501/s/205014828778/scratchpad/shots'
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
const p = await b.newPage({ viewport: { width: 1280, height: 800 } })
p.on('pageerror', (e) => console.log('PAGEERROR', e.message))
await p.goto('http://localhost:5173/?e2e=1&as=demo-student@sunshine.demo')
await p.waitForFunction(() => Boolean((window as any).__academy), null, { timeout: 60000 })
await p.waitForTimeout(2000)
await p.screenshot({ path: `${OUT}/p14-courtyard.png` })
await p.keyboard.down('w'); await p.waitForFunction(() => (window as any).__academy.pos()[1] < -9, null, { timeout: 60000 }); await p.keyboard.up('w')
await p.waitForTimeout(2500)
await p.screenshot({ path: `${OUT}/p14-classroom.png` })
await b.close()
