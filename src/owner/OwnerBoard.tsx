import { weekLabel } from '../lib/weekLabel'
import { addDoc, collection, doc as fsDoc, limit, onSnapshot, orderBy, query, serverTimestamp, Timestamp, where, type DocumentData } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { DAY, addLocalDays, dayStart, dow, label, monthId, monthStart, weekId, weekStart, zoneName } from '../../functions/src/kst'
import { TEACHERS, isTeacherId } from '../../functions/src/teachers'
import { db, functions } from '../lib/firebase'
import { effectiveCurrency, useAcademy } from '../lib/academy'
import { useT } from '../lib/i18n'
import { useSession } from '../lib/session'
import { PracticeBoard } from '../habits/Habits'
import { RoleHowTo } from '../ui/RoleHowTo'
import { PilotResultsCard, PlanBillingCard, pilotNumbers, planFor, usePlanData } from './BusinessCards'

type Doc = DocumentData & { id: string }
const ms = (v: unknown) => (v instanceof Timestamp ? v.toMillis() : typeof v === 'number' ? v : 0)

interface Live<T> { docs: T[]; loaded: boolean; error: boolean; retry: () => void }

/** Live query results with a visible error and a retry, so a failed listener never looks like an empty academy. */
function useLive(q: ReturnType<typeof query> | null, deps: unknown[]): Live<Doc> {
  const [state, setState] = useState<{ docs: Doc[]; loaded: boolean; error: boolean }>({ docs: [], loaded: false, error: false })
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!q) return
    setState((x) => ({ ...x, error: false }))
    return onSnapshot(
      q,
      (s) => setState({ docs: s.docs.map((d) => ({ id: d.id, ...(d.data() as DocumentData) })), loaded: true, error: false }),
      (e) => (console.error(e), setState((x) => ({ ...x, loaded: true, error: true }))),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])
  const retry = useCallback(() => setTick((n) => n + 1), [])
  return useMemo(() => ({ ...state, retry }), [state, retry])
}

const writeReportsFn = httpsCallable<object, { written: number; failed: number; failedIds?: string[]; skipped?: number; ms: number }>(functions, 'writeReports', { timeout: 180000 })
const billingRunFn = httpsCallable<object, { drafted: number; flagged: number; month: string; needsTuition?: boolean; ms: number }>(functions, 'billingRun')

import { slippingStudents, type SlippingRow } from '../lib/boardMetrics'

