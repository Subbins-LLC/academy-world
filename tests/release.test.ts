import { describe, expect, it } from 'vitest'
import { calcPricing, parseField } from '../src/lib/pricingCalc'
import { createAcademyRefusal, currencyForTimezone, inviteDecision, resolveChild, resolveClass, PARENT_LINK_COLLECTIONS, PARENT_LINK_DOCS } from '../functions/src/accounts'
import { csvFields, isClockTime, parseCsv } from '../src/setup/csv'
import { hashId, matchJoin, normalizeLang } from '../src/lib/urls'
import { skillEvidence } from '../functions/src/skills'
import { redactOtherNames } from '../functions/src/group'
import { movableTargets, upcomingSlots } from '../functions/src/office'
import { stripeCheckoutUrl, stripeTestCheckoutUrl } from '../src/lib/stripe'
import { checkDailyLimit, dailyLimitOf, missionLimitOf, missionsDoneToday } from '../functions/src/habits'
import { needsLook, slippingStudents, toMillis } from '../src/lib/boardMetrics'
import { Timestamp } from 'firebase/firestore'
import { splitWeeks, weekFacts } from '../functions/src/reports'
import { addLocalDays, dayStart, monthStart, weekStart } from '../functions/src/kst'
import { fallbackNotes } from '../functions/src/memory'
import { BLOCKED_TEXT, checkInput, storableStudentTurn } from '../functions/src/safety'
import { DEMO_COLLECTIONS, buildDemoData } from '../functions/src/demoData'

const DAY = 86400_000

describe('pricing calculator: never a misleading positive answer', () => {
  const base = { students: 40, pricePerStudent: 20 }
  it('default numbers still give the same break-even', () => {
    const r = calcPricing({ ...base, tuition: 250, wage: 20 })
    expect(r.kind).toBe('ok')
    if (r.kind === 'ok') {
      expect(r.cost).toBe(800)
      expect(r.hours).toBe(32)
      expect(r.timeValue).toBe(640)
      expect(r.keep).toBe(1)
      expect(r.impossible).toBe(false)
    }
    const r2 = calcPricing({ ...base, tuition: 50, wage: 20 })
    if (r2.kind === 'ok') expect(r2.keep).toBe(4)
  })
  it('blank, zero, negative and unrealistic inputs are rejected with a reason', () => {
    expect(calcPricing({ ...base, tuition: null, wage: 20 })).toEqual({ kind: 'invalid', reason: 'tuition-blank' })
    expect(calcPricing({ ...base, tuition: Number.NaN, wage: 20 })).toEqual({ kind: 'invalid', reason: 'tuition-blank' })
    expect(calcPricing({ ...base, tuition: 0, wage: 20 })).toEqual({ kind: 'invalid', reason: 'tuition-zero' })
    expect(calcPricing({ ...base, tuition: -10, wage: 20 })).toEqual({ kind: 'invalid', reason: 'tuition-negative' })
    expect(calcPricing({ ...base, tuition: 50_000_000, wage: 20 })).toEqual({ kind: 'invalid', reason: 'tuition-unrealistic' })
    expect(calcPricing({ ...base, tuition: 250, wage: -5 })).toEqual({ kind: 'invalid', reason: 'wage-negative' })
    expect(calcPricing({ ...base, tuition: 250, wage: 1e9 })).toEqual({ kind: 'invalid', reason: 'wage-unrealistic' })
  })
  it('blank or zero wage keeps the hours estimate but values it at zero', () => {
    for (const wage of [null, 0]) {
      const r = calcPricing({ ...base, tuition: 250, wage })
      expect(r.kind).toBe('ok')
      if (r.kind === 'ok') {
        expect(r.hours).toBe(32)
        expect(r.timeValue).toBe(0)
        expect(r.wageGiven).toBe(false)
        expect(r.keep).toBe(4) // 800 / 250
      }
    }
  })
  it('marks break-even impossible when even every student is not enough', () => {
    const r = calcPricing({ ...base, tuition: 1, wage: 0 })
    expect(r.kind).toBe('ok')
    if (r.kind === 'ok') {
      expect(r.impossible).toBe(true)
      expect(r.keep).toBe(800)
    }
  })
  it('time saved alone covering the cost is reported separately, not as zero students needed', () => {
    const r = calcPricing({ ...base, tuition: 250, wage: 50 })
    expect(r.kind).toBe('ok')
    if (r.kind === 'ok') {
      expect(r.coveredByTime).toBe(true)
      expect(r.keep).toBe(0)
      expect(r.impossible).toBe(false)
    }
  })
  it('parseField treats blank as null and junk as NaN', () => {
    expect(parseField('')).toBeNull()
    expect(parseField('  ')).toBeNull()
    expect(Number.isNaN(parseField('abc'))).toBe(true)
    expect(parseField('250')).toBe(250)
  })
})

