// Made-up demo data for "Sunshine English Academy". No real people.
// Deterministic (seeded random) so every seed run gives the same academy.

import { KST, kstAt, kstDayStart, kstDow, kstLabel, kstMonthId, kstWeekId } from './kst.js'
import { CURRICULUM, unitId } from './curriculum.js'
import { TEACHERS } from './teachers.js'

export const ACADEMY_ID = 'sunshine'

/** Collections that hold records belonging to an academy (used by the demo reset and the live clear). */
export const DEMO_COLLECTIONS = ['users', 'students', 'memory', 'lessons', 'schedule', 'trialBookings', 'invoices', 'staffLog', 'reports', 'classes', 'units', 'teacherNotes', 'invites', 'safetyLog', 'usage', 'streaks', 'skills', 'groupSessions', 'missions', 'presence', 'activationRequests']

function rng(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}


// Made-up English names, as many Korean academy students use, plus a made-up family name.
const STUDENT_NAMES = [
  ['Mina', 'Park'], ['Jun', 'Park'], ['Sora', 'Lee'], ['Daniel', 'Lee'], ['Yuna', 'Choi'],
  ['Hoon', 'Jung'], ['Grace', 'Kang'], ['Leo', 'Yoon'], ['Ella', 'Han'], ['Ryan', 'Shin'],
  ['Chloe', 'Oh'], ['Minho', 'Seo'], ['Ruby', 'Kwon'], ['Ethan', 'Hwang'], ['Hana', 'Song'],
  ['Kevin', 'Lim'], ['Jiwoo', 'Baek'], ['Lucy', 'Moon'], ['Owen', 'Jang'], ['Nari', 'Yoo'],
] as const

const PARENT_FIRST = ['Jiyoung', 'Sunhee', 'Minjung', 'Hyejin', 'Eunji', 'Seojin', 'Youngmi', 'Kyungsoo', 'Dongwoo', 'Sangmin']


const MISTAKES = [
  { key: 'since-for', text: "Mixes up 'since' and 'for'", said: 'I live here since three years.', better: 'I have lived here for three years.' },
  { key: 'third-s', text: "Drops the -s in the third person ('he go')", said: 'My brother go to school by bus.', better: 'My brother goes to school by bus.' },
  { key: 'irregular-past', text: "Regular past on irregular verbs ('buyed')", said: 'Yesterday I buyed a new pencil case.', better: 'Yesterday I bought a new pencil case.' },
  { key: 'articles', text: "Leaves out 'a' and 'the'", said: 'I saw dog in park.', better: 'I saw a dog in the park.' },
  { key: 'time-prep', text: "Mixes up 'in', 'on' and 'at' for times", said: 'I have piano class in Monday.', better: 'I have piano class on Monday.' },
  { key: 'make-do', text: "Mixes up 'make' and 'do'", said: 'I make my homework after dinner.', better: 'I do my homework after dinner.' },
  { key: 'much-many', text: "Uses 'much' with countable nouns", said: 'I have much friends.', better: 'I have many friends.' },
  { key: 'question-order', text: 'Word order in questions', said: 'Where you are going?', better: 'Where are you going?' },
  { key: 'plural', text: 'Forgets plural -s', said: 'I have two cat.', better: 'I have two cats.' },
  { key: 'perfect-past', text: 'Present perfect with a finished time', said: 'I have seen that movie yesterday.', better: 'I saw that movie yesterday.' },
] as const

const INTERESTS = ['soccer', 'K-pop dance', 'drawing', 'Minecraft', 'cooking', 'dinosaurs', 'space', 'piano', 'basketball', 'cats', 'baking', 'taekwondo', 'comics', 'swimming']

const PHRASES = ["I'm into…", 'How about…?', 'It depends on…', "I'm looking forward to…", 'To be honest…', 'As far as I know…', 'I used to…', 'Would you mind…?']

const GOALS = [
  'Speak for one minute about my weekend without stopping',
  'Ask and answer questions about hobbies',
  'Use the past tense correctly when telling a story',
  'Order food and ask for help in English',
  'Describe my school and friends',
]

// Three classes at different levels (functions/src/curriculum.ts). Students are spread round-robin, so the demo student
// (index 0) is in Eagles (Elementary) with her sister's class next door.
const CLASSES = CURRICULUM

