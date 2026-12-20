// Owner's board: "Plan & billing" (the Academy World subscription the academy pays Subbins LLC) and "Pilot results"
// (what the pilot actually did, from real data, with clearly labelled, sourced estimates next to the price).
// Card payment happens only on Stripe's hosted checkout (Payment Links); switching the academy to paid is still a
// manual step by Subbins, prompted by the Stripe subscription or an activation request.
import { doc, onSnapshot, Timestamp, type DocumentData } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { useEffect, useState } from 'react'
import { db, functions } from '../lib/firebase'
import { useT } from '../lib/i18n'
import { useAcademy } from '../lib/academy'
import { useSession } from '../lib/session'
import { stripeCheckoutUrl, stripeTestCheckoutUrl } from '../lib/stripe'
import { friendlyError } from '../lib/errors'
import { formatPlanMoney, planFor, PILOT_DAYS, type PlanView } from '../../functions/src/plan'

type Doc = DocumentData & { id: string }
const ms = (v: unknown) => (v instanceof Timestamp ? v.toMillis() : typeof v === 'number' ? v : 0)
const DAY = 86_400_000

/** Sources for the estimates (also cited in README "What an academy gains"). */
export const SOURCES = {
  teacherTalk: 'https://core.ac.uk/download/487625692.pdf',
  talis: 'https://doi.org/10.1787/90df6235-en',
}

const requestActivationFn = httpsCallable<object, { status: string; requestedAt: number; already: boolean }>(functions, 'requestActivation')

/** The academy record's sign-up date (pilot start) and the owner's activation request, live. */
export function usePlanData(academyId: string) {
  const [createdAt, setCreatedAt] = useState(0)
  const [request, setRequest] = useState<{ requestedAt: number } | null>(null)
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    if (!academyId) return
    const u1 = onSnapshot(doc(db, 'academies', academyId), (d) => setCreatedAt(ms(d.get('createdAt'))), () => undefined)
    const u2 = onSnapshot(doc(db, 'activationRequests', academyId),
      (d) => { setRequest(d.exists() ? { requestedAt: ms(d.get('requestedAt')) } : null); setLoaded(true) },
      () => setLoaded(true))
    return () => (u1(), u2())
  }, [academyId])
  return { createdAt, request, loaded }
}

