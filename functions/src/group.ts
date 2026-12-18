// Group class (SPEC Phase 15): up to 6 students share the classroom live. Ms. Kim runs turn-taking, pair practice
// and a group score; memory stays per student (each student's own turns are saved at the end).
import { APP_CHECK } from './guard.js'
import { rateLimit, RATE_LIMITS } from './rateLimit.js'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https'
import { chat, LLM_SECRETS, type ChatMessage } from './llm.js'
import { loadUnit, logSafety, loadAcademy, loadStudent } from './teacher.js'
import { teacherFor, teacherNameFor } from './teachers.js'
import { checkInput, SAFE_REDIRECT, SELF_HARM_REPLY, VIOLENCE_REPLY } from './safety.js'
import { dateId } from './kst.js'
import { academyTz, checkCap, demoVoiceAllowed, estimateTokens, meter } from './usage.js'
import { updateSkills } from './skills.js'
import { levelBlock, toLevel } from './levels.js'
import { synthesize, teacherElevenVoice, VOICE_SECRETS } from './voice.js'

const MAX_STUDENTS = 6

export interface GroupParticipant { uid: string; studentId: string; name: string; joinedAt: Timestamp }

function student(req: CallableRequest) {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.')
  const t = req.auth.token
  if (t.role !== 'student' || !t.studentId) throw new HttpsError('permission-denied', 'Only students join the group class.')
  return { uid: req.auth.uid, studentId: t.studentId as string, academyId: t.academyId as string }
}

const sessionId = (classId: string, tz: string) => `${classId}-${dateId(Date.now(), tz)}`

/** Join (or create) today's group session for the student's class. */
export const groupJoin = onCall({ enforceAppCheck: APP_CHECK, timeoutSeconds: 30 }, async (req) => {
  const who = student(req)
  const db = getFirestore()
  const s = await loadStudent(who.studentId)
  const classId = String((await db.doc(`students/${who.studentId}`).get()).get('classId') ?? '')
  if (!classId) throw new HttpsError('failed-precondition', 'Your class is not set yet.')
  const ref = db.doc(`groupSessions/${sessionId(classId, await academyTz(who.academyId))}`)
  await db.runTransaction(async (tx) => {
    const cur = await tx.get(ref)
    const parts = (cur.get('participants') ?? []) as GroupParticipant[]
    const others = parts.filter((p) => p.uid !== who.uid)
    if (others.length >= MAX_STUDENTS) throw new HttpsError('resource-exhausted', 'The group class is full (6 students).')
    const me: GroupParticipant = { uid: who.uid, studentId: who.studentId, name: s.firstName, joinedAt: Timestamp.now() }
    const next = [...others, me]
    // Turn order: everyone currently in the class, once each (a re-join must not add a second entry).
    const prevOrder = (cur.get('order') ?? []) as string[]
    const order = [...new Set([...prevOrder.filter((u) => next.some((p) => p.uid === u) && u !== who.uid), who.uid])]
    tx.set(ref, {
      academyId: who.academyId, classId, active: true,
      participants: next, order,
      turnUid: cur.get('turnUid') ?? who.uid,
      score: cur.get('score') ?? {},
      ...(cur.exists ? {} : { startedAt: Timestamp.now(), startedBy: who.uid, unit: null }),
    }, { merge: true })
  })
  return { sessionId: ref.id }
})

export const groupLeave = onCall({ enforceAppCheck: APP_CHECK, timeoutSeconds: 20 }, async (req) => {
  const who = student(req)
  await rateLimit(req, RATE_LIMITS.groupEnd)
  const id = cleanId(req.data?.sessionId)
  if (!id) return { ok: true } // left before joining finished: nothing to leave
  const ref = getFirestore().doc(`groupSessions/${id}`)
  const cur = await ref.get()
  if (!cur.exists) return { ok: true }
  const parts = ((cur.get('participants') ?? []) as GroupParticipant[]).filter((p) => p.uid !== who.uid)
  const turnUid = cur.get('turnUid') === who.uid ? parts[0]?.uid ?? null : cur.get('turnUid')
  await ref.set({ participants: parts, turnUid, order: (cur.get('order') ?? []).filter((u: string) => u !== who.uid) }, { merge: true })
  return { ok: true }
})

/** A session id from the browser: one path segment, or nothing (closing before joining finished). */
const cleanId = (v: unknown) => {
  const id = String(v ?? '').trim()
  return /^[A-Za-z0-9_-]{1,120}$/.test(id) ? id : ''
}

interface GroupInput { sessionId?: string; text?: string; start?: boolean }

