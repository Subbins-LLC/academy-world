// Phase 11 done check: a Pre-A1 and a B1 demo student get clearly different lessons on the same unit;
// placement gives sensible levels to three scripted students. Needs emulators + seed + dev server.
// Run: npm run check:levels [screenshot dir]   (the judge reads OPENSCALE_API_KEY from functions/.secret.local, never printed)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { initializeApp as adminApp } from 'firebase-admin/app'
import { getAuth as adminAuth } from 'firebase-admin/auth'
import { getFirestore as adminDb } from 'firebase-admin/firestore'
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword, signOut } from 'firebase/auth'
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions'
import { chromium, type Browser, type Page } from 'playwright-core'
import { DEMO_PASSWORD } from '../src/lib/demoAccounts'
import { resetCurrentUnits } from './lib/resetUnits'

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080'
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099'
const BASE = process.env.APP_URL ?? 'http://localhost:5173'
const OUT = process.argv[2] ?? 'screenshots'
mkdirSync(OUT, { recursive: true })
const LEVEL_ORDER = ['Pre-A1', 'A1', 'A2', 'B1', 'B2']

let failed = 0
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
  if (!ok) failed++
}
const until = async (p: Page, fn: () => Promise<boolean>, ms = 25000) => {
  const t0 = Date.now()
  while (!(await fn().catch(() => false)) && Date.now() - t0 < ms) await p.waitForTimeout(80)
  return fn().catch(() => false)
}
const phase = (p: Page) => p.getAttribute('[data-testid=lesson-phase]', 'data-phase', { timeout: 1000 }).catch(() => null)
const teacherLines = async (p: Page) =>
  (await p.locator('[data-testid=transcript] > div').allTextContents()).map((x) => x.replace(/\s+/g, ' ').trim()).filter((x) => /^Ms\. Kim:/.test(x)).map((x) => x.replace(/^Ms\. Kim:/, ''))
const errors: string[] = []

async function lesson(browser: Browser, as: string, type: string, lines: string[], keepOpen = false) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`${BASE}/?e2e=1&as=${encodeURIComponent(as)}`)
  await page.waitForFunction(() => (window as unknown as { __academy?: unknown }).__academy, null, { timeout: 40000 })
  await page.keyboard.down('w')
  await page.locator('[data-testid=start-lesson]').waitFor({ timeout: 40000 })
  await page.waitForTimeout(300)
  await page.keyboard.up('w')
  await page.locator('[data-testid=start-lesson]').click()
  await page.locator(`[data-testid=lt-${type}]`).click()
  await until(page, async () => ((await teacherLines(page))[0] ?? '').length > 30 && (await phase(page)) !== 'starting')
  for (const line of lines) {
    await until(page, async () => (await phase(page)) === 'listening', 30000)
    const n = (await teacherLines(page)).length
    await page.locator('[data-testid=type-box]').fill(line)
    await page.keyboard.press('Enter')
    await until(page, async () => (await teacherLines(page)).length > n && (await phase(page)) !== 'thinking', 20000)
    await page.waitForTimeout(1200)
  }
  await until(page, async () => (await phase(page)) === 'listening' || (await phase(page)) === 'done', 30000)
  // Read everything needed from this page, then close it: two software-rendered 3D pages at once starve the CPU.
  const said = await teacherLines(page)
  const meta = (await page.locator('[data-testid=lesson-meta]').textContent()) ?? ''
  const shot = await page.screenshot()
  if (!keepOpen) await ctx.close()
  return { page, said, meta, shot }
}

const words = (t: string) => t.split(/\s+/).filter(Boolean).length
const avgSentence = (lines: string[]) => {
  const sentences = lines.join(' ').split(/(?<=[.!?])\s+/).filter((x) => x.trim())
  return sentences.reduce((n, s) => n + words(s), 0) / Math.max(1, sentences.length)
}

