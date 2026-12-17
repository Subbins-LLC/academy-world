import { useState } from 'react'
import { DEMO_ACCOUNTS, type DemoRole } from '../lib/demoAccounts'
import { useT } from '../lib/i18n'
import { useSession } from '../lib/session'
import { SignIn } from '../setup/SignIn'
import { Signup } from '../setup/Signup'

const DEMO_EMOJI: Record<DemoRole, string> = { student: '🧒', parent: '👪', owner: '🏫', teacher: '🧑‍🏫' }
const DEMO_HINT: Record<DemoRole, { en: string; ko: string }> = {
  student: { en: 'Walk in and take a lesson with Ms. Kim', ko: '걸어 들어가 김 선생님과 수업하기' },
  parent: { en: 'See the report and chat with the front desk', ko: '리포트 보기, 안내 데스크와 대화' },
  owner: { en: 'Open the board and run the academy', ko: '원장 보드 열고 학원 운영하기' },
  teacher: { en: 'Read lessons and leave notes for Ms. Kim', ko: '수업 기록 보기, 김 선생님께 메모 남기기' },
}

/** All landing copy in one place, English and Korean side by side. */
const COPY = {
  en: {
    navDemo: 'Live demo',
    navHow: 'How it works',
    navBuilt: 'How it was built',
    kicker: 'The AI-run English academy · in 3D',
    h1a: 'A whole academy run by AI staff',
    h1b: 'who remember every student.',
    sub: 'Students walk into a 3D campus and take voice lessons with an AI teacher who recalls last week’s mistake. Sunny books trials and answers parents. Ben drafts invoices. You watch it all happen from one board.',
    startPilot: 'Start your free pilot',
    pilotNote: 'Free during the pilot · No card needed · Set up in 5 minutes',
    watch: 'Watch it in action',
    trust: ['🤖 Every teacher and staff member is labelled as AI', '🔒 No real student data in the demo', '🌏 English and Korean, day one', '📱 Works on a laptop, iPad and phone'],
    demoKicker: 'Try the live demo',
    demoHint: 'One click, no sign-up. Nothing to install.',
    aiNote: 'Every character here is an AI, and always labelled as AI.',
    heroCaption: 'Real app, real AI replies, recorded in one take.',
    problemTitle: 'The problem every academy knows',
    problemBody: 'Owners pay for software, extra speaking practice and parent communication. Students who never get a speaking turn fall behind. Owners drown in parent messages and weekly reports, and nobody can see what the “AI tools” actually do.',
    problemFix: 'Academy World puts one AI teacher, one AI office and one owner’s board inside a campus you can walk through.',
    pillarsTitle: 'Three things that make it work',
    pillars: [
      {
        tag: 'The star',
        title: 'An AI teacher who remembers',
        body: 'Ms. Kim greets each child by name, recalls last week’s exact mistake and gently corrects it on the board. She mixes the class’s weekly unit with the student’s own weak points, adjusts to their level, and writes what improved back into memory. By voice, in under two seconds.',
        points: ['Greeting by name with a real memory', 'Live corrections and a running score', 'Scorecard and notes for next time', 'Pre-A1 to B2, from a short placement chat'],
        video: '/media/lesson.mp4',
        poster: '/media/lesson.jpg',
      },
      {
        tag: 'The office',
        title: 'An AI front office that hands off work',
        body: 'Sunny answers parents in chat, books a free trial into the schedule, and visibly passes the job to Ben in billing. Ben drafts the month’s invoices in test mode and flags unpaid ones. One click writes every parent’s weekly report in English and Korean.',
        points: ['Parent chat that books real trial classes', 'Visible hand-offs between staff, logged on the board', 'Weekly reports for all 20 students in about 15 seconds', 'Test-mode invoices — no live payments'],
        video: '/media/office.mp4',
        poster: '/media/office.jpg',
      },
      {
        tag: 'The view',
        title: 'A campus you can walk through',
        body: 'Kids show up to practise in a world they want to visit: a courtyard, classrooms for three teachers, a library of daily 5-minute missions, and an owner’s room with a live board. Owners don’t trust a black box — they walk in and watch their AI staff work.',
        points: ['Walk with WASD, arrow keys or a tap', 'Three AI teachers with their own look and voice', 'Daily missions, streaks and badges', 'One board: classes, minutes, trials, reports, AI cost'],
        video: '/media/owner.mp4',
        poster: '/media/owner.jpg',
      },
    ],
    shotsTitle: 'Take a look inside',
    shotsSub: 'Every screen below is the real app, recorded on the live demo academy.',
    shots: [
      { src: '/media/shots/flyover.jpg', en: 'The campus, from above', ko: '위에서 본 캠퍼스' },
      { src: '/media/shots/classroom.jpg', en: 'Walk into Ms. Kim’s classroom', ko: '김 선생님 교실로 걸어 들어가기' },
      { src: '/media/shots/lesson-closeup.jpg', en: 'A lesson: she remembers, corrects, scores', ko: '수업: 기억하고, 고쳐 주고, 점수를 매겨요' },
      { src: '/media/shots/scorecard.jpg', en: 'The end-of-lesson scorecard', ko: '수업이 끝나면 성적표' },
      { src: '/media/shots/front-desk.jpg', en: 'Sunny books a trial for a parent', ko: '써니가 학부모 체험 수업을 예약해요' },
      { src: '/media/shots/owner-board.jpg', en: 'The owner’s board, live', ko: '실시간 원장 보드' },
      { src: '/media/shots/parent.jpg', en: 'The parent’s weekly report', ko: '학부모 주간 리포트' },
      { src: '/media/shots/ipad-lesson.jpg', en: 'A full lesson on an iPad', ko: '아이패드에서도 전체 수업' },
    ],
    howTitle: 'Live in 5 minutes',
    how: [
      ['Create your academy', 'Sign up from empty. Your own name, colour and teacher.'],
      ['Add classes and students', 'Type them in or import a CSV. Each person gets an invite link or QR card to share.'],
      ['Pick this week’s unit', 'Snap a textbook page or paste a word list: the AI drafts the unit and you edit it.'],
      ['Share the link', 'Students walk in and start lessons today. Parents get a report every week.'],
    ],
    whoTitle: 'Built for academies that sell speaking practice',
    who: [
      ['English academies in Korea and the US', 'Add a speaking coach to every student without hiring one per class.'],
      ['Tutoring centres', 'One place for lessons, parent updates and invoices — no more chasing messages.'],
      ['Owners who want proof', 'Every lesson, correction, hand-off and report is on the board, not hidden in a black box.'],
    ],
    priceTitle: 'Simple pricing',
    priceLine: '$20',
    priceSub: 'per student, per month · or ₩25,000',
    priceNote: 'Free during the pilot. No setup fee. Cancel any month.',
    priceCta: 'See what’s included',
    finalTitle: 'Walk into the academy right now',
    finalSub: 'No sign-up. Pick a role and you’re in.',
    footer: 'Made for English academies in Korea and the US. No real student data in the demo.',
    pricing: 'Pricing',
    howBuilt: 'How it was built (Claude Code on Fireworks Nexus)',
    privacy: 'Privacy page',
  },
  ko: {
    navDemo: '라이브 데모',
    navHow: '사용 방법',
    navBuilt: '만든 과정',
    kicker: 'AI가 운영하는 3D 영어 학원',
    h1a: 'AI 직원이 운영하는 학원,',
    h1b: '모든 학생을 기억합니다.',
    sub: '학생은 3D 캠퍼스에 걸어 들어가 지난주 실수를 기억하는 AI 선생님과 음성 수업을 해요. 써니는 체험 수업을 예약하고 학부모 문의에 답하고, 벤은 청구서 초안을 만들어요. 이 모든 걸 하나의 보드에서 지켜볼 수 있어요.',
    startPilot: '무료 파일럿 시작하기',
    pilotNote: '파일럿 기간 무료 · 카드 필요 없음 · 5분 만에 설정',
    watch: '실제 사용 영상 보기',
    trust: ['🤖 모든 선생님과 직원은 AI로 표시돼요', '🔒 데모에는 실제 학생 정보가 없어요', '🌏 영어와 한국어를 처음부터 지원', '📱 노트북, 아이패드, 휴대폰에서 동작'],
    demoKicker: '라이브 데모 체험',
    demoHint: '가입 없이 클릭 한 번. 설치할 것도 없어요.',
    aiNote: '이곳의 모든 캐릭터는 AI이며 항상 AI로 표시돼요.',
    heroCaption: '실제 앱, 실제 AI 응답을 한 번에 녹화했어요.',
    problemTitle: '모든 학원이 겪는 문제',
    problemBody: '원장님은 소프트웨어, 추가 말하기 연습, 학부모 소통에 돈을 써요. 말할 기회를 못 얻은 학생은 뒤처지고, 원장님은 학부모 메시지와 주간 리포트에 파묻혀요. 그리고 그 “AI 도구”가 실제로 무슨 일을 하는지 아무도 보지 못해요.',
    problemFix: '아카데미 월드는 AI 선생님, AI 사무실, 원장 보드를 걸어 다닐 수 있는 캠퍼스 안에 담았어요.',
    pillarsTitle: '이것이 작동하게 만드는 세 가지',
    pillars: [
      {
        tag: '주인공',
        title: '학생을 기억하는 AI 선생님',
        body: '김 선생님은 아이의 이름을 부르며 인사하고, 지난주에 틀린 바로 그 실수를 기억해 칠판에 부드럽게 고쳐 줘요. 반의 이번 주 단원에 학생 자신의 약점을 섞고, 레벨에 맞추고, 나아진 점을 기억에 다시 적어요. 음성으로 2초 안에요.',
        points: ['이름을 부르고 진짜 기억으로 인사', '실시간 교정과 점수', '성적표와 다음 수업을 위한 메모', 'Pre-A1~B2, 짧은 레벨 테스트로 시작'],
        video: '/media/lesson.mp4',
        poster: '/media/lesson.jpg',
      },
      {
        tag: '사무실',
        title: '일을 넘겨주는 AI 안내 데스크',
        body: '써니는 채팅으로 학부모 문의에 답하고, 무료 체험 수업을 일정에 예약하고, 그 일을 벤에게 눈에 보이게 넘겨요. 벤은 테스트 모드로 이번 달 청구서 초안을 만들고 미납을 표시해요. 클릭 한 번이면 모든 학부모의 주간 리포트가 영어와 한국어로 쓰여요.',
        points: ['실제 체험 수업을 예약하는 학부모 채팅', '직원 사이의 눈에 보이는 인수인계, 보드에 기록', '20명 학생 리포트를 약 15초에', '테스트 모드 청구서 — 실제 결제 없음'],
        video: '/media/office.mp4',
        poster: '/media/office.jpg',
      },
      {
        tag: '풍경',
        title: '걸어서 둘러보는 캠퍼스',
        body: '아이들은 가고 싶은 세계에서 연습해요. 안마당, 세 선생님의 교실, 매일 5분 미션을 위한 도서관, 실시간 보드가 있는 원장실이 있어요. 원장님은 블랙박스를 믿을 필요 없이, 직접 걸어 들어가 AI 직원이 일하는 모습을 봐요.',
        points: ['WASD, 방향키 또는 탭으로 걷기', '각자 외모와 목소리를 가진 AI 선생님 세 명', '매일 미션, 연속 기록, 배지', '하나의 보드: 수업, 연습 시간, 체험 예약, 리포트, AI 비용'],
        video: '/media/owner.mp4',
        poster: '/media/owner.jpg',
      },
    ],
    shotsTitle: '안을 들여다보세요',
    shotsSub: '아래 화면은 모두 라이브 데모 학원에서 녹화한 실제 앱이에요.',
    shots: [
      { src: '/media/shots/flyover.jpg', en: 'The campus, from above', ko: '위에서 본 캠퍼스' },
      { src: '/media/shots/classroom.jpg', en: 'Walk into Ms. Kim’s classroom', ko: '김 선생님 교실로 걸어 들어가기' },
      { src: '/media/shots/lesson-closeup.jpg', en: 'A lesson: she remembers, corrects, scores', ko: '수업: 기억하고, 고쳐 주고, 점수를 매겨요' },
      { src: '/media/shots/scorecard.jpg', en: 'The end-of-lesson scorecard', ko: '수업이 끝나면 성적표' },
      { src: '/media/shots/front-desk.jpg', en: 'Sunny books a trial for a parent', ko: '써니가 학부모 체험 수업을 예약해요' },
      { src: '/media/shots/owner-board.jpg', en: 'The owner’s board, live', ko: '실시간 원장 보드' },
      { src: '/media/shots/parent.jpg', en: 'The parent’s weekly report', ko: '학부모 주간 리포트' },
      { src: '/media/shots/ipad-lesson.jpg', en: 'A full lesson on an iPad', ko: '아이패드에서도 전체 수업' },
    ],
    howTitle: '5분이면 시작',
    how: [
      ['학원 만들기', '빈 곳에서 가입해요. 학원 이름, 색, 선생님을 정해요.'],
      ['반과 학생 추가', '직접 입력하거나 CSV를 가져와요. 각자에게 초대 링크나 QR 카드를 나눠 주세요.'],
      ['이번 주 단원 정하기', '교재 페이지를 찍거나 단어 목록을 붙여 넣으면 AI가 단원 초안을 만들고, 직접 고쳐요.'],
      ['링크 공유', '학생은 오늘부터 걸어 들어가 수업을 시작해요. 학부모는 매주 리포트를 받아요.'],
    ],
    whoTitle: '말하기 수업을 파는 학원을 위해',
    who: [
      ['한국과 미국의 영어 학원', '반마다 선생님을 새로 뽑지 않고도 모든 학생에게 말하기 코치를 붙여요.'],
      ['공부방·튜터링 센터', '수업, 학부모 안내, 청구서를 한곳에서 — 메시지를 쫓아다닐 필요가 없어요.'],
      ['증거를 원하는 원장님', '모든 수업, 교정, 인수인계, 리포트가 블랙박스 속이 아니라 보드 위에 있어요.'],
    ],
    priceTitle: '간단한 요금',
    priceLine: '₩25,000',
    priceSub: '학생 1명당 월 요금 · 또는 $20',
    priceNote: '파일럿 기간 무료. 시작 비용 없음. 언제든 해지.',
    priceCta: '포함된 기능 보기',
    finalTitle: '지금 바로 학원에 들어와 보세요',
    finalSub: '가입 없이, 역할을 고르면 바로 입장이에요.',
    footer: '한국과 미국의 영어 학원을 위해 만들었어요. 데모에는 실제 학생 정보가 없어요.',
    pricing: '요금',
    howBuilt: '만든 과정 (Fireworks Nexus의 Claude Code)',
    privacy: '개인정보 처리방침',
  },
} as const