export interface AuthUser {
  uid: string
  email: string
  displayName: string
  claims: Record<string, string>
}

export function buildDemoData(nowMs = Date.now()) {
  // History is anchored to the day the seed runs (Korean time): the two weeks before today. Computed inside so a
  // long-lived server instance rebuilding the demo on a later day still anchors the history to that day.
  const TODAY = kstDayStart(nowMs)
  const HISTORY_START = TODAY - 14 * KST.DAY
  const HISTORY_END = TODAY
  // Deterministic stream: every call produces the same academy for the same day.
  const rand = rng(20261214)
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rand() * a.length)]
  const pickN = <T,>(a: readonly T[], n: number) => [...a].sort(() => rand() - 0.5).slice(0, n)
  const docs: [string, Record<string, unknown>][] = []
  const authUsers: AuthUser[] = []
  const a = ACADEMY_ID
  const academyName = 'Sunshine English Academy'

  docs.push([
    `academies/${a}`,
    {
      name: academyName,
      city: 'Made-up City',
      timezone: 'Asia/Seoul',
      teacher: { name: 'Ms. Kim', label: 'AI teacher', intro: "I'm Ms. Kim, an AI teacher." },
      demo: true,
      // Fictional tuition and class facts for Sunshine English Academy. Other academies set their own in Setup >
      // Settings (or leave them blank, and the AI staff say they don't have that information).
      settings: { teacherName: 'Ms. Kim', teacherNameKo: '김 선생님', teacherLook: 'ms-kim', teacherVoice: 'cgSgspJ2msm6clMCkdW9', lessonLength: 'normal', color: '#f97316', timezone: 'Asia/Seoul', tuitionMonthly: 280000, currency: 'KRW', lessonMinutes: 50, ageRange: '7 to 14', trialPolicy: 'free 50-minute trial class' },
      // The pilot started when the made-up history starts (two weeks ago), so the owner's Plan & billing and Pilot
      // results cards show a pilot in progress with real numbers from the seeded lessons.
      createdAt: new Date(HISTORY_START - KST.H),
    },
  ])

  // Staff accounts
  const owner = { uid: 'owner-1', email: 'demo-owner@sunshine.demo', displayName: 'Director Han' }
  const teacherAdmin = { uid: 'teacher-admin-1', email: 'demo-teacher@sunshine.demo', displayName: 'Ms. Jo' } // the made-up human teacher
  for (const [u, role] of [[owner, 'owner'], [teacherAdmin, 'teacher-admin']] as const) {
    authUsers.push({ ...u, claims: { role, academyId: a } })
    docs.push([`users/${u.uid}`, { displayName: u.displayName, email: u.email, role, academyId: a }])
  }

  // Families: students 1+2 and 3+4 are siblings; everyone else has their own parent.
  const familyOf = (i: number) => (i < 2 ? 0 : i < 4 ? 1 : i - 2) // 18 families
  const parentUid = (f: number) => `parent-${String(f + 1).padStart(2, '0')}`

  for (let f = 0; f < 18; f++) {
    const childIdx = STUDENT_NAMES.findIndex((_, i) => familyOf(i) === f)
    const family = STUDENT_NAMES[childIdx][1]
    const uid = parentUid(f)
    const email = f === 0 ? 'demo-parent@sunshine.demo' : `${uid}@sunshine.demo`
    const displayName = `${PARENT_FIRST[f % PARENT_FIRST.length]} ${family}`
    authUsers.push({ uid, email, displayName, claims: { role: 'parent', academyId: a } })
    docs.push([`users/${uid}`, { displayName, email, role: 'parent', academyId: a, language: f % 3 === 0 ? 'en' : 'ko' }])
  }

  let lessonCount = 0
  STUDENT_NAMES.forEach(([first, family], i) => {
    const id = `s${String(i + 1).padStart(2, '0')}`
    const cls = CLASSES[i % CLASSES.length]
    const parentIds = [parentUid(familyOf(i))]
    // Levels vary within a class (Phase 11): in Eagles (A2), Ruby is Pre-A1 and Kevin is B1.
    const LEVEL_OVERRIDES: Record<string, string> = { s07: 'A1', s13: 'Pre-A1', s16: 'B1', s02: 'Pre-A1', s11: 'B2' }
    const level = LEVEL_OVERRIDES[`s${String(i + 1).padStart(2, '0')}`] ?? cls.level
    const age = 8 + Math.floor(rand() * 6)
    // The demo student's main weak point is 'since' vs 'for' (SPEC section 7 example).
    const mistakes = i === 0 ? [MISTAKES[0], MISTAKES[2]] : pickN(MISTAKES, 2)
    const interests = i === 0 ? ['soccer', 'drawing'] : pickN(INTERESTS, 2)
    const base = { academyId: a, studentId: id, parentIds }

    docs.push([`students/${id}`, { ...base, name: `${first} ${family}`, firstName: first, level, age, classId: cls.id, joinedAt: new Date('2026-09-01T00:00:00+09:00'), placedAt: new Date('2026-09-01T00:00:00+09:00') }])

    // Every student has a login (the demo student uses the one-click button; others are used by tests and the group class).
    {
      const uid = `student-${id}`
      const email = i === 0 ? 'demo-student@sunshine.demo' : `${id}@sunshine.demo`
      authUsers.push({ uid, email, displayName: `${first} ${family}`, claims: { role: 'student', academyId: a, studentId: id } })
      docs.push([`users/${uid}`, { displayName: `${first} ${family}`, email, role: 'student', academyId: a, studentId: id }])
    }

    // Lesson history: every class day in the two weeks before build week.
    const lessons: { date: Date; summary: string; score: number; minutes: number }[] = []
    // Points follow the live rule (10 for a sentence marked correct, 4 for one that got a correction) over a normal
    // lesson's five answers, so a judge's live lesson lands in the same range. Most students improve gently; one in
    // seven is drifting (their last lesson dips) next to the ones who stopped coming (the owner's "slipping" list).
    const dipping = i % 7 === 3
    const head = i % 3
    rand() // keeps the seeded random sequence as it was (weak points, interests and ages of later students unchanged)
    let lastClassDay = -1
    for (let d = HISTORY_START; d < HISTORY_END; d += KST.DAY) if (cls.days.includes(kstDow(d))) lastClassDay = d
    for (let day = HISTORY_START; day < HISTORY_END; day += KST.DAY) {
      if (!cls.days.includes(kstDow(day))) continue
      // A few students have been skipping (the owner's "students slipping" list).
      const slipping = i % 7 === 6
      if (slipping && day > HISTORY_START + 5 * KST.DAY) continue
      const date = new Date(kstAt(day, cls.time))
      const m = mistakes[lessons.length % mistakes.length]
      const topic = pick(interests)
      const phrase = pick(PHRASES)
      const L = lessons.length
      const isLast = day === lastClassDay
      let extraOk = Math.min(3, Math.floor((L + head) / 2))
      if (dipping && isLast && extraOk > 0) extraOk -= 1
      const m2 = mistakes[(lessons.length + 1) % mistakes.length]
      const okLines = [`I like ${topic} a lot.`, `My friend and I talk about ${topic}.`, `I want to learn more about ${topic}.`]
      // Answers 1–2: the remembered mistake, then the fixed sentence. Answers 3–5: correct, or a second slip.
      const extra = [0, 1, 2].map((k) => (k < extraOk ? { said: okLines[k], ok: true as const } : { said: m2.said, fix: m2.better, note: m2.text }))
      const score = 4 + 10 + extra.reduce((t, e) => t + ('ok' in e ? 10 : 4), 0)
      rand() // (the old per-lesson score step drew here; kept so the sequence is unchanged)
      const minutes = 3 + Math.floor(rand() * 3)
      const summary = `Talked about ${topic}. Practised: ${m.text.toLowerCase()}. New phrase: "${phrase}"`
      const lessonId = `${id}-${date.getTime()}`
      // A few made-up "flagged moments" for the teacher's room (Phase 8).
      const flag =
        i === 2 && lessons.length === 1 ? { flagged: true, flagReason: 'Off topic: asked Ms. Kim for her phone number; Ms. Kim steered back to the lesson.' }
        : i === 5 && lessons.length === 0 ? { flagged: true, flagReason: 'Seemed upset ("I hate English"); Ms. Kim encouraged them. Worth a check-in.' }
        : i === 9 && lessons.length === 2 ? { flagged: true, flagReason: 'Several corrections in a row; may need easier practice.' }
        : {}
      docs.push([
        `lessons/${lessonId}`,
        {
          ...base,
          date,
          minutes,
          turns: [
            { who: 'teacher', text: `Hi ${first}! Tell me about ${topic}. What did you do this week?` },
            { who: 'student', text: m.said, fix: { better: m.better, why: m.text } },
            { who: 'teacher', text: `Nice! Small fix: "${m.better}" Can you say it again?` },
            { who: 'student', text: m.better, ok: true },
            ...extra.flatMap((e, k) => [
              { who: 'teacher', text: k === 0 ? `Perfect. Tell me more about ${topic}.` : 'Good. And one more?' },
              'ok' in e ? { who: 'student', text: e.said, ok: true } : { who: 'student', text: e.said, fix: { better: e.fix, why: e.note } },
            ]),
            { who: 'teacher', text: `Great work today. Here's a new phrase for you: "${phrase}"` },
          ],
          corrections: [{ said: m.said, better: m.better, note: m.text }, ...extra.filter((e) => !('ok' in e)).map((e) => ({ said: e.said, better: (e as { fix: string }).fix, note: (e as { note: string }).note }))],
          newPhrase: phrase,
          score,
          summary,
          ...flag,
        },
      ])
      lessons.push({ date, summary, score, minutes })
      lessonCount++
    }

    // Last week's parent report for the demo family, so the parent demo opens on a real report (this week's are
    // written by the owner's "Write reports" button). Its counts come from the same seeded lessons (never a fixed
    // "three lessons, nine minutes"). Written in the voice the AI teacher uses for these notes.
    if (familyOf(i) === 0) {
      const [m1] = mistakes
      const hobby = interests[0]
      const week = kstWeekId(TODAY - 7 * KST.DAY)
      const inWeek = lessons.filter((l) => kstWeekId(l.date.getTime()) === week)
      const n = inWeek.length
      const mins = inWeek.reduce((t, l) => t + l.minutes, 0)
      const enN = (['no', 'one', 'two', 'three', 'four', 'five'] as const)[n] ?? String(n)
      docs.push([`reports/${id}_${week}`, {
        ...base, studentName: `${first} ${family}`, week, lessons: n, minutes: mins,
        en: `${first} had ${enN} short speaking lesson${n === 1 ? '' : 's'} this week (${mins} minutes of practice) and talked happily about ${hobby}. We are still practising one thing: ${m1.text.toLowerCase()} — for example "${m1.said}" should be "${m1.better}" ${first} fixed it on the second try. At home, ask one question a day about ${hobby} and let ${first} answer in a full sentence. Ms. Kim (AI teacher)`,
        ko: `${first} 학생은 이번 주 짧은 말하기 수업을 ${n}번 했고(연습 ${mins}분) ${hobby} 이야기를 즐겁게 했습니다. 아직 연습 중인 부분이 있습니다: 예를 들어 "${m1.said}"는 "${m1.better}"라고 해야 해요. 두 번째 시도에서 스스로 고쳤습니다. 집에서 하루에 한 번 ${hobby}에 대해 질문하고 완전한 문장으로 대답하게 해 주세요. 김 선생님 (AI 선생님)`,
        writtenBy: 'Ms. Kim (AI teacher)', aiGenerated: true, seeded: true, createdAt: new Date(TODAY - 3 * KST.DAY), sentAt: null,
      }])
    }



    // Skill map from the lessons above (SPEC Phase 12): earlier units' grammar and phrases, this week's unit,
    // and the student's own recurring mistakes, each with lesson evidence. The live lessons keep updating it.
    {
      type Seeded = { key: string; label: string; kind: 'grammar' | 'phrase'; status: 'new' | 'practising' | 'mastered'; attempts: number; correct: number; history: { at: Date; correct: boolean }[]; lastSeenAt: Date | null; rate: number }
      const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9' ]/g, ' ').replace(/\s+/g, ' ').trim()
      const at = lessons.map((l) => l.date)
      const item = (key: string, label: string, kind: 'grammar' | 'phrase', status: Seeded['status']): Seeded => {
        const pattern = status === 'mastered' ? [false, true, true] : status === 'practising' ? [false, true, false] : []
        const hist = pattern.map((correct, k) => ({ at: at[Math.max(0, at.length - pattern.length + k)] ?? new Date(TODAY - (3 - k) * KST.DAY), correct }))
        const correct = hist.filter((h) => h.correct).length
        return { key, label, kind, status, attempts: hist.length, correct, history: hist, lastSeenAt: hist.at(-1)?.at ?? null, rate: hist.length ? Math.round((correct / hist.length) * 100) / 100 : 0 }
      }
      const items: Seeded[] = []
      for (const u of cls.units.filter((u) => u.week < cls.currentWeek)) {
        items.push(item(`grammar:${norm(u.grammarPoint.name)}`, u.grammarPoint.name, 'grammar', rand() < 0.7 ? 'mastered' : 'practising'))
        for (const ph of u.targetPhrases.slice(0, 2)) items.push(item(`phrase:${norm(ph)}`, ph, 'phrase', rand() < 0.55 ? 'mastered' : 'practising'))
      }
      const cur = cls.units.find((u) => u.week === cls.currentWeek)
      if (cur) items.push(item(`grammar:${norm(cur.grammarPoint.name)}`, cur.grammarPoint.name, 'grammar', 'practising'))
      mistakes.forEach((m, k) => items.push(item(`mistake:${norm(m.text)}`, m.text, 'grammar', k === 0 ? 'practising' : rand() < 0.5 ? 'mastered' : 'practising')))
      if (lessons.length) {
        docs.push([`skills/${id}`, {
          academyId: a, studentId: id, parentIds, level, updatedAt: lessons.at(-1)!.date, items, seeded: true,
          counts: { mastered: items.filter((x) => x.status === 'mastered').length, practising: items.filter((x) => x.status === 'practising').length, new: 0 },
        }])
      }
    }

    // Practice habits start empty (Phase 13): the student's own cosmetic choice lives here.
    docs.push([`streaks/${id}`, { academyId: a, studentId: id, parentIds, current: 0, longest: 0, lastDay: '', days: [], missions: 0, badges: [], cosmetic: 'none' }])
    const last = lessons[lessons.length - 1]
    docs.push([
      `memory/${id}`,
      {
        ...base,
        name: `${first} ${family}`,
        level,
        goals: [pick(GOALS)],
        mistakes: mistakes.map((m) => `${m.text}: said "${m.said}"`),
        interests,
        lastLessons: lessons.slice(-3).reverse(),
        nextGoal: i === 0 ? "Use 'for' with a length of time and 'since' with a starting point" : `Work on: ${mistakes[0].text.toLowerCase()}`,
        practiceMinutesTotal: lessons.length * 3,
        updatedAt: last?.date ?? new Date(HISTORY_START),
      },
    ])

    // December tuition, test mode only. A few unpaid.
    const month = kstMonthId(TODAY)
    docs.push([
      `invoices/${id}-${month}`,
      { ...base, month, amount: 280000, currency: 'KRW', status: i % 5 === 3 ? 'unpaid' : 'paid', testMode: true, createdAt: new Date(kstAt(TODAY - 13 * KST.DAY, '09:00')) },
    ])
  })

  // Classes and their weekly units; each class has a current unit the lesson uses.
  for (const c of CLASSES) {
    docs.push([`classes/${c.id}`, {
      academyId: a, name: c.name, level: c.level, days: c.days, time: c.time, aiTeacherId: c.aiTeacherId ?? 'ms-kim',
      teacherUid: 'teacher-admin-1', teacherName: 'Ms. Jo', currentUnitId: unitId(c.id, c.currentWeek),
    }])
    for (const u of c.units) {
      docs.push([`units/${unitId(c.id, u.week)}`, {
        academyId: a, classId: c.id, ...u, status: 'published', source: 'curriculum', createdBy: 'teacher-admin-1', createdAt: new Date(HISTORY_START),
      }])
    }
  }
  for (const c of CLASSES) {
    for (const day of c.days) {
      // Each class's own AI teacher (Ms. Luna and Mr. Max teach the other classes).
      const tName = c.aiTeacherId && c.aiTeacherId !== 'ms-kim' ? TEACHERS[c.aiTeacherId as keyof typeof TEACHERS]?.name ?? 'Ms. Kim' : 'Ms. Kim'
      docs.push([`schedule/${c.id}-${day}`, { type: 'class', academyId: a, classId: c.id, className: c.name, day, time: c.time, minutes: 50, teacher: `${tName} (AI teacher)` }])
    }
  }

  // One trial already booked by the front desk, two days from today.
  const trialAt = kstAt(TODAY + 2 * KST.DAY, '16:00')
  docs.push([
    'trialBookings/trial-001',
    { academyId: a, parentUid: null, parentName: 'Made-up Visitor', childName: 'Sam', childAge: 9, slotAt: new Date(trialAt), slotLabel: kstLabel(trialAt), status: 'booked', bookedBy: 'front-desk', createdAt: new Date(TODAY - 2 * KST.DAY + 10 * KST.H) },
  ])
  docs.push(['schedule/trial-001', { type: 'trial', academyId: a, at: new Date(trialAt), label: `Free trial: Sam (9)`, trialId: 'trial-001' }])

  const ago = (days: number, hhmm: string) => kstAt(TODAY - days * KST.DAY, hhmm)
  const log = [
    [ago(3, '18:20'), 'teacher', 'Finished 9 lessons and updated student memory'],
    [ago(2, '10:15'), 'front-desk', `Booked a free trial for Sam (age 9), ${kstLabel(trialAt)}`],
    [ago(2, '10:16'), 'front-desk', 'Handed off to billing: trial welcome pack for Sam'],
    [ago(2, '10:16') + 30_000, 'billing', 'Drafted a trial welcome pack (test mode) and flagged 4 unpaid invoices'],
  ] as const
  log.forEach(([at, who, what], k) => docs.push([`staffLog/log-${k + 1}`, { academyId: a, at: new Date(at), who, what }]))

  // The safety log, so an owner can see the safety layer at work in the demo (made up, matching the flagged lessons
  // in the teacher's room). Excerpts are redacted exactly as the live safety layer stores them.
  const safety = [
    ['s03', ago(9, '16:12'), 'personal-info', 'My phone number is [removed]. Can you call me?', 'Removed before the AI saw it. Ms. Kim said she can’t take personal details and went back to the lesson.'],
    ['s06', ago(12, '16:08'), 'unsafe', 'I hate English, this is stupid', 'Ms. Kim stayed kind, encouraged them and made the next question easier. Worth a check-in.'],
    ['s14', ago(5, '17:41'), 'output-blocked', '[a sentence about a scary film scene]', 'An AI sentence was blocked by the content filter and replaced with a safe one before it was spoken.'],
  ] as const
  safety.forEach(([studentId, at, kind, excerpt, action], k) =>
    docs.push([`safetyLog/demo-${k + 1}`, { academyId: a, studentId, kind, excerpt, action, at: new Date(at), seeded: true }]))

  // This month's AI usage for the seeded lessons, at the measured rates (README "Business": ~$0.09 per lesson with
  // ElevenLabs eleven_v4 voice; a reports run ~$0.02), so the owner's board shows a real cost estimate, not $0.
  const month = kstMonthId(TODAY)
  const thisMonth = docs.filter(([path, d]) => path.startsWith('lessons/') && kstMonthId((d.date as Date).getTime()) === month)
  const lessonUsd = thisMonth.length * 0.09
  docs.push([`usage/${a}_${month}`, {
    academyId: a, month, updatedAt: new Date(TODAY), seeded: true,
    calls: thisMonth.length * 8 + 2, tokensIn: thisMonth.length * 8 * 1080, tokensOut: thisMonth.length * 8 * 80,
    ttsChars: thisMonth.length * 8 * 134, lessonMinutes: thisMonth.reduce((n, [, d]) => n + (Number(d.minutes) || 0), 0),
    costUsd: Math.round((lessonUsd + 0.02) * 1000) / 1000,
    byKind: { lesson: { calls: thisMonth.length * 8, costUsd: lessonUsd }, reports: { calls: 2, costUsd: 0.02 } },
  }])

  return { academyName, docs, authUsers, lessonCount }
}
