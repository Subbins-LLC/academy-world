// Feature coverage check: every feature a customer can reach that no phase done check covered yet.
// Part 1 runs every lesson type in the chooser through the teacher function (free talk, three role-plays,
// all pictures, story) and checks each one does what it promises. Part 2 drives the UI: returning sign-in,
// wrong password, password reset, Korean, the pricing calculator and its sign-up button, /built, the owner's
// daily limit and AI allowance (and the server enforcing it), the practice board, the phone mission chip,
// the front desk button, the picture lesson's board, and copy-invite-link.
// Needs emulators + seed + dev server. Run: npm run check:features [screenshot dir]
import { mkdirSync } from 'node:fs'
import { getApps, initializeApp as adminInit } from 'firebase-admin/app'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions'
import { chromium, type Browser, type Page } from 'playwright-core'
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '../src/lib/demoAccounts'
import { kstMonthId } from '../functions/src/kst'

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080'
const BASE = process.env.APP_URL ?? 'http://localhost:5173'
const OUT = process.argv[2] ?? 'screenshots'
const ACADEMY = 'sunshine'
mkdirSync(OUT, { recursive: true })

let failed = 0
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
  if (!ok) failed++
}
const until = async (p: Page, fn: () => Promise<boolean>, ms = 30000) => {
  const t0 = Date.now()
  while (!(await fn().catch(() => false)) && Date.now() - t0 < ms) await p.waitForTimeout(150)
  return fn().catch(() => false)
}
const text = (p: Page, sel: string) => p.locator(sel).first().textContent({ timeout: 1000 }).catch(() => '').then((x) => x ?? '')
const short = (s: string, n = 110) => (s.length > n ? s.slice(0, n) + '…' : s)
const has = (s: string, words: string[]) => words.some((w) => s.toLowerCase().includes(w))

if (!getApps().length) adminInit({ projectId: 'demo-academy-world' })
const db = getFirestore()
// Earlier checks in the same sweep use the same demo student: start below our own 30-replies-per-10-minutes limit.
await Promise.all((await db.collection('rateLimits').get()).docs.map((d) => d.ref.delete()))
const academyRef = db.doc(`academies/${ACADEMY}`)
const errors: string[] = []

// ---------- Part 1: every lesson type, through the teacher function ----------
const app = initializeApp({ apiKey: 'demo-key', projectId: 'demo-academy-world', appId: 'demo-app' })
const auth = getAuth(app)
connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
const fns = getFunctions(app, 'us-central1')
connectFunctionsEmulator(fns, '127.0.0.1', 5001)
await signInWithEmailAndPassword(auth, DEMO_ACCOUNTS.student.email, DEMO_PASSWORD)
const turn = httpsCallable<object, { say: string; end: boolean }>(fns, 'teacherTurn', { timeout: 60000 })

async function run(lessonType: string, replies: string[], pictureId?: string) {
  const history: { role: 'teacher' | 'student'; text: string }[] = []
  const said: string[] = []
  const g = (await turn({ start: true, lessonType, pictureId })).data.say
  said.push(g)
  history.push({ role: 'teacher', text: g })
  for (const r of replies) {
    const a = (await turn({ text: r, history, lessonType, pictureId })).data.say
    said.push(a)
    history.push({ role: 'student', text: r }, { role: 'teacher', text: a })
  }
  return said
}

