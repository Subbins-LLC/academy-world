// Phase 4 done check: a parent books a trial in chat and it shows on the schedule and the owner's board within seconds;
// one click writes all 20 reports in both languages. Two browsers: the owner watches while the parent chats.
// Needs emulators + seed + dev server. Run: npm run check:office [screenshot dir]
import { mkdirSync } from 'node:fs'
import { getApps, initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { chromium, type Browser, type Page } from 'playwright-core'

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080'
const URL = (process.env.APP_URL ?? 'http://localhost:5173') + '/?e2e=1'
const LIVE = !URL.includes('localhost')
const OUT = process.argv[2] ?? 'screenshots'
mkdirSync(OUT, { recursive: true })
const CHILD = 'Leo'

let failed = 0
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
  if (!ok) failed++
}
const until = async (p: Page, fn: () => Promise<boolean>, ms = 20000) => {
  const t0 = Date.now()
  while (!(await fn().catch(() => false)) && Date.now() - t0 < ms) await p.waitForTimeout(100)
  return fn().catch(() => false)
}
const text = (p: Page, sel: string) => p.locator(sel).first().textContent({ timeout: 1000 }).catch(() => '').then((x) => x ?? '')

async function login(browser: Browser, who: 'Parent' | 'Academy Owner') {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`${who}: ${e.message}`))
  await page.goto(URL)
  await page.getByRole('button', { name: who, exact: true }).click()
  await page.waitForFunction(() => (window as unknown as { __academy?: unknown }).__academy, null, { timeout: 30000 })
  return page
}

