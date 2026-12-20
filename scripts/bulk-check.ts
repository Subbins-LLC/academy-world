// Bulk operations check (Dec 20): a 200-row import and a billing run for 260 students both go through (each needs
// more writes than one Firestore batch holds), with every record written exactly once; re-running billing doesn't
// duplicate invoices. Emulators only; made-up names.
// Run: npx tsx scripts/bulk-check.ts
import { initializeApp as adminInit, deleteApp, getApp } from 'firebase-admin/app'
import { getAuth as adminAuth } from 'firebase-admin/auth'
import { getFirestore as adminFirestore } from 'firebase-admin/firestore'
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions'

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080'
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099'
adminInit({ projectId: 'demo-academy-world' })
const db = adminFirestore()
const auth = adminAuth()
const RUN = Date.now().toString(36)
const A = `bulk-${RUN}`
let failed = 0
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
  if (!ok) failed++
}

const owner = await auth.createUser({ email: `bulk-owner-${RUN}@example.test`, password: 'bulk-pass-123' })
await auth.setCustomUserClaims(owner.uid, { role: 'owner', academyId: A })
await db.doc(`users/${owner.uid}`).set({ displayName: 'Bulk Owner', role: 'owner', academyId: A })
await db.doc(`academies/${A}`).set({ name: 'Bulk Academy', demo: false, ownerUid: owner.uid, createdAt: new Date(), settings: { timezone: 'Asia/Seoul', tuitionMonthly: 200000, currency: 'KRW' } })
await db.collection('classes').doc(`${A}-c`).set({ academyId: A, name: 'Starfish', level: 'A1', days: [1], time: '16:00' })

const app = initializeApp({ apiKey: 'demo-key', projectId: 'demo-academy-world', appId: `bulk-${RUN}` }, `bulk-${RUN}`)
const ca = getAuth(app)
connectAuthEmulator(ca, 'http://127.0.0.1:9099', { disableWarnings: true })
const fns = getFunctions(app, 'us-central1')
connectFunctionsEmulator(fns, '127.0.0.1', 5001)
await signInWithEmailAndPassword(ca, `bulk-owner-${RUN}@example.test`, 'bulk-pass-123')

try {
  // 200 students in one import: about 600 writes.
  const people = Array.from({ length: 200 }, (_, i) => ({ role: 'student', name: `Bulk Student ${i}`, classId: 'Starfish' }))
  const r = (await httpsCallable(fns, 'addPeople')({ people })).data as { people: { code: string; error?: string }[] }
  const ok = r.people.filter((p) => p.code && !p.error).length
  const students = (await db.collection('students').where('academyId', '==', A).get()).size
  const invites = (await db.collection('invites').where('academyId', '==', A).get()).size
  check(ok === 200 && students === 200 && invites === 200, `a 200-student import saves everyone once (${ok} links, ${students} students, ${invites} invites)`)

  // 60 more (260 students) plus unpaid invoices this month: billing needs well over one batch.
  await httpsCallable(fns, 'addPeople')({ people: Array.from({ length: 60 }, (_, i) => ({ role: 'student', name: `Bulk Extra ${i}`, classId: 'Starfish' })) })
  const all = (await db.collection('students').where('academyId', '==', A).get()).docs
  const month = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' }).slice(0, 7)
  const w = db.bulkWriter()
  for (const s of all) w.set(db.doc(`invoices/${s.id}-${month}`), { academyId: A, studentId: s.id, parentIds: [], month, amount: 200000, currency: 'KRW', status: 'unpaid', testMode: true })
  await w.close()
  const b1 = (await httpsCallable(fns, 'billingRun')({})).data as { drafted: number; flagged: number; month: string }
  const next = (await db.collection('invoices').where('academyId', '==', A).where('month', '==', b1.month).get()).size
  check(b1.drafted === 260 && next === 260 && b1.flagged === 260, `billing for 260 students drafts 260 invoices and flags 260 unpaid (${b1.drafted} drafted, ${next} stored, ${b1.flagged} flagged)`)
  await httpsCallable(fns, 'billingRun')({})
  const again = (await db.collection('invoices').where('academyId', '==', A).where('month', '==', b1.month).get()).size
  check(again === 260, `running billing again doesn't duplicate invoices (${again})`)
} catch (e) {
  check(false, `bulk operations ran without an error (${(e as Error).message})`)
} finally {
  for (const c of ['students', 'streaks', 'invites', 'invoices', 'classes', 'staffLog', 'users']) {
    const w = db.bulkWriter()
    for (const d of (await db.collection(c).where('academyId', '==', A).get()).docs) w.delete(d.ref)
    await w.close()
  }
  await db.doc(`academies/${A}`).delete()
  await auth.deleteUser(owner.uid).catch(() => undefined)
  await deleteApp(getApp()).catch(() => undefined)
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll bulk checks passed')
process.exit(failed ? 1 : 0)
