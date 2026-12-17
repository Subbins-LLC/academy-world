// Per-student data export and delete (SPEC Phase 10). Owner only.
import { APP_CHECK, refuseIfDemoLocked } from './guard.js'
import { getAuth } from 'firebase-admin/auth'
import { FieldPath, getFirestore, Timestamp, type DocumentData } from 'firebase-admin/firestore'
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https'

/** Every collection that holds records about a student, and how to find them. */
const BY_STUDENT_FIELD = ['lessons', 'reports', 'invoices', 'teacherNotes', 'schedule', 'safetyLog', 'invites', 'skills', 'missions']
const BY_ID = ['students', 'memory', 'skills', 'streaks']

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
  const full = name.trim().toLowerCase().replace(/\s+/g, ' ')
  // The exact first name or the exact full name: a stray letter must never delete a child's history.
  if (!confirmName || (confirmName.replace(/\s+/g, ' ') !== full && confirmName !== full.split(' ')[0])) throw new HttpsError('failed-precondition', "Type the student's name to confirm.")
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

/** Every collection whose records carry the academy's id. */
const BY_ACADEMY_FIELD = ['users', 'students', 'memory', 'lessons', 'reports', 'classes', 'units', 'skills', 'streaks', 'groupSessions',
  'safetyLog', 'invites', 'teacherNotes', 'schedule', 'trialBookings', 'invoices', 'staffLog', 'missions']

/**
 * Close the academy: every record (students, lessons, reports, memory, invoices, logs, usage) and every login,
 * the owner's included. Confirmed by typing the academy's exact name. Not on the shared demo.
 */
export const deleteAcademy = onCall({ enforceAppCheck: APP_CHECK, timeoutSeconds: 300, memory: '512MiB' }, async (req) => {
  const who = owner(req)
  await refuseIfDemoLocked(who.academyId)
  const db = getFirestore()
  const academy = await db.doc(`academies/${who.academyId}`).get()
  if (!academy.exists) throw new HttpsError('not-found', 'Academy not found.')
  const norm = (v: unknown) => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
  if (!norm(req.data?.confirmName) || norm(req.data?.confirmName) !== norm(academy.get('name'))) {
    throw new HttpsError('failed-precondition', "Type your academy's name exactly to confirm.")
  }
  const studentIds = (await db.collection('students').where('academyId', '==', who.academyId).get()).docs.map((d) => d.id)
  const uids = (await db.collection('users').where('academyId', '==', who.academyId).get()).docs.map((d) => d.id)
  const refs = new Map<string, FirebaseFirestore.DocumentReference>()
  for (const c of BY_ACADEMY_FIELD) {
    const snap = await db.collection(c).where('academyId', '==', who.academyId).get()
    snap.docs.forEach((d) => refs.set(d.ref.path, d.ref))
  }
  for (const id of studentIds) for (const c of ['memory', 'skills', 'streaks']) refs.set(`${c}/${id}`, db.doc(`${c}/${id}`))
  const usage = await db.collection('usage').where(FieldPath.documentId(), '>=', `${who.academyId}_`).where(FieldPath.documentId(), '<', `${who.academyId}_\uf8ff`).get()
  usage.docs.forEach((d) => refs.set(d.ref.path, d.ref))
  // Group-class sessions have a turns sub-collection; everything else is a plain document.
  const writer = db.bulkWriter()
  for (const ref of refs.values()) {
    if (ref.parent.id === 'groupSessions') await db.recursiveDelete(ref)
    else void writer.delete(ref)
  }
  await writer.close()
  await db.recursiveDelete(db.doc(`academies/${who.academyId}`))
  if (uids.length) await getAuth().deleteUsers(uids)
  console.log(`[deleteAcademy] ${who.academyId}: ${refs.size} records, ${uids.length} logins`)
  return { deleted: refs.size + 1, logins: uids.length }
})
