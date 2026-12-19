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
import { connectAuthEmulator, getAuth, signInAnonymously, signInWithEmailAndPassword, type Auth as ClientAuth } from "firebase/auth"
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
/** A device that stays signed in (its token keeps working after the account is disabled, like a lost phone). */
async function deviceOf(email: string) {
  const { a, fns } = client()
  await signInWithEmailAndPassword(a, email, PW)
  return async (fnName: string, data: object) => {
    try {
      return { ok: true as const, data: (await httpsCallable(fns, fnName)(data)).data as Record<string, unknown> }
    } catch (e) {
      const err = e as { code?: string; message?: string }
      return { ok: false as const, code: err.code ?? '', message: err.message ?? '' }
    }
  }
}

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

  // --- Replacement is final: the old device can't come back, siblings stay together, races have one winner ---
  {
    const owner = await mkUser('owner-fin', { role: 'owner', academyId: A })
    await db.doc(`users/${owner.uid}`).set({ displayName: 'Pat Owner', role: 'owner', academyId: A })
    const s1 = `s-sib1-${RUN}`; const s2 = `s-sib2-${RUN}`
    for (const [sid, nm] of [[s1, 'Joon Lee'], [s2, 'Hana Lee']]) {
      await db.doc(`students/${sid}`).set({ academyId: A, studentId: sid, name: nm, firstName: nm.split(' ')[0], level: 'A1', classId: null, parentIds: [], joinedAt: new Date() })
      await db.doc(`memory/${sid}`).set({ academyId: A, studentId: sid, parentIds: [], mistakes: [] })
      await db.collection('lessons').doc(`l-${sid}`).set({ academyId: A, studentId: sid, parentIds: [], minutes: 3 })
    }
    // One parent joined through two links, one per child; a second guardian has their own link for the first child.
    const linkA = code(); const linkB = code(); const linkG = code()
    await db.doc(`invites/${linkA}`).set({ academyId: A, role: 'parent', name: 'Mo Lee', createdAt: new Date(), createdBy: owner.uid, acceptedUids: [], parentOf: [s1] })
    await db.doc(`invites/${linkB}`).set({ academyId: A, role: 'parent', name: 'Mo Lee', createdAt: new Date(), createdBy: owner.uid, acceptedUids: [], parentOf: [s2] })
    await db.doc(`invites/${linkG}`).set({ academyId: A, role: 'parent', name: 'Sam Lee', createdAt: new Date(), createdBy: owner.uid, acceptedUids: [], parentOf: [s1] })
    const mo = await mkUser('mo'); const sam = await mkUser('sam')
    const moPhone = await deviceOf(mo.email)
    await moPhone('acceptInvite', { code: linkA })
    await moPhone('acceptInvite', { code: linkB })
    await callAs(sam.email, 'acceptInvite', { code: linkG })
    const linked = async (p: string, uid: string) => (((await db.doc(p).get()).get('parentIds') ?? []) as string[]).includes(uid)
    check(await linked(`memory/${s1}`, mo.uid) && await linked(`memory/${s2}`, mo.uid), 'sibling setup: one parent login reaches both children')
    // Two owners (or a double click) press "New link" at the same moment: one new link, the other is told.
    const [r1, r2] = await Promise.all([callAs(owner.email, 'reissueInvite', { code: linkA }), callAs(owner.email, 'reissueInvite', { code: linkA })])
    const winners = [r1, r2].filter((r) => r.ok)
    check(winners.length === 1, `two reissues at once make exactly one new link (${winners.length})`)
    const fresh = String(winners[0]?.ok ? winners[0].data.code : '')
    const freshDoc = (await db.doc(`invites/${fresh}`).get()).data() ?? {}
    check(JSON.stringify([...(freshDoc.parentOf ?? [])].sort()) === JSON.stringify([s1, s2].sort()), `the new link keeps the whole family (both children: ${JSON.stringify(freshDoc.parentOf)})`)
    check(!(await linked(`memory/${s2}`, mo.uid)) && !(await linked(`lessons/l-${s2}`, mo.uid)) && !(await linked(`memory/${s1}`, mo.uid)), "the lost phone no longer reaches either child's records (sibling's too)")
    check(await linked(`memory/${s1}`, sam.uid), 'the other guardian keeps their own access')
    // The lost phone still holds a token: it can't reuse its old links or take the new one.
    const back = await moPhone('acceptInvite', { code: linkA })
    // Refused by the turned-off login check (first) or, failing that, by the replaced link itself.
    check(!back.ok && (back.code.includes('permission-denied') || (back.code.includes('already-exists') && /replaced/i.test(back.message))), `the old device reopening its replaced link is refused (${back.ok ? 'accepted!' : back.message.slice(0, 50)})`)
    const steal = await moPhone('acceptInvite', { code: fresh })
    check(!steal.ok && steal.code.includes('permission-denied'), `the old device can't use the new link (${steal.ok ? 'accepted!' : steal.code})`)
    check(!(await linked(`memory/${s1}`, mo.uid)) && !(await linked(`memory/${s2}`, mo.uid)), 'and is not relinked to any child')
    const sibling = await moPhone('acceptInvite', { code: linkB })
    check(!sibling.ok, `the old device can't relink through the sibling's link either (${sibling.ok ? 'accepted!' : sibling.code})`)
    const info = await callAs(sam.email, 'inviteInfo', { code: linkA })
    check(!info.ok && info.code.includes('already-exists') && !/Mo Lee/.test(info.message), 'a replaced link reveals nothing and says it was replaced')
    // The new phone joins once and gets both children back.
    const moNew = await mkUser('monew')
    const join = await callAs(moNew.email, 'acceptInvite', { code: fresh })
    check(join.ok && await linked(`memory/${s1}`, moNew.uid) && await linked(`memory/${s2}`, moNew.uid), 'the new device reaches both children again')
    // Retries are harmless: making a link again from the newest link works and keeps the family.
    const retry = await callAs(owner.email, 'reissueInvite', { code: fresh })
    const retryDoc = retry.ok ? (await db.doc(`invites/${String(retry.data.code)}`).get()).data() ?? {} : {}
    check(retry.ok && (retryDoc.parentOf ?? []).length === 2 && (retryDoc.retiredUids ?? []).includes(mo.uid), 'reissuing the newest link again keeps both children and every retired login')
    for (const sid of [s1, s2]) { await db.doc(`memory/${sid}`).delete(); await db.doc(`students/${sid}`).delete(); await db.doc(`lessons/l-${sid}`).delete() }
  }

  // --- A disabled login can't join; a typo'd class or child is refused, not guessed ---
  {
    const owner = await mkUser('owner-val', { role: 'owner', academyId: A })
    await db.doc(`users/${owner.uid}`).set({ displayName: 'Pat Owner', role: 'owner', academyId: A })
    const off = await mkUser('off')
    const offPhone = await deviceOf(off.email)
    await auth.updateUser(off.uid, { disabled: true })
    const inv = code()
    await db.doc(`invites/${inv}`).set({ academyId: A, role: 'teacher-admin', name: 'T', createdAt: new Date(), createdBy: owner.uid, acceptedUids: [] })
    const r = await offPhone('acceptInvite', { code: inv })
    check(!r.ok && r.code.includes('permission-denied'), `a disabled login is refused (${r.ok ? 'accepted!' : r.code})`)
    const typo = await callAs(owner.email, 'addPeople', { people: [{ role: 'student', name: 'Typo Kid', classId: 'Starfsh' }, { role: 'parent', name: 'Half Parent', children: ['Ruby Re', 'Nobody Here'] }] })
    const ps = (typo.ok ? (typo.data.people as { name: string; code?: string; error?: string }[]) : [])
    check(typo.ok && ps.every((p) => !p.code && p.error), `an unknown class or child is refused with a reason (${ps.map((p) => p.error?.slice(0, 30)).join(' | ')})`)
    const many = await callAs(owner.email, 'addPeople', { people: Array.from({ length: 201 }, (_, i) => ({ role: 'teacher', name: `T${i}` })) })
    check(!many.ok && many.code.includes('invalid-argument'), '201 people at once are refused, not silently cut to 200')
  }

  // --- Academy creation: never two for one person, never for an invite login ---
  {
    const founder = await mkUser('founder')
    const [c1, c2] = await Promise.all([
      callAs(founder.email, 'createAcademy', { academyName: `Twin Academy ${RUN}`, ownerName: 'Fay', timezone: 'America/Boise' }),
      callAs(founder.email, 'createAcademy', { academyName: `Twin Academy ${RUN}`, ownerName: 'Fay', timezone: 'America/Boise' }),
    ])
    const mine = await db.collection('academies').where('ownerUid', '==', founder.uid).get()
    check(mine.size === 1, `two simultaneous creates make one academy (${mine.size}; ${[c1, c2].map((c) => (c.ok ? 'ok' : c.code)).join(', ')})`)
    const ac = mine.docs[0]
    check(ac?.get('settings.currency') === 'USD', `a US academy starts in US dollars (${ac?.get('settings.currency')})`)
    // The claims were lost after the academy was written: retrying returns the same academy and repairs them.
    await auth.setCustomUserClaims(founder.uid, null)
    const again = await callAs(founder.email, 'createAcademy', { academyName: 'Another', ownerName: 'Fay', timezone: 'America/Boise' })
    const after = await db.collection('academies').where('ownerUid', '==', founder.uid).get()
    check(again.ok && again.data.academyId === ac?.id && after.size === 1 && (await auth.getUser(founder.uid)).customClaims?.academyId === ac?.id, 'a retry after lost claims returns the same academy and repairs the claims')
    const { a: anonApp, fns: anonFns } = client()
    await signInAnonymously(anonApp)
    const anon = await httpsCallable(anonFns, 'createAcademy')({ academyName: 'Anon Academy', ownerName: 'X', timezone: 'Asia/Seoul' }).then(() => ({ ok: true, code: '' }), (e: { code?: string }) => ({ ok: false, code: e.code ?? '' }))
    check(!anon.ok && anon.code.includes('failed-precondition'), `an anonymous invite login can't create an academy (${anon.code || 'created!'})`)
    for (const d of after.docs) {
      for (const c of ['staffLog', 'users']) for (const x of (await db.collection(c).where('academyId', '==', d.id).get()).docs) await x.ref.delete()
      await d.ref.delete()
    }
  }
} finally {
  await cleanup()
  await deleteApp(getApp()).catch(() => undefined)
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll account checks passed')
process.exit(failed ? 1 : 0)