/** The owner's board (SPEC section 8): everything the AI staff did, live. */
export function OwnerBoard({ onClose, onOpenSetup }: { onClose: () => void; onOpenSetup?: () => void }) {
  const { t, lang } = useT()
  const academy = useAcademy()
  const { profile } = useSession()
  const a = profile?.academyId ?? ''
  const tz = academy.timezone
  const now = Date.now()
  const week = weekId(now, tz)
  const weekBegin = weekStart(now, tz)
  const weekBeginTs = useMemo(() => Timestamp.fromMillis(weekBegin), [weekBegin])
  // A boundary that only moves once a day: `now` changes on every render, and a new Timestamp in the listener's deps
  // would tear down and re-create the lessons subscription on each render (every snapshot re-rendering again).
  const today0 = dayStart(now, tz)
  const lessonsSince = useMemo(() => Timestamp.fromMillis(addLocalDays(today0, -28, tz)), [today0, tz])

  const students = useLive(a ? query(collection(db, 'students'), where('academyId', '==', a)) : null, [a])
  const classes = useLive(a ? query(collection(db, 'classes'), where('academyId', '==', a)) : null, [a])
  const schedule = useLive(a ? query(collection(db, 'schedule'), where('academyId', '==', a)) : null, [a])
  const lessons = useLive(a ? query(collection(db, 'lessons'), where('academyId', '==', a), where('date', '>=', lessonsSince)) : null, [a, lessonsSince])
  const trials = useLive(a ? query(collection(db, 'trialBookings'), where('academyId', '==', a), orderBy('createdAt', 'desc'), limit(60)) : null, [a])
  const log = useLive(a ? query(collection(db, 'staffLog'), where('academyId', '==', a), orderBy('at', 'desc'), limit(14)) : null, [a])
  const reportsWeek = useLive(a ? query(collection(db, 'reports'), where('academyId', '==', a), where('week', '==', week)) : null, [a, week])
  const reportsAll = useLive(a ? query(collection(db, 'reports'), where('academyId', '==', a), limit(300)) : null, [a])
  const invoices = useLive(a ? query(collection(db, 'invoices'), where('academyId', '==', a), where('month', '==', monthId(now, tz))) : null, [a, tz])
  const skills = useLive(a ? query(collection(db, 'skills'), where('academyId', '==', a)) : null, [a])

  const [busy, setBusy] = useState<'reports' | 'billing' | null>(null)
  const [result, setResult] = useState<string | null>(null)
  const [failedIds, setFailedIds] = useState<string[]>([])
  const [openReport, setOpenReport] = useState<string | null>(null)
  const [noted, setNoted] = useState<Record<string, boolean>>({})
  const [noteError, setNoteError] = useState<string | null>(null)

  const names = useMemo(() => new Map(students.docs.map((s) => [s.id, s.name as string])), [students.docs])
  // The AI teacher each class actually uses (each class can pick Ms. Kim, Ms. Luna or Mr. Max).
  const teacherOfClass = useMemo(() => (classId: unknown, className: unknown) => {
    const c = classes.docs.find((x) => x.id === classId || String(x.name) === String(className))
    const tid = c?.aiTeacherId as string | undefined
    return isTeacherId(tid) && tid !== 'ms-kim' ? TEACHERS[tid].name : academy.teacherName
  }, [classes.docs, academy.teacherName])

  // Today's classes (the academy's own time zone) plus one-off entries today
  const today = dayStart(now, tz)
  const todayItems = useMemo(() => {
    const todayDow = dow(now, tz)
    const cs = schedule.docs.filter((s) => s.type === 'class' && s.day === todayDow).map((s) => ({ key: s.id, time: s.time as string, text: `${s.className} class · ${teacherOfClass(s.classId, s.className)} (AI)`, kind: 'class' }))
    const oneOffs = schedule.docs
      .filter((s) => s.type !== 'class' && ms(s.at) >= today && ms(s.at) < addLocalDays(now, 1, tz))
      .map((s) => ({ key: s.id, time: label(ms(s.at), tz).split(', ')[1], text: s.label as string, kind: s.type as string }))
    return [...cs, ...oneOffs].sort((x, y) => x.time.localeCompare(y.time))
  }, [schedule.docs, now, today, tz, teacherOfClass])
  const changes = schedule.docs.filter((s) => s.type !== 'class' && ms(s.at) >= today).sort((x, y) => ms(x.at) - ms(y.at)).slice(0, 6)

  // Rolling seven-day activity (clearly labelled) alongside the real calendar week. Tuesday-morning rollover still
  // has a full week of activity to show, and every number stays truthful.
  const last7Start = addLocalDays(now, -7, tz)
  const prev7Start = addLocalDays(now, -14, tz)
  const last7 = lessons.docs.filter((l) => ms(l.date) >= last7Start)
  const prev7 = lessons.docs.filter((l) => ms(l.date) >= prev7Start && ms(l.date) < last7Start)
  const thisWeek = lessons.docs.filter((l) => ms(l.date) >= weekBegin)
  const sumMin = (ls: Doc[]) => ls.reduce((s, l) => s + (Number(l.minutes) || 0), 0)
  const oneOnOne = (ls: Doc[]) => ls.filter((l) => l.source !== 'group')
  // Practice minutes are one-on-one minutes everywhere on this board (group participation is shown separately).
  const minutes7 = sumMin(oneOnOne(last7))
  const minutesPrev7 = sumMin(oneOnOne(prev7))
  const minutesWeek = sumMin(oneOnOne(thisWeek))
  const reports7 = reportsAll.docs.filter((r) => ms(r.createdAt) >= last7Start).length
  const trials7 = trials.docs.filter((x) => ms(x.createdAt) >= last7Start).length
  const practised7 = new Set(oneOnOne(last7).map((l) => l.studentId)).size
  const slipping = useMemo(
    () => slippingStudents(
      students.docs.map((s) => ({ id: s.id, name: String(s.name ?? ''), joinedAt: s.joinedAt ? ms(s.joinedAt) : null })),
      lessons.docs.map((l) => ({ studentId: l.studentId as string, date: ms(l.date), score: l.score as number | null, minutes: Number(l.minutes) || 0, source: l.source as string })),
      now,
      lang,
    ),
    [students.docs, lessons.docs, now, lang],
  )

  const unpaid = invoices.docs.filter((i) => i.status === 'unpaid')
  const recent = (v: unknown) => now - ms(v) < 30 * 60_000
  const hasError = students.error || lessons.error || schedule.error || trials.error || reportsWeek.error || invoices.error || skills.error

  const runReports = async (onlyIds?: string[]) => {
    setBusy('reports')
    setResult(null)
    setFailedIds([])
    const t0 = performance.now()
    try {
      const r = (await writeReportsFn(onlyIds ? { studentIds: onlyIds } : {})).data
      const skipped = r.skipped ?? 0
      const total = r.written + r.failed + skipped
      const secs = ((performance.now() - t0) / 1000).toFixed(1)
      setResult(r.failed
        ? `${t('reportsDone')}: ${r.written + skipped}/${total} · ${secs}s — ${t('reportsFailedNote')}`
        : `${t('reportsDone')}: ${r.written + skipped}/${total} · ${secs}s${skipped && !r.written ? ` (${skipped} ${lang === 'ko' ? '이미 작성됨' : 'already written'})` : ''}`)
      if (r.failedIds?.length) setFailedIds(r.failedIds)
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
      setResult(r.needsTuition ? t('needsTuition') : `Ben: ${r.drafted} ${t('invoicesDrafted')} (${r.month}, test) · ${r.flagged} ${t('flaggedUnpaid')}`)
    } catch (e) {
      console.error(e)
      setResult(t('somethingWrong'))
    } finally {
      setBusy(null)
    }
  }
  const sendCheckIn = async (row: SlippingRow) => {
    setNoteError(null)
    try {
      await addDoc(collection(db, 'teacherNotes'), {
        academyId: a, studentId: row.id,
        text: lang === 'ko' ? `${row.name} 학생과 다음 수업에서 가볍게 이야기하고 쉬운 문제부터 연습해 주세요.` : `Check in with ${row.name} next lesson and start with something easier.`,
        authorName: profile?.displayName ?? 'Owner', active: true, createdAt: serverTimestamp(),
      })
      setNoted((x) => ({ ...x, [row.id]: true }))
    } catch (e) {
      console.error(e)
      setNoteError(t('sendFailed'))
    }
  }

  const shown = reportsWeek.docs.find((r) => r.id === openReport)
  const studentCount = students.docs.length
  // The Academy World subscription (paid to Subbins LLC), and what the pilot did from real records.
  const planData = usePlanData(a)
  const plan = planFor(planData.createdAt, now, studentCount, effectiveCurrency(academy))
  const pilot = pilotNumbers(planData.createdAt, now, lessons.docs, reportsAll.docs, trials.docs)

  return (
    <div data-testid="owner-board" className="pointer-events-auto absolute inset-x-4 bottom-4 top-20 overflow-y-auto rounded-2xl bg-slate-50 p-4 text-slate-800 shadow-2xl">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <div className="text-xl font-extrabold">📋 {t('ownerBoard')}</div>
          <div className="text-xs text-slate-500">{academy.name} · {label(now, tz).split(',')[0]} ({zoneName(now, tz)}) · {t('liveUpdates')}</div>
          {academy.demo && <div data-testid="shared-demo-notice" className="mt-0.5 text-[11px] text-slate-400">{t('sharedDemoNotice')}</div>}
        </div>
        <button data-testid="panel-close" aria-label="Close" onClick={onClose} className="rounded-lg bg-slate-200 px-3 py-1.5 text-sm hover:bg-slate-300">✕</button>
      </div>
      <RoleHowTo role="owner" className="mb-3" />

      {hasError && (
        <div data-testid="board-error" role="alert" className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800 ring-1 ring-red-200">
          <span>{t('loadFailed')} {t('offlineNote')}</span>
          <button onClick={() => { students.retry(); lessons.retry(); schedule.retry(); trials.retry(); reportsWeek.retry(); invoices.retry(); skills.retry() }} className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-bold text-white">{t('retry')}</button>
        </div>
      )}

      {!(students.loaded && lessons.loaded) ? <BoardSkeleton /> : (<>
      <ValueStrip lessons={oneOnOne(last7).length} practised={practised7} minutes={minutes7} reports={reports7}
        students={studentCount} trials={trials7} slipping={slipping.length} />

      <div className="mb-3 grid grid-cols-1 gap-3 lg:grid-cols-[2fr_1fr]">
        <PilotResultsCard n={pilot} plan={plan} now={now} />
        <PlanBillingCard plan={plan} request={planData.request} loaded={planData.loaded} />
      </div>

      <div className="mb-3 rounded-xl border border-indigo-200 bg-white p-3">
        <div className="flex flex-wrap items-center gap-3">
          <button data-testid="write-reports" disabled={busy !== null || studentCount === 0} onClick={() => void runReports()}
            className="rounded-xl bg-indigo-600 px-4 py-2 font-bold text-white shadow hover:bg-indigo-700 disabled:opacity-50">
            ✍️ {busy === 'reports' ? t('writingReports') : t('writeReports')}
          </button>
          {failedIds.length > 0 && (
            <button data-testid="retry-reports" disabled={busy !== null} onClick={() => void runReports(failedIds)}
              className="rounded-xl bg-amber-500 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">
              ↻ {t('retryFailed')} ({failedIds.length})
            </button>
          )}
          <span data-testid="reports-count" className="text-sm text-slate-600">
            {studentCount === 0 ? '—' : `${reportsWeek.docs.length}/${studentCount}`} {t('reportsForWeek')} {weekLabel(week, lang)}
            {busy === 'reports' && studentCount > 0 && <span className="ml-2 font-semibold text-indigo-700">{t('reportsProgress')} {reportsWeek.docs.length}/{studentCount}</span>}
          </span>
          {result && <span data-testid="board-result" role="status" className="text-sm font-semibold text-emerald-700">{result}</span>}
        </div>
        {studentCount === 0 && <div className="mt-2 text-sm text-slate-400">{lang === 'ko' ? '학생을 추가하면 이번 주 리포트를 쓸 수 있어요.' : 'Add students to write this week’s reports.'}</div>}
        {reportsWeek.docs.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {[...reportsWeek.docs].sort((x, y) => String(x.studentName).localeCompare(String(y.studentName))).map((r) => (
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
          <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">{t('last7Days')}</div>
          <div data-testid="practice-minutes" className="text-3xl font-extrabold">{minutes7}<span className="ml-1 text-base font-semibold text-slate-500">{t('minShort')}</span></div>
          <div className="text-xs text-slate-500">
            {t('prev7Days')}: {minutesPrev7} {t('minShort')}
            {minutesPrev7 > 0 && (() => { const pct = Math.round(((minutes7 - minutesPrev7) / minutesPrev7) * 100); return <span className={`ml-1.5 font-bold ${pct >= 0 ? 'text-emerald-700' : 'text-amber-700'}`}>{pct >= 0 ? '+' : ''}{pct}%</span> })()}
          </div>
          <div className="mt-1 border-t pt-1 text-xs text-slate-500">{t('thisCalendarWeek')}: {minutesWeek} {t('minShort')} · {oneOnOne(thisWeek).length} {t('thisWeekLessons')}</div>
          <div className="mt-2 max-h-28 overflow-y-auto text-xs">
            {[...new Set(oneOnOne(last7).map((l) => l.studentId as string))].slice(0, 8).map((id) => (
              <div key={id} className="flex justify-between"><span>{names.get(id)}</span><span>{oneOnOne(last7).filter((l) => l.studentId === id).reduce((s, l) => s + (l.minutes || 0), 0)} min</span></div>
            ))}
            {last7.length === 0 && <span className="text-slate-400">{lang === 'ko' ? '최근 7일 동안 기록된 연습이 없어요.' : 'No practice recorded in the last 7 days yet.'}</span>}
          </div>
        </Card>

        <Card title={`⚠️ ${t('studentsSlipping')} (${slipping.length})`}>
          {slipping.length === 0 && <Empty>{t('nobodySlipping')}</Empty>}
          {noteError && <div role="alert" className="mb-1 text-xs text-red-700">{noteError}</div>}
          {slipping.slice(0, 6).map((s) => (
            <div key={s.id} className="flex items-center justify-between gap-2 py-0.5 text-sm">
              <span>{s.name}</span>
              <span className="flex items-center gap-1.5">
                <span className="text-xs text-red-600">{s.reason}</span>
                <button data-testid="slipping-note" disabled={noted[s.id]} onClick={() => void sendCheckIn(s)} title={t('noteForKim')} className="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-200 disabled:opacity-60">
                  {noted[s.id] ? '✓' : lang === 'ko' ? '메모' : 'Note'}
                </button>
              </span>
            </div>
          ))}
        </Card>

        <Card title={`🎉 ${t('trialBookings')}`}>
          {trials.docs.length === 0 && <Empty>—</Empty>}
          {trials.docs.slice(0, 8).map((tr) => (
            <div key={tr.id} data-testid="trial-row" className="py-0.5 text-sm">
              {recent(tr.createdAt) && <span className="mr-1 rounded bg-emerald-500 px-1 text-[10px] font-bold text-white">NEW</span>}
              <span className="font-semibold">{tr.childName}</span>{tr.childAge ? ` (${tr.childAge})` : ''} · <span className="text-slate-600">{tr.slotLabel}</span>
              <div className="text-[11px] text-slate-400">{t('bookedBy')} Sunny (AI) · {tr.parentName}</div>
            </div>
          ))}
        </Card>

        <Card title={`🤖 ${t('staffLog')}`}>
          <div data-testid="staff-log" className="max-h-48 space-y-1 overflow-y-auto text-xs">
            {log.docs.length === 0 && <Empty>{t('nothingYet')}</Empty>}
            {log.docs.map((l) => (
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
              for (const l of oneOnOne(last7)) by.set(l.studentId, (by.get(l.studentId) ?? 0) + (Number(l.minutes) || 0))
              return [...by.entries()].map(([id, minutes]) => ({ name: names.get(id) ?? id, minutes })).sort((x, y) => y.minutes - x.minutes)
            })()} />
          )}
        </Card>

        <Card title={`🗺️ ${t('skillProgress')}`}>
          <div data-testid="skills-summary" className="space-y-1 text-sm">
            {skills.docs.length === 0 && <Empty>{t('noSkillsYet')}</Empty>}
            {(() => {
              const all = skills.docs.flatMap((s) => (s.items ?? []) as { status: string; label: string }[])
              const mastered = all.filter((i) => i.status === 'mastered').length
              const practising = all.filter((i) => i.status === 'practising').length
              const near = skills.docs
                .map((s) => ({ name: names.get(s.studentId as string) ?? (s.studentId as string), n: ((s.items ?? []) as { status: string }[]).filter((i) => i.status === 'mastered').length }))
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
          <div data-testid="tuition-flow-note" className="mb-1 text-[11px] text-slate-500">{lang === 'ko' ? '학부모 수강료 청구서 — 학원이 학부모에게 받는 금액. 벤(AI)이 테스트 모드로 초안만 작성해요.' : 'Tuition invoices to parents — what your academy charges families. Ben (AI) drafts them in test mode only.'}</div>
          <div className="text-sm">{unpaid.length} {t('unpaidThisMonth')}{unpaid.some((u) => u.flagged) ? ` · ${t('flagged')}` : ''}</div>
          <div className="mt-1 max-h-20 overflow-y-auto text-xs text-slate-600">{unpaid.map((u) => names.get(u.studentId as string)).join(', ')}</div>
          {/* Ben can only draft invoices for students, at the academy's tuition: say what's missing instead of offering a
              button that can't do anything (a brand-new academy has neither yet). */}
          {studentCount === 0 || !(Number(academy.tuitionMonthly) > 0) ? (
            <div data-testid="billing-not-ready" className="mt-2 rounded-lg bg-violet-50 p-2 text-xs text-violet-900">
              {studentCount === 0
                ? (lang === 'ko' ? '학생을 추가하면 벤이 청구서 초안을 만들 수 있어요.' : 'Add students first; then Ben can draft their invoices.')
                : (lang === 'ko' ? '설정에서 월 수강료를 입력하면 벤이 청구서 초안을 만들 수 있어요.' : 'Set your monthly tuition in Setup; then Ben can draft invoices.')}
              {onOpenSetup && (
                <button data-testid="billing-open-setup" onClick={onOpenSetup} className="ml-1 font-semibold underline">{lang === 'ko' ? '설정 열기' : 'Open Setup'}</button>
              )}
            </div>
          ) : (
            <button data-testid="run-billing" disabled={busy !== null} onClick={runBilling} className="mt-2 rounded-lg bg-violet-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">
              {busy === 'billing' ? '…' : t('askBilling')}
            </button>
          )}
          <div className="mt-1 text-[11px] text-slate-400">{t('testModeNote')}</div>
        </Card>
      </div>
      </>)}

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
  const [err, setErr] = useState(false)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!academyId) return
    setErr(false)
    const now = Date.now()
    const monthBegin = Timestamp.fromMillis(monthStart(now, tz))
    const u1 = onSnapshot(query(collection(db, 'lessons'), where('academyId', '==', academyId), where('date', '>=', monthBegin)),
      (s) => setMinutes(s.docs.reduce((n, d) => n + (Number(d.get('minutes')) || 0), 0)), () => setErr(true))
    const u2 = onSnapshot(fsDoc(db, 'usage', `${academyId}_${month}`), (d) => setCost(Number(d.get('costUsd') ?? 0)), () => setErr(true))
    return () => (u1(), u2())
  }, [academyId, month, tz, tick])
  return (
    <div data-testid="usage-card" className="text-sm">
      {err ? (
        <div className="text-xs text-red-700">{t('loadFailed')} <button onClick={() => setTick((n) => n + 1)} className="font-bold underline">{t('retry')}</button></div>
      ) : (<>
        <div data-loaded={minutes !== null && cost !== null} className="text-2xl font-extrabold">{minutes ?? '…'} <span className="text-sm font-semibold text-slate-500">{t('lessonMinutesThisMonth')}</span></div>
        <div className="text-xs text-slate-500">{t('aiCostEstimate')}: {cost === null ? '…' : `$${cost < 1 ? cost.toFixed(3) : cost.toFixed(2)}`}</div>
      </>)}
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
  const [pingError, setPingError] = useState(false)
  useEffect(() => {
    if (!academyId) return
    const off = onSnapshot(fsDoc(db, 'usage', `${academyId}_${month}`), (d) => setKinds((d.get('byKind') as typeof kinds) ?? {}), () => undefined)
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
    setPingError(false)
    try {
      const r = (await httpsCallable<object, { provider: string; ms: number }>(functions, 'ping')()).data
      setPing({ provider: r.provider, ms: r.ms })
    } catch {
      setPingError(true)
    }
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
        {pingError && <span className="text-xs text-red-700">{t('somethingWrong')}</span>}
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

/** The top of the board: what the AI staff did for this academy in the last seven days (clearly labelled), live. */
function ValueStrip({ lessons, practised, minutes, reports, students, trials, slipping }: { lessons: number; practised: number; minutes: number; reports: number; students: number; trials: number; slipping: number }) {
  const { t, lang } = useT()
  const ko = lang === 'ko'
  const tiles: [string, string, string | null][] = [
    [String(lessons), ko ? '1:1 AI 수업' : 'one-on-one AI lessons', students ? `${practised}/${students} ${ko ? '명이 최근 7일 연습' : 'students practised'}` : null],
    [String(minutes), ko ? '분 1:1 영어 연습' : 'minutes of one-on-one English practice', null],
    [String(reports), ko ? '개 학부모 리포트 (영·한)' : 'parent reports written (English + Korean)', null],
    [String(trials), ko ? '써니가 예약한 체험' : 'trials booked by Sunny', slipping ? `${slipping} ${ko ? '명 주의 필요' : 'students need a look'}` : null],
  ]
  return (
    <div data-testid="value-strip" className="mb-3 overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 p-4 text-white shadow-lg">
      <div className="text-xs font-bold uppercase tracking-wider text-orange-300">{ko ? '최근 7일 AI 직원의 성과' : 'What your AI staff did in the last 7 days'}</div>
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
