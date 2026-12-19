import { pickLang } from '../lib/errors'
// Lesson state and flow: talks to the teacherTurn Cloud Function (streaming) and drives the teacher.
import { httpsCallable } from 'firebase/functions'
import { useSyncExternalStore } from 'react'
import { functions } from '../lib/firebase'
import { createBrowserTeacher, type Teacher } from './teacher'
import { unlockAudio } from './voice'
import { duckMusic, play, startRoomTone, stopRoomTone, unlockSound } from '../sound/sound'
import { teacherBody } from './body'

export interface Turn {
  who: 'teacher' | 'student'
  text: string
  /** Microphone time for a spoken student turn (typed turns have none). */
  spokeMs?: number
  fix?: { better: string; why: string }
  ok?: boolean
  /** the content filter answered this turn (shows as a flagged moment for the human teacher) */
  flagged?: boolean
}

export interface Correction {
  said: string
  better: string
  why: string
}

export type Phase = 'idle' | 'starting' | 'listening' | 'recording' | 'thinking' | 'speaking' | 'done'

export interface LessonState {
  active: boolean
  phase: Phase
  turns: Turn[]
  corrections: Correction[]
  score: number
  hints: string[]
  interim: string
  /** ms from sending to the first word of the teacher's voice */
  lastLatency: number | null
  /** ms from sending to the first streamed sentence from the server */
  lastServerMs: number | null
  latencies: number[]
  end: boolean
  error: string | null
  /** the server's own message when it stopped a lesson (e.g. today's mission already done) */
  errorMessage: string | null
  startedAt: number
  /** Ms. Kim's notes, written back to memory after the lesson */
  notes: LessonNotes | null
  saving: boolean
  saveError: boolean
  /** Phase 11: what kind of lesson, which picture, the student's level, and a placement result */
  lessonType: string
  pictureId: string | null
  level: string | null
  placement: { level: string; reason: string } | null
  /** what a daily mission practises (Phase 13) */
  missionFocus: string | null
  /** streak/badges awarded by the lesson just finished */
  habit: { streak: number; newBadges: string[] } | null
  /** how far through the lesson we are (e.g. question 2 of 6) */
  turnNo: number
  turnTotal: number
  /** a notice from the server, e.g. 'demoVoiceOff' when the shared demo's daily voice budget is used up */
  notice: string | null
}

export interface LessonNotes {
  summary: string
  improved: string
  needsWork: string
  nextGoal: string
  newPhrase: string
}

const initial: LessonState = {
  active: false, phase: 'idle', turns: [], corrections: [], score: 0, hints: [], interim: '',
  lastLatency: null, lastServerMs: null, latencies: [], end: false, error: null, errorMessage: null,
  startedAt: 0, notes: null, saving: false, saveError: false,
  lessonType: 'unit', pictureId: null, level: null, placement: null, missionFocus: null, habit: null, notice: null,
  turnNo: 0, turnTotal: 0,
}

let state: LessonState = initial
const listeners = new Set<() => void>()
function set(patch: Partial<LessonState> | ((s: LessonState) => Partial<LessonState>)) {
  state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) }
  listeners.forEach((l) => l())
}
export const getLesson = () => state
export function useLesson<T>(select: (s: LessonState) => T): T {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => select(state),
  )
}

type StreamEvent =
  | { type: 'fix'; better: string; why: string }
  | { type: 'ok' }
  | { type: 'say'; id?: number; text: string; audio?: string | null; stream?: boolean }
  | { type: 'sayChunk'; id: number; audio: string }
  | { type: 'sayClip'; id: number; audio: string | null }
  | { type: 'sayEnd'; id: number }
  | { type: 'hints'; items: string[] }
  | { type: 'notice'; code: string }
interface TurnResult { end: boolean; turn: number; total?: number; ms: { first: number; total: number }; filtered?: boolean; level?: string; notice?: string }

const teacherTurn = httpsCallable<object, TurnResult, StreamEvent>(functions, 'teacherTurn')
const saySlowerFn = httpsCallable<{ text: string }, { audio: string | null; ms: number; notice?: string }>(functions, 'saySlower')
const finishLessonFn = httpsCallable<object, { lessonId: string; notes: LessonNotes; placement: { level: string; reason: string } | null; habit: { streak: number; newBadges: string[] } | null }>(functions, 'finishLesson')

/** How the last answers went, for live difficulty (Phase 11). */
function perf() {
  const st = state.turns.filter((t) => t.who === 'student').slice(-3)
  const last = st[st.length - 1]
  return { ok: st.filter((t) => t.ok).length, fix: st.filter((t) => t.fix).length, lastWords: last ? last.text.split(/\s+/).filter(Boolean).length : 0 }
}

