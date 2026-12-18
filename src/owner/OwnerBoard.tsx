import { weekLabel } from '../lib/weekLabel'
import { collection, limit, onSnapshot, orderBy, query, Timestamp, where, type DocumentData } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { useEffect, useMemo, useState } from 'react'
import { DAY, dayStart, dow, label, monthId, monthStart, weekId, weekStart, zoneName } from '../../functions/src/kst'
import { db, functions } from '../lib/firebase'
import { useAcademy } from '../lib/academy'
import { useT } from '../lib/i18n'
import { useSession } from '../lib/session'
import { PracticeBoard } from '../habits/Habits'
import { RoleHowTo } from '../ui/RoleHowTo'
import { doc as fsDoc } from 'firebase/firestore'

type Doc = DocumentData & { id: string }
const ms = (v: unknown) => (v instanceof Timestamp ? v.toMillis() : typeof v === 'number' ? v : 0)

/** Live query results; `.loaded` turns true with the first snapshot (so the board never shows zeros while loading). */
function useLive(q: ReturnType<typeof query> | null, deps: unknown[]): Doc[] & { loaded: boolean } {
  const [state, setState] = useState<{ docs: Doc[]; loaded: boolean }>({ docs: [], loaded: false })
  useEffect(() => {
    if (!q) return
    return onSnapshot(q, (s) => setState({ docs: s.docs.map((d) => ({ id: d.id, ...(d.data() as DocumentData) })), loaded: true }), (e) => (console.error(e), setState((x) => ({ ...x, loaded: true }))))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return useMemo(() => Object.assign([...state.docs], { loaded: state.loaded }), [state])
}

const writeReportsFn = httpsCallable<object, { written: number; failed: number; ms: number }>(functions, 'writeReports', { timeout: 180000 })
const billingRunFn = httpsCallable<object, { drafted: number; flagged: number; month: string; ms: number }>(functions, 'billingRun')

/** The owner's board (SPEC section 8): everything the AI staff did, live. */
export function OwnerBoard({ onClose }: { onClose: () => void }) {
  const { t, lang } = useT()
  const academy = useAcademy()
  const { profile } = useSession()
  const a = profile?.academyId ?? ''
  const tz = academy.timezone
  const now = Date.now()
  const week = weekId(now, tz)
  const twoWeeksAgo = Timestamp.fromMillis(dayStart(now, tz) - 14 * DAY)

  const students = useLive(a ? query(collection(db, 'students'), where('academyId', '==', a)) : null, [a])
  const schedule = useLive(a ? query(collection(db, 'schedule'), where('academyId', '==', a)) : null, [a])
  const lessons = useLive(a ? query(collection(db, 'lessons'), where('academyId', '==', a), where('date', '>=', twoWeeksAgo)) : null, [a])
  const trials = useLive(a ? query(collection(db, 'trialBookings'), where('academyId', '==', a), orderBy('createdAt', 'desc'), limit(8)) : null, [a])
  const log = useLive(a ? query(collection(db, 'staffLog'), where('academyId', '==', a), orderBy('at', 'desc'), limit(14)) : null, [a])
  const reports = useLive(a ? query(collection(db, 'reports'), where('academyId', '==', a), where('week', '==', week)) : null, [a, week])
  const invoices = useLive(a ? query(collection(db, 'invoices'), where('academyId', '==', a), where('month', '==', monthId(now, tz))) : null, [a, tz])
  const skills = useLive(a ? query(collection(db, 'skills'), where('academyId', '==', a)) : null, [a])

  const [busy, setBusy] = useState<'reports' | 'billing' | null>(null)
  const [result, setResult] = useState<string | null>(null)
  const [openReport, setOpenReport] = useState<string | null>(null)

  const names = useMemo(() => new Map(students.map((s) => [s.id, s.name as string])), [students])

  // Today's classes (the academy's own time zone) plus one-off entries today
  const today = dayStart(now, tz)
  const todayItems = useMemo(() => {
    const todayDow = dow(now, tz)
    const classes = schedule.filter((s) => s.type === 'class' && s.day === todayDow).map((s) => ({ key: s.id, time: s.time as string, text: `${s.className} class · ${academy.teacherName} (AI)`, kind: 'class' }))
    const oneOffs = schedule
      .filter((s) => s.type !== 'class' && ms(s.at) >= today && ms(s.at) < today + DAY)
      .map((s) => ({ key: s.id, time: label(ms(s.at), tz).split(', ')[1], text: s.label as string, kind: s.type as string }))
    return [...classes, ...oneOffs].sort((x, y) => x.time.localeCompare(y.time))
  }, [schedule, now, today, tz])
  const changes = schedule.filter((s) => s.type !== 'class' && ms(s.at) >= today).sort((x, y) => ms(x.at) - ms(y.at)).slice(0, 6)

  // Practice minutes this week and students slipping
  const weekBegin = weekStart(now, tz)
  const thisWeek = lessons.filter((l) => ms(l.date) >= weekBegin)
  const minutesWeek = thisWeek.reduce((s, l) => s + (Number(l.minutes) || 0), 0)
  const lastWeekMinutes = lessons.filter((l) => ms(l.date) < weekBegin && ms(l.date) >= weekBegin - 7 * DAY).reduce((s, l) => s + (Number(l.minutes) || 0), 0)
  const slipping = useMemo(() => {
    return students
      .map((s) => {
        const ls = lessons.filter((l) => l.studentId === s.id).sort((x, y) => ms(x.date) - ms(y.date))
        const last = ls[ls.length - 1]
        const daysSince = last ? Math.floor((now - ms(last.date)) / DAY) : 99
        const drop = ls.length >= 2 ? (ls[ls.length - 2].score ?? 0) - (last.score ?? 0) : 0
        const reason = daysSince >= 6 ? (lang === 'ko' ? `${daysSince}일째 수업 없음` : `no lesson for ${daysSince} days`) : drop >= 5 ? (lang === 'ko' ? `점수 ${drop}점 하락` : `score dropped ${drop} points`) : ''
        return { id: s.id, name: s.name as string, reason, daysSince }
      })
      .filter((x) => x.reason)
      .sort((x, y) => y.daysSince - x.daysSince)
  }, [students, lessons, now, lang])

  const unpaid = invoices.filter((i) => i.status === 'unpaid')
  const recent = (v: unknown) => now - ms(v) < 30 * 60_000

  const runReports = async () => {
    setBusy('reports')
    setResult(null)
    const t0 = performance.now()
    try {
      const r = (await writeReportsFn()).data
      setResult(`${t('reportsDone')}: ${r.written}/${r.written + r.failed} · ${((performance.now() - t0) / 1000).toFixed(1)}s`)
    } catch (e) {
      console.error(e)
      setResult(t('somethingWrong'))
    } finally {
      setBusy(null)
    }
  }
  const runBilling = async () => {
    setBusy('billing')
    setResult(null)
    try {
      const r = (await billingRunFn()).data
      setResult(`Ben: ${r.drafted} ${t('invoicesDrafted')} (${r.month}, test) · ${r.flagged} ${t('flaggedUnpaid')}`)
    } catch (e) {
      console.error(e)
      setResult(t('somethingWrong'))
    } finally {
      setBusy(null)
    }
  }

  const shown = reports.find((r) => r.id === openReport)

  return (
    <div data-testid="owner-board" className="pointer-events-auto absolute inset-x-4 bottom-4 top-20 overflow-y-auto rounded-2xl bg-slate-50 p-4 text-slate-800 shadow-2xl">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <div className="text-xl font-extrabold">📋 {t('ownerBoard')}</div>
          <div className="text-xs text-slate-500">{academy.name} · {label(now, tz).split(',')[0]} ({zoneName(now, tz)}) · {t('liveUpdates')}</div>
        </div>
        <button data-testid="panel-close" aria-label="Close" onClick={onClose} className="rounded-lg bg-slate-200 px-3 py-1.5 text-sm hover:bg-slate-300">✕</button>
      </div>
      <RoleHowTo role="owner" className="mb-3" />

      {!(students.loaded && lessons.loaded) ? <BoardSkeleton /> : (<>
      <ValueStrip lessons={thisWeek.length} practised={new Set(thisWeek.map((l) => l.studentId)).size}
        minutes={minutesWeek} reports={reports.length} students={students.length}
        trials={trials.filter((x) => ms(x.createdAt) >= now - 7 * DAY).length} slipping={slipping.length} />

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Card title={`🗓️ ${t('todaysClasses')}`}>
          {todayItems.length === 0 && <Empty>{t('noClassesToday')}</Empty>}
          {todayItems.map((c) => (
            <div key={c.key} className="flex gap-2 py-0.5 text-sm">
              <span className="w-12 font-mono text-slate-500">{c.time}</span>
              <span className={c.kind === 'trial' ? 'font-semibold text-emerald-700' : c.kind === 'class' ? '' : 'text-amber-700'}>{c.text}</span>
            </div>
          ))}
          {changes.length > 0 && (
            <div className="mt-2 border-t pt-2">
              <div className="mb-1 text-xs font-semibold text-slate-500">{t('upcomingChanges')}</div>
              {changes.map((c) => (
                <div key={c.id} data-testid="schedule-change" className={`text-xs ${c.type === 'trial' ? 'text-emerald-700' : 'text-amber-700'}`}>
                  {label(ms(c.at), tz)} · {c.label}
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card title={`⏱️ ${t('practiceMinutes')}`}>
          <div data-testid="practice-minutes" className="text-3xl font-extrabold">{minutesWeek}<span className="ml-1 text-base font-semibold text-slate-500">{t('minThisWeek')}</span></div>
          <div className="text-xs text-slate-500">{t('lastWeek')}: {lastWeekMinutes} {t('minShort')} · {thisWeek.length} {t('lessonsThisWeek')}</div>
          <div className="mt-2 max-h-28 overflow-y-auto text-xs">
            {[...new Set(thisWeek.map((l) => l.studentId as string))].slice(0, 8).map((id) => (
              <div key={id} className="flex justify-between"><span>{names.get(id)}</span><span>{thisWeek.filter((l) => l.studentId === id).reduce((s, l) => s + (l.minutes || 0), 0)} min</span></div>
            ))}
          </div>
        </Card>

        <Card title={`⚠️ ${t('studentsSlipping')} (${slipping.length})`}>
          {slipping.length === 0 && <Empty>{t('nobodySlipping')}</Empty>}
          {slipping.slice(0, 6).map((s) => (
            <div key={s.id} className="flex justify-between py-0.5 text-sm"><span>{s.name}</span><span className="text-xs text-red-600">{s.reason}</span></div>
          ))}
        </Card>

        <Card title={`🎉 ${t('trialBookings')}`}>
          {trials.length === 0 && <Empty>—</Empty>}
          {trials.map((tr) => (
            <div key={tr.id} data-testid="trial-row" className="py-0.5 text-sm">
              {recent(tr.createdAt) && <span className="mr-1 rounded bg-emerald-500 px-1 text-[10px] font-bold text-white">NEW</span>}
              <span className="font-semibold">{tr.childName}</span>{tr.childAge ? ` (${tr.childAge})` : ''} · <span className="text-slate-600">{tr.slotLabel}</span>
              <div className="text-[11px] text-slate-400">{t('bookedBy')} Sunny (AI) · {tr.parentName}</div>
            </div>
          ))}
        </Card>

        <Card title={`🤖 ${t('staffLog')}`}>
          <div data-testid="staff-log" className="max-h-48 space-y-1 overflow-y-auto text-xs">
            {log.map((l) => (
              <div key={l.id} className={recent(l.at) ? 'rounded bg-yellow-50' : ''}>
                <span className="font-mono text-slate-400">{label(ms(l.at), tz).split(', ')[1]}</span>{' '}
                <span className={`font-semibold ${l.who === 'billing' ? 'text-violet-700' : l.who === 'front-desk' ? 'text-sky-700' : 'text-indigo-700'}`}>
                  {l.who === 'billing' ? 'Ben' : l.who === 'front-desk' ? 'Sunny' : l.who === 'teacher' ? academy.teacherName : l.who}
                </span>{' '}
                {l.handoff ? '📄 ' : ''}{l.what}
              </div>
            ))}
          </div>
        </Card>

        <Card title={`📈 ${t('thisMonthUsage')}`}>
          <UsageCard academyId={a} />
        </Card>
        <Card title={`⚡ ${t('aiSpeed')}`}>
          <SpeedCard academyId={a} />
        </Card>

        <Card title={`🏃 ${t('practiceBoard')}`}>
          {academy.showPracticeBoard === false ? (
            <Empty>{t('practiceBoardOff')}</Empty>
          ) : (
            <PracticeBoard enabled title="" rows={(() => {
              const by = new Map<string, number>()
              for (const l of thisWeek) by.set(l.studentId, (by.get(l.studentId) ?? 0) + (Number(l.minutes) || 0))
              return [...by.entries()].map(([id, minutes]) => ({ name: names.get(id) ?? id, minutes })).sort((x, y) => y.minutes - x.minutes)
            })()} />
          )}
        </Card>

        <Card title={`🗺️ ${t('skillProgress')}`}>
          <div data-testid="skills-summary" className="space-y-1 text-sm">
            {skills.length === 0 && <Empty>{t('noSkillsYet')}</Empty>}
            {(() => {
              const all = skills.flatMap((s) => (s.items ?? []) as { status: string; label: string }[])
              const mastered = all.filter((i) => i.status === 'mastered').length
              const practising = all.filter((i) => i.status === 'practising').length
              const near = skills
                .map((s) => ({ name: names.get(s.studentId) ?? s.studentId, n: ((s.items ?? []) as { status: string }[]).filter((i) => i.status === 'mastered').length }))
                .filter((x) => x.n > 0)
                .sort((x, y) => y.n - x.n)
                .slice(0, 4)
              return (
                <>
                  <div className="text-2xl font-extrabold">{mastered} <span className="text-sm font-semibold text-slate-500">{t('skill.mastered').toLowerCase()}</span> · {practising} {t('skill.practising').toLowerCase()}</div>
                  {near.map((x) => <div key={x.name} className="flex justify-between text-xs"><span>{x.name}</span><span>✅ {x.n}</span></div>)}
                </>
              )
            })()}
          </div>
        </Card>

        <Card title={`💳 ${t('billing')}`}>
          <div className="text-sm">{unpaid.length} {t('unpaidThisMonth')}{unpaid.some((u) => u.flagged) ? ` · ${t('flagged')}` : ''}</div>
          <div className="mt-1 max-h-20 overflow-y-auto text-xs text-slate-600">{unpaid.map((u) => names.get(u.studentId)).join(', ')}</div>
          <button data-testid="run-billing" disabled={busy !== null} onClick={runBilling} className="mt-2 rounded-lg bg-violet-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">
            {busy === 'billing' ? '…' : t('askBilling')}
          </button>
          <div className="mt-1 text-[11px] text-slate-400">{t('testModeNote')}</div>
        </Card>
      </div>
      </>)}

      <div className="mt-3 rounded-xl border border-indigo-200 bg-white p-3">
        <div className="flex flex-wrap items-center gap-3">
          <button data-testid="write-reports" disabled={busy !== null} onClick={runReports}
            className="rounded-xl bg-indigo-600 px-4 py-2 font-bold text-white shadow hover:bg-indigo-700 disabled:opacity-50">
            ✍️ {busy === 'reports' ? t('writingReports') : t('writeReports')}
          </button>
          <span data-testid="reports-count" className="text-sm text-slate-600">{reports.length}/{students.length || 20} {t('reportsForWeek')} {weekLabel(week, lang)}</span>
          {result && <span data-testid="board-result" className="text-sm font-semibold text-emerald-700">{result}</span>}
        </div>
        {reports.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {reports.sort((x, y) => String(x.studentName).localeCompare(String(y.studentName))).map((r) => (
              <button key={r.id} data-testid="report-chip" onClick={() => setOpenReport(r.id === openReport ? null : r.id)}
                className={`rounded-full px-2 py-0.5 text-xs ${r.id === openReport ? 'bg-indigo-600 text-white' : 'bg-indigo-50 text-indigo-800 hover:bg-indigo-100'}`}>
                {r.studentName}
              </button>
            ))}
          </div>
        )}
        {shown && (
          <div className="mt-2 grid gap-2 text-sm md:grid-cols-2">
            <div className="rounded-lg bg-slate-50 p-2"><div className="mb-1 text-xs font-bold text-slate-500">English</div>{shown.en}</div>
            <div className="rounded-lg bg-slate-50 p-2"><div className="mb-1 text-xs font-bold text-slate-500">한국어</div>{shown.ko}</div>
            <div className="text-[11px] text-slate-400 md:col-span-2">🤖 {t('writtenByAi')}</div>
          </div>
        )}
      </div>
    </div>
  )
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-white p-3 shadow-sm">
      <div className="mb-2 text-sm font-bold">{title}</div>
      {children}
    </div>
  )
}
const Empty = ({ children }: { children: React.ReactNode }) => <div className="text-sm text-slate-400">{children}</div>

/** This month's lesson minutes and AI cost estimate, from lessons actually run and metered AI usage (Phase 17). */
function UsageCard({ academyId }: { academyId: string }) {
  const { t } = useT()
  // This month in the academy's own time zone. Keyed by the month id, so the listeners below are set up once, not on
  // every render (a new Timestamp each render used to re-subscribe in a loop).
  const { timezone: tz } = useAcademy()
  const month = monthId(Date.now(), tz)
  const [minutes, setMinutes] = useState<number | null>(null) // null until loaded: never flash "0 minutes, $0"
  const [cost, setCost] = useState<number | null>(null)
  useEffect(() => {
    if (!academyId) return
    const now = Date.now()
    const monthBegin = Timestamp.fromMillis(monthStart(now, tz))
    const u1 = onSnapshot(query(collection(db, 'lessons'), where('academyId', '==', academyId), where('date', '>=', monthBegin)),
      (s) => setMinutes(s.docs.reduce((n, d) => n + (Number(d.get('minutes')) || 0), 0)))
    const u2 = onSnapshot(fsDoc(db, 'usage', `${academyId}_${month}`), (d) => setCost(Number(d.get('costUsd') ?? 0)))
    return () => (u1(), u2())
  }, [academyId, month, tz])
  return (
    <div data-testid="usage-card" className="text-sm">
      <div data-loaded={minutes !== null && cost !== null} className="text-2xl font-extrabold">{minutes ?? '…'} <span className="text-sm font-semibold text-slate-500">{t('lessonMinutesThisMonth')}</span></div>
      <div className="text-xs text-slate-500">{t('aiCostEstimate')}: {cost === null ? '…' : `$${cost < 1 ? cost.toFixed(3) : cost.toFixed(2)}`}</div>
    </div>
  )
}

/** AI speed (Phase 17): per-role response time from the usage meter, plus a live "measure now" call to the teacher model. */
function SpeedCard({ academyId }: { academyId: string }) {
  const { t } = useT()
  const { timezone: tz } = useAcademy()
  const month = monthId(Date.now(), tz)
  const [kinds, setKinds] = useState<Record<string, { msSum?: number; msN?: number; lastMs?: number; provider?: string }>>({})
  const [ping, setPing] = useState<{ provider: string; ms: number } | null>(null)
  const [measuring, setMeasuring] = useState(false)
  useEffect(() => {
    if (!academyId) return
    const off = onSnapshot(fsDoc(db, 'usage', `${academyId}_${month}`), (d) => setKinds((d.get('byKind') as typeof kinds) ?? {}))
    return () => off()
  }, [academyId, month])

  const roles: [string, string][] = [
    ['lesson', t('aiTeacher')], ['frontDesk', t('aiFrontDesk')], ['memory', t('aiMemory')],
    ['reports', t('aiReports')], ['unit', t('aiUnits')],
  ]
  const rows = roles.filter(([k]) => (kinds[k]?.msN ?? 0) > 0)
  const sec = (n: number) => `${(n / 1000).toFixed(1)}s`

  const measure = async () => {
    setMeasuring(true)
    try {
      const r = (await httpsCallable<object, { provider: string; ms: number }>(functions, 'ping')()).data
      setPing({ provider: r.provider, ms: r.ms })
    } catch { /* keep the last measurement */ }
    setMeasuring(false)
  }

  return (
    <div data-testid="speed-card" className="text-sm">
      <div className="flex items-center gap-2">
        <button onClick={measure} disabled={measuring}
          className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white enabled:hover:bg-indigo-500 disabled:opacity-50">
          {measuring ? '…' : t('speedMeasure')}
        </button>
        {ping && (
          <span data-testid="speed-ping" className="text-xs font-semibold text-slate-600">
            {t('aiTeacher')}: {sec(ping.ms)} · {ping.provider}
          </span>
        )}
      </div>
      {rows.length === 0 ? (
        <div className="mt-2 text-xs text-slate-500">{t('speedNoData')}</div>
      ) : (
        <div className="mt-2 space-y-1">
          {rows.map(([k, label]) => {
            const s = kinds[k]!
            return (
              <div key={k} className="flex items-baseline justify-between text-xs">
                <span className="font-semibold">{label} <span className="font-normal text-slate-400">{s.provider === 'fireworks' ? 'Fireworks' : 'OpenScale'}</span></span>
                <span className="text-slate-500">{sec((s.msSum ?? 0) / (s.msN ?? 1))} {t('speedAvg')} · {t('speedLast')} {sec(s.lastMs ?? 0)}</span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

/** The top of the board: what the AI staff did for this academy this week, in plain numbers (all live). */
function ValueStrip({ lessons, practised, minutes, reports, students, trials, slipping }: { lessons: number; practised: number; minutes: number; reports: number; students: number; trials: number; slipping: number }) {
  const { lang } = useT()
  const ko = lang === 'ko'
  // Staff time the AI took over this week: 10 minutes per weekly report written (the same assumption as /pricing).
  const hours = (reports * 10) / 60
  const tiles: [string, string, string | null][] = [
    [String(lessons), ko ? '1:1 AI 수업' : 'one-on-one AI lessons', practised ? `${practised}/${students} ${ko ? '명이 이번 주 연습' : 'students practised'}` : null],
    [String(minutes), ko ? '분 영어 말하기' : 'minutes of English spoken', null],
    [hours ? hours.toFixed(1) : '0', ko ? '시간 직원 업무 절약' : 'staff hours saved', `${reports}/${students} ${ko ? '리포트 작성' : 'reports written'}`],
    [String(trials), ko ? '써니가 예약한 체험' : 'trials booked by Sunny', slipping ? `${slipping} ${ko ? '명 주의 필요' : 'students need a look'}` : null],
  ]
  return (
    <div data-testid="value-strip" className="mb-3 overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 p-4 text-white shadow-lg">
      <div className="text-xs font-bold uppercase tracking-wider text-orange-300">{ko ? '이번 주 AI 직원의 성과' : 'What your AI staff did this week'}</div>
      <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {tiles.map(([n, label, sub]) => (
          <div key={label} className="rounded-xl bg-white/[0.07] p-3 ring-1 ring-white/10">
            <div className="text-3xl font-extrabold leading-none tracking-tight">{n}</div>
            <div className="mt-1.5 text-xs leading-snug text-slate-300">{label}</div>
            {sub && <div className="mt-1 text-[11px] font-semibold text-slate-400">{sub}</div>}
          </div>
        ))}
      </div>
    </div>
  )
}

/** Shown for the second or two before the board's data arrives, instead of a board full of zeros. */
function BoardSkeleton() {
  const { t } = useT()
  return (
    <div data-testid="board-loading" aria-label={t('loading')} className="animate-pulse">
      <div className="mb-3 h-36 rounded-2xl bg-slate-800/90" />
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => <div key={i} className="h-32 rounded-xl bg-white shadow-sm" />)}
      </div>
    </div>
  )
}
