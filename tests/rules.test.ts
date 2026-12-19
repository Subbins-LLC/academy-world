// Security rules tests (SPEC section 9). Run with: npm run test:rules
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, it } from 'vitest'

let env: RulesTestEnvironment

const A = 'sunshine'
const B = 'other-academy'
const claims = {
  owner: { role: 'owner', academyId: A },
  teacher: { role: 'teacher-admin', academyId: A },
  parent1: { role: 'parent', academyId: A }, // parent of s01 and s02
  parent2: { role: 'parent', academyId: A }, // parent of s03
  student1: { role: 'student', academyId: A, studentId: 's01' },
  // The same student's old device after the owner made a new link: its token still carries the claims, but its
  // profile was removed.
  replacedStudent: { role: 'student', academyId: A, studentId: 's01' },
  otherOwner: { role: 'owner', academyId: B },
  demoOwner: { role: 'owner', academyId: 'demo-locked' },
}
const as = (uid: keyof typeof claims) => env.authenticatedContext(uid, claims[uid]).firestore()

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-rules-test', // separate from the seeded demo data
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  })
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    const rec = (studentId: string, parentIds: string[]) => ({ academyId: A, studentId, parentIds })
    await setDoc(doc(db, 'academies', A), { name: 'Sunshine English Academy' })
    await setDoc(doc(db, 'academies', B), { name: 'Other Academy' })
    await setDoc(doc(db, 'academies', 'demo-locked'), { name: 'Shared Demo', demoLocked: true })
    await setDoc(doc(db, 'classes', 'demo-c1'), { academyId: 'demo-locked', name: 'Eagles', currentUnitId: 'u1' })
    await setDoc(doc(db, 'users/parent1'), { role: 'parent', academyId: A })
    await setDoc(doc(db, 'users/student1'), { role: 'student', academyId: A, studentId: 's01' })
    await setDoc(doc(db, 'users/parent2'), { role: 'parent', academyId: A })
    for (const [id, p] of [['s01', 'parent1'], ['s02', 'parent1'], ['s03', 'parent2']] as const) {
      await setDoc(doc(db, 'students', id), { ...rec(id, [p]), name: id, classId: id === 's03' ? 'class-b' : 'class-a' })
      await setDoc(doc(db, 'memory', id), { ...rec(id, [p]), mistakes: [] })
      await setDoc(doc(db, 'lessons', `${id}-l1`), { ...rec(id, [p]), score: 70 })
      await setDoc(doc(db, 'invoices', `${id}-2026-12`), { ...rec(id, [p]), status: 'paid' })
    }
    await setDoc(doc(db, 'students', 'x01'), { academyId: B, studentId: 'x01', parentIds: [], name: 'x' })
    await setDoc(doc(db, 'staffLog', 'l1'), { academyId: A, who: 'billing', what: 'x' })
    await setDoc(doc(db, 'schedule', 'c1'), { academyId: A, classId: 'class-a', type: 'class' })
    // Group classes: one for s01's class, one for another class in the same academy.
    await setDoc(doc(db, 'groupSessions', 'g-a'), { academyId: A, classId: 'class-a', participants: [] })
    await setDoc(doc(db, 'groupSessions/g-a/turns', 't1'), { who: 's02', text: 'hello' })
    await setDoc(doc(db, 'groupSessions', 'g-b'), { academyId: A, classId: 'class-b', participants: [] })
    await setDoc(doc(db, 'groupSessions/g-b/turns', 't1'), { who: 's03', text: 'hi' })
    // One document of every kind in academy A, for the cross-academy sweep below.
    await setDoc(doc(db, 'trialBookings', 't1'), { academyId: A, parentUid: 'parent1', childName: 'x' })
    await setDoc(doc(db, 'staffLog', 'l2'), { academyId: A, who: 'teacher', what: 'x' })
    await setDoc(doc(db, 'invites', 'ABC123'), { academyId: A, role: 'student', name: 'x' })
    await setDoc(doc(db, 'users', 'ownerA'), { academyId: A, role: 'owner' })
    await setDoc(doc(db, 'streaks', 's01'), { academyId: A, parentIds: ['parent1'], current: 3, days: [], badges: [], cosmetic: 'none' })
    await setDoc(doc(db, 'streaks', 's03'), { academyId: A, parentIds: ['parent2'], current: 1, days: [], badges: [] })
    await setDoc(doc(db, 'skills', 's01'), { academyId: A, studentId: 's01', parentIds: ['parent1'], items: [] })
    await setDoc(doc(db, 'skills', 's03'), { academyId: A, studentId: 's03', parentIds: ['parent2'], items: [] })
    await setDoc(doc(db, 'safetyLog', 'sf1'), { academyId: A, studentId: 's01', kind: 'personal-info', excerpt: 'x' })
    await setDoc(doc(db, 'usage', 'sunshine_2026-12'), { academyId: A, costUsd: 1 })
    await setDoc(doc(db, 'teacherNotes', 'n1'), { academyId: A, studentId: 's01', text: 'Focus on past tense', active: true })
    await setDoc(doc(db, 'classes', 'eagles'), { academyId: A, name: 'Eagles', currentUnitId: 'eagles-u2' })
    await setDoc(doc(db, 'units', 'eagles-u2'), { academyId: A, classId: 'eagles', status: 'published', title: 'Last weekend' })
    await setDoc(doc(db, 'units', 'eagles-draft'), { academyId: A, classId: 'eagles', status: 'draft', title: 'Draft' })
    await setDoc(doc(db, 'units', 'other-u1'), { academyId: B, classId: 'x', status: 'published', title: 'Other' })
    await setDoc(doc(db, 'schedule', 'moved-s03'), { academyId: A, type: 'moved', studentId: 's03', parentIds: ['parent2'] })
    await setDoc(doc(db, 'schedule', 'moved-s01'), { academyId: A, type: 'moved', studentId: 's01', parentIds: ['parent1'] })
    await setDoc(doc(db, 'schedule', 'trial-x'), { academyId: A, type: 'trial', parentUid: 'parent2' })
    await setDoc(doc(db, 'reports', 's03_2026-W51'), { academyId: A, studentId: 's03', parentIds: ['parent2'], en: 'x', ko: 'x' })
    await setDoc(doc(db, 'reports', 's01_2026-W51'), { academyId: A, studentId: 's01', parentIds: ['parent1'], en: 'x', ko: 'x' })
  })
})

