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

/** A new academy's first currency suggestion from its time zone: won in Korea, US dollars elsewhere (editable). */
export const currencyForTimezone = (tz: string): 'KRW' | 'USD' => (tz === 'Asia/Seoul' ? 'KRW' : 'USD')

/**
 * Who may create an academy: a signed-in email account (never an anonymous invite login) that isn't already a member
 * of an academy. Pure, so the rules can be unit-tested.
 */
export function createAcademyRefusal(auth: { provider?: string; email?: string | null; claimAcademyId?: string }, existingAcademyId?: string | null): string | null {
  if (auth.provider === 'anonymous' || !auth.email) return 'Create your academy with an email and password. · 학원은 이메일과 비밀번호로 만들어 주세요.'
  if (auth.claimAcademyId || existingAcademyId) return 'You already belong to an academy. · 이미 학원에 속해 있어요.'
  return null
}

/** A signed-in person without an academy creates one and becomes its owner. */
export const createAcademy = onCall({ enforceAppCheck: APP_CHECK, timeoutSeconds: 30 }, async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.')
  await rateLimit(req, RATE_LIMITS.signup)
  const uid = req.auth.uid
  const authInfo = { provider: req.auth.token.firebase?.sign_in_provider as string | undefined, email: req.auth.token.email ?? null, claimAcademyId: req.auth.token.academyId as string | undefined }
  const early = createAcademyRefusal(authInfo)
  if (early) throw new HttpsError('failed-precondition', early)
  const name = clip(req.data?.academyName, 80)
  const ownerName = clip(req.data?.ownerName, 60)
  if (name.length < 2 || ownerName.length < 1) throw new HttpsError('invalid-argument', 'Academy name and your name are required.')
  const db = getFirestore()
  const userRef = db.doc(`users/${uid}`)
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'academy'
  const timezone = tzOf(req.data?.timezone)
  const now = Timestamp.now()
  // The profile is read inside the transaction: a double click, two tabs or stale token claims can never make a
  // second academy for the same person. If an earlier attempt already created this person's academy (the claims
  // or the response were lost), the same academy is returned and the claims repaired.
  const result = await db.runTransaction(async (tx) => {
    const me = await tx.get(userRef)
    const existing = me.exists ? (me.get('academyId') as string | undefined) : undefined
    if (existing) {
      if (me.get('role') === 'owner') {
        const ac = await tx.get(db.doc(`academies/${existing}`))
        if (ac.exists && ac.get('ownerUid') === uid) return { academyId: existing, reused: true }
      }
      throw new HttpsError('failed-precondition', createAcademyRefusal({ ...authInfo }, existing) ?? 'You already belong to an academy.')
    }
    const academyId = `${slug}-${randomBytes(3).toString('hex')}`
    tx.set(db.doc(`academies/${academyId}`), {
      name, ownerUid: uid, createdAt: now, demo: false,
      // The time zone comes from the owner's device when they sign up, so "today" and "this week" are their own.
      // The currency is only a first suggestion from it; the owner can change it in Setup > Settings.
      settings: { teacherName: 'Ms. Kim', teacherNameKo: '김 선생님', teacherLook: 'ms-kim', teacherVoice: 'cgSgspJ2msm6clMCkdW9', lessonLength: 'normal', color: '#f97316', timezone, currency: currencyForTimezone(timezone) },
    })
    tx.set(userRef, { displayName: ownerName, email: req.auth!.token.email ?? null, role: 'owner', academyId })
    tx.set(db.collection('staffLog').doc(), { academyId, at: now, who: 'owner', what: `${ownerName} created ${name}` })
    return { academyId, reused: false }
  })
  await getAuth().setCustomUserClaims(uid, { role: 'owner', academyId: result.academyId })
  return { academyId: result.academyId, reused: result.reused }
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
  const people = Array.isArray(req.data?.people) ? (req.data.people as PersonIn[]) : []
  if (!people.length) throw new HttpsError('invalid-argument', 'Add at least one person.')
  // Never silently drop the rest of a long list.
  if (people.length > 200) throw new HttpsError('invalid-argument', 'Add at most 200 people at a time; import the rest separately. · 한 번에 200명까지 추가할 수 있어요. 나머지는 따로 가져오세요.')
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
      // A class was named but doesn't exist (a typo): don't create an unassigned student by accident.
      if (String(p.classId ?? '').trim() && !cls.id) { out.push({ role, name, code: '', error: `No class called "${clip(String(p.classId), 80)}". Add the class first or fix the name.` }); continue }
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
        if (!clip(c, 60)) continue
        if (r.ambiguous) errors.push(`Two students are named "${r.ambiguous}". Add the student ID (for example "${r.ambiguous} (${(studentByName.get(r.ambiguous.toLowerCase()) ?? ['id'])[0]})") instead.`)
        else if (!r.id) errors.push(`No student called "${clip(c, 60)}". Add the student first or fix the name.`)
        else if (!kids.includes(r.id)) kids.push(r.id)
      }
      // Every named child must be found: a parent link is never issued for only some of them.
      if (errors.length) { out.push({ role, name, code: '', error: errors[0] }); continue }
      invite.parentOf = kids
      out.push({ role, name, code: inv })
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
  // A replaced link reveals nothing about the person or academy.
  if (inv.get('replacedBy')) throw new HttpsError('already-exists', REPLACED_MSG)
  const academy = await getFirestore().doc(`academies/${inv.get('academyId')}`).get()
  return { academyName: academy.get('name'), name: inv.get('name'), role: inv.get('role') }
})