let teacher: Teacher | null = null
// The lesson must never lock on the voice: once a reply's text is complete the student may answer at once, and if the
// voice still hasn't finished a few seconds after it reasonably should have (autoplay blocked, a stream that never
// ends), the turn is handed to the student anyway. A reply that never arrives at all ends in a visible error.
let voiceWatchdog: ReturnType<typeof setTimeout> | null = null
let replyWatchdog: ReturnType<typeof setTimeout> | null = null
const clearWatchdogs = () => {
  if (voiceWatchdog) clearTimeout(voiceWatchdog)
  if (replyWatchdog) clearTimeout(replyWatchdog)
  voiceWatchdog = replyWatchdog = null
}
/** How long reading `text` aloud should take, plus a margin (about 2.5 words a second, at least 4 s). */
export function voiceGraceMs(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length
  return Math.max(4000, Math.round((words / 2.5) * 1000) + 3000)
}
/** Longest wait for any of a reply's text before the lesson shows an error and lets the student try again. */
export const REPLY_TIMEOUT_MS = 30_000
// The reply being streamed: a newer turn (the student interrupted) supersedes it, and "your turn" waits until it's in.
let turnSeq = 0
let streaming = false
// One generation per lesson: a delayed stream, voice response or save from an earlier lesson (or a signed-out
// user) checks this and is dropped instead of touching the next lesson's state.
let lessonGen = 0
let lessonKey = ''
export function getTeacher(): Teacher {
  if (!teacher) {
    teacher = createBrowserTeacher()
    teacher.onIdle = () => {
      if (!state.active) return
      if (streaming) return // the voice caught up with a slow stream: more sentences are still coming
      if (state.end) finish()
      else if (state.phase === 'speaking') {
        set({ phase: 'listening' })
        teacher!.setMood('listening')
      }
    }
  }
  return teacher
}

/** Wake the teacher's server when the student walks into the classroom (SPEC section 7: speed). */
let warmedAt = 0
export function warmTeacher() {
  if (Date.now() - warmedAt < 60_000) return
  warmedAt = Date.now()
  teacherTurn({ warm: true }).catch(() => (warmedAt = 0))
}

// Blocked (flagged) turns never go back to the model in the history.
const history = () =>
  state.turns.filter((t) => t.text && !t.flagged).map((t) => ({ role: t.who, text: t.text }))