export function PlanBillingCard({ plan, request, loaded }: { plan: PlanView; request: { requestedAt: number } | null; loaded: boolean }) {
  const academyForPay = useAcademy()
  const { user } = useSession()
  const payUrl = stripeCheckoutUrl(plan.currency, academyForPay.academyId ?? '', user?.email)
  const testUrl = academyForPay.demo ? stripeTestCheckoutUrl(plan.currency, academyForPay.academyId ?? '') : null
  const { lang, t } = useT()
  const ko = lang === 'ko'
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [justSent, setJustSent] = useState(false)
  // Shared demo only: every judge can press the button themselves. Hiding the stored receipt is local to this
  // screen; pressing again calls the same idempotent request, which keeps the first request and its date.
  const demo = useAcademy().demo
  const [demoReset, setDemoReset] = useState(false)
  const money = (n: number) => formatPlanMoney(n, plan.currency)
  const ask = async () => {
    setBusy(true)
    setErr(null)
    try {
      await requestActivationFn({})
      setJustSent(true)
      setDemoReset(false)
    } catch (e) {
      console.error(e)
      setErr(friendlyError(e, t))
    } finally {
      setBusy(false)
    }
  }
  const received = justSent || (request && !demoReset)
  const rows: [string, string, string][] = [
    ['plan-name', ko ? '현재 요금제' : 'Current plan', plan.plan === 'pilot' ? (ko ? `무료 파일럿 (${PILOT_DAYS}일)` : `Free pilot (${PILOT_DAYS} days)`) : (ko ? '무료 파일럿 종료' : 'Free pilot ended')],
    ['plan-days', ko ? '남은 기간' : 'Days left', ko ? `${plan.daysLeft}일` : `${plan.daysLeft} day${plan.daysLeft === 1 ? '' : 's'}`],
    ['plan-students', ko ? '등록 학생' : 'Enrolled students', String(plan.students)],
    ['plan-monthly', ko ? '파일럿 후 월 요금' : 'Monthly price after the pilot', `${money(plan.monthlyAfterPilot)} (${plan.students} × ${money(plan.pricePerStudent)})`],
    ['plan-due', ko ? '오늘 결제 금액' : 'Amount due today', money(0)],
    ['plan-autocharge', ko ? '자동 결제' : 'Automatic charging', ko ? '구독 전에는 꺼짐' : 'Off until you subscribe'],
  ]
  return (
    <div data-testid="plan-card" className="rounded-xl border border-orange-200 bg-white p-3 shadow-sm">
      <div className="text-sm font-bold">🧾 {ko ? '요금제와 결제' : 'Plan & billing'}</div>
      <div className="mb-2 text-[11px] text-slate-500">
        {ko ? '아카데미 월드 구독료 — 학원이 Subbins LLC에 내는 금액이에요 (학부모 수강료가 아니에요).' : 'Your Academy World subscription — what your academy pays Subbins LLC (not the tuition parents pay you).'}
      </div>
      <dl className="space-y-1 text-sm">
        {rows.map(([id, k, v]) => (
          <div key={id} className="flex justify-between gap-3"><dt className="text-slate-500">{k}</dt><dd data-testid={id} className="text-right font-semibold">{v}</dd></div>
        ))}
      </dl>
      <div className="mt-3">
        {received ? (
          <div data-testid="activation-received" role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">
            ✓ {ko ? '요청이 접수됐어요. Subbins에서 연락드릴게요.' : 'Request received, Subbins will contact you.'}
            {request?.requestedAt ? <span className="ml-1 font-normal text-emerald-700">({new Date(request.requestedAt).toLocaleDateString(ko ? 'ko-KR' : 'en-US')})</span> : null}
            {demo && (
              <button data-testid="activation-demo-reset" onClick={() => (setDemoReset(true), setJustSent(false))} className="mt-1 block text-xs font-normal text-emerald-900 underline">
                {ko ? '공유 데모: 다시 눌러 테스트하기' : 'Shared demo: reset button to test again'}
              </button>
            )}
          </div>
        ) : (
          <button data-testid="request-activation" disabled={busy || !loaded} onClick={() => void ask()}
            className="w-full rounded-lg bg-orange-500 px-3 py-2 text-sm font-bold text-white hover:bg-orange-600 disabled:opacity-50">
            {busy ? '…' : ko ? '유료 전환 요청' : 'Request paid activation'}
          </button>
        )}
        {err && <div role="alert" className="mt-1 text-xs text-red-700">{err}</div>}
        {payUrl && (
          academyForPay.demo ? (
            <div data-testid="stripe-demo-note" className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 ring-1 ring-slate-200">
              💳 {ko ? '실제 학원에서는 여기서 Stripe 카드 결제로 구독해요. 공유 데모에서는 Stripe 테스트 모드로 체험할 수 있어요 (실제 결제 없음).' : 'In a real academy this opens live Stripe checkout. In the shared demo you can try it in Stripe test mode (no real payment).'}
              {testUrl && (
                <>
                  <a data-testid="stripe-test-checkout" href={testUrl} target="_blank" rel="noopener noreferrer"
                    className="mt-1.5 block rounded-lg bg-slate-800 px-3 py-1.5 text-center font-bold text-white hover:bg-slate-700">
                    {ko ? '테스트 결제 체험하기 (Stripe 테스트 모드)' : 'Try checkout (Stripe test mode)'}
                  </a>
                  <span className="mt-1 block">{ko ? '테스트 카드: 4242 4242 4242 4242, 미래 날짜, 아무 CVC' : 'Test card: 4242 4242 4242 4242, any future date, any CVC'}</span>
                </>
              )}
            </div>
          ) : (
            <a data-testid="stripe-subscribe" href={payUrl} target="_blank" rel="noopener noreferrer"
              className="mt-2 block w-full rounded-lg bg-slate-900 px-3 py-2 text-center text-sm font-bold text-white hover:bg-slate-800">
              💳 {ko ? `Stripe 카드로 구독하기 (학생 ${plan.students}명)` : `Subscribe with card via Stripe (${plan.students} students)`}
            </a>
          )
        )}
        {payUrl && !academyForPay.demo && (
          <div data-testid="stripe-after-pay" className="mt-1 text-[11px] text-slate-500">
            {ko ? '이미 구독하셨나요? Subbins가 영업일 하루 안에 학원을 유료로 전환하고 이메일로 알려 드려요.' : 'Already subscribed? Subbins switches your academy to paid within one business day and confirms by email.'}
          </div>
        )}
        <div className="mt-1.5 text-[11px] text-slate-400">
          {payUrl
            ? (ko ? `결제는 Stripe 화면에서 이루어지고 카드 정보는 Stripe만 보관해요. 결제 화면에서 학생 수(${plan.students}명)를 수량으로 입력하세요. 구독하는 순간부터 매월 청구되니, 파일럿이 끝날 때(${plan.daysLeft}일 남음)까지 기다려도 돼요.` : `Payment happens on Stripe's page and only Stripe holds the card. Enter your student count (${plan.students}) as the quantity at checkout. Billing starts when you subscribe and repeats monthly, so you can wait until your pilot ends (${plan.daysLeft} days left).`)
            : (ko ? '앱에서는 결제가 이루어지지 않아요. 카드 정보를 받지 않고, 요청하시면 Subbins가 직접 연락드려요.' : 'Nothing is charged in the app and no card is taken: Subbins contacts you to activate.')}
        </div>
      </div>
    </div>
  )
}

