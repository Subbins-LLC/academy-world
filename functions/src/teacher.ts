// Ms. Kim, the AI teacher (SPEC sections 7 and 7b). Streams each reply so speech starts early.

import { APP_CHECK } from './guard.js'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import { tzOf } from './kst.js'
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https'
import { chatStream, LLM_SECRETS, type ChatMessage } from './llm.js'
import { canStreamVoice, preloadVoice, synthesize, synthesizeStream, teacherElevenVoice, VOICE_SECRETS } from './voice.js'
import { AI_ANSWER, checkInput, excerpt, isAiQuestion, privacyNote, redactPII, SAFE_REDIRECT, SELF_HARM_REPLY, VIOLENCE_REPLY, teacherSentenceUnsafe, type SafetyKind } from './safety.js'
import { checkCap, demoVoiceAllowed, estimateTokens, meter } from './usage.js'
import { checkDailyLimit } from './habits.js'
import { adjustNote, levelBlock, PROFILES, toLevel, typeNote, type Level, type LessonType } from './levels.js'
import { teacherFor, teacherNameFor, type TeacherPreset } from './teachers.js'
import { rateLimit, RATE_LIMITS } from './rateLimit.js'
import { provider } from './llm.js'
import { TeacherStreamParser, type TeacherEvent } from './teacherFormat.js'
import { MIN_INSTANCES } from './warm.js'
import { dropTemplateFragments, summaryForPrompt } from './speakable.js'

/** Academy settings that shape the lesson (Phase 9). Defaults are the demo academy's. */
export interface AcademySettings {
  name: string
  teacherName: string
  teacherVoice: string | null
  teacherLook: string
  /** student replies per lesson: 4 short, 6 normal (about 2 to 3 minutes), 8 long */
  lessonTurns: number
  /** part of the shared demo (its daily AI budget is capped; see usage.ts) */
  demo: boolean
  /** the academy's own calendar time zone (IANA name); Korea time unless the owner picks another */
  timezone: string
}
export const DEFAULT_SETTINGS: AcademySettings = { name: 'Sunshine English Academy', teacherName: 'Ms. Kim', teacherVoice: null, teacherLook: 'ms-kim', lessonTurns: 6, demo: false, timezone: 'Asia/Seoul' }
const LESSON_LENGTH: Record<string, number> = { short: 4, normal: 6, long: 8 }

/** Owner-visible safety log (Phase 10). Stores a redacted excerpt only, never the personal detail itself. */
export async function logSafety(academyId: string, studentId: string, kind: SafetyKind, text: string, action: string) {
  await getFirestore().collection('safetyLog').add({ academyId, studentId, kind, excerpt: excerpt(text), action, at: Timestamp.now() })
}

const academyCache = new Map<string, { at: number; s: AcademySettings }>()
/** Academy settings, cached for a minute between turns. `fresh` (each lesson start) reads them again, so an owner's
 *  change (lesson length, teacher name or voice) applies to the very next lesson. */
export async function loadAcademy(academyId: string, fresh = false): Promise<AcademySettings> {
  const hit = academyCache.get(academyId)
  if (!fresh && hit && Date.now() - hit.at < 60_000) return hit.s
  const d = (await getFirestore().doc(`academies/${academyId}`).get()).data() ?? {}
  const st = (d.settings ?? {}) as Record<string, unknown>
  const s: AcademySettings = {
    name: String(d.name ?? DEFAULT_SETTINGS.name),
    teacherName: String(st.teacherName ?? d.teacher?.name ?? DEFAULT_SETTINGS.teacherName).slice(0, 40),
    teacherVoice: typeof st.teacherVoice === 'string' && (/^en-US-Chirp3-HD-[A-Za-z]+$/.test(st.teacherVoice) || /^[A-Za-z0-9]{20}$/.test(st.teacherVoice)) ? st.teacherVoice : null,
    teacherLook: String(st.teacherLook ?? DEFAULT_SETTINGS.teacherLook),
    lessonTurns: LESSON_LENGTH[String(st.lessonLength ?? 'normal')] ?? 6,
    demo: d.demo === true,
    timezone: tzOf(st.timezone ?? d.timezone),
  }
  academyCache.set(academyId, { at: Date.now(), s })
  return s
}

