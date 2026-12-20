// Release check: what a real (paying) academy relies on beyond the demo.
// - A new academy signs up from the landing page (agreeing to the terms), and the owner can close it again:
//   every record and every login is gone, and the landing page says so.
// - Only the owner can close an academy, only with its exact name; the student delete needs the exact name too.
// - Terms and privacy pages in both languages, linked from the footer and the sign-up form.
// - A browser with 3D turned off gets a clear, bilingual explanation instead of a blank page.
// Needs emulators + seed + dev server. Run: npm run check:release [screenshot dir]
import { mkdirSync } from 'node:fs'
import { initializeApp as adminApp } from 'firebase-admin/app'
import { getAuth as adminAuth } from 'firebase-admin/auth'
import { getFirestore as adminDb, Timestamp } from 'firebase-admin/firestore'
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword, signOut } from 'firebase/auth'
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions'
import { chromium, type Page } from 'playwright-core'
import { DEMO_PASSWORD } from '../src/lib/demoAccounts'

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080'
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099'
const BASE = process.env.APP_URL ?? 'http://localhost:5173'
const OUT = process.argv[2] ?? 'screenshots/release'
mkdirSync(OUT, { recursive: true })

let failed = 0
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
  if (!ok) failed++
}
const until = async (p: Page, fn: () => Promise<boolean>, ms = 25000) => {
  const t0 = Date.now()
  while (!(await fn().catch(() => false)) && Date.now() - t0 < ms) await p.waitForTimeout(150)
  return fn().catch(() => false)
}

adminApp({ projectId: 'demo-academy-world' })
const db = adminDb()
const app = initializeApp({ apiKey: 'demo-key', projectId: 'demo-academy-world', appId: 'demo-app' })
const auth = getAuth(app)
connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
const fns = getFunctions(app, 'us-central1')
connectFunctionsEmulator(fns, '127.0.0.1', 5001)
const errMsg = async (p: Promise<unknown>) => p.then(() => '').catch((e: Error) => e.message)

// ---- Server: who may close an academy ----
{
  await signInWithEmailAndPassword(auth, 'demo-student@sunshine.demo', DEMO_PASSWORD)
  const r = await errMsg(httpsCallable(fns, 'deleteAcademy')({ confirmName: 'Sunshine English Academy' }))
  check(/owner/i.test(r), `a student cannot close the academy ("${r.slice(0, 60)}")`)
  await signInWithEmailAndPassword(auth, 'demo-owner@sunshine.demo', DEMO_PASSWORD)
  const before = (await db.collection('students').where('academyId', '==', 'sunshine').get()).size
  const r2 = await errMsg(httpsCallable(fns, 'deleteAcademy')({ confirmName: 'Sunshine' }))
  const after = (await db.collection('students').where('academyId', '==', 'sunshine').get()).size
  check(/exactly/i.test(r2) && before === after && before > 0, `part of the academy name is refused and deletes nothing (${after} students kept)`)
  const r3 = await errMsg(httpsCallable(fns, 'deleteStudent')({ studentId: 's02', confirmName: 'J' }))
  check(/confirm/i.test(r3) && (await db.doc('students/s02').get()).exists, 'one letter of a student\'s name is refused by the server')
  await signOut(auth)
}

// ---- The teacher's sentences reach the student in the order she said them (whatever the voice provider) ----
{
  await signInWithEmailAndPassword(auth, 'demo-student@sunshine.demo', DEMO_PASSWORD)
  const { stream, data } = await httpsCallable(fns, 'teacherTurn').stream({ start: true, lessonType: 'free', voice: true })
  const arrived: string[] = []
  for await (const ev of stream as AsyncIterable<{ type: string; text?: string }>) if (ev.type === 'say' && ev.text) arrived.push(ev.text)
  const said = String(((await data) as { say?: string }).say ?? '')
  check(arrived.length > 1 && arrived.join(' ') === said, `the lesson's sentences arrive in order (${arrived.length} sentences)`)
  await signOut(auth)
}

