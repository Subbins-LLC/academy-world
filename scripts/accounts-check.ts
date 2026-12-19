// Accounts and invitations regression check (local emulators only):
//  - an existing owner opening an invite for their own academy keeps their role, profile and claims
//  - a parent invitation grants skills and streaks as well as lessons, reports, memory and invoices
//  - repeat acceptance is idempotent; a spent link is refused; another academy is refused; concurrent acceptance
//    lets exactly one person in
//  - duplicate student and class names are refused, not guessed
//  - a lost device: the owner's new link rejoins the same student / parent and signs the old device out
// Needs: npm run emulators (functions built). Run: npm run check:accounts
import { initializeApp as adminInit, deleteApp, getApp } from 'firebase-admin/app'
import { getAuth as adminAuth, type Auth } from 'firebase-admin/auth'
import { getFirestore as adminFirestore, type Firestore } from 'firebase-admin/firestore'
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword, type Auth as ClientAuth } from 'firebase/auth'
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions'

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080'
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099'
const RUN = Date.now().toString(36)
const A = `acct-${RUN}`
const B = `acct-other-${RUN}`
const PW = 'test-password-1'

let failed = 0
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
  if (!ok) failed++
}

adminInit({ projectId: 'demo-academy-world' })
const db: Firestore = adminFirestore()
const auth: Auth = adminAuth()

function client() {
  const app = initializeApp({ apiKey: 'demo-key', projectId: 'demo-academy-world', appId: `acct-${RUN}-${Math.random()}` }, `c-${Math.random()}`)
  const a: ClientAuth = getAuth(app)
  connectAuthEmulator(a, 'http://127.0.0.1:9099', { disableWarnings: true })
  const fns = getFunctions(app, 'us-central1')
  connectFunctionsEmulator(fns, '127.0.0.1', 5001)
  return { a, fns }
}

const madeUsers: string[] = []
async function mkUser(tag: string, claims?: Record<string, string>) {
  const email = `${tag}-${RUN}@example.test`
  const u = await auth.createUser({ email, password: PW })
  madeUsers.push(u.uid)
  if (claims) await auth.setCustomUserClaims(u.uid, claims)
  return { uid: u.uid, email }
}
async function callAs(email: string, fnName: string, data: object) {
  const { a, fns } = client()
  await signInWithEmailAndPassword(a, email, PW)
  const fn = httpsCallable(fns, fnName)
  try {
    const r = await fn(data)
    return { ok: true as const, data: r.data as Record<string, unknown> }
  } catch (e) {
    const err = e as { code?: string; message?: string }
    return { ok: false as const, code: err.code ?? '', message: err.message ?? '' }
  }
}
const code = () => `T${Math.random().toString(36).slice(2, 12).toUpperCase()}`

async function seedAcademy(id: string, name: string, extra: Record<string, unknown> = {}) {
  await db.doc(`academies/${id}`).set({ name, demo: false, ownerUid: 'x', createdAt: new Date(), settings: { teacherName: 'Ms. Kim', timezone: 'Asia/Seoul' }, ...extra })
}

async function cleanup() {
  for (const id of [A, B]) {
    for (const c of ['users', 'students', 'memory', 'lessons', 'reports', 'invoices', 'skills', 'streaks', 'invites', 'classes', 'schedule', 'staffLog']) {
      const snap = await db.collection(c).where('academyId', '==', id).get()
      for (const d of snap.docs) await d.ref.delete()
    }
    await db.doc(`academies/${id}`).delete().catch(() => undefined)
  }
  for (const uid of madeUsers) await auth.deleteUser(uid).catch(() => undefined)
}