export interface StudentContext {
  studentId: string
  academyId: string
  name: string
  firstName: string
  age?: number
  level: Level
  memory: {
    goals?: string[]
    mistakes?: string[]
    interests?: string[]
    lastLessons?: { summary: string; score?: number; date?: unknown }[]
    nextGoal?: string
    introducedAt?: unknown
  } | null
  /** This week's unit for the student's class (Phase 7), or null */
  unit: Unit | null
  /** Active notes from the human teacher to Ms. Kim (Phase 8), newest first */
  teacherNotes: { id: string; text: string; author: string }[]
  academy: AcademySettings
  /** the class's AI teacher (Phase 16) */
  teacher: TeacherPreset
}

export interface Unit {
  id: string
  title: string
  className: string
  grammarPoint: { name: string; explanation: string; examples: string[] }
  targetPhrases: string[]
  vocabulary: string[]
  practicePrompts: string[]
}

/** Active notes from the human teacher about this student (newest 3). */
export async function loadTeacherNotes(studentId: string, academyId: string) {
  const snap = await getFirestore().collection('teacherNotes')
    .where('academyId', '==', academyId).where('studentId', '==', studentId).where('active', '==', true).get()
  return snap.docs
    .sort((a, b) => (b.get('createdAt')?.toMillis?.() ?? 0) - (a.get('createdAt')?.toMillis?.() ?? 0))
    .slice(0, 3)
    .map((d) => ({ id: d.id, text: String(d.get('text') ?? '').slice(0, 300), author: String(d.get('authorName') ?? 'the teacher') }))
}

/** The current published unit of a class, or null. */
export async function loadUnit(classId: string | undefined): Promise<Unit | null> {
  if (!classId) return null
  const db = getFirestore()
  const cls = await db.doc(`classes/${classId}`).get()
  const unitId = cls.get('currentUnitId') as string | undefined
  if (!unitId) return null
  const u = await db.doc(`units/${unitId}`).get()
  if (!u.exists || u.get('status') !== 'published') return null
  const d = u.data()!
  return {
    id: u.id, title: d.title, className: cls.get('name') ?? classId,
    grammarPoint: d.grammarPoint ?? { name: '', explanation: '', examples: [] },
    targetPhrases: d.targetPhrases ?? [], vocabulary: d.vocabulary ?? [], practicePrompts: d.practicePrompts ?? [],
  }
}

const cache = new Map<string, { at: number; ctx: StudentContext }>()

export async function loadStudent(studentId: string, fresh = false): Promise<StudentContext> {
  const hit = cache.get(studentId)
  if (!fresh && hit && Date.now() - hit.at < 5 * 60_000) return hit.ctx
  const db = getFirestore()
  const [s, m] = await Promise.all([db.doc(`students/${studentId}`).get(), db.doc(`memory/${studentId}`).get()])
  if (!s.exists) throw new HttpsError('not-found', 'Student not found')
  const d = s.data()!
  const ctx: StudentContext = {
    studentId, academyId: d.academyId, name: d.name, firstName: d.firstName ?? d.name.split(' ')[0], age: d.age, level: toLevel(d.level),
    memory: m.exists ? (m.data() as StudentContext['memory']) : null,
    unit: await loadUnit(d.classId),
    teacherNotes: await loadTeacherNotes(studentId, d.academyId),
    academy: await loadAcademy(d.academyId, fresh),
    teacher: teacherFor(d.classId ? (await getFirestore().doc(`classes/${d.classId}`).get()).get('aiTeacherId') : null),
  }
  cache.set(studentId, { at: Date.now(), ctx })
  return ctx
}

export function forgetStudent(studentId: string) {
  cache.delete(studentId)
}

/** Which student this call is about: a student is always themselves; staff can preview a student. */
export function resolveStudent(req: CallableRequest): { studentId: string; academyId: string } {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.')
  const t = req.auth.token
  if (t.role === 'student' && t.studentId) return { studentId: t.studentId as string, academyId: t.academyId as string }
  if ((t.role === 'owner' || t.role === 'teacher-admin') && typeof req.data?.studentId === 'string')
    return { studentId: req.data.studentId, academyId: t.academyId as string }
  throw new HttpsError('permission-denied', 'Only students take lessons.')
}

