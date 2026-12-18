// Seeds the demo academy (SPEC section 10). Every person here is made up.
//   npm run seed        -> the LOCAL emulators (default; "demo-" project id, can't reach a real project)
//   npm run seed:live   -> the live project academy-world-subbins (resets only the demo academy's data there)
//
// Live mode signs in with the operator's own gcloud login (gcloud auth print-access-token); no key files.

import { execSync } from 'node:child_process'
import { initializeApp, type Credential } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore, type WriteBatch } from 'firebase-admin/firestore'
import { Firestore } from '@google-cloud/firestore'
import { OAuth2Client } from 'google-auth-library'
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '../src/lib/demoAccounts'
import { ACADEMY_ID, DEMO_COLLECTIONS, buildDemoData } from '../functions/src/demoData'

const LIVE_PROJECT = 'academy-world-subbins'
const live = process.argv.includes('--live')
const PROJECT_ID = live ? LIVE_PROJECT : 'demo-academy-world'

if (live) {
  delete process.env.FIRESTORE_EMULATOR_HOST
  delete process.env.FIREBASE_AUTH_EMULATOR_HOST
  process.env.GOOGLE_CLOUD_QUOTA_PROJECT = LIVE_PROJECT
} else {
  process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080'
  process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099'
  if (!/^(127\.0\.0\.1|localhost)/.test(process.env.FIRESTORE_EMULATOR_HOST)) throw new Error('Refusing to seed: FIRESTORE_EMULATOR_HOST is not local.')
}

/** Short-lived token from the operator's gcloud login (live mode only). */
const gcloudCredential: Credential = {
  async getAccessToken() {
    const token = execSync('gcloud auth print-access-token', { encoding: 'utf8' }).trim()
    return { access_token: token, expires_in: 3000 }
  },
}

initializeApp(live ? { projectId: PROJECT_ID, credential: gcloudCredential } : { projectId: PROJECT_ID })

// Live Firestore: the Admin SDK insists on a key file or ADC, so give the underlying client an OAuth client
// that uses the same gcloud login.
function liveFirestore() {
  const oauth = new OAuth2Client()
  oauth.setCredentials({ access_token: execSync('gcloud auth print-access-token', { encoding: 'utf8' }).trim() })
  return new Firestore({ projectId: PROJECT_ID, authClient: oauth } as ConstructorParameters<typeof Firestore>[0])
}
const db = (live ? liveFirestore() : getFirestore()) as unknown as ReturnType<typeof getFirestore>
const auth = getAuth()

async function clearEmulators() {
  const fs = `http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`
  const au = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/emulator/v1/projects/${PROJECT_ID}/accounts`
  for (const url of [fs, au]) {
    const res = await fetch(url, { method: 'DELETE' })
    if (!res.ok) throw new Error(`Could not clear ${url}: ${res.status}. Are the emulators running? (npm run emulators)`)
  }
}

/** Live: remove only the demo academy's documents (including group sessions and their nested turns). */
export async function clearLiveDemoAcademy(db: ReturnType<typeof getFirestore>) {
  let n = 0
  for (const c of DEMO_COLLECTIONS) {
    const snap = await db.collection(c).where('academyId', '==', ACADEMY_ID).get()
    if (c === 'groupSessions') {
      // Nested turns subcollection: recursive delete removes them too.
      for (const d of snap.docs) await db.recursiveDelete(d.ref)
    } else {
      const writer = db.bulkWriter()
      snap.docs.forEach((d) => void writer.delete(d.ref))
      await writer.close()
    }
    n += snap.size
  }
  await db.doc(`academies/${ACADEMY_ID}`).delete()
  return n
}

async function main() {
  if (live) { const n = await clearLiveDemoAcademy(db); console.log(`Cleared ${n} demo documents from ${LIVE_PROJECT}`) }
  else await clearEmulators()
  const data = buildDemoData()

  // Auth accounts + role claims (live: update if the account already exists)
  for (const u of data.authUsers) {
    try {
      await auth.createUser({ uid: u.uid, email: u.email, password: DEMO_PASSWORD, displayName: u.displayName })
    } catch (e) {
      if ((e as { code?: string }).code !== 'auth/uid-already-exists' && (e as { code?: string }).code !== 'auth/email-already-exists') throw e
      await auth.updateUser(u.uid, { email: u.email, password: DEMO_PASSWORD, displayName: u.displayName })
    }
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
  // Live only: the shared demo academy is view-only for changes every visitor would see (rename, people, classes).
  if (live) await db.doc(`academies/${ACADEMY_ID}`).set({ demoLocked: true }, { merge: true })

  const counts: Record<string, number> = {}
  for (const [path] of data.docs) counts[path.split('/')[0]] = (counts[path.split('/')[0]] ?? 0) + 1
  console.log(`Seeded "${data.academyName}" into ${PROJECT_ID}: ${total} documents, ${data.authUsers.length} auth accounts`)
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