export interface PilotNumbers {
  since: number
  sincePilotStart: boolean
  practised: number
  lessons: number
  practiceMinutes: number
  speakingSeconds: number
  voiceLessons: number
  reports: number
  trials: number
}

/** Pilot results from real records: since the pilot started (at most the last 28 days the board loads). */
export function pilotNumbers(createdAt: number, now: number, lessons: Doc[], reports: Doc[], trials: Doc[]): PilotNumbers {
  const floor = now - 28 * DAY
  const sincePilotStart = createdAt > floor
  const since = Math.max(createdAt || floor, floor)
  // One-on-one lessons only: a group class is participation, not a one-on-one practice session.
  const ls = lessons.filter((l) => ms(l.date) >= since && l.source !== 'group')
  const voice = ls.filter((l) => Number(l.speakingSeconds) > 0)
  return {
    since, sincePilotStart,
    practised: new Set(ls.map((l) => l.studentId)).size,
    lessons: ls.length,
    practiceMinutes: ls.reduce((n, l) => n + (Number(l.minutes) || 0), 0),
    speakingSeconds: voice.reduce((n, l) => n + Number(l.speakingSeconds), 0),
    voiceLessons: voice.length,
    reports: reports.filter((r) => ms(r.createdAt) >= since).length,
    trials: trials.filter((t) => ms(t.createdAt) >= since).length,
  }
}

