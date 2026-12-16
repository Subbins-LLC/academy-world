// Graphics tour (npm-less: npx tsx scripts/gfx-tour.ts <outDir> [extra query] [w] [h])  on the real GPU: courtyard, classroom, office, library, owner's room; prints fps per view.
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
const OUT = process.argv[2] ?? '/private/tmp/claude-501/s/462651750147/scratchpad/shots'
const Q = process.argv[3] ?? ''
const W = Number(process.argv[4] ?? 1440), H = Number(process.argv[5] ?? 900)
mkdirSync(OUT, { recursive: true })
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: W, height: H } })
const errs: string[] = []
p.on('pageerror', (e) => errs.push(e.message))
p.on('console', (m) => m.type() === 'error' && errs.push(m.text()))
await p.goto(`http://localhost:5173/?e2e=1&as=demo-student@sunshine.demo${Q}`)
await p.waitForFunction(() => Boolean((window as any).__scene && (window as any).__academy), null, { timeout: 90000 })
await p.waitForTimeout(6000)
const views: [string, number, number][] = [['courtyard', 0, 4], ['classroom', 0, -10], ['office', 15, 1], ['library', -12, 13], ['owner', -15, 1], ['luna', -12, -11]]
for (const [name, x, z] of views) {
  await p.evaluate(([x, z]) => (window as any).__academy.go(x, z), [x, z])
  await p.waitForTimeout(2200)
  await p.evaluate('window.__scene.resetFrames()')
  await p.waitForTimeout(1500)
  const f = (await p.evaluate('window.__scene.frames()')) as any
  const info = (await p.evaluate('window.__scene.info()')) as any
  console.log(`${name.padEnd(10)} fps ${f?.fps.toFixed(0)} p95 ${f?.p95.toFixed(1)}ms calls ${info.calls} tris ${info.triangles}`)
  await p.screenshot({ path: `${OUT}/${name}.png` })
}
console.log(errs.length ? 'ERRORS:\n' + [...new Set(errs)].slice(0, 8).join('\n') : 'no page errors')
await b.close()