afterAll(async () => {
  await env?.cleanup()
})

describe('parents see only their own children', () => {
  it('parent can read their own child, memory and lessons', async () => {
    const db = as('parent1')
    await assertSucceeds(getDoc(doc(db, 'students/s01')))
    await assertSucceeds(getDoc(doc(db, 'students/s02')))
    await assertSucceeds(getDoc(doc(db, 'memory/s01')))
    await assertSucceeds(getDoc(doc(db, 'lessons/s01-l1')))
    await assertSucceeds(getDoc(doc(db, 'invoices/s01-2026-12')))
  })
  it("parent CANNOT read another family's child", async () => {
    const db = as('parent1')
    await assertFails(getDoc(doc(db, 'students/s03')))
    await assertFails(getDoc(doc(db, 'memory/s03')))
    await assertFails(getDoc(doc(db, 'lessons/s03-l1')))
    await assertFails(getDoc(doc(db, 'invoices/s03-2026-12')))
  })
  it('parent can list only their children, not the whole class', async () => {
    const db = as('parent1')
    // The app's query shape: filter by academy and by the parent's own uid.
    const mine = await assertSucceeds(
      getDocs(query(collection(db, 'students'), where('academyId', '==', A), where('parentIds', 'array-contains', 'parent1'))),
    )
    if (mine.size !== 2) throw new Error(`expected 2 children, got ${mine.size}`)
    await assertFails(getDocs(query(collection(db, 'students'), where('academyId', '==', A), where('parentIds', 'array-contains', 'parent2'))))
    await assertFails(getDocs(collection(db, 'students')))
    await assertFails(getDocs(query(collection(db, 'students'), where('academyId', '==', A))))
  })
  it("parent can't change memory or give themselves a role", async () => {
    const db = as('parent1')
    await assertFails(updateDoc(doc(db, 'memory/s01'), { mistakes: ['x'] }))
    await assertFails(setDoc(doc(db, 'users/parent1'), { role: 'owner', academyId: A }))
  })
  it("parent can't read the staff log", async () => {
    await assertFails(getDoc(doc(as('parent1'), 'staffLog/l1')))
  })
})