/**
 * One exchange in the group class. Only the student whose turn it is may speak; Ms. Kim replies to them,
 * mentions who is next, and the session's turn and score move on.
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

  // Recent shared transcript (last 6 exchanges), so the teacher follows the group.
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
    const t0 = Date.now()
    const r = await chat('TEACHER_MODEL', messages, { maxTokens: 160, temperature: 0.7 })
    reply = r.text.trim()
    usage = r.usage
    void meter(who.academyId, { kind: 'lesson', provider: 'fireworks', tokensIn: usage?.prompt_tokens ?? estimateTokens(user), tokensOut: usage?.completion_tokens ?? estimateTokens(reply), firstMs: Date.now() - t0 })
  }

  // Shared transcript, turn, and group score (a clean sentence is worth a point).
  const scored = safety?.verdict === 'ok' || safety === null
  const batch = db.batch()
  const at = Timestamp.now()
  if (!data.start) batch.set(ref.collection('turns').doc(), { who: 'student', uid: who.uid, name: me.name, text: safety?.clean ?? raw, at, ...(scored ? { point: true } : {}) })
  batch.set(ref.collection('turns').doc(), { who: 'teacher', text: reply, at: Timestamp.fromMillis(at.toMillis() + 1) })
  const score = { ...(sess.get('score') ?? {}) }
  if (scored && !data.start) score[who.uid] = (score[who.uid] ?? 0) + 1
  // Starting the class: the greeting asks the first student a question, so their turn comes first.
  const turnUid = data.start ? who.uid : nextUid ?? who.uid
  batch.set(ref, { turnUid, score, updatedAt: at, exchanges: (sess.get('exchanges') ?? 0) + 1 }, { merge: true })
  await batch.commit()
  // The student who spoke hears it in the teacher's voice; everyone else reads it from the shared transcript.
  const groupVoice = Boolean(req.data?.voice) && !(academy.demo && !(await demoVoiceAllowed()))
  const audio = groupVoice ? (await synthesize(reply, academy.teacherVoice, undefined, undefined, { elevenVoice: teacherElevenVoice('ms-kim', teacherFor('ms-kim').elevenVoice) }))?.toString('base64') ?? null : null
  return { reply, audio, turnUid, score, ms: Date.now() - t0, notice: Boolean(req.data?.voice) && !groupVoice ? 'demoVoiceOff' : undefined }
})

/** End the group class (host, or any participant): each student's own turns become a lesson and update their memory. */
export const groupEnd = onCall({ enforceAppCheck: APP_CHECK, secrets: LLM_SECRETS, timeoutSeconds: 120 }, async (req) => {
  const who = student(req)
  const id = cleanId(req.data?.sessionId)
  if (!id) throw new HttpsError('invalid-argument', 'Join the group class first.')
  const db = getFirestore()
  const ref = db.doc(`groupSessions/${id}`)
  const sess = await ref.get()
  if (!sess.exists) throw new HttpsError('not-found', 'No such group class.')
  if (sess.get('academyId') !== who.academyId) throw new HttpsError('permission-denied', 'Wrong academy.')
  const parts = (sess.get('participants') ?? []) as GroupParticipant[]
  if (!parts.some((p) => p.uid === who.uid)) throw new HttpsError('permission-denied', 'Not in this group class.')
  await ref.set({ active: false, endedAt: Timestamp.now() }, { merge: true })

  const turns = (await ref.collection('turns').orderBy('at').get()).docs.map((d) => d.data())
  const unit = await loadUnit(String(sess.get('classId') ?? ''))
  const score = (sess.get('score') ?? {}) as Record<string, number>
  // Every student's lesson is saved at the same time (a full class of 6 no longer waits for each in turn).
  const results = await Promise.all(parts.map(async (p) => {
    const mine = turns.filter((x) => (x.who === 'student' && x.uid === p.uid) || x.who === 'teacher')
    const myStudent = turns.filter((x) => x.who === 'student' && x.uid === p.uid)
    if (myStudent.length === 0) return 0
    const lessonRef = db.collection('lessons').doc(`${p.studentId}-group-${Date.now()}-${p.uid.slice(0, 4)}`)
    const student = await db.doc(`students/${p.studentId}`).get()
    await lessonRef.set({
      academyId: who.academyId, studentId: p.studentId, parentIds: student.get('parentIds') ?? [],
      date: Timestamp.now(), minutes: 15, source: 'group',
      turns: mine.map((x) => ({ who: x.who, text: x.text })),
      corrections: [], score: (score[p.uid] ?? 0) * 10,
      summary: `Group class with ${parts.length} students: ${p.name} took ${myStudent.length} turns.`,
    })
    await updateSkills(who.academyId, p.studentId, lessonRef.id, {
      corrections: [], turns: mine.map((x) => ({ who: x.who, text: x.text, ok: x.point })), unit, memoryMistakes: [],
    })
    return 1
  }))
  const saved = results.reduce<number>((n, x) => n + x, 0)
  return { saved, students: parts.length }
})
