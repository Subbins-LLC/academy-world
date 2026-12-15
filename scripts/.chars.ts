import { chromium } from 'playwright-core'
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const p = await b.newPage({ viewport: { width: 1500, height: 420 } })
await p.goto('http://localhost:5173/tools/characters.html')
await p.waitForFunction(() => document.title === 'done', null, { timeout: 30000 })
await p.screenshot({ path: '/private/tmp/claude-501/s/205014828778/scratchpad/shots/females.png' })
await b.close()
