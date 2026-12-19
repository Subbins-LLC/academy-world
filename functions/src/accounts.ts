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

/** Resolve a parent's child entry to one student id, or say why it can't be resolved (duplicate names). */
export function resolveChild(entry: string, byId: { has(id: string): boolean }, byName: Map<string, string[]>): { id?: string; ambiguous?: string } {
  const raw = clip(entry, 60)
  if (!raw) return {}
  if (byId.has(raw)) return { id: raw }
  // "Name | id" or "Name (id)" lets an owner disambiguate two students with the same name.
  const parts = raw.split(/\s*[|()]\s*/).map((x) => x.trim()).filter(Boolean)
  for (const p of parts) if (byId.has(p)) return { id: p }
  const hits = byName.get(parts[0].toLowerCase()) ?? []
  if (hits.length === 1) return { id: hits[0] }
  if (hits.length > 1) return { ambiguous: parts[0] }
  return {}
}

/** Resolve a class by id or by name; duplicate class names are reported, not guessed. */
export function resolveClass(entry: string, byId: Map<string, unknown>, byName: Map<string, string[]>): { id?: string; ambiguous?: string } {
  const raw = clip(entry, 80)
  if (!raw) return {}
  if (byId.has(raw)) return { id: raw }
  const hits = byName.get(raw.toLowerCase()) ?? []
  if (hits.length === 1) return { id: hits[0] }
  if (hits.length > 1) return { ambiguous: raw }
  return {}
}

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
  const classByName = new Map<string, string[]>()
  for (const c of classes.docs) {
    const k = String(c.get('name') ?? '').toLowerCase()
    classByName.set(k, [...(classByName.get(k) ?? []), c.id])
  }
  const studentIds = new Set(students.docs.map((s) => s.id))
  const studentByName = new Map<string, string[]>()
  for (const s of students.docs) {
    const k = String(s.get('name') ?? '').toLowerCase()
    studentByName.set(k, [...(studentByName.get(k) ?? []), s.id])
  }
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
      const cls = resolveClass(String(p.classId ?? ''), classBy, classByName)
      if (cls.ambiguous) { out.push({ role, name, code: '', error: `Two classes are named "${cls.ambiguous}". Use the class ID instead.` }); continue }
      const classId = cls.id
      const c = classId ? classBy.get(classId) : undefined
      const ref = db.collection('students').doc()
      const level = LEVELS.includes(String(c?.level)) ? String(c?.level) : String(c?.level ?? 'A1')
      batch.set(ref, { academyId: who.academyId, studentId: ref.id, name, firstName: name.split(' ')[0], level, classId: classId ?? null, parentIds: [], joinedAt: now })
      studentIds.add(ref.id)
      const key = name.toLowerCase()
      studentByName.set(key, [...(studentByName.get(key) ?? []), ref.id])
      invite.studentId = ref.id
      batch.set(db.doc(`streaks/${ref.id}`), { academyId: who.academyId, studentId: ref.id, parentIds: [], current: 0, longest: 0, lastDay: '', days: [], missionLog: [], missionIds: [], missions: 0, badges: [], cosmetic: 'none' })
      out.push({ role, name, code: inv, studentId: ref.id })
    } else if (role === 'parent') {
      const kids: string[] = []
      const errors: string[] = []
      for (const c of p.children ?? []) {
        const r = resolveChild(c, studentIds, studentByName)
        if (r.ambiguous) errors.push(`Two students are named "${r.ambiguous}". Add the student ID (for example "${r.ambiguous} (${(studentByName.get(r.ambiguous.toLowerCase()) ?? ['id'])[0]})") instead.`)
        else if (r.id && !kids.includes(r.id)) kids.push(r.id)
      }
      if (errors.length) { out.push({ role, name, code: '', error: errors[0] }); continue }
      invite.parentOf = kids
      out.push({ role, name, code: inv, ...(kids.length || !(p.children ?? []).length ? {} : { error: 'No matching child found yet; you can still invite them.' }) })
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

export interface ExistingMember { role?: string; academyId?: string; displayName?: string; studentId?: string }
export interface InviteDoc { academyId: string; role: string; name?: string; studentId?: string; parentOf?: string[]; acceptedUids?: string[] }
export type InviteDecision =
  | { kind: 'join' }
  /** link: an existing parent may be linked to this invite's children (the link is theirs: unused or used by them). */
  | { kind: 'already-member'; role: string; academyId: string; link: boolean }
  | { kind: 'other-academy' }
  | { kind: 'used' }

/**
 * What should happen when `uid` opens an invite. An existing member is never changed or overwritten (an owner
 * opening their own academy's link stays the owner, and no profile field or role claim changes). A link that
 * someone else already accepted is spent — for an existing parent too: they are never linked to the children on
 * another parent's invite. Pure, so every role combination can be unit-tested.
 */
export function inviteDecision(existing: ExistingMember | null, invite: InviteDoc, uid: string, claim?: { role?: string; academyId?: string }): InviteDecision {
  const mine = existing?.academyId ? existing : claim?.academyId ? { academyId: claim.academyId, role: claim.role } : null
  const accepted = invite.acceptedUids ?? []
  const spentByOther = accepted.length > 0 && !accepted.includes(uid)
  if (mine?.academyId) {
    if (mine.academyId !== invite.academyId) return { kind: 'other-academy' }
    const role = String(mine.role ?? invite.role)
    // An existing parent opening a parent invite someone else already used: spent, and no child is linked.
    if (role === 'parent' && invite.role === 'parent' && spentByOther) return { kind: 'used' }
    // Already in this academy (any role: owner, teacher, student, parent): keep the existing membership exactly.
    return { kind: 'already-member', role, academyId: mine.academyId, link: role === 'parent' && invite.role === 'parent' }
  }
  if (spentByOther) return { kind: 'used' }
  return { kind: 'join' }
}

/** Collections whose parentIds lets a parent read their child's records (rules: parentIds array-contains uid). */
export const PARENT_LINK_COLLECTIONS = ['lessons', 'reports', 'invoices', 'schedule'] as const
/** Per-student documents (doc id = studentId) that carry parentIds. */
export const PARENT_LINK_DOCS = ['students', 'memory', 'skills', 'streaks'] as const

/** The signed-in person (any sign-in, e.g. anonymous) joins with the invite's role. Never changes an existing member. */
export const acceptInvite = onCall({ enforceAppCheck: APP_CHECK, timeoutSeconds: 60 }, async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.')
  await rateLimit(req, RATE_LIMITS.invite)
  const c = clip(req.data?.code, 20).toUpperCase()
  const db = getFirestore()
  const invRef = db.doc(`invites/${c}`)
  const inv = await invRef.get()
  if (!inv.exists) throw new HttpsError('not-found', 'This invite link is not valid.')
  const d = inv.data() as InviteDoc
  const uid = req.auth.uid
  const claim = { role: req.auth.token.role as string | undefined, academyId: req.auth.token.academyId as string | undefined }

  // Collect every child record that needs the parent's uid (reads first: Firestore transactions read before writing).
  const parentRefs = async (tx: FirebaseFirestore.Transaction, sids: string[]): Promise<FirebaseFirestore.DocumentReference[]> => {
    const refs: FirebaseFirestore.DocumentReference[] = []
    for (const sid of sids) {
      for (const docName of PARENT_LINK_DOCS) {
        const ref = db.doc(`${docName}/${sid}`)
        const snap = await tx.get(ref)
        if (snap.exists && (!snap.get('academyId') || snap.get('academyId') === d.academyId)) refs.push(ref)
      }
      for (const col of PARENT_LINK_COLLECTIONS) {
        const snap = await tx.get(db.collection(col).where('academyId', '==', d.academyId).where('studentId', '==', sid))
        for (const x of snap.docs) refs.push(x.ref)
      }
    }
    return refs
  }

  const result = await db.runTransaction(async (tx) => {
    const invSnap = await tx.get(invRef)
    if (!invSnap.exists) throw new HttpsError('not-found', 'This invite link is not valid.')
    const invDoc = invSnap.data() as InviteDoc
    const userRef = db.doc(`users/${uid}`)
    const userSnap = await tx.get(userRef)
    const existing: ExistingMember | null = userSnap.exists
      ? { role: userSnap.get('role'), academyId: userSnap.get('academyId'), displayName: userSnap.get('displayName'), studentId: userSnap.get('studentId') }
      : null
    const decision = inviteDecision(existing, invDoc, uid, claim)
    if (decision.kind === 'other-academy') throw new HttpsError('failed-precondition', 'This account already belongs to another academy. · 이 계정은 이미 다른 학원에 속해 있어요.')
    if (decision.kind === 'used') throw new HttpsError('already-exists', 'This invite link was already used. On a new phone or browser, ask your academy for a new link (your history is kept). · 이미 사용된 초대 링크예요. 새 휴대폰이나 브라우저라면 학원에 새 링크를 요청해 주세요 (기록은 그대로 남아요).')
    const sids = invDoc.role === 'parent' ? (invDoc.parentOf ?? []) : []
    const links = sids.length ? await parentRefs(tx, sids) : []
    if (decision.kind === 'already-member') {
      // An existing parent with their own parent invite (a repeat, or a new link for a second child): link every child
      // record and spend the link so nobody else can use it. The profile and role are never rewritten.
      if (decision.link) {
        for (const ref of links) tx.update(ref, { parentIds: FieldValue.arrayUnion(uid) })
        if (!(invDoc.acceptedUids ?? []).includes(uid)) tx.update(invRef, { acceptedUids: FieldValue.arrayUnion(uid), acceptedAt: Timestamp.now() })
      }
      return { academyId: decision.academyId, role: decision.role, name: existing?.displayName ?? invDoc.name ?? '', alreadyMember: true as const, studentId: existing?.studentId }
    }
    // New member: create the profile and the role claims from the invite.
    tx.set(userRef, { displayName: invDoc.name, role: invDoc.role, academyId: invDoc.academyId, ...(invDoc.studentId ? { studentId: invDoc.studentId } : {}), joinedWith: c })
    tx.update(invRef, { acceptedUids: FieldValue.arrayUnion(uid), acceptedAt: Timestamp.now() })
    for (const ref of links) tx.update(ref, { parentIds: FieldValue.arrayUnion(uid) })
    tx.set(db.collection('staffLog').doc(), { academyId: invDoc.academyId, at: Timestamp.now(), who: 'owner', what: `${invDoc.name} joined as ${invDoc.role === 'teacher-admin' ? 'a teacher' : invDoc.role}` })
    return { academyId: invDoc.academyId, role: invDoc.role, name: invDoc.name ?? '', alreadyMember: false as const, studentId: invDoc.studentId }
  })

  // Claims always match the stored profile (for an existing member this only repairs missing claims, never changes a role).
  if (!result.alreadyMember) {
    await getAuth().setCustomUserClaims(uid, {
      role: result.role, academyId: result.academyId, ...(result.studentId ? { studentId: result.studentId } : {}),
    })
  } else if (claim.academyId !== result.academyId || claim.role !== result.role) {
    await getAuth().setCustomUserClaims(uid, {
      role: result.role, academyId: result.academyId, ...(result.studentId ? { studentId: result.studentId } : {}),
    })
  }
  return result
})