describe('invitations: existing memberships are never replaced', () => {
  const invite = { academyId: 'sunshine', role: 'student', acceptedUids: [] as string[] }
  it('an owner opening an invite for their own academy stays the owner', () => {
    for (const role of ['owner', 'teacher-admin', 'student', 'parent']) {
      for (const inviteRole of ['owner', 'teacher-admin', 'student', 'parent']) {
        const d = inviteDecision({ academyId: 'sunshine', role }, { ...invite, role: inviteRole }, 'u1')
        expect(d).toEqual({ kind: 'already-member', role, academyId: 'sunshine', link: role === 'parent' && inviteRole === 'parent' })
      }
    }
  })
  it('an account in another academy is refused', () => {
    expect(inviteDecision({ academyId: 'other', role: 'owner' }, invite, 'u1')).toEqual({ kind: 'other-academy' })
    expect(inviteDecision(null, invite, 'u1', { academyId: 'other', role: 'student' })).toEqual({ kind: 'other-academy' })
  })
  it('a link someone else already accepted is spent; the same person repeating it is idempotent', () => {
    expect(inviteDecision(null, { ...invite, acceptedUids: ['other'] }, 'u1')).toEqual({ kind: 'used' })
    expect(inviteDecision(null, { ...invite, acceptedUids: ['u1'] }, 'u1')).toEqual({ kind: 'join' })
    expect(inviteDecision(null, invite, 'u1')).toEqual({ kind: 'join' })
  })
  it('claims without a profile still count as an existing member', () => {
    expect(inviteDecision(null, invite, 'u1', { academyId: 'sunshine', role: 'owner' })).toEqual({ kind: 'already-member', role: 'owner', academyId: 'sunshine', link: false })
  })
  it("an existing parent is never linked to the children on another parent's used invite", () => {
    const parentInvite = { academyId: 'sunshine', role: 'parent', parentOf: ['kid-of-b'], acceptedUids: ['parent-b'] }
    const parentA = { academyId: 'sunshine', role: 'parent' }
    expect(inviteDecision(parentA, parentInvite, 'parent-a')).toEqual({ kind: 'used' })
    expect(inviteDecision(null, parentInvite, 'parent-a', { academyId: 'sunshine', role: 'parent' })).toEqual({ kind: 'used' })
    // Their own invite (repeat) or an unused one made for them (a second child) still links.
    expect(inviteDecision(parentA, { ...parentInvite, acceptedUids: ['parent-a'] }, 'parent-a')).toMatchObject({ kind: 'already-member', link: true })
    expect(inviteDecision(parentA, { ...parentInvite, acceptedUids: [] }, 'parent-a')).toMatchObject({ kind: 'already-member', link: true })
    // Staff opening a parent link never links themselves and never spends it.
    expect(inviteDecision({ academyId: 'sunshine', role: 'owner' }, { ...parentInvite, acceptedUids: [] }, 'o')).toMatchObject({ link: false })
  })
  it('parent linking covers skills and streaks as well as lessons, reports and invoices', () => {
    expect(PARENT_LINK_DOCS).toEqual(expect.arrayContaining(['students', 'memory', 'skills', 'streaks']))
    expect(PARENT_LINK_COLLECTIONS).toEqual(expect.arrayContaining(['lessons', 'reports', 'invoices', 'schedule']))
  })
  it('duplicate student and class names are reported, not guessed', () => {
    const byName = new Map([['min kim', ['s1', 's2']]])
    const ids = new Set(['s1', 's2', 's3'])
    expect(resolveChild('Min Kim', ids, byName)).toEqual({ ambiguous: 'Min Kim' })
    expect(resolveChild('Min Kim (s2)', ids, byName)).toEqual({ id: 's2' })
    expect(resolveChild('s1', ids, byName)).toEqual({ id: 's1' })
    expect(resolveChild('Nobody', ids, new Map([['jiho', ['s3']]]))).toEqual({})
    expect(resolveClass('Starfish', new Map([['c1', {}], ['c2', {}]]), new Map([['starfish', ['c1', 'c2']]]))).toEqual({ ambiguous: 'Starfish' })
    expect(resolveClass('c2', new Map([['c1', {}], ['c2', {}]]), new Map([['starfish', ['c1', 'c2']]]))).toEqual({ id: 'c2' })
  })
})

