import { useCallback, useEffect, useRef, useState } from 'react'
import { useAcademy } from '../lib/academy'
import { useT } from '../lib/i18n'
import { levelName } from '../../functions/src/levels'
import { doc, onSnapshot } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { useSession } from '../lib/session'
import { getLesson, lastTeacherText, leaveLesson, retrySave, saySlower, sendStudentText, setInterim, setRecording, startLesson, useLesson } from './lesson'
import { canListen, PushToTalk } from './voice'
import { usePhone } from '../lib/useMedia'
import { Picture } from './pictures'

const ptt = new PushToTalk()

/** Hold to talk (button or Space). Releasing sends right away. Stable callbacks so the Space listeners attach once. */
function useTalk() {
  const [micError, setMicError] = useState<string | null>(null)
  const down = useRef(false)
  const begin = useCallback(() => {
    if (down.current || !canListen()) return
    const s = getLesson()
    if (!s.active || s.phase === 'thinking' || s.phase === 'starting' || s.phase === 'done') return
    down.current = true
    setMicError(null)
    ptt.onInterim = (t) => setInterim(t)
    ptt.onError = (e) => setMicError(e)
    if (ptt.start()) setRecording(true)
    else down.current = false
  }, [])
  const end = useCallback(() => {
    if (!down.current) return
    down.current = false
    const text = ptt.finish()
    setRecording(false)
    if (text) void sendStudentText(text, ptt.lastMs)
  }, [])
  return { begin, end, micError }
}

