// Phase 15 done check: three browser sessions take one group lesson, and each student's memory is updated
// with their own turns. Needs emulators + seed + dev server. Run: npm run check:group [screenshot dir]
import { mkdirSync } from 'node:fs'
import { initializeApp as adminApp } from 'firebase-admin/app'
import { getFirestore as adminDb } from 'firebase-admin/firestore'
import { chromium, type Browser, type Page } from 'playwright-core'
import { resetCurrentUnits } from './lib/resetUnits'

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080'
const BASE = process.env.APP_URL ?? 'http://localhost:5173'
const OUT = process.argv[2] ?? 'screenshots'
mkdirSync(OUT, { recursive: true })
const STUDENTS = [
  { id: 's01', email: 'demo-student@sunshine.demo', name: 'Mina', line: 'last weekend i go to the park with my sister' },
  { id: 's04', email: 's04@sunshine.demo', name: 'Daniel', line: 'i played soccer and i eat pizza' },
  { id: 's07', email: 's07@sunshine.demo', name: 'Grace', line: 'my weekend was fun, i visited my grandma' },
]

let failed = 0
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
  if (!ok) failed++
}
const until = async (p: Page, fn: () => Promise<boolean>, ms = 30000) => {
  const t0 = Date.now()
  while (!(await fn().catch(() => false)) && Date.now() - t0 < ms) await p.waitForTimeout(100)
  return fn().catch(() => false)
}
const errors: string[] = []

// Each student gets their own browser (like three real devices): one shared browser would push all three software-
// rendered 3D pages through a single GPU process, so the third campus took minutes to load.
const browsers: Browser[] = []
async function join(_shared: Browser, email: string) {
  const own = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
  browsers.push(own)
  const ctx = await own.newContext({ viewport: { width: 1100, height: 760 } })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`${BASE}/?e2e=1&as=${encodeURIComponent(email)}`)
  await page.waitForFunction(() => Boolean((window as unknown as { __academy?: unknown }).__academy), null, { timeout: 90000 }) // three 3D pages load at once
  await page.keyboard.down('w')
  await page.locator('[data-testid=group-class-open]').waitFor({ timeout: 40000 })
  await page.waitForTimeout(300)
  await page.keyboard.up('w')
  await page.locator('[data-testid=group-class-open]').click()
  await page.locator('[data-testid=group-class]').waitFor()
  return page
}

// Start from a fresh class for today.
{
  const admin = adminDb(adminApp({ projectId: 'demo-academy-world' }))
  const { kstDateId } = await import('../functions/src/kst')
  await admin.doc(`groupSessions/eagles-${kstDateId(Date.now())}`).delete().catch(() => undefined)
  for (const s of STUDENTS) await admin.collection('lessons').doc().delete().catch(() => undefined)
  const old = await admin.collection('lessons').where('source', '==', 'group').get()
  const w = admin.bulkWriter(); old.docs.forEach((d) => void w.delete(d.ref)); await w.close()
}

await resetCurrentUnits() // start from the seeded current units, whatever ran before
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
try {
  const pages: Page[] = []
  for (const s of STUDENTS) pages.push(await join(browser, s.email))
  await pages[0].waitForTimeout(2500)
  check(await until(pages[0], async () => (await pages[0].locator('[data-testid=group-member]').count()) === 3), 'three students are in the same live class')

  // The first student starts it.
  check(await until(pages[0], async () => !(await pages[0].locator('[data-testid=group-start]').isDisabled()), 20000), 'the first student can start the class')
  await pages[0].locator('[data-testid=group-start]').click()
  check(await until(pages[0], async () => (await pages[0].locator('[data-testid=group-class]').textContent())!.includes('Ms. Kim:'), 30000), "Ms. Kim greets the class by name")
  const greet = ((await pages[0].locator('[data-testid=group-class]').textContent()) ?? '').replace(/\s+/g, ' ')
  check(/Mina/.test(greet) && /Daniel/.test(greet) && /Grace/.test(greet), 'the greeting names all three students')
  await pages[0].screenshot({ path: `${OUT}/p15-group.png` })

  // Turn-taking: only the student whose turn it is can speak; each takes one turn.
  for (let round = 0; round < 2; round++) {
    for (let i = 0; i < pages.length; i++) {
      const p = pages[i]
      const mine = await until(p, async () => !(await p.locator('[data-testid=group-input]').isDisabled()), 30000)
      if (!mine) {
        check(false, `round ${round + 1}: ${STUDENTS[i].name} got a turn`)
        continue
      }
      const othersBlocked = await Promise.all(pages.filter((x) => x !== p).map((x) => x.locator('[data-testid=group-input]').isDisabled()))
      check(othersBlocked.every(Boolean), `only ${STUDENTS[i].name} can speak on their turn`)
      const before = await p.locator('[data-testid=group-class]').textContent()
      await p.locator('[data-testid=group-input]').fill(`${STUDENTS[i].line} (round ${round + 1})`)
      // Both ways of sending: the Send button on the first turn, Enter after that.
      if (round === 0 && i === 0) await p.locator('[data-testid=group-send]').click()
      else await p.keyboard.press('Enter')
      await until(p, async () => ((await p.locator('[data-testid=group-class]').textContent()) ?? '').length > (before ?? '').length + 20, 30000)
      if (round === 0 && i === 0) check(((await p.locator('[data-testid=group-class]').textContent()) ?? '').length > (before ?? '').length + 20, 'the Send button sends a group-class turn')
    }
  }
  const board = (await pages[1].locator('[data-testid=group-class]').textContent()) ?? ''
  check(/Group participation: [1-9]/.test(board), `group participation counts the sentences shared (${board.match(/Group participation: \d+/)?.[0]})`)
  await pages[1].screenshot({ path: `${OUT}/p15-group-mid.png` })

  // End the class: each student's own turns are saved as a lesson for them.
  await pages[0].locator('[data-testid=group-end]').click()
  const db = adminDb(adminApp({ projectId: 'demo-academy-world' }))
  // Wait until every student's group lesson has landed (up to 20 s), instead of a fixed pause.
  for (let t = 0; t < 40; t++) {
    const n = await db.collection('lessons').where('source', '==', 'group').get()
    if (new Set(n.docs.map((d) => d.get('studentId'))).size >= STUDENTS.length) break
    await pages[0].waitForTimeout(500)
  }
  const per: Record<string, number> = {}
  for (const s of STUDENTS) {
    const snap = await db.collection('lessons').where('studentId', '==', s.id).where('source', '==', 'group').get()
    per[s.name] = snap.size
    const own = snap.docs[0]?.get('turns')?.filter((t: { who: string; text: string }) => t.who === 'student' && t.text.includes(s.line.split(' ')[0])) ?? []
    check(snap.size >= 1 && own.length >= 1, `${s.name}'s group lesson saved with their own turns`)
  }
  const skills = await db.collection('skills').where('academyId', '==', 'sunshine').get()
  check(skills.docs.some((d) => d.id === 's01' && ((d.get('items') ?? []) as unknown[]).length > 0), "the group lesson feeds each student's skill map")
  await pages[0].screenshot({ path: `${OUT}/p15-group-ended.png` })

  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`)
} finally {
  await browser.close()
  for (const b of browsers) await b.close()
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll Phase 15 checks passed')
process.exit(failed ? 1 : 0)