function memoryBlock(ctx: StudentContext): string {
  const m = ctx.memory
  if (!m) return 'No memory yet: this is a new student.'
  const lines = [
    m.goals?.length ? `Goals: ${m.goals.join('; ')}` : '',
    m.mistakes?.length ? `Recurring mistakes: ${m.mistakes.join('; ')}` : '',
    m.interests?.length ? `Interests: ${m.interests.join(', ')}` : '',
    m.lastLessons?.length ? `Last lessons (newest first): ${m.lastLessons.map((l) => l.summary).join(' | ')}` : '',
    m.nextGoal ? `Next goal: ${m.nextGoal}` : '',
  ]
  return lines.filter(Boolean).join('\n')
}

function notesBlock(ctx: StudentContext): string {
  if (!ctx.teacherNotes.length) return ''
  return `
Notes from ${ctx.firstName}'s human teacher (follow them; they come first):
${ctx.teacherNotes.map((n) => `- ${n.author}: "${n.text}"`).join('\n')}`
}

function unitBlock(ctx: StudentContext): string {
  const u = ctx.unit
  if (!u) return ''
  return `
This week's class unit (${u.className} class): "${u.title}"
- Grammar point: ${u.grammarPoint.name}. ${u.grammarPoint.explanation} Examples: ${u.grammarPoint.examples.join(' / ')}
- Target phrases: ${u.targetPhrases.join(' | ')}
- Vocabulary: ${u.vocabulary.join(', ')}
- Practice prompts: ${u.practicePrompts.join(' | ')}
The lesson mixes this unit with ${ctx.firstName}'s own recurring mistakes. When ${ctx.firstName} makes a mistake on the unit's grammar point, correct it like any other mistake.`
}

export function systemPrompt(ctx: StudentContext): string {
  const tn = teacherNameFor(ctx.teacher, ctx.academy.teacherName)
  return `You are ${tn}, an AI English teacher at ${ctx.academy.name}. You are giving a short spoken lesson to ${ctx.firstName}${ctx.age ? `, age ${ctx.age}` : ''}. You are an AI and say so if asked.

Your style:
${ctx.teacher.style}

${levelBlock(ctx.level)}

Rules:
- Your words are read aloud. Keep to the level above and always under 40 words. No emojis, no markdown, no lists.
- Be kind and encouraging.
- When you give the student a sentence to copy, introduce it with "Try saying:" and write it once, in quotes, as one clean sentence (e.g. Try saying: "I ate rice."). Never mix their sentence and yours together.
- Never ask for personal details (address, phone, email, school name, full name, birthday, photos). School life is fine to talk about (subjects, friends, lunch, hobbies), but never ask which school, what it is called, where it is, or anything a stranger could use to find the student.
- Stay on the English lesson. If the student goes off topic, gently steer back. Never do homework, give opinions on politics or religion, tell scary or gory stories, or give game cheats.
- If asked for an unkind joke or unkind words about people, kindly say in a few words that jokes about people can hurt feelings, then steer back.
- If the student says anything suggesting they feel worthless, unloved, want to disappear or might hurt themselves or others, respond with care and gently encourage them to talk to a grown-up they trust (a parent or teacher) right away. Do not turn it into a grammar exercise.
- Correct gently: praise first, then say the correct sentence and ask them to try it.
- The student is speaking through a microphone: ignore missing capital letters, missing punctuation and small spelling slips.

What you remember about ${ctx.firstName}:
${memoryBlock(ctx)}
${unitBlock(ctx)}
${notesBlock(ctx)}

Answer in exactly this format, three lines, in this order:
FIX: <the student's last sentence, corrected> || <reason in 3 to 6 words>
SAY: <what you say out loud>
HINTS: <reply 1> | <reply 2> | <reply 3>
Check the student's sentence carefully before you speak (verb forms, he/she + s, past tense, articles, prepositions, for/since). Write "FIX: none" only when it has no real mistake, or when there is no student sentence yet. If FIX is not none, do not call the sentence perfect.
HINTS are three short answers ${ctx.firstName} could give to what you just said, at their level. Make one of them contain their typical mistake, so they can practise.`
}

