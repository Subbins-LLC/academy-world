// Group class (SPEC Phase 15): up to 6 students share the classroom live. The class's AI teacher runs turn-taking,
// pair practice and a shared participation score; memory stays per student (each student's own turns are saved).
import { APP_CHECK } from './guard.js'
import { rateLimit, RATE_LIMITS } from './rateLimit.js'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https'
import { chat, LLM_SECRETS, type ChatMessage } from './llm.js'
import { loadUnit, logSafety, loadAcademy, loadStudent } from './teacher.js'
import { teacherFor, teacherNameFor } from './teachers.js'
import { checkInput, SAFE_REDIRECT, SELF_HARM_REPLY, VIOLENCE_REPLY, teacherSentenceUnsafe } from './safety.js'
import { dateId } from './kst.js'
import { academyTz, checkCap, demoVoiceAllowed, estimateTokens, meter } from './usage.js'
import { updateSkills } from './skills.js'
import { levelBlock, toLevel } from './levels.js'
import { synthesize, teacherElevenVoice, VOICE_SECRETS } from './voice.js'

const MAX_STUDENTS = 6
const STALE_AFTER_MS = 6 * 3600_000

export interface GroupParticipant { uid: string; studentId: string; name: string; joinedAt: Timestamp }

function student(req: CallableRequest) {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.')
  const t = req.auth.token
  if (t.role !== 'student' || !t.studentId) throw new HttpsError('permission-denied', 'Only students join the group class.')
  return { uid: req.auth.uid, studentId: t.studentId as string, academyId: t.academyId as string }
}

const baseSessionId = (classId: string, tz: string) => `${classId}-${dateId(Date.now(), tz)}`

/** A session id from the browser: one path segment, or nothing (closing before joining finished). */
const cleanId = (v: unknown) => {
  const id = String(v ?? '').trim()
  return /^[A-Za-z0-9_-]{1,120}$/.test(id) ? id : ''
}

const activeParticipants = (parts: GroupParticipant[], nowMs: number) =>
  parts.filter((p) => {
    const at = p.joinedAt?.toMillis?.() ?? 0
    return !at || nowMs - at < STALE_AFTER_MS
  })

/** Join (or create) today's active group session for the student's class. An ended session is never reused. */
export const groupJoin = onCall({ enforceAppCheck: APP_CHECK, timeoutSeconds: 30 }, async (req) => {
  const who = student(req)
  const db = getFirestore()
  const s = await loadStudent(who.studentId)
  const classId = String((await db.doc(`students/${who.studentId}`).get()).get('classId') ?? '')
  if (!classId) throw new HttpsError('failed-precondition', 'Your class is not set yet.')
  const base = baseSessionId(classId, await academyTz(who.academyId))
  const sessionId = await db.runTransaction(async (tx) => {
    // Find today's active session; if the day's earlier session has ended, start a fresh one (never reuse old turns).
    let ref = db.doc(`groupSessions/${base}`)
    let cur = await tx.get(ref)
    for (let n = 2; cur.exists && cur.get('active') === false && n <= 20; n++) {
      ref = db.doc(`groupSessions/${base}-${n}`)
      cur = await tx.get(ref)
    }
    if (cur.exists && cur.get('active') === false) throw new HttpsError('resource-exhausted', 'Too many group classes today. Try again tomorrow.')
    const now = Timestamp.now()
    const parts = activeParticipants((cur.get('participants') ?? []) as GroupParticipant[], now.toMillis())
    const others = parts.filter((p) => p.uid !== who.uid)
    if (others.length >= MAX_STUDENTS) throw new HttpsError('resource-exhausted', 'The group class is full (6 students).')
    const me: GroupParticipant = { uid: who.uid, studentId: who.studentId, name: s.firstName, joinedAt: now }
    const next = [...others, me]
    // Turn order: everyone currently in the class, once each (a re-join must not add a second entry).
    const prevOrder = (cur.get('order') ?? []) as string[]
    const order = [...new Set([...prevOrder.filter((u) => next.some((p) => p.uid === u) && u !== who.uid), who.uid])]
    const prevTurn = cur.get('turnUid') as string | null | undefined
    const turnUid = prevTurn && next.some((p) => p.uid === prevTurn) ? prevTurn : (order[0] ?? who.uid)
    tx.set(ref, {
      academyId: who.academyId, classId, active: true,
      participants: next, order, turnUid,
      participation: cur.get('participation') ?? {},
      ...(cur.exists ? {} : { startedAt: now, startedBy: who.uid, unit: null, exchanges: 0 }),
    }, { merge: true })
    return ref.id
  })
  return { sessionId }
})