/**
 * A family lost the device they joined on (new phone, cleared browser): the owner makes a new link for the same person.
 * The new single-use link joins as the same student (same records and history) or the same parent of the same
 * children; the old link is marked replaced, and the old device's login is signed out and disabled, its profile
 * removed and its parent links dropped, so a lost phone can't keep reading a child's records.
 */
export const reissueInvite = onCall({ enforceAppCheck: APP_CHECK, timeoutSeconds: 60 }, async (req) => {
  const who = requireOwner(req)
  await refuseIfDemoLocked(who.academyId)
  const old = clip(req.data?.code, 20).toUpperCase()
  const db = getFirestore()
  const oldRef = db.doc(`invites/${old}`)
  const snap = await oldRef.get()
  if (!snap.exists || snap.get('academyId') !== who.academyId) throw new HttpsError('not-found', 'This invite link is not in your academy.')
  const inv = snap.data() as InviteDoc & { replacedBy?: string }
  if (inv.replacedBy) throw new HttpsError('failed-precondition', 'This link was already replaced. Use the newest link for this person.')
  const oldUids = (inv.acceptedUids ?? []).filter((u) => u !== who.uid)
  const fresh = code()
  const now = Timestamp.now()
  const next: Record<string, unknown> = { academyId: who.academyId, role: inv.role, name: inv.name ?? '', createdAt: now, createdBy: who.uid, acceptedUids: [], replaces: old }
  if (inv.studentId) next.studentId = inv.studentId
  if (inv.parentOf) next.parentOf = inv.parentOf
  // Parent links held by the old login(s): every child record that carries their uid.
  const sids = inv.role === 'parent' ? (inv.parentOf ?? []) : []
  const linkRefs: FirebaseFirestore.DocumentReference[] = []
  for (const sid of sids) {
    for (const d of PARENT_LINK_DOCS) linkRefs.push(db.doc(`${d}/${sid}`))
    for (const col of PARENT_LINK_COLLECTIONS) {
      const s = await db.collection(col).where('academyId', '==', who.academyId).where('studentId', '==', sid).get()
      s.docs.forEach((x) => linkRefs.push(x.ref))
    }
  }
  // Only records that exist are touched (an update never creates a stub record).
  const real = (await Promise.all(linkRefs.map((r) => r.get()))).filter((d) => d.exists).map((d) => d.ref)
  const batch = db.batch()
  batch.set(db.doc(`invites/${fresh}`), next)
  batch.update(oldRef, { replacedBy: fresh, replacedAt: now })
  for (const uid of oldUids) {
    batch.delete(db.doc(`users/${uid}`))
    for (const ref of real) batch.update(ref, { parentIds: FieldValue.arrayRemove(uid) })
  }
  batch.set(db.collection('staffLog').doc(), { academyId: who.academyId, at: now, who: 'owner', what: `Made a new link for ${inv.name ?? 'a member'} (the old device was signed out)` })
  await batch.commit()
  const auth = getAuth()
  for (const uid of oldUids) {
    await auth.updateUser(uid, { disabled: true }).catch(() => undefined)
    await auth.revokeRefreshTokens(uid).catch(() => undefined)
  }
  return { code: fresh, signedOut: oldUids.length }
})
