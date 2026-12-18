// Academy setup and accounts (SPEC Phase 9): a new academy signs up from empty; the owner adds classes, teachers,
// students and parents and gets an invite link per person to copy (no email is sent).
import { APP_CHECK, refuseIfDemoLocked } from './guard.js'
import { randomBytes } from 'node:crypto'
import { getAuth } from 'firebase-admin/auth'
import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore'
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https'
import { rateLimit, RATE_LIMITS } from './rateLimit.js'
import { tzOf } from './kst.js'

const clip = (s: unknown, n: number) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n)
const LEVELS = ['Pre-A1', 'A1', 'A2', 'B1', 'B2']
const code = () => randomBytes(8).toString('base64url').replace(/[-_]/g, '').slice(0, 10).toUpperCase()

function requireOwner(req: CallableRequest) {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.')
  if (req.auth.token.role !== 'owner') throw new HttpsError('permission-denied', 'Only the academy owner can do this.')
  return { uid: req.auth.uid, academyId: req.auth.token.academyId as string }
}

/** A signed-in person without an academy creates one and becomes its owner. */
export const createAcademy = onCall({ enforceAppCheck: APP_CHECK, timeoutSeconds: 30 }, async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.')
  await rateLimit(req, RATE_LIMITS.signup)
  if (req.auth.token.academyId) throw new HttpsError('failed-precondition', 'You already belong to an academy.')
  const name = clip(req.data?.academyName, 80)
  const ownerName = clip(req.data?.ownerName, 60)
  if (name.length < 2 || ownerName.length < 1) throw new HttpsError('invalid-argument', 'Academy name and your name are required.')
  const db = getFirestore()
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'academy'
  const academyId = `${slug}-${randomBytes(3).toString('hex')}`
  const now = Timestamp.now()
  await db.runTransaction(async (tx) => {
    tx.set(db.doc(`academies/${academyId}`), {
      name, ownerUid: req.auth!.uid, createdAt: now, demo: false,
      // The time zone comes from the owner's device when they sign up, so "today" and "this week" are their own.
      settings: { teacherName: 'Ms. Kim', teacherNameKo: '김 선생님', teacherLook: 'ms-kim', teacherVoice: 'cgSgspJ2msm6clMCkdW9', lessonLength: 'normal', color: '#f97316', timezone: tzOf(req.data?.timezone) },
    })
    tx.set(db.doc(`users/${req.auth!.uid}`), { displayName: ownerName, email: req.auth!.token.email ?? null, role: 'owner', academyId })
    tx.set(db.collection('staffLog').doc(), { academyId, at: now, who: 'owner', what: `${ownerName} created ${name}` })
  })
  await getAuth().setCustomUserClaims(req.auth.uid, { role: 'owner', academyId })
  return { academyId }
})

interface PersonIn { role?: string; name?: string; classId?: string; children?: string[] }

/** Owner adds people. Students get their records now; everyone gets an invite code to copy. */
export const addPeople = onCall({ enforceAppCheck: APP_CHECK, timeoutSeconds: 60 }, async (req) => {
  const who = requireOwner(req)
  await refuseIfDemoLocked(who.academyId)
  const people = (Array.isArray(req.data?.people) ? (req.data.people as PersonIn[]) : []).slice(0, 200)
  if (!people.length) throw new HttpsError('invalid-argument', 'Add at least one person.')
  const db = getFirestore()
  const [classes, students] = await Promise.all([
    db.collection('classes').where('academyId', '==', who.academyId).get(),
    db.collection('students').where('academyId', '==', who.academyId).get(),
  ])
  const classBy = new Map(classes.docs.map((c) => [c.id, c.data()]))
  const classByName = new Map(classes.docs.map((c) => [String(c.get('name')).toLowerCase(), c.id]))
  const studentByName = new Map(students.docs.map((s) => [String(s.get('name')).toLowerCase(), s.id]))
  const now = Timestamp.now()
  const batch = db.batch()
  const out: { role: string; name: string; code: string; studentId?: string; error?: string }[] = []

  // Students first, so parents in the same list can be matched to them.
  const ordered = [...people].sort((a, b) => (a.role === 'student' ? -1 : 0) - (b.role === 'student' ? -1 : 0))
  for (const p of ordered) {
    const role = p.role === 'teacher' ? 'teacher-admin' : p.role === 'parent' ? 'parent' : p.role === 'student' ? 'student' : ''
    const name = clip(p.name, 60)
    if (!role || !name) { out.push({ role: String(p.role), name, code: '', error: 'Needs a role (student, parent or teacher) and a name' }); continue }
    const inv = code()
    const invite: Record<string, unknown> = { academyId: who.academyId, role, name, createdAt: now, createdBy: who.uid, acceptedUids: [] }
    if (role === 'student') {
      const classId = classBy.has(String(p.classId)) ? String(p.classId) : classByName.get(String(p.classId ?? '').toLowerCase())
      const cls = classId ? classBy.get(classId) : undefined
      const ref = db.collection('students').doc()
      const level = LEVELS.includes(String(cls?.level)) ? String(cls?.level) : String(cls?.level ?? 'A1')
      batch.set(ref, { academyId: who.academyId, studentId: ref.id, name, firstName: name.split(' ')[0], level, classId: classId ?? null, parentIds: [], joinedAt: now })
      studentByName.set(name.toLowerCase(), ref.id)
      invite.studentId = ref.id
      batch.set(db.doc(`streaks/${ref.id}`), { academyId: who.academyId, studentId: ref.id, parentIds: [], current: 0, longest: 0, lastDay: '', days: [], missions: 0, badges: [], cosmetic: 'none' })
      out.push({ role, name, code: inv, studentId: ref.id })
    } else if (role === 'parent') {
      const kids = (p.children ?? []).map((c) => studentByName.get(clip(c, 60).toLowerCase())).filter(Boolean) as string[]
      invite.parentOf = kids
      out.push({ role, name, code: inv, ...(kids.length ? {} : { error: 'No matching child found yet; you can still invite them.' }) })
    } else out.push({ role, name, code: inv })
    batch.set(db.doc(`invites/${inv}`), invite)
  }
  batch.set(db.collection('staffLog').doc(), { academyId: who.academyId, at: now, who: 'owner', what: `Added ${out.filter((o) => o.code).length} people and created their invite links` })
  await batch.commit()
  return { people: out }
})

