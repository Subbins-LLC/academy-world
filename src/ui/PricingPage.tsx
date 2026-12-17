import { useState } from 'react'
import { useT } from '../lib/i18n'

// Per student per month (Chris, Dec 15): $20 USD / 25,000 KRW.
const PRICE_USD = 20
const PRICE_KRW = 25000
// Measured usage pattern behind the calculator (README "Business"): about 3 AI lessons a week plus daily missions.
const LESSONS_PER_MONTH = 12

const CONTENT = {
  en: {
    title: 'Pricing',
    sub: 'One price per student, per month. No setup fee. Cancel any month.',
    price: `$${PRICE_USD}`,
    priceAlt: `or ₩${PRICE_KRW.toLocaleString('en-US')} per month`,
    per: 'per student / month',
    pilot: 'Free during the pilot. No card needed.',
    included: 'Included for every student',
    features: [
      'Voice lessons with an AI teacher who remembers them: greets them by name, recalls last week, corrects gently',
      'Daily 5-minute practice missions built from their own weak points, with streaks and badges',
      'Weekly parent reports in English and Korean, written from real lesson notes',
      'A front desk for parent questions, trial bookings and class changes; invoice drafts in test mode',
      'Your owner’s board: classes, practice minutes, students slipping, progress, and what the AI staff did',
      'Three AI teachers (all ages), levels Pre-A1 to B2, a placement chat, and units drafted from a textbook photo',
    ],
    allowance: 'AI usage included (fair use: $5 of AI per student each month, about 2.4 times what a typical student uses).',
    calcTitle: 'For your academy',
    calcStudents: (n: number) => `${n} students`,
    calcMonthly: 'per month',
    calcLessons: (n: number) => `about ${n.toLocaleString('en-US')} voice lessons a month`,
    calcPerLesson: (v: string) => `≈ ${v} per lesson, plus the reports, front desk and missions`,
    cta: 'Start your free pilot',
    demo: 'or try the demo first',
    faqTitle: 'Questions academies ask',
    faq: [
      ['Is the teacher really an AI?', 'Yes, and it always says so: an “AI teacher” badge in the classroom and in every lesson, a spoken introduction on the first lesson, and the same label in parent reports.'],
      ['What happens to student data?', 'Each academy sees only its own data and parents only their own children. Personal details are removed before any AI model sees them. You can export or delete any student’s data in two clicks.'],
      ['What if the AI makes a mistake?', 'Your human teachers see every lesson, transcript and correction in the teacher’s room, can correct the AI teacher’s notes, and leave notes it follows in the next lesson. Off-topic or unsafe moments are flagged.'],
      ['Do you email or text anyone?', 'No. You share each person’s link (or print their QR card) yourself.'],
      ['Can we cancel?', 'Any month. There is no setup fee and no contract.'],
    ],
    note: 'Every AI teacher and staff member is labelled as AI. No payments are taken during the pilot.',
  },
  ko: {
    title: '요금',
    sub: '학생 한 명당 한 달 요금입니다. 시작 비용은 없고, 언제든 해지할 수 있어요.',
    price: `₩${PRICE_KRW.toLocaleString('ko-KR')}`,
    priceAlt: `또는 학생 1명당 월 $${PRICE_USD}`,
    per: '학생 1명 / 1개월',
    pilot: '파일럿 기간 무료. 카드 필요 없음.',
    included: '모든 학생에게 포함',
    features: [
      '학생을 기억하는 AI 선생님과 음성 수업: 이름을 부르고, 지난주를 기억하고, 부드럽게 고쳐 줘요',
      '학생의 약점으로 만든 매일 5분 연습 미션, 연속 기록과 배지',
      '실제 수업 기록으로 쓰는 영어·한국어 주간 학부모 리포트',
      '학부모 문의, 체험 수업 예약, 수업 변경을 돕는 안내 데스크와 테스트 모드 청구서 초안',
      '원장 보드: 수업, 연습 시간, 주의가 필요한 학생, 발전 상황, AI 직원의 업무',
      '전 연령 AI 선생님 3명, Pre-A1~B2 레벨, 레벨 테스트, 교재 사진으로 만드는 단원',
    ],
    allowance: 'AI 사용량 포함 (공정 사용: 학생 1명당 월 $5 상당, 일반 학생 사용량의 약 2.4배).',
    calcTitle: '우리 학원이라면',
    calcStudents: (n: number) => `학생 ${n}명`,
    calcMonthly: '월',
    calcLessons: (n: number) => `한 달 약 ${n.toLocaleString('ko-KR')}회 음성 수업`,
    calcPerLesson: (v: string) => `수업 1회당 약 ${v}, 리포트·안내 데스크·미션 포함`,
    cta: '무료 파일럿 시작하기',
    demo: '또는 먼저 데모 체험하기',
    faqTitle: '학원에서 자주 묻는 질문',
    faq: [
      ['선생님이 정말 AI인가요?', '네, 그리고 항상 그렇게 알려요. 교실과 모든 수업에 “AI 선생님” 표시가 있고, 첫 수업에서 직접 소개하며, 학부모 리포트에도 같은 표시가 있어요.'],
      ['학생 정보는 어떻게 되나요?', '각 학원은 자기 학원 정보만, 학부모는 자기 아이 정보만 볼 수 있어요. 개인 정보는 AI 모델이 보기 전에 지워져요. 학생 데이터는 두 번 클릭으로 내보내거나 삭제할 수 있어요.'],
      ['AI가 실수하면요?', '선생님은 교무실에서 모든 수업, 대화 기록, 교정을 보고, AI 선생님의 메모를 고치고, 다음 수업에 반영될 메모를 남길 수 있어요. 주제를 벗어나거나 안전하지 않은 순간은 표시돼요.'],
      ['이메일이나 문자를 보내나요?', '아니요. 링크(또는 QR 카드)는 학원에서 직접 전달해요.'],
      ['해지할 수 있나요?', '언제든 가능해요. 시작 비용도, 약정도 없어요.'],
    ],
    note: '모든 AI 선생님과 직원은 AI로 표시됩니다. 파일럿 기간에는 결제가 이뤄지지 않아요.',
  },
}

