import { useEffect, useState } from 'react'
import { useT } from '../lib/i18n'
import { calcPricing, parseField, REPORT_MIN, WEEKS, INVOICE_HOURS } from '../lib/pricingCalc'
import { PublicFooter, PublicHeader, useDocumentScroll, usePageTitle } from './PublicShell'

// Per student per month (Chris, Dec 15): $20 USD / 25,000 KRW.
const PRICE_USD = 20
const PRICE_KRW = 25000
// Measured usage pattern behind the calculator (README "Business"): about 3 AI lessons a week plus daily missions.
const LESSONS_PER_MONTH = 12

const CONTENT = {
  en: {
    kicker: 'Pricing',
    title: 'One simple price. Everything included.',
    sub: 'Pay per student, per month. No setup fee, no contract, cancel any month.',
    price: `$${PRICE_USD}`,
    priceAlt: `or ₩${PRICE_KRW.toLocaleString('en-US')} per month`,
    per: 'per student / month',
    perDay: 'about 67¢ a student a day',
    pilot: '30-day free pilot · No credit card',
    included: 'Included for every student',
    features: [
      ['Voice lessons with an AI teacher who remembers', 'Greets them by name, recalls last week, corrects gently, Starter to Advanced'],
      ['Daily 5-minute missions', 'Built from their own weak points, with streaks and badges'],
      ['Weekly parent reports, English + 한국어', 'Written from real lesson notes, with the sentence they fixed'],
      ['An AI front desk, any hour', 'Answers parents, books trials, moves classes; invoice drafts in test mode'],
      ['Your owner’s board', 'Classes, practice minutes, students slipping, trials and what the AI staff did'],
      ['Three AI teachers, group classes, units', 'For kids, teens and adults; units drafted from a textbook page'],
    ],
    allowance: 'Fair use: $5 of AI per student each month, pooled across your academy (at least $25). That covers a typical month of lessons and daily missions. During the free pilot there is also a $150 a month ceiling per academy that the owner cannot raise.',
    cta: 'Start your free pilot',
    demo: 'or take a lesson in the demo first',
    calcKicker: 'Does it pay for itself?',
    calcTitle: 'Run your own numbers',
    calcSub: 'Move the slider and type your own tuition and staff cost. Every assumption is shown below the result.',
    students: (n: number) => `${n} students`,
    monthly: 'Academy World per month',
    lessons: (n: number) => `about ${n.toLocaleString('en-US')} voice lessons a month`,
    perLesson: (v: string) => `≈ ${v} per lesson, plus reports, front desk and missions`,
    tuition: 'Your tuition per student / month',
    wage: 'Staff cost per hour',
    hoursSaved: 'staff hours back each month',
    hoursValue: (v: string) => `worth ${v}`,
    keep: (k: number, n: number, timeValue?: string | null) => k <= 0 ? 'Estimated staff time saved alone covers the cost.' : timeValue
      ? `The estimated staff time saved (${timeValue} a month) covers part of the cost. With that, it pays for itself if it also keeps ${k} of ${n} students from leaving.`
      : `Pays for itself if it keeps ${k} of ${n} students from leaving.`,
    keepSub: (pct: string) => `That is ${pct} of your students. Parents who see progress every week tend to stay.`,
    hoursSavedLabel: 'estimated staff hours back each month',
    estimateNote: 'Estimated from staff time, not measured money saved. Actual savings depend on what staff do with the time.',
    impossible: (n: number) => `Even if all ${n} students stayed, the estimated staff time saved does not cover the cost at this tuition.`,
    invalidBlank: 'Enter your tuition per student to see the break-even.',
    invalidZero: 'With zero tuition there is no tuition income to compare, so break-even does not apply.',
    invalidNegTuition: 'Tuition cannot be negative. Enter an amount above zero.',
    invalidBigTuition: 'That tuition looks unrealistically high. Enter an amount up to 10,000,000.',
    invalidNegWage: 'Staff cost cannot be negative. Enter 0 or more.',
    invalidBigWage: 'That hourly cost looks unrealistically high. Enter an amount up to 100,000.',
    wageBlank: 'Enter a staff cost to value the time',
    assumptions: (n: number) => `Assumes ${REPORT_MIN} minutes to write each weekly report by hand (${n} reports × ${WEEKS} weeks) and ${INVOICE_HOURS} hours a month on invoices and the unpaid list. Parent messages and trial bookings answered after hours are not counted.`,
    currency: (v: number) => `$${Math.round(v).toLocaleString('en-US')}`,
    defTuition: 250,
    defWage: 20,
    faqTitle: 'Questions academies ask',
    faq: [
      ['Is the teacher really an AI?', 'Yes, and it always says so: an “AI teacher” badge in the classroom and in every lesson, a spoken introduction on the first lesson, and the same label in parent reports.'],
      ['Does it replace our teachers?', 'No. It gives every student daily one-on-one speaking time that a class can’t. Your teachers read every lesson, correct the AI’s notes and leave notes it follows next time.'],
      ['What happens to student data?', 'Each academy sees only its own data and parents only their own children. Personal details are removed before any AI model sees them. You can export or delete any student’s data in two clicks.'],
      ['What if the AI makes a mistake?', 'Your teachers see every transcript and correction in the teacher’s room. Off-topic or unsafe moments are flagged for you, and the AI never asks for personal details.'],
      ['Do you email or text anyone?', 'No. You share each person’s link (or print their QR card) yourself.'],
      ['Can we cancel?', 'Any month. There is no setup fee and no contract.'],
    ],
    note: 'Every AI teacher and staff member is labelled as AI. Nothing is charged during the free pilot unless you choose to subscribe. You subscribe by card on Stripe’s secure checkout (we never see your card), from Plan & billing on your owner’s board; billing is monthly per enrolled student and you can cancel any month.',
  },
  ko: {
    kicker: '요금',
    title: '하나의 간단한 요금. 모두 포함.',
    sub: '학생 1명당 한 달 요금입니다. 시작 비용도, 약정도 없고, 언제든 해지할 수 있어요.',
    price: `₩${PRICE_KRW.toLocaleString('ko-KR')}`,
    priceAlt: `또는 학생 1명당 월 $${PRICE_USD}`,
    per: '학생 1명 / 1개월',
    perDay: '학생 1명당 하루 약 ₩830',
    pilot: '30일 무료 파일럿 · 카드 등록 없음',
    included: '모든 학생에게 포함',
    features: [
      ['학생을 기억하는 AI 선생님과 음성 수업', '이름을 부르고, 지난주를 기억하고, 부드럽게 고쳐 줘요. 입문~고급'],
      ['매일 5분 미션', '학생 자신의 약점으로 만들고, 연속 기록과 배지까지'],
      ['영어·한국어 주간 학부모 리포트', '실제 수업 기록으로, 아이가 고친 문장까지'],
      ['언제든 일하는 AI 안내 데스크', '학부모 문의, 체험 예약, 수업 변경. 테스트 모드 청구서 초안'],
      ['원장 보드', '수업, 연습 시간, 주의 학생, 체험 예약, AI 직원의 업무'],
      ['AI 선생님 3명, 그룹 수업, 단원', '어린이·청소년·성인용. 교재 페이지로 단원 초안 작성'],
    ],
    allowance: '공정 사용: 학생 1명당 월 $5 상당의 AI를 학원 전체가 함께 써요(최소 $25). 수업과 매일 미션을 하는 보통 한 달에 충분해요. 무료 파일럿 기간에는 학원당 월 $150 상한도 있어 원장님이 올릴 수 없어요.',
    cta: '무료 파일럿 시작하기',
    demo: '또는 먼저 데모 수업 해 보기',
    calcKicker: '비용만큼 효과가 있을까요?',
    calcTitle: '우리 학원 숫자로 계산해 보세요',
    calcSub: '슬라이더를 움직이고 수강료와 인건비를 입력해 보세요. 모든 가정은 결과 아래에 적혀 있어요.',
    students: (n: number) => `학생 ${n}명`,
    monthly: '아카데미 월드 월 비용',
    lessons: (n: number) => `한 달 약 ${n.toLocaleString('ko-KR')}회 음성 수업`,
    perLesson: (v: string) => `수업 1회당 약 ${v}, 리포트·안내 데스크·미션 포함`,
    tuition: '학생 1명당 월 수강료',
    wage: '직원 시간당 인건비',
    hoursSaved: '매달 돌려받는 직원 시간',
    hoursValue: (v: string) => `${v} 상당`,
    keep: (k: number, n: number, timeValue?: string | null) => k <= 0 ? '예상 직원 업무 절감 시간만으로도 비용이 해결돼요.' : timeValue
      ? `매달 예상 직원 업무 절감 시간(${timeValue})이 비용의 일부를 이미 덮어요. 여기에 학생 ${n}명 중 ${k}명만 더 남으면 비용이 해결돼요.`
      : `학생 ${n}명 중 ${k}명이 그만두지 않으면 비용이 해결돼요.`,
    keepSub: (pct: string) => `학생의 ${pct}예요. 매주 성장을 보는 학부모는 계속 다니는 경우가 많아요.`,
    hoursSavedLabel: '매달 예상 직원 업무 절감 시간',
    estimateNote: '직원 시간을 기준으로 한 예상치이며 실제 절감액이 아니에요. 실제 절감은 남는 시간을 어떻게 쓰는지에 따라 달라져요.',
    impossible: (n: number) => `학생 ${n}명이 모두 남아도 이 수강료로는 예상 직원 업무 절감 시간이 비용을 덮지 못해요.`,
    invalidBlank: '학생 1명당 수강료를 입력하면 손익분기점을 계산해 드려요.',
    invalidZero: '수강료가 0이면 비교할 수강 수입이 없어 손익분기점을 계산할 수 없어요.',
    invalidNegTuition: '수강료는 음수일 수 없어요. 0보다 큰 금액을 입력해 주세요.',
    invalidBigTuition: '수강료가 너무 큰 것 같아요. 10,000,000 이하로 입력해 주세요.',
    invalidNegWage: '인건비는 음수일 수 없어요. 0 이상을 입력해 주세요.',
    invalidBigWage: '시간당 인건비가 너무 큰 것 같아요. 100,000 이하로 입력해 주세요.',
    wageBlank: '시간의 가치를 계산하려면 인건비를 입력해 주세요',
    assumptions: (n: number) => `주간 리포트를 직접 쓰면 1개당 ${REPORT_MIN}분(${n}개 × ${WEEKS}주), 청구서와 미납 확인에 월 ${INVOICE_HOURS}시간이 든다고 가정했어요. 퇴근 후 학부모 문의와 체험 예약은 계산에 넣지 않았어요.`,
    currency: (v: number) => `₩${(Math.round(v / 1000) * 1000).toLocaleString('ko-KR')}`,
    defTuition: 300000,
    defWage: 12000,
    faqTitle: '학원에서 자주 묻는 질문',
    faq: [
      ['선생님이 정말 AI인가요?', '네, 그리고 항상 그렇게 알려요. 교실과 모든 수업에 “AI 선생님” 표시가 있고, 첫 수업에서 직접 소개하며, 학부모 리포트에도 같은 표시가 있어요.'],
      ['우리 선생님을 대신하나요?', '아니요. 반 수업으로는 어려운 매일 1:1 말하기 시간을 모든 학생에게 줘요. 선생님은 모든 수업을 읽고, AI의 메모를 고치고, 다음 수업에 반영될 메모를 남겨요.'],
      ['학생 정보는 어떻게 되나요?', '각 학원은 자기 학원 정보만, 학부모는 자기 아이 정보만 볼 수 있어요. 개인 정보는 AI 모델이 보기 전에 지워져요. 학생 데이터는 두 번 클릭으로 내보내거나 삭제할 수 있어요.'],
      ['AI가 실수하면요?', '선생님은 교무실에서 모든 대화 기록과 교정을 봐요. 주제를 벗어나거나 안전하지 않은 순간은 표시되고, AI는 개인정보를 묻지 않아요.'],
      ['이메일이나 문자를 보내나요?', '아니요. 링크(또는 QR 카드)는 학원에서 직접 전달해요.'],
      ['해지할 수 있나요?', '언제든 가능해요. 시작 비용도, 약정도 없어요.'],
    ],
    note: '모든 AI 선생님과 직원은 AI로 표시됩니다. 무료 파일럿 기간에는 직접 구독하기 전까지 아무것도 청구되지 않아요. 구독은 원장 보드의 요금제와 결제에서 Stripe의 안전한 결제 화면으로 카드 결제해요 (카드 정보는 저희가 보지 않아요). 재원생 수에 따라 매월 청구되며 언제든 해지할 수 있어요.',
  },
}

