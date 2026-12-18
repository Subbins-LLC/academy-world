// Abuse protection done check (no browser). Needs the emulators + seed.
//   A. No callable can be called without a signed-in user (inviteInfo is public by design: it only names an invite).
//   B. Rate limit, end to end: the 11th ping in 10 minutes from one user is refused with the friendly EN/KO message.
//   C. Daily demo spend cap: past today's budget, a lesson still gets its reply but no paid voice, and the server
//      returns the demoVoiceOff notice (the lesson board shows it and the browser voice speaks).
// Run: npm run check:abuse
import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { kstDateId } from '../functions/src/kst'
import { RATE_LIMITS, RATE_MESSAGE } from '../functions/src/rateLimit'

const PROJECT = 'demo-academy-world'
const BASE = `http://127.0.0.1:5001/${PROJECT}/us-central1`
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key'
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080'
initializeApp({ projectId: PROJECT })
const db = getFirestore()

let failed = 0
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
  if (!ok) failed++
}

async function idToken(email: string): Promise<string> {
  const r = await fetch(AUTH, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'academy-world-demo', returnSecureToken: true }) })
  const j = (await r.json()) as { idToken?: string }
  if (!j.idToken) throw new Error(`no token for ${email}`)
  return j.idToken
}

async function call(name: string, data: object, token?: string, headers: Record<string, string> = {}): Promise<{ status: number; body: string }> {
  const r = await fetch(`${BASE}/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, body: JSON.stringify({ data }) })
  return { status: r.status, body: await r.text() }
}

// ---- A. Every callable needs a signed-in user ----
const PRIVATE = ['acceptInvite', 'addPeople', 'billingRun', 'createAcademy', 'deleteAcademy', 'deleteStudent', 'draftUnit', 'exportStudent', 'finishLesson', 'frontDesk', 'groupEnd', 'groupJoin', 'groupLeave', 'groupTurn', 'ping', 'saySlower', 'teacherTurn', 'writeReports']
for (const name of PRIVATE) {
  const r = await call(name, {})
  const unauth = r.status === 401 || /UNAUTHENTICATED|unauthenticated/.test(r.body)
  check(unauth, `${name}: refused without a signed-in user (${r.status})`)
}
{
  // inviteInfo is the one public callable: it only says which academy an invite code belongs to.
  const r = await call('inviteInfo', { code: 'NOPE000000' })
  check(r.status !== 401 && /not valid/i.test(r.body), `inviteInfo: public by design, answers an unknown code plainly (${r.status})`)
}

// ---- B. Rate limit end to end (ping: ${RATE_LIMITS} per 10 minutes) ----
// The seeded academy is the shared demo academy (academies/sunshine.demo === true), whose logins are public and
// shared by every visitor, so it is limited per IP only (the generous IP limit, not the per-user one).
{
  const token = await idToken('demo-teacher@sunshine.demo')
  const max = RATE_LIMITS.ping.ipMax ?? RATE_LIMITS.ping.max * 2
  // Start from zero: clear every ping counter (this user's and this machine's IP) so the check never depends on
  // what ran before it in the same 10-minute window.
  const old = await db.collection('rateLimits').where('bucket', '==', 'ping').get()
  await Promise.all(old.docs.map((d) => d.ref.delete()))
  let okCount = 0
  let refused = ''
  // Cloud Functions always carries the caller's IP in X-Forwarded-For; the local emulator does not add it, so the
  // check sends one itself (as the proxy would) to exercise the per-IP counter.
  const ipHeader = { 'X-Forwarded-For': '203.0.113.9' }
  for (let i = 0; i < max + 2; i++) {
    const r = await call('ping', {}, token, ipHeader)
    if (r.status === 200 && r.body.includes('"ok":true')) okCount++
    else { refused = r.body; break }
  }
  check(okCount === max, `rate limit: ${okCount} of ${max} ping calls allowed in 10 minutes (shared demo: per IP)`)
  check(/RESOURCE_EXHAUSTED|resource-exhausted/.test(refused), 'rate limit: the next call is refused (resource-exhausted)')
  check(refused.includes(RATE_MESSAGE) && /[가-힯]/.test(refused) && /[A-Za-z]/.test(refused), 'rate limit: the refusal is the friendly EN/KO message')
  // A non-demo academy (a paying or pilot academy) keeps the per-user limit. Check the pure rule used for it.
  const realKeys = await import('../functions/src/rateLimit').then((m) => m.rateKeysFor(m.RATE_LIMITS.ping, 'u1', '203.0.113.1', false))
  check(realKeys.length === 2 && realKeys[0].max === RATE_LIMITS.ping.max, `rate limit: a real academy still gets its own per-user limit (${RATE_LIMITS.ping.max} per 10 min)`)
}

// ---- C. Daily demo spend cap: reply without paid voice + notice ----
{
  const id = kstDateId(Date.now())
  // Far above any cap (the emulator's own cap is raised in functions/.env.local so local checks never hit it).
  await db.doc(`demoSpend/${id}`).set({ usd: 1e9, calls: 1 })
  try {
    const token = await idToken('demo-student@sunshine.demo')
    const r = await call('teacherTurn', { start: true, voice: true, lessonType: 'unit' }, token)
    const body = r.body
    check(r.status === 200 && /"notice":"demoVoiceOff"/.test(body), 'demo cap: past today’s budget the lesson replies with the demoVoiceOff notice')
    check(!/"sayChunk"|"audio":"[A-Za-z0-9+/]{40}/.test(body), 'demo cap: no paid voice audio is generated or sent')
    check(/"say":"[^"]{10,}/.test(body), 'demo cap: the teacher still answers in text (the browser voice reads it)')
  } finally {
    await db.doc(`demoSpend/${id}`).delete()
  }
  // Under the cap again: a normal turn has voice again (no notice). Local runs use Chirp 3 HD, not ElevenLabs.
  const token = await idToken('demo-student@sunshine.demo')
  const r = await call('teacherTurn', { start: true, voice: true, lessonType: 'unit' }, token)
  check(r.status === 200 && !/"notice":"demoVoiceOff"/.test(r.body), 'demo cap: under the budget the teacher speaks with the paid voice again')
}

console.log(failed ? `\n${failed} check(s) failed` : '\nAll abuse-protection checks passed')
process.exit(failed ? 1 : 0)