describe('schedule changes, trials and reports stay within the family', () => {
  it("parent sees their own child's moved class and report, not another family's", async () => {
    const db = as('parent1')
    await assertSucceeds(getDoc(doc(db, 'schedule/c1')))
    await assertSucceeds(getDoc(doc(db, 'schedule/moved-s01')))
    await assertFails(getDoc(doc(db, 'schedule/moved-s03')))
    await assertFails(getDoc(doc(db, 'schedule/trial-x')))
    await assertSucceeds(getDoc(doc(db, 'reports/s01_2026-W51')))
    await assertFails(getDoc(doc(db, 'reports/s03_2026-W51')))
  })
  it('the parent who booked a trial can see it; staff see everything', async () => {
    await assertSucceeds(getDoc(doc(as('parent2'), 'schedule/trial-x')))
    await assertSucceeds(getDoc(doc(as('owner'), 'schedule/trial-x')))
    await assertSucceeds(getDoc(doc(as('owner'), 'reports/s03_2026-W51')))
  })
})

describe('one academy cannot see another academy\'s data (Phase 9)', () => {
  const everyKind = [
    'academies/sunshine', 'users/ownerA', 'students/s01', 'memory/s01', 'lessons/s01-l1', 'reports/s01_2026-W51',
    'schedule/c1', 'schedule/moved-s01', 'trialBookings/t1', 'invoices/s01-2026-12', 'staffLog/l2',
    'classes/eagles', 'units/eagles-u2', 'teacherNotes/n1', 'invites/ABC123', 'safetyLog/sf1', 'usage/sunshine_2026-12',
  ]
  it("another academy's owner can read none of it", async () => {
    const db = as('otherOwner')
    for (const path of everyKind) await assertFails(getDoc(doc(db, path)))
  })
  it("another academy's owner can write none of it", async () => {
    const db = as('otherOwner')
    for (const path of everyKind) await assertFails(setDoc(doc(db, path), { academyId: B, hacked: true }))
  })
  it('the safety log and AI usage are staff-only and server-written', async () => {
    await assertSucceeds(getDoc(doc(as('owner'), 'safetyLog/sf1')))
    await assertSucceeds(getDoc(doc(as('owner'), 'usage/sunshine_2026-12')))
    await assertFails(getDoc(doc(as('parent1'), 'safetyLog/sf1')))
    await assertFails(getDoc(doc(as('student1'), 'usage/sunshine_2026-12')))
    await assertFails(setDoc(doc(as('owner'), 'usage/sunshine_2026-12'), { academyId: A, costUsd: 0 }))
  })
  it('invites are visible to staff only and never writable from the browser', async () => {
    await assertSucceeds(getDoc(doc(as('owner'), 'invites/ABC123')))
    await assertFails(getDoc(doc(as('parent1'), 'invites/ABC123')))
    await assertFails(getDoc(doc(as('student1'), 'invites/ABC123')))
    await assertFails(setDoc(doc(as('owner'), 'invites/NEW1'), { academyId: A, role: 'owner', name: 'me' }))
  })
})

describe("teacher notes for Ms. Kim", () => {
  it('only staff read and write them; students and parents cannot', async () => {
    await assertSucceeds(getDoc(doc(as('teacher'), 'teacherNotes/n1')))
    await assertSucceeds(setDoc(doc(as('teacher'), 'teacherNotes/n2'), { academyId: A, studentId: 's03', text: 'x', active: true }))
    await assertFails(getDoc(doc(as('student1'), 'teacherNotes/n1')))
    await assertFails(getDoc(doc(as('parent1'), 'teacherNotes/n1')))
    await assertFails(setDoc(doc(as('parent1'), 'teacherNotes/n3'), { academyId: A, studentId: 's01', text: 'x' }))
    await assertFails(getDoc(doc(as('otherOwner'), 'teacherNotes/n1')))
  })
  it('the teacher can correct Ms. Kim\'s notes (memory)', async () => {
    await assertSucceeds(updateDoc(doc(as('teacher'), 'memory/s01'), { nextGoal: 'Past tense with -ed and irregular verbs' }))
  })
})