const errors: string[] = []
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
try {
  // ---- Terms and privacy, both languages, linked from the footer ----
  for (const lang of ['en', 'ko'] as const) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
    await ctx.addInitScript((l) => localStorage.setItem('lang', l), lang)
    const p = await ctx.newPage()
    p.on('pageerror', (e) => errors.push(e.message))
    await p.goto(`${BASE}/terms`)
    await p.locator('[data-testid=terms-page]').waitFor({ timeout: 20000 })
    const text = (await p.locator('[data-testid=terms-page]').textContent()) ?? ''
    check(lang === 'en' ? /Terms of use/.test(text) && /free pilot/i.test(text) && /Subbins LLC/.test(text) : /이용약관/.test(text) && /무료 파일럿/.test(text),
      `${lang}: /terms shows the pilot terms`)
    check(await p.evaluate(() => document.documentElement.lang) === lang, `${lang}: the page is marked as ${lang} for screen readers`)
    check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${lang}: /terms fits a phone without sideways scrolling`)
    check(await p.locator('footer a[href="/terms"]').count() === 1, `${lang}: the footer links the terms`)
    await p.goto(`${BASE}/privacy`)
    const priv = (await p.locator('[data-testid=privacy-page]').textContent({ timeout: 20000 })) ?? ''
    check(lang === 'en' ? /United States/.test(priv) && /Closing an academy/.test(priv) && !/demo version/.test(priv) : /미국/.test(priv) && /학원 계정 닫기/.test(priv),
      `${lang}: privacy says where data is stored and how to close an academy`)
    await p.screenshot({ path: `${OUT}/terms-${lang}.png`, fullPage: false })
    await ctx.close()
  }

  // ---- Contact us: a visitor (not signed in) reaches Subbins; the message is stored, nothing is emailed ----
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
    const p = await ctx.newPage()
    p.on('pageerror', (e) => errors.push(e.message))
    await p.goto(`${BASE}/contact?topic=ceiling`)
    await p.locator('[data-testid=contact-form]').waitFor({ timeout: 20000 })
    check(await p.locator('[data-testid=contact-topic]').inputValue() === 'ceiling', 'contact: a link from the AI ceiling opens with that topic chosen')
    const stampC = Date.now().toString(36)
    await p.locator('[data-testid=contact-email]').fill('not-an-email')
    await p.locator('[data-testid=contact-message]').fill('Hello there')
    check(await p.locator('[data-testid=contact-send]').isDisabled(), 'contact: a bad email keeps "Send" disabled')
    await p.locator('[data-testid=contact-email]').fill(`visitor-${stampC}@example.com`)
    await p.locator('[data-testid=contact-academy]').fill('Hana English')
    await p.locator('[data-testid=contact-message]').fill(`We have 120 students. Can we get a bigger allowance? (${stampC})`)
    await p.locator('[data-testid=contact-send]').click()
    const done = await p.locator('[data-testid=contact-done]').waitFor({ timeout: 20000 }).then(() => true, () => false)
    const saved = (await db.collection('contactRequests').where('email', '==', `visitor-${stampC}@example.com`).get()).docs[0]?.data()
    check(done && saved?.topic === 'ceiling' && saved?.academy === 'Hana English' && String(saved?.message).includes(stampC), 'contact: the message is saved for the team with topic and academy, and the visitor sees a thank-you')
    await p.screenshot({ path: `${OUT}/contact-done.png` })
    await ctx.close()
  }

  // ---- "Try the live demo" goes straight into the demo lesson (no flash of "Finish setting up your academy") ----
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
    await ctx.addInitScript(() => {
      const w = window as unknown as { __finishSeen?: boolean }
      w.__finishSeen = false
      new MutationObserver(() => {
        if (document.querySelector('[data-testid=finish-setup], [data-testid=finish-creating]')) w.__finishSeen = true
      }).observe(document, { childList: true, subtree: true })
    })
    const p = await ctx.newPage()
    p.on('pageerror', (e) => errors.push(e.message))
    await p.goto(BASE + '/')
    await p.getByRole('button', { name: /Try the live demo/ }).first().click()
    const inGame = await until(p, async () => (await p.locator('[data-testid=room]').count()) > 0, 40000)
    const flashed = await p.evaluate(() => Boolean((window as unknown as { __finishSeen?: boolean }).__finishSeen))
    check(inGame && !flashed, 'landing "Try the live demo" goes straight into the demo campus, never flashing "Finish setting up your academy"')
    await ctx.close()
  }

  // ---- A new academy signs up from the landing page, then closes ----
  const stamp = Date.now().toString(36)
  const ACADEMY = `Release Check ${stamp}`
  const EMAIL = `owner-${stamp}@release.test`
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto(`${BASE}/?start=1`)
  await p.locator('[data-testid=signup]').waitFor({ timeout: 20000 })
  check(await p.locator('[data-testid=su-terms] a[href="/terms"]').count() === 1 && await p.locator('[data-testid=su-terms] a[href="/privacy"]').count() === 1,
    'sign-up says the owner agrees to the terms and privacy policy, with links')
  check(await p.locator('[data-testid=su-password]').getAttribute('autocomplete') === 'new-password', 'sign-up lets the browser save a new password')
  await p.locator('[data-testid=su-academy]').fill(ACADEMY)
  await p.locator('[data-testid=su-owner]').fill('Pat Owner')
  await p.locator('[data-testid=su-email]').fill(EMAIL)
  await p.locator('[data-testid=su-password]').fill('release-pass-123')
  // The academy step fails the first time (as when a browser can't be verified or the connection drops):
  // the new owner must get a way forward, not an empty campus.
  await p.route('**/createAcademy', (r) => r.abort('failed'))
  await p.locator('[data-testid=su-submit]').click()
  const finish = await until(p, async () => (await p.locator('[data-testid=finish-error]').count()) > 0, 30000)
  check(finish && (await p.locator('[data-testid=finish-academy]').inputValue()) === ACADEMY && (await p.locator('[data-testid=finish-owner]').inputValue()) === 'Pat Owner',
    'if creating the academy fails, the owner sees "Finish setting up" with an error and their names filled in')
  check(await p.locator('canvas').count() === 0, '…and no empty 3D campus behind it')
  await p.screenshot({ path: `${OUT}/finish-setup.png` })
  await p.unroute('**/createAcademy')
  await p.locator('[data-testid=finish-create]').click()
  const ownerUser = await until(p, async () => !!(await adminAuth().getUserByEmail(EMAIL)).customClaims?.academyId, 30000)
  const owner = await adminAuth().getUserByEmail(EMAIL)
  const AID = String(owner.customClaims?.academyId ?? '')
  check(ownerUser && !!AID, `sign-up creates the academy (${AID})`)

  // Give it a student with a login and a little of everything a real month leaves behind.
  const kid = await adminAuth().createUser({ email: `kid-${stamp}@release.test`, password: 'release-pass-123' })
  await adminAuth().setCustomUserClaims(kid.uid, { role: 'student', academyId: AID, studentId: `rel-${stamp}` })
  const SID = `rel-${stamp}`
  const now = Timestamp.now()
  const base = { academyId: AID, studentId: SID }
  await Promise.all([
    db.doc(`users/${kid.uid}`).set({ role: 'student', academyId: AID, studentId: SID, displayName: 'Kim Test' }),
    db.doc(`students/${SID}`).set({ academyId: AID, name: 'Kim Test', level: 'A1', parentIds: [] }),
    db.doc(`memory/${SID}`).set({ ...base, goals: [], mistakes: ['I go school'] }),
    db.doc(`skills/${SID}`).set({ ...base, items: [] }),
    db.doc(`streaks/${SID}`).set({ current: 2 }), // no academyId on purpose: found through the student
    db.collection('lessons').doc().set({ ...base, date: now, minutes: 5, score: 80 }),
    db.collection('reports').doc(`${SID}_w`).set({ ...base, en: 'x', ko: 'x' }),
    db.collection('invoices').doc().set({ ...base, amount: 25000 }),
    db.collection('staffLog').doc().set({ academyId: AID, at: now, who: 'owner', what: 'x' }),
    db.collection('classes').doc().set({ academyId: AID, name: 'Tigers', level: 'A1' }),
    db.doc(`groupSessions/rel-${stamp}`).set({ academyId: AID, active: false }),
    db.doc(`groupSessions/rel-${stamp}/turns/t1`).set({ text: 'hello' }),
    db.doc(`usage/${AID}_2026-12`).set({ costUsd: 1.2 }),
  ])

  // The owner lands in their world; Setup > Privacy & safety > Close academy.
  // A new owner's Setup opens by itself on the first visit (the launch checklist).
  await p.locator('[data-testid=hud-setup]').waitFor({ timeout: 60000 })
  check(await until(p, async () => (await p.locator('[data-testid=setup-tab-privacy]').count()) > 0, 30000), 'a new owner arrives with Setup open (the launch checklist)')
  await p.screenshot({ path: `${OUT}/new-owner-setup.png` })
  await p.locator('[data-testid=setup-tab-privacy]').click()
  // The pilot ceiling: the owner sees it, and typing more saves no more than it.
  check(/\$150 a month/.test((await p.locator('[data-testid=cap-ceiling]').textContent({ timeout: 15000 })) ?? ''), 'the owner sees the pilot\'s monthly AI ceiling ($150)')
  await p.locator('[data-testid=cap-input]').fill('100000')
  await p.locator('[data-testid=cap-save]').click()
  check(await until(p, async () => (await db.doc(`academies/${AID}`).get()).get('settings.aiMonthlyCapUsd') === 150, 10000), 'typing $100,000 saves the ceiling, $150')
  await p.locator('[data-testid=close-academy-start]').click()
  const confirmBtn = p.locator('[data-testid=close-academy-confirm]')
  await p.locator('[data-testid=close-academy-name]').fill('Release')
  check(await confirmBtn.isDisabled(), 'part of the academy name does not unlock "Delete everything"')
  await p.locator('[data-testid=close-academy-name]').fill(ACADEMY.toLowerCase())
  check(await confirmBtn.isEnabled(), 'the full academy name (any case) unlocks it')
  await p.screenshot({ path: `${OUT}/close-academy.png` })
  await confirmBtn.click()
  check(await until(p, async () => (await p.locator('[data-testid=closed-banner]').count()) > 0, 60000), 'after closing, the owner is signed out and the landing page confirms it')
  await p.screenshot({ path: `${OUT}/closed-banner.png` })

  const left: string[] = []
  for (const c of ['users', 'students', 'memory', 'lessons', 'reports', 'invoices', 'staffLog', 'classes', 'groupSessions', 'skills']) {
    const n = (await db.collection(c).where('academyId', '==', AID).get()).size
    if (n) left.push(`${c}:${n}`)
  }
  for (const path of [`academies/${AID}`, `streaks/${SID}`, `usage/${AID}_2026-12`, `groupSessions/rel-${stamp}/turns/t1`]) if ((await db.doc(path).get()).exists) left.push(path)
  check(left.length === 0, `every record is deleted, including streaks, usage and group turns${left.length ? ` (left: ${left.join(', ')})` : ''}`)
  const logins = await Promise.all([owner.uid, kid.uid].map((u) => adminAuth().getUser(u).then(() => 1, () => 0)))
  check(logins.every((n) => n === 0), 'every login is deleted, the owner\'s included')
  check((await db.collection('students').where('academyId', '==', 'sunshine').get()).size > 0, 'other academies are untouched')
  await ctx.close()

  // ---- 3D turned off: a clear message, not a blank page ----
  const noGl = await chromium.launch({ channel: 'chrome', headless: true, args: ['--disable-webgl', '--disable-webgl2', '--disable-3d-apis'] })
  try {
    for (const lang of ['en', 'ko'] as const) {
      const c2 = await noGl.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
      await c2.addInitScript((l) => localStorage.setItem('lang', l), lang)
      const q = await c2.newPage()
      const logs: string[] = []
      q.on('console', (m) => m.type() === 'error' && logs.push(m.text().slice(0, 160)))
      await q.goto(`${BASE}/?e2e=1&as=demo-student@sunshine.demo`)
      const shown = await until(q, async () => (await q.locator('[data-testid=crash-screen]').count()) > 0, 40000)
      const t = (await q.locator('[data-testid=crash-screen]').textContent().catch(() => '')) ?? ''
      // What to do, without telling anyone to switch off a security protection like Lockdown Mode (Dec 19).
      check(shown && (lang === 'en' ? /3D is turned off/.test(t) && /another browser|hardware acceleration/.test(t) && !/Lockdown/.test(t) : /3D가 꺼져/.test(t) && !/차단 모드를 끄/.test(t)), `${lang}: with 3D turned off, the student sees why and what to do`)
      check(shown && (await q.locator('[data-testid=crash-signout]').count()) === 1, `${lang}: …with a way out (public pages, sign out) instead of a Home link back into the same campus`)
      await q.screenshot({ path: `${OUT}/no-webgl-${lang}.png` })
      if (!shown) console.log('      console:', logs.slice(0, 4).join(' | '), q.url())
      await c2.close()
    }
  } finally {
    await noGl.close()
  }
} finally {
  await browser.close()
}

const real = errors.filter((e) => !/WebGL|ResizeObserver/i.test(e))
check(real.length === 0, `no page errors${real.length ? `: ${real.slice(0, 3).join(' | ')}` : ''}`)
console.log(failed ? `\n${failed} FAILED` : '\nAll release checks passed.')
process.exit(failed ? 1 : 0)