export const groupLeave = onCall({ enforceAppCheck: APP_CHECK, timeoutSeconds: 20 }, async (req) => {
  const who = student(req)
  await rateLimit(req, RATE_LIMITS.groupEnd)
  const id = cleanId(req.data?.sessionId)
  if (!id) return { ok: true } // left before joining finished: nothing to leave
  const ref = getFirestore().doc(`groupSessions/${id}`)
  await getFirestore().runTransaction(async (tx) => {
    const cur = await tx.get(ref)
    if (!cur.exists) return
    if (cur.get('academyId') !== who.academyId) return
    const parts = ((cur.get('participants') ?? []) as GroupParticipant[]).filter((p) => p.uid !== who.uid)
    const order = ((cur.get('order') ?? []) as string[]).filter((u) => parts.some((p) => p.uid === u))
    const prevTurn = cur.get('turnUid') as string | null
    const turnUid = prevTurn === who.uid ? order[0] ?? parts[0]?.uid ?? null : prevTurn && parts.some((p) => p.uid === prevTurn) ? prevTurn : order[0] ?? parts[0]?.uid ?? null
    // Nobody left: the session is over, so it can never be joined again by accident.
    if (parts.length === 0) tx.set(ref, { participants: [], order: [], turnUid: null, active: false, endedAt: Timestamp.now() }, { merge: true })
    else tx.set(ref, { participants: parts, order, turnUid }, { merge: true })
  })
  return { ok: true }
})

interface GroupInput { sessionId?: string; text?: string; start?: boolean }

/**
 * One exchange in the group class. Only the student whose turn it is may speak; the class's AI teacher replies to
 * them, says who is next, and the turn and participation count move on — all checked in one transaction so two
 * students can never speak at once and an ended session can never be continued.
 */
