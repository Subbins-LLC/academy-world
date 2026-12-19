// Mission credit check (release pass, Dec 19), straight against the Firestore emulator (no browser, no AI):
// the chosen cosmetic and other fields survive a mission, a retried save counts once, two missions finishing at the
// same moment can't both count past a one-a-day limit, and a limit of three allows exactly three.
// Run: npx tsx scripts/missions-check.ts   (needs the emulators)
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080'
process.env.GCLOUD_PROJECT ??= 'demo-academy-world'
// The functions use their own copy of firebase-admin: initialise that one.
const { initializeApp } = await import('../functions/node_modules/firebase-admin/lib/app/index.js')
const { getFirestore } = await import('../functions/node_modules/firebase-admin/lib/firestore/index.js')
initializeApp({ projectId: 'demo-academy-world' })
const { recordMission } = await import('../functions/src/habits')

let failed = 0
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
  if (!ok) failed++
}
const db = getFirestore()
const RUN = Date.now().toString(36)
const A = `missions-${RUN}`
const S = `stu-missions-${RUN}`
try {
  await db.doc(`academies/${A}`).set({ name: 'Missions Check', demo: false, settings: { timezone: 'Asia/Seoul', dailyPracticeLimit: 0 } })
  await db.doc(`students/${S}`).set({ academyId: A, studentId: S, name: 'Kai', parentIds: ['p1', 'p2'] })
  await db.doc(`streaks/${S}`).set({ academyId: A, studentId: S, parentIds: ['p1', 'p2'], current: 0, longest: 0, lastDay: '', days: [], missionLog: [], missionIds: [], missions: 0, badges: [], cosmetic: 'cap-red', note: 'keep me' })

  const first = await recordMission(A, S, 'lesson-1')
  let d = (await db.doc(`streaks/${S}`).get()).data()!
  check(first.streak === 1 && first.newBadges.includes('first-mission'), `a finished mission counts (streak ${first.streak}, badges ${first.newBadges.join(',')})`)
  check(d.cosmetic === 'cap-red' && d.note === 'keep me' && JSON.stringify(d.parentIds) === '["p1","p2"]', `the chosen cap, parent links and other fields are kept (cosmetic ${d.cosmetic})`)
  const retry = await recordMission(A, S, 'lesson-1')
  d = (await db.doc(`streaks/${S}`).get()).data()!
  check(retry.newBadges.length === 0 && d.missions === 1, `a retried save of the same lesson counts once (missions ${d.missions})`)
  const second = await recordMission(A, S, 'lesson-2')
  d = (await db.doc(`streaks/${S}`).get()).data()!
  check(second.overLimit === true && d.missions === 1, `a second mission on a one-a-day limit is not counted (missions ${d.missions})`)

  // A new day with two lessons finishing at once: exactly one counts.
  await db.doc(`streaks/${S}`).set({ missionLog: [], days: [], missions: 0, missionIds: [], current: 0, lastDay: '' }, { merge: true })
  const both = await Promise.all([recordMission(A, S, 'race-a'), recordMission(A, S, 'race-b')])
  d = (await db.doc(`streaks/${S}`).get()).data()!
  check(both.filter((r) => !r.overLimit).length === 1 && d.missions === 1, `two missions finishing at the same moment: one counts (missions ${d.missions})`)

  // A cosmetic changed while a mission is being saved is kept.
  await db.doc(`streaks/${S}`).set({ missionLog: [], days: [], missions: 0, missionIds: [], current: 0, lastDay: '' }, { merge: true })
  await Promise.all([recordMission(A, S, 'cos-1'), db.doc(`streaks/${S}`).update({ cosmetic: 'cap-blue' })])
  d = (await db.doc(`streaks/${S}`).get()).data()!
  check(d.cosmetic === 'cap-blue', `a cosmetic chosen while a mission saves is kept (${d.cosmetic})`)

  // A limit of three: three count, the fourth doesn't.
  await db.doc(`academies/${A}`).set({ settings: { dailyPracticeLimit: 3 } }, { merge: true })
  await db.doc(`streaks/${S}`).set({ missionLog: [], days: [], missions: 0, missionIds: [], current: 0, lastDay: '' }, { merge: true })
  const four = []
  for (const k of ['l3-a', 'l3-b', 'l3-c', 'l3-d']) four.push(await recordMission(A, S, k))
  d = (await db.doc(`streaks/${S}`).get()).data()!
  check(four.filter((r) => !r.overLimit).length === 3 && d.missions === 3 && four[3].overLimit === true, `a limit of three counts exactly three (missions ${d.missions})`)
} finally {
  for (const p of [`academies/${A}`, `students/${S}`, `streaks/${S}`, `skills/${S}`]) await db.doc(p).delete().catch(() => undefined)
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll mission checks passed')
process.exit(failed ? 1 : 0)

export {}