async function runTurn(payload: object, isStudentTurn: boolean) {
  const t = getTeacher()
  const sentAt = performance.now()
  const gen = lessonGen
  const mine = () => gen === lessonGen && state.active
  let firstVoice = 0
  t.onSpeechStart = () => {
    if (!mine()) return
    if (!firstVoice) {
      firstVoice = performance.now() - sentAt
      set((s) => ({ lastLatency: Math.round(firstVoice), latencies: [...s.latencies, Math.round(firstVoice)], phase: 'speaking' }))
    }
  }
  const seq = ++turnSeq
  streaming = true
  clearWatchdogs()
  // No text at all after REPLY_TIMEOUT_MS: drop this reply (late sentences are ignored) and let the student retry.
  replyWatchdog = setTimeout(() => {
    if (seq !== turnSeq || !mine()) return
    const got = state.turns[idx]?.text
    if (got) return
    turnSeq++
    streaming = false
    t.stop()
    set({ error: 'teacherError', errorMessage: null, phase: 'listening' })
    t.setMood('neutral')
  }, REPLY_TIMEOUT_MS)
  // This reply's own bubble (and the student line before it), so a late sentence never lands in a newer bubble.
  const idx = state.turns.length
  set((s) => ({ turns: [...s.turns, { who: 'teacher', text: '' }], hints: [] }))
  const appendTeacher = (text: string) => {
    if (!mine()) return
    set((s) => {
      const turns = s.turns.slice()
      const cur = turns[idx]
      if (!cur || cur.who !== 'teacher') return {} // the lesson was left while a reply was still arriving
      turns[idx] = { ...cur, text: cur.text ? `${cur.text} ${text}` : text }
      return { turns }
    })
  }
  const markStudent = (patch: Partial<Turn>) => {
    if (!mine()) return
    set((s) => {
      const turns = s.turns.slice()
      const i = idx - 1
      if (i >= 0 && turns[i]?.who === 'student') turns[i] = { ...turns[i], ...patch }
      return { turns }
    })
  }

  try {
    const { stream, data } = await teacherTurn.stream({ ...payload, voice: true, lessonType: state.lessonType, pictureId: state.pictureId, missionFocus: state.missionFocus, perf: perf() })
    data.catch(() => undefined) // errors surface through the stream below; don't leave this promise unhandled
    for await (const ev of stream) {
      if (seq !== turnSeq || !mine()) break // the student moved on or left the lesson: drop the rest of this reply
      if (ev.type === 'say') {
        if (!state.lastServerMs || state.phase === 'thinking' || state.phase === 'starting') set({ lastServerMs: Math.round(performance.now() - sentAt) })
        appendTeacher(ev.text)
        if (ev.stream) t.streamStart(ev.id ?? 0, ev.text)
        else t.speak({ text: ev.text, audio: ev.audio })
      } else if (ev.type === 'sayChunk') {
        t.streamChunk(ev.id, ev.audio)
      } else if (ev.type === 'sayClip') {
        t.streamClip(ev.id, ev.audio)
      } else if (ev.type === 'sayEnd') {
        t.streamEnd(ev.id)
      } else if (ev.type === 'fix' && isStudentTurn) {
        const said = state.turns[idx - 1]?.text ?? ''
        markStudent({ fix: { better: ev.better, why: ev.why } })
        set((s) => ({ corrections: [...s.corrections, { said, better: ev.better, why: ev.why }], score: s.score + 4 }))
        void play('wrong', 0.22)
        t.setMood('neutral')
        t.gesture('point')
      } else if (ev.type === 'ok' && isStudentTurn) {
        markStudent({ ok: true })
        set((s) => ({ score: s.score + 10 }))
        void play('correct', 0.45)
        teacherBody.praisedAt = performance.now()
        t.setMood('happy')
        t.gesture('nod')
      } else if (ev.type === 'hints') {
        set({ hints: ev.items })
      } else if (ev.type === 'notice') {
        set({ notice: ev.code })
      }
    }
    if (seq !== turnSeq || !mine()) return
    const result = await data
    if (seq !== turnSeq || !mine()) return
    if (result.filtered && isStudentTurn) markStudent({ flagged: true })
    set({ end: result.end, level: result.level ?? state.level, turnNo: result.turn, turnTotal: result.total ?? state.turnTotal, notice: result.notice ?? state.notice })
    streaming = false
    if (replyWatchdog) clearTimeout(replyWatchdog)
    replyWatchdog = null
    if (t.idle) {
      // The voice already finished while the last sentences were arriving: hand over now.
      if (result.end) finish()
      else if (state.phase === 'speaking' || state.phase === 'thinking' || state.phase === 'starting') {
        set({ phase: 'listening' })
        t.setMood('listening')
      }
    } else {
      // The text is complete but the voice is still going (or never started): the student can answer right away
      // (Send and Talk work while she is "talking"; answering interrupts her), and if the voice hasn't finished well
      // after it should have, hand the turn over and stop the stuck audio.
      if (state.phase === 'thinking' || state.phase === 'starting') set({ phase: 'speaking' })
      const text = state.turns[idx]?.text ?? ''
      voiceWatchdog = setTimeout(() => {
        if (seq !== turnSeq || !mine() || t.idle) return
        console.warn('[lesson] the voice did not finish in time; handing the turn to the student')
        t.stop()
        if (result.end) finish()
        else if (state.phase === 'speaking' || state.phase === 'thinking' || state.phase === 'starting') {
          set({ phase: 'listening' })
          t.setMood('listening')
        }
      }, voiceGraceMs(text))
    }
  } catch (e) {
    if (seq !== turnSeq || !mine()) return
    streaming = false
    clearWatchdogs()
    console.error(e)
    const err = e as { code?: string; message?: string }
    const stopped = err.code === 'functions/resource-exhausted'
    // The server's message already says it clearly ("used this month's AI allowance", "today's mission is done").
    // Signed in but refused as unauthenticated: the App Check bot test failed for this browser (not a lesson problem).
    const unverified = err.code === 'functions/unauthenticated'
    set({ error: stopped ? 'capReached' : unverified ? 'errVerify' : 'teacherError', errorMessage: stopped ? pickLang(err.message?.replace(/^Firebase: /, '') ?? '') || null : null, phase: 'listening' })
    t.setMood('neutral')
  }
}

