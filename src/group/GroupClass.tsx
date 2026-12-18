import { friendlyError } from '../lib/errors'
import { collection, doc, onSnapshot, orderBy, query, Timestamp, type DocumentData } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { useEffect, useRef, useState } from 'react'
import { db, functions } from '../lib/firebase'
import { useT } from '../lib/i18n'
import { useAcademy } from '../lib/academy'
import { useSession } from '../lib/session'
import { getTeacher } from '../teacher/lesson'
import { unlockAudio } from '../teacher/voice'

type Doc = DocumentData & { id: string }
const joinFn = httpsCallable<object, { sessionId: string }>(functions, 'groupJoin')
const leaveFn = httpsCallable<object, { ok: boolean }>(functions, 'groupLeave')
const turnFn = httpsCallable<object, { reply: string; audio: string | null; turnUid: string }>(functions, 'groupTurn', { timeout: 60000 })
const endFn = httpsCallable<object, { saved: number }>(functions, 'groupEnd', { timeout: 120000 })

/** The live group class (SPEC Phase 15): up to 6 students in the classroom, Ms. Kim runs turn-taking and a group score. */
export function GroupClass({ onClose }: { onClose: () => void }) {
  const { t, lang } = useT()
  // The student's own class teacher (each class has its AI teacher; the academy's settings name the default one).
  const academy = useAcademy()
  const { profile } = useSession()
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [sess, setSess] = useState<Doc | null>(null)
  const [turns, setTurns] = useState<Doc[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const end = useRef<HTMLDivElement>(null)
  const joined = useRef(false)

  useEffect(() => {
    unlockAudio()
    joinFn({})
      .then((r) => {
        joined.current = true
        setSessionId(r.data.sessionId)
      })
      .catch((e: Error) => setErr(friendlyError(e, t)))
    return () => {
      if (joined.current) void leaveFn({ sessionId }).catch(() => undefined)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!sessionId) return
    const u1 = onSnapshot(doc(db, 'groupSessions', sessionId), (d) => setSess(d.exists() ? { id: d.id, ...d.data() } : null), (e) => setErr(friendlyError(e, t)))
    const u2 = onSnapshot(query(collection(db, 'groupSessions', sessionId, 'turns'), orderBy('at')), (s) => setTurns(s.docs.map((d) => ({ id: d.id, ...d.data() }))), (e) => setErr(friendlyError(e, t)))
    return () => (u1(), u2())
  }, [sessionId])

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [turns])

  const me = profile?.uid ?? ''
  const participants: { uid: string; name: string }[] = sess?.participants ?? []
  const myTurn = sess?.turnUid === me
  const score: Record<string, number> = sess?.score ?? {}
  const total = Object.values(score).reduce((a, b) => a + b, 0)

  const send = async (payload: object) => {
    if (!sessionId) return
    setBusy(true)
    setErr(null)
    try {
      const r = (await turnFn({ sessionId, voice: true, ...payload })).data
      // Only the student who spoke hears the reply in Ms. Kim's voice; others read it.
      const teacher = getTeacher()
      if (r.audio) teacher.speak({ text: r.reply, audio: r.audio })
      else teacher.speak(r.reply)
    } catch (e) {
      setErr(friendlyError(e, t))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div data-testid="group-class" className="pointer-events-auto absolute bottom-4 right-4 top-20 flex w-[min(420px,92vw)] flex-col rounded-2xl bg-white shadow-2xl">
      <div className="flex items-center justify-between rounded-t-2xl bg-indigo-600 px-4 py-3 text-white">
        <div>
          <div className="font-bold">👥 {t('groupClass')}</div>
          <div className="text-xs opacity-90">{t('groupScore')}: {total} · {participants.length}/6</div>
        </div>
        <div className="flex gap-1">
          <button data-testid="group-end" onClick={() => void endFn({ sessionId }).then(onClose, () => undefined)} className="rounded-lg bg-white/20 px-2 py-1 text-xs">{t('endClass')}</button>
          <button data-testid="panel-close" aria-label="Close" onClick={() => { void leaveFn({ sessionId }).catch(() => undefined); onClose() }} className="rounded-lg bg-white/20 px-2.5 py-1.5 text-xs">✕</button>
        </div>
      </div>
      <div className="flex flex-wrap gap-1 border-b px-3 py-2 text-xs">
        {participants.map((p) => (
          <span key={p.uid} data-testid="group-member" className={`rounded-full px-2 py-0.5 ${sess?.turnUid === p.uid ? 'bg-amber-300 font-bold' : 'bg-slate-100'}`}>
            {p.name}{p.uid === me ? ` (${t('you')})` : ''} · {score[p.uid] ?? 0}
          </span>
        ))}
      </div>
      <div className="flex-1 space-y-1 overflow-y-auto p-3 text-sm">
        {turns.map((x) => (
          <div key={x.id} className={x.who === 'teacher' ? 'text-slate-800' : 'text-indigo-800'}>
            <span className="font-semibold">{x.who === 'teacher' ? academy.teacherName : x.name}:</span> {x.text}
          </div>
        ))}
        {turns.length === 0 && (
          <div data-testid="group-how" className="rounded-xl bg-indigo-50 p-3 text-indigo-950">
            <div className="font-bold">{lang === 'ko' ? '그룹 수업은 이렇게 해요' : 'How a group class works'}</div>
            <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-[13px] leading-snug">
              {(lang === 'ko'
                ? [`반 친구 최대 6명이 각자 기기에서 교실의 “그룹 수업”을 열어요.`, `${academy.teacherNameKo}이 한 명씩 차례로 묻고, 짝 연습도 시켜요.`, `모두 함께 그룹 점수를 모으고, 각자의 기억에는 자기 대답만 저장돼요.`]
                : [`Up to 6 classmates open “Group class” in the classroom, each on their own device.`, `${academy.teacherName} asks everyone in turn, then sets up pair practice.`, `The group earns one score together; each student’s memory keeps only their own turns.`]
              ).map((x) => <li key={x}>{x}</li>)}
            </ol>
            <div className="mt-2 text-xs text-indigo-700/80">{t('groupWaiting')}</div>
          </div>
        )}
        <div ref={end} />
      </div>
      {err && <div className="mx-3 mb-1 rounded bg-red-50 px-2 py-1 text-xs text-red-700">{err}</div>}
      <div className="border-t p-3">
        {turns.length === 0 ? (
          <button data-testid="group-start" disabled={busy || sess?.turnUid !== me} onClick={() => void send({ start: true })}
            className="w-full rounded-xl bg-indigo-600 px-3 py-2 text-sm font-bold text-white disabled:opacity-40">
            {sess?.turnUid === me ? t('startGroup') : t('waitingHost')}
          </button>
        ) : (
          <div className="flex gap-2">
            <input data-testid="group-input" value={text} disabled={!myTurn || busy} onChange={(e) => setText(e.target.value)}
              placeholder={myTurn ? t('yourTurn') : t('notYourTurn')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && myTurn && text.trim()) {
                  void send({ text })
                  setText('')
                }
              }}
              className="min-w-0 flex-1 rounded-xl border px-3 py-2 text-base outline-none focus:border-indigo-400 disabled:bg-slate-50" />
            <button data-testid="group-send" disabled={!myTurn || busy || !text.trim()} onClick={() => (void send({ text }), setText(''))}
              className="rounded-xl bg-indigo-600 px-3 py-2 text-sm font-bold text-white disabled:opacity-40">{t('send')}</button>
          </div>
        )}
        <div className="mt-1 text-[11px] text-slate-400">{t('groupAiNote')}</div>
      </div>
    </div>
  )
}

void Timestamp