{
  const [g, a] = await run('free', ['I like drawing cartoons.'])
  check(g.length > 20 && g.includes('?') && has(a, ['draw', 'cartoon', 'art', 'picture']),
    `free talk: opens with a question and follows the student's topic ("${short(a)}")`)
}
{
  const [g, a, b] = await run('roleplay-cafe', ['I want a hot chocolate, please.', 'Large, please.'])
  check(has(g, ['café', 'cafe']) && has(a + b, ['size', 'small', 'large', 'snack', 'hot', 'cold', 'here', 'take away', 'price', 'won', 'dollar', 'anything else', 'cookie', 'cake']),
    `café role-play: stays at the counter ("${short(b)}")`)
}
{
  const [g, a] = await run('roleplay-doctor', ['My stomach hurts.'])
  check(has(g, ["what's the matter", 'what is the matter', 'doctor', 'sit down']) && has(a, ['when', 'since', 'how long', 'eat', 'ate', 'hurt', 'ache', 'sleep', 'water', 'rest', 'medicine', 'pain']),
    `doctor role-play: plays the doctor ("${short(a)}")`)
}
{
  const [g, a] = await run('roleplay-club', ['Because I love English and games.'])
  check(has(g, ['club']) && has(a, ['club', 'hobby', 'hobbies', 'good at', 'free', 'idea', 'game', 'welcome']),
    `club role-play: runs the club interview ("${short(a)}")`)
}
for (const [pic, words] of [
  ['park', ['kite', 'dog', 'ball', 'bench', 'tree', 'pond', 'duck', 'park', 'cloud']],
  ['party', ['cake', 'candle', 'balloon', 'present', 'hat', 'party', 'cat', 'birthday']],
  ['rain', ['rain', 'umbrella', 'puddle', 'raincoat', 'bus', 'wet', 'street', 'stop']],
] as const) {
  const [g, a] = await run('picture', ['I can see a ' + words[0] + '.'], pic)
  check(has(g, ['picture', 'board', 'see', 'look']) && has(a, [...words]),
    `picture lesson (${pic}): asks about what is really in the picture ("${short(a)}")`)
}
{
  const [g, a] = await run('story', ['A girl found a small cat and took it home.'])
  const sentences = g.split(/[.!?]+\s/).length
  check(sentences >= 3 && has(g, ['tell', 'retell', 'own words', 'back', 'again', 'story']) && a.length > 20,
    `story lesson: tells a short story, asks for a retelling, then responds ("${short(g, 160)}")`)
}

// ---------- Part 2: the UI ----------
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
async function page(b: Browser, opts: { phone?: boolean } = {}) {
  const ctx = await b.newContext({
    viewport: opts.phone ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    ...(opts.phone ? { hasTouch: true, isMobile: true } : {}),
    permissions: ['clipboard-read', 'clipboard-write'],
  })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(e.message))
  return p
}
const inGame = (p: Page, ms = 60000) => p.waitForFunction(() => Boolean((window as unknown as { __academy?: unknown }).__academy), null, { timeout: ms }).then(() => true).catch(() => false)

