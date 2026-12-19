// Shared demo protection: the live demo academy is used by every visitor, so its mutable state (lessons, memory,
// notes, units, reports, schedule changes, trial bookings, group sessions and their nested turns) is rebuilt from
// the made-up seed every day at 2 a.m. US Pacific time (19:00 in Korea) — the quietest hour for US judges and visitors.
// Only the demo academy ('sunshine') is ever touched. Every other academy is left alone.
import { getAuth } from 'firebase-admin/auth'
import { getFirestore, Timestamp, type WriteBatch } from 'firebase-admin/firestore'
import { onSchedule } from 'firebase-functions/v2/scheduler'
import { ACADEMY_ID, DEMO_COLLECTIONS, buildDemoData } from './demoData.js'

export const DEMO_RESET_SCHEDULE = { schedule: '0 10 * * *', timeZone: 'UTC' } // 10:00 UTC = 02:00 PST / 05:00 EST / 19:00 KST

/** Delete every record of the demo academy, then write fresh made-up data. Never touches another academy. */
export async function resetDemoAcademy(opts: { lock?: boolean } = {}): Promise<{ cleared: number; written: number; accounts: number }> {
  const db = getFirestore()
  const academyRef = db.doc(`academies/${ACADEMY_ID}`)
  const existing = await academyRef.get()
  // Safety: only ever reset the academy that is flagged as the demo (or create it if it does not exist yet).
  if (existing.exists && existing.get('demo') !== true) throw new Error(`Refusing to reset academies/${ACADEMY_ID}: it is not a demo academy.`)

  let cleared = 0
  for (const c of DEMO_COLLECTIONS) {
    const snap = await db.collection(c).where('academyId', '==', ACADEMY_ID).get()
    if (c === 'groupSessions') {
      // Group sessions have a turns sub-collection; recursive delete removes the session and its turns.
      for (const d of snap.docs) await db.recursiveDelete(d.ref)
    } else {
      const writer = db.bulkWriter()
      snap.docs.forEach((d) => void writer.delete(d.ref))
      await writer.close()
    }
    cleared += snap.size
  }
  await db.recursiveDelete(academyRef)

  const data = buildDemoData()
  // Demo logins keep the same UIDs and public password; refresh display names and claims.
  const auth = getAuth()
  for (const u of data.authUsers) {
    try {
      await auth.updateUser(u.uid, { email: u.email, password: 'academy-world-demo', displayName: u.displayName })
    } catch {
      await auth.createUser({ uid: u.uid, email: u.email, password: 'academy-world-demo', displayName: u.displayName }).catch(() => undefined)
    }
    await auth.setCustomUserClaims(u.uid, u.claims)
  }

  let batch: WriteBatch = db.batch()
  let n = 0
  let written = 0
  for (const [path, doc] of data.docs) {
    batch.set(db.doc(path), doc)
    n++
    written++
    if (n === 400) {
      await batch.commit()
      batch = db.batch()
      n = 0
    }
  }
  if (n) await batch.commit()
  if (opts.lock !== false) await academyRef.set({ demoLocked: true, demoResetAt: Timestamp.now() }, { merge: true })
  return { cleared, written, accounts: data.authUsers.length }
}

/** Daily rebuild of the shared demo academy (2 a.m. US Pacific). Only the demo academy's own records are replaced. */
export const demoDailyReset = onSchedule({ ...DEMO_RESET_SCHEDULE, timeoutSeconds: 540, memory: '512MiB' }, async () => {
  const r = await resetDemoAcademy({ lock: true })
  console.log(`[demoDailyReset] reset demo academy: cleared ${r.cleared}, wrote ${r.written}, accounts ${r.accounts}`)
})