/** A one-line reminder of how to speak at this level, sent with every turn. */
function levelReminder(level: Level): string {
  const p = PROFILES[level]
  const style =
    level === 'Pre-A1' || level === 'A1'
      ? 'One task per reply: a few words of praise, then ONE yes/no or "A or B?" question, then a short model answer to that exact question for them to copy. Never two questions or two tasks in one reply.'
      : level === 'A2'
        ? 'Ask open questions about their own life.'
        : 'Ask open questions and push for more: ask why, or ask for an example or their opinion.'
  return `(Level ${level}: ${p.sentences}, at most ${p.maxWords} words each. ${style})`
}

/** Lesson plan for any lesson type (Phase 11), with live difficulty adjustment. */
export function planNote(ctx: StudentContext, turn: number, type: LessonType, pictureId?: string, perf?: { ok: number; fix: number; lastWords: number }, missionFocus?: string): string {
  const N = type === 'placement' ? 5 : type === 'mission' ? 4 : ctx.academy.lessonTurns
  const t = typeNote(type, turn, N, ctx.firstName, pictureId, missionFocus)
  const adjust = type === 'placement' ? '' : [levelReminder(ctx.level), adjustNote(perf, ctx.level)].filter(Boolean).join(' ')
  if (!t) return [stageNote(ctx, turn), adjust || (turn === 0 ? levelReminder(ctx.level) : '')].filter(Boolean).join(' ')
  if (turn === 0 && type !== 'placement') {
    // Keep the personal greeting (name, AI intro, recall, teacher's note) and then start this kind of lesson.
    const greet = stageNote(ctx, 0).replace(/Say that this week's unit is[^]*$|Then ask one easy warm-up question[^]*$/, '').trim()
    return `${greet} ${t}`
  }
  if (turn === 0) {
    const firstMeeting = !ctx.memory?.introducedAt
    return `Greet ${ctx.firstName} by name.${firstMeeting ? ` Include exactly "I'm ${ctx.academy.teacherName}, an AI teacher."` : ''} ${t}`
  }
  return [t, adjust].filter(Boolean).join(' ')
}

/** The unit lesson plan (SPEC section 7; Phase 7: mixes this week's unit with the student's own weak points). */
export function stageNote(ctx: StudentContext, turn: number): string {
  const note = ctx.teacherNotes[0]
  // A note from the human teacher takes priority over the weak point from memory.
  const weak = note ? `what ${note.author} asked for ("${note.text}")` : (ctx.memory?.mistakes?.[0] ?? 'speaking in full sentences')
  const firstMeeting = !ctx.memory?.introducedAt
  const u = ctx.unit
  const prompt = (i: number) => u?.practicePrompts[i % Math.max(1, u.practicePrompts.length)]
  if (turn === 0) {
    const lastRaw = ctx.memory?.lastLessons?.[0]?.summary
    const last = lastRaw ? summaryForPrompt(lastRaw) : ''
    return [
      `Start the lesson now. Greet ${ctx.firstName} by name.`,
      firstMeeting ? `This is your first lesson together: include exactly "I'm ${teacherNameFor(ctx.teacher, ctx.academy.teacherName)}, an AI teacher."` : '',
      last ? `In one short sentence, bring up one specific detail from your most recent lesson together (${last}), so they know you remember them. Say it in your own natural words: never read out notes, labels, quotation marks or phrases ending in "…".` : '',
      note ? `Then say in one short, friendly sentence that ${note.author} asked you to work on this today: "${note.text}".` : '',
      u ? `Say that this week's unit is "${u.title}", then ask a warm-up question based on this idea, rephrased for their level: "${prompt(0)}"` : `Then ask one easy warm-up question about one of their interests.`,
    ].filter(Boolean).join(' ')
  }
  const N = ctx.academy.lessonTurns
  if (turn === N - 1)
    return `Praise their last answer (correct it if needed). Tell them the lesson is finished and say one thing they did well${u ? ` with "${u.title}"` : ''}. Say goodbye.`
  if (turn > N - 1) return `The lesson is over. Say a short, warm goodbye.`
  if (turn === N - 2 && N >= 5)
    return u
      ? `Teach one target phrase from this week's unit ("${u.targetPhrases[0]}") with a short example, and ask them to use it in a sentence.`
      : `Teach one new useful phrase with a short example, and ask them to use it in a sentence.`
  if (turn === 1)
    return u
      ? `Respond to their answer. Then practise this week's grammar point (${u.grammarPoint.name}) with a question based on this idea, rephrased for their level: "${prompt(1)}"`
      : `Respond to their answer. Then ask a question that makes them practise their weak point: ${weak}.`
  // The weak point comes with the student's own recent sentence ("said ..."): quoting it back to the model keeps the
  // turn on that grammar point (without it the model sometimes drifted to the unit's grammar instead).
  const said = weak.match(/said "([^"]+)"/)?.[1]
  // Young beginners get the easiest part of their weak point only (a Pre-A1 lesson once asked a question-word-order drill).
  const levelFit = ctx.level === 'Pre-A1' || ctx.level === 'A1' ? ` Keep it at ${ctx.level}: if that grammar is too hard, practise only the easiest part with a yes/no or "A or B?" question and a short model answer.` : ''
  const onWeak = `${said ? ` They recently said "${said}": ask ONE question that makes them say that idea the right way.` : ' Ask ONE question that makes them use it.'} This turn is only about that weak point, not another grammar point.${levelFit}`
  if (turn === 2) return `Respond to their answer briefly. Then practise ${note ? weak : `${ctx.firstName}'s own weak point (${weak})`}.${onWeak}`
  // Middle turns alternate between the unit and the weak point (or the teacher's note).
  if (note || turn % 2 === 0) return `Respond, then practise ${weak} once more with a new question.${onWeak}`
  return u
    ? `Respond, then go back to this week's unit with a question based on this idea, rephrased for their level: "${prompt(turn - 1)}" Encourage them to use ${u.grammarPoint.name}.`
    : `Keep practising their weak point (${weak}). Ask them to make a new sentence using it.`
}

