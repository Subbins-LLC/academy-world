// Phase 12 done check: after three lessons with improving accuracy on one grammar point, it moves to mastered,
// and the parent chart shows it. Needs emulators + seed + dev server. Run: npm run check:progress [screenshot dir]
import { mkdirSync } from 'node:fs'
import { initializeApp as adminApp } from 'firebase-admin/app'
import { getAuth as adminAuth } from 'firebase-admin/auth'
import { getFirestore as adminDb } from 'firebase-admin/firestore'
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions'
import { chromium } from 'playwright-core'
import { DEMO_PASSWORD } from '../src/lib/demoAccounts'

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080'
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099'
const BASE = process.env.APP_URL ?? 'http://localhost:5173'
const OUT = process.argv[2] ?? 'screenshots'
mkdirSync(OUT, { recursive: true })
const SID = 'p-skill'
const PARENT = 'parent-skill'

let failed = 0
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
  if (!ok) failed++
}

adminApp({ projectId: 'demo-academy-world' })
const db = adminDb()
const auth = adminAuth()
// A class with a past-tense unit, one student and their parent.
await db.doc('classes/skillclass').set({ academyId: 'sunshine', name: 'Skillclass', level: 'A2', days: [1], time: '16:00', currentUnitId: 'skillclass-u1' })
await db.doc('units/skillclass-u1').set({
  academyId: 'sunshine', classId: 'skillclass', week: 1, status: 'published', title: 'Past tense',
  grammarPoint: { name: 'Past simple, irregular verbs', explanation: 'go-went, see-saw, buy-bought', examples: ['I went to the park.'] },
  targetPhrases: ['What did you do?'], vocabulary: ['went', 'saw'], practicePrompts: ['What did you do last Saturday?'],
})
// Fresh evidence each run (skill history persists otherwise).
await db.doc(`skills/${SID}`).delete().catch(() => undefined)
for (const c of ['lessons']) {
  const old = await db.collection(c).where('studentId', '==', SID).get()
  const w = db.bulkWriter(); old.docs.forEach((d) => void w.delete(d.ref)); await w.close()
}
await db.doc(`students/${SID}`).set({ academyId: 'sunshine', studentId: SID, name: 'Skylar Skill', firstName: 'Skylar', level: 'A2', classId: 'skillclass', parentIds: [PARENT], placedAt: new Date() })
await db.doc(`memory/${SID}`).set({ academyId: 'sunshine', studentId: SID, parentIds: [PARENT], name: 'Skylar Skill', level: 'A2', mistakes: [], interests: ['chess'], lastLessons: [], nextGoal: 'past tense' })
await db.doc(`users/${PARENT}`).set({ displayName: 'Skylar Parent', role: 'parent', academyId: 'sunshine' })
await auth.createUser({ uid: PARENT, email: `${PARENT}@sunshine.demo`, password: DEMO_PASSWORD }).catch(() => undefined)
await auth.setCustomUserClaims(PARENT, { role: 'parent', academyId: 'sunshine' })
await auth.createUser({ uid: `student-${SID}`, email: `${SID}@sunshine.demo`, password: DEMO_PASSWORD }).catch(() => undefined)
await auth.setCustomUserClaims(`student-${SID}`, { role: 'student', academyId: 'sunshine', studentId: SID })
await db.doc(`users/student-${SID}`).set({ displayName: 'Skylar Skill', role: 'student', academyId: 'sunshine', studentId: SID })

const app = initializeApp({ apiKey: 'demo-key', projectId: 'demo-academy-world', appId: 'demo-app' })
const authClient = getAuth(app)
connectAuthEmulator(authClient, 'http://127.0.0.1:9099', { disableWarnings: true })
const fns = getFunctions(app, 'us-central1')
connectFunctionsEmulator(fns, '127.0.0.1', 5001)
await signInWithEmailAndPassword(authClient, `${SID}@sunshine.demo`, DEMO_PASSWORD)
const turn = httpsCallable<object, { say: string }>(fns, 'teacherTurn')
const finish = httpsCallable<object, { notes: object }>(fns, 'finishLesson')