try {
  // Returning owner: wrong password, password reset, then a real sign-in.
  {
    const p = await page(browser)
    await p.goto(`${BASE}/?e2e=1`)
    await p.locator('[data-testid=open-signin]').click()
    await p.locator('[data-testid=si-email]').fill(DEMO_ACCOUNTS.owner.email)
    await p.locator('[data-testid=si-password]').fill('not-the-password')
    await p.locator('[data-testid=si-submit]').click()
    const wrong = await until(p, async () => /password|비밀번호/i.test(await text(p, '[data-testid=signin]')) && !(await inGame(p, 300)), 10000)
    check(wrong && !(await inGame(p, 500)), `sign-in: a wrong password shows a clear message and stays out`)
    await p.getByRole('button', { name: /forgot/i }).click()
    check(await until(p, async () => /sent|check your email|reset/i.test(await text(p, '[data-testid=signin]')), 10000),
      'sign-in: "Forgot password" answers with a reset message')
    await p.locator('[data-testid=si-password]').fill(DEMO_PASSWORD)
    await p.locator('[data-testid=si-submit]').click()
    check(await inGame(p), 'sign-in: the owner signs in with email and password and enters the academy')
    await p.screenshot({ path: `${OUT}/f-signin-owner.png` })

    // Korean in the 3D academy's HUD.
    await p.getByRole('button', { name: /^(Language|한국어|English|언어)/ }).first().click()
    check(await until(p, async () => /[가-힣]{2,}/.test(await p.locator('body').innerText()), 5000), 'the academy HUD switches to Korean')
    await p.getByRole('button', { name: /^(Language|한국어|English|언어)/ }).first().click()
    await until(p, async () => !/설정|교무실/.test(await p.locator('body').innerText()), 5000)

    // Owner settings: daily practice limit saves.
    await p.locator('[data-testid=hud-setup]').click()
    await p.locator('[data-testid=set-daily-limit]').fill('3')
    await p.locator('[data-testid=set-save]').click()
    check(await until(p, async () => (await academyRef.get()).get('settings.dailyPracticeLimit') === 3, 10000), 'setup: the daily practice limit saves (3 missions a day)')

    // Academy color and lesson length save, and a short lesson really is shorter.
    await p.locator('[data-testid=set-length]').selectOption('short')
    await p.locator('[data-testid=set-color]').fill('#2563eb')
    await p.locator('[data-testid=set-save]').click()
    check(await until(p, async () => { const a = await academyRef.get(); return a.get('settings.lessonLength') === 'short' && a.get('settings.color') === '#2563eb' }, 10000),
      'setup: academy color and lesson length save')
    // The academy's own time zone saves, and the owner's board then shows that zone (put back to Korea time after).
    await p.locator('[data-testid=set-timezone]').selectOption('America/Los_Angeles')
    await p.locator('[data-testid=set-save]').click()
    check(await until(p, async () => (await academyRef.get()).get('settings.timezone') === 'America/Los_Angeles', 10000), 'setup: the academy time zone saves (America/Los Angeles)')
    await p.locator('[data-testid=set-timezone]').selectOption('Asia/Seoul')
    await p.locator('[data-testid=set-save]').click()
    check(await until(p, async () => (await academyRef.get()).get('settings.timezone') === 'Asia/Seoul', 10000), 'setup: the time zone can be set back to Korea time')
    {
      const history: { role: 'teacher' | 'student'; text: string }[] = []
      history.push({ role: 'teacher', text: (await turn({ start: true, lessonType: 'unit' })).data.say })
      let ended = -1
      for (const [i, r] of ['I went to the park.', 'I played soccer with my friends.', 'It was fun.', 'I ate pizza.', 'I watched TV.'].entries()) {
        const d = (await turn({ text: r, history, lessonType: 'unit' })).data
        history.push({ role: 'student', text: r }, { role: 'teacher', text: d.say })
        if (d.end) { ended = i + 1; break }
      }
      check(ended === 3, `a "short" lesson wraps up after 3 student replies (ended after ${ended})`)
    }
    await academyRef.update({ 'settings.lessonLength': 'normal', 'settings.color': '#f97316' })

    // A class can switch its AI teacher after it was created.
    await p.locator('[data-testid=setup-tab-classes]').click()
    const firstRow = p.locator('[data-testid=cls-row]').first()
    const className = ((await firstRow.locator('span').first().textContent()) ?? '').trim()
    const classDoc = (await db.collection('classes').where('academyId', '==', ACADEMY).where('name', '==', className).get()).docs[0]
    const wasTeacher = classDoc?.get('aiTeacherId') ?? 'ms-kim'
    const switchTo = wasTeacher === 'max' ? 'luna' : 'max'
    await firstRow.locator('[data-testid=cls-row-teacher]').selectOption(switchTo)
    check(Boolean(classDoc) && await until(p, async () => (await classDoc.ref.get()).get('aiTeacherId') === switchTo, 10000),
      `classes: ${className} switches its AI teacher (${wasTeacher} → ${switchTo})`)
    await classDoc?.ref.update({ aiTeacherId: wasTeacher })
    await p.locator('[data-testid=setup-tab-settings]').click()

    // Owner sets the monthly AI allowance low, and the server enforces it.
    await p.locator('[data-testid=setup-tab-privacy]').click()
    await p.locator('[data-testid=cap-input]').waitFor() // typed at once: the input must not be reset as data loads
    await p.locator('[data-testid=cap-input]').fill('1')
    await p.locator('[data-testid=cap-save]').click()
    check(await until(p, async () => (await academyRef.get()).get('settings.aiMonthlyCapUsd') === 1, 10000), 'setup: the monthly AI allowance saves ($1)')
    // Push this month's recorded spend over the $1 allowance for a moment, then put it back.
    const usageRef = db.doc(`usage/${ACADEMY}_${kstMonthId(Date.now())}`)
    const spent = Number((await usageRef.get()).get('costUsd') ?? 0)
    await usageRef.set({ costUsd: 1.5 }, { merge: true })
    let refused = ''
    try { await turn({ start: true, lessonType: 'free' }) } catch (e) { refused = (e as Error).message }
    await usageRef.set({ costUsd: spent }, { merge: true })
    check(/allowance/i.test(refused), `the server refuses lessons once the allowance is used ("${short(refused, 80)}")`)
    await academyRef.update({ 'settings.aiMonthlyCapUsd': FieldValue.delete(), 'settings.dailyPracticeLimit': FieldValue.delete() })
    let back = ''
    try { back = (await turn({ start: true, lessonType: 'free' })).data.say } catch (e) { back = 'ERROR ' + (e as Error).message }
    check(back.length > 10 && !back.startsWith('ERROR'), `removing the owner's cap goes back to the enrollment-based allowance and lessons work again${back.startsWith('ERROR') ? ' (' + short(back, 120) + ')' : ''}`)

    // Copy invite link: add a teacher (no student record, so other checks' counts stay the same), copy, clean up.
    await p.locator('[data-testid=setup-tab-people]').click()
    await p.locator('[data-testid=pp-role]').selectOption('teacher')
    await p.locator('[data-testid=pp-name]').fill('Feature Check Teacher')
    await p.locator('[data-testid=pp-add]').click()
    await p.locator('[data-testid=pp-copy]').first().waitFor({ timeout: 20000 })
    await p.locator('[data-testid=pp-copy]').first().click()
    const clip = await p.evaluate(() => navigator.clipboard.readText()).catch(() => '')
    const code = clip.split('/join/')[1] ?? ''
    const inv = code ? await db.doc(`invites/${code}`).get() : null
    check(clip.startsWith('http') && Boolean(inv?.exists) && inv?.get('academyId') === ACADEMY, `people: "Copy link" copies a working invite link (${short(clip, 60)})`)
    for (const d of (await db.collection('invites').where('academyId', '==', ACADEMY).where('name', '==', 'Feature Check Teacher').get()).docs) await d.ref.delete()
    await p.getByRole('button', { name: 'Close', exact: true }).first().click().catch(() => {})
    await p.keyboard.press('Escape')

    // Owner's board: practice minutes, practice board and the AI speed card.
    await p.locator('[data-testid=hud-owner-board]').click()
    await p.locator('[data-testid=owner-board]').waitFor()
    check(/\d/.test(await text(p, '[data-testid=practice-minutes]')), `owner's board: practice minutes (${(await text(p, '[data-testid=practice-minutes]')).trim()})`)
    check(await until(p, async () => (await p.locator('[data-testid=practice-board]').count()) > 0, 10000), "owner's board: the practice board shows")
    check(await until(p, async () => /Fireworks|OpenScale/.test(await text(p, '[data-testid=speed-card]')), 10000), "owner's board: the AI speed card shows metered roles")
    await p.locator('[data-testid=run-billing]').click()
    check(await until(p, async () => /\d+ .*\(\d{4}-\d{2}, test\).*\d+/.test(await text(p, '[data-testid=board-result]')), 60000),
      `owner's board: the billing clerk drafts test invoices and flags unpaid (${short(await text(p, '[data-testid=board-result]'), 80)})`)
    await p.screenshot({ path: `${OUT}/f-owner-board.png`, fullPage: true })
    await p.context().close()
  }

  // Pricing: the calculator does the math, and "Start your free pilot" opens sign-up.
  {
    const p = await page(browser)
    await p.goto(`${BASE}/pricing`)
    await p.locator('[data-testid=pricing-calc]').waitFor()
    const before = await text(p, '[data-testid=pricing-calc]')
    await p.locator('[data-testid=pricing-calc] input[type=range]').fill('100')
    const after = await text(p, '[data-testid=pricing-calc]')
    check(/\$800/.test(before) && /\$2,000/.test(after) && /1,200/.test(after), `pricing: 40 students $800 → 100 students $2,000, about 1,200 lessons`)
    await p.locator('[data-testid=pricing-start]').click()
    check(await until(p, async () => (await p.locator('[data-testid=su-academy]').count()) > 0, 10000), 'pricing: "Start your free pilot" opens the sign-up form')

    // How it was built.
    await p.goto(`${BASE}/built`)
    await p.locator('[data-testid=built-page]').waitFor()
    const built = await text(p, '[data-testid=built-page]')
    check(/Nexus/.test(built) && /Claude Code/.test(built) && /Phase|P1/.test(built), '/built: the how-it-was-built page shows Nexus, Claude Code and the phases')
    await p.context().close()
  }

  // Phone: the daily-mission chip, and the front desk button for a parent.
  {
    const p = await page(browser, { phone: true })
    await p.goto(`${BASE}/?e2e=1&as=${encodeURIComponent(DEMO_ACCOUNTS.student.email)}`)
    await inGame(p)
    check(await until(p, async () => (await p.locator('[data-testid=mission-chip]').count()) > 0, 15000), 'phone: the daily-mission chip shows by the thumb')
    await p.locator('[data-testid=mission-chip]').tap()
    check(await until(p, async () => /mission/i.test(await p.locator('body').innerText()) && (await p.locator('[data-testid=mission-chip]').count()) === 0, 5000), 'phone: tapping the chip opens today\'s mission')
    await p.screenshot({ path: `${OUT}/f-phone-mission.png` })
    await p.context().close()
  }
  {
    const p = await page(browser)
    await p.goto(`${BASE}/?e2e=1&as=${encodeURIComponent(DEMO_ACCOUNTS.parent.email)}`)
    await inGame(p)
    await p.locator('[data-testid=hud-front-desk]').click({ timeout: 30000 })
    check(await until(p, async () => (await p.locator('[data-testid=desk-chat]').count()) > 0, 10000), 'parent: the front-desk button opens the chat with Sunny')
    await p.context().close()
  }

  // Student: the chooser offers all seven lessons; the picture lesson puts a picture on the board.
  {
    const p = await page(browser)
    await p.goto(`${BASE}/?e2e=1&as=${encodeURIComponent(DEMO_ACCOUNTS.student.email)}`)
    await inGame(p)
    await p.locator('[data-testid=go-teacher]').click({ timeout: 60000 })
    await until(p, async () => (await p.locator('[data-testid=start-lesson]').count()) > 0, 60000)
    await p.waitForTimeout(800)
    await p.locator('[data-testid=start-lesson]').click()
    await p.locator('[data-testid=lesson-chooser]').waitFor()
    const types = await p.locator('[data-testid^=lt-]').count()
    check(types === 7, `the lesson chooser offers ${types} lesson types (unit, free, 3 role-plays, picture, story)`)
    await p.locator('[data-testid=lt-picture]').click()
    check(await until(p, async () => (await p.locator('[data-testid=board-picture] svg, [data-testid=board-picture] img').count()) > 0, 20000), 'picture lesson: the picture is on the board')
    check(await until(p, async () => /picture|board|see/i.test(await text(p, '[data-testid=transcript]')), 30000), 'picture lesson: the teacher asks about the picture')
    await p.screenshot({ path: `${OUT}/f-picture-lesson.png` })
    await p.context().close()
  }

  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`)
} finally {
  await academyRef.update({
    'settings.aiMonthlyCapUsd': FieldValue.delete(), 'settings.dailyPracticeLimit': FieldValue.delete(),
    'settings.lessonLength': 'normal', 'settings.color': '#f97316',
  }).catch(() => {})
  await browser.close()
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll feature checks passed')
process.exit(failed ? 1 : 0)
