import { chromium } from 'playwright-core'
const URL = process.argv[2] ?? 'https://academy-world-subbins.web.app/'
const b = await chromium.launch({ channel: 'chrome', headless: true })
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
const p = await ctx.newPage()
const cdp = await ctx.newCDPSession(p)
await cdp.send('Network.enable')
// Lighthouse's mobile throttling: ~1.6 Mbps down, 150 ms RTT; 4x CPU slowdown.
await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6 * 1024 * 1024 / 8, uploadThroughput: 750 * 1024 / 8 })
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
const t0 = Date.now()
const reqs: string[] = []
p.on('requestfinished', (r) => reqs.push(`${((Date.now() - t0) / 1000).toFixed(1)}s ${r.url().replace(/^https:\/\/[^/]+/, '').slice(0, 70)}`))
await p.goto(URL, { waitUntil: 'commit' })
await p.locator('h1').first().waitFor({ timeout: 120000 })
console.log('h1 visible at', ((Date.now() - t0) / 1000).toFixed(1), 's')
await p.waitForTimeout(15000)
console.log(reqs.slice(0, 30).join('\n'))
await b.close()
