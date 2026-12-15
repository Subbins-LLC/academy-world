// Puts every seeded class back on its seeded current unit (e.g. Eagles -> "Last weekend").
// Checks that draft or switch units (units, setup) can otherwise leave a different unit current, which made later
// checks in a full sweep fail while passing alone (BUGS.md, Dec 15). Emulator only: on the live site it does nothing.
import { getApps, initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { CURRICULUM, unitId } from '../curriculum'

export async function resetCurrentUnits(): Promise<void> {
  if (process.env.APP_URL && !process.env.APP_URL.includes('localhost')) return
  process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080'
  // A named app, so the calling script can still create its own default admin app.
  const app = getApps().find((a) => a.name === 'reset-units') ?? initializeApp({ projectId: 'demo-academy-world' }, 'reset-units')
  const db = getFirestore(app)
  await Promise.all(
    CURRICULUM.map(async (c) => {
      const ref = db.doc(`classes/${c.id}`)
      if ((await ref.get()).exists) await ref.update({ currentUnitId: unitId(c.id, c.currentWeek) })
    }),
  )
}