// Three lessons, each with the unit's grammar used correctly (no correction on it): accuracy improves 1/3 -> 2/3 -> 3/3.
const lessons = [
  ['i go to the park', 'i saw a dog', 'i buyed a book'], // 2 of 3 correct on the past
  ['i went to the park', 'i saw a dog', 'i bought a book'],
  ['i went to the park', 'i saw a big dog', 'i bought a book and i ate lunch'],
]
for (const [i, answers] of lessons.entries()) {
  const history: { role: string; text: string }[] = []
  const turns: { who: string; text: string; fix?: object; ok?: boolean }[] = []
  const g = (await turn({ start: true, history, lessonType: 'unit' })).data.say
  turns.push({ who: 'teacher', text: g }); history.push({ role: 'teacher', text: g })
  for (const a of answers) {
    const { stream, data } = await turn.stream({ text: a, history, lessonType: 'unit' })
    const says: string[] = []
    let fix: { better: string; why: string } | undefined
    let ok = false
    for await (const ev of stream as AsyncIterable<{ type: string; text?: string; better?: string; why?: string }>) {
      if (ev.type === 'say') says.push(ev.text!)
      if (ev.type === 'fix') fix = { better: ev.better!, why: ev.why! }
      if (ev.type === 'ok') ok = true
    }
    await data
    const r = says.join(' ')
    // Same as the browser sends: a correction, or (when the teacher marked it correct) ok: true.
    turns.push({ who: 'student', text: a, ...(fix ? { fix } : ok ? { ok: true } : {}) }, { who: 'teacher', text: r })
    history.push({ role: 'student', text: a }, { role: 'teacher', text: r })
  }
  await finish({ turns, score: 40 + i * 20, startedAt: Date.now() - 150000, lessonType: 'unit' })
  console.log(`      lesson ${i + 1} done`)
}
await new Promise((r) => setTimeout(r, 2500))
const skills = (await db.doc(`skills/${SID}`).get()).data() ?? {}
const items = (skills.items ?? []) as { label: string; kind?: string; status: string; attempts: number; correct: number; history: { correct: boolean }[] }[]
const grammar = items.find((i) => /past/i.test(i.label))
console.log('      skills:', JSON.stringify(items.map((i) => ({ label: i.label, status: i.status, correct: i.correct, attempts: i.attempts, last3: i.history.slice(-3).map((h) => h.correct) }))))
check(!!grammar && grammar.attempts === 3, `the grammar point has three lessons of evidence (${grammar?.attempts} attempts)`)
check(grammar?.status === 'mastered', `after three lessons with improving accuracy it is mastered (${grammar?.status})`)
// Only the practised grammar point may move: phrases the student never said and unrelated points stay unknown
// (before Dec 19 word overlap recorded unused phrases as "practising", which is what this used to look for).
check(items.filter((i) => i.status === 'mastered').every((i) => /past/i.test(i.label)) && items.filter((i) => i.kind === 'phrase').length === 0,
  `nothing unrelated is promoted: only the practised grammar point is mastered, unused phrases stay unknown (${items.map((i) => `${i.label}:${i.status}`).join(', ')})`)

// The parent view shows the skill map and the chart.
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`${BASE}/?e2e=1&as=${PARENT}@sunshine.demo`)
  await page.locator('[data-testid=hud-parent-view]').click({ timeout: 40000 })
  const ok = await page.waitForFunction(() => document.querySelector('[data-testid=skills-mastered]')?.textContent?.includes('1'), null, { timeout: 20000 }).then(() => true, () => false)
  check(ok, 'the parent sees the skill map with the mastered point')
  check((await page.locator('[data-testid=score-chart] rect').count()) >= 3, `the parent chart shows the lessons (${await page.locator('[data-testid=score-chart] rect').count()} bars)`)
  await page.screenshot({ path: `${OUT}/p12-parent-progress.png` })
  // Certificate
  await page.locator('[data-testid=print-certificate]').click()
  check(await page.waitForFunction(() => (document.querySelector('[data-testid=certificate]')?.textContent ?? '').includes('Certificate of Progress'), null, { timeout: 10000 }).then(() => true, () => false), 'the certificate opens in English')
  await page.locator('[data-testid=cert-lang-ko]').click()
  check(((await page.locator('[data-testid=certificate]').textContent()) ?? '').includes('성장 수료증'), 'the certificate is in Korean too')
  await page.screenshot({ path: `${OUT}/p12-certificate.png` })
  // The owner's board shows the skill progress too.
  await page.close() // one 3D page at a time (headless software rendering), like one person per browser
  const owner = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  owner.on('pageerror', (e) => errors.push(e.message))
  await owner.goto(`${BASE}/?e2e=1&as=demo-owner@sunshine.demo`)
  await owner.locator('[data-testid=hud-owner-board]').click({ timeout: 40000 })
  const board = await owner.waitForFunction(() => (document.querySelector('[data-testid=skills-summary]')?.textContent ?? '').match(/[1-9]\d* mastered/), null, { timeout: 20000 }).then(() => true, () => false)
  check(board, `the owner's board shows skill progress (${(await owner.locator('[data-testid=skills-summary]').textContent())?.trim().slice(0, 60)})`)
  await owner.screenshot({ path: `${OUT}/p12-owner-skills.png` })

  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 2).join(' | ') : ''}`)
} finally {
  await browser.close()
  // Leave the demo academy as it was: the test class, student and their lessons go away again.
  for (const path of ['classes/skillclass', 'units/skillclass-u1', `students/${SID}`, `memory/${SID}`, `skills/${SID}`, `streaks/${SID}`, `users/${PARENT}`, `users/student-${SID}`]) await db.doc(path).delete().catch(() => undefined)
  for (const d of (await db.collection('lessons').where('studentId', '==', SID).get()).docs) await d.ref.delete()
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll Phase 12 checks passed')
process.exit(failed ? 1 : 0)
