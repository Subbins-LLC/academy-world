// Phase 1 data done check, against the seeded emulators (npm run emulators, npm run seed, then npm run check).
process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080'
import { initializeApp as adminApp } from 'firebase-admin/app'
import { getFirestore as adminDb } from 'firebase-admin/firestore'
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import { collection, connectFirestoreEmulator, doc, getDoc, getDocs, getFirestore, query, where } from 'firebase/firestore'
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '../src/lib/demoAccounts'

let failed = 0
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
  if (!ok) failed++
}

// 1. Seed: 20 students, each with memory
adminApp({ projectId: 'demo-academy-world' })
const admin = adminDb()
const students = await admin.collection('students').where('academyId', '==', 'sunshine').get()
const memories = await Promise.all(students.docs.map((s) => admin.doc(`memory/${s.id}`).get()))
check(students.size === 20, `seed has 20 students (found ${students.size})`)
check(memories.every((m) => m.exists && m.get('lastLessons')?.length > 0 && m.get('mistakes')?.length > 0),
  `all ${memories.length} students have memory with mistakes and lesson summaries`)

// 2. Demo parent, signed in with the real one-click demo account
const app = initializeApp({ apiKey: 'demo-key', projectId: 'demo-academy-world', appId: 'demo-app' })
const auth = getAuth(app)
connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
const db = getFirestore(app)
connectFirestoreEmulator(db, '127.0.0.1', 8080)
const { user } = await signInWithEmailAndPassword(auth, DEMO_ACCOUNTS.parent.email, DEMO_PASSWORD)
const denied = (p: Promise<unknown>) => p.then(() => false, (e) => e.code === 'permission-denied')

const mine = await getDocs(query(collection(db, 'students'), where('academyId', '==', 'sunshine'), where('parentIds', 'array-contains', user.uid)))
check(mine.size === 2, `demo parent sees their own 2 children (${mine.docs.map((d) => d.get('name')).join(', ')})`)
check((await getDoc(doc(db, 'memory/s01'))).exists(), "demo parent can read their child's memory")
check(await denied(getDoc(doc(db, 'students/s03'))), "demo parent CANNOT read another family's child (students/s03)")
check(await denied(getDoc(doc(db, 'memory/s03'))), "demo parent CANNOT read another family's child's memory")
check(await denied(getDocs(collection(db, 'students'))), 'demo parent CANNOT list all students')

console.log(failed ? `\n${failed} check(s) failed` : '\nAll Phase 1 data checks passed')
process.exit(failed ? 1 : 0)
