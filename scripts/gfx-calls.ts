// Draw calls per frame at the look check's spawn view, with and without the effect passes. npx tsx scripts/gfx-calls.ts
import { chromium } from 'playwright-core'
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
for (const q of ['', '&gfx=low']) {
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } })
  await p.goto(`http://localhost:5173/?e2e=1&as=demo-student@sunshine.demo${q}`)
  await p.waitForFunction(() => Boolean((window as any).__scene), null, { timeout: 90000 })
  await p.waitForTimeout(4000)
  const s: number[] = []
  for (let i = 0; i < 5; i++) { s.push(((await p.evaluate('window.__scene.info()')) as any).calls); await p.waitForTimeout(300) }
  console.log(q || 'high', s.join(' '))
  await p.close()
}
await b.close()