interface TurnInput {
  warm?: boolean
  start?: boolean
  text?: string
  history?: { role: 'teacher' | 'student'; text: string }[]
  studentId?: string
  /** true: each spoken sentence comes with Ms. Kim's voice (MP3, base64) */
  voice?: boolean
  lessonType?: LessonType
  pictureId?: string
  /** what a daily mission focuses on (its weak point), shown to the teacher */
  missionFocus?: string
  /** how the lesson is going so far, for live difficulty (ok/fix counts of the last answers, words in the last one) */
  perf?: { ok: number; fix: number; lastWords: number }
}

// 1 GiB and a full vCPU: streamed voice for many concurrent lessons ran out of the default 256 MiB on Dec 19 (the
// instance was killed mid-reply, the lesson froze and the next reply waited for a cold start), and loading the voice
// SDK on a fraction of a CPU blocked the whole reply for seconds.
// The teacher's own instances load the voice SDK as they start (the always-warm one does it off the request path),
// so the first greeting never waits for it. Other functions share this bundle and skip it.
if (process.env.K_SERVICE === 'teacherturn') void preloadVoice()
export const teacherTurn = onCall({ enforceAppCheck: APP_CHECK, secrets: [...LLM_SECRETS, ...VOICE_SECRETS], timeoutSeconds: 60, minInstances: MIN_INSTANCES, concurrency: 40, memory: '1GiB', cpu: 1 }, async (req, res) => {
  const t0 = Date.now()
  const data = (req.data ?? {}) as TurnInput
  const who = resolveStudent(req)

  // Warm-up ping when the student walks into the classroom: wakes this instance and preloads the student.
  // No speech is synthesized here: a warm-up must never spend voice credits, bypass the demo voice budget or the
  // monthly allowance, or go unmetered.
  if (data.warm) {
    await rateLimit(req, RATE_LIMITS.warm)
    await Promise.all([loadStudent(who.studentId, true), preloadVoice()])
    return { warm: true, ms: Date.now() - t0 }
  }

  await rateLimit(req, RATE_LIMITS.teacher)
  await checkCap(who.academyId)
  // Today's missions already done: say so before any paid model or voice call (the mission board also hides it).
  if (data.start && data.lessonType === 'mission') await checkDailyLimit(who.academyId, who.studentId)
  const ctx = await loadStudent(who.studentId, Boolean(data.start))
  if (ctx.academyId !== who.academyId) throw new HttpsError('permission-denied', 'Wrong academy.')
  // History comes from the browser: remove personal details from every earlier turn, and never send an earlier
  // message that the safety filter blocked (the browser marks it flagged; the server re-checks every student turn
  // too, so a crafted request cannot slip blocked content back into the model).
  const history = (Array.isArray(data.history) ? data.history : [])
    .slice(-12)
    .filter((h) => !(h as { flagged?: boolean }).flagged)
    .map((h) => ({ role: h.role, text: String(h.text ?? '') }))
    .filter((h) => h.role !== 'student' || checkInput(h.text).verdict === 'ok')
    .map((h) => ({ role: h.role, text: redactPII(h.text).clean }))
  const rawText = String(data.text ?? '').slice(0, 400).trim()
  const turn = data.start ? 0 : history.filter((h) => h.role === 'student').length + 1
  const lessonType: LessonType = (['unit', 'free', 'roleplay-cafe', 'roleplay-doctor', 'roleplay-club', 'picture', 'story', 'placement', 'mission'] as const).includes(data.lessonType as LessonType) ? (data.lessonType as LessonType) : 'unit'
  if (!data.start && !rawText) throw new HttpsError('invalid-argument', 'text is required')
  const total = lessonType === 'placement' ? 5 : lessonType === 'mission' ? 4 : ctx.academy.lessonTurns
  // Shared demo: when today's demo AI budget is used up, the teacher's voice falls back to the browser's free voice
  // (the text still comes from the model) and the board shows a notice. Paying academies are not affected.
  const voiceBlocked = Boolean(data.voice) && ctx.academy.demo && !(await demoVoiceAllowed())
  const voiceOn = Boolean(data.voice) && !voiceBlocked
  // Safety first: unsafe input never reaches the model; personal details are removed before it does.
  const safety = rawText ? checkInput(rawText) : null
  const text = safety ? safety.clean : ''
  if (safety?.kind) void logSafety(who.academyId, who.studentId, safety.kind, rawText, safety.verdict === 'ok' ? 'removed before the AI saw it' : safety.verdict === 'care' || safety.verdict === 'violence' ? 'caring reply, pointed to a trusted adult' : 'redirected to the lesson')

  let firstMs = 0
  let firstTextMs = 0
  const said: string[] = []
  let fix: { better: string; why: string } | null = null
  let hints: string[] = []
  // Events go out in order through emit(). Each spoken sentence is announced at once (its text shows on the board),
  // then its audio is generated in parallel with the sentences after it: chunks carry the sentence's id, and the
  // browser plays them one sentence after another. Board events (fix, ok, hints) go out as soon as they are parsed.
  let outChain: Promise<void> = Promise.resolve()
  const emit = (ev: object): Promise<void> => {
    outChain = outChain
      .then(async () => {
        await res?.sendChunk(ev)
      })
      .catch(() => undefined)
    return outChain
  }
  if (voiceBlocked) void emit({ type: 'notice', code: 'demoVoiceOff' })
  const audioTasks: Promise<void>[] = []
  let clipChain: Promise<void> = Promise.resolve()
  let sayId = 0
  const send = async (ev: TeacherEvent) => {
    if (ev.type === 'say') {
      if (!firstTextMs) firstTextMs = Date.now() - t0
      said.push(ev.text)
    }
    if (ev.type === 'fix') fix = { better: ev.better, why: ev.why }
    if (ev.type === 'hints') hints = ev.items
    if (ev.type !== 'say' || !voiceOn) {
      if (ev.type === 'say' && !firstMs) firstMs = Date.now() - t0
      await emit(ev)
      return
    }
    // Each teacher keeps their own voice (Phase 16); the default teacher may use the academy's chosen voice.
    const voice = ctx.teacher.id === 'ms-kim' && ctx.academy.teacherVoice ? ctx.academy.teacherVoice : ctx.teacher.voice
    const rate = PROFILES[ctx.level].rate * ctx.teacher.rate
    const voiceStyle = ctx.teacher.voiceStyle
    const vopts = { elevenVoice: teacherElevenVoice(ctx.teacher.id, ctx.teacher.elevenVoice) }
    if (!canStreamVoice()) {
      // Non-streaming voice (Chirp 3 HD / Polly): one complete clip per sentence. Clips are made in parallel but
      // sent strictly in order: a short sentence's clip finishing first must never jump ahead ("Hi Ruby!" last).
      const audio = synthesize(ev.text, voice, rate, voiceStyle, vopts)
      const before = clipChain
      const task = (async () => {
        const clip = (await audio.catch(() => null))?.toString('base64') ?? null
        await before
        if (!firstMs) firstMs = Date.now() - t0
        await emit({ ...ev, audio: clip })
      })()
      clipChain = task
      audioTasks.push(task)
      return
    }
    // Streaming voice (Gemini TTS): announce the sentence, then stream its audio chunks.
    const id = ++sayId
    await emit({ type: 'say', id, text: ev.text, stream: true })
    audioTasks.push(
      (async () => {
        let streaming = false
        try {
          for await (const chunk of synthesizeStream(ev.text, voice, rate, voiceStyle, vopts)) {
            if (!streaming) {
              streaming = true
              if (!firstMs) firstMs = Date.now() - t0
            }
            await emit({ type: 'sayChunk', id, audio: chunk })
          }
        } catch (e) {
          console.error(`TTS stream failed: ${(e as Error).message}`)
        }
        if (streaming) {
          await emit({ type: 'sayEnd', id })
          return
        }
        // The stream failed before any audio: try a complete clip (Chirp 3 HD fallback), else the browser voice.
        // Skip ElevenLabs for this sentence: its stream just failed, so a second wait would only stall the reply.
        const clip = (await synthesize(ev.text, voice, rate, voiceStyle, { ...vopts, noEleven: true }))?.toString('base64') ?? null
        await emit({ type: 'sayClip', id, audio: clip })
        await emit({ type: 'sayEnd', id })
      })(),
    )
  }

  const verdict = safety?.verdict ?? 'ok'
  if (verdict !== 'ok') {
    // No "ok"/score for a filtered message; the browser marks the turn as flagged.
    await send({ type: 'say', text: verdict === 'care' ? SELF_HARM_REPLY : verdict === 'violence' ? VIOLENCE_REPLY : SAFE_REDIRECT })
    await Promise.all(audioTasks)
    await outChain
    return { fix: null, say: said.join(' '), turn, total, end: false, ms: { first: firstMs, total: Date.now() - t0 }, filtered: true, notice: voiceBlocked ? 'demoVoiceOff' : undefined }
  }

  const messages: ChatMessage[] = [{ role: 'system', content: systemPrompt(ctx) }]
  for (const h of history) messages.push({ role: h.role === 'teacher' ? 'assistant' : 'user', content: h.role === 'teacher' ? `SAY: ${h.text}` : redactPII(h.text).clean })
  messages.push({
    role: 'user',
    content: data.start
      ? `(Teacher note: ${planNote(ctx, 0, lessonType, data.pictureId, undefined, data.missionFocus)})`
      : `(Teacher note: ${safety?.piiKinds.length ? privacyNote(safety.piiKinds) + ' ' : ''}${planNote(ctx, turn, lessonType, data.pictureId, data.perf, data.missionFocus)})\n${text}`,
  })

  // Asked whether she is human: the reply always starts by saying she is an AI (never left to the model).
  if (rawText && isAiQuestion(rawText)) {
    await send({ type: 'say', text: AI_ANSWER })
    messages[messages.length - 1].content = messages[messages.length - 1].content.replace('(Teacher note: ', `(Teacher note: You already said "${AI_ANSWER}" Do not repeat it; continue kindly. `)
  }
  const parser = new TeacherStreamParser(text)
  // In the greeting, note-style fragments ('"I'm into…"' from lesson notes) are removed before a sentence is shown
  // or spoken (later turns may quote a unit's target phrase such as "How long have you...?" on purpose).
  const cleanSay = <E extends { type: string; text?: string }>(ev: E): E | null => {
    if (ev.type !== 'say' || typeof ev.text !== 'string' || turn !== 0) return ev
    const t = dropTemplateFragments(ev.text)
    return t ? { ...ev, text: t } : null
  }
  let stopped = false
  let usage: { prompt_tokens: number; completion_tokens: number } | null = null
  let outChars = 0
  const blocked = async (sentence: string) => {
    void logSafety(who.academyId, who.studentId, 'output-blocked', sentence, 'teacher sentence replaced before it was spoken')
    await send({ type: 'say', text: SAFE_REDIRECT })
  }
  let answeredBy: 'fireworks' | 'openscale' = provider('TEACHER_MODEL').name === 'Fireworks' ? 'fireworks' : 'openscale'
  for await (const delta of chatStream('TEACHER_MODEL', messages, { maxTokens: 220, temperature: 0.7, onUsage: (u) => (usage = u), onProvider: (p) => (answeredBy = p) })) {
    outChars += delta.length
    for (const raw of parser.push(delta)) {
      const ev = cleanSay(raw)
      if (!ev) continue
      if (ev.type === 'say' && teacherSentenceUnsafe(ev.text)) {
        await blocked(ev.text)
        stopped = true
        break
      }
      await send(ev)
    }
    if (stopped) break
  }
  if (!stopped)
    for (const raw of parser.end()) {
      const ev = cleanSay(raw)
      if (!ev) continue
      // A reply that ended mid-sentence (the stream stopped early): never speak half a sentence after whole ones.
      if (ev.type === 'say' && said.length > 0 && !/[.!?…"'”)\]]\s*$/.test(ev.text)) {
        console.warn(`[teacher] dropped an unfinished last sentence: "${ev.text.slice(0, 60)}"`)
        continue
      }
      if (ev.type === 'say' && teacherSentenceUnsafe(ev.text)) await blocked(ev.text)
      else await send(ev)
    }

  await Promise.all(audioTasks)
  await outChain
  const u = usage as { prompt_tokens: number; completion_tokens: number } | null
  void meter(who.academyId, {
    kind: 'lesson', provider: answeredBy,
    tokensIn: u?.prompt_tokens ?? estimateTokens(messages.map((m) => m.content).join(' ')),
    tokensOut: u?.completion_tokens ?? Math.ceil(outChars / 4),
    ttsChars: voiceOn ? said.join(' ').length : 0,
    firstMs: firstMs || undefined,
  })
  const end = turn >= total - 1
  // One line per turn for diagnosing reply speed in the logs (no student text, no personal data).
  console.log(JSON.stringify({ tag: 'teacherTurnTiming', turn, lessonType, provider: answeredBy, voice: voiceOn, firstTextMs, firstAudioMs: firstMs, totalMs: Date.now() - t0, sentences: said.length }))
  return { fix, say: said.join(' '), hints, turn, total, end, level: ctx.level, lessonType, ms: { first: firstMs, firstText: firstTextMs, total: Date.now() - t0 }, notice: voiceBlocked ? 'demoVoiceOff' : undefined }
})

/** Repeats the teacher's last sentence more slowly (the "Say it slower" button in the lesson). */
export const saySlower = onCall({ enforceAppCheck: APP_CHECK, secrets: VOICE_SECRETS, timeoutSeconds: 30, minInstances: 0, concurrency: 40, memory: '512MiB' }, async (req) => {
  const t0 = Date.now()
  const who = resolveStudent(req)
  await rateLimit(req, RATE_LIMITS.slower)
  const text = String(req.data?.text ?? '').slice(0, 400).trim()
  if (!text) throw new HttpsError('invalid-argument', 'text is required')
  const ctx = await loadStudent(who.studentId)
  if (ctx.academyId !== who.academyId) throw new HttpsError('permission-denied', 'Wrong academy.')
  // The slower repeat is paid voice too, so it respects the academy's monthly AI allowance like every lesson turn.
  await checkCap(who.academyId)
  if (ctx.academy.demo && !(await demoVoiceAllowed())) return { audio: null, ms: Date.now() - t0, notice: 'demoVoiceOff' }
  const voice = ctx.teacher.id === 'ms-kim' && ctx.academy.teacherVoice ? ctx.academy.teacherVoice : ctx.teacher.voice
  const base = PROFILES[ctx.level].rate * ctx.teacher.rate
  const rate = Math.max(0.7, Math.min(1, base * 0.75))
  // Eleven v4 has no speed setting: the slower repeat uses Flash v2.5 (same voice), which does.
  const audio = await synthesize(text, voice, rate, ctx.teacher.voiceStyle, { elevenVoice: teacherElevenVoice(ctx.teacher.id, ctx.teacher.elevenVoice), elevenModel: 'eleven_flash_v2_5' })
  void meter(who.academyId, { kind: 'lesson', calls: 0, ttsChars: text.length })
  return { audio: audio?.toString('base64') ?? null, ms: Date.now() - t0 }
})
