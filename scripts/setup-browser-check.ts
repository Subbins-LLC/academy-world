// Phase 9 done check: from an empty academy to a student taking a lesson in under 5 minutes, without demo data.
// Also: CSV import, invite links for a parent who then sees their child. (Rules tests separately prove isolation.)
// Needs emulators + dev server. Run: npm run check:setup [screenshot dir]   (APP_URL=... for live)
import { mkdirSync } from 'node:fs'
import { chromium, type Browser, type Page } from 'playwright-core'

const BASE = process.env.APP_URL ?? 'http://localhost:5173'
const OUT = process.argv[2] ?? 'screenshots'
mkdirSync(OUT, { recursive: true })
const RUN = Date.now().toString(36)

let failed = 0
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
  if (!ok) failed++
}
const until = async (p: Page, fn: () => Promise<boolean>, ms = 25000) => {
  const t0 = Date.now()
  while (!(await fn().catch(() => false)) && Date.now() - t0 < ms) await p.waitForTimeout(100)
  return fn().catch(() => false)
}
const errors: string[] = []
async function fresh(browser: Browser, url: string) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {})
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(url)
  return page
}

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
const t0 = Date.now()
try {
  // ---- The owner signs up from empty ----
  const owner = await fresh(browser, `${BASE}/?e2e=1`)
  await owner.locator('[data-testid=start-academy]').click()
  await owner.locator('[data-testid=su-academy]').fill(`Bright Path Academy ${RUN}`)
  await owner.locator('[data-testid=su-owner]').fill('Pat Owner')
  await owner.locator('[data-testid=su-email]').fill(`owner-${RUN}@example.test`)
  await owner.locator('[data-testid=su-password]').fill('test-password-1')
  await owner.locator('[data-testid=su-submit]').click()
  check(await until(owner, async () => (await owner.locator('[data-testid=setup-panel]').count()) > 0, 40000), 'new academy created; the owner lands in setup')
  check(await until(owner, async () => ((await owner.locator('[data-testid=launch-progress]').textContent()) ?? '').replace(/\s/g, '') === '0/5', 10000),
    'the launch checklist starts at 0 / 5')

  // Settings: name the AI teacher
  await owner.locator('[data-testid=set-teacher-name]').fill('Ms. Rivera')
  await owner.locator('[data-testid=set-look]').selectOption('teacher-b')
  await owner.locator('[data-testid=set-save]').click()
  check(await until(owner, async () => (await owner.locator('[data-testid=set-saved]').count()) > 0), 'settings saved (AI teacher "Ms. Rivera", look B)')

  // A class
  await owner.locator('[data-testid=setup-tab-classes]').click()
  await owner.locator('[data-testid=cls-name]').fill('Starfish')
  await owner.locator('[data-testid=cls-level]').selectOption('A1')
  await owner.locator('[data-testid=cls-add]').click()
  check(await until(owner, async () => (await owner.locator('[data-testid=cls-row]').count()) === 1), 'class "Starfish" added')

  // A student by form, then a parent and a teacher by CSV
  await owner.locator('[data-testid=setup-tab-people]').click()
  await owner.locator('[data-testid=pp-name]').fill('Jiho Park')
  await owner.locator('[data-testid=pp-class]').selectOption({ label: 'Starfish' })
  await owner.locator('[data-testid=pp-add]').click()
  check(await until(owner, async () => (await owner.locator('[data-testid=pp-invite][data-name="Jiho Park"]').count()) > 0), 'student added; invite link shown')
  await owner.locator('[data-testid=pp-csv]').fill('role,name,class or child\nparent, Minji Park, Jiho Park\nteacher, Mr. Lee')
  await owner.locator('[data-testid=pp-import]').click()
  check(await until(owner, async () => (await owner.locator('[data-testid=pp-invite]').count()) === 3), 'CSV import adds a parent and a teacher with invite links')
  await owner.screenshot({ path: `${OUT}/p9-people.png` })
  const studentCode = await owner.locator('[data-testid=pp-invite][data-name="Jiho Park"]').getAttribute('data-code')
  const parentCode = await owner.locator('[data-testid=pp-invite][data-name="Minji Park"]').getAttribute('data-code')

  // Printable student cards: a QR code per student that opens their own link (kids often have no email).
  await owner.locator('[data-testid=print-student-cards]').click()
  const cardOk = await until(owner, async () => (await owner.locator('[data-testid=invite-card] img').count()) === 1
    && ((await owner.locator('[data-testid=invite-card] img').getAttribute('src')) ?? '').startsWith('data:image/png'), 15000)
  const cardText = (await owner.locator('[data-testid=invite-card]').first().textContent()) ?? ''
  check(cardOk && cardText.includes('Jiho Park') && cardText.includes(`/join/${studentCode}`), "printable student card with a QR code for the student's own link")
  await owner.screenshot({ path: `${OUT}/p9-cards.png` })
  await owner.locator('[data-testid=cards-close]').click()

  // ---- The student opens the invite link and takes a lesson ----
  const student = await fresh(browser, `${BASE}/join/${studentCode}?e2e=1`)
  await student.locator('[data-testid=join-btn]').click({ timeout: 20000 })
  await student.waitForFunction(() => (window as unknown as { __academy?: unknown }).__academy, null, { timeout: 60000 })
  await student.keyboard.down('w')
  await student.locator('[data-testid=start-lesson]').waitFor({ timeout: 40000 })
  await student.waitForTimeout(400)
  await student.keyboard.up('w')
  await student.locator('[data-testid=start-lesson]').click()
  await student.locator('[data-testid=lt-unit], [data-testid=lt-placement]').first().click() // lesson chooser (Phase 11)
  const greeted = await until(student, async () => ((await student.locator('[data-testid=transcript]').textContent()) ?? '').length > 60, 30000)
  await student.waitForTimeout(2000)
  const greeting = ((await student.locator('[data-testid=transcript]').textContent()) ?? '').replace(/\s+/g, ' ')
  console.log(`      greeting: ${greeting.slice(0, 220)}`)
  check(greeted && /Jiho/.test(greeting) && /Ms\. Rivera/.test(greeting), "the new student's lesson starts: greeted by name by the academy's own AI teacher")
  await student.locator('[data-testid=type-box]').fill('i like cats')
  await student.keyboard.press('Enter')
  check(await until(student, async () => ((await student.locator('[data-testid=transcript]').textContent()) ?? '').split('Ms. Rivera:').length > 2, 20000), 'the teacher answers the student')
  await student.screenshot({ path: `${OUT}/p9-new-student-lesson.png` })
  const totalS = (Date.now() - t0) / 1000
  check(totalS < 300, `from empty academy to a student's lesson in ${totalS.toFixed(0)} s (< 5 minutes)`)

  // The owner's launch checklist ticks off each step as it happens (the unit step is left for the units check).
  // The collapsed checklist shows the progress line only; expand it to read each step's tick.
  const doneIds = async () => {
    const out: string[] = []
    for (const id of ['teacher', 'class', 'students', 'unit', 'joined']) if ((await owner.getAttribute(`[data-testid=launch-${id}]`, 'data-done', { timeout: 1000 }).catch(() => null)) === 'true') out.push(id)
    return out
  }
  check(await until(owner, async () => (await doneIds()).join() === 'teacher,class,students,joined', 15000),
    `the launch checklist shows teacher, class, students and "a student joined" done (${(await doneIds()).join(', ')}; ${((await owner.locator('[data-testid=launch-progress]').textContent()) ?? '').trim()})`)

  // ---- Lost device: the owner makes a new link for the student who joined (Setup → People → New link) ----
  owner.on('dialog', (d) => void d.accept())
  await owner.locator('[data-testid=setup-tab-people]').click().catch(() => undefined)
  const jiho = owner.locator('[data-testid=pp-invite][data-name="Jiho Park"]')
  await jiho.locator('[data-testid=pp-reissue]').click({ timeout: 10000 })
  check(await until(owner, async () => (await owner.locator('[data-testid=pp-new-link]').count()) === 1 && (await jiho.count()) === 1, 15000),
    `"New link" replaces the joined student's link (one current link for Jiho, marked "${((await owner.locator('[data-testid=pp-new-link]').textContent().catch(() => '')) ?? '').trim()}")`)

  // ---- The parent joins and sees their child ----
  // One person, one tab: close the owner's and student's campus pages first (several 3D pages at once starve
  // headless software rendering of animation frames, which is not what a real parent's browser sees).
  await owner.context().close()
  await student.context().close()
  const parent = await fresh(browser, `${BASE}/join/${parentCode}?e2e=1`)
  await parent.locator('[data-testid=join-btn]').click({ timeout: 20000 })
  await parent.locator('[data-testid=hud-parent-view]').click({ timeout: 60000 })
  check(await until(parent, async () => ((await parent.locator('[data-testid=parent-view]').textContent()) ?? '').includes('Jiho Park')), 'the parent joins by link and sees their child')

  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`)
} finally {
  await browser.close()
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll Phase 9 checks passed')
process.exit(failed ? 1 : 0)