describe('streaks and cosmetics', () => {
  it('family reads their own streak; a student may change only their own cosmetic', async () => {
    await assertSucceeds(getDoc(doc(as('parent1'), 'streaks/s01')))
    await assertFails(getDoc(doc(as('parent1'), 'streaks/s03')))
    await assertSucceeds(updateDoc(doc(as('student1'), 'streaks/s01'), { cosmetic: 'cap-red' }))
    await assertFails(updateDoc(doc(as('student1'), 'streaks/s01'), { current: 99 }))
    await assertFails(updateDoc(doc(as('parent1'), 'streaks/s01'), { cosmetic: 'star' }))
    await assertFails(setDoc(doc(as('student1'), 'streaks/s01'), { academyId: A, parentIds: ['parent1'], current: 99, cosmetic: 'none' }))
  })
})

describe('skill map', () => {
  it('family reads their own child\'s skills; others cannot', async () => {
    await assertSucceeds(getDoc(doc(as('parent1'), 'skills/s01')))
    await assertSucceeds(getDoc(doc(as('student1'), 'skills/s01')))
    await assertSucceeds(getDoc(doc(as('owner'), 'skills/s03')))
    await assertFails(getDoc(doc(as('parent1'), 'skills/s03')))
    await assertFails(getDoc(doc(as('otherOwner'), 'skills/s01')))
    await assertFails(setDoc(doc(as('parent1'), 'skills/s01'), { academyId: A, studentId: 's01', items: [] }))
  })
})

describe('classes and weekly units', () => {
  it('students and parents read classes and published units; drafts are staff-only', async () => {
    await assertSucceeds(getDoc(doc(as('student1'), 'classes/eagles')))
    await assertSucceeds(getDoc(doc(as('student1'), 'units/eagles-u2')))
    await assertFails(getDoc(doc(as('student1'), 'units/eagles-draft')))
    await assertSucceeds(getDoc(doc(as('teacher'), 'units/eagles-draft')))
    await assertFails(getDoc(doc(as('parent1'), 'units/other-u1')))
  })
  it('only staff can pick the current unit or edit units', async () => {
    await assertSucceeds(updateDoc(doc(as('teacher'), 'classes/eagles'), { currentUnitId: 'eagles-draft' }))
    await assertSucceeds(updateDoc(doc(as('owner'), 'units/eagles-u2'), { title: 'Last weekend!' }))
    await assertFails(updateDoc(doc(as('student1'), 'classes/eagles'), { currentUnitId: 'x' }))
    await assertFails(updateDoc(doc(as('parent1'), 'units/eagles-u2'), { title: 'x' }))
    await assertFails(updateDoc(doc(as('otherOwner'), 'units/eagles-u2'), { title: 'x' }))
  })
})

describe('students', () => {
  it('student reads only their own records', async () => {
    const db = as('student1')
    await assertSucceeds(getDoc(doc(db, 'memory/s01')))
    await assertFails(getDoc(doc(db, 'memory/s02')))
    await assertFails(getDoc(doc(db, 'students/s03')))
    await assertFails(updateDoc(doc(db, 'memory/s01'), { mistakes: [] }))
  })
  it("a replaced student device (no profile) can't keep reading the student's records with its old token", async () => {
    const db = as('replacedStudent')
    await assertFails(getDoc(doc(db, 'memory/s01')))
    await assertFails(getDoc(doc(db, 'students/s01')))
    await assertFails(getDoc(doc(db, 'reports/s01_2026-W51')))
  })
  it("student sees their own class's group class, never another class's transcript", async () => {
    const db = as('student1')
    await assertSucceeds(getDoc(doc(db, 'groupSessions/g-a')))
    await assertSucceeds(getDoc(doc(db, 'groupSessions/g-a/turns/t1')))
    await assertFails(getDoc(doc(db, 'groupSessions/g-b')))
    await assertFails(getDoc(doc(db, 'groupSessions/g-b/turns/t1')))
    await assertFails(getDoc(doc(as('parent1'), 'groupSessions/g-a')))
    await assertSucceeds(getDoc(doc(as('teacher'), 'groupSessions/g-b/turns/t1')))
  })
  it('student can read the class schedule', async () => {
    await assertSucceeds(getDoc(doc(as('student1'), 'schedule/c1')))
  })
})

