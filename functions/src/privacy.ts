// Per-student data export and delete, and closing an academy (SPEC Phase 10). Owner only.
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

/** Group sessions the student took part in, with only their own turns (never a classmate's). */
async function studentGroupRecords(academyId: string, studentId: string, uids: string[], firstName: string) {
  const db = getFirestore()
  const snap = await db.collection('groupSessions').where('academyId', '==', academyId).get()
  const records: { path: string; data: DocumentData }[] = []
  const refs: { sessionRef: FirebaseFirestore.DocumentReference; turnRef?: FirebaseFirestore.DocumentReference }[] = []
  for (const sess of snap.docs) {
    const parts = (sess.get('participants') ?? []) as { uid?: string; studentId?: string; joinedAt?: unknown }[]
    const me = parts.find((p) => p.studentId === studentId || (p.uid && uids.includes(p.uid)))
    const turnsSnap = await sess.ref.collection('turns').get()
    const myTurns = turnsSnap.docs.filter((t) => (t.get('uid') && uids.includes(String(t.get('uid')))) || (!t.get('uid') && t.get('who') === 'student' && t.get('name') === firstName))
    if (!me && myTurns.length === 0) continue
    records.push({ path: sess.ref.path, data: { academyId, classId: sess.get('classId') ?? null, active: sess.get('active') ?? null, startedAt: sess.get('startedAt') ?? null, endedAt: sess.get('endedAt') ?? null, joinedAt: me?.joinedAt ?? null } })
    refs.push({ sessionRef: sess.ref })
    for (const t of myTurns) {
      records.push({ path: t.ref.path, data: t.data() })
      refs.push({ sessionRef: sess.ref, turnRef: t.ref })
    }
  }
  return { records, refs }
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
  const uids = users.docs.map((d) => d.id)
  const firstName = String(st.get('firstName') ?? String(st.get('name') ?? '').split(' ')[0])
  const group = await studentGroupRecords(academyId, studentId, uids, firstName)
  for (const r of group.records) out.push(r)
  return { name: st.get('name') as string, docs: out, uids, groupRefs: group.refs }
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
  const { name, docs, uids, groupRefs } = await studentDocs(who.academyId, studentId)
  const full = name.trim().toLowerCase().replace(/\s+/g, ' ')
  // The exact first name or the exact full name: a stray letter must never delete a child's history.
  if (!confirmName || (confirmName.replace(/\s+/g, ' ') !== full && confirmName !== full.split(' ')[0])) throw new HttpsError('failed-precondition', "Type the student's name to confirm.")
  const db = getFirestore()
  const writer = db.bulkWriter()
  for (const d of docs) {
    // Group records are cleaned below (shared session doc: remove the participant and their own turns only).
    if (d.path.startsWith('groupSessions/')) continue
    void writer.delete(db.doc(d.path))
  }
  await writer.close()
  // Shared group records: remove this student from the participants and delete only their own turns.
  for (const { sessionRef, turnRef } of groupRefs) {
    if (turnRef) {
      await turnRef.delete().catch(() => undefined)
      continue
    }
    await db.runTransaction(async (tx) => {
      const cur = await tx.get(sessionRef)
      if (!cur.exists) return
      const parts = ((cur.get('participants') ?? []) as { uid?: string; studentId?: string }[]).filter((p) => p.studentId !== studentId && !(p.uid && uids.includes(p.uid)))
      const order = ((cur.get('order') ?? []) as string[]).filter((u) => parts.some((p) => p.uid === u))
      const turnUid = cur.get('turnUid') && parts.some((p) => p.uid === cur.get('turnUid')) ? cur.get('turnUid') : order[0] ?? parts[0]?.uid ?? null
      tx.set(sessionRef, parts.length ? { participants: parts, order, turnUid } : { participants: [], order: [], turnUid: null, active: false, endedAt: Timestamp.now() }, { merge: true })
    })
  }
  // Contact requests this student's login sent (if any), and the student's own login(s).
  for (const uid of uids) {
    const cq = await db.collection('contactRequests').where('uid', '==', uid).get()
    await Promise.all(cq.docs.map((d) => d.ref.delete()))
  }
  const auth = getAuth()
  const loginErrors: string[] = []
  let loginsDeleted = 0
  for (const uid of uids) {
    try {
      await auth.deleteUser(uid)
      loginsDeleted++
    } catch (e) {
      const code = (e as { code?: string }).code ?? ''
      if (code !== 'auth/user-not-found') loginErrors.push(`${uid}: ${code || (e as Error).message}`)
    }
  }
  await db.collection('staffLog').add({
    academyId: who.academyId, at: Timestamp.now(), who: 'owner',
    what: `Deleted all data for one student (${docs.length} records) on request${loginErrors.length ? ` — ${loginErrors.length} login(s) could not be deleted` : ''}`,
  })
  return { deleted: docs.length, logins: loginsDeleted, loginErrors }
})

/** Every collection whose records carry the academy's id. */
const BY_ACADEMY_FIELD = ['users', 'students', 'memory', 'lessons', 'reports', 'classes', 'units', 'skills', 'streaks', 'groupSessions',
  'safetyLog', 'invites', 'teacherNotes', 'schedule', 'trialBookings', 'invoices', 'staffLog', 'missions', 'contactRequests']

/**
 * Close the academy: every record (students, lessons, reports, memory, invoices, logs, usage, contact requests)
 * and every login, the owner's included. Confirmed by typing the academy's exact name. Not on the shared demo.
 * Reports honestly if any login could not be removed.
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
  // Auth deletion is reported honestly: a partial failure is never presented as a complete deletion.
  let authFailed = 0
  const authErrors: string[] = []
  if (uids.length) {
    const res = await getAuth().deleteUsers(uids)
    authFailed = res.failureCount
    authErrors.push(...res.errors.map((e) => `${e.index}: ${e.error.code || e.error.message}`))
    if (authFailed) {
      console.error(`[deleteAcademy] ${who.academyId}: ${authFailed} login(s) could not be deleted`, authErrors.slice(0, 3))
      // A failed login is marked for removal: remove its profile so it cannot enter an academy that no longer exists.
      const failedUids = res.errors.map((e) => uids[e.index]).filter(Boolean)
      const w = db.bulkWriter()
      for (const uid of failedUids) void w.delete(db.doc(`users/${uid}`))
      await w.close()
      await getAuth().deleteUsers(failedUids).catch(() => undefined)
    }
  }
  console.log(`[deleteAcademy] ${who.academyId}: ${refs.size} records, ${uids.length} logins (${authFailed} failed)`)
  return { deleted: refs.size + 1, logins: uids.length - authFailed, authFailed, authErrors: authErrors.slice(0, 5) }
})