export function LessonUI() {
  const phone = usePhone()
  const { t, lang } = useT()
  const { teacherName } = useAcademy()
  const s = useLesson((x) => x)
  const talk = useTalk()
  const [typed, setTyped] = useState('')
  const boardEnd = useRef<HTMLDivElement>(null)
  const voiceIn = canListen()
  const { profile } = useSession()
  // What Ms. Kim remembers about this student, shown on the board (the star of the lesson, visible before she speaks).
  const [memory, setMemory] = useState<{ goals?: string[]; mistakes?: string[]; interests?: string[]; nextGoal?: string } | null>(null)
  useEffect(() => {
    const sid = profile?.studentId
    if (!sid || !s.active) return
    return onSnapshot(doc(db, 'memory', sid), (d) => setMemory(d.exists() ? (d.data() as typeof memory) : null), () => undefined)
  }, [profile?.studentId, s.active])

  // Hold Space to talk (not while typing in the answer box). Cross-platform: the key is matched by code or key,
  // auto-repeat and the browser's space-to-scroll (and space-presses-a-focused-button) are blocked on every
  // keydown including repeats, and the hold always ends on keyup, window blur or tab hide so the mic can never
  // stay on. Browsers without speech recognition (e.g. Firefox) say so plainly instead of ignoring Space.
  useEffect(() => {
    const typing = (e: KeyboardEvent) => (e.target as HTMLElement)?.closest?.('input, textarea, select, [contenteditable="true"]')
    const isSpace = (e: KeyboardEvent) => e.code === 'Space' || e.key === ' '
    // A control reached with the keyboard (Tab, so it shows a focus ring) keeps its normal Space activation; after a
    // mouse click or tap Space still means "talk". The Talk button itself always talks.
    const keyboardControl = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      return !!el?.closest?.('button, a, summary, [role="button"]') && !el.closest('[data-testid="talk-btn"]') && !!el.matches?.(':focus-visible')
    }
    const kd = (e: KeyboardEvent) => {
      if (!isSpace(e) || typing(e) || keyboardControl(e)) return
      e.preventDefault()
      if (e.repeat) return
      talk.begin()
    }
    const ku = (e: KeyboardEvent) => {
      if (!isSpace(e) || typing(e) || keyboardControl(e)) return
      e.preventDefault()
      talk.end()
    }
    const release = () => talk.end()
    window.addEventListener('keydown', kd)
    window.addEventListener('keyup', ku)
    window.addEventListener('blur', release)
    document.addEventListener('visibilitychange', release)
    return () => {
      window.removeEventListener('keydown', kd)
      window.removeEventListener('keyup', ku)
      window.removeEventListener('blur', release)
      document.removeEventListener('visibilitychange', release)
    }
  }, [talk.begin, talk.end])

  useEffect(() => {
    boardEnd.current?.scrollIntoView({ block: 'end' })
  }, [s.turns, s.interim])

  if (!s.active) return null
  const busy = s.phase === 'thinking' || s.phase === 'starting'
  const send = (text: string) => {
    void sendStudentText(text)
    setTyped('')
    // Let go of the answer box after sending, so holding Space talks again instead of typing spaces.
    ;(document.activeElement as HTMLElement | null)?.blur?.()
  }
  // What the student should do next, true to their device: a phone has no Space bar, and Firefox has no voice input.
  const phaseLabel = s.phase !== 'listening' ? t(`phase.${s.phase}`) : !voiceIn ? t('yourTurnType') : phone ? t('yourTurnTalk') : t('phase.listening')

  return (
    <div className="pointer-events-none absolute inset-0">
      {/* AI label in the close-up */}
      <div className="absolute left-3 top-[88px] rounded-xl bg-indigo-600 px-3 py-1.5 text-white shadow-lg sm:left-4 sm:top-24 sm:px-4 sm:py-2">
        <div data-testid="teacher-name" className="text-base font-bold sm:text-lg">{teacherName}</div>
        <div className="text-xs font-semibold uppercase tracking-wide opacity-90">🤖 {t('aiTeacherBadge')}</div>
      </div>

      {/* Status + speed */}
      <div className="absolute right-2 top-[88px] flex flex-col items-end gap-2 sm:left-4 sm:top-48 sm:items-start sm:portrait:left-[228px] sm:portrait:right-auto sm:portrait:top-24 sm:portrait:items-start">
        <span data-testid="lesson-phase" data-phase={s.phase} className="w-fit rounded-full bg-black/60 px-3 py-1 text-sm text-white">
          {phaseLabel}
        </span>
        {s.lastLatency !== null && (
          <span data-testid="latency" className="w-fit rounded-full bg-emerald-600/90 px-3 py-1 text-sm font-semibold text-white">
            ⚡ {t('replyIn')} {(s.lastLatency / 1000).toFixed(1)}s
          </span>
        )}
      </div>

      {/* The board: transcript, corrections, running score */}
      <div className="pointer-events-auto absolute bottom-40 right-4 top-20 flex w-[38%] max-w-xl flex-col rounded-2xl border-8 border-amber-800 bg-[#1f3d33] p-4 text-white shadow-2xl max-sm:inset-x-2 max-sm:bottom-[212px] max-sm:top-auto max-sm:h-[32%] max-sm:w-auto max-sm:max-w-none max-sm:border-4 max-sm:p-3 short:inset-x-auto short:right-2 short:top-[70px] short:bottom-[128px] short:h-auto short:w-[40%] short:border-4 short:p-2">
        <div className="mb-2 flex items-center justify-between">
          <div>
            <div className="font-bold tracking-wide text-emerald-100">{t('board')}</div>
            <div data-testid="lesson-meta" className="text-[11px] text-emerald-200/80">
              {t(`lt.${s.lessonType}` as 'lt.unit')}{s.level ? ` · ${t('level')} ${levelName(s.level, lang)}` : ''}
              {s.turnTotal > 0 && s.phase !== 'done' ? ` · ${t('question')} ${Math.min(s.turnNo + 1, s.turnTotal)}/${s.turnTotal}` : ''}
            </div>
          </div>
          <div data-testid="score" className="rounded-lg bg-amber-300 px-3 py-1 font-extrabold text-slate-900">
            {t('score')} {s.score}
          </div>
        </div>
        {(memory?.nextGoal || memory?.goals?.length || memory?.mistakes?.length || memory?.interests?.length) ? (
          <div data-testid="remembers" className="mb-2 shrink-0 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs text-emerald-50">
            <div className="font-semibold text-amber-200">🧠 {t('remembers')}</div>
            <div className="mt-1 space-y-0.5">
              {(memory.nextGoal || memory.goals?.[0]) && (
                <div><span className="font-semibold text-emerald-200">{t('remembersGoal')}:</span> {memory.nextGoal || memory.goals?.[0]}</div>
              )}
              {!!memory.mistakes?.length && (
                <div><span className="font-semibold text-amber-200">{t('remembersWorking')}:</span> {memory.mistakes.slice(0, 2).join(' · ')}</div>
              )}
              {!!memory.interests?.length && (
                <div><span className="font-semibold text-sky-200">{t('remembersLikes')}:</span> {memory.interests.slice(0, 4).join(', ')}</div>
              )}
            </div>
          </div>
        ) : null}
        {s.lessonType === 'picture' && s.pictureId && (
          <div data-testid="board-picture" className="mb-2 h-36 shrink-0 overflow-hidden rounded-lg border-4 border-amber-100 bg-white">
            <Picture id={s.pictureId} />
          </div>
        )}
        <div data-testid="transcript" role="log" aria-live="polite" aria-label={t('board')} className="flex-1 space-y-2 overflow-y-auto pr-1 font-sans text-[15px] leading-snug">
          {s.turns.map((turn, i) => (
            <div key={i} className={turn.who === 'teacher' ? 'text-emerald-50' : 'text-sky-200'}>
              <span className="mr-1 font-bold opacity-80">{turn.who === 'teacher' ? `${teacherName}:` : `${t('you')}:`}</span>
              {turn.text || <span className="animate-pulse opacity-60">…</span>}
              {turn.ok && <span className="ml-1">✅</span>}
              {turn.fix && (
                <div data-testid="correction" className="mt-1.5 rounded-lg bg-amber-300/20 px-2.5 py-2 text-amber-50 ring-1 ring-amber-300/40">
                  <div className="text-[11px] font-bold uppercase tracking-wide text-rose-200">{t('correctionOriginal')}</div>
                  <div className="text-rose-200 line-through decoration-rose-300/80">{turn.text}</div>
                  <div className="mt-1 text-[11px] font-bold uppercase tracking-wide text-emerald-200">{t('correctionBetter')}</div>
                  <div className="font-bold text-emerald-100">✏️ {turn.fix.better}</div>
                  {turn.fix.why && (
                    <div className="mt-1 text-xs text-amber-100"><span className="font-semibold">{t('correctionWhy')}:</span> {turn.fix.why}</div>
                  )}
                </div>
              )}
            </div>
          ))}
          {s.phase === 'recording' && <div className="italic text-sky-200/80">🎤 {s.interim || t('listeningDots')}</div>}
          <div ref={boardEnd} />
        </div>
        {s.corrections.length > 0 && (
          <div className="mt-2 border-t border-white/20 pt-2 text-sm">
            <div className="mb-1 font-semibold text-amber-200">
              {t('corrections')} ({s.corrections.length})
            </div>
            {/* The fixed sentence is the point: it wraps instead of being cut off. Phones show only the latest one. */}
            {s.corrections.slice(-3).map((c, i, all) => (
              <div key={i} className={`mb-1 leading-snug last:mb-0 ${i < all.length - 1 ? 'max-sm:hidden short:hidden' : ''}`}>
                <span className="text-red-300/90 line-through decoration-red-300/60">{c.said}</span>
                <span className="block font-semibold text-emerald-200"><span aria-hidden="true">→ </span>{c.better}</span>
                {c.why && <span className="block text-xs text-amber-100/90">{c.why}</span>}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Controls */}
      {s.phase !== 'done' && (
        <div className="pointer-events-auto absolute inset-x-0 bottom-[calc(1rem+env(safe-area-inset-bottom))] mx-auto flex w-[min(900px,95%)] flex-col items-center gap-2">
          {s.phase === 'listening' && !s.end && lastTeacherText() && (
            <button data-testid="say-slower" onClick={() => void saySlower()} className="pointer-events-auto rounded-full bg-white/90 px-3 py-1 text-sm font-semibold text-indigo-700 shadow hover:bg-white">
              🔁 {t('saySlower')}
            </button>
          )}
          {s.hints.length > 0 && (
            <div className="flex flex-wrap justify-center gap-2">
              {s.hints.map((h) => (
                <button key={h} disabled={busy} onClick={() => send(h)} data-testid="hint"
                  className="rounded-full bg-white/90 px-3 py-1.5 text-sm text-slate-800 shadow hover:bg-white disabled:opacity-50">
                  {h}
                </button>
              ))}
            </div>
          )}
          {!voiceIn && (
            <div data-testid="no-voice-hint" className="rounded-full bg-white/90 px-3 py-1 text-center text-xs font-semibold text-slate-700 shadow">
              🎤 {t('noVoiceInput')}
            </div>
          )}
          <div className="flex w-full items-center gap-2 rounded-2xl bg-white/90 p-2 shadow-lg">
            <button
              data-testid="talk-btn"
              disabled={!voiceIn || busy}
              title={voiceIn ? t('holdToTalk') : t('noVoiceInput')}
              onPointerDown={talk.begin}
              onPointerUp={talk.end}
              onPointerLeave={talk.end}
              onPointerCancel={talk.end}
              onLostPointerCapture={talk.end}
              onContextMenu={(e) => e.preventDefault()}
              className={`shrink-0 touch-none select-none rounded-xl px-3 py-3 font-bold text-white shadow sm:px-5 ${s.phase === 'recording' ? 'bg-red-500' : 'bg-orange-500 hover:bg-orange-600'} disabled:bg-slate-400`}
            >
              🎤 {s.phase === 'recording' ? t('release') : t('talk')}
            </button>
            <form className="flex flex-1 gap-2" onSubmit={(e) => (e.preventDefault(), send(typed))}>
              <input
                data-testid="type-box"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Escape') (e.currentTarget as HTMLInputElement).blur() }}
                placeholder={phone || !voiceIn ? t('typeHere') : t('typeOrSpace')}
                className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 outline-none focus:border-orange-400"
              />
              <button data-testid="send" disabled={busy || !typed.trim()} className="shrink-0 rounded-xl bg-slate-800 px-3 py-2 font-semibold text-white disabled:opacity-40 sm:px-4">
                {t('send')}
              </button>
            </form>
          </div>
          {s.notice === 'demoVoiceOff' && !s.error && (
        <div data-testid="demo-voice-notice" className="pointer-events-auto rounded bg-amber-500/95 px-3 py-1 text-center text-sm font-semibold text-white shadow">
          {t('demoVoiceOff')}
        </div>
      )}
      {(talk.micError || s.error) && <div data-testid="lesson-error" className="rounded bg-red-600/90 px-3 py-1 text-sm text-white">{talk.micError ? `${t('micProblem')} (${talk.micError})` : s.errorMessage ?? (s.error === 'capReached' ? t('capReached') : s.error === 'errVerify' ? t('errVerify') : t('teacherError'))}</div>}
        </div>
      )}

      {/* Scorecard */}
      {s.phase === 'done' && (
        <div data-testid="scorecard" className="pointer-events-auto absolute bottom-6 left-4 max-h-[calc(100%-5rem)] w-[min(560px,55%)] overflow-y-auto rounded-2xl bg-white p-5 text-slate-800 shadow-2xl max-sm:inset-x-2 max-sm:bottom-2 max-sm:max-h-[calc(100%-4.5rem)] max-sm:w-auto max-sm:p-4">
          <div className="text-xl font-extrabold">{t('lessonDone')} 🎉</div>
          {/* celebration confetti (pure CSS, Phase 14) */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl">
            {Array.from({ length: 18 }, (_, i) => (
              <span key={i} className="confetti" style={{ left: `${(i * 53) % 100}%`, animationDelay: `${(i % 6) * 0.12}s`, background: ['#f97316', '#22c55e', '#3b82f6', '#eab308', '#ec4899'][i % 5] }} />
            ))}
          </div>
          {s.habit && (
            <div data-testid="habit-result" className="mt-2 rounded-xl bg-orange-50 p-2 text-sm">
              🔥 {s.habit.streak} {t('streakLabel')}
              {s.habit.newBadges.length > 0 && <span className="ml-2">{s.habit.newBadges.map((b) => t(`badge.${b}` as 'badge.first-mission')).join(' · ')}</span>}
            </div>
          )}
          {s.placement && (
            <div data-testid="placement-result" className="mt-2 rounded-xl bg-indigo-600 p-3 text-white">
              <div className="text-xs uppercase tracking-wide opacity-80">{t('yourLevel')}</div>
              <div className="text-2xl font-extrabold">{levelName(s.placement.level, lang)}</div>
              <div className="text-xs opacity-90">{s.placement.reason}</div>
            </div>
          )}
          <div className="mt-2 grid grid-cols-3 gap-2 text-center">
            <Stat label={t('score')} value={s.score} />
            <Stat label={t('goodSentences')} value={s.turns.filter((x) => x.ok).length} />
            <Stat label={t('corrections')} value={s.corrections.length} />
          </div>
          <div className="mt-1 text-center text-[11px] text-slate-500">{t('pointsNote')}</div>
          {s.latencies.length > 0 && (
            <div className="mt-2 text-center text-xs text-slate-500">
              ⚡ {t('avgReply')} {(s.latencies.reduce((a, b) => a + b, 0) / s.latencies.length / 1000).toFixed(1)}s
            </div>
          )}
          {/* The best recap is the student's own sentences, fixed: read them aloud once more. */}
          {s.corrections.length > 0 && (
            <div data-testid="say-again" className="mt-3 rounded-xl bg-emerald-50 p-3 text-sm ring-1 ring-emerald-100">
              <div className="mb-1.5 font-bold text-emerald-800">🗣️ {lang === 'ko' ? '고친 문장을 한 번 더 소리 내어 말해 보세요' : 'Say these once more, out loud'}</div>
              <ul className="space-y-1.5">
                {s.corrections.slice(-3).map((c, i) => (
                  <li key={i} className="leading-snug">
                    <span className="block text-xs text-slate-400 line-through">{c.said}</span>
                    <span className="block font-semibold text-emerald-900">{c.better}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div data-testid="notes" className="mt-3 rounded-xl bg-indigo-50 p-3 text-sm">
            <div className="mb-1 font-bold text-indigo-700">📝 {t('teacherNotes')}</div>
            {s.notes ? (
              <ul className="space-y-1">
                <li><span className="font-semibold">{t('notesToday')}:</span> {s.notes.summary}</li>
                <li><span className="font-semibold text-emerald-700">{t('notesImproved')}:</span> {s.notes.improved}</li>
                <li><span className="font-semibold text-amber-700">{t('notesNeedsWork')}:</span> {s.notes.needsWork}</li>
                <li><span className="font-semibold text-indigo-700">{t('notesNextGoal')}:</span> {s.notes.nextGoal}</li>
                <li className="pt-1 text-xs text-slate-500">✅ {t('savedToMemory')}</li>
              </ul>
            ) : s.saveError ? (
              <div className="text-red-600">
                {t('saveFailed')} <button className="underline" onClick={retrySave}>{t('tryAgain')}</button>
              </div>
            ) : (
              <div className="animate-pulse text-slate-500">{t('writingNotes')}</div>
            )}
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button data-testid="new-lesson" disabled={s.saving} onClick={() => { const lt = s.lessonType === 'placement' ? 'unit' : s.lessonType; const pic = s.pictureId; leaveLesson(); void startLesson(lt, pic) }} className="rounded-xl bg-orange-500 px-4 py-2 font-semibold text-white disabled:opacity-50">{t('again')}</button>
            <button data-testid="close-scorecard" onClick={leaveLesson} className="rounded-xl bg-slate-800 px-4 py-2 font-semibold text-white">{t('close')}</button>
          </div>
        </div>
      )}

    </div>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl bg-slate-100 p-2">
      <div className="text-2xl font-extrabold">{value}</div>
      <div className="text-xs text-slate-500">{label}</div>
    </div>
  )
}
