// Wayfinding check: each role sees "Where to go", and "Take me there" walks the avatar to the right place,
// where the place's action button appears (lesson, front desk chat, owner's board, teacher's room).
// Needs emulators + seed + dev server. Run: npx tsx scripts/guide-browser-check.ts [screenshot dir]
import { mkdirSync } from 'node:fs'
import { chromium, type Page } from 'playwright-core'

const BASE = process.env.APP_URL ?? 'http://localhost:5173'
const OUT = process.argv[2] ?? 'screenshots'
mkdirSync(OUT, { recursive: true })
let failed = 0
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
  if (!ok) failed++
}
const errors: string[] = []
const until = async (p: Page, fn: () => Promise<boolean>, ms = 15000) => {
  const t0 = Date.now()
  while (!(await fn().catch(() => false)) && Date.now() - t0 < ms) await p.waitForTimeout(150)
  return fn().catch(() => false)
}

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
async function open(as: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto(`${BASE}/?e2e=1&as=${encodeURIComponent(as)}`)
  await p.locator('[data-testid=guide]').waitFor({ timeout: 40000 })
  return p
}

try {
  const cases = [
    { as: 'demo-student@sunshine.demo', role: 'student', place: 'teacher', action: 'start-lesson' },
    { as: 'demo-parent@sunshine.demo', role: 'parent', place: 'desk', action: 'open-desk' },
    { as: 'demo-owner@sunshine.demo', role: 'owner', place: 'ownerBoard', action: 'open-board' },
    { as: 'demo-teacher@sunshine.demo', role: 'teacher', place: 'teacherDesk', action: 'open-teacher-room' },
  ]
  for (const c of cases) {
    const p = await open(c.as)
    const first = p.locator('[data-testid=guide] [data-testid^=go-]').first()
    check((await first.getAttribute('data-testid')) === `go-${c.place}`, `${c.role}: "Where to go" puts ${c.place} first`)
    await p.screenshot({ path: `${OUT}/guide-${c.role}-start.png` })
    const t0 = Date.now()
    await p.locator(`[data-testid=go-${c.place}]`).click()
    const arrived = await p.locator(`[data-testid=${c.action}]`).waitFor({ timeout: 25000 }).then(() => true, () => false)
    check(arrived, `${c.role}: "Take me there" walks to ${c.place} and its action appears (${((Date.now() - t0) / 1000).toFixed(1)} s)`)
    await p.screenshot({ path: `${OUT}/guide-${c.role}-arrived.png` })
    await p.context().close()
  }
  // The owner's guide only offers places where an owner can actually do something: no "Talk to Ms. Kim" (lessons are
  // for students), and "Ask Sunny at the front desk" works for the owner too.
  {
    const p = await open('demo-owner@sunshine.demo')
    const places = (await p.locator('[data-testid=guide] [data-testid^=go-]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid'))))
    check(!places.includes('go-teacher') && places.includes('go-desk') && places.includes('go-teacherDesk'), `owner: "Where to go" lists the board, the front desk and the teacher's room, never a lesson (${places.join(', ')})`)
    await p.locator('[data-testid=go-desk]').click()
    const arrived = await p.locator('[data-testid=open-desk]').waitFor({ timeout: 25000 }).then(() => true, () => false)
    check(arrived, 'owner: walking to the front desk shows "Chat with Sunny"')
    if (arrived) {
      await p.locator('[data-testid=open-desk]').click()
      await p.locator('[data-testid=desk-input]').fill('How much are classes?')
      await p.locator('[data-testid=desk-send]').click()
      await p.waitForTimeout(400)
      const answered = await until(p, async () => !/is typing/.test((await p.locator('[data-testid=desk-chat]').innerText().catch(() => '')) ?? '') && (await p.locator('[data-testid=desk-chat] .bg-slate-100').count()) >= 2, 40000)
      const reply = answered ? ((await p.locator('[data-testid=desk-chat] .bg-slate-100').last().textContent()) ?? '') : ''
      check(answered && /280,000|KRW|won|₩/.test(reply), `owner: Sunny answers the owner's question ("${reply.slice(0, 80)}")`)
    }
    await p.context().close()
  }
  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`)
} finally {
  await browser.close()
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll wayfinding checks passed')
process.exit(failed ? 1 : 0)
