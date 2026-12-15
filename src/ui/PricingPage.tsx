import { useT } from '../lib/i18n'

// Per student per month (Chris, Dec 15): $20 USD / 25,000 KRW.
const PRICE_USD = 20
const PRICE_KRW = 25000
const CONTENT = {
  en: {
    title: 'Pricing',
    sub: 'One price per student, per month. No setup fee. Cancel any month.',
    price: `$${PRICE_USD}`,
    priceAlt: `or ₩${PRICE_KRW.toLocaleString('en-US')} per month`,
    per: 'per student / month',
    included: 'Included for every student',
    features: [
      'A 2 to 3 minute voice lesson with an AI teacher who remembers them, after every class',
      'Weekly parent reports in English and Korean, written from real lesson notes',
      'A live front desk for parent questions, trial bookings and class changes',
      'An owner’s board with classes, practice minutes, progress and what the AI staff did',
      'Daily 5-minute practice missions, streaks and badges',
    ],
    note: 'Every AI teacher and staff member is labelled as AI. No real payments are taken in this demo.',
    cta: 'Try the demo',
  },
  ko: {
    title: '요금',
    sub: '학생 한 명당 한 달 요금입니다. 시작 비용은 없고, 언제든 해지할 수 있어요.',
    price: `₩${PRICE_KRW.toLocaleString('ko-KR')}`,
    priceAlt: `또는 학생 1명당 월 $${PRICE_USD}`,
    per: '학생 1명 / 1개월',
    included: '모든 학생에게 포함',
    features: [
      '매 수업 후, 학생을 기억하는 AI 선생님과 2~3분 음성 수업',
      '실제 수업 기록으로 쓰는 영어·한국어 주간 학부모 리포트',
      '학부모 질문, 체험 수업 예약, 수업 변경을 돕는 실시간 안내 데스크',
      '수업, 연습 시간, 발전 상황, AI 직원의 업무를 보여 주는 원장 보드',
      '매일 5분 연습 미션, 연속 기록, 배지',
    ],
    note: '모든 AI 선생님과 직원은 AI로 표시됩니다. 이 데모에서는 실제 결제가 이뤄지지 않아요.',
    cta: '데모 체험하기',
  },
}

/** /pricing (SPEC Phase 17), English and Korean. */
export function PricingPage() {
  const { lang, toggle } = useT()
  const c = CONTENT[lang]
  return (
    <div data-testid="pricing-page" className="h-full overflow-y-auto bg-gradient-to-b from-sky-100 to-emerald-50 px-6 py-10 text-slate-800">
      <div className="mx-auto max-w-3xl">
        <div className="mb-6 flex items-center justify-between">
          <a href="/" className="text-sm font-semibold text-orange-600">← Academy World</a>
          <button onClick={toggle} className="rounded-lg bg-white px-3 py-1 text-sm shadow">{lang === 'en' ? '한국어' : 'English'}</button>
        </div>
        <h1 className="text-4xl font-extrabold">{c.title}</h1>
        <p className="mt-2 text-lg text-slate-600">{c.sub}</p>
        <div className="mt-6 rounded-2xl bg-white p-6 shadow-lg">
          <div className="flex flex-wrap items-baseline gap-2">
            <span data-testid="price" className="text-4xl font-extrabold text-orange-600">{c.price}</span>
            <span className="text-sm text-slate-500">{c.per}</span>
          </div>
          <div data-testid="price-alt" className="text-sm text-slate-500">{c.priceAlt}</div>
          <div className="mt-4 font-bold">{c.included}</div>
          <ul className="mt-2 space-y-1 text-slate-700">
            {c.features.map((f) => <li key={f}>✓ {f}</li>)}
          </ul>
          <div className="mt-3 text-xs text-slate-500">🤖 {c.note}</div>
          <a href="/" className="mt-4 inline-block rounded-xl bg-orange-500 px-5 py-3 font-bold text-white shadow hover:bg-orange-600">{c.cta}</a>
        </div>
        <p className="mt-4 text-center text-xs text-slate-500"><a href="/privacy" className="underline">{lang === 'en' ? 'Privacy' : '개인정보 처리방침'}</a></p>
      </div>
    </div>
  )
}
