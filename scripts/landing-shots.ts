// Scrolls the landing page on desktop and phone and screenshots each screenful. npx tsx scripts/landing-shots.ts <outDir>
import { chromium } from 'playwright-core'
const OUT = process.argv[2]
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] })
for (const [w, h, name] of [[1440, 900, 'desk'], [390, 844, 'phone']] as const) {
  const p = await b.newPage({ viewport: { width: w, height: h } })
  const errs: string[] = []
  p.on('pageerror', (e) => errs.push(e.message))
  await p.goto('http://localhost:5173/')
  await p.waitForTimeout(3500)
  await p.screenshot({ path: `${OUT}/${name}-0.png` })
  const total = await p.evaluate(() => document.querySelector('.overflow-y-auto')!.scrollHeight)
  let i = 1
  for (let y = h * 0.9; y < total; y += h * 0.9) {
    await p.evaluate((y) => document.querySelector('.overflow-y-auto')!.scrollTo(0, y), y)
    await p.waitForTimeout(900)
    await p.screenshot({ path: `${OUT}/${name}-${i++}.png` })
  }
  console.log(name, 'height', total, 'shots', i, errs.join('|'))
  await p.close()
}
await b.close()
