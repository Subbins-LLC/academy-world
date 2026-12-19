import { weekLabel } from '../lib/weekLabel'
import { collection, doc, onSnapshot, query, Timestamp, where, type DocumentData } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { label } from '../../functions/src/kst'
import { db } from '../lib/firebase'
import { useT } from '../lib/i18n'
import { levelName } from '../../functions/src/levels'
import { Certificate, ScoreChart, SkillMap } from '../progress/SkillMap'
import { useSession } from '../lib/session'
import { useAcademy } from '../lib/academy'
import { RoleHowTo } from '../ui/RoleHowTo'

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
  const [reportsLoaded, setReportsLoaded] = useState(false)
  const [trials, setTrials] = useState<Doc[]>([])
  const [reportLang, setReportLang] = useState<'en' | 'ko'>(lang)
  const [copied, setCopied] = useState(false)
  const [copyFailed, setCopyFailed] = useState(false)
  const [cert, setCert] = useState(false)
  const [loadErr, setLoadErr] = useState(false)
  const [retryTick, setRetryTick] = useState(0)

  useEffect(() => {
    if (!a || !uid) return
    setLoadErr(false)
    const mine = (c: string) => query(collection(db, c), where('academyId', '==', a), where('parentIds', 'array-contains', uid))
    const onErr = (e: unknown) => { console.error(e); setLoadErr(true) }
    const subs = [
      onSnapshot(mine('students'), (s) => {
        const list = s.docs.map((d) => ({ id: d.id, ...d.data() }))
        setKids(list)
        setSel((cur) => (cur && list.some((k) => k.id === cur) ? cur : list[0]?.id ?? null))
      }, onErr),
      onSnapshot(mine('lessons'), (s) => setLessons(s.docs.map((d) => ({ id: d.id, ...d.data() }))), onErr),
      onSnapshot(mine('reports'), (s) => (setReports(s.docs.map((d) => ({ id: d.id, ...d.data() }))), setReportsLoaded(true)), onErr),
      onSnapshot(query(collection(db, 'trialBookings'), where('academyId', '==', a), where('parentUid', '==', uid)), (s) => setTrials(s.docs.map((d) => ({ id: d.id, ...d.data() }))), onErr),
    ]
    return () => subs.forEach((u) => u())
  }, [a, uid, retryTick])

  // Child-specific records: cleared the moment another child is picked, so one child's memory, skills or
  // certificate never shows under another child while the new data loads.
  const [skills, setSkills] = useState<Doc | null>(null)
  const [childLoaded, setChildLoaded] = useState(false)
  const [childErr, setChildErr] = useState(false)
  const [childTick, setChildTick] = useState(0)
  useEffect(() => {
    setMemory(null)
    setSkills(null)
    setChildLoaded(false)
    setChildErr(false)
    setCert(false)
    setCopied(false)
    if (!sel) return
    let cancelled = false
    const onErr = (e: unknown) => { console.error(e); if (!cancelled) setChildErr(true) }
    const u1 = onSnapshot(doc(db, 'memory', sel), (d) => { if (!cancelled) { setMemory(d.exists() ? { id: d.id, ...d.data() } : null); setChildLoaded(true) } }, onErr)
    // The skill map feeds the certificate.
    const u2 = onSnapshot(doc(db, 'skills', sel), (d) => { if (!cancelled) setSkills(d.exists() ? { id: d.id, ...d.data() } : null) }, onErr)
    return () => { cancelled = true; u1(); u2() }
  }, [sel, childTick])

  const kid = kids.find((k) => k.id === sel)
  const kidLessons = lessons.filter((l) => l.studentId === sel).sort((x, y) => ms(y.date) - ms(x.date))
  const report = reports.filter((r) => r.studentId === sel).sort((x, y) => String(y.week).localeCompare(String(x.week)))[0]
  const academy = useAcademy()
  const ko = lang === 'ko'
  const first = String(kid?.name ?? '').split(' ')[0]

  // What the family got in the last 30 days, straight from the lesson records.
  const since = Date.now() - 30 * 86400000
  const recent = kidLessons.filter((l) => ms(l.date) >= since)
  const minutes = recent.reduce((n, l) => n + (Number(l.minutes) || 0), 0)
  const fixes: { said: string; better: string; at: number }[] = []
  for (const l of recent) for (const c of (l.corrections ?? []) as { said?: string; better?: string }[]) {
    if (c.said && c.better && !fixes.some((f) => f.better === c.better)) fixes.push({ said: c.said, better: c.better, at: ms(l.date) })
  }
  const fixCount = recent.reduce((n, l) => n + ((l.corrections ?? []) as unknown[]).length, 0)
  const skillItems = ((skills?.items ?? []) as { status: string; attempts: number }[]).filter((x) => x.attempts > 0)
  const masteredCount = skillItems.filter((x) => x.status === 'mastered').length
  // Trend over completed one-on-one lessons only: a lesson left after a minute, or a group class (participation,
  // not correctness), shouldn't read as a collapse or a jump in progress.
  const scores = [...recent].reverse().filter((l) => (Number(l.minutes) || 0) >= 2 && l.source !== 'group' && typeof l.score === 'number').map((l) => Number(l.score) || 0)
  const delta = scores.length > 1 ? scores[scores.length - 1] - scores[0] : 0

  return (
    <div data-testid="parent-view" className="pointer-events-auto absolute inset-x-2 bottom-2 top-[4.75rem] flex flex-col overflow-hidden rounded-3xl bg-slate-50 text-slate-800 shadow-2xl ring-1 ring-black/5 sm:inset-x-4 sm:bottom-4 md:inset-x-auto md:left-4 md:w-[640px]">
      {/* Header: the child, and quick actions */}
      <div className="flex items-center gap-3 border-b border-slate-200/70 bg-white px-4 py-3">
        <div aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-gradient-to-br from-orange-400 to-rose-500 text-lg font-extrabold text-white">{first.slice(0, 1) || '·'}</div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-lg font-extrabold leading-tight text-slate-900">{kid ? String(kid.name) : t('parentView')}</div>
          <div className="truncate text-xs text-slate-500">{kid ? `${t('level')} ${levelName(kid.level, lang)} · ${academy.name}` : ''}</div>
        </div>
        <button data-testid="parent-desk" onClick={onChat} aria-label={t('chatFrontDesk')} className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-sky-600 px-3 py-2 text-sm font-semibold text-white hover:bg-sky-700">
          <span aria-hidden="true">💬</span><span className="hidden sm:inline">{t('chatFrontDesk')}</span><span className="sm:hidden">{ko ? '문의' : 'Ask'}</span>
        </button>
        <button data-testid="panel-close" onClick={onClose} aria-label={t('close')} className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-500 hover:bg-slate-200">✕</button>
      </div>

      <div className="flex-1 overflow-y-auto overscroll-contain p-3 sm:p-4">
        <RoleHowTo role="parent" className="mb-3" />
        {(loadErr || childErr) && (
          <div role="alert" className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800 ring-1 ring-red-200">
            <span>{t('loadFailed')} {t('offlineNote')}</span>
            <button data-testid="parent-retry" onClick={() => { setRetryTick((n) => n + 1); setChildTick((n) => n + 1) }} className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-bold text-white">{t('retry')}</button>
          </div>
        )}
        {!loadErr && reportsLoaded && kids.length === 0 && (
          <div data-testid="parent-no-children" className="rounded-2xl bg-white p-4 text-sm text-slate-600 shadow-sm ring-1 ring-slate-900/[0.05]">{t('noChildrenYet')}</div>
        )}
        {kids.length > 1 && (
          <div className="mb-3 flex gap-1 rounded-xl bg-slate-200/60 p-1">
            {kids.map((k) => (
              <button key={k.id} data-testid="parent-kid" onClick={() => setSel(k.id)} className={`flex-1 rounded-lg px-3 py-1.5 text-sm font-semibold transition ${k.id === sel ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}>
                {k.name}
              </button>
            ))}
          </div>
        )}
        {kid && (
          <div className="space-y-3">
            {/* The last 30 days at a glance */}
            <div data-testid="parent-month" className="rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-700 p-4 text-white shadow-lg shadow-indigo-600/20">
              <div className="text-xs font-bold uppercase tracking-wider text-indigo-200">{ko ? `${first}의 최근 30일` : `${first}’s last 30 days`}</div>
              <div className="mt-3 grid grid-cols-4 gap-2 text-center">
                {[
                  [recent.length, ko ? '수업' : 'lessons'],
                  [minutes, ko ? '분 말하기' : 'min spoken'],
                  [fixCount, ko ? '실수 교정' : 'mistakes fixed'],
                  [masteredCount, ko ? '익힌 표현' : 'skills mastered'],
                ].map(([n, l]) => (
                  <div key={String(l)} className="rounded-xl bg-white/10 px-1 py-2">
                    <div className="text-2xl font-extrabold leading-none">{n}</div>
                    <div className="mt-1 text-[11px] leading-tight text-indigo-100">{l}</div>
                  </div>
                ))}
              </div>
              {scores.length > 1 && (
                <div className="mt-3 text-sm text-indigo-100">
                  {ko ? '수업 포인트 ' : 'Lesson points '}<span className="font-bold text-white">{scores[0]} → {scores[scores.length - 1]}</span>
                  {delta !== 0 && <span className={`ml-2 rounded-full px-2 py-0.5 text-xs font-bold ${delta > 0 ? 'bg-emerald-400/25 text-emerald-100' : 'bg-white/15'}`}>{delta > 0 ? '+' : ''}{delta}</span>}
                </div>
              )}
            </div>

            {/* Before -> after: the proof parents remember */}
            {fixes.length > 0 && (
              <div data-testid="parent-fixes" className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-900/[0.05]">
                <div className="font-bold text-slate-900">{ko ? `${first} 학생이 고친 문장` : `Sentences ${first} fixed`}</div>
                <div className="mt-0.5 text-xs text-slate-500">{ko ? '수업 중 AI 선생님이 바로 고쳐 준 문장이에요.' : 'Corrected live in lessons by the AI teacher.'}</div>
                <ul className="mt-3 space-y-2.5">
                  {fixes.slice(0, 3).map((f) => (
                    <li key={f.better} className="rounded-xl bg-slate-50 p-3 text-sm">
                      <div className="text-slate-500 line-through decoration-rose-400/70">{f.said}</div>
                      <div className="mt-1 flex gap-1.5 font-semibold text-emerald-700"><span aria-hidden="true">→</span>{f.better}</div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* This week's report */}
            <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-900/[0.05]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 font-bold text-slate-900">{t('weeklyReport')}{report ? <span className="ml-1.5 font-medium text-slate-500">· {weekLabel(report.week, lang)}</span> : ''}</div>
                <div className="flex shrink-0 items-center gap-1 text-xs">
                  <div className="flex rounded-lg bg-slate-100 p-0.5">
                    {(['en', 'ko'] as const).map((l) => (
                      <button key={l} data-testid={`report-lang-${l}`} onClick={() => setReportLang(l)} className={`whitespace-nowrap rounded-md px-2 py-1 font-semibold ${reportLang === l ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>{l === 'en' ? 'English' : '한국어'}</button>
                    ))}
                  </div>
                  {report && (
                    <button data-testid="copy-report" onClick={() => void (navigator.clipboard ? navigator.clipboard.writeText(report[reportLang]) : Promise.reject(new Error('no clipboard'))).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1600) }).catch(() => { setCopyFailed(true); setTimeout(() => setCopyFailed(false), 4000) })} className="whitespace-nowrap rounded-lg px-2 py-1.5 font-semibold text-slate-600 hover:bg-slate-100">
                      {copied ? `✓ ${t('copied')}` : copyFailed ? t('copyFailed') : t('copyReport')}
                    </button>
                  )}
                </div>
              </div>
              {report ? (
                <>
                  <p data-testid="parent-report" className="mt-2 text-[15px] leading-relaxed text-slate-700">{report[reportLang]}</p>
                  <div className="mt-2 text-[11px] text-slate-400">🤖 {t('writtenByAi')}</div>
                </>
              ) : (
                reportsLoaded ? <p className="mt-2 text-sm text-slate-400">{t('noReportYet')}</p>
                : <div aria-label={t('loading')} className="mt-3 space-y-2"><div className="h-3 w-full animate-pulse rounded bg-slate-100" /><div className="h-3 w-5/6 animate-pulse rounded bg-slate-100" /><div className="h-3 w-2/3 animate-pulse rounded bg-slate-100" /></div>
              )}
            </div>

            {sel && !childLoaded && !childErr && <div aria-label={t('loading')} className="h-16 animate-pulse rounded-2xl bg-white/70" />}
            {sel && <HabitsLine key={sel} studentId={sel} first={first} />}
            {sel && <SkillMap key={sel} studentId={sel} />}

            <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-900/[0.05]">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-slate-900">{t('progress')}</div>
                <button data-testid="print-certificate" onClick={() => setCert(true)} className="rounded-lg bg-amber-100 px-2.5 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-200">🎓 {t('certificate')}</button>
              </div>
              <ScoreChart lessons={[...kidLessons].reverse().filter((l) => l.source !== 'group')} />
            </div>

            {memory && (
              <div className="rounded-2xl bg-white p-4 text-sm shadow-sm ring-1 ring-slate-900/[0.05]">
                <div className="font-bold text-slate-900">{t('teacherNotes')}</div>
                <dl className="mt-2 space-y-2">
                  <div><dt className="text-xs font-bold uppercase tracking-wider text-indigo-600">{t('notesNextGoal')}</dt><dd className="mt-0.5 text-slate-700">{memory.nextGoal}</dd></div>
                  <div><dt className="text-xs font-bold uppercase tracking-wider text-amber-600">{t('workingOn')}</dt><dd className="mt-0.5 text-slate-700">{(memory.mistakes ?? []).slice(0, 2).join(' · ')}</dd></div>
                  <div><dt className="text-xs font-bold uppercase tracking-wider text-emerald-600">{t('interests')}</dt><dd className="mt-0.5 text-slate-700">{(memory.interests ?? []).join(', ')}</dd></div>
                </dl>
              </div>
            )}

            <div className="rounded-2xl bg-white p-4 text-sm shadow-sm ring-1 ring-slate-900/[0.05]">
              <div className="font-bold text-slate-900">{t('recentLessons')}</div>
              <ul className="mt-2 divide-y divide-slate-100">
                {kidLessons.slice(0, 5).map((l) => (
                  <li key={l.id} className="flex gap-3 py-2.5">
                    <span className="w-14 shrink-0 text-xs font-semibold text-slate-500">{label(ms(l.date), academy.timezone).split(',')[0]}</span>
                    <span className="flex-1 leading-snug text-slate-700">{l.summary}</span>
                    <span className="shrink-0 self-start rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700">
                      {typeof l.score === 'number' ? `${l.score} ${ko ? '점' : 'pts'}` : l.source === 'group' ? (ko ? '그룹 참여' : 'group') : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            {trials.length > 0 && (
              <div className="rounded-2xl bg-white p-4 text-sm shadow-sm ring-1 ring-slate-900/[0.05]">
                <div className="font-bold text-slate-900">{t('trialBookings')}</div>
                {trials.map((tr) => <div key={tr.id} className="mt-1 text-slate-700">{tr.childName} · {tr.slotLabel}</div>)}
              </div>
            )}
          </div>
        )}
      </div>
      {cert && sel && kid && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-start gap-3 overflow-y-auto bg-black/60 p-3 sm:justify-center sm:p-6 print:static print:bg-white print:p-0">
          <div className="flex flex-wrap justify-center gap-2 print:hidden">
            <button data-testid="do-print" onClick={() => window.print()} className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-bold text-white">{t('printCertificate')}</button>
            <button data-testid="cert-close" onClick={() => setCert(false)} className="rounded-lg bg-white px-4 py-2 text-sm font-bold">{t('close')}</button>
            <div className="flex overflow-hidden rounded-lg">
              {(['en', 'ko'] as const).map((l) => (
                <button key={l} data-testid={`cert-lang-${l}`} onClick={() => setReportLang(l)} className={`px-3 py-2 text-sm font-bold ${reportLang === l ? 'bg-amber-500 text-white' : 'bg-white'}`}>{l === 'en' ? 'English' : '한국어'}</button>
              ))}
            </div>
          </div>
          <Certificate name={String(kid.name)} level={levelName(kid.level, reportLang)} minutes={Number(memory?.practiceMinutesTotal ?? 0)} timeZone={academy.timezone}
            academy={academy.name} teacher={{ en: academy.teacherName, ko: academy.teacherNameKo }}
            skills={((skills?.items ?? []) as { key: string; label: string; status: string; attempts: number }[])
              .filter((i) => i.attempts > 0 && !i.key.startsWith('mistake:')) // achievements, not the mistake list
              .map((i) => i.label)} lang={reportLang} />
        </div>
      )}
    </div>
  )
}

/** Streak and badges for the parent view (Phase 13). With no streak yet, it says how to start one. */
function HabitsLine({ studentId, first }: { studentId: string; first: string }) {
  const { t, lang } = useT()
  const [s, setS] = useState<DocumentData | null>(null)
  useEffect(() => {
    setS(null)
    let cancelled = false
    const off = onSnapshot(doc(db, 'streaks', studentId), (d) => { if (!cancelled) setS(d.exists() ? d.data() : null) }, () => undefined)
    return () => { cancelled = true; off() }
  }, [studentId])
  if (!s) return null
  const badges: { id: string }[] = s.badges ?? []
  const n = Number(s.current ?? 0)
  return (
    <div data-testid="parent-habits" className="flex items-center gap-3 rounded-2xl bg-white p-4 text-sm shadow-sm ring-1 ring-slate-900/[0.05]">
      <div aria-hidden="true" className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-xl ${n > 0 ? 'bg-orange-100' : 'bg-slate-100 grayscale'}`}>🔥</div>
      <div className="min-w-0 flex-1">
        {n > 0
          ? <div className="font-bold text-slate-900">{n} {t('streakLabel')}</div>
          : <div className="font-bold text-slate-900">{lang === 'ko' ? '오늘 5분 미션으로 연속 기록을 시작해요' : `A 5-minute mission today starts ${first}’s streak`}</div>}
        {badges.length > 0
          ? <div className="mt-1 flex flex-wrap gap-1">{badges.map((b) => <span key={b.id} className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">{t(`badge.${b.id}` as 'badge.first-mission')}</span>)}</div>
          : <div className="mt-0.5 text-xs text-slate-500">{lang === 'ko' ? '미션은 학생의 약점으로 매일 새로 만들어져요.' : 'Missions are built fresh each day from their weak points.'}</div>}
      </div>
    </div>
  )
}