/** /pricing (SPEC Phase 17), English and Korean: the price, what's in it, a size calculator, and honest answers. */
export function PricingPage() {
  const { lang, toggle } = useT()
  const c = CONTENT[lang]
  const [n, setN] = useState(40)
  const monthly = lang === 'ko' ? `₩${(n * PRICE_KRW).toLocaleString('ko-KR')}` : `$${(n * PRICE_USD).toLocaleString('en-US')}`
  const perLesson = lang === 'ko' ? `₩${Math.round(PRICE_KRW / LESSONS_PER_MONTH).toLocaleString('ko-KR')}` : `$${(PRICE_USD / LESSONS_PER_MONTH).toFixed(2)}`
  return (
    <div data-testid="pricing-page" className="h-full overflow-y-auto bg-[#fbf9f5] px-5 py-8 text-slate-800">
      <div className="mx-auto max-w-4xl">
        <div className="mb-6 flex items-center justify-between">
          <a href="/" className="flex items-center gap-2 text-lg font-extrabold tracking-tight text-slate-800">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-orange-400 to-orange-600 text-white shadow-md shadow-orange-500/30">🏫</span> Academy World
          </a>
          <button data-testid="lang-toggle" onClick={toggle} className="rounded-lg bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm ring-1 ring-slate-200 hover:bg-slate-50">{lang === 'en' ? '한국어' : 'English'}</button>
        </div>
        <h1 className="text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">{c.title}</h1>
        <p className="mt-2 text-lg text-slate-600">{c.sub}</p>

        <div className="mt-6 grid gap-4 md:grid-cols-[1.2fr_1fr]">
          <div className="rounded-3xl bg-white p-6 shadow-lg ring-1 ring-black/5">
            <div className="flex flex-wrap items-baseline gap-2">
              <span data-testid="price" className="text-5xl font-extrabold text-orange-600">{c.price}</span>
              <span className="text-sm text-slate-500">{c.per}</span>
            </div>
            <div data-testid="price-alt" className="text-sm text-slate-500">{c.priceAlt}</div>
            <div className="mt-2 inline-block rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">{c.pilot}</div>
            <div className="mt-5 font-bold">{c.included}</div>
            <ul className="mt-2 space-y-2 text-sm text-slate-700">
              {c.features.map((f) => <li key={f} className="flex gap-2"><span className="text-emerald-600">✓</span><span>{f}</span></li>)}
            </ul>
            <div className="mt-4 text-xs text-slate-500">{c.allowance}</div>
          </div>

          <div className="flex flex-col gap-4">
            <div data-testid="pricing-calc" className="rounded-3xl bg-slate-900 p-6 text-white shadow-lg">
              <div className="text-sm font-bold uppercase tracking-wider text-orange-300">{c.calcTitle}</div>
              <div className="mt-2 text-lg font-bold">{c.calcStudents(n)}</div>
              <input type="range" min={10} max={300} step={5} value={n} onChange={(e) => setN(Number(e.target.value))} className="mt-2 h-8 w-full cursor-pointer accent-orange-500" aria-label={c.calcTitle} />
              <div className="mt-3 text-4xl font-extrabold">{monthly}<span className="ml-1 text-base font-semibold text-slate-300">{c.calcMonthly}</span></div>
              <div className="mt-1 text-sm text-slate-300">{c.calcLessons(n * LESSONS_PER_MONTH)}</div>
              <div className="text-sm text-slate-300">{c.calcPerLesson(perLesson)}</div>
            </div>
            <a href="/?start=1" data-testid="pricing-start" className="rounded-2xl bg-gradient-to-b from-orange-400 to-orange-600 px-6 py-4 text-center text-lg font-bold text-white shadow-xl shadow-orange-600/30 transition hover:-translate-y-0.5 hover:brightness-105">{c.cta} →</a>
            <a href="/" className="text-center text-sm font-semibold text-slate-600 underline">{c.demo}</a>
          </div>
        </div>

        <div className="mt-8 rounded-3xl bg-white p-6 shadow-md ring-1 ring-slate-900/5">
          <div className="text-xl font-extrabold">{c.faqTitle}</div>
          <div className="mt-3 divide-y divide-slate-100">
            {c.faq.map(([q, a]) => (
              <details key={q} className="group py-3">
                <summary className="cursor-pointer list-none font-semibold marker:hidden">
                  <span className="mr-2 inline-block transition group-open:rotate-90">›</span>{q}
                </summary>
                <p className="mt-2 pl-5 text-sm text-slate-600">{a}</p>
              </details>
            ))}
          </div>
        </div>
        <p className="mt-4 text-center text-xs text-slate-500">🤖 {c.note} · <a href="/privacy" className="underline">{lang === 'en' ? 'Privacy' : '개인정보 처리방침'}</a></p>
      </div>
    </div>
  )
}