export async function startLesson(lessonType = 'unit', pictureId: string | null = null, missionFocus: string | null = null) {
  if (state.active) return
  lessonGen++
  lessonKey = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  unlockAudio() // called from the click / key press that starts the lesson
  unlockSound()
  void play('bell', 0.4)
  startRoomTone()
  duckMusic(true)
  const t = getTeacher()
  t.stop()
  set({ ...initial, active: true, phase: 'starting', startedAt: Date.now(), lessonType, pictureId, missionFocus })
  t.setMood('neutral')
  t.gesture('wave')
  await runTurn({ start: true }, false)
}

export async function sendStudentText(raw: string, spokeMs = 0) {
  const text = raw.trim()
  if (!text || !state.active || state.phase === 'thinking' || state.phase === 'done') return
  unlockAudio()
  const t = getTeacher()
  t.stop() // the student may interrupt
  const past = history()
  set((s) => ({ turns: [...s.turns, { who: 'student', text, ...(spokeMs > 0 ? { spokeMs } : {}) }], phase: 'thinking', interim: '', error: null, hints: [] }))
  t.setMood('thinking')
  await runTurn({ text, history: past }, true)
}

export function setRecording(on: boolean, interim = '') {
  if (!state.active) return
  set({ phase: on ? 'recording' : state.phase === 'recording' ? 'listening' : state.phase, interim })
  getTeacher().setMood(on ? 'listening' : state.phase === 'recording' ? 'neutral' : 'neutral')
}

export function setInterim(interim: string) {
  set({ interim })
}

function finish() {
  if (state.phase === 'done') return
  void play('correct', 0.3) // a soft chime as the scorecard appears
  set({ phase: 'done' })
  getTeacher().setMood('happy')
  getTeacher().gesture('wave')
  void saveLesson()
}

/** The teacher writes back to memory what improved, what still needs work and the next goal (SPEC section 7).
 *  One lesson key per lesson makes retries idempotent; a late answer never lands in a newer lesson or after sign-out. */
async function saveLesson() {
  const gen = lessonGen
  const key = lessonKey
  const turns = state.turns.filter((t) => t.text)
  if (!turns.some((t) => t.who === 'student') || state.saving || state.notes) return
  set({ saving: true, saveError: false })
  try {
    const r = await finishLessonFn({
      turns: turns.map((t) => ({ who: t.who, text: t.text, ...(t.fix ? { fix: t.fix } : {}), ...(t.ok ? { ok: true } : {}), ...(t.flagged ? { flagged: true } : {}), ...(t.spokeMs ? { spokeMs: t.spokeMs } : {}) })),
      score: state.score,
      startedAt: state.startedAt,
      lessonType: state.lessonType,
      latencies: state.latencies,
      lessonKey: key,
    })
    if (gen !== lessonGen || !state.active) return // the lesson was left or a new one started while saving
    set({ notes: r.data.notes, placement: r.data.placement ?? null, level: r.data.placement?.level ?? state.level, habit: r.data.habit ?? null, saving: false })
  } catch (e) {
    if (gen !== lessonGen || !state.active) return
    console.error(e)
    set({ saving: false, saveError: true })
  }
}

/** "End lesson": show the scorecard (and save) if the student said anything; otherwise just leave. */
export function endLesson() {
  if (!state.active) return
  if (state.turns.some((t) => t.who === 'student')) {
    getTeacher().stop()
    finish()
  } else leaveLesson()
}

export function retrySave() {
  void saveLesson()
}

/** The teacher's latest sentence (for the "Say it slower" button). */
export function lastTeacherText(): string {
  for (let i = state.turns.length - 1; i >= 0; i--) {
    const t = state.turns[i]
    if (t.who === 'teacher' && t.text.trim()) return t.text.trim()
  }
  return ''
}

/** Repeat the teacher's last sentence more slowly, in her own voice. */
export async function saySlower() {
  const text = lastTeacherText()
  if (!text || state.phase !== 'listening' || state.end) return
  const gen = lessonGen
  unlockAudio()
  const t = getTeacher()
  t.stop()
  try {
    const r = await saySlowerFn({ text: text.slice(-400) })
    // A slow "Say it slower" answer must never speak into a lesson that has ended or a new lesson.
    if (gen !== lessonGen || !state.active) return
    if (r.data.notice) set({ notice: r.data.notice })
    if (r.data.audio) t.speak({ text, audio: r.data.audio })
  } catch (e) {
    console.error(e)
  }
}

export function leaveLesson() {
  lessonGen++ // invalidate every in-flight stream, voice response and save from this lesson
  turnSeq++
  streaming = false
  stopRoomTone()
  duckMusic(false)
  getTeacher().stop()
  getTeacher().setMood('neutral')
  set({ ...initial })
}