/** The product's front door: what it is in five seconds, a one-click demo, real videos, and a free pilot. */
export function Landing() {
  const { t, lang, toggle } = useT()
  const c = COPY[lang]
  const { enterAsDemo } = useSession()
  const [busy, setBusy] = useState<DemoRole | null>(null)
  const [error, setError] = useState(false)
  // /?start=1 (from the pricing page) opens the free-pilot sign-up straight away.
  const [form, setForm] = useState<'signup' | 'signin' | null>(() => (new URLSearchParams(location.search).has('start') ? 'signup' : null))

  const enter = async (r: DemoRole) => {
    setBusy(r)
    setError(false)
    try {
      await enterAsDemo(r)
    } catch {
      setError(true)
      setBusy(null)
    }
  }

  const demoCard = (compact = false) => (
    <div className={`rounded-3xl bg-white p-5 shadow-2xl ring-1 ring-black/5 sm:p-6 ${compact ? '' : 'w-full max-w-md'}`}>
      <div className="text-xs font-bold uppercase tracking-wider text-indigo-600">{c.demoKicker}</div>
      <div className="mt-1 text-xl font-extrabold text-slate-900">{t('demoEnterAs')}</div>
      <p className="mt-1 text-sm text-slate-500">{c.demoHint}</p>
      <div className="mt-4 grid gap-2">
        {(Object.keys(DEMO_ACCOUNTS) as DemoRole[]).map((r, i) => (
          <button key={r} disabled={busy !== null} onClick={() => enter(r)} aria-label={t(DEMO_ACCOUNTS[r].label)} title={DEMO_HINT[r][lang]}
            className={`flex items-center gap-3 rounded-2xl px-4 py-3 text-left shadow transition hover:-translate-y-0.5 disabled:opacity-60 ${i === 0 ? 'bg-indigo-600 text-white shadow-indigo-600/25 hover:bg-indigo-700' : 'bg-slate-50 text-slate-800 ring-1 ring-slate-200 hover:bg-white'}`}>
            <span aria-hidden="true" className="text-2xl">{DEMO_EMOJI[r]}</span>
            <span className="min-w-0 flex-1">
              <span className="block font-bold">{busy === r ? t('signingIn') : t(DEMO_ACCOUNTS[r].label)}</span>
              <span className={`block truncate text-xs font-normal ${i === 0 ? 'text-indigo-100' : 'text-slate-500'}`}>{DEMO_HINT[r][lang]}</span>
            </span>
            <span aria-hidden="true" className="opacity-60">→</span>
          </button>
        ))}
      </div>
      {error && <p className="mt-3 text-sm text-red-600">{t('signInFailed')}</p>}
      <div className="mt-4 text-xs text-slate-500">🤖 {c.aiNote}</div>
    </div>
  )

  return (
    <div className="h-full overflow-y-auto scroll-smooth bg-[#fbf9f5] text-slate-800">
      {/* Top bar */}
      <header className="sticky top-0 z-20 border-b border-slate-900/5 bg-[#fbf9f5]/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2 whitespace-nowrap text-lg font-extrabold tracking-tight">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-orange-400 to-orange-600 text-white shadow-md shadow-orange-500/30">🏫</span>
            <span className="hidden sm:inline">{t('title')}</span>
          </div>
          <nav className="flex items-center gap-0.5 whitespace-nowrap text-sm sm:gap-2">
            <a href="#demo" className="hidden rounded-lg px-3 py-2 font-semibold text-slate-600 hover:bg-white md:inline">{c.navDemo}</a>
            <a href="#how" className="hidden rounded-lg px-3 py-2 font-semibold text-slate-600 hover:bg-white md:inline">{c.navHow}</a>
            <a href="/pricing" className="rounded-lg px-2 py-2 font-semibold text-slate-600 hover:bg-white sm:px-3">{t('pricing')}</a>
            <button data-testid="open-signin" onClick={() => setForm(form === 'signin' ? null : 'signin')} className="rounded-lg px-2 py-2 font-semibold text-slate-600 hover:bg-white sm:px-3">{t('signIn')}</button>
            <button data-testid="lang-toggle" onClick={toggle} className="rounded-lg bg-white px-2.5 py-2 font-semibold text-slate-700 shadow-sm ring-1 ring-slate-200 hover:bg-slate-50 sm:px-3">{t('language')}</button>
          </nav>
        </div>
        {form && (
          <div className="mx-auto max-w-6xl px-4 pb-4 sm:px-5">
            {form === 'signup' ? <Signup onCancel={() => setForm(null)} /> : <SignIn onCancel={() => setForm(null)} />}
          </div>
        )}
      </header>

      {/* Hero: dark, cinematic, the real app playing beside the demo buttons */}
      <section className="relative overflow-hidden bg-[#141a35] text-white">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div className="absolute -left-32 -top-32 h-96 w-96 rounded-full bg-indigo-500/30 blur-3xl" />
          <div className="absolute -bottom-40 right-0 h-[28rem] w-[28rem] rounded-full bg-orange-500/25 blur-3xl" />
          <div className="absolute left-1/2 top-1/2 h-72 w-72 rounded-full bg-sky-400/15 blur-3xl" />
        </div>
        <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 pb-14 pt-10 sm:px-5 md:grid-cols-[1.05fr_1fr] md:pb-20 md:pt-16">
          <div>
            <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-orange-300 ring-1 ring-white/15">
              <span className="h-1.5 w-1.5 rounded-full bg-orange-400" /> {c.kicker}
            </div>
            <h1 className="text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-5xl lg:text-[3.4rem]">
              {c.h1a} <span className="bg-gradient-to-r from-orange-300 via-amber-200 to-yellow-200 bg-clip-text text-transparent">{c.h1b}</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-indigo-100/90 sm:text-lg">{c.sub}</p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button data-testid="start-academy" onClick={() => { setForm(form === 'signup' ? null : 'signup'); window.scrollTo({ top: 0, behavior: 'smooth' }) }}
                className="rounded-2xl bg-gradient-to-b from-orange-400 to-orange-600 px-7 py-3.5 text-lg font-bold text-white shadow-xl shadow-orange-600/30 transition hover:-translate-y-0.5 hover:brightness-105">
                {c.startPilot} →
              </button>
              <a href="#demo" className="rounded-2xl bg-white/10 px-5 py-3.5 text-base font-bold text-white ring-1 ring-white/20 transition hover:bg-white/15">▶ {c.watch}</a>
            </div>
            <p className="mt-3 text-sm text-indigo-200/80">{c.pilotNote}</p>
            <div className="mt-8 flex flex-wrap gap-2">
              {c.trust.map((x) => (
                <span key={x} className="rounded-full bg-white/8 px-3 py-1.5 text-xs font-medium text-indigo-100 ring-1 ring-white/10">{x}</span>
              ))}
            </div>
          </div>
          <div className="relative">
            <div className="overflow-hidden rounded-2xl bg-black shadow-2xl ring-1 ring-white/15">
              <video src="/media/hero.mp4" poster="/media/hero.jpg" autoPlay muted loop playsInline preload="metadata" aria-label={c.heroCaption} className="aspect-[16/10] w-full object-cover" />
            </div>
            <div className="mt-2 flex items-center justify-between px-1 text-xs text-indigo-200/80">
              <span>● {c.heroCaption}</span>
              <a href="#how" className="hidden underline sm:inline">{lang === "ko" ? "전체 수업 보기 →" : "Watch the full lesson →"}</a>
            </div>
          </div>
        </div>
      </section>

      {/* Demo entry: always one click away */}
      <section id="demo" className="relative mx-auto -mt-8 max-w-6xl scroll-mt-24 px-4 sm:px-5">
        <div className="grid items-center gap-8 rounded-3xl bg-gradient-to-br from-indigo-50 via-white to-orange-50 p-5 shadow-xl ring-1 ring-slate-900/5 sm:p-8 md:grid-cols-[1fr_auto]">
          <div>
            <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">{c.finalTitle}</h2>
            <p className="mt-2 text-slate-600">{c.finalSub}</p>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl bg-white/80 p-4 ring-1 ring-slate-200">
                <div className="text-2xl">🎤</div>
                <div className="mt-1 font-bold text-slate-900">{c.pillars[0].title}</div>
                <p className="mt-1 text-sm text-slate-600">{lang === 'ko' ? '이름을 부르고, 지난주 실수를 기억하고, 칠판에 고쳐 줍니다.' : 'She calls them by name, recalls last week’s mistake and corrects it on the board.'}</p>
              </div>
              <div className="rounded-2xl bg-white/80 p-4 ring-1 ring-slate-200">
                <div className="text-2xl">🏫</div>
                <div className="mt-1 font-bold text-slate-900">{lang === 'ko' ? '원장 보드' : 'The owner’s board'}</div>
                <p className="mt-1 text-sm text-slate-600">{lang === 'ko' ? '수업, 체험 예약, 리포트, AI 비용을 한눈에.' : 'Classes, trials, reports and AI cost at a glance.'}</p>
              </div>
            </div>
          </div>
          {demoCard()}
        </div>
      </section>

      {/* Problem -> answer */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-5 md:py-20">
        <div className="grid gap-6 rounded-3xl bg-slate-900 p-7 text-white sm:p-10 md:grid-cols-[1fr_1fr] md:items-center">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-orange-300">{c.problemTitle}</div>
            <p className="mt-3 text-lg leading-relaxed text-slate-200">{c.problemBody}</p>
          </div>
          <div className="rounded-2xl bg-gradient-to-br from-indigo-500/25 to-orange-500/20 p-6 ring-1 ring-white/15">
            <div className="text-3xl">✨</div>
            <p className="mt-2 text-lg font-semibold leading-relaxed text-white">{c.problemFix}</p>
          </div>
        </div>
      </section>

      {/* Three pillars with the real videos */}
      <section id="how" className="mx-auto max-w-6xl scroll-mt-20 px-4 pb-6 sm:px-5">
        <h2 className="text-center text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">{c.pillarsTitle}</h2>
        <div className="mt-10 grid gap-8">
          {c.pillars.map((p, i) => (
            <article key={p.title} className={`grid items-center gap-6 rounded-3xl bg-white p-5 shadow-lg ring-1 ring-slate-900/5 sm:p-7 md:grid-cols-2 md:gap-10 ${i % 2 ? 'md:[&>*:first-child]:order-2' : ''}`}>
              <div>
                <div className="inline-block rounded-full bg-orange-100 px-3 py-1 text-xs font-bold uppercase tracking-wider text-orange-700">{p.tag}</div>
                <h3 className="mt-3 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">{p.title}</h3>
                <p className="mt-3 leading-relaxed text-slate-600">{p.body}</p>
                <ul className="mt-5 grid gap-2">
                  {p.points.map((pt) => (
                    <li key={pt} className="flex items-start gap-2 text-sm font-medium text-slate-700">
                      <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-700">✓</span>
                      {pt}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="overflow-hidden rounded-2xl bg-slate-900 shadow-xl ring-1 ring-slate-900/10">
                <video src={p.video} poster={p.poster} controls muted loop playsInline preload="none" className="aspect-[16/10] w-full object-cover" />
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Screenshot gallery */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-5 md:py-20">
        <h2 className="text-center text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">{c.shotsTitle}</h2>
        <p className="mt-2 text-center text-slate-600">{c.shotsSub}</p>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {c.shots.map((s) => (
            <figure key={s.src} className="overflow-hidden rounded-2xl bg-white shadow-md ring-1 ring-slate-900/5">
              <img src={s.src} alt={s[lang]} loading="lazy" className="aspect-[16/10] w-full object-cover object-left-top transition duration-500 hover:scale-[1.03]" />
              <figcaption className="px-3 py-2.5 text-sm font-semibold text-slate-700">{s[lang]}</figcaption>
            </figure>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section className="bg-gradient-to-b from-white to-orange-50/60 py-16 md:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-5">
          <h2 className="text-center text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">{c.howTitle}</h2>
          <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {c.how.map(([h, b], i) => (
              <li key={h} className="rounded-2xl bg-white p-5 shadow-md ring-1 ring-slate-900/5">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-orange-400 to-orange-600 text-base font-extrabold text-white shadow-md shadow-orange-500/25">{i + 1}</span>
                <div className="mt-3 text-lg font-extrabold text-slate-900">{h}</div>
                <p className="mt-1 text-sm leading-relaxed text-slate-600">{b}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Who it's for + pricing teaser */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-5 md:py-20">
        <h2 className="text-center text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">{c.whoTitle}</h2>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {c.who.map(([h, b]) => (
            <div key={h} className="rounded-2xl bg-white p-6 shadow-md ring-1 ring-slate-900/5">
              <div className="text-lg font-extrabold text-slate-900">{h}</div>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{b}</p>
            </div>
          ))}
        </div>
        <div className="mt-10 flex flex-col items-center justify-between gap-5 rounded-3xl bg-gradient-to-r from-indigo-600 to-indigo-700 p-7 text-white shadow-xl sm:p-9 md:flex-row">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-indigo-200">{c.priceTitle}</div>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-3">
              <span className="text-4xl font-extrabold">{c.priceLine}</span>
              <span className="text-indigo-100">{c.priceSub}</span>
            </div>
            <p className="mt-1 text-sm text-indigo-200">{c.priceNote}</p>
          </div>
          <a href="/pricing" className="rounded-2xl bg-white px-6 py-3.5 font-bold text-indigo-700 shadow-lg transition hover:-translate-y-0.5">{c.priceCta} →</a>
        </div>
      </section>

      <footer className="border-t border-slate-900/5 bg-white/60 px-4 py-8 text-center text-xs text-slate-500 sm:px-5">
        <div className="mx-auto max-w-4xl space-y-1.5">
          <div>{c.footer}</div>
          <div>
            <a href="/built" className="underline">{c.howBuilt}</a> · <a href="/privacy" className="underline">{c.privacy}</a>
          </div>
        </div>
      </footer>
    </div>
  )
}
