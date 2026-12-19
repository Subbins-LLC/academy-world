import { httpsCallable } from 'firebase/functions'
import { useEffect, useRef, useState } from 'react'
import { functions } from '../lib/firebase'
import { useT } from '../lib/i18n'
import { useAcademy } from '../lib/academy'
import { friendlyError } from '../lib/errors'
import { handoff, say } from './officeBus'

interface Pending { type: 'move_class' | 'cancel_class'; studentId: string; sessionId: string; toSlotId?: string; summary: string }
interface Msg { from: 'parent' | 'desk'; text: string; done?: string; pending?: Pending | null; resolved?: boolean }
interface DeskResult {
  reply: string
  done: { type: string; summary: string } | null
  handoff: { task: string; result: string } | null
  pending?: Pending | null
  ms: number
}
const frontDesk = httpsCallable<object, DeskResult>(functions, 'frontDesk')

let deskWarmedAt = 0
/** Wake Sunny's server early (a parent signed in, or the front desk chat opened from the report), so her first reply is quick. */
export function warmFrontDesk() {
  if (Date.now() - deskWarmedAt < 5 * 60_000) return
  deskWarmedAt = Date.now()
  frontDesk({ warm: true }).catch(() => (deskWarmedAt = 0))
}

/** The parent chat window with the AI front desk (in place of SMS for the demo, SPEC section 8). */
export function FrontDeskChat({ onClose }: { onClose: () => void }) {
  const { t, lang } = useT()
  const academy = useAcademy()
  const [msgs, setMsgs] = useState<Msg[]>([{ from: 'desk', text: t('deskHello') }])
  // An untouched greeting follows a language switch.
  useEffect(() => {
    setMsgs((m) => (m.length === 1 && m[0].from === 'desk' ? [{ from: 'desk', text: t('deskHello') }] : m))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const end = useRef<HTMLDivElement>(null)
  // Block body on purpose: scrollIntoView returns a Promise in new Chrome, and an effect must not return one.
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [msgs, busy])

  const send = async (raw: string, confirmAction?: Pending) => {
    const q = raw.trim()
    if ((!q && !confirmAction) || busy) return
    setText('')
    const history = msgs.slice(1).map((m) => ({ from: m.from, text: m.text }))
    setMsgs((m) => [
      ...m.map((x) => (x.pending ? { ...x, pending: null, resolved: true } : x)),
      ...(q ? [{ from: 'parent' as const, text: q }] : []),
    ])
    setBusy(true)
    try {
      const r = (await frontDesk(confirmAction ? { text: q, history, confirmAction, lang } : { text: q, history, lang })).data
      setMsgs((m) => [...m, { from: 'desk', text: r.reply, done: r.done?.summary, pending: r.pending ?? null }])
      say('frontDesk', r.reply)
      if (r.handoff) handoff(r.handoff.task, r.handoff.result)
    } catch (e) {
      console.error(e)
      const msg = friendlyError(e, t)
      setMsgs((m) => [...m, { from: 'desk', text: msg && msg !== t('errGeneric') ? msg : t('deskError') }])
    } finally {
      setBusy(false)
    }
  }
  const cancelPending = () => {
    setMsgs((m) => [...m.map((x) => (x.pending ? { ...x, pending: null, resolved: true } : x)), { from: 'desk', text: t('deskCancel') === '취소' ? '알겠어요. 아무것도 바꾸지 않았어요.' : 'Okay, I won’t change anything.' }])
  }

  // Mina is the demo family's child; a real academy's parents get neutral examples.
  const samples = academy.demo ? [t('deskSample1'), t('deskSample2'), t('deskSample3')] : [t('deskSample1'), t('deskSample2Real'), t('deskSample3Real')]

  return (
    <div data-testid="desk-chat" className="pointer-events-auto absolute bottom-4 right-4 top-20 flex w-[min(420px,92vw)] flex-col rounded-2xl bg-white shadow-2xl">
      <div className="flex items-center justify-between rounded-t-2xl bg-sky-600 px-4 py-3 text-white">
        <div>
          <div className="font-bold">Sunny · {t('aiFrontDesk')}</div>
          <div className="text-xs opacity-90">{academy.name}</div>
        </div>
        <button data-testid="panel-close" aria-label="Close" onClick={onClose} className="rounded-lg bg-white/20 px-2.5 py-1.5 text-sm hover:bg-white/30">✕</button>
      </div>
      <div className="flex-1 space-y-2 overflow-y-auto p-3 text-sm">
        {msgs.map((m, i) => (
          <div key={i} className={m.from === 'parent' ? 'flex justify-end' : 'flex justify-start'}>
            <div className={`max-w-[85%] rounded-2xl px-3 py-2 ${m.from === 'parent' ? 'bg-orange-500 text-white' : 'bg-slate-100 text-slate-800'}`}>
              {m.text}
              {m.done && <div data-testid="desk-done" className="mt-1 rounded-lg bg-emerald-100 px-2 py-1 text-xs font-semibold text-emerald-800">✅ {m.done}</div>}
              {m.pending && !m.resolved && (
                <div data-testid="desk-pending" className="mt-2 rounded-xl bg-white p-2 text-slate-800 shadow-sm ring-1 ring-amber-300">
                  <div className="text-xs font-bold text-amber-800">{t('deskConfirmTitle')}</div>
                  <div className="mt-0.5 text-sm font-semibold">{m.pending.summary}</div>
                  <div className="mt-0.5 text-[11px] text-slate-500">{t('deskConfirmHint')}</div>
                  <div className="mt-2 flex gap-2">
                    <button data-testid="desk-confirm" disabled={busy} onClick={() => void send(t('deskConfirm') === '확인' ? '네, 확인합니다.' : 'Yes, please confirm.', m.pending!)} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50">✓ {t('deskConfirm')}</button>
                    <button data-testid="desk-cancel" disabled={busy} onClick={cancelPending} className="rounded-lg bg-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 disabled:opacity-50">{t('deskCancel')}</button>
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}
        {busy && <div className="w-fit animate-pulse rounded-2xl bg-slate-100 px-3 py-2 text-slate-400">Sunny {t('isTyping')}</div>}
        <div ref={end} />
      </div>
      <div className="flex flex-wrap gap-1 px-3">
        {samples.map((s) => (
          <button key={s} data-testid="desk-suggest" disabled={busy} onClick={() => void send(s)} className="rounded-full border border-sky-200 bg-sky-50 px-2 py-1 text-xs text-sky-800 hover:bg-sky-100 disabled:opacity-50">
            {s}
          </button>
        ))}
      </div>
      <form className="flex gap-2 p-3" onSubmit={(e) => (e.preventDefault(), void send(text))}>
        <input data-testid="desk-input" value={text} onChange={(e) => setText(e.target.value)} placeholder={t('deskPlaceholder')}
          className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-base outline-none focus:border-sky-400" />
        <button data-testid="desk-send" disabled={busy || !text.trim()} className="rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">{t('send')}</button>
      </form>
    </div>
  )
}