export interface ExistingMember { role?: string; academyId?: string; displayName?: string; studentId?: string }
export interface InviteDoc {
  academyId: string; role: string; name?: string; studentId?: string; parentOf?: string[]; acceptedUids?: string[]
  /** The owner made a new link for this person: this one is final (spent for everyone). */
  replacedBy?: string
  /** Logins retired by a device replacement: they may never use the new link. */
  retiredUids?: string[]
}
const REPLACED_MSG = 'This invite link was already replaced. Ask your academy for your newest link. · 이 초대 링크는 이미 새 링크로 바뀌었어요. 학원에 가장 최근 링크를 요청해 주세요.'
const DISABLED_MSG = 'This login was turned off by your academy. Ask your academy for a new link. · 학원에서 이 로그인을 사용 중지했어요. 학원에 새 링크를 요청해 주세요.' 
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
  // A replaced link is final, for the person who used it, an existing member and a new visitor alike; a login retired
  // by that replacement can't use the new link either.
  if (invite.replacedBy || (invite.retiredUids ?? []).includes(uid)) return { kind: 'used' }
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
  // The login itself must still be live: a device the academy replaced (disabled login) can't join or relink with a
  // token it still holds.
  const authUser = await getAuth().getUser(uid).catch(() => null)
  if (!authUser) throw new HttpsError('unauthenticated', 'Sign in first.')
  if (authUser.disabled) throw new HttpsError('permission-denied', DISABLED_MSG)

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
    if (decision.kind === 'used' && invDoc.replacedBy) throw new HttpsError('already-exists', REPLACED_MSG)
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
  // Other custom claims (e.g. an admin flag) are kept; only role, academy and student are set.
  const keep = { ...(authUser.customClaims ?? {}) }
  if (!result.alreadyMember) {
    await getAuth().setCustomUserClaims(uid, {
      ...keep, role: result.role, academyId: result.academyId, ...(result.studentId ? { studentId: result.studentId } : {}),
    })
  } else if (claim.academyId !== result.academyId || claim.role !== result.role) {
    await getAuth().setCustomUserClaims(uid, {
      ...keep, role: result.role, academyId: result.academyId, ...(result.studentId ? { studentId: result.studentId } : {}),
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
  const fresh = code()
  const now = Timestamp.now()
  // One transaction: the old link is re-read (two owners pressing "New link" at once, or a family accepting the old
  // link at that moment, can't both win), exactly one successor is created, and every record the old login(s) could
  // read is unlinked together with it.
  const out = await db.runTransaction(async (tx) => {
    const snap = await tx.get(oldRef)
    if (!snap.exists || snap.get('academyId') !== who.academyId) throw new HttpsError('not-found', 'This invite link is not in your academy.')
    const inv = snap.data() as InviteDoc
    if (inv.replacedBy) throw new HttpsError('failed-precondition', 'This link was already replaced. Use the newest link for this person.')
    const oldUids = (inv.acceptedUids ?? []).filter((u) => u !== who.uid)
    // Never retire a login that is staff of this academy (an owner or teacher who opened the link stays as they are).
    const users = await Promise.all(oldUids.map((u) => tx.get(db.doc(`users/${u}`))))
    const retire = oldUids.filter((_, i) => !['owner', 'teacher-admin'].includes(String(users[i].get('role') ?? '')))
    // A parent who joined through separate links for siblings keeps the whole family on the new link: every child
    // that login was linked to through this academy's parent links (matched by login id, never by name).
    let sids = inv.role === 'parent' ? [...(inv.parentOf ?? [])] : []
    if (inv.role === 'parent' && retire.length) {
      const others = await tx.get(db.collection('invites').where('academyId', '==', who.academyId).where('acceptedUids', 'array-contains-any', retire.slice(0, 30)))
      for (const d of others.docs) if (d.get('role') === 'parent') sids.push(...((d.get('parentOf') as string[] | undefined) ?? []))
      sids = [...new Set(sids)]
    }
    const linkRefs: FirebaseFirestore.DocumentReference[] = []
    for (const sid of sids) {
      for (const d of PARENT_LINK_DOCS) {
        const r = await tx.get(db.doc(`${d}/${sid}`))
        if (r.exists && (!r.get('academyId') || r.get('academyId') === who.academyId)) linkRefs.push(r.ref)
      }
      for (const col of PARENT_LINK_COLLECTIONS) {
        const q = await tx.get(db.collection(col).where('academyId', '==', who.academyId).where('studentId', '==', sid))
        q.docs.forEach((x) => linkRefs.push(x.ref))
      }
    }
    const next: Record<string, unknown> = { academyId: who.academyId, role: inv.role, name: inv.name ?? '', createdAt: now, createdBy: who.uid, acceptedUids: [], replaces: old, retiredUids: [...new Set([...(inv.retiredUids ?? []), ...retire])] }
    if (inv.studentId) next.studentId = inv.studentId
    if (sids.length) next.parentOf = sids
    tx.set(db.doc(`invites/${fresh}`), next)
    tx.update(oldRef, { replacedBy: fresh, replacedAt: now })
    for (const uid of retire) {
      tx.delete(db.doc(`users/${uid}`))
      for (const ref of linkRefs) tx.update(ref, { parentIds: FieldValue.arrayRemove(uid) })
    }
    return { retire, all: next.retiredUids as string[], name: inv.name ?? 'a member' }
  })
  // The old device's login: turned off, signed out everywhere and stripped of its academy claims. Each step is
  // checked; the owner is told honestly if any login could not be turned off (the new link works either way).
  const auth = getAuth()
  let signedOut = 0
  const failed: string[] = []
  // Every login this person's links ever retired is (re)checked, so making a link again retries an earlier failure.
  for (const uid of out.all) {
    try {
      await auth.updateUser(uid, { disabled: true })
      await auth.revokeRefreshTokens(uid)
      await auth.setCustomUserClaims(uid, null)
      signedOut++
    } catch (e) {
      // A login that no longer exists is already gone.
      if ((e as { code?: string }).code === 'auth/user-not-found') signedOut++
      else { console.error('[reissueInvite] could not turn off a replaced login', e); failed.push(uid) }
    }
  }
  await db.collection('staffLog').add({
    academyId: who.academyId, at: Timestamp.now(), who: 'owner',
    what: failed.length
      ? `Made a new link for ${out.name}; ${failed.length} old login(s) could not be turned off yet (make the link again to retry)`
      : out.all.length ? `Made a new link for ${out.name} (the old device was signed out)` : `Made a new link for ${out.name}`,
  })
  return { code: fresh, signedOut: out.retire.length - failed.filter((u) => out.retire.includes(u)).length, failedSignOut: failed.length }
})
