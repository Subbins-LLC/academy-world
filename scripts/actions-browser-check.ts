// Every-action check: the user actions no other check performs, on the device where people do them.
// Public pages: language toggles, sign-in/sign-up cancel, a bad invite link, an unknown address.
// Phone (student): the ⋯ menu (sound, language, tap outside, sign out), the d-pad in all four directions,
// tap-to-walk, the guide card, the mission chip and look, closing the lesson chooser, ending a lesson,
// Close and New lesson on the scorecard, turning the phone mid-lesson, and reloading mid-lesson.
// Desktop (parent): switching children, the report in Korean, the certificate, the front desk from the
// report, a suggested question, typing to Sunny, the skill map. Desktop (owner): every panel's close
// button and Escape, every setup tab, saving settings, adding a class, invite cards, cancelling a delete,
// opening a parent report, editing a unit, and a teacher note from writing to done.
// Needs emulators + seed + dev server. Run: npm run check:actions [screenshot dir]
import { mkdirSync } from 'node:fs'
import { getApps, initializeApp as adminInit } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core'
import { DEMO_ACCOUNTS } from '../src/lib/demoAccounts'

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080'
const BASE = process.env.APP_URL ?? 'http://localhost:5173'
const OUT = process.argv[2] ?? 'screenshots/actions'
const ACADEMY = 'sunshine'
mkdirSync(OUT, { recursive: true })

let failed = 0
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
  if (!ok) failed++
}
const until = async (p: Page, fn: () => Promise<boolean>, ms = 20000) => {
  const t0 = Date.now()
  while (!(await fn().catch(() => false)) && Date.now() - t0 < ms) await p.waitForTimeout(120)
  return fn().catch(() => false)
}
const body = (p: Page) => p.locator('body').innerText().catch(() => '')
const hangul = async (p: Page) => (((await body(p)).match(/[가-힣]/g) ?? []).length)
const count = (p: Page, sel: string) => p.locator(sel).count()
const visible = (p: Page, sel: string) => p.locator(sel).first().isVisible().catch(() => false)

if (!getApps().length) adminInit({ projectId: 'demo-academy-world' })
const db = getFirestore()
const academyRef = db.doc(`academies/${ACADEMY}`)

const errors: string[] = []
const browser: Browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }
const DESKTOP = { viewport: { width: 1366, height: 860 } }

async function open(opts: object, path: string): Promise<[BrowserContext, Page]> {
  const ctx = await browser.newContext({ ...opts, permissions: ['clipboard-read', 'clipboard-write'] })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(`${path}: ${e.message}`))
  await p.goto(`${BASE}${path}`)
  return [ctx, p]
}
const inGame = (p: Page) => p.waitForFunction(() => Boolean((window as unknown as { __scene?: unknown; __academy?: unknown }).__scene && (window as unknown as { __academy?: unknown }).__academy), null, { timeout: 90000 })
const pos = (p: Page) => p.evaluate(() => (window as unknown as { __academy: { pos: () => [number, number] } }).__academy.pos())
const asRole = (role: keyof typeof DEMO_ACCOUNTS) => `/?e2e=1&as=${encodeURIComponent(DEMO_ACCOUNTS[role].email)}`

