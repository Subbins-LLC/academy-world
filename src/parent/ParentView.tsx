import { weekLabel } from '../lib/weekLabel'
import { collection, doc, onSnapshot, query, Timestamp, where, type DocumentData } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { kstLabel } from '../../functions/src/kst'
import { db } from '../lib/firebase'
import { useT } from '../lib/i18n'
import { Certificate, ScoreChart, SkillMap } from '../progress/SkillMap'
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
  const [copied, setCopied] = useState(false)
  const [cert, setCert] = useState(false)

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
  // The skill map feeds the certificate.
  const [skills, setSkills] = useState<Doc | null>(null)
  useEffect(() => {
    if (!sel) return
    return onSnapshot(doc(db, 'skills', sel), (d) => setSkills(d.exists() ? { id: d.id, ...d.data() } : null))
  }, [sel])

  const kid = kids.find((k) => k.id === sel)
  const kidLessons = lessons.filter((l) => l.studentId === sel).sort((x, y) => ms(y.date) - ms(x.date))
  const report = reports.filter((r) => r.studentId === sel).sort((x, y) => String(y.week).localeCompare(String(x.week)))[0]

  return (
    <div data-testid="parent-view" className="pointer-events-auto absolute inset-x-4 bottom-4 top-20 overflow-y-auto rounded-2xl bg-slate-50 p-4 text-slate-800 shadow-2xl md:inset-x-auto md:left-4 md:w-[620px]">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="min-w-0 text-xl font-extrabold">👪 {t('parentView')}</div>
        <div className="flex shrink-0 gap-2">
          <button data-testid="parent-desk" onClick={onChat} className="whitespace-nowrap rounded-lg bg-sky-600 px-3 py-1.5 text-sm font-semibold text-white">💬 {t('chatFrontDesk')}</button>
          <button data-testid="panel-close" onClick={onClose} aria-label="Close" className="rounded-lg bg-slate-200 px-3 py-1.5 text-sm hover:bg-slate-300">✕</button>
        </div>
      </div>
      <div className="mb-3 flex gap-2">
        {kids.map((k) => (
          <button key={k.id} data-testid="parent-kid" onClick={() => setSel(k.id)} className={`rounded-full px-3 py-1 text-sm font-semibold ${k.id === sel ? 'bg-orange-500 text-white' : 'bg-white text-slate-700 shadow-sm'}`}>
            {k.name}
          </button>
        ))}
      </div>
      {kid && (
        <div className="space-y-3">
          <div className="rounded-xl bg-white p-3 shadow-sm">
            <div className="mb-1 flex items-center justify-between">
              <div className="min-w-0 font-bold">📨 {t('weeklyReport')} {report ? `· ${weekLabel(report.week, lang)}` : ''}</div>
              <div className="flex shrink-0 gap-1 text-xs">
                {(['en', 'ko'] as const).map((l) => (
                  <button key={l} data-testid={`report-lang-${l}`} onClick={() => setReportLang(l)} className={`whitespace-nowrap rounded px-2 py-1 ${reportLang === l ? 'bg-slate-800 text-white' : 'bg-slate-100'}`}>{l === 'en' ? 'English' : '한국어'}</button>
                ))}
                {report && (
                  <button data-testid="copy-report" onClick={() => void navigator.clipboard?.writeText(report[reportLang]).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1600) }).catch(() => undefined)} className="whitespace-nowrap rounded bg-slate-100 px-2 py-1">
                    {copied ? `✅ ${t('copied')}` : `📋 ${t('copyReport')}`}
                  </button>
                )}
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
          {sel && <HabitsLine studentId={sel} />}
          {sel && <SkillMap studentId={sel} />}
          <div className="rounded-xl bg-white p-3 shadow-sm">
            <div className="mb-1 text-sm font-bold">📈 {t('progress')}</div>
            <ScoreChart lessons={[...kidLessons].reverse()} />
            <div className="mt-1 flex items-center justify-between">
              <span className="text-xs text-slate-500">{t('recentLessons')}</span>
              <button data-testid="print-certificate" onClick={() => setCert(true)} className="rounded-lg bg-amber-500 px-2 py-1 text-xs font-semibold text-white">🎓 {t('certificate')}</button>
            </div>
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
      {cert && sel && kid && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 overflow-y-auto bg-black/60 p-6 print:static print:bg-white print:p-0">
          <div className="flex gap-2 print:hidden">
            <button data-testid="do-print" onClick={() => window.print()} className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-bold text-white">{t('printCertificate')}</button>
            <button data-testid="cert-close" onClick={() => setCert(false)} className="rounded-lg bg-white px-4 py-2 text-sm font-bold">{t('close')}</button>
            <div className="flex overflow-hidden rounded-lg">
              {(['en', 'ko'] as const).map((l) => (
                <button key={l} data-testid={`cert-lang-${l}`} onClick={() => setReportLang(l)} className={`px-3 py-2 text-sm font-bold ${reportLang === l ? 'bg-amber-500 text-white' : 'bg-white'}`}>{l === 'en' ? 'English' : '한국어'}</button>
              ))}
            </div>
          </div>
          <Certificate name={String(kid.name)} level={String(kid.level)} minutes={Number(memory?.practiceMinutesTotal ?? 0)}
            skills={((skills?.items ?? []) as { key: string; label: string; status: string; attempts: number }[])
              .filter((i) => i.attempts > 0 && !i.key.startsWith('mistake:')) // achievements, not the mistake list
              .map((i) => i.label)} lang={reportLang} />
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

/** Streak and badges for the parent view (Phase 13). */
function HabitsLine({ studentId }: { studentId: string }) {
  const { t } = useT()
  const [s, setS] = useState<DocumentData | null>(null)
  useEffect(() => onSnapshot(doc(db, 'streaks', studentId), (d) => setS(d.exists() ? d.data() : null)), [studentId])
  if (!s) return null
  const badges: { id: string }[] = s.badges ?? []
  return (
    <div data-testid="parent-habits" className="rounded-xl bg-white p-3 text-sm shadow-sm">
      <div className="font-bold">🔥 {Number(s.current ?? 0)} {t('streakLabel')} · {Number(s.missions ?? 0)} {t('todaysMission').toLowerCase()}</div>
      <div className="mt-1 flex flex-wrap gap-1">
        {badges.map((b) => <span key={b.id} className="rounded-full bg-amber-100 px-2 py-0.5 text-xs">{t(`badge.${b.id}` as 'badge.first-mission')}</span>)}
      </div>
    </div>
  )
}