export function PilotResultsCard({ n, plan, now }: { n: PilotNumbers; plan: PlanView; now: number }) {
  const { lang } = useT()
  const ko = lang === 'ko'
  const weeks = Math.max(1, (now - n.since) / (7 * DAY))
  const speakingMin = n.speakingSeconds / 60
  const perStudentWeek = n.practised ? speakingMin / n.practised / weeks : 0
  const tiles: [string, string, string][] = [
    ['pr-practised', String(n.practised), ko ? '명이 연습했어요' : 'students practised'],
    ['pr-lessons', String(n.lessons), ko ? '개 수업 완료' : 'lessons completed'],
    ['pr-minutes', String(n.practiceMinutes), ko ? '분 1:1 AI 수업' : 'minutes in one-on-one AI lessons'],
    ['pr-speaking', speakingMin ? speakingMin.toFixed(1) : '—', ko ? '분 말하기 (마이크 측정)' : 'minutes speaking (measured by microphone)'],
    ['pr-reports', String(n.reports), ko ? '개 학부모 리포트 (영·한)' : 'parent reports (English + Korean)'],
    ['pr-trials', String(n.trials), ko ? '건 체험 수업 예약' : 'trial classes booked'],
  ]
  const fmtDate = new Date(n.since).toLocaleDateString(ko ? 'ko-KR' : 'en-US', { month: 'short', day: 'numeric' })
  const src = (href: string, label: string) => <a href={href} target="_blank" rel="noreferrer" className="underline decoration-slate-300 underline-offset-2 hover:text-slate-700">{label}</a>
  return (
    <div data-testid="pilot-results" className="rounded-xl border border-indigo-200 bg-white p-3 shadow-sm">
      <div className="text-sm font-bold">📊 {ko ? '파일럿 결과' : 'Pilot results'}</div>
      <div className="mb-2 text-[11px] text-slate-500">
        {n.sincePilotStart ? (ko ? `파일럿 시작(${fmtDate}) 이후 실제 기록` : `From your real records since the pilot started (${fmtDate})`) : (ko ? '최근 28일 실제 기록' : 'From your real records, last 28 days')}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {tiles.map(([id, v, label]) => (
          <div key={id} className="rounded-lg bg-slate-50 p-2">
            <div data-testid={id} className="text-xl font-extrabold leading-none">{v}</div>
            <div className="mt-1 text-[11px] leading-snug text-slate-500">{label}</div>
          </div>
        ))}
      </div>
      <div className="mt-3 space-y-2 border-t pt-2 text-xs text-slate-600">
        <div data-testid="pr-estimate-speaking">
          <span className="mr-1 rounded bg-amber-100 px-1 text-[10px] font-bold uppercase text-amber-800">{ko ? '추정' : 'Estimate'}</span>
          {perStudentWeek > 0
            ? (ko ? `AI 수업으로 학생 1명당 주 ${perStudentWeek.toFixed(1)}분을 더 말했어요 (측정). ` : `Each student who practised spoke about ${perStudentWeek.toFixed(1)} extra minutes a week in AI lessons (measured). `)
            : (ko ? '음성 수업 후 학생 1명당 추가 말하기 시간이 여기에 표시돼요. ' : 'Extra speaking time per student appears here after voice lessons. ')}
          {ko ? '비교: 학생 10명의 50분 수업에서 학생 1명은 약 1.5분 말해요 (가정: 수업 시간의 65~75%는 교사 발화, 나머지를 학생들이 똑같이 나눔, ' : 'For comparison, in a 50-minute class of 10 students each student speaks about 1.5 minutes (assumes teacher talk takes 65–75% of class time and students share the rest evenly; '}
          {src(SOURCES.teacherTalk, ko ? '관찰 연구' : 'observational study')}).
        </div>
        <div data-testid="pr-estimate-parents">
          <span className="mr-1 rounded bg-amber-100 px-1 text-[10px] font-bold uppercase text-amber-800">{ko ? '참고' : 'Benchmark'}</span>
          {ko ? `교사는 학부모 소통에 주 약 1.8시간을 써요 (` : 'Teachers spend about 1.8 hours a week communicating with parents ('}
          {src(SOURCES.talis, 'OECD TALIS 2024')}
          {ko ? `, 중학교 교사 평균). 이 기간 AI 직원이 처리한 일: 리포트 ${n.reports}개, 체험 예약 ${n.trials}건 — 업무 시간 외에도요.` : `, lower-secondary average). Here the AI staff handled ${n.reports} reports and ${n.trials} trial bookings in this period — at any hour.`}
        </div>
      </div>
      <div data-testid="pr-cost" className="mt-3 rounded-lg bg-indigo-50 px-3 py-2 text-sm">
        <span className="text-slate-600">{ko ? '파일럿 후 월 구독료' : 'Subscription after the pilot'}: </span>
        <span className="font-extrabold">{formatPlanMoney(plan.monthlyAfterPilot, plan.currency)}</span>
        <span className="text-slate-500"> / {ko ? '월' : 'month'} ({plan.students} × {formatPlanMoney(plan.pricePerStudent, plan.currency)})</span>
      </div>
    </div>
  )
}

export { planFor }
