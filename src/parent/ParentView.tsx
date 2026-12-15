import { collection, doc, onSnapshot, query, Timestamp, where, type DocumentData } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { kstLabel } from '../../functions/src/kst'
import { db } from '../lib/firebase'
import { useT } from '../lib/i18n'
import { useSession } from '../lib/session'

type Doc = DocumentData & { id: string }
const ms = (v: unknown) => (v instanceof Timestamp ? v.toMillis() : 0)

/** Parent view (SPEC section 8): the weekly report and the child's progress. Parents only ever see their own children. */
export function ParentView({ onClose, onChat }: { onClose: () => void; onChat: () => void }) {
  const { t, lang } = useT()
  const { profile } = useSession()
  const a = profile?.academyId ?? ''
  const uid = profile?.uid ?? ''
  const [kids, setKids] = useState<Doc[]>([])
  const [sel, setSel] = useState<string | null>(null)
  const [memory, setMemory] = useState<Doc | null>(null)
  const [lessons, setLessons] = useState<Doc[]>([])
  const [reports, setReports] = useState<Doc[]>([])
  const [trials, setTrials] = useState<Doc[]>([])
  const [reportLang, setReportLang] = useState<'en' | 'ko'>(lang)

  useEffect(() => {
    if (!a || !uid) return
    const mine = (c: string) => query(collection(db, c), where('academyId', '==', a), where('parentIds', 'array-contains', uid))
    const subs = [
      onSnapshot(mine('students'), (s) => {
        const list = s.docs.map((d) => ({ id: d.id, ...d.data() }))
        setKids(list)
        setSel((cur) => cur ?? list[0]?.id ?? null)
      }),
      onSnapshot(mine('lessons'), (s) => setLessons(s.docs.map((d) => ({ id: d.id, ...d.data() })))),
      onSnapshot(mine('reports'), (s) => setReports(s.docs.map((d) => ({ id: d.id, ...d.data() })))),
      onSnapshot(query(collection(db, 'trialBookings'), where('academyId', '==', a), where('parentUid', '==', uid)), (s) => setTrials(s.docs.map((d) => ({ id: d.id, ...d.data() })))),
    ]
    return () => subs.forEach((u) => u())
  }, [a, uid])

  useEffect(() => {
    if (!sel) return
    return onSnapshot(doc(db, 'memory', sel), (d) => setMemory(d.exists() ? { id: d.id, ...d.data() } : null))
  }, [sel])

  const kid = kids.find((k) => k.id === sel)
  const kidLessons = lessons.filter((l) => l.studentId === sel).sort((x, y) => ms(y.date) - ms(x.date))
  const report = reports.filter((r) => r.studentId === sel).sort((x, y) => String(y.week).localeCompare(String(x.week)))[0]

  return (
    <div data-testid="parent-view" className="pointer-events-auto absolute inset-x-4 bottom-4 top-20 overflow-y-auto rounded-2xl bg-slate-50 p-4 text-slate-800 shadow-2xl md:inset-x-auto md:left-4 md:w-[620px]">
      <div className="mb-3 flex items-center justify-between">
        <div className="text-xl font-extrabold">👪 {t('parentView')}</div>
        <div className="flex gap-2">
          <button onClick={onChat} className="rounded-lg bg-sky-600 px-3 py-1 text-sm font-semibold text-white">💬 {t('chatFrontDesk')}</button>
          <button onClick={onClose} className="rounded-lg bg-slate-200 px-3 py-1 text-sm hover:bg-slate-300">✕</button>
        </div>
      </div>
      <div className="mb-3 flex gap-2">
        {kids.map((k) => (
          <button key={k.id} onClick={() => setSel(k.id)} className={`rounded-full px-3 py-1 text-sm font-semibold ${k.id === sel ? 'bg-orange-500 text-white' : 'bg-white text-slate-700 shadow-sm'}`}>
            {k.name}
          </button>
        ))}
      </div>
      {kid && (
        <div className="space-y-3">
          <div className="rounded-xl bg-white p-3 shadow-sm">
            <div className="mb-1 flex items-center justify-between">
              <div className="font-bold">📨 {t('weeklyReport')} {report ? `· ${report.week}` : ''}</div>
              <div className="flex gap-1 text-xs">
                {(['en', 'ko'] as const).map((l) => (
                  <button key={l} onClick={() => setReportLang(l)} className={`rounded px-2 py-0.5 ${reportLang === l ? 'bg-slate-800 text-white' : 'bg-slate-100'}`}>{l === 'en' ? 'English' : '한국어'}</button>
                ))}
              </div>
            </div>
            {report ? (
              <>
                <p data-testid="parent-report" className="text-sm leading-relaxed">{report[reportLang]}</p>
                <div className="mt-1 text-[11px] text-slate-400">🤖 {t('writtenByAi')}</div>
              </>
            ) : (
              <p className="text-sm text-slate-400">{t('noReportYet')}</p>
            )}
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <Stat label={t('level')} value={kid.level} />
            <Stat label={t('practiceTotal')} value={`${memory?.practiceMinutesTotal ?? 0} min`} />
            <Stat label={t('lastScore')} value={kidLessons[0]?.score ?? '—'} />
          </div>
          {memory && (
            <div className="rounded-xl bg-white p-3 text-sm shadow-sm">
              <div className="mb-1 font-bold">📝 {t('teacherNotes')}</div>
              <div><span className="font-semibold text-indigo-700">{t('notesNextGoal')}:</span> {memory.nextGoal}</div>
              <div className="mt-1"><span className="font-semibold text-amber-700">{t('workingOn')}:</span> {(memory.mistakes ?? []).slice(0, 2).join(' · ')}</div>
              <div className="mt-1"><span className="font-semibold text-emerald-700">{t('interests')}:</span> {(memory.interests ?? []).join(', ')}</div>
            </div>
          )}
          <div className="rounded-xl bg-white p-3 text-sm shadow-sm">
            <div className="mb-1 font-bold">📚 {t('recentLessons')}</div>
            {kidLessons.slice(0, 5).map((l) => (
              <div key={l.id} className="flex justify-between gap-2 border-b border-slate-100 py-1 last:border-0">
                <span className="text-slate-500">{kstLabel(ms(l.date)).split(',')[0]}</span>
                <span className="flex-1">{l.summary}</span>
                <span className="font-semibold">{l.score}</span>
              </div>
            ))}
          </div>
          {trials.length > 0 && (
            <div className="rounded-xl bg-white p-3 text-sm shadow-sm">
              <div className="mb-1 font-bold">🎉 {t('trialBookings')}</div>
              {trials.map((tr) => <div key={tr.id}>{tr.childName} · {tr.slotLabel}</div>)}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl bg-white p-2 shadow-sm">
      <div className="text-lg font-extrabold">{value}</div>
      <div className="text-xs text-slate-500">{label}</div>
    </div>
  )
}