try {
  await seedAcademy(A, 'Check Academy')
  await seedAcademy(B, 'Other Academy')
  await db.collection('classes').add({ academyId: A, name: 'Starfish', level: 'A1', days: [1], time: '16:00' })

  // --- Owner opening an invitation for their own academy keeps everything ---
  {
    const owner = await mkUser('owner', { role: 'owner', academyId: A })
    await db.doc(`users/${owner.uid}`).set({ displayName: 'Pat Owner', role: 'owner', academyId: A })
    const sid = `stu-${RUN}`
    await db.doc(`students/${sid}`).set({ academyId: A, studentId: sid, name: 'Mina Park', firstName: 'Mina', level: 'A2', classId: null, parentIds: [], joinedAt: new Date() })
    const inv = code()
    await db.doc(`invites/${inv}`).set({ academyId: A, role: 'parent', name: 'Mina Parent', createdAt: new Date(), createdBy: owner.uid, acceptedUids: [], parentOf: [sid] })
    const r = await callAs(owner.email, 'acceptInvite', { code: inv })
    const user = (await db.doc(`users/${owner.uid}`).get()).data()!
    const claims = (await auth.getUser(owner.uid)).customClaims ?? {}
    const parentIds = ((await db.doc(`students/${sid}`).get()).get('parentIds') ?? []) as string[]
    check(r.ok && (r.data as { alreadyMember?: boolean }).alreadyMember === true && (r.data as { role?: string }).role === 'owner', `owner opening own-academy invite stays owner (${JSON.stringify(r.ok ? r.data : r.message).slice(0, 90)})`)
    check(user.role === 'owner' && user.displayName === 'Pat Owner' && claims.role === 'owner' && claims.academyId === A, 'owner profile and role claims are untouched')
    check(!parentIds.includes(owner.uid), 'owner is not added to the student record as a parent')
  }

  // --- Parent acceptance grants skills, streaks, lessons, reports, memory and invoices ---
  {
    const sid = `stu-${RUN}`
    await db.doc(`memory/${sid}`).set({ academyId: A, studentId: sid, parentIds: [], mistakes: [] })
    await db.doc(`skills/${sid}`).set({ academyId: A, studentId: sid, parentIds: [], items: [] })
    await db.doc(`streaks/${sid}`).set({ academyId: A, studentId: sid, parentIds: [], current: 0 })
    await db.collection('lessons').doc(`l-${RUN}`).set({ academyId: A, studentId: sid, parentIds: [], minutes: 3 })
    await db.collection('reports').doc(`r-${RUN}`).set({ academyId: A, studentId: sid, parentIds: [] })
    await db.collection('invoices').doc(`i-${RUN}`).set({ academyId: A, studentId: sid, parentIds: [] })
    const parent = await mkUser('parent')
    const inv = code()
    await db.doc(`invites/${inv}`).set({ academyId: A, role: 'parent', name: 'Mina Parent', createdAt: new Date(), createdBy: 'x', acceptedUids: [], parentOf: [sid] })
    const r = await callAs(parent.email, 'acceptInvite', { code: inv })
    const has = async (p: string) => (((await db.doc(p).get()).get('parentIds') ?? []) as string[]).includes(parent.uid)
    const all = await Promise.all([has(`students/${sid}`), has(`memory/${sid}`), has(`skills/${sid}`), has(`streaks/${sid}`), has(`lessons/l-${RUN}`), has(`reports/r-${RUN}`), has(`invoices/i-${RUN}`)])
    check(r.ok && r.data.role === 'parent' && all.every(Boolean), `parent invitation links students, memory, skills, streaks, lessons, reports and invoices (${all.join(',')})`)
    const claims = (await auth.getUser(parent.uid)).customClaims ?? {}
    check(claims.role === 'parent' && claims.academyId === A, 'parent gets parent role claims')

    // Repeat acceptance is idempotent.
    const again = await callAs(parent.email, 'acceptInvite', { code: inv })
    check(again.ok && again.data.alreadyMember === true && again.data.role === 'parent', 'repeat acceptance keeps the parent role (idempotent)')

    // Another person cannot use the spent link.
    const stranger = await mkUser('stranger')
    const used = await callAs(stranger.email, 'acceptInvite', { code: inv })
    check(!used.ok && used.code.includes('already-exists'), `a spent invite link is refused for someone else (${used.ok ? 'accepted!' : used.message.slice(0, 60)})`)
  }

  // --- Account from another academy is refused ---
  {
    const other = await mkUser('other', { role: 'owner', academyId: B })
    await db.doc(`users/${other.uid}`).set({ displayName: 'Other Owner', role: 'owner', academyId: B })
    const inv = code()
    await db.doc(`invites/${inv}`).set({ academyId: A, role: 'student', name: 'New Kid', createdAt: new Date(), createdBy: 'x', acceptedUids: [], studentId: 's-new' })
    const r = await callAs(other.email, 'acceptInvite', { code: inv })
    check(!r.ok && r.code.includes('failed-precondition'), 'an account in another academy is refused')
    const doc = (await db.doc(`users/${other.uid}`).get()).data()!
    check(doc.role === 'owner' && doc.academyId === B, 'the other academy account is unchanged')
  }

  // --- Concurrent acceptance: exactly one person gets in ---
  {
    const inv = code()
    await db.doc(`invites/${inv}`).set({ academyId: A, role: 'teacher-admin', name: 'New Teacher', createdAt: new Date(), createdBy: 'x', acceptedUids: [] })
    const [u1, u2] = await Promise.all([mkUser('race1'), mkUser('race2')])
    const [r1, r2] = await Promise.all([callAs(u1.email, 'acceptInvite', { code: inv }), callAs(u2.email, 'acceptInvite', { code: inv })])
    const wins = [r1, r2].filter((r) => r.ok).length
    const accepted = ((await db.doc(`invites/${inv}`).get()).get('acceptedUids') ?? []) as string[]
    check(wins === 1 && accepted.length === 1, `concurrent acceptance lets exactly one person in (wins ${wins}, accepted ${accepted.length})`)
  }

  // --- Duplicate names are refused, not guessed ---
  {
    const owner = await mkUser('owner2', { role: 'owner', academyId: A })
    await db.doc(`users/${owner.uid}`).set({ displayName: 'Pat Owner', role: 'owner', academyId: A })
    await db.collection('students').doc(`dup1-${RUN}`).set({ academyId: A, studentId: `dup1-${RUN}`, name: 'Min Kim', firstName: 'Min', level: 'A1', classId: null, parentIds: [], joinedAt: new Date() })
    await db.collection('students').doc(`dup2-${RUN}`).set({ academyId: A, studentId: `dup2-${RUN}`, name: 'Min Kim', firstName: 'Min', level: 'A1', classId: null, parentIds: [], joinedAt: new Date() })
    const r = await callAs(owner.email, 'addPeople', { people: [{ role: 'parent', name: 'Ambiguous Parent', children: ['Min Kim'] }] })
    const p = (r.ok ? (r.data.people as { code?: string; error?: string }[]) : [])[0]
    check(r.ok && !p?.code && /Two students are named/.test(p?.error ?? ''), `a parent linked to an ambiguous name is refused with a clear message (${p?.error?.slice(0, 60)})`)
    const r2 = await callAs(owner.email, 'addPeople', { people: [{ role: 'parent', name: 'Clear Parent', children: [`Min Kim (dup2-${RUN})`] }] })
    const p2 = (r2.ok ? (r2.data.people as { code?: string; error?: string }[]) : [])[0]
    const invDoc = p2?.code ? (await db.doc(`invites/${p2.code}`).get()).data() : null
    check(Boolean(p2?.code) && JSON.stringify(invDoc?.parentOf) === JSON.stringify([`dup2-${RUN}`]), 'the same parent with the student ID is linked to the right child')
  }

  // --- The shared live demo lock refuses adding people ---
  {
    const owner = await mkUser('locked', { role: 'owner', academyId: A })
    await db.doc(`users/${owner.uid}`).set({ displayName: 'Pat Owner', role: 'owner', academyId: A })
    await db.doc(`academies/${A}`).set({ demoLocked: true }, { merge: true })
    const r = await callAs(owner.email, 'addPeople', { people: [{ role: 'teacher', name: 'Blocked Teacher' }] })
    check(!r.ok && /shared demo/i.test(r.message), 'the shared demo lock refuses adding people')
    await db.doc(`academies/${A}`).set({ demoLocked: false }, { merge: true })
  }

  // --- Lost device: the owner makes a new link; the same student / parent joins again, the old device is out ---
  {
    const owner = await mkUser('owner-re', { role: 'owner', academyId: A })
    await db.doc(`users/${owner.uid}`).set({ displayName: 'Pat Owner', role: 'owner', academyId: A })
    const sid = `s-re-${RUN}`
    await db.doc(`students/${sid}`).set({ academyId: A, studentId: sid, name: 'Ruby Re', firstName: 'Ruby', level: 'A1', classId: null, parentIds: [], joinedAt: new Date() })
    await db.doc(`memory/${sid}`).set({ academyId: A, studentId: sid, parentIds: [], mistakes: ['goed'] })
    // The student and a parent joined on their old phones.
    const stInv = code(); const paInv = code()
    await db.doc(`invites/${stInv}`).set({ academyId: A, role: 'student', name: 'Ruby Re', createdAt: new Date(), createdBy: owner.uid, acceptedUids: [], studentId: sid })
    await db.doc(`invites/${paInv}`).set({ academyId: A, role: 'parent', name: 'Ruby Parent', createdAt: new Date(), createdBy: owner.uid, acceptedUids: [], parentOf: [sid] })
    const oldKid = await mkUser('oldkid'); const oldParent = await mkUser('oldparent')
    await callAs(oldKid.email, 'acceptInvite', { code: stInv })
    await callAs(oldParent.email, 'acceptInvite', { code: paInv })
    check(((await db.doc(`memory/${sid}`).get()).get('parentIds') ?? []).includes(oldParent.uid), 'lost-device setup: the old parent login was linked')
    // The phones are lost: the owner makes new links.
    const rs = await callAs(owner.email, 'reissueInvite', { code: stInv })
    const rp = await callAs(owner.email, 'reissueInvite', { code: paInv })
    check(rs.ok && rp.ok && typeof rs.data.code === 'string' && rs.data.code !== stInv, `owner makes new links (${rs.ok ? rs.data.code : rs.message})`)
    check((await auth.getUser(oldKid.uid)).disabled === true && (await auth.getUser(oldParent.uid)).disabled === true && !(await db.doc(`users/${oldKid.uid}`).get()).exists, 'the old devices are signed out and disabled')
    check(!((await db.doc(`memory/${sid}`).get()).get('parentIds') ?? []).includes(oldParent.uid), "the old parent login no longer reaches the child's records")
    check(((await db.doc(`invites/${stInv}`).get()).get('replacedBy')) === (rs.ok ? rs.data.code : 'x'), 'the old link is marked replaced')
    // New phones: the same student and the same parent join again.
    const newKid = await mkUser('newkid'); const newParent = await mkUser('newparent')
    const js = await callAs(newKid.email, 'acceptInvite', { code: String(rs.ok ? rs.data.code : '') })
    const jp = await callAs(newParent.email, 'acceptInvite', { code: String(rp.ok ? rp.data.code : '') })
    check(js.ok && (await auth.getUser(newKid.uid)).customClaims?.studentId === sid, 'the new link joins as the same student (same records and history)')
    check(jp.ok && ((await db.doc(`memory/${sid}`).get()).get('parentIds') ?? []).includes(newParent.uid), "the new parent link reaches the same child's records")
    const again = await callAs(owner.email, 'reissueInvite', { code: stInv })
    check(!again.ok, 'a replaced link cannot be replaced twice (use the newest one)')
    await db.doc(`memory/${sid}`).delete(); await db.doc(`students/${sid}`).delete()
  }
} finally {
  await cleanup()
  await deleteApp(getApp()).catch(() => undefined)
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll account checks passed')
process.exit(failed ? 1 : 0)