/** Public: what an invite link is for (shown before joining). */
export const inviteInfo = onCall({ enforceAppCheck: APP_CHECK, timeoutSeconds: 15 }, async (req) => {
  await rateLimit(req, RATE_LIMITS.invite)
  const c = clip(req.data?.code, 20).toUpperCase()
  const inv = await getFirestore().doc(`invites/${c}`).get()
  if (!inv.exists) throw new HttpsError('not-found', 'This invite link is not valid.')
  const academy = await getFirestore().doc(`academies/${inv.get('academyId')}`).get()
  return { academyName: academy.get('name'), name: inv.get('name'), role: inv.get('role') }
})

/** The signed-in person (any sign-in, e.g. anonymous) joins with the invite's role. */
export const acceptInvite = onCall({ enforceAppCheck: APP_CHECK, timeoutSeconds: 30 }, async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.')
  await rateLimit(req, RATE_LIMITS.invite)
  const c = clip(req.data?.code, 20).toUpperCase()
  const db = getFirestore()
  const ref = db.doc(`invites/${c}`)
  const inv = await ref.get()
  if (!inv.exists) throw new HttpsError('not-found', 'This invite link is not valid.')
  const d = inv.data()!
  const uid = req.auth.uid
  if (req.auth.token.academyId && req.auth.token.academyId !== d.academyId) throw new HttpsError('failed-precondition', 'This account already belongs to another academy.')

  const claims: Record<string, string> = { role: d.role, academyId: d.academyId, ...(d.studentId ? { studentId: d.studentId } : {}) }
  const batch = db.batch()
  batch.set(db.doc(`users/${uid}`), { displayName: d.name, role: d.role, academyId: d.academyId, ...(d.studentId ? { studentId: d.studentId } : {}), joinedWith: c })
  batch.update(ref, { acceptedUids: FieldValue.arrayUnion(uid), acceptedAt: Timestamp.now() })
  if (d.role === 'parent') {
    // The parent can now see their children's records (rules check parentIds on each record).
    for (const sid of (d.parentOf ?? []) as string[]) {
      batch.update(db.doc(`students/${sid}`), { parentIds: FieldValue.arrayUnion(uid) })
      for (const col of ['memory', 'lessons', 'reports', 'invoices']) {
        const snap = col === 'memory' ? null : await db.collection(col).where('academyId', '==', d.academyId).where('studentId', '==', sid).get()
        if (col === 'memory') {
          const m = await db.doc(`memory/${sid}`).get()
          if (m.exists) batch.update(m.ref, { parentIds: FieldValue.arrayUnion(uid) })
        } else snap!.docs.forEach((x) => batch.update(x.ref, { parentIds: FieldValue.arrayUnion(uid) }))
      }
    }
  }
  batch.set(db.collection('staffLog').doc(), { academyId: d.academyId, at: Timestamp.now(), who: 'owner', what: `${d.name} joined as ${d.role === 'teacher-admin' ? 'a teacher' : d.role}` })
  await batch.commit()
  await getAuth().setCustomUserClaims(uid, claims)
  return { academyId: d.academyId, role: d.role, name: d.name }
})