const key = readFileSync('functions/.secret.local', 'utf8').match(/^OPENSCALE_API_KEY=(.+)$/m)![1].trim()
async function judge(a: string[], b: string[]) {
  const r = await fetch('https://api.openscale.so/v1/chat/completions', {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'deepseek/deepseek-v4.1-flash', temperature: 0, max_tokens: 200, reasoning_effort: 'none', response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: 'You compare two English lessons for children. Reply with JSON only.' },
        { role: 'user', content: `Lesson A (teacher lines):\n${a.join('\n')}\n\nLesson B (teacher lines):\n${b.join('\n')}\n\nLesson A is meant for a Pre-A1 starter, lesson B for a B1 intermediate learner. Are they clearly different in difficulty (vocabulary, sentence length, question types), with A clearly easier and each suitable for its level? Return {"clearly_different": true or false, "reason": "one sentence"}` },
      ],
    }),
  })
  const j = await r.json()
  const t = j.choices?.[0]?.message?.content ?? '{}'
  return JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)) as { clearly_different: boolean; reason: string }
}

await resetCurrentUnits() // start from the seeded current units, whatever ran before
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
try {
  // ---- Part A: same unit, different levels. Each student answers the way a learner at their level would
  // (identical beginner answers would rightly make the B1 lesson easier through live difficulty adjustment).
  const ruby = await lesson(browser, 's13@sunshine.demo', 'unit', ['park', 'yes. dog', 'i eat rice'])
  const kevin = await lesson(browser, 's16@sunshine.demo', 'unit', [
    'Last Saturday I go to the river park with my cousins and we rode bikes for two hours.',
    'I liked it because the weather was perfect, but I was very tired after.',
    'I buyed a new comic book, because my friend recommended it to me.',
  ])
  console.log(`      Ruby (Pre-A1):\n        ${ruby.said.join('\n        ')}\n      Kevin (B1):\n        ${kevin.said.join('\n        ')}`)
  const sameUnit = /last weekend/i.test(ruby.said[0] ?? '') && /last weekend/i.test(kevin.said[0] ?? '')
  check(sameUnit, 'both practise the same unit ("Last weekend")')
  const [ra, ka] = [avgSentence(ruby.said), avgSentence(kevin.said)]
  check(ra < ka * 0.85, `Pre-A1 sentences are shorter (${ra.toFixed(1)} vs ${ka.toFixed(1)} words per sentence)`)
  check(ruby.meta.includes('Starter') && kevin.meta.includes('Intermediate'), 'the board shows each student\'s level in plain words (Starter, Intermediate)')
  let j = await judge(ruby.said, kevin.said)
  if (!j.clearly_different) j = await judge(ruby.said, kevin.said)
  check(j.clearly_different, `a judge model rates them clearly different and level-appropriate: ${j.reason}`)
  writeFileSync(`${OUT}/p11-pre-a1.png`, ruby.shot)
  writeFileSync(`${OUT}/p11-b1.png`, kevin.shot)
  // One 3D page at a time from here (headless software rendering), like one person per browser.

  // ---- Part B: placement for three scripted new students ----
  adminApp({ projectId: 'demo-academy-world' })
  const db = adminDb()
  const scripted = [
    { id: 'p-beginner', name: 'Toby Starter', expect: ['Pre-A1', 'A1'], answers: ['red', 'i... park', 'no', 'i dont know'] },
    { id: 'p-middle', name: 'Lena Middle', expect: ['A2', 'B1'], answers: ['My favorite color is blue.', 'Last weekend I went to the park with my family and we played badminton.', 'One time my dad bought a puppy for my birthday and I was very surprised.', 'I think homework is a little bit good because we can practice, but too much is bad.'] },
    { id: 'p-advanced', name: 'Noah Fluent', expect: ['B1', 'B2'], answers: ["I'd say green, because it reminds me of the forest near my grandparents' house.", 'Last weekend I visited a science museum with my cousins; we tried a virtual reality exhibit about space, which was fascinating.', 'When I was ten, I won a school speech contest even though I had been really nervous, so I was surprised and proud at the same time.', 'Personally, I think a small amount of homework is useful, since it helps us review, but if teachers give too much, students lose time for hobbies and sleep, which matter too.'] },
  ]
  for (const s of scripted) {
    await db.doc(`students/${s.id}`).set({ academyId: 'sunshine', studentId: s.id, name: s.name, firstName: s.name.split(' ')[0], level: 'A1', classId: 'eagles', parentIds: [] })
    await adminAuth().createUser({ uid: `student-${s.id}`, email: `${s.id}@sunshine.demo`, password: DEMO_PASSWORD }).catch(() => undefined)
    await adminAuth().setCustomUserClaims(`student-${s.id}`, { role: 'student', academyId: 'sunshine', studentId: s.id })
    await db.doc(`users/student-${s.id}`).set({ displayName: s.name, role: 'student', academyId: 'sunshine', studentId: s.id })
  }
  const results: string[] = []
  // The first one in the browser (chooser offers placement; the scorecard shows the level)…
  const first = await lesson(browser, `${scripted[0].id}@sunshine.demo`, 'placement', scripted[0].answers, true)
  await until(first.page, async () => (await phase(first.page)) === 'done' || (await first.page.locator('[data-testid=end-lesson]').count()) > 0, 30000)
  if ((await phase(first.page)) !== 'done') await first.page.locator('[data-testid=end-lesson]').click()
  await until(first.page, async () => (await first.page.locator('[data-testid=placement-result]').count()) > 0, 40000)
  // The scorecard shows the plain name; the stored codes are compared below.
  const NAME_TO_CODE: Record<string, string> = { Starter: 'Pre-A1', Beginner: 'A1', Elementary: 'A2', Intermediate: 'B1', Advanced: 'B2' }
  const shown = ((await first.page.locator('[data-testid=placement-result] .text-2xl').textContent()) ?? '').match(/Starter|Beginner|Elementary|Intermediate|Advanced/)?.[0] ?? '?'
  results.push(NAME_TO_CODE[shown] ?? shown)
  await first.page.screenshot({ path: `${OUT}/p11-placement.png` })
  await first.page.context().close()
  // …the other two through the same functions directly.
  const app = initializeApp({ apiKey: 'demo-key', projectId: 'demo-academy-world', appId: 'demo-app' })
  const auth = getAuth(app)
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  const fns = getFunctions(app, 'us-central1')
  connectFunctionsEmulator(fns, '127.0.0.1', 5001)
  for (const s of scripted.slice(1)) {
    await signInWithEmailAndPassword(auth, `${s.id}@sunshine.demo`, DEMO_PASSWORD)
    const turn = httpsCallable<object, { say: string }>(fns, 'teacherTurn')
    const turns: { who: string; text: string }[] = []
    const history: { role: string; text: string }[] = []
    const g = (await turn({ start: true, lessonType: 'placement' })).data.say
    turns.push({ who: 'teacher', text: g })
    history.push({ role: 'teacher', text: g })
    for (const a of s.answers) {
      const r = (await turn({ text: a, history, lessonType: 'placement' })).data.say
      turns.push({ who: 'student', text: a }, { who: 'teacher', text: r })
      history.push({ role: 'student', text: a }, { role: 'teacher', text: r })
    }
    const done = (await httpsCallable<object, { placement: { level: string } }>(fns, 'finishLesson')({ turns, score: 0, startedAt: Date.now() - 120000, lessonType: 'placement' })).data
    results.push(done.placement.level)
    await signOut(auth)
  }
  scripted.forEach((s, i) => check(s.expect.includes(results[i]), `placement: ${s.name} -> ${results[i]} (expected ${s.expect.join(' or ')})`))
  check(LEVEL_ORDER.indexOf(results[0]) < LEVEL_ORDER.indexOf(results[1]) && LEVEL_ORDER.indexOf(results[1]) <= LEVEL_ORDER.indexOf(results[2]), `placement levels are in a sensible order (${results.join(' < ')})`)
  const saved = (await db.doc('students/p-advanced').get()).get('level')
  check(saved === results[2], `the placement level is saved on the student (${saved})`)

  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`)
} finally {
  await browser.close()
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll Phase 11 checks passed')
process.exit(failed ? 1 : 0)
