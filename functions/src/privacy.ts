// Per-student data export and delete (SPEC Phase 10). Owner only.
import { APP_CHECK, refuseIfDemoLocked } from './guard.js'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore, Timestamp, type DocumentData } from 'firebase-admin/firestore'
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https'

/** Every collection that holds records about a student, and how to find them. */
const BY_STUDENT_FIELD = ['lessons', 'reports', 'invoices', 'teacherNotes', 'schedule', 'safetyLog', 'invites', 'skills', 'missions']
const BY_ID = ['students', 'memory']

function owner(req: CallableRequest) {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.')
  if (req.auth.token.role !== 'owner') throw new HttpsError('permission-denied', 'Only the academy owner can do this.')
  return { academyId: req.auth.token.academyId as string, uid: req.auth.uid }
}

async function studentDocs(academyId: string, studentId: string) {
  const db = getFirestore()
  const st = await db.doc(`students/${studentId}`).get()
  if (!st.exists || st.get('academyId') !== academyId) throw new HttpsError('not-found', 'Student not found in this academy.')
  const out: { path: string; data: DocumentData }[] = []
  for (const c of BY_ID) {
    const d = await db.doc(`${c}/${studentId}`).get()
    if (d.exists) out.push({ path: d.ref.path, data: d.data()! })
  }
  for (const c of BY_STUDENT_FIELD) {
    const snap = await db.collection(c).where('academyId', '==', academyId).where('studentId', '==', studentId).get()
    snap.docs.forEach((d) => out.push({ path: d.ref.path, data: d.data() }))
  }
  const users = await db.collection('users').where('academyId', '==', academyId).where('studentId', '==', studentId).get()
  users.docs.forEach((d) => out.push({ path: d.ref.path, data: d.data() }))
  return { name: st.get('name') as string, docs: out }
}

const plain = (v: unknown): unknown =>
  v instanceof Timestamp ? v.toDate().toISOString() : Array.isArray(v) ? v.map(plain) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)])) : v

export const exportStudent = onCall({ enforceAppCheck: APP_CHECK, timeoutSeconds: 60 }, async (req) => {
  const who = owner(req)
  const studentId = String(req.data?.studentId ?? '')
  const { name, docs } = await studentDocs(who.academyId, studentId)
  await getFirestore().collection('staffLog').add({ academyId: who.academyId, at: Timestamp.now(), who: 'owner', what: 'Exported one student\'s data (on request)' })
  return { exportedAt: new Date().toISOString(), student: name, studentId, records: docs.map((d) => ({ path: d.path, data: plain(d.data) })) }
})

export const deleteStudent = onCall({ enforceAppCheck: APP_CHECK, timeoutSeconds: 120 }, async (req) => {
  const who = owner(req)
  await refuseIfDemoLocked(who.academyId)
  const studentId = String(req.data?.studentId ?? '')
  const confirmName = String(req.data?.confirmName ?? '').trim().toLowerCase()
  const { name, docs } = await studentDocs(who.academyId, studentId)
  if (!confirmName || !name.toLowerCase().startsWith(confirmName)) throw new HttpsError('failed-precondition', "Type the student's name to confirm.")
  const db = getFirestore()
  const writer = db.bulkWriter()
  for (const d of docs) void writer.delete(db.doc(d.path))
  await writer.close()
  // The student's own login(s)
  const uids = docs.filter((d) => d.path.startsWith('users/')).map((d) => d.path.split('/')[1])
  for (const uid of uids) await getAuth().deleteUser(uid).catch(() => undefined)
  await db.collection('staffLog').add({ academyId: who.academyId, at: Timestamp.now(), who: 'owner', what: `Deleted all data for one student (${docs.length} records) on request` })
  return { deleted: docs.length, logins: uids.length }
})