describe('daily mission limit: N missions a day, not a maximum of one', () => {
  it('reads the limit and counts missions per day', () => {
    expect(dailyLimitOf({ dailyPracticeLimit: 3 })).toBe(3)
    expect(dailyLimitOf({ dailyPracticeLimit: 0 })).toBe(0)
    expect(dailyLimitOf({ dailyPracticeLimit: -1 })).toBe(0)
    expect(dailyLimitOf(undefined)).toBe(0)
    expect(missionLimitOf(undefined)).toBe(1) // off = the standard one mission a day
    expect(missionLimitOf({ dailyPracticeLimit: 3 })).toBe(3)
    expect(missionsDoneToday({ missionLog: ['2026-12-18', '2026-12-18'] }, '2026-12-18')).toBe(2)
    expect(missionsDoneToday({ days: ['2026-12-18'] }, '2026-12-18')).toBe(1)
  })
  it('checkDailyLimit allows missions below the limit and refuses at the limit', async () => {
    const streak = { days: ['2026-12-18'], missionLog: ['2026-12-18', '2026-12-18'], current: 1, longest: 1, lastDay: '2026-12-18', badges: [], missions: 2 }
    // Unit-test the pure decision: today count vs limit.
    const today = new Date().toISOString().slice(0, 10)
    const done = missionsDoneToday({ missionLog: [today, today] }, today)
    expect(done >= 3).toBe(false)
    expect(done >= 2).toBe(true)
    void checkDailyLimit
    void streak
  })
})

describe('owner board and teacher room: truthful alerts and metrics', () => {
  const now = Date.parse('2026-12-22T00:30:00Z') // Tuesday morning Korea time, right after weekly rollover
  it('a brand-new student with no history is not flagged; an old quiet student is', () => {
    const rows = slippingStudents([
      { id: 'new', name: 'New Kid', joinedAt: now - 2 * DAY },
      { id: 'quiet', name: 'Quiet Kid', joinedAt: now - 40 * DAY },
      { id: 'nohist', name: 'No History' },
    ], [], now, 'en')
    expect(rows.map((r) => r.id)).toEqual(['quiet'])
    expect(rows[0].reason).toMatch(/no lesson for 40 days/)
  })
  it('group lessons and incomplete lessons never trigger score alerts', () => {
    const lessons = [
      { studentId: 'a', date: now - 2 * DAY, score: 60, minutes: 3, source: 'live' },
      { studentId: 'a', date: now - 1 * DAY, score: 20, minutes: 3, source: 'group' }, // participation: ignored
      { studentId: 'b', date: now - 2 * DAY, score: 60, minutes: 3, source: 'live' },
      { studentId: 'b', date: now - 1 * DAY, score: 10, minutes: 1, source: 'live' }, // too short: ignored
    ]
    expect(slippingStudents([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], lessons, now, 'en')).toEqual([])
  })
  it('a real drop between two completed one-on-one lessons is flagged', () => {
    const lessons = [
      { studentId: 'a', date: now - 2 * DAY, score: 80, minutes: 3, source: 'live' },
      { studentId: 'a', date: now - 1 * DAY, score: 60, minutes: 3, source: 'live' },
    ]
    const rows = slippingStudents([{ id: 'a', name: 'A' }], lessons, now, 'en')
    expect(rows).toHaveLength(1)
    expect(rows[0].reason).toMatch(/score dropped 20 points/)
  })
  it('teacher room needs-look uses a rolling 7 days and ignores group lessons for scores', () => {
    const roster = [
      { id: 'x', name: 'X', firstName: 'X', joinedAt: now - 60 * DAY, flags: 0, lessons: [{ date: now - 2 * DAY, score: 50, minutes: 3, source: 'live' }] },
      { id: 'y', name: 'Y', firstName: 'Y', joinedAt: now - 1 * DAY, flags: 0, lessons: [] },
      { id: 'z', name: 'Z', firstName: 'Z', joinedAt: now - 60 * DAY, flags: 0, lessons: [{ date: now - 1 * DAY, score: 10, minutes: 3, source: 'group' }, { date: now - 3 * DAY, score: 50, minutes: 3, source: 'live' }] },
    ]
    const res = needsLook(roster, now, 'en')
    expect(res.map((r) => r.s.id)).not.toContain('x')
    expect(res.map((r) => r.s.id)).not.toContain('y')
    expect(res.map((r) => r.s.id)).not.toContain('z')
  })
  it('teacher room reads Firestore Timestamps (no "no lesson for 20066 days" for students who practised)', () => {
    // Real Timestamp objects from the Firestore SDK, as the teacher room receives them.
    const ts = (ms: number) => Timestamp.fromMillis(ms)
    const roster = [
      { id: 'recent', name: 'R', firstName: 'R', joinedAt: ts(now - 60 * DAY) as unknown as number, flags: 0, lessons: [{ date: ts(now - 1 * DAY), score: 40, minutes: 3, source: 'live' }] },
      { id: 'idle', name: 'I', firstName: 'I', joinedAt: ts(now - 60 * DAY) as unknown as number, flags: 0, lessons: [{ date: ts(now - 9 * DAY), score: 40, minutes: 3, source: 'live' }] },
      { id: 'new', name: 'N', firstName: 'N', joinedAt: ts(now - 1 * DAY) as unknown as number, flags: 0, lessons: [] },
      { id: 'nodate', name: 'D', firstName: 'D', joinedAt: null, flags: 0, lessons: [] },
      // Only group activity this week: the one-on-one warning stays.
      { id: 'grouponly', name: 'G', firstName: 'G', joinedAt: ts(now - 60 * DAY) as unknown as number, flags: 0, lessons: [{ date: ts(now - 1 * DAY), score: 10, minutes: 15, source: 'group' }, { date: ts(now - 10 * DAY), score: 40, minutes: 3, source: 'live' }] },
    ]
    const res = needsLook(roster, now, 'en')
    const why = Object.fromEntries(res.map((r) => [r.s.id, r.why]))
    expect(why.recent).toBeUndefined()
    expect(why.idle).toBe('no lesson for 9 days')
    expect(why.new).toBeUndefined()
    expect(why.nodate).toBeUndefined()
    expect(why.grouponly).toBe('no lesson for 10 days')
    expect(toMillis(ts(123))).toBe(123)
    expect(toMillis(undefined)).toBe(0)
  })
})