const errors: string[] = []
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
try {
  // Owner opens the board and keeps watching
  const owner = await login(browser, 'Academy Owner')
  await owner.locator('[data-testid=hud-owner-board]').click()
  await owner.locator('[data-testid=owner-board]').waitFor()
  await until(owner, async () => (await owner.locator('[data-testid=trial-row]').count()) > 0)
  const trialsBefore = await owner.locator('[data-testid=trial-row]').count()
  check(trialsBefore >= 1, `owner's board loads (${trialsBefore} trial booking already)`)
  await owner.screenshot({ path: `${OUT}/p4-1-owner-board.png` })

  // AI speed card (Phase 17): a live "measure now" ping to the teacher model
  check((await owner.locator('[data-testid=speed-card]').count()) > 0, 'the board shows the AI speed card')
  await owner.locator('[data-testid=speed-card] button').click()
  check(await until(owner, async () => /\d+\.\ds/.test(await text(owner, '[data-testid=speed-ping]')), 20000), 'measure-now shows a live teacher-model latency')

  // Parent walks into the front office and chats with Sunny
  const parent = await login(browser, 'Parent')
  const pos = () => parent.evaluate('window.__academy.pos()') as Promise<[number, number]>
  await parent.keyboard.down('w')
  // Generous limits: under a full sweep the software-rendered campus walks slowly (the prompt does appear; 20 s was
  // too tight on a busy machine).
  await until(parent, async () => (await pos())[1] <= 1.2, 45000)
  await parent.keyboard.up('w')
  await parent.keyboard.down('d')
  await until(parent, async () => (await parent.locator('[data-testid=open-desk]').count()) > 0, 45000)
  await parent.keyboard.up('d')
  check(await parent.locator('[data-testid=open-desk]').isVisible(), 'parent walks up to the front desk: "Chat with Sunny" appears')
  await parent.locator('[data-testid=open-desk]').click()
  await parent.locator('[data-testid=desk-chat]').waitFor()

  const ask = async (msg: string) => {
    const n = await parent.locator('[data-testid=desk-chat] .bg-slate-100').count()
    await parent.locator('[data-testid=desk-input]').fill(msg)
    await parent.keyboard.press('Enter')
    const t0 = Date.now()
    await until(parent, async () => (await parent.locator('[data-testid=desk-chat] .bg-slate-100').count()) > n && !(await parent.getByText('is typing').count()), 20000)
    const reply = (await parent.locator('[data-testid=desk-chat] .bg-slate-100').last().textContent()) ?? ''
    console.log(`      parent: "${msg}"\n      Sunny (${Date.now() - t0} ms): ${reply.trim()}`)
  }
  await ask(`Hi! Can I book a free trial class for my son ${CHILD}? He is 9. Any day this week is fine, the earliest time please.`)
  if (!(await parent.locator('[data-testid=desk-done]').count())) await ask('Yes, please book that.')
  const bookedAt = Date.now()
  check((await parent.locator('[data-testid=desk-done]').count()) > 0, `front desk books the trial: ${(await text(parent, '[data-testid=desk-done]')).trim()}`)
  await parent.waitForTimeout(700)
  await parent.screenshot({ path: `${OUT}/p4-2-desk-chat-handoff.png` })
  await parent.waitForTimeout(1200)
  check((await parent.locator('[data-testid=bubble-billing]').count()) > 0, "hand-off: billing's speech bubble confirms the job in the office")
  await parent.screenshot({ path: `${OUT}/p4-3-billing-bubble.png` })

  // Owner's board updates by itself
  const onBoard = await until(owner, async () => (await owner.locator('[data-testid=trial-row]', { hasText: CHILD }).count()) > 0, 10000)
  const boardMs = Date.now() - bookedAt
  check(onBoard && boardMs < 12000, `trial shows on the owner's board within seconds (${boardMs} ms after booking)`)
  check((await owner.locator('[data-testid=schedule-change]', { hasText: CHILD }).count()) > 0, 'trial shows on the schedule')
  check((await text(owner, '[data-testid=staff-log]')).includes('Handed off to billing'), "owner's board logs the hand-off to billing")
  await owner.screenshot({ path: `${OUT}/p4-4-owner-board-updated.png` })

  // One click: all 20 reports in English and Korean
  const t0 = Date.now()
  await owner.locator('[data-testid=write-reports]').click()
  const done = await until(owner, async () => (await text(owner, '[data-testid=board-result]')).includes('20/20'), 90000)
  const reportMs = Date.now() - t0
  check(done, `one click writes all 20 reports (${(reportMs / 1000).toFixed(1)} s): ${(await text(owner, '[data-testid=board-result]')).trim()}`)
  if (!LIVE) {
    // Local run: check every report in the emulator database.
    if (!getApps().length) initializeApp({ projectId: 'demo-academy-world' })
    const reps = await getFirestore().collection('reports').where('academyId', '==', 'sunshine').get()
    const latestWeek = reps.docs.map((d) => d.get('week') as string).sort().pop()
    const thisWeek = reps.docs.filter((d) => d.get('week') === latestWeek)
    const bothLangs = thisWeek.filter((d) => (d.get('en') as string)?.length > 40 && /[가-힣]/.test(d.get('ko') as string))
    check(thisWeek.length === 20 && bothLangs.length === 20, `database: ${bothLangs.length}/20 reports have English and Korean (${latestWeek})`)
  } else {
    // Live run: the owner's board counts this week's reports from the live database.
    check((await text(owner, '[data-testid=reports-count]')).startsWith('20/20'), `owner's board: ${(await text(owner, '[data-testid=reports-count]')).trim()}`)
  }
  await owner.locator('[data-testid=owner-board] button', { hasText: 'Mina Park' }).first().click()
  await owner.waitForTimeout(500)
  const shownReport = await text(owner, '[data-testid=owner-board]')
  check((shownReport.match(/[가-힣]/g)?.length ?? 0) >= 20 && /Ms\. Kim[^.]{0,20}AI teacher/i.test(shownReport), 'a report shows in English and Korean, signed by the AI teacher')
  await owner.screenshot({ path: `${OUT}/p4-5-reports.png` })

  // The parent sees their child's report
  await parent.locator('[data-testid=hud-parent-view]').click()
  check(await until(parent, async () => (await text(parent, '[data-testid=parent-report]')).length > 40, 10000), "parent view shows this week's report")
  await parent.screenshot({ path: `${OUT}/p4-6-parent-view.png` })

  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`)
} finally {
  await browser.close()
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll Phase 4 checks passed')
process.exit(failed ? 1 : 0)