/** /pricing (SPEC Phase 17), English and Korean: the price, what's in it, a does-it-pay calculator, and honest answers. */
export function PricingPage() {
  useDocumentScroll('#fbf9f5')
  usePageTitle('Pricing · Academy World', '요금 · 아카데미 월드')
  const { lang } = useT()
  const c = CONTENT[lang]
  const ko = lang === 'ko'
  const [n, setN] = useState(40)
  const [tuitionIn, setTuition] = useState<string | null>(null)
  const [wageIn, setWage] = useState<string | null>(null)
  // Switching language changes the currency and the default numbers: reset typed inputs to that language's
  // defaults so a dollar amount is never silently read as won (or the other way around).
  useEffect(() => { setTuition(null); setWage(null) }, [lang])
  const unit = ko ? PRICE_KRW : PRICE_USD
  const tuitionRaw = tuitionIn ?? String(c.defTuition)
  const wageRaw = wageIn ?? String(c.defWage)
  const res = calcPricing({ students: n, tuition: parseField(tuitionRaw), wage: parseField(wageRaw), pricePerStudent: unit })
  const cost = n * unit
  const monthly = ko ? `₩${cost.toLocaleString('ko-KR')}` : `$${cost.toLocaleString('en-US')}`
  const perLesson = ko ? `₩${Math.round(PRICE_KRW / LESSONS_PER_MONTH).toLocaleString('ko-KR')}` : `$${(PRICE_USD / LESSONS_PER_MONTH).toFixed(2)}`
  const invalidMsg = res.kind === 'invalid'
    ? res.reason === 'tuition-blank' ? c.invalidBlank
      : res.reason === 'tuition-zero' ? c.invalidZero
      : res.reason === 'tuition-negative' ? c.invalidNegTuition
      : res.reason === 'tuition-unrealistic' ? c.invalidBigTuition
      : res.reason === 'wage-negative' ? c.invalidNegWage
      : c.invalidBigWage
    : null
  const field = 'mt-1.5 w-full rounded-xl border-0 bg-white/10 px-3 py-2.5 text-lg font-bold text-white ring-1 ring-inset ring-white/15 focus:bg-white/15 focus:ring-2 focus:ring-orange-400'

  return (
    <div data-testid="pricing-page" className="min-h-full bg-[#fbf9f5] text-slate-800 antialiased">
      <PublicHeader cta={<a href="/?start=1" className="ml-1 hidden rounded-xl bg-slate-900 px-3.5 py-2 text-sm font-bold text-white shadow hover:bg-slate-800 sm:inline-block">{c.cta}</a>} />

      <main className="mx-auto max-w-6xl px-5 pb-16 pt-8 sm:px-6 md:pt-14">
        <div className="max-w-2xl">
          <div className="text-xs font-bold uppercase tracking-[0.14em] text-orange-700">{c.kicker}</div>
          <h1 className="mt-2 text-[2.2rem] font-extrabold leading-[1.08] tracking-tight text-slate-900 [text-wrap:balance] sm:text-5xl">{c.title}</h1>
          <p className="mt-3 text-[17px] leading-relaxed text-slate-600">{c.sub}</p>
          <p className="mt-3 text-sm text-slate-600">
            {ko ? '아카데미 월드가 무엇이고 학생·학부모·선생님·원장님이 각각 어떻게 쓰는지 ' : 'What Academy World is, and how students, parents, teachers and owners each use it: '}
            <a href="/#howto" className="font-bold text-orange-700 underline decoration-orange-300 underline-offset-2 hover:text-orange-800">{ko ? '한눈에 보기 →' : 'see the guide →'}</a>
          </p>
        </div>

        <div className="mt-10 grid gap-5 lg:grid-cols-[1.25fr_1fr] [&>*]:min-w-0">
          {/* The plan */}
          <div className="rounded-[1.75rem] bg-white p-6 shadow-sm ring-1 ring-slate-900/[0.07] sm:p-8">
            <div className="flex flex-wrap items-end gap-x-3 gap-y-1">
              <span data-testid="price" className="text-5xl font-extrabold tracking-tight text-slate-900 min-[380px]:text-6xl">{c.price}</span>
              <span className="pb-2 text-slate-500">{c.per}</span>
            </div>
            <div data-testid="price-alt" className="mt-1 text-sm text-slate-500">{c.priceAlt} · {c.perDay}</div>
            <div className="mt-4 inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1.5 text-sm font-bold text-emerald-700 ring-1 ring-emerald-200">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />{c.pilot}
            </div>
            <div className="mt-7 text-sm font-bold uppercase tracking-wider text-slate-400">{c.included}</div>
            <ul className="mt-3 grid gap-4 sm:grid-cols-2">
              {c.features.map(([h, b]) => (
                <li key={h} className="flex gap-3">
                  <svg aria-hidden="true" viewBox="0 0 20 20" className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500"><circle cx="10" cy="10" r="10" fill="currentColor" opacity="0.15" /><path d="m6 10.2 2.6 2.6L14 7.4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  <span>
                    <span className="block font-bold text-slate-900">{h}</span>
                    <span className="mt-0.5 block text-sm leading-relaxed text-slate-600">{b}</span>
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-6 text-xs text-slate-500">{c.allowance}</div>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
              <a href="/?start=1" data-testid="pricing-start" className="rounded-2xl bg-gradient-to-b from-orange-400 to-orange-600 px-6 py-4 text-center text-lg font-extrabold text-white shadow-xl shadow-orange-600/25 transition hover:-translate-y-0.5 hover:brightness-105">{c.cta} →</a>
              <a href="/#demo" className="text-center text-sm font-semibold text-slate-600 underline decoration-slate-300 underline-offset-4 hover:text-slate-900">{c.demo}</a>
            </div>
          </div>

          {/* Does it pay for itself? */}
          <div id="roi" data-testid="pricing-calc" className="scroll-mt-20 rounded-[1.75rem] bg-[#0f1430] p-6 text-white shadow-xl sm:p-8">
            <div className="text-xs font-bold uppercase tracking-[0.14em] text-orange-300">{c.calcKicker}</div>
            <div className="mt-1 text-2xl font-extrabold tracking-tight">{c.calcTitle}</div>
            <p className="mt-1 text-sm text-slate-400">{c.calcSub}</p>

            <div className="mt-6 flex items-baseline justify-between">
              <span className="text-lg font-bold">{c.students(n)}</span>
            </div>
            <input type="range" min={10} max={300} step={5} value={n} onChange={(e) => setN(Number(e.target.value))} className="mt-2 h-8 w-full cursor-pointer accent-orange-500" aria-label={c.students(n)} />

            <div className="mt-4 rounded-2xl bg-white/[0.06] p-4 ring-1 ring-white/10">
              <div className="text-sm text-slate-400">{c.monthly}</div>
              <div className="text-4xl font-extrabold tracking-tight">{monthly}</div>
              <div className="mt-1 text-sm text-slate-400">{c.lessons(n * LESSONS_PER_MONTH)}</div>
              <div className="text-sm text-slate-400">{c.perLesson(perLesson)}</div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <label className="block text-xs font-semibold text-slate-400">{c.tuition}
                <input type="number" inputMode="numeric" min={0} value={tuitionIn ?? c.defTuition} onChange={(e) => setTuition(e.target.value)} className={field} />
              </label>
              <label className="block text-xs font-semibold text-slate-400">{c.wage}
                <input type="number" inputMode="numeric" min={0} value={wageIn ?? c.defWage} onChange={(e) => setWage(e.target.value)} className={field} />
              </label>
            </div>

            <div className="mt-4 grid grid-cols-[auto_1fr] items-center gap-x-4 rounded-2xl bg-emerald-500/10 p-4 ring-1 ring-emerald-400/25">
              <div data-testid="roi-hours" className="text-4xl font-extrabold text-emerald-300">{res.kind === 'ok' ? res.hours : '—'}</div>
              <div className="text-sm leading-snug text-emerald-100">{c.hoursSavedLabel}<br />
                <span className="font-bold">{res.kind === 'ok' ? (res.wageGiven ? c.hoursValue(c.currency(res.timeValue)) : c.wageBlank) : '—'}</span>
                {res.kind === 'ok' && <span className="block text-[11px] font-normal text-emerald-200/80">{c.estimateNote}</span>}
              </div>
            </div>
            {res.kind === 'invalid' ? (
              <div data-testid="roi-result" data-invalid={res.reason} role="status" className="mt-4 text-base font-bold leading-snug text-amber-200 [text-wrap:balance]">{invalidMsg}</div>
            ) : res.coveredByTime ? (
              <>
                <div data-testid="roi-result" role="status" className="mt-4 text-lg font-extrabold leading-snug text-emerald-200 [text-wrap:balance]">{c.keep(0, res.students, null)}</div>
                <div className="mt-1 text-sm text-slate-400">{c.estimateNote}</div>
              </>
            ) : res.impossible ? (
              <>
                <div data-testid="roi-result" role="status" className="mt-4 text-lg font-extrabold leading-snug text-amber-200 [text-wrap:balance]">{c.impossible(res.students)}</div>
                <div className="mt-1 text-sm text-slate-400">{c.estimateNote}</div>
              </>
            ) : (
              <>
                <div data-testid="roi-result" role="status" className="mt-4 text-lg font-extrabold leading-snug [text-wrap:balance]">{c.keep(res.keep, res.students, res.wageGiven ? c.currency(res.timeValue) : null)}</div>
                <div className="mt-1 text-sm text-slate-400">{c.keepSub(`${res.pct}%`)}</div>
                <div className="mt-1 text-xs text-slate-500">{c.estimateNote}</div>
              </>
            )}
            <p className="mt-4 border-t border-white/10 pt-3 text-xs leading-relaxed text-slate-500">{c.assumptions(n)}</p>
          </div>
        </div>

        <div className="mt-14 grid gap-8 lg:grid-cols-[1fr_2fr]">
          <h2 className="text-3xl font-extrabold tracking-tight text-slate-900">{c.faqTitle}</h2>
          <div className="divide-y divide-slate-200 rounded-[1.75rem] bg-white px-6 shadow-sm ring-1 ring-slate-900/[0.07]">
            {c.faq.map(([q, a]) => (
              <details key={q} className="group py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-bold text-slate-900 [&::-webkit-details-marker]:hidden">
                  {q}
                  <span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-500 transition group-open:rotate-45">+</span>
                </summary>
                <p className="mt-2 pr-10 text-[15px] leading-relaxed text-slate-600">{a}</p>
              </details>
            ))}
          </div>
        </div>
        <p className="mt-10 text-center text-xs text-slate-500">🤖 {c.note}</p>
      </main>
      <PublicFooter />
    </div>
  )
}