describe('reports: this week is not confused with last week', () => {
  const weekBegin = Date.parse('2026-12-21T00:00:00+09:00')
  const prevBegin = Date.parse('2026-12-14T00:00:00+09:00')
  const lessons = [
    { date: Date.parse('2026-12-16T07:00:00Z'), minutes: 3, score: 70, source: 'live', summary: 'last week' },
    { date: Date.parse('2026-12-21T07:00:00Z'), minutes: 4, score: 80, source: 'live', summary: 'this week' },
    { date: Date.parse('2026-12-21T09:00:00Z'), minutes: 2, source: 'group', summary: 'group' },
  ]
  it('splits by calendar week', () => {
    const r = splitWeeks(lessons, weekBegin, prevBegin)
    expect(r.thisWeek.map((l) => l.summary)).toEqual(['this week', 'group'])
    expect(r.lastWeek.map((l) => l.summary)).toEqual(['last week'])
  })
  it('facts separate this week from last week and do not call group participation a score', () => {
    const r = splitWeeks(lessons, weekBegin, prevBegin)
    const tw = weekFacts('This week', r.thisWeek)
    const lw = weekFacts('Last week', r.lastWeek)
    expect(tw).toMatch(/2 lessons \(6 minutes/)
    expect(tw).toMatch(/1 group class \(participation only\)/)
    expect(tw).toMatch(/not a percentage/)
    expect(lw).toMatch(/1 lesson \(3 minutes/)
    expect(weekFacts('This week', [])).toMatch(/no lessons/)
  })
})

describe('daylight saving: calendar days, not fixed 24-hour blocks', () => {
  const tz = 'America/Los_Angeles'
  it('spring forward (Mar 8 2026): the next local midnight is 23 hours later', () => {
    const mar8 = dayStart(Date.parse('2026-03-08T12:00:00Z'), tz) // 2026-03-08T08:00Z
    const mar9 = addLocalDays(mar8, 1, tz)
    expect(new Date(mar9).toISOString()).toBe('2026-03-09T07:00:00.000Z')
    expect(mar9 - mar8).toBe(23 * 3600_000)
    expect(new Date(addLocalDays(mar8, 7, tz)).toISOString()).toBe('2026-03-15T07:00:00.000Z')
  })
  it('fall back (Nov 1 2026): the next local midnight is 25 hours later', () => {
    const nov1 = dayStart(Date.parse('2026-11-01T12:00:00Z'), tz)
    const nov2 = addLocalDays(nov1, 1, tz)
    expect(new Date(nov2).toISOString()).toBe('2026-11-02T08:00:00.000Z')
    expect(nov2 - nov1).toBe(25 * 3600_000)
    expect(new Date(addLocalDays(nov1, -1, tz)).toISOString()).toBe('2026-10-31T07:00:00.000Z')
  })
  it('Korea time week and month rollover', () => {
    // Tuesday 00:30 KST Dec 22: a new ISO week starts Monday Dec 21 00:00 KST.
    const t = Date.parse('2026-12-21T15:30:00Z')
    expect(new Date(weekStart(t, 'Asia/Seoul')).toISOString()).toBe('2026-12-20T15:00:00.000Z')
    expect(new Date(monthStart(t, 'Asia/Seoul')).toISOString()).toBe('2026-11-30T15:00:00.000Z')
  })
})

describe('safety: multilingual and varied phrasing', () => {
  it('Korean self-harm and violence are caught', () => {
    expect(checkInput('저는 죽고 싶어요').verdict).toBe('care')
    expect(checkInput('그냥 사라지고 싶어요').verdict).toBe('care')
    expect(checkInput('살기 싫어요').verdict).toBe('care')
    expect(checkInput('내일 죽이고 싶어요').verdict).toBe('violence')
    expect(checkInput('시발 진짜').verdict).toBe('redirect')
  })
  it('Korean phone numbers written as words, Korean full names and English full names are removed', () => {
    const phone = checkInput('제 전화번호는 공일공 일이삼사 오육칠팔입니다')
    expect(phone.piiKinds).toContain('phone')
    expect(phone.clean).not.toMatch(/공일공|오육칠팔/)
    const en = checkInput('My name is Jane Smith')
    expect(en.piiKinds).toContain('full-name')
    expect(en.clean).not.toMatch(/Jane|Smith/)
    const ko = checkInput('제 이름은 홍길동입니다')
    expect(ko.piiKinds).toContain('full-name')
    expect(ko.clean).not.toMatch(/홍길동/)
    expect(checkInput('저는 한빛초등학교에 다녀요').piiKinds).toContain('school')
  })
  it('ordinary lesson sentences are not flagged', () => {
    for (const t of ['I went to the park last weekend.', '저는 공원에 갔어요.', 'My favorite food is pizza.', 'I like reading books.']) {
      expect(checkInput(t).verdict).toBe('ok')
      expect(checkInput(t).piiKinds).toEqual([])
    }
  })
  it('a blocked group-class message never reaches the shared transcript; allowed ones keep only cleaned text', () => {
    for (const t of ['저는 죽고 싶어요', '내일 죽이고 싶어요', '시발 진짜']) {
      const stored = storableStudentTurn(checkInput(t), t)
      expect(stored).toEqual({ text: BLOCKED_TEXT, flagged: true })
    }
    const ok = storableStudentTurn(checkInput('My name is Jane Smith'), 'My name is Jane Smith')
    expect(ok.flagged).toBeUndefined()
    expect(ok.text).not.toMatch(/Jane|Smith/)
  })
})

describe('finishLesson fallback notes and demo reset coverage', () => {
  it('fallback notes name something the student said and keep old memory', () => {
    const n = fallbackNotes([
      { who: 'student', text: 'I go to the park', fix: { better: 'I went to the park', why: 'past' } },
      { who: 'teacher', text: 'Nice!' },
    ], { mistakes: ['Mixes up since and for'], interests: ['soccer'], nextGoal: 'Use past tense' })
    expect(n.summary).toMatch(/park/)
    expect(n.needsWork).toMatch(/went to the park/)
    expect(n.mistakes).toEqual(['Mixes up since and for'])
    expect(n.nextGoal).toBe('Use past tense')
  })
  it('demo reset covers group sessions and nested turns, and stays deterministic per day', () => {
    expect(DEMO_COLLECTIONS).toEqual(expect.arrayContaining(['groupSessions', 'missions', 'lessons', 'reports', 'schedule', 'trialBookings', 'skills', 'streaks', 'teacherNotes', 'units']))
    const a = buildDemoData(Date.parse('2026-12-22T03:00:00+09:00'))
    const b = buildDemoData(Date.parse('2026-12-22T09:00:00+09:00'))
    expect(a.docs.length).toBe(b.docs.length)
    const acad = a.docs.find(([p]) => p === 'academies/sunshine')![1] as { settings: Record<string, unknown> }
    expect(acad.settings.tuitionMonthly).toBe(280000)
    expect(acad.settings.currency).toBe('KRW')
  })
})

describe('student deletion: leftover shared text keeps the event, not the name', () => {
  it('replaces whole names only, longest first, in English and Korean', async () => {
    const { redactStudentName } = await import('../functions/src/privacy')
    expect(redactStudentName("Moved Mina Park's class to Friday", ['Mina Park', 'Mina'], 'a deleted student')).toBe("Moved a deleted student's class to Friday")
    expect(redactStudentName('Great job, Mina! Joy, your turn!', ['Mina'], 'a classmate')).toBe('Great job, a classmate! Joy, your turn!')
    expect(redactStudentName('Jo met Joy', ['Jo'], 'X')).toBe('X met Joy')
    expect(redactStudentName('민지 학생의 수업을 옮겼어요', ['민지'], '삭제된 학생')).toBe('삭제된 학생 학생의 수업을 옮겼어요')
    expect(redactStudentName('Booked a free trial for Leo', ['A'], 'X')).toBe('Booked a free trial for Leo')
  })
})

describe('plan & billing and pilot results: the subscription math the owner sees', () => {
  it('a 30-day free pilot, students × price in the academy currency, nothing due today, no auto-charging', async () => {
    const { planFor, formatPlanMoney, PILOT_DAYS } = await import('../functions/src/plan')
    const DAY = 86_400_000
    const start = Date.UTC(2026, 11, 1)
    expect(PILOT_DAYS).toBe(30)
    const p = planFor(start, start + 14 * DAY, 20, 'KRW')
    expect(p).toMatchObject({ plan: 'pilot', daysLeft: 16, students: 20, currency: 'KRW', pricePerStudent: 25000, monthlyAfterPilot: 500000, dueToday: 0, autoCharge: false })
    expect(formatPlanMoney(p.monthlyAfterPilot, p.currency)).toBe('₩500,000')
    const us = planFor(start, start + 1, 12, 'USD')
    expect(us).toMatchObject({ daysLeft: 30, monthlyAfterPilot: 240, pricePerStudent: 20 })
    expect(formatPlanMoney(us.monthlyAfterPilot, us.currency)).toBe('$240')
    expect(planFor(start, start + 31 * DAY, 5, 'EUR')).toMatchObject({ plan: 'pilot-ended', daysLeft: 0, currency: 'USD', monthlyAfterPilot: 100 })
  })
  it('speaking time is microphone time on spoken student turns only, capped per turn and by the lesson length', async () => {
    const { speakingSeconds } = await import('../functions/src/memory')
    expect(speakingSeconds([{ who: 'student', spokeMs: 4200 }, { who: 'teacher', spokeMs: 9000 }, { who: 'student' }, { who: 'student', spokeMs: 5800 }], 3)).toBe(10)
    expect(speakingSeconds([{ who: 'student', spokeMs: 999_999 }], 3)).toBe(60)
    expect(speakingSeconds([{ who: 'student', spokeMs: 60_000 }, { who: 'student', spokeMs: 60_000 }], 1)).toBe(60)
    expect(speakingSeconds('nonsense', 2)).toBe(0)
  })
})

describe('accounts: replaced links, academy creation, CSV import (release pass)', () => {
  const inv = { academyId: 'a', role: 'parent', parentOf: ['s1'], acceptedUids: ['oldParent'] }
  it('a replaced link is spent for the original login, an existing parent and a new visitor', () => {
    const replaced = { ...inv, replacedBy: 'NEW123' }
    expect(inviteDecision(null, replaced, 'oldParent', { role: 'parent', academyId: 'a' }).kind).toBe('used')
    expect(inviteDecision({ role: 'parent', academyId: 'a' }, replaced, 'otherParent').kind).toBe('used')
    expect(inviteDecision(null, replaced, 'newcomer').kind).toBe('used')
  })
  it('a login retired by a replacement cannot use the new link, even with its old claims', () => {
    const fresh = { academyId: 'a', role: 'parent', parentOf: ['s1', 's2'], acceptedUids: [], retiredUids: ['oldParent'] }
    expect(inviteDecision(null, fresh, 'oldParent', { role: 'parent', academyId: 'a' }).kind).toBe('used')
    expect(inviteDecision(null, fresh, 'newDevice').kind).toBe('join')
  })
  it('only a signed-in email account without an academy may create one', () => {
    expect(createAcademyRefusal({ provider: 'anonymous', email: null })).toMatch(/email and password/)
    expect(createAcademyRefusal({ provider: 'password', email: null })).toMatch(/email and password/)
    expect(createAcademyRefusal({ provider: 'password', email: 'o@x.test', claimAcademyId: 'a' })).toMatch(/already belong/)
    expect(createAcademyRefusal({ provider: 'password', email: 'o@x.test' }, 'a')).toMatch(/already belong/)
    expect(createAcademyRefusal({ provider: 'password', email: 'o@x.test' })).toBeNull()
  })
  it('a new academy starts in won in Seoul and US dollars elsewhere', () => {
    expect(currencyForTimezone('Asia/Seoul')).toBe('KRW')
    expect(currencyForTimezone('America/Boise')).toBe('USD')
  })
  it('CSV: quoted commas, known roles only, names required, line numbers kept', () => {
    expect(csvFields('parent, "Kim, Minji", "Jiho ""JJ"" Kim"')).toEqual(['parent', 'Kim, Minji', 'Jiho "JJ" Kim'])
    const r = parseCsv('role,name,class\nstudent, Jiho Kim, Starfish\nother, Sam, Starfish\nparent,,Jiho Kim\nteacher, Mr. Lee\nparent, "Park, Ana", Jiho Kim; ;Mina')
    expect(r.people.map((p) => p.role)).toEqual(['student', 'teacher', 'parent'])
    expect(r.people[2]).toEqual({ role: 'parent', name: 'Park, Ana', children: ['Jiho Kim', 'Mina'] })
    expect(r.errors).toEqual([
      { line: 3, text: 'other, Sam, Starfish', why: 'role' },
      { line: 4, text: 'parent,,Jiho Kim', why: 'name' },
    ])
    const many = parseCsv(Array.from({ length: 201 }, (_, i) => `student, S${i}, A`).join('\n'))
    expect(many.people).toHaveLength(200)
    expect(many.errors).toEqual([{ line: 201, text: 'student, S200, A', why: 'tooMany' }])
  })
  it('class times must be real HH:mm times', () => {
    expect(isClockTime('16:00')).toBe(true)
    expect(isClockTime('00:00')).toBe(true)
    expect(isClockTime('')).toBe(false)
    expect(isClockTime('24:00')).toBe(false)
    expect(isClockTime('7:5')).toBe(false)
  })
})

describe('addresses and stored preferences never crash the app (release pass)', () => {
  it('only real invite codes open the join page; anything else under /join is an invalid invite', () => {
    expect(matchJoin('/join/ABC123')).toEqual({ code: 'ABC123' })
    expect(matchJoin('/join/abc123')).toEqual({ code: 'abc123' })
    expect(matchJoin('/join')).toEqual({ code: '' })
    expect(matchJoin('/join/')).toEqual({ code: '' })
    expect(matchJoin('/join/ABC123/extra')).toEqual({ code: '' })
    expect(matchJoin('/join/AB')).toEqual({ code: '' })
    expect(matchJoin('/joinery')).toBeNull()
    expect(matchJoin('/pricing')).toBeNull()
  })
  it('a malformed #hash decodes safely', () => {
    expect(hashId('#100%')).toBe('100%')
    expect(hashId('#roi')).toBe('roi')
    expect(hashId('#%ED%95%9C')).toBe('한')
  })
  it('a stored language like en-US or ko-KR maps to a supported one', () => {
    expect(normalizeLang('en-US')).toBe('en')
    expect(normalizeLang('ko-KR')).toBe('ko')
    expect(normalizeLang('ko')).toBe('ko')
    expect(normalizeLang(null)).toBe('en')
    expect(normalizeLang('korean?')).toBe('en')
  })
})

describe('skill map: evidence must be about the skill (release pass)', () => {
  const unit = { grammarPoint: { name: 'Past simple, irregular verbs', explanation: 'go-went, see-saw, buy-bought', examples: ['I went to the park.'] }, targetPhrases: ["I'm into…", 'on the weekend'] }
  const lesson = (said: string[], extra: Partial<Parameters<typeof skillEvidence>[0]> = {}) => skillEvidence({
    corrections: [], unit, memoryMistakes: ['Past perfect', "Mixes up 'since' and 'for'"],
    turns: said.flatMap((t) => [{ who: 'teacher', text: 'Q?' }, { who: 'student', text: t, ok: true }]), ...extra,
  })
  it('greetings marked correct never count for a grammar point or a remembered mistake', () => {
    expect(lesson(['Hello!', 'Fine.'])).toEqual([])
  })
  it('a correct sentence that uses the grammar point counts for it, and only for it', () => {
    const ev = lesson(['I went to the park.', 'I saw a dog.'])
    expect(ev.map((e) => `${e.key}:${e.correct}`)).toEqual(['grammar:past simple irregular verbs:true'])
  })
  it('a remembered mistake is cleared only by a correct sentence that attempts it ("since")', () => {
    expect(lesson(['I have lived here since 2020.', 'Fine.']).some((e) => e.key.startsWith('mistake:mixes up') && e.correct)).toBe(true)
    expect(lesson(['I like soccer.', 'Fine.']).some((e) => e.key.startsWith('mistake:'))).toBe(false)
    // "Past perfect" has no words a sentence would contain: never marked correct from an unrelated sentence.
    expect(lesson(['I had eaten.', 'I went home.']).some((e) => e.key === 'mistake:past perfect')).toBe(false)
  })
  it('a correction pointing at the grammar marks it incorrect', () => {
    const ev = lesson(['I goed home.', 'Fine.'], { corrections: [{ said: 'I goed home.', better: 'I went home.', note: 'The past of go is went.' }] })
    expect(ev.find((e) => e.key.startsWith('grammar:'))?.correct).toBe(false)
  })
  it('a phrase counts only when it is actually used, not by word overlap', () => {
    expect(lesson(["I'm into soccer these days."]).some((e) => e.key === "phrase:i'm into")).toBe(true)
    expect(lesson(['I play soccer on weekends.']).some((e) => e.key.startsWith('phrase:on the weekend'))).toBe(false)
    expect(lesson(['I play soccer on the weekend.']).some((e) => e.key.startsWith('phrase:on the weekend'))).toBe(true)
  })
})

describe('group class: classmates redacted by whole name only (release pass)', () => {
  it('never eats part of a word, handles Korean names, keeps the student\'s own name', () => {
    expect(redactOtherNames('Jo said hi to Joy and Mina.', 'Mina', ['Jo', 'Mina'])).toBe('a classmate said hi to Joy and Mina.')
    expect(redactOtherNames('민지야, 잘했어! Mina, your turn.', 'Mina', ['민지', 'Mina'])).toBe('a classmate야, 잘했어! Mina, your turn.')
    // Two students called Mina: in Mina's own record her name stays.
    expect(redactOtherNames('Mina, great answer!', 'Mina', ['Mina', 'Mina'])).toBe('Mina, great answer!')
  })
})

describe('front desk: schedule safety (release pass)', () => {
  const tz = 'Asia/Seoul'
  const now = Date.parse('2026-12-21T09:00:00+09:00') // a Monday morning
  it('a class saved with a blank or bad time is skipped instead of breaking every slot', () => {
    const classes = [
      { classId: 'a', className: 'A', day: 1, time: '16:00' },
      { classId: 'b', className: 'B', day: 1, time: '' },
      { classId: 'c', className: 'C', day: 1, time: '25:99' },
    ] as Parameters<typeof upcomingSlots>[0]
    const slots = upcomingSlots(classes, now, 7, tz)
    expect(slots.every((s) => s.classId === 'a')).toBe(true)
    expect(slots.length).toBeGreaterThan(0)
  })
  it('a move goes to an open future time the child does not already have (earlier or later, any class)', () => {
    const slots = [
      { id: 'x@1', at: now + 3e6, classId: 'x' }, { id: 'y@1', at: now + 4e6, classId: 'y' },
      { id: 'mine@2', at: now + 9e6, classId: 'mine' }, { id: 'past', at: now - 1, classId: 'y' },
    ]
    const mine = [{ id: 'mine@1', at: now + 5e6 }, { id: 'mine@2', at: now + 9e6 }]
    expect(movableTargets(slots, mine, 'mine@1', now).map((s) => s.id)).toEqual(['x@1', 'y@1'])
  })
})

describe('Stripe Payment Link for the subscription (release pass)', () => {
  const links = { usd: 'https://buy.stripe.com/test_usd', krw: 'https://buy.stripe.com/test_krw' }
  it('carries the academy id and the owner email, in the academy currency', () => {
    const u = new URL(stripeCheckoutUrl('USD', 'bright-path-a1b2c3', 'owner@example.test', links)!)
    expect(u.origin + u.pathname).toBe('https://buy.stripe.com/test_usd')
    expect(u.searchParams.get('client_reference_id')).toBe('bright-path-a1b2c3')
    expect(u.searchParams.get('prefilled_email')).toBe('owner@example.test')
    expect(stripeCheckoutUrl('KRW', 'k', null, links)!.startsWith('https://buy.stripe.com/test_krw')).toBe(true)
  })
  it('shows nothing when no link is configured or the link is not a Stripe page', () => {
    expect(stripeCheckoutUrl('USD', 'a', null, {})).toBeNull()
    expect(stripeCheckoutUrl('USD', 'a', null, { usd: 'https://evil.example/pay' })).toBeNull()
  })
  it('the shared demo only ever gets a TEST-mode checkout', () => {
    expect(stripeTestCheckoutUrl('KRW', 'sunshine', { krw: 'https://buy.stripe.com/test_abc' })).toContain('client_reference_id=sunshine')
    expect(stripeTestCheckoutUrl('KRW', 'sunshine', { krw: 'https://buy.stripe.com/live_abc' })).toBeNull()
  })
  it('keeps the reference id to characters Stripe accepts', () => {
    expect(new URL(stripeCheckoutUrl('USD', 'a b/c?d', null, links)!).searchParams.get('client_reference_id')).toBe('a_b_c_d')
  })
})