export const groupTurn = onCall({ enforceAppCheck: APP_CHECK, secrets: [...LLM_SECRETS, ...VOICE_SECRETS], timeoutSeconds: 60 }, async (req) => {
  const t0 = Date.now()
  const who = student(req)
  await rateLimit(req, RATE_LIMITS.groupTurn)
  const data = (req.data ?? {}) as GroupInput
  const db = getFirestore()
  const sid = cleanId(data.sessionId)
  if (!sid) throw new HttpsError('invalid-argument', 'Join the group class first.')
  const ref = db.doc(`groupSessions/${sid}`)
  const sess = await ref.get()
  if (!sess.exists || sess.get('active') === false) throw new HttpsError('not-found', 'This group class is over.')
  if (sess.get('academyId') !== who.academyId) throw new HttpsError('permission-denied', 'Wrong academy.')
  const parts = (sess.get('participants') ?? []) as GroupParticipant[]
  const me = parts.find((p) => p.uid === who.uid)
  if (!me) throw new HttpsError('failed-precondition', 'Join the group class first.')
  if (!data.start && sess.get('turnUid') !== who.uid) throw new HttpsError('failed-precondition', 'Wait for your turn.')

  const raw = String(data.text ?? '').slice(0, 300).trim()
  if (!data.start && !raw) throw new HttpsError('invalid-argument', 'text is required')
  const safety = raw ? checkInput(raw) : null
  if (safety?.kind) void logSafety(who.academyId, who.studentId, safety.kind, raw, 'group class: ' + (safety.verdict === 'ok' ? 'removed before the AI saw it' : 'caring reply'))
  await checkCap(who.academyId)

  const ctx = await loadStudent(who.studentId)
  const academy = await loadAcademy(who.academyId)
  const order = (sess.get('order') ?? parts.map((p) => p.uid)) as string[]
  const myIdx = order.indexOf(who.uid)
  const nextUid = order.length > 1 ? order[(myIdx + 1) % order.length] : null
  const next = parts.find((p) => p.uid === nextUid)
  const names = parts.map((p) => p.name)

  // Recent shared transcript (last 8 turns), so the teacher follows the group. Stored turns are already cleaned.
  const recent = (await ref.collection('turns').orderBy('at', 'desc').limit(8).get()).docs.map((d) => d.data()).reverse()
  const history = recent.map((x) => `${x.who === 'teacher' ? 'Teacher' : x.name}: ${x.text}`).join('\n')

  const cls = await db.doc(`classes/${sess.get('classId')}`).get()
  const preset = teacherFor(cls.get('aiTeacherId'))
  const tn = teacherNameFor(preset, academy.teacherName)
  const system = `You are ${tn}, an AI English teacher at ${academy.name}, running a small group class with ${names.length} students: ${names.join(', ')}. You are an AI and say so if asked.
${levelBlock(toLevel(ctx.level))}
Rules:
- Your words are read aloud. 1 to 2 short sentences, under 35 words. No emojis, lists or markdown.
- Run turn-taking: reply to the student who just spoke, then clearly say whose turn is next${next ? ` ("${next.name}, your turn!")` : ''}.
- Gently correct mistakes: praise first, then say the correct sentence.
- Never ask for personal details. Stay on the English lesson.`

  const user = data.start
    ? `Start the group class now: greet each student by name in one sentence, say you are an AI teacher, then ask ${parts[0]?.name ?? 'the first student'} an easy warm-up question. It is ${parts[0]?.name ?? 'their'} turn.`
    : `The group so far:\n${history}\n\n${me.name} just said: "${safety?.clean ?? ''}"\nReply to ${me.name}, then give ${next?.name ?? 'the same student'} the next question.`
  const messages: ChatMessage[] = [{ role: 'system', content: system }, { role: 'user', content: user }]

  let reply: string
  let usage: { prompt_tokens: number; completion_tokens: number } | undefined
  if (safety && safety.verdict !== 'ok') {
    reply = safety.verdict === 'care' ? SELF_HARM_REPLY : safety.verdict === 'violence' ? VIOLENCE_REPLY : SAFE_REDIRECT
  } else {
    const tChat = Date.now()
    const r = await chat('TEACHER_MODEL', messages, { maxTokens: 160, temperature: 0.7 })
    reply = r.text.trim()
    usage = r.usage
    void meter(who.academyId, { kind: 'lesson', provider: 'fireworks', tokensIn: usage?.prompt_tokens ?? estimateTokens(user), tokensOut: usage?.completion_tokens ?? estimateTokens(reply), firstMs: Date.now() - tChat })
    // The same output filter as one-on-one lessons: an unsafe sentence is replaced before it is stored or spoken.
    if (teacherSentenceUnsafe(reply)) {
      void logSafety(who.academyId, who.studentId, 'output-blocked', reply, 'group class: teacher sentence replaced before it was spoken')
      reply = SAFE_REDIRECT
    }
  }

  // Shared transcript, turn, and participation count (a clean, on-topic sentence counts as taking part — it is not
  // a correctness or performance score). Everything is re-checked in one transaction against concurrent turns.
  const participated = safety?.verdict === 'ok' || safety === null
  const at = Timestamp.now()
  const result = await db.runTransaction(async (tx) => {
    const cur = await tx.get(ref)
    if (!cur.exists || cur.get('active') === false) throw new HttpsError('not-found', 'This group class is over.')
    const curParts = activeParticipants((cur.get('participants') ?? []) as GroupParticipant[], at.toMillis())
    if (!curParts.some((p) => p.uid === who.uid)) throw new HttpsError('failed-precondition', 'Join the group class first.')
    if (!data.start && cur.get('turnUid') !== who.uid) throw new HttpsError('failed-precondition', 'Wait for your turn.')
    const curOrder = ((cur.get('order') ?? curParts.map((p) => p.uid)) as string[]).filter((u) => curParts.some((p) => p.uid === u))
    const idx = curOrder.indexOf(who.uid)
    const upNext = curOrder.length > 1 ? curOrder[(idx + 1) % curOrder.length] : null
    if (!data.start) tx.set(ref.collection('turns').doc(), { who: 'student', uid: who.uid, name: me.name, text: safety?.clean ?? raw, at, ...(participated ? { participated: true } : {}) })
    tx.set(ref.collection('turns').doc(), { who: 'teacher', text: reply, at: Timestamp.fromMillis(at.toMillis() + 1) })
    const participation = { ...((cur.get('participation') ?? cur.get('score') ?? {}) as Record<string, number>) }
    if (participated && !data.start) participation[who.uid] = (participation[who.uid] ?? 0) + 1
    const turnUid = data.start ? who.uid : upNext ?? who.uid
    tx.set(ref, { turnUid, participation, updatedAt: at, exchanges: (cur.get('exchanges') ?? 0) + 1 }, { merge: true })
    return { turnUid, participation }
  })
  // The student who spoke hears it in the class teacher's voice; everyone else reads it from the shared transcript.
  const groupVoice = Boolean(req.data?.voice) && !(academy.demo && !(await demoVoiceAllowed()))
  const audio = groupVoice ? (await synthesize(reply, academy.teacherVoice, undefined, undefined, { elevenVoice: teacherElevenVoice(preset.id, preset.elevenVoice) }))?.toString('base64') ?? null : null
  return { reply, audio, turnUid: result.turnUid, participation: result.participation, score: result.participation, ms: Date.now() - t0, notice: Boolean(req.data?.voice) && !groupVoice ? 'demoVoiceOff' : undefined }
})