describe('the shared live demo academy (demoLocked)', () => {
  it("its owner can't rename it or add/remove classes, but can still pick a class's unit", async () => {
    const db = as('demoOwner')
    await assertFails(updateDoc(doc(db, 'academies/demo-locked'), { name: 'Vandalised' }))
    await assertFails(setDoc(doc(db, 'classes/demo-new'), { academyId: 'demo-locked', name: 'x' }))
    await assertFails(deleteDoc(doc(db, 'classes/demo-c1')))
    await assertSucceeds(updateDoc(doc(db, 'classes/demo-c1'), { currentUnitId: 'u2' }))
  })
  it("visitors can't rewrite or delete the demo's people and records from the browser, only make the tour's edits", async () => {
    const D = 'demo-locked'
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore()
      const rec = { academyId: D, studentId: 'd01', parentIds: ['dp1'] }
      await setDoc(doc(db, 'students/d01'), { ...rec, name: 'Mina' })
      await setDoc(doc(db, 'memory/d01'), { ...rec, mistakes: [], nextGoal: 'x' })
      await setDoc(doc(db, 'lessons/d01-l1'), { ...rec, minutes: 5 })
      await setDoc(doc(db, 'reports/d01-w'), { ...rec, en: 'x' })
      await setDoc(doc(db, 'invoices/d01-m'), { ...rec, status: 'draft' })
      await setDoc(doc(db, 'skills/d01'), { ...rec, items: [] })
      await setDoc(doc(db, 'units/demo-u1'), { academyId: D, classId: 'demo-c1', status: 'published', title: 'T' })
      await setDoc(doc(db, 'teacherNotes/dn1'), { academyId: D, studentId: 'd01', text: 'x', active: true })
      await setDoc(doc(db, 'schedule/demo-s1'), { academyId: D, type: 'class', classId: 'demo-c1' })
    })
    const db = as('demoOwner')
    // Destructive or record-forging writes are refused.
    await assertFails(deleteDoc(doc(db, 'students/d01')))
    await assertFails(updateDoc(doc(db, 'students/d01'), { name: 'Vandalised' }))
    await assertFails(setDoc(doc(db, 'students/d99'), { academyId: D, studentId: 'd99', parentIds: [], name: 'x' }))
    await assertFails(deleteDoc(doc(db, 'memory/d01')))
    await assertFails(updateDoc(doc(db, 'memory/d01'), { parentIds: [] }))
    await assertFails(deleteDoc(doc(db, 'lessons/d01-l1')))
    await assertFails(setDoc(doc(db, 'lessons/fake'), { academyId: D, studentId: 'd01', parentIds: [], minutes: 999 }))
    await assertFails(updateDoc(doc(db, 'reports/d01-w'), { en: 'rude words' }))
    await assertFails(deleteDoc(doc(db, 'invoices/d01-m')))
    await assertFails(updateDoc(doc(db, 'skills/d01'), { items: ['x'] }))
    await assertFails(deleteDoc(doc(db, 'units/demo-u1')))
    await assertFails(deleteDoc(doc(db, 'teacherNotes/dn1')))
    await assertFails(updateDoc(doc(db, 'teacherNotes/dn1'), { text: 'rude words' }))
    await assertFails(deleteDoc(doc(db, 'schedule/demo-s1')))
    await assertFails(updateDoc(doc(db, 'classes/demo-c1'), { name: 'Vandalised' }))
    // The tour's edits still work.
    await assertSucceeds(updateDoc(doc(db, 'memory/d01'), { nextGoal: 'Past tense', mistakes: ['goed'], interests: ['soccer'] }))
    await assertSucceeds(updateDoc(doc(db, 'units/demo-u1'), { title: 'New title', status: 'published' }))
    await assertSucceeds(setDoc(doc(db, 'teacherNotes/dn2'), { academyId: D, studentId: 'd01', text: 'Praise effort', active: true }))
    await assertSucceeds(updateDoc(doc(db, 'teacherNotes/dn1'), { active: false }))
    await assertSucceeds(updateDoc(doc(db, 'classes/demo-c1'), { aiTeacherId: 'mr-park' }))
  })
  it("a new family's records that don't exist yet read as empty, not as a permission error", async () => {
    await assertSucceeds(getDoc(doc(as('parent2'), 'memory/new-student')))
    await assertSucceeds(getDoc(doc(as('parent2'), 'skills/new-student')))
    await assertSucceeds(getDoc(doc(as('parent2'), 'streaks/new-student')))
    // Existing records stay family-only.
    await assertFails(getDoc(doc(as('parent2'), 'memory/s01')))
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'memory/new-student')))
  })
  it('paid-activation requests: the owner reads only their own, Subbins staff read all, nobody writes from a browser', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'activationRequests', A), { academyId: A, students: 20, status: 'received' })
      await setDoc(doc(ctx.firestore(), 'activationRequests', B), { academyId: B, students: 3, status: 'received' })
    })
    await assertSucceeds(getDoc(doc(as('owner'), 'activationRequests', A)))
    await assertSucceeds(getDoc(doc(as('demoOwner'), 'activationRequests', 'demo-locked'))) // not requested yet: empty
    await assertFails(getDoc(doc(as('owner'), 'activationRequests', B)))
    await assertFails(getDoc(doc(as('teacher'), 'activationRequests', A)))
    await assertFails(getDoc(doc(as('parent1'), 'activationRequests', A)))
    await assertFails(getDocs(collection(as('owner'), 'activationRequests')))
    await assertFails(setDoc(doc(as('owner'), 'activationRequests', A), { academyId: A, students: 1 }))
    const staff = env.authenticatedContext('subbins-staff', { subbinsAdmin: true }).firestore()
    await assertSucceeds(getDocs(collection(staff, 'activationRequests')))
    await assertFails(setDoc(doc(staff, 'activationRequests', 'x'), { academyId: 'x' }))
  })
  it('a normal academy owner keeps full control', async () => {
    await assertSucceeds(updateDoc(doc(as('owner'), 'academies', A), { name: 'Sunshine English Academy' }))
    await assertSucceeds(updateDoc(doc(as('owner'), 'academies', A), { 'settings.aiMonthlyCapUsd': 40 }))
  })
  it('contact messages are never readable or writable from the browser', async () => {
    await assertFails(getDocs(collection(as('owner'), 'contactRequests')))
    await assertFails(setDoc(doc(as('owner'), 'contactRequests/x'), { message: 'spam' }))
  })
  it("an owner can't raise the pilot ceiling, unlock or delete the academy record", async () => {
    const db = as('owner')
    await assertFails(updateDoc(doc(db, 'academies', A), { 'limits.maxMonthlyUsd': 100000 }))
    await assertFails(updateDoc(doc(db, 'academies', A), { demoLocked: false }))
    await assertFails(updateDoc(doc(db, 'academies', A), { ownerUid: 'someone-else' }))
    await assertFails(deleteDoc(doc(db, 'academies', A)))
  })
})

describe('staff and academies', () => {
  it('owner and teacher-admin read and write their academy', async () => {
    await assertSucceeds(getDocs(query(collection(as('owner'), 'students'), where('academyId', '==', A))))
    await assertSucceeds(getDoc(doc(as('owner'), 'staffLog/l1')))
    await assertSucceeds(updateDoc(doc(as('teacher'), 'memory/s03'), { mistakes: ['articles'] }))
  })
  it('staff cannot move a record to another academy', async () => {
    await assertFails(updateDoc(doc(as('owner'), 'students/s01'), { academyId: B }))
  })
  it("another academy's owner sees nothing here", async () => {
    const db = as('otherOwner')
    await assertFails(getDoc(doc(db, 'students/s01')))
    await assertFails(getDoc(doc(db, 'academies', A)))
    await assertSucceeds(getDoc(doc(db, 'students/x01')))
  })
  it('signed-out users see nothing', async () => {
    const db = env.unauthenticatedContext().firestore()
    await assertFails(getDoc(doc(db, 'students/s01')))
    await assertFails(getDoc(doc(db, 'academies', A)))
  })
})
