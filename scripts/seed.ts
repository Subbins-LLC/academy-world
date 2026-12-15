// Seeds the demo academy into the LOCAL Firebase emulators (SPEC section 10).
// Every person here is made up. Run with: npm run seed (emulators must be running).
//
// Safety: this script only ever talks to the emulators on 127.0.0.1 with a "demo-" project id,
// which Firebase guarantees can't reach a real project.

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080'
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099'
const PROJECT_ID = 'demo-academy-world'

if (!process.env.FIRESTORE_EMULATOR_HOST.startsWith('127.0.0.1') && !process.env.FIRESTORE_EMULATOR_HOST.startsWith('localhost')) {
  throw new Error('Refusing to seed: FIRESTORE_EMULATOR_HOST is not local.')
}

import { initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore, type WriteBatch } from 'firebase-admin/firestore'
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '../src/lib/demoAccounts'
import { buildDemoData } from './demoData'

initializeApp({ projectId: PROJECT_ID })
const db = getFirestore()
const auth = getAuth()

async function clearEmulators() {
  const fs = `http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`
  const au = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/emulator/v1/projects/${PROJECT_ID}/accounts`
  for (const url of [fs, au]) {
    const res = await fetch(url, { method: 'DELETE' })
    if (!res.ok) throw new Error(`Could not clear ${url}: ${res.status}. Are the emulators running? (npm run emulators)`)
  }
}

async function main() {
  await clearEmulators()
  const data = buildDemoData()

  // Auth accounts + role claims
  for (const u of data.authUsers) {
    await auth.createUser({ uid: u.uid, email: u.email, password: DEMO_PASSWORD, displayName: u.displayName })
    await auth.setCustomUserClaims(u.uid, u.claims)
  }

  // Firestore, in batches of up to 400 writes
  let batch: WriteBatch = db.batch()
  let n = 0
  let total = 0
  for (const [path, doc] of data.docs) {
    batch.set(db.doc(path), doc)
    n++
    total++
    if (n === 400) {
      await batch.commit()
      batch = db.batch()
      n = 0
    }
  }
  if (n) await batch.commit()

  const counts: Record<string, number> = {}
  for (const [path] of data.docs) counts[path.split('/')[0]] = (counts[path.split('/')[0]] ?? 0) + 1
  console.log(`Seeded "${data.academyName}": ${total} documents, ${data.authUsers.length} auth accounts`)
  console.log(counts)
  console.log('Demo logins:', Object.values(DEMO_ACCOUNTS).map((a) => a.email).join(', '))
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e.message ?? e)
    process.exit(1)
  },
)
