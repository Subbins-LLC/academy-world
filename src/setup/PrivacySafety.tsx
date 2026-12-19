import { collection, doc, onSnapshot, query, updateDoc, where, type DocumentData } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { useEffect, useMemo, useState } from 'react'
import { ceilingFor, monthlyCap } from '../../functions/src/capRule'
import { label, monthId } from '../../functions/src/kst'
import { useAcademy } from '../lib/academy'
import { signOut } from 'firebase/auth'
import { friendlyError } from '../lib/errors'
import { auth, db, functions } from '../lib/firebase'
import { useT } from '../lib/i18n'
import { sessionSet } from '../lib/storage'

type Doc = DocumentData & { id: string }
const exportFn = httpsCallable<{ studentId: string }, unknown>(functions, 'exportStudent')
const closeFn = httpsCallable<{ confirmName: string }, { deleted: number; logins: number; authFailed?: number }>(functions, 'deleteAcademy')
const deleteFn = httpsCallable<{ studentId: string; confirmName: string }, { deleted: number; loginErrors?: string[]; recordErrors?: number }>(functions, 'deleteStudent')
const KIND_ICON: Record<string, string> = { 'self-harm': '🆘', violence: '⚠️', unsafe: '⛔', 'personal-info': '🔒', 'output-blocked': '🛡️' }

/** The exact first name or the exact full name (any case). */
function nameConfirmed(name: string, typed: string) {
  const n = name.trim().toLowerCase().replace(/\s+/g, ' ')
  const t = typed.trim().toLowerCase().replace(/\s+/g, ' ')
  return !!t && (t === n || t === n.split(' ')[0])
}