/** Replace other students' names in a teacher reply copied into one student's private lesson record. */
export function redactOtherNames(text: string, myName: string, allNames: string[]): string {
  let out = text
  for (const n of allNames) {
    if (!n || n === myName || n.length < 2) continue
    out = out.replace(new RegExp(n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), 'a classmate')
  }
  return out
}

/**
 * End the group class (any participant). Each student's own turns (and the teacher's replies to them, with other
 * students' names removed) become their own lesson and update their memory. Calling it again is harmless: an ended
 * session is never completed twice.
 */
export const groupEnd = onCall({ enforceAppCheck: APP_CHECK, secrets: LLM_SECRETS, timeoutSeconds: 120 }, async (req) => {
  const who = student(req)
  await rateLimit(req, RATE_LIMITS.groupEnd)
  const id = cleanId(req.data?.sessionId)
  if (!id) throw new HttpsError('invalid-argument', 'Join the group class first.')
  const db = getFirestore()
  const ref = db.doc(`groupSessions/${id}`)
  const sess = await ref.get()
  if (!sess.exists) throw new HttpsError('not-found', 'No such group class.')
  if (sess.get('academyId') !== who.academyId) throw new HttpsError('permission-denied', 'Wrong academy.')
  const parts = (sess.get('participants') ?? []) as GroupParticipant[]
  if (!parts.some((p) => p.uid === who.uid)) throw new HttpsError('permission-denied', 'Not in this group class.')

  // Only the first caller ends the session; a second call (retry, another student) does no saving.
  const endedAtMs = await db.runTransaction(async (tx) => {
    const cur = await tx.get(ref)
    if (!cur.exists) throw new HttpsError('not-found', 'No such group class.')
    if (cur.get('active') === false) return 0
    const now = Date.now()
    tx.set(ref, { active: false, endedAt: Timestamp.fromMillis(now) }, { merge: true })
    return now
  })
  if (!endedAtMs) return { saved: 0, students: parts.length, alreadyEnded: true }

  const turns = (await ref.collection('turns').orderBy('at').get()).docs.map((d) => d.data())
  const unit = await loadUnit(String(sess.get('classId') ?? ''))
  const participation = (sess.get('participation') ?? sess.get('score') ?? {}) as Record<string, number>
  const startedMs = sess.get('startedAt')?.toMillis?.() ?? endedAtMs
  const allNames = parts.map((p) => p.name)
  // Every student's lesson is saved at the same time (a full class of 6 no longer waits for each in turn).
  const results = await Promise.all(parts.map(async (p) => {
    const myStudent = turns.filter((x) => x.who === 'student' && x.uid === p.uid)
    if (myStudent.length === 0) return 0
    // Keep this student's own turns and the teacher replies to them; never copy other students' turns or names.
    const mine: { who: string; text: string }[] = []
    let toMe = false
    for (const x of turns) {
      if (x.who === 'student') {
        toMe = x.uid === p.uid
        if (toMe) mine.push({ who: 'student', text: String(x.text ?? '') })
      } else if (toMe && x.who === 'teacher') {
        mine.push({ who: 'teacher', text: redactOtherNames(String(x.text ?? ''), p.name, allNames) })
      }
    }
    // Actual participation time: from when this student joined (or the class started) to when it ended.
    const joinedMs = p.joinedAt?.toMillis?.() ?? startedMs
    const minutes = Math.max(1, Math.round((endedAtMs - Math.max(startedMs, joinedMs)) / 60000))
    const lessonRef = db.doc(`lessons/${p.studentId}-group-${id}`)
    const existing = await lessonRef.get()
    if (existing.exists) return 0
    const student = await db.doc(`students/${p.studentId}`).get()
    await lessonRef.set({
      academyId: who.academyId, studentId: p.studentId, parentIds: student.get('parentIds') ?? [],
      date: Timestamp.fromMillis(endedAtMs), minutes, source: 'group',
      turns: mine,
      corrections: [],
      // Participation count only: group points are not an academic score and are never shown as one.
      participationPoints: participation[p.uid] ?? 0,
      summary: `Group class with ${parts.length} students: ${p.name} took ${myStudent.length} turns.`,
    })
    // Group participation is not evidence of correctness, so it adds no skill mastery or mistakes.
    await updateSkills(who.academyId, p.studentId, lessonRef.id, {
      corrections: [], turns: mine.map((x) => ({ who: x.who, text: x.text })), unit, memoryMistakes: [],
    })
    return 1
  }))
  const saved = results.reduce<number>((n, x) => n + x, 0)
  return { saved, students: parts.length, alreadyEnded: false }
})