try {
  // ---------------- Public pages ----------------
  {
    const [ctx, p] = await open(DESKTOP, '/')
    await p.locator('[data-testid=open-signin]').waitFor()
    const k0 = await hangul(p)
    await p.locator('[data-testid=lang-toggle]').click()
    check(await until(p, async () => (await hangul(p)) > k0 + 40, 5000), 'landing: 한국어 switches the page to Korean')
    await p.locator('[data-testid=lang-toggle]').click()
    check(await until(p, async () => (await hangul(p)) <= k0 + 2, 5000), 'landing: English switches it back')

    await p.locator('[data-testid=open-signin]').click()
    check(await visible(p, '[data-testid=signin]'), 'landing: Sign in opens the sign-in form')
    await p.locator('[data-testid=si-cancel]').click()
    check(await until(p, async () => (await count(p, '[data-testid=signin]')) === 0, 3000), 'landing: Cancel closes the sign-in form')

    await p.locator('[data-testid=start-academy]').click()
    check(await visible(p, '[data-testid=signup]'), 'landing: "Start your free pilot" opens sign-up')
    await p.locator('[data-testid=su-academy]').fill('Test Academy')
    await p.locator('[data-testid=su-owner]').fill('Test Owner')
    await p.locator('[data-testid=su-email]').fill('not-an-email')
    await p.locator('[data-testid=su-password]').fill('123')
    check(await p.locator('[data-testid=su-submit]').isDisabled(), 'sign-up: a bad email and short password keep "Create" disabled')
    await p.locator('[data-testid=su-email]').fill(DEMO_ACCOUNTS.owner.email)
    await p.locator('[data-testid=su-password]').fill('a-long-enough-password')
    await p.locator('[data-testid=su-submit]').click()
    check(await until(p, async () => /already has an account/.test(await p.locator('[data-testid=signup]').innerText()), 10000) && !/auth\/|Firebase/.test(await p.locator('[data-testid=signup]').innerText()), 'sign-up: an email that already has an account gets a plain "Sign in instead" message')
    await p.locator('[data-testid=su-cancel]').click()
    check(await until(p, async () => (await count(p, '[data-testid=signup]')) === 0, 3000), 'sign-up: Cancel closes the form')

    await p.locator('[data-testid=open-signin]').click()
    await p.locator('[data-testid=si-email]').fill('demo-owner@sunshine.demo')
    check(await p.locator('[data-testid=si-submit]').isDisabled(), 'sign-in: Sign in stays disabled until a password is typed')
    await ctx.close()
  }
  for (const [path, testid] of [['/pricing', 'pricing-page'], ['/built', 'built-page'], ['/privacy', 'privacy-page']] as const) {
    const [ctx, p] = await open(DESKTOP, path)
    await p.locator(`[data-testid=${testid}]`).waitFor()
    const k0 = await hangul(p)
    await p.locator('[data-testid=lang-toggle]').click()
    check(await until(p, async () => (await hangul(p)) > k0 + 40, 5000), `${path}: the language button switches the page to Korean`)
    await ctx.close()
  }
  {
    const [ctx, p] = await open(DESKTOP, '/privacy')
    await p.locator('[data-testid=back-home]').click()
    check(await until(p, async () => new URL(p.url()).pathname === '/' && (await count(p, '[data-testid=open-signin]')) > 0, 8000), '/privacy: "← Academy World" goes back to the home page')
    await ctx.close()
  }
  {
    const [ctx, p] = await open(PHONE, '/join/NOTAREALCODE')
    await p.locator('[data-testid=join]').waitFor()
    const shown = await until(p, async () => !/loading|불러오는/i.test(await p.locator('[data-testid=join]').innerText()) && (await p.locator('[data-testid=join]').innerText()).trim().length > 5, 15000)
    const txt = await p.locator('[data-testid=join]').innerText()
    console.log(`      bad invite link shows: ${txt.trim().slice(0, 90)}`)
    check(shown && (await count(p, '[data-testid=join-btn]')) === 0 && (await count(p, '[data-testid=join-error]')) > 0 && !/\[\d{3}\]|functions\//.test(txt), 'a wrong invite link shows a plain message and a way home (no spinner, no error code)')
    await ctx.close()
  }
  {
    const [ctx, p] = await open(PHONE, '/no-such-page')
    // Since Dec 19 an unknown address says so (in both languages) instead of passing for the home page; Home is one tap.
    check(await until(p, async () => (await count(p, '[data-testid=not-found]')) > 0 && (await count(p, '[data-testid=not-found-home]')) > 0, 10000), 'an unknown address shows "Page not found" with a way home, not a blank screen')
    await p.locator('[data-testid=not-found-home]').click()
    check(await until(p, async () => (await count(p, '[data-testid=open-signin]')) > 0, 10000), '…and Home opens the home page')
    await ctx.close()
  }

  // ---------------- Phone: student ----------------
  {
    const [ctx, p] = await open(PHONE, asRole('student'))
    await inGame(p)
    await p.waitForTimeout(1200)

    // The ⋯ menu
    await p.locator('[data-testid=hud-menu]').click()
    check(await visible(p, '[data-testid=hud-menu-list]'), 'phone: ⋯ opens the menu (name, sound, language, sign out)')
    await p.mouse.click(200, 520) // tap the campus
    check(await until(p, async () => (await count(p, '[data-testid=hud-menu-list]')) === 0, 3000), 'phone: tapping outside closes the menu')
    await p.locator('[data-testid=hud-menu]').click()
    await p.locator('[data-testid=mute-phone]').click()
    check(await until(p, async () => (await p.locator('[data-testid=hud-menu]').innerText()).includes('🔇'), 3000), 'phone: "Turn sounds off" mutes (the menu button shows 🔇)')
    await p.reload()
    await inGame(p)
    check((await p.locator('[data-testid=hud-menu]').innerText()).includes('🔇'), 'phone: muting is remembered after reload')
    await p.locator('[data-testid=hud-menu]').click()
    await p.locator('[data-testid=mute-phone]').click()
    check(await until(p, async () => !(await p.locator('[data-testid=hud-menu]').innerText()).includes('🔇'), 3000), 'phone: "Turn sounds on" unmutes')
    await p.locator('[data-testid=hud-menu]').click()
    await p.locator('[data-testid=menu-lang]').click()
    check(await until(p, async () => (await hangul(p)) > 10, 4000), 'phone: 한국어 in the menu switches the academy to Korean')
    await p.locator('[data-testid=hud-menu]').click()
    await p.locator('[data-testid=menu-lang]').click()
    check(await until(p, async () => (await hangul(p)) < 6, 4000), 'phone: English in the menu switches back')

    // The d-pad, all four directions
    for (const [pad, axis, sign] of [['pad-up', 1, -1], ['pad-down', 1, 1], ['pad-left', 0, -1], ['pad-right', 0, 1]] as const) {
      const before = await pos(p)
      const box = (await p.locator(`[data-testid=${pad}]`).boundingBox())!
      await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await p.locator(`[data-testid=${pad}]`).dispatchEvent('pointerdown', { pointerType: 'touch', isPrimary: true })
      await p.waitForTimeout(500)
      await p.locator(`[data-testid=${pad}]`).dispatchEvent('pointerup', { pointerType: 'touch', isPrimary: true })
      await p.waitForTimeout(200)
      const after = await pos(p)
      const d = (after[axis] - before[axis]) * sign
      check(d > 0.4, `phone: holding ${pad.replace('pad-', '')} on the d-pad walks that way (${d.toFixed(2)} m)`)
    }

    // Tap the ground to walk
    {
      const before = await pos(p)
      await p.touchscreen.tap(195, 400) // open ground below the guide card (the guide grew with the shared-demo notice)
      await p.waitForTimeout(1500)
      const after = await pos(p)
      check(Math.hypot(after[0] - before[0], after[1] - before[1]) > 0.8, 'phone: tapping the ground walks there')
    }

    // Guide card: More places, collapse, expand
    const rows0 = await count(p, '[data-testid^=go-]')
    await p.locator('[data-testid=guide-more]').click()
    check(await until(p, async () => (await count(p, '[data-testid^=go-]')) > rows0, 3000), 'phone: "+ More places" shows the other places')
    await p.locator('[data-testid=guide-toggle]').click()
    check(await until(p, async () => (await count(p, '[data-testid^=go-]')) === 0, 3000), 'phone: tapping "Where to go" folds the guide away')
    await p.locator('[data-testid=guide-toggle]').click()
    check(await until(p, async () => (await count(p, '[data-testid^=go-]')) > 0, 3000), 'phone: tapping it again opens it')

    // Mission chip, card, look, close
    await p.locator('[data-testid=mission-chip]').click()
    check(await visible(p, '[data-testid=mission-card]'), 'phone: the mission chip opens the mission card')
    const sid = (await db.collection('students').where('name', '==', 'Mina Park').limit(1).get()).docs[0]?.id
    const cos = p.locator('[data-testid^=cosmetic-]')
    if ((await cos.count()) > 1) {
      await cos.nth(1).click()
      check(await until(p, async () => Boolean(sid) && ((await db.doc(`streaks/${sid}`).get()).get('cosmetic') ?? 'none') !== 'none', 6000), 'phone: picking a look saves it')
      await p.locator('[data-testid=cosmetic-none]').click()
      await until(p, async () => ((await db.doc(`streaks/${sid}`).get()).get('cosmetic') ?? 'none') === 'none', 6000)
    }
    await p.locator('[data-testid=mission-close]').click()
    check(await until(p, async () => (await count(p, '[data-testid=mission-card]')) === 0 && (await count(p, '[data-testid=mission-chip]')) > 0, 3000), 'phone: ✕ folds the card back into the chip')

    // Lesson chooser: close
    await p.locator('[data-testid=go-teacher]').click()
    await p.locator('[data-testid=start-lesson]').waitFor({ timeout: 60000 })
    await p.locator('[data-testid=start-lesson]').click()
    await p.locator('[data-testid=lesson-chooser]').waitFor()
    await p.locator('[data-testid=chooser-close]').click()
    check(await until(p, async () => (await count(p, '[data-testid=lesson-chooser]')) === 0 && (await count(p, '[data-testid=start-lesson]')) > 0, 3000), 'phone: ✕ closes the lesson chooser')

    // A lesson: hint, turn the phone, end, scorecard Close; then New lesson
    await p.locator('[data-testid=start-lesson]').click()
    await p.locator('[data-testid=lt-free]').click()
    await until(p, async () => (await count(p, '[data-testid=hint]')) > 0, 40000)
    await until(p, async () => (await p.getAttribute('[data-testid=lesson-phase]', 'data-phase')) !== 'thinking', 20000)
    await p.locator('[data-testid=hint]').first().click()
    check(await until(p, async () => /You:|나:/.test(await p.locator('[data-testid=transcript]').innerText()), 15000), 'phone lesson: tapping a sample reply sends it')
    await p.setViewportSize({ width: 844, height: 390 })
    await p.waitForTimeout(1200)
    const sideways = await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)
    const inputBox = await p.locator('[data-testid=type-box]').boundingBox()
    check(!sideways && Boolean(inputBox && inputBox.y + inputBox.height <= 390 && inputBox.x >= 0), 'phone lesson: turning the phone sideways keeps the answer box on screen')
    await p.screenshot({ path: `${OUT}/phone-lesson-landscape.png` })
    await p.setViewportSize({ width: 390, height: 844 })
    await p.waitForTimeout(800)
    await until(p, async () => (await p.getAttribute('[data-testid=lesson-phase]', 'data-phase')) !== 'thinking', 20000)
    await p.locator('[data-testid=end-lesson]').click()
    check(await until(p, async () => (await count(p, '[data-testid=scorecard]')) > 0, 20000), 'phone lesson: "End lesson" shows the scorecard')
    await until(p, async () => !(await p.locator('[data-testid=new-lesson]').isDisabled()), 40000)
    await p.screenshot({ path: `${OUT}/phone-scorecard.png` })
    await p.locator('[data-testid=close-scorecard]').click()
    check(await until(p, async () => (await count(p, '[data-testid=scorecard]')) === 0 && (await count(p, '[data-testid=end-lesson]')) === 0 && (await count(p, '[data-testid=hud-menu]')) > 0, 8000), 'phone lesson: Close returns to the campus')

    await p.locator('[data-testid=start-lesson]').click({ timeout: 30000 })
    await p.locator('[data-testid=lt-free]').click()
    await until(p, async () => (await p.locator('[data-testid=transcript]').innerText()).length > 30, 40000)
    // Reload in the middle of a lesson: the app comes back cleanly in the campus.
    await p.reload()
    await inGame(p)
    await p.waitForTimeout(800)
    check((await count(p, '[data-testid=end-lesson]')) === 0 && (await count(p, '[data-testid=room]')) > 0, 'phone: reloading mid-lesson comes back to the campus cleanly')

    // Sign out from the menu
    await p.locator('[data-testid=hud-menu]').click()
    await p.locator('[data-testid=menu-signout]').click()
    check(await until(p, async () => (await count(p, '[data-testid=open-signin]')) > 0, 10000), 'phone: "Sign out" in the menu returns to the home page')
    await ctx.close()
  }

  // ---------------- Desktop: parent ----------------
  {
    const [ctx, p] = await open(DESKTOP, asRole('parent'))
    await inGame(p)
    await p.locator('[data-testid=hud-parent-view]').click()
    await p.locator('[data-testid=parent-view]').waitFor()
    await until(p, async () => (await p.locator('[data-testid=parent-report]').innerText()).length > 40, 15000)
    const minaReport = await p.locator('[data-testid=parent-report]').innerText()
    await p.locator('[data-testid=parent-kid]', { hasText: 'Jun Park' }).click()
    check(await until(p, async () => (await p.locator('[data-testid=parent-view]').innerText()).includes('Jun') && (await p.locator('[data-testid=parent-report]').innerText().catch(() => minaReport)) !== minaReport, 8000), 'parent: tapping the second child shows that child\'s report')
    await p.locator('[data-testid=parent-kid]', { hasText: 'Mina Park' }).click()
    await p.locator('[data-testid=report-lang-ko]').click()
    check(await until(p, async () => /[가-힣]{5,}/.test(await p.locator('[data-testid=parent-report]').innerText()), 5000), 'parent: the report switches to Korean')
    check((await count(p, '[data-testid=skill-map] [data-testid=skill-item]')) > 0, 'parent: the skill map lists skills')
    await p.locator('[data-testid=print-certificate]').click()
    check(await until(p, async () => (await count(p, '[data-testid=certificate]')) > 0, 4000), 'parent: "Certificate" opens the certificate')
    await p.locator('[data-testid=cert-lang-en]').click()
    await p.evaluate(() => { (window as unknown as { __printed: number }).__printed = 0; window.print = () => { (window as unknown as { __printed: number }).__printed++ } })
    await p.locator('[data-testid=do-print]').click()
    check(await p.evaluate(() => (window as unknown as { __printed: number }).__printed === 1), 'parent: "Print certificate" opens the print dialog')
    await p.locator('[data-testid=cert-close]').click()
    check(await until(p, async () => (await count(p, '[data-testid=certificate]')) === 0, 3000), 'parent: Close hides the certificate')
    await p.locator('[data-testid=parent-desk]').click()
    check(await until(p, async () => (await count(p, '[data-testid=desk-chat]')) > 0, 5000), 'parent: the front desk button in the report opens the chat with Sunny')
    const bubbles0 = await p.locator('[data-testid=desk-chat]').innerText()
    await p.locator('[data-testid=desk-suggest]').first().click()
    check(await until(p, async () => (await p.locator('[data-testid=desk-chat]').innerText()).length > bubbles0.length + 40 && !/is typing|입력 중/.test(await p.locator('[data-testid=desk-chat]').innerText()), 45000), 'parent: a suggested question gets Sunny\'s answer')
    await p.locator('[data-testid=desk-input]').fill('What time is Mina\'s class?')
    await p.locator('[data-testid=desk-send]').click()
    check(await until(p, async () => (await p.locator('[data-testid=desk-chat]').innerText()).includes('What time is Mina') && !/is typing|입력 중/.test(await p.locator('[data-testid=desk-chat]').innerText()), 45000), 'parent: typing a question and Send gets an answer')
    await p.screenshot({ path: `${OUT}/parent-desk.png` })
    await p.locator('[data-testid=desk-chat] [data-testid=panel-close]').click()
    check(await until(p, async () => (await count(p, '[data-testid=desk-chat]')) === 0, 3000), 'parent: ✕ closes the chat')
    await p.locator('[data-testid=sign-out]').click()
    check(await until(p, async () => (await count(p, '[data-testid=open-signin]')) > 0, 10000), 'parent: "Sign out" returns to the home page')
    await ctx.close()
  }

  // ---------------- Desktop: owner ----------------
  {
    const before = (await academyRef.get()).data() ?? {}
    const [ctx, p] = await open(DESKTOP, asRole('owner'))
    await inGame(p)

    // Every panel: opens, ✕ closes; Escape closes too.
    for (const [btn, panel] of [['hud-setup', 'setup-panel'], ['hud-owner-board', 'owner-board'], ['hud-teacher-room', 'teacher-room'], ['hud-units', 'units-panel']] as const) {
      await p.locator(`[data-testid=${btn}]`).click()
      const opened = await until(p, async () => (await count(p, `[data-testid=${panel}]`)) > 0, 5000)
      await p.locator(`[data-testid=${panel}] [data-testid=panel-close]`).first().click()
      const closed = await until(p, async () => (await count(p, `[data-testid=${panel}]`)) === 0, 3000)
      await p.locator(`[data-testid=${btn}]`).click()
      await until(p, async () => (await count(p, `[data-testid=${panel}]`)) > 0, 5000)
      await p.keyboard.press('Escape')
      const esc = await until(p, async () => (await count(p, `[data-testid=${panel}]`)) === 0, 3000)
      check(opened && closed && esc, `owner: ${panel.replace('-', ' ')} opens, and ✕ and Escape close it`)
    }

    // Setup: every tab shows its content.
    await p.locator('[data-testid=hud-setup]').click()
    for (const [tab, marker] of [['people', 'pp-name'], ['privacy', 'pv-student'], ['classes', 'cls-name'], ['settings', 'set-name']] as const) {
      await p.locator(`[data-testid=setup-tab-${tab}]`).click()
      check(await until(p, async () => (await count(p, `[data-testid=${marker}]`)) > 0, 5000), `setup: the ${tab} tab shows its content`)
    }
    // Settings: name, Korean teacher name, voice, practice board.
    await p.locator('[data-testid=set-name]').fill('Sunshine English Academy Test')
    const ko = p.locator('[data-testid=set-teacher-name-ko]')
    const koBefore = await ko.inputValue()
    await ko.fill('김 선생님 테스트')
    const voice = p.locator('[data-testid=set-voice]')
    const voices = await voice.locator('option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value))
    const voiceBefore = await voice.inputValue()
    const otherVoice = voices.find((v) => v !== voiceBefore) ?? voiceBefore
    await voice.selectOption(otherVoice)
    const board = p.locator('[data-testid=set-practice-board]')
    await board.setChecked(false)
    await p.locator('[data-testid=set-save]').click()
    const saved = await until(p, async () => {
      const a = (await academyRef.get()).data() ?? {}
      return a.name === 'Sunshine English Academy Test' && a.settings?.teacherNameKo === '김 선생님 테스트' && a.settings?.teacherVoice === otherVoice && a.settings?.showPracticeBoard === false
    }, 8000)
    check(saved, 'setup: academy name, Korean teacher name, voice and practice board all save')
    check(await until(p, async () => (await visible(p, '[data-testid=set-saved]')), 3000), 'setup: "Saved" confirms it')
    await p.locator('[data-testid=set-name]').fill(String(before.name ?? 'Sunshine English Academy'))
    await ko.fill(koBefore)
    await voice.selectOption(voiceBefore)
    await board.setChecked(before.settings?.showPracticeBoard !== false)
    await p.locator('[data-testid=set-save]').click()
    await until(p, async () => ((await academyRef.get()).get('name')) === (before.name ?? 'Sunshine English Academy'), 8000)

    // Classes: add a class with days and a time.
    await p.locator('[data-testid=setup-tab-classes]').click()
    await until(p, async () => (await count(p, '[data-testid=cls-row]')) > 0, 8000)
    const rows0 = await count(p, '[data-testid=cls-row]')
    await p.locator('[data-testid=cls-name]').fill('Action Check Class')
    // The form starts on Mon and Wed: turning both off must block "Add class" (a class needs a day).
    await p.locator('[data-testid=cls-day-1]').click()
    await p.locator('[data-testid=cls-day-3]').click()
    check(await p.locator('[data-testid=cls-add]').isDisabled(), 'setup: a class with no days can\'t be added')
    await p.locator('[data-testid=cls-day-2]').click()
    await p.locator('[data-testid=cls-day-4]').click()
    await p.locator('[data-testid=cls-time]').fill('16:30')
    await p.locator('[data-testid=cls-teacher]').selectOption({ index: 1 })
    await p.locator('[data-testid=cls-add]').click()
    check(await until(p, async () => (await count(p, '[data-testid=cls-row]')) === rows0 + 1, 8000), 'setup: adding a class with days, time and teacher shows it in the list')
    const added = (await db.collection('classes').where('academyId', '==', ACADEMY).where('name', '==', 'Action Check Class').get()).docs
    const cd = added[0]?.data() ?? {}
    check(added.length === 1 && JSON.stringify(cd.days) === '[2,4]' && /16:30/.test(JSON.stringify(cd)) && Boolean(cd.aiTeacherId), `setup: the class is saved with its days, time and teacher (${JSON.stringify({ days: cd.days, time: cd.time, t: cd.aiTeacherId })})`)
    for (const d of added) await d.ref.delete()
    for (const d of (await db.collection('schedule').where('academyId', '==', ACADEMY).where('className', '==', 'Action Check Class').get()).docs) await d.ref.delete()

    // People: invite cards open and close; print button present.
    await p.locator('[data-testid=setup-tab-people]').click()
    // Add a student invite through the form, so there is a card to print.
    await p.locator('[data-testid=pp-role]').selectOption('student')
    await p.locator('[data-testid=pp-name]').fill('Action Check Kid')
    await p.locator('[data-testid=pp-add]').click()
    check(await until(p, async () => (await count(p, '[data-testid=pp-invite][data-name="Action Check Kid"]')) > 0, 10000), 'people: adding a student creates an invite')
    if ((await count(p, '[data-testid=pp-invite][data-name="Action Check Kid"] [data-testid=pp-card]')) > 0) {
      await p.locator('[data-testid=pp-invite][data-name="Action Check Kid"] [data-testid=pp-card]').click()
      check(await until(p, async () => (await count(p, '[data-testid=invite-cards] [data-testid=invite-card]')) === 1, 4000) && (await count(p, '[data-testid=print-cards]')) > 0, 'setup: "Card" opens one printable invite card with a print button')
      await p.evaluate(() => { (window as unknown as { __printed: number }).__printed = 0; window.print = () => { (window as unknown as { __printed: number }).__printed++ } })
      await p.locator('[data-testid=print-cards]').click()
      check(await p.evaluate(() => (window as unknown as { __printed: number }).__printed === 1), 'setup: "Print cards" opens the print dialog')
      await p.locator('[data-testid=cards-close]').click()
      check(await until(p, async () => (await count(p, '[data-testid=invite-cards]')) === 0, 3000), 'setup: Close hides the invite card')
    } else check(false, 'setup: the new invite has a printable card')
    for (const d of (await db.collection('invites').where('academyId', '==', ACADEMY).where('name', '==', 'Action Check Kid').get()).docs) await d.ref.delete()
    // Adding a student also creates the student: remove it so later checks still see the 20 seeded students.
    for (const d of (await db.collection('students').where('academyId', '==', ACADEMY).where('name', '==', 'Action Check Kid').get()).docs) await d.ref.delete()

    // Privacy: Delete, then Cancel, deletes nothing.
    await p.locator('[data-testid=setup-tab-privacy]').click()
    await p.locator('[data-testid=pv-student]').first().waitFor()
    const nStudents = (await db.collection('students').where('academyId', '==', ACADEMY).get()).size
    await p.locator('[data-testid=pv-delete]').first().click()
    await p.locator('[data-testid=pv-confirm]').waitFor()
    check(await p.locator('[data-testid=pv-confirm-btn]').isDisabled(), 'privacy: Delete needs the student\'s name typed first')
    await p.locator('[data-testid=pv-confirm]').fill('M')
    const oneLetter = await p.locator('[data-testid=pv-confirm-btn]').isDisabled()
    await p.locator('[data-testid=pv-confirm]').fill('')
    check(oneLetter, 'privacy: one letter of the name does not unlock Delete')
    await p.locator('[data-testid=pv-cancel]').click()
    check(await until(p, async () => (await count(p, '[data-testid=pv-confirm]')) === 0, 3000) && (await db.collection('students').where('academyId', '==', ACADEMY).get()).size === nStudents, 'privacy: Cancel closes it and deletes nothing')
    await p.keyboard.press('Escape')

    // Owner board: open and close a parent report (one written for this week, as "Write reports" would).
    const { kstWeekId } = await import('../functions/src/kst')
    const tmpReport = db.doc(`reports/s01_${kstWeekId(Date.now())}`)
    const hadReport = (await tmpReport.get()).exists
    if (!hadReport) await tmpReport.set({ academyId: ACADEMY, studentId: 's01', parentIds: [], studentName: 'Mina Park', week: kstWeekId(Date.now()), en: 'Mina did well this week talking about soccer. Keep practising since and for. Ms. Kim (AI teacher)', ko: '민아는 이번 주 축구 이야기를 잘했습니다. since와 for를 계속 연습해요. Ms. Kim (AI 교사)', lessons: 2, minutes: 6, writtenBy: 'Ms. Kim (AI teacher)', aiGenerated: true, createdAt: new Date(), sentAt: null })
    await p.locator('[data-testid=hud-owner-board]').click()
    await p.locator('[data-testid=owner-board]').waitFor()
    const chip = p.locator('[data-testid=report-chip]')
    if (await until(p, async () => (await chip.count()) > 0, 8000)) {
      const len0 = (await p.locator('[data-testid=owner-board]').innerText()).length
      await chip.first().click()
      check(await until(p, async () => (await p.locator('[data-testid=owner-board]').innerText()).length > len0 + 80, 4000), 'owner board: tapping a student\'s name opens their report in English and Korean')
      await chip.first().click()
      check(await until(p, async () => (await p.locator('[data-testid=owner-board]').innerText()).length < len0 + 40, 4000), 'owner board: tapping it again closes it')
    } else check(false, 'owner board: report chips are listed')
    if (!hadReport) await tmpReport.delete()
    await p.keyboard.press('Escape')

    // Units: open a unit, edit, save, restore.
    await p.locator('[data-testid=hud-units]').click()
    await p.locator('[data-testid=unit-row]').first().click()
    await p.locator('[data-testid=unit-editor]').waitFor()
    const title = p.locator('[data-testid=unit-title]')
    const titleBefore = await title.inputValue()
    await title.fill(`${titleBefore} (edited)`)
    await p.locator('[data-testid=save-unit]').click()
    const savedUnit = await until(p, async () => !(await db.collection('units').where('title', '==', `${titleBefore} (edited)`).limit(1).get()).empty, 8000)
    check(savedUnit, 'units: editing a unit\'s title and Save stores it')
    const u = (await db.collection('units').where('title', '==', `${titleBefore} (edited)`).limit(1).get()).docs[0]
    if (u) await u.ref.update({ title: titleBefore })
    await p.keyboard.press('Escape')

    // Teacher room: write a note for the AI teacher, then mark it done.
    await p.locator('[data-testid=hud-teacher-room]').click()
    await p.locator('[data-testid=tr-student]').first().click()
    const note = `Action check note ${Date.now() % 10000}`
    await p.locator('[data-testid=tr-note-input]').fill(note)
    await p.locator('[data-testid=tr-note-save]').click()
    check(await until(p, async () => (await p.locator('[data-testid=tr-note]').allInnerTexts()).some((x) => x.includes(note)), 6000), 'teacher room: a note for the AI teacher appears under the student')
    await p.locator('[data-testid=tr-note]', { hasText: note }).locator('[data-testid=tr-note-done]').click()
    check(await until(p, async () => !(await p.locator('[data-testid=tr-note]').allInnerTexts()).some((x) => x.includes(note)), 6000), 'teacher room: Done removes the note')
    await p.keyboard.press('Escape')

    await p.locator('[data-testid=sign-out]').click()
    check(await until(p, async () => (await count(p, '[data-testid=open-signin]')) > 0, 10000), 'owner: "Sign out" returns to the home page')
    await ctx.close()
  }
} finally {
  await browser.close()
}
check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`)
console.log(failed ? `${failed} check(s) failed` : 'All action checks passed')
process.exit(failed ? 1 : 0)