/** Owner: AI usage and the monthly cap, the safety log, and per-student export and delete (SPEC Phase 10). */
export function PrivacySafety() {
  const { t, lang } = useT()
  const ko = lang === 'ko'
  const academy = useAcademy()
  const locked = academy.demoLocked === true
  const a = academy.academyId ?? ''
  const [students, setStudents] = useState<Doc[]>([])
  const [log, setLog] = useState<Doc[]>([])
  const [usage, setUsage] = useState<Doc | null>(null)
  const [cap, setCap] = useState<number>(20)
  const [ownCap, setOwnCap] = useState<number>(0)
  const [ceiling, setCeiling] = useState<number>(ceilingFor(undefined))
  const [capSaved, setCapSaved] = useState(false)
  const [capEdited, setCapEdited] = useState(false) // the owner is typing: don't overwrite it as data loads
  const [msg, setMsg] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<{ id: string; name: string; typed: string } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [closing, setClosing] = useState<{ typed: string; busy: boolean } | null>(null)

  useEffect(() => {
    if (!a) return
    const subs = [
      onSnapshot(query(collection(db, 'students'), where('academyId', '==', a)), (s) => setStudents(s.docs.map((d) => ({ id: d.id, ...d.data() })))),
      onSnapshot(query(collection(db, 'safetyLog'), where('academyId', '==', a)), (s) => setLog(s.docs.map((d) => ({ id: d.id, ...d.data() })))),
      onSnapshot(doc(db, 'usage', `${a}_${monthId(Date.now(), academy.timezone)}`), (d) => setUsage(d.exists() ? { id: d.id, ...d.data() } : null)),
      onSnapshot(doc(db, 'academies', a), (d) => {
        setOwnCap(Number(d.get('settings.aiMonthlyCapUsd')) || 0)
        setCeiling(ceilingFor(d.get('limits.maxMonthlyUsd')))
      }),
    ]
    return () => subs.forEach((u) => u())
  }, [a])

  // The allowance follows enrollment ($5 per student, $25 minimum) unless the owner sets their own (capRule.ts).
  useEffect(() => { if (!capEdited) setCap(monthlyCap(ownCap, students.length, ceiling)) }, [ownCap, students.length, ceiling, capEdited])
  const names = useMemo(() => new Map(students.map((s) => [s.id, s.name as string])), [students])
  const sortedLog = [...log].sort((x, y) => (y.at?.toMillis?.() ?? 0) - (x.at?.toMillis?.() ?? 0)).slice(0, 40)
  const cost = Number(usage?.costUsd ?? 0)

  const doExport = async (s: Doc) => {
    setErr(null)
    const r = await exportFn({ studentId: s.id }).catch((e) => (setErr(friendlyError(e, t)), null))
    if (!r) return
    const blob = new Blob([JSON.stringify(r.data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${String(s.name).replace(/\W+/g, '-')}-data.json`
    link.click()
    URL.revokeObjectURL(url)
    setMsg(`${t('exported')}: ${s.name}`)
  }
  const doDelete = async () => {
    if (!confirm) return
    setErr(null)
    const r = await deleteFn({ studentId: confirm.id, confirmName: confirm.typed }).catch((e) => (setErr(friendlyError(e, t)), null))
    if (!r) return
    // Report honestly when a login could not be removed: never call a partial deletion complete.
    setMsg(r.data.recordErrors ? t('deleteRecordsWarning') : r.data.loginErrors?.length ? t('exportLoginWarning') : `${t('deletedRecords')}: ${r.data.deleted}`)
    setConfirm(null)
  }
  const closeMatches = !!closing && closing.typed.trim().toLowerCase().replace(/\s+/g, ' ') === academy.name.trim().toLowerCase().replace(/\s+/g, ' ')
  const doClose = async () => {
    if (!closing || !closeMatches) return
    setErr(null)
    setClosing({ ...closing, busy: true })
    try {
      const r = await closeFn({ confirmName: closing.typed })
      if ((r.data.authFailed ?? 0) > 0) sessionSet('aw:closedPartial', '1')
      await signOut(auth).catch(() => undefined) // the login no longer exists
      location.href = '/?closed=1'
    } catch (e) {
      setErr(friendlyError(e, t))
      setClosing({ ...closing, busy: false })
    }
  }
  const saveCap = async () => {
    const v = Math.min(ceiling, Math.max(1, Math.round(cap)))
    setCap(v)
    await updateDoc(doc(db, 'academies', a), { 'settings.aiMonthlyCapUsd': v })
    setCapSaved(true)
    setCapEdited(false)
  }

  return (
    <div className="grid gap-3 md:grid-cols-2">
      <div className="space-y-3">
        <div className="rounded-xl bg-white p-3 text-sm shadow-sm">
          <div className="mb-1 font-bold">📊 {t('aiUsageMonth')}</div>
          <div data-testid="usage-cost" data-cost={cost} className="text-2xl font-extrabold">${cost < 1 ? cost.toFixed(3) : cost.toFixed(2)} <span className="text-sm font-normal text-slate-500">/ ${cap} {t('cap')}</span></div>
          <div className="mt-1 h-2 w-full overflow-hidden rounded bg-slate-100"><div className="h-full bg-orange-500" style={{ width: `${Math.min(100, (cost / cap) * 100)}%` }} /></div>
          <div className="mt-1 text-xs text-slate-500">{usage?.calls ?? 0} {t('aiCalls')} · {usage?.lessonMinutes ?? 0} {t('lessonMinutes')} · {t('estimate')}</div>
          <div className="mt-2 flex items-center gap-2">
            <label className="text-xs font-semibold">{t('monthlyCap')} $<input data-testid="cap-input" type="number" min={1} max={ceiling} value={cap} onChange={(e) => (setCap(Number(e.target.value)), setCapEdited(true), setCapSaved(false))} className="ml-1 w-24 rounded border px-1 py-0.5 text-base" /></label>
            <button data-testid="cap-save" onClick={() => void saveCap()} disabled={locked} className="rounded bg-slate-800 px-2 py-1 text-xs font-semibold text-white">{t('save')}</button>
            {capSaved && <span className="text-xs text-emerald-700">{t('saved')}</span>}
          </div>
          <div className="mt-1 text-xs text-slate-500">{t('capHelp')}</div>
          <div data-testid="cap-ceiling" className="mt-1 text-xs text-slate-500">
            {ko
              ? '무료 파일럿 기간에는 학원당 월 최대 $' + ceiling + '까지예요. 더 필요하면 '
              : 'During the free pilot the most is $' + ceiling + ' a month per academy. Need more? '}
            <a data-testid="cap-contact" href="/contact?topic=ceiling" target="_blank" className="font-semibold underline">{ko ? '알려 주세요' : "Tell us and we'll raise it"}</a>{ko ? '.' : '.'}
          </div>
        </div>
        <div className="rounded-xl bg-white p-3 text-sm shadow-sm">
          <div className="mb-1 font-bold">🗂️ {t('studentData')}</div>
          <div className="mb-2 text-xs text-slate-500">{t('studentDataHelp')} <a href="/privacy" target="_blank" className="underline">{t('privacyPage')}</a></div>
          {err && <div data-testid="privacy-err" role="alert" className="mb-2 rounded bg-red-50 px-2 py-1 text-xs text-red-800">{err}</div>}
          {msg && <div data-testid="privacy-msg" className="mb-2 rounded bg-emerald-50 px-2 py-1 text-xs text-emerald-800">{msg}</div>}
          {[...students].sort((x, y) => String(x.name).localeCompare(String(y.name))).map((s) => (
            <div key={s.id} data-testid="pv-student" data-name={s.name} className="flex items-center justify-between border-b border-slate-100 py-1 last:border-0">
              <span>{s.name}</span>
              <span className="flex gap-1">
                <button data-testid="pv-export" onClick={() => void doExport(s)} className="rounded bg-slate-100 px-2 py-0.5 text-xs hover:bg-slate-200">{t('export')}</button>
                <button data-testid="pv-delete" disabled={locked} onClick={() => setConfirm({ id: s.id, name: s.name, typed: '' })} className="rounded bg-red-50 px-2 py-0.5 text-xs text-red-700 hover:bg-red-100">{t('delete')}</button>
              </span>
            </div>
          ))}
          {confirm && (
            <div className="mt-2 rounded-lg border border-red-200 bg-red-50 p-2 text-xs">
              {t('deleteConfirm')} <b>{confirm.name}</b>
              <div className="mt-1 flex gap-1">
                <input data-testid="pv-confirm" className="min-w-0 flex-1 rounded border px-1 py-0.5 text-base" value={confirm.typed} onChange={(e) => setConfirm({ ...confirm, typed: e.target.value })} placeholder={confirm.name} />
                <button data-testid="pv-confirm-btn" disabled={!nameConfirmed(confirm.name, confirm.typed)} onClick={() => void doDelete()} className="rounded bg-red-600 px-2 py-0.5 font-semibold text-white disabled:opacity-40">{t('deleteForever')}</button>
                <button data-testid="pv-cancel" onClick={() => setConfirm(null)} className="rounded px-2 py-0.5">{t('cancel')}</button>
              </div>
            </div>
          )}
        </div>
        <div data-testid="close-academy" className="rounded-xl border border-red-100 bg-white p-3 text-sm shadow-sm">
          <div className="mb-1 font-bold">{ko ? '학원 계정 닫기' : 'Close your academy'}</div>
          <div className="text-xs text-slate-500">
            {ko
              ? '모든 학생, 수업, 리포트, 메모리, 청구서, 기록과 모든 로그인(원장님 포함)을 영구 삭제해요. 되돌릴 수 없어요. 먼저 필요한 학생 데이터를 내보내 주세요.'
              : 'Permanently deletes every student, lesson, report, memory, invoice and log, and every login, yours included. This cannot be undone. Export any student data you need first.'}
          </div>
          {!closing ? (
            <button data-testid="close-academy-start" disabled={locked} onClick={() => setClosing({ typed: '', busy: false })} className="mt-2 rounded bg-red-50 px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-40">
              {ko ? '학원 닫기…' : 'Close academy…'}
            </button>
          ) : (
            <div className="mt-2 rounded-lg border border-red-200 bg-red-50 p-2 text-xs">
              {ko ? '확인하려면 학원 이름을 입력하세요:' : 'Type your academy’s name to confirm:'} <b>{academy.name}</b>
              <div className="mt-1 flex flex-wrap gap-1">
                <input data-testid="close-academy-name" className="min-w-0 flex-1 rounded border px-1 py-0.5 text-base" value={closing.typed} onChange={(e) => setClosing({ ...closing, typed: e.target.value })} placeholder={academy.name} />
                <button data-testid="close-academy-confirm" disabled={!closeMatches || closing.busy} onClick={() => void doClose()} className="rounded bg-red-600 px-2 py-0.5 font-semibold text-white disabled:opacity-40">
                  {closing.busy ? (ko ? '삭제 중…' : 'Deleting…') : ko ? '모두 영구 삭제' : 'Delete everything'}
                </button>
                <button data-testid="close-academy-cancel" disabled={closing.busy} onClick={() => setClosing(null)} className="rounded px-2 py-0.5">{t('cancel')}</button>
              </div>
            </div>
          )}
        </div>
      </div>
      <div className="rounded-xl bg-white p-3 text-sm shadow-sm">
        <div className="mb-1 font-bold">🛡️ {t('safetyLog')}</div>
        <div className="mb-2 text-xs text-slate-500">{t('safetyLogHelp')}</div>
        {sortedLog.length === 0 && <div className="text-slate-400">{t('nothingYet')}</div>}
        {sortedLog.map((e) => (
          <div key={e.id} data-testid="safety-row" data-kind={e.kind} className="border-b border-slate-100 py-1.5 last:border-0">
            <div className="flex justify-between text-xs">
              <span className="font-semibold">{KIND_ICON[e.kind] ?? '•'} {t(`safety.${e.kind}` as 'safety.unsafe')} · {names.get(e.studentId) ?? '—'}</span>
              <span className="text-slate-400">{e.at ? label(e.at.toMillis(), academy.timezone) : ''}</span>
            </div>
            <div className="text-xs text-slate-600">“{e.excerpt}”</div>
            <div className="text-[11px] text-slate-400">{e.action}</div>
          </div>
        ))}
      </div>
    </div>
  )
}
