import { useEffect, useRef, useState } from 'react'
import { DEMO_ACCOUNTS, type DemoRole } from '../lib/demoAccounts'
import { useT } from '../lib/i18n'
import { GUIDE_INTRO, ROLE_GUIDE } from '../lib/roleGuide'
import { useSession } from '../lib/session'
import { SignIn } from '../setup/SignIn'
import { Signup } from '../setup/Signup'
import { PublicFooter, PublicHeader, useDocumentScroll } from './PublicShell'
import { sessionGet, sessionRemove, sessionSet } from '../lib/storage'

// Every claim on this page is either measured in the app (BUILD_LOG.md: reply time, report speed, safety suite),
// a cited source (teacher talk time, OECD TALIS 2024; see README "What an academy gains"), or plain arithmetic the
// visitor can check (price per day).

const ROLE_ORDER: DemoRole[] = ['student', 'parent', 'owner', 'teacher']
const ROLE_ICON: Record<DemoRole, string> = { student: '🎒', parent: '👪', owner: '🏫', teacher: '🧑‍🏫' }

const COPY = {
  en: {
    kicker: 'For English academy owners',
    h1a: 'Give every student',
    h1b: 'a personal speaking teacher.',
    sub: 'More speaking practice for every student, weekly parent reports written for you in English and Korean, and less admin, without hiring another teacher. Students practise by voice with an AI teacher who remembers them; you see every lesson on one board.',
    priceLine: '$20 per student/month · ₩25,000 in Korea',
    pilotTerms: '30-day free pilot, no credit card',
    tryLesson: 'Try the live demo',
    tryLessonHint: 'No sign-up · a 2-minute lesson',
    calc: 'Calculate your savings',
    pilot: 'Start a free pilot',
    orAs: 'Or walk in as a',
    heroNote: 'Real app, real AI replies. Every AI character is labelled as AI.',
    proof: [
      ['about 1–2 s', 'for Ms. Kim to answer by voice (measured 0.9–2.0 s; varies with the network)'],
      ['4–7 s', 'to write 20 parent reports, English + 한국어 (measured 4.4 s and 7.1 s)'],
      ['Starter → Advanced', 'levels, set by a short placement chat'],
      ['31 / 31', 'scripted safety tests passed: on-topic, no personal data'],
    ],
    tryExample: 'Try saying: “Last weekend I go to the park with my brother.”',
    sharedDemo: 'Shared demo: every visitor uses the same made-up academy. Please enter only fictional information.',
    demoReset: 'The demo is rebuilt fresh every night at 2 a.m. US Pacific time.',
    demoKicker: 'Live demo',
    demoTitle: 'Walk in as anyone. One click.',
    demoSub: 'A real academy with 20 made-up students and two weeks of history. Nothing to install, works on your phone.',
    roleHint: {
      student: 'Walk to Ms. Kim and take a voice lesson. She remembers last week.',
      parent: 'Read this week’s report and ask Sunny at the front desk anything.',
      owner: 'Open the board: pilot results, your plan, trials, students slipping, 20 reports in seconds.',
      teacher: 'Read every AI lesson and leave Ms. Kim a note she follows.',
    },
    valueKicker: 'What $20 a student buys',
    valueTitle: 'Three people pay attention. All three see the value.',
    blocks: [
      {
        tag: 'For students',
        title: 'A one-on-one speaking lesson, every day',
        body: 'In a 50-minute class of ten, each child speaks for about 1.5 minutes. With Ms. Kim every turn is theirs. She greets them by name, remembers last week’s mistake, corrects it gently on the board and moves at their level.',
        points: ['Usually answers by voice in about 1–2 seconds', 'Remembers each student’s mistakes, goals and interests', 'Role-plays, picture talk, story retell and a daily 5-minute mission', 'Laptop, iPad or phone. Nothing to install'],
        img: '/media/phone/lesson.jpg',
        alt: 'A lesson on a phone: Ms. Kim corrects “goed” to “went” on the board',
      },
      {
        tag: 'For parents',
        title: 'Proof of progress, every week',
        body: 'Parents don’t pay for hours in a chair. They pay for progress they can see. Every week they get a report in Korean or English with the sentence their child fixed, the skills they mastered and one thing to practise at home.',
        points: ['Weekly report written from real lesson notes', 'Before → after: the mistake and the fixed sentence', 'Skill map and a printable monthly certificate', 'Questions answered by the front desk, any time'],
        img: '/media/phone/parent.jpg',
        alt: 'The parent’s view on a phone: this month’s progress and the weekly report',
      },
      {
        tag: 'For owners',
        title: 'Your evenings back. Trials booked while you sleep.',
        body: 'Sunny answers parents and books free trials straight into your schedule. Ben drafts invoices and flags who hasn’t paid. Twenty parent reports write themselves in seconds. It all lands on one board, so you see who is slipping before they quit.',
        points: ['Students slipping, flagged early', 'Every trial booking and hand-off, logged', 'Weekly units drafted from a textbook page', 'Your teachers review every lesson and steer the AI'],
        img: '/media/phone/owner.jpg',
        alt: 'The owner’s board on a phone',
      },
    ],
    mathKicker: 'Does it pay for itself?',
    mathTitle: 'The work it takes off your desk',
    mathCols: ['', 'Today', 'With Academy World'],
    mathRows: [
      ['Speaking time per student', 'about 1.5 min in a 50-min class of 10 (est.: teacher talk takes 65–75% of class time¹)', '5 one-on-one answers in every AI lesson (3 short, 7 long), as often as they practise'],
      ['Parent communication', 'about 1.8 hours a week per teacher (OECD TALIS 2024²)', 'weekly reports for 20 students in English and Korean in 4–7 seconds (measured)'],
      ['A parent asks about a trial at 11 PM', 'answered tomorrow, maybe', 'answered and booked tonight'],
      ['Monthly tuition invoices to parents', 'done by hand', 'drafted in one click (test mode, for you to check)'],
    ],
    mathNote: 'Sources: ¹ observational study of ESL classes (core.ac.uk/download/487625692.pdf); ² OECD, Results from TALIS 2024 (doi.org/10.1787/90df6235-en), Table 6.1.',
    keepTitle: 'Keep one student, pay for twelve.',
    keepBody: 'At $250 tuition a month, one student who stays instead of leaving covers Academy World for 12 students.',
    keepCta: 'Try your own numbers',
    watchKicker: 'See it work',
    watchTitle: 'Recorded in the real app, in one take',
    watchSub: 'Real AI replies at real speed. Nothing sped up.',
    tabs: [
      { id: 'lesson', label: 'The lesson', video: '/media/lesson.mp4', poster: '/media/lesson.jpg', caption: 'A student walks in, Ms. Kim recalls last week, corrects “goed” → “went”, and the scorecard comes up.' },
      { id: 'office', label: 'Front office', video: '/media/office.mp4', poster: '/media/office.jpg', caption: 'A parent books a free trial with Sunny, who hands the welcome pack to Ben in billing.' },
      { id: 'owner', label: 'Owner’s board', video: '/media/owner.mp4', poster: '/media/owner.jpg', caption: 'The owner’s board updates live, and 20 reports are written in English and Korean in seconds.' },
    ],
    trustKicker: 'You stay in charge',
    trustTitle: 'Built for the trust parents give you',
    trust: [
      ['🤖', 'Always labelled as AI', 'An “AI teacher” badge in class, a spoken introduction in the first lesson, and the same label on every report.'],
      ['🧑‍🏫', 'Your teachers steer it', 'Teachers can read every transcript, correct the AI’s notes and leave notes it follows in the next lesson.'],
      ['🛡️', 'On-topic and safe', 'Never asks for personal details. Off-topic or unsafe moments are flagged for you. 31 of 31 safety tests pass.'],
      ['🔒', 'Your data stays yours', 'Each academy sees only its own data, parents only their own children. Export or delete a student in two clicks.'],
    ],
    priceKicker: 'Pricing',
    price: '$20',
    priceUnit: 'per student / month',
    priceDay: 'About 67¢ a student a day. Lessons, missions, reports, front desk and the board all included.',
    priceNote: '30-day free pilot · No credit card · Cancel any month',
    priceCta: 'See what’s included',
    finalTitle: 'Walk into the academy.',
    finalSub: 'Take a two-minute lesson with Ms. Kim and see whether she remembers you next time.',
  },
  ko: {
    kicker: '영어 학원 원장님을 위한',
    h1a: '모든 학생에게',
    h1b: '나만의 말하기 선생님을.',
    sub: '선생님을 더 뽑지 않아도, 학생마다 말하기 연습은 늘고, 영어·한국어 주간 학부모 리포트는 자동으로 쓰이고, 행정 업무는 줄어요. 학생은 자기를 기억하는 AI 선생님과 목소리로 연습하고, 원장님은 모든 수업을 하나의 보드에서 봐요.',
    priceLine: '학생 1명당 월 ₩25,000 · 미국 $20',
    pilotTerms: '30일 무료 파일럿, 카드 등록 없음',
    tryLesson: '라이브 데모 체험하기',
    tryLessonHint: '가입 없이 · 2분 수업',
    calc: '절감 효과 계산하기',
    pilot: '무료 파일럿 시작',
    orAs: '다른 역할로 둘러보기:',
    heroNote: '실제 앱, 실제 AI 응답이에요. 모든 AI 캐릭터는 AI로 표시돼요.',
    proof: [
      ['약 1~2초', '김 선생님이 목소리로 대답하기까지 (측정 0.9~2.0초, 네트워크에 따라 달라요)'],
      ['4~7초', '학부모 리포트 20개, 영어 + 한국어 (측정 4.4초, 7.1초)'],
      ['입문 → 고급', '짧은 레벨 테스트로 레벨 설정'],
      ['31 / 31', '대본 안전 테스트 통과: 주제 유지, 개인정보 묻지 않음'],
    ],
    tryExample: '이렇게 말해 보세요: “Last weekend I go to the park with my brother.”',
    sharedDemo: '공유 데모예요: 모든 방문자가 같은 가상 학원을 함께 써요. 가상의 정보만 입력해 주세요.',
    demoReset: '데모는 매일 한국 시간 오후 7시(미국 태평양 시간 새벽 2시)에 새로 초기화돼요.',
    demoKicker: '라이브 데모',
    demoTitle: '누구로든 들어가 보세요. 클릭 한 번.',
    demoSub: '가상의 학생 20명과 2주간의 기록이 있는 실제 학원이에요. 설치 없이 휴대폰에서도 돼요.',
    roleHint: {
      student: '김 선생님께 걸어가 음성 수업을 해 보세요. 지난주를 기억해요.',
      parent: '이번 주 리포트를 읽고 안내 데스크 써니에게 무엇이든 물어보세요.',
      owner: '보드 열기: 파일럿 결과, 요금제, 체험 예약, 주의 학생, 리포트 20개를 몇 초에.',
      teacher: '모든 AI 수업을 읽고, 김 선생님이 따를 메모를 남겨요.',
    },
    valueKicker: '학생 1명당 ₩25,000으로 얻는 것',
    valueTitle: '학생, 학부모, 원장님 모두가 가치를 봐요.',
    blocks: [
      {
        tag: '학생',
        title: '매일 1:1 말하기 수업',
        body: '학생 10명의 50분 수업에서 한 아이가 말하는 시간은 약 1.5분이에요. 김 선생님과는 모든 차례가 그 아이의 것이에요. 이름을 부르며 인사하고, 지난주 실수를 기억해 칠판에서 부드럽게 고쳐 주고, 레벨에 맞춰 진행해요.',
        points: ['보통 1~2초 안에 목소리로 대답', '학생마다 실수, 목표, 관심사를 기억', '역할극, 그림 설명, 이야기 다시 말하기, 매일 5분 미션', '노트북, 아이패드, 휴대폰. 설치 필요 없음'],
        img: '/media/phone/lesson.jpg',
        alt: '휴대폰 수업 화면: 김 선생님이 칠판에서 “goed”를 “went”로 고쳐 줘요',
      },
      {
        tag: '학부모',
        title: '매주 눈으로 보는 성장',
        body: '학부모는 앉아 있는 시간이 아니라 눈에 보이는 성장에 돈을 내요. 매주 한국어나 영어로 리포트를 받아요. 아이가 고친 문장, 익힌 표현, 집에서 연습할 한 가지가 담겨 있어요.',
        points: ['실제 수업 기록으로 쓰는 주간 리포트', '전 → 후: 틀린 문장과 고친 문장', '스킬 맵과 인쇄 가능한 월간 수료증', '안내 데스크가 언제든 문의에 답해요'],
        img: '/media/phone/parent.jpg',
        alt: '휴대폰 학부모 화면: 이번 달 성장과 주간 리포트',
      },
      {
        tag: '원장님',
        title: '저녁 시간은 돌려받고, 체험 예약은 자는 동안에도.',
        body: '써니는 학부모 문의에 답하고 무료 체험 수업을 바로 일정에 넣어요. 벤은 청구서 초안을 만들고 미납을 표시해요. 학부모 리포트 20개가 몇 초 만에 쓰여요. 모든 게 하나의 보드에 모여서, 그만두기 전에 주의가 필요한 학생이 보여요.',
        points: ['주의가 필요한 학생을 미리 표시', '모든 체험 예약과 인수인계 기록', '교재 페이지로 만드는 주간 단원', '선생님이 모든 수업을 보고 AI를 이끌어요'],
        img: '/media/phone/owner.jpg',
        alt: '휴대폰 원장 보드',
      },
    ],
    mathKicker: '비용만큼 효과가 있을까요?',
    mathTitle: '원장님 책상에서 덜어 주는 일',
    mathCols: ['', '지금', '아카데미 월드와 함께'],
    mathRows: [
      ['학생 1명의 말하기 시간', '학생 10명의 50분 수업에서 약 1.5분 (추정: 수업 시간의 65~75%가 교사 발화¹)', '모든 AI 수업에서 1:1로 5번 대답 (짧은 수업 3번, 긴 수업 7번), 연습할 때마다'],
      ['학부모 소통', '교사 1명당 주 약 1.8시간 (OECD TALIS 2024²)', '학생 20명 주간 리포트를 영어·한국어로 4~7초에 (측정)'],
      ['밤 11시 학부모의 체험 수업 문의', '내일 답장, 아마도', '오늘 밤 답하고 예약까지'],
      ['학부모 수강료 청구서', '직접 작성', '클릭 한 번으로 초안 (테스트 모드, 직접 확인)'],
    ],
    mathNote: '출처: ¹ ESL 수업 관찰 연구 (core.ac.uk/download/487625692.pdf); ² OECD, Results from TALIS 2024 (doi.org/10.1787/90df6235-en), 표 6.1.',
    keepTitle: '한 명이 남으면, 열두 명 비용이 해결돼요.',
    keepBody: '수강료가 월 ₩300,000이라면, 그만두려던 학생 한 명이 남는 것만으로 학생 12명의 아카데미 월드 비용이 해결돼요.',
    keepCta: '우리 학원 숫자로 계산하기',
    watchKicker: '직접 보세요',
    watchTitle: '실제 앱에서 한 번에 녹화했어요',
    watchSub: '실제 AI 응답, 실제 속도. 빨리 감기 없음.',
    tabs: [
      { id: 'lesson', label: '수업', video: '/media/lesson.mp4', poster: '/media/lesson.jpg', caption: '학생이 걸어 들어오면 김 선생님이 지난주를 기억하고, “goed” → “went”를 고쳐 주고, 성적표가 나와요.' },
      { id: 'office', label: '안내 데스크', video: '/media/office.mp4', poster: '/media/office.jpg', caption: '학부모가 써니와 무료 체험을 예약하면, 써니가 청구 담당 벤에게 환영 안내를 넘겨요.' },
      { id: 'owner', label: '원장 보드', video: '/media/owner.mp4', poster: '/media/owner.jpg', caption: '원장 보드가 실시간으로 바뀌고, 리포트 20개가 영어와 한국어로 몇 초 만에 쓰여요.' },
    ],
    trustKicker: '결정은 원장님이',
    trustTitle: '학부모가 맡긴 신뢰에 맞게 만들었어요',
    trust: [
      ['🤖', '항상 AI로 표시', '교실의 “AI 선생님” 표시, 첫 수업의 음성 소개, 모든 리포트에 같은 표시가 있어요.'],
      ['🧑‍🏫', '선생님이 이끌어요', '선생님은 모든 대화 기록을 읽을 수 있고, AI의 메모를 고치고, 다음 수업에 반영될 메모를 남길 수 있어요.'],
      ['🛡️', '주제 유지와 안전', '개인정보를 묻지 않아요. 주제를 벗어나거나 안전하지 않은 순간은 표시돼요. 안전 테스트 31개 모두 통과.'],
      ['🔒', '데이터는 학원의 것', '학원은 자기 데이터만, 학부모는 자기 아이 정보만 봐요. 학생 데이터는 두 번 클릭으로 내보내거나 삭제해요.'],
    ],
    priceKicker: '요금',
    price: '₩25,000',
    priceUnit: '학생 1명 / 월',
    priceDay: '학생 1명당 하루 약 ₩830. 수업, 미션, 리포트, 안내 데스크, 보드 모두 포함.',
    priceNote: '30일 무료 파일럿 · 카드 등록 없음 · 언제든 해지',
    priceCta: '포함된 기능 보기',
    finalTitle: '학원에 걸어 들어가 보세요.',
    finalSub: '김 선생님과 2분 수업을 해 보고, 다음에 정말 기억하는지 확인해 보세요.',
  },
} as const

/** A phone outline around a real portrait screenshot of the app. */
function PhoneFrame({ src, alt, className = '' }: { src: string; alt: string; className?: string }) {
  return (
    <div className={`relative rounded-[2.4rem] bg-slate-950 p-[7px] shadow-[0_30px_60px_-20px_rgba(15,23,42,0.55)] ring-1 ring-white/10 ${className}`}>
      <div className="relative overflow-hidden rounded-[1.95rem] bg-slate-800">
        <img src={src} alt={alt} loading="lazy" decoding="async" width={786} height={1704} className="block aspect-[393/852] w-full object-cover" />
      </div>
    </div>
  )
}

/** The product's front door: what it is and why it pays, a one-click demo, real recordings, and the price. */
export function Landing() {
  useDocumentScroll('#fbf9f5')
  const { t, lang } = useT()
  const c = COPY[lang]
  const { enterAsDemo } = useSession()
  const [busy, setBusy] = useState<DemoRole | null>(null)
  const [error, setError] = useState(false)
  const [tab, setTab] = useState(0)
  const [reduced] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  const [saveData] = useState(() => Boolean((navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection?.saveData))
  // Slow or data-saving connections get the still picture only (the 3.4 MB loop is not worth the wait).
  const [slowNet] = useState(() => /^(slow-2g|2g|3g)$/.test((navigator as Navigator & { connection?: { effectiveType?: string } }).connection?.effectiveType ?? ''))
  // The hero loop loads after first paint (or on first interaction), so the page is usable before the video arrives.
  const [heroVideo, setHeroVideo] = useState(false)
  useEffect(() => {
    if (reduced || saveData || slowNet || heroVideo) return
    const start = () => setHeroVideo(true)
    const idle = (window as unknown as { requestIdleCallback?: (fn: () => void, o?: { timeout: number }) => number }).requestIdleCallback
    const id = idle ? idle(start, { timeout: 2500 }) : window.setTimeout(start, 1200)
    window.addEventListener('pointerdown', start, { once: true })
    window.addEventListener('keydown', start, { once: true })
    window.addEventListener('scroll', start, { once: true, passive: true })
    return () => {
      const cancel = (window as unknown as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback
      if (idle && cancel) cancel(id as number); else clearTimeout(id as number)
      window.removeEventListener('pointerdown', start)
      window.removeEventListener('keydown', start)
      window.removeEventListener('scroll', start)
    }
  }, [reduced, saveData, slowNet, heroVideo])
  const dialogRef = useRef<HTMLDivElement>(null)
  const openerRef = useRef<HTMLElement | null>(null)
  // /?start=1 (from the pricing page) opens the free-pilot sign-up straight away, /?signin=1 the sign-in sheet. The
  // flag is used once and removed from the address (other query and #section kept), so after signing up the new owner
  // goes straight to their academy and a reload doesn't reopen the sheet.
  const [form, setForm] = useState<'signup' | 'signin' | null>(() => {
    const q = new URLSearchParams(location.search)
    return q.has('start') ? 'signup' : q.has('signin') ? 'signin' : null
  })
  useEffect(() => {
    const q = new URLSearchParams(location.search)
    if (!q.has('start') && !q.has('signin')) return
    q.delete('start')
    q.delete('signin')
    const rest = q.toString()
    history.replaceState(history.state, '', location.pathname + (rest ? `?${rest}` : '') + location.hash)
  }, [])

  // Accessible dialog: Escape closes, focus moves into the sheet and returns to the button that opened it, and Tab
  // stays inside the dialog while it is open.
  useEffect(() => {
    if (!form) return
    openerRef.current = document.activeElement as HTMLElement | null
    const first = dialogRef.current?.querySelector<HTMLElement>('input, button, a')
    first?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return setForm(null)
      if (e.key !== 'Tab' || !dialogRef.current) return
      const items = [...dialogRef.current.querySelectorAll<HTMLElement>('input, button, a, select, textarea')].filter((el) => !el.hasAttribute('disabled') && el.offsetParent !== null)
      if (!items.length) return
      const firstEl = items[0]
      const lastEl = items[items.length - 1]
      if (e.shiftKey && document.activeElement === firstEl) { e.preventDefault(); lastEl.focus() }
      else if (!e.shiftKey && document.activeElement === lastEl) { e.preventDefault(); firstEl.focus() }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      openerRef.current?.focus?.()
    }
  }, [form])

  const enter = async (r: DemoRole, autoLesson = false) => {
    setBusy(r)
    setError(false)
    if (autoLesson) sessionSet('aw:autoGuide', '1')
    try {
      await enterAsDemo(r)
    } catch {
      if (autoLesson) sessionRemove('aw:autoGuide')
      setError(true)
      setBusy(null)
    }
  }

  const v = c.tabs[tab]
  const [closed, setClosed] = useState(() => new URLSearchParams(location.search).has('closed'))
  const [closedPartial, setClosedPartial] = useState(() => {
    if (!new URLSearchParams(location.search).has('closed')) return false
    const v = sessionGet('aw:closedPartial') === '1'
    sessionRemove('aw:closedPartial')
    return v
  })
  const guide = GUIDE_INTRO[lang === 'ko' ? 'ko' : 'en']
  const roleGuide = ROLE_GUIDE[lang === 'ko' ? 'ko' : 'en']

  return (
    <div className="min-h-full bg-[#fbf9f5] text-slate-800 antialiased">
      {/* ---------- Hero ---------- */}
      <div className="relative overflow-hidden bg-[#0f1430] text-white">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div className="absolute -left-40 -top-40 h-[30rem] w-[30rem] rounded-full bg-indigo-600/30 blur-[120px]" />
          <div className="absolute -right-20 bottom-[-12rem] h-[34rem] w-[34rem] rounded-full bg-orange-500/25 blur-[120px]" />
          <div className="absolute inset-0 bg-[radial-gradient(rgba(255,255,255,0.07)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:linear-gradient(to_bottom,black,transparent_85%)]" />
        </div>
        <PublicHeader dark
          extra={<button data-testid="open-signin" onClick={() => setForm('signin')} className="rounded-lg px-2.5 py-2 text-sm max-[380px]:px-2 font-semibold text-slate-300 hover:bg-white/10 hover:text-white">{t('signIn')}</button>}
          cta={<button onClick={() => setForm('signup')} className="ml-1 hidden rounded-xl bg-white px-3.5 py-2 text-sm font-bold text-slate-900 shadow hover:bg-orange-50 sm:inline-block">{c.pilot}</button>} />

        {closed && (
          <div data-testid="closed-banner" role="status" className={`relative mx-auto mt-2 flex max-w-6xl items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-sm ring-1 max-sm:mx-4 ${closedPartial ? 'bg-amber-500/15 text-amber-100 ring-amber-400/30' : 'bg-emerald-500/15 text-emerald-100 ring-emerald-400/30'}`}>
            <span>{closedPartial
              ? (lang === 'ko' ? '학원 데이터는 삭제되었지만 일부 로그인을 지우지 못했어요. support@subbins.com으로 문의해 주세요.' : 'Your academy data was deleted, but some logins could not be removed. Please contact support@subbins.com.')
              : (lang === 'ko' ? '학원 계정과 모든 데이터가 삭제되었어요. 함께해 주셔서 감사합니다.' : 'Your academy and all of its data have been deleted. Thank you for trying Academy World.')}</span>
            <button onClick={() => (setClosed(false), history.replaceState(null, '', '/'))} aria-label="Close" className="text-emerald-200 hover:text-white">✕</button>
          </div>
        )}
        <section data-testid="hero" className="relative mx-auto grid max-w-6xl items-center gap-10 px-5 pb-16 pt-8 max-[380px]:pt-3 sm:px-6 md:pb-24 md:pt-14 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-10">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-white/[0.08] px-3 py-1 text-[12px] max-[380px]:hidden font-bold uppercase tracking-[0.12em] text-orange-300 ring-1 ring-white/10">
              <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-orange-400 opacity-60" /><span className="relative inline-flex h-2 w-2 rounded-full bg-orange-400" /></span>
              {c.kicker}
            </div>
            <h1 className="mt-5 text-[2.35rem] max-[380px]:mt-1 max-[380px]:text-[1.8rem] font-extrabold leading-[1.06] tracking-[-0.02em] [text-wrap:balance] sm:text-5xl lg:text-[3.6rem]">
              {c.h1a} <span className="bg-gradient-to-r from-orange-300 via-amber-200 to-yellow-100 bg-clip-text text-transparent">{c.h1b}</span>
            </h1>
            <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-slate-300 [text-wrap:pretty] max-[380px]:mt-3 max-[380px]:text-[15px] max-[380px]:leading-snug sm:text-lg">{c.sub}</p>
            <p data-testid="hero-price" className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] max-[380px]:mt-3">
              <span className="font-extrabold text-white">{c.priceLine}</span>
              <span className="rounded-full bg-emerald-400/15 px-2.5 py-0.5 text-[13px] font-bold text-emerald-200 ring-1 ring-emerald-300/30">{c.pilotTerms}</span>
            </p>

            <div className="mt-8 flex flex-col gap-3 max-[380px]:mt-5 sm:flex-row sm:items-center [&>button]:whitespace-nowrap">
              <button onClick={() => enter('student', true)} disabled={busy !== null}
                className="group flex items-center justify-center gap-3 rounded-2xl bg-gradient-to-b from-orange-400 to-orange-600 px-6 py-4 text-left shadow-xl shadow-orange-600/30 ring-1 ring-inset ring-white/20 transition hover:-translate-y-0.5 hover:brightness-105 active:translate-y-0 disabled:opacity-70">
                <span aria-hidden="true" className="grid h-10 w-10 place-items-center rounded-full bg-white/20 text-lg">▶</span>
                <span>
                  <span className="block text-lg font-extrabold leading-tight">{busy === 'student' ? t('signingIn') : c.tryLesson}</span>
                  <span className="block text-[13px] font-medium text-orange-50/90">{c.tryLessonHint}</span>
                </span>
              </button>
              <button data-testid="start-academy" onClick={() => setForm('signup')}
                className="rounded-2xl bg-white/[0.07] px-6 py-4 text-base font-bold text-white ring-1 ring-inset ring-white/20 transition hover:bg-white/[0.12]">
                {c.pilot} →
              </button>
            </div>
            <a data-testid="hero-calc" href="/pricing#roi" className="mt-3 inline-flex items-center gap-1.5 text-sm font-bold text-orange-200 underline decoration-orange-300/50 underline-offset-4 hover:text-white">🧮 {c.calc} →</a>
            <div className="mt-5 flex flex-wrap items-center gap-x-1 gap-y-2 text-sm text-slate-400">
              <span className="mr-1">{c.orAs}</span>
              {(['parent', 'owner', 'teacher'] as DemoRole[]).map((r) => (
                <button key={r} onClick={() => enter(r)} disabled={busy !== null}
                  className="rounded-full px-3 py-1.5 font-semibold text-slate-200 ring-1 ring-white/15 transition hover:bg-white/10 disabled:opacity-60">
                  {busy === r ? t('signingIn') : `${ROLE_ICON[r]} ${t(DEMO_ACCOUNTS[r].label)}`}
                </button>
              ))}
            </div>
            <p data-testid="hero-example" className="mt-4 max-w-md rounded-xl bg-white/[0.06] px-3 py-2 text-sm text-slate-200 ring-1 ring-white/10">💬 {c.tryExample}</p>
            {error && <p role="alert" className="mt-3 text-sm text-rose-300">{t('signInFailed')}</p>}
          </div>

          {/* Visual: one piece at a time, never stacked — the campus video in a browser frame on wider
              screens, the lesson on a phone on narrow ones. The phone used to sit over the left quarter of
              the video and hide the board and Ms. Kim. */}
          <div data-testid="hero-visual" className="relative mx-auto w-full max-w-[560px]">
            <div data-testid="hero-browser" className="relative hidden overflow-hidden rounded-2xl bg-black shadow-2xl ring-1 ring-white/15 md:block">
              <div className="flex items-center gap-1.5 border-b border-white/10 bg-slate-900 px-3 py-2">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-400/80" /><span className="h-2.5 w-2.5 rounded-full bg-amber-300/80" /><span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
                <span className="ml-auto truncate rounded-md bg-white/5 px-2 py-0.5 text-[11px] text-slate-400">academy-world-subbins.web.app</span>
              </div>
              {reduced || saveData || slowNet || !heroVideo
                ? <img src="/media/hero.jpg" alt={c.heroNote} width={1280} height={800} className="aspect-[16/10] w-full object-cover" />
                : <video src="/media/hero.mp4" poster="/media/hero.jpg" autoPlay muted loop playsInline preload="metadata" aria-label={c.heroNote} className="aspect-[16/10] w-full object-cover" />}
            </div>
            <PhoneFrame src="/media/phone/lesson.jpg" alt={c.blocks[0].alt}
              className="mx-auto w-[min(72vw,270px)] md:hidden" />
            <p className="mt-4 text-center text-xs text-slate-400 md:mt-3 md:text-right">● {c.heroNote}</p>
          </div>
        </section>

        {/* Proof strip: measured numbers only */}
        <div className="relative border-t border-white/10 bg-white/[0.03]">
          <dl className="mx-auto grid max-w-6xl grid-cols-2 gap-px px-5 sm:px-6 lg:grid-cols-4">
            {c.proof.map(([n, l]) => (
              <div key={l} className="py-5 pr-3 lg:py-7">
                <dt className="text-2xl font-extrabold tracking-tight text-white sm:text-[1.7rem]">{n}</dt>
                <dd className="mt-1 text-[13px] leading-snug text-slate-400">{l}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      {/* ---------- Live demo ---------- */}
      <section id="demo" className="mx-auto max-w-6xl px-5 py-16 sm:px-6 md:py-24">
        <div className="max-w-2xl">
          <div className="text-xs font-bold uppercase tracking-[0.14em] text-orange-700">{c.demoKicker}</div>
          <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900 [text-wrap:balance] sm:text-4xl">{c.demoTitle}</h2>
          <p className="mt-3 text-[17px] leading-relaxed text-slate-600">{c.demoSub}</p>
        </div>
        <div data-testid="landing-shared-demo" className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200">{c.sharedDemo} <span className="text-amber-700/80">{c.demoReset}</span></div>
        <div className="mt-3 text-sm font-semibold text-slate-500">{t('demoEnterAs')}</div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {ROLE_ORDER.map((r) => (
            <button key={r} disabled={busy !== null} onClick={() => enter(r)} aria-label={t(DEMO_ACCOUNTS[r].label)}
              className={`group flex h-full items-start gap-4 rounded-3xl p-4 text-left shadow-sm ring-1 transition hover:-translate-y-0.5 hover:shadow-xl disabled:opacity-60 sm:p-5 lg:flex-col lg:gap-0 ${r === 'student' ? 'bg-indigo-600 text-white shadow-indigo-600/20 ring-indigo-500' : 'bg-white text-slate-900 ring-slate-900/[0.07]'}`}>
              <span className="flex shrink-0 items-center justify-between lg:w-full">
                <span aria-hidden="true" className={`grid h-12 w-12 place-items-center rounded-2xl text-2xl ${r === 'student' ? 'bg-white/15' : 'bg-slate-100'}`}>{ROLE_ICON[r]}</span>
                <span aria-hidden="true" className={`hidden text-xl transition group-hover:translate-x-1 lg:inline ${r === 'student' ? 'text-indigo-200' : 'text-slate-400'}`}>→</span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-lg font-extrabold lg:mt-4">{busy === r ? t('signingIn') : t(DEMO_ACCOUNTS[r].label)}</span>
                <span className={`mt-1 block text-sm leading-relaxed ${r === 'student' ? 'text-indigo-100' : 'text-slate-600'}`}>{c.roleHint[r]}</span>
              </span>
              <span aria-hidden="true" className={`self-center text-xl lg:hidden ${r === 'student' ? 'text-indigo-200' : 'text-slate-400'}`}>→</span>
            </button>
          ))}
        </div>
        {error && <p role="alert" className="mt-3 text-sm text-red-600">{t('signInFailed')}</p>}
      </section>

      {/* ---------- What it is · how to use it, for each person (same words as the in-app panels) ---------- */}
      <section id="howto" className="border-y border-slate-900/[0.06] bg-white py-16 md:py-24">
        <div className="mx-auto max-w-6xl px-5 sm:px-6">
          <div className="max-w-3xl">
            <div className="text-xs font-bold uppercase tracking-[0.14em] text-orange-700">{guide.kicker}</div>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900 [text-wrap:balance] sm:text-4xl">{guide.title}</h2>
            <p className="mt-3 text-[17px] leading-relaxed text-slate-600">{guide.intro}</p>
          </div>
          <div className="mt-8 grid gap-4 md:grid-cols-2">
            {ROLE_ORDER.map((r) => {
              const x = roleGuide[r]
              return (
                <article key={r} data-testid={`howto-${r}`} className="flex flex-col rounded-3xl bg-slate-50 p-5 ring-1 ring-slate-900/[0.06] sm:p-6">
                  <div className="flex items-center gap-3">
                    <span aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white text-2xl shadow-sm ring-1 ring-slate-900/[0.05]">{x.emoji}</span>
                    <div>
                      <div className="text-lg font-extrabold leading-tight text-slate-900">{x.name}</div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-orange-700">{lang === 'ko' ? '무엇인가요' : 'What it is'}</div>
                    </div>
                  </div>
                  <p className="mt-3 text-[15px] leading-relaxed text-slate-700">{x.what}</p>
                  <div className="mt-4 text-[11px] font-bold uppercase tracking-wider text-slate-500">{lang === 'ko' ? '이렇게 쓰세요' : 'How to use it'}</div>
                  <ol className="mt-2 flex-1 space-y-2">
                    {x.steps.map((s, i) => (
                      <li key={s} className="flex items-start gap-2.5 text-[15px] leading-snug text-slate-700">
                        <span aria-hidden="true" className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-orange-500 text-[11px] font-extrabold text-white">{i + 1}</span>
                        <span>{s}</span>
                      </li>
                    ))}
                  </ol>
                  <button onClick={() => enter(r)} disabled={busy !== null}
                    className={`mt-5 self-start rounded-xl px-4 py-2.5 text-sm font-bold text-white transition disabled:opacity-60 ${r === 'student' ? 'bg-indigo-600 hover:bg-indigo-500' : 'bg-slate-900 hover:bg-slate-700'}`}>
                    {busy === r ? t('signingIn') : `${x.cta} →`}
                  </button>
                </article>
              )
            })}
          </div>
          <p className="mt-6 text-sm leading-relaxed text-slate-500">{guide.footnote}</p>
        </div>
      </section>

      {/* ---------- Value, by who pays attention ---------- */}
      <section id="how" className="bg-white py-16 md:py-24">
        <div className="mx-auto max-w-6xl px-5 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <div className="text-xs font-bold uppercase tracking-[0.14em] text-orange-700">{c.valueKicker}</div>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900 [text-wrap:balance] sm:text-4xl">{c.valueTitle}</h2>
          </div>
          <div className="mt-14 grid gap-20 md:gap-24">
            {c.blocks.map((b, i) => (
              <article key={b.tag} className={`grid items-center gap-10 md:gap-16 ${i % 2 ? 'md:grid-cols-[minmax(0,330px)_1fr] lg:grid-cols-[minmax(0,360px)_1fr]' : 'md:grid-cols-[1fr_minmax(0,330px)] lg:grid-cols-[1fr_minmax(0,360px)]'}`}>
                <div className={i % 2 ? 'md:order-2' : ''}>
                  <div className="inline-flex rounded-full bg-orange-100 px-3 py-1 text-xs font-bold uppercase tracking-wider text-orange-700">{b.tag}</div>
                  <h3 className="mt-4 text-[1.75rem] font-extrabold leading-tight tracking-tight text-slate-900 [text-wrap:balance] sm:text-4xl">{b.title}</h3>
                  <p className="mt-4 max-w-xl text-[17px] leading-relaxed text-slate-600 [text-wrap:pretty]">{b.body}</p>
                  <ul className="mt-6 grid gap-3">
                    {b.points.map((pt) => (
                      <li key={pt} className="flex items-start gap-3 text-[15px] font-medium text-slate-700">
                        <svg aria-hidden="true" viewBox="0 0 20 20" className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500"><circle cx="10" cy="10" r="10" fill="currentColor" opacity="0.15" /><path d="m6 10.2 2.6 2.6L14 7.4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                        {pt}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className={`relative mx-auto w-full max-w-[300px] md:max-w-none ${i % 2 ? 'md:order-1' : ''}`}>
                  <div aria-hidden="true" className={`absolute inset-x-6 inset-y-10 -z-0 rounded-full blur-3xl ${['bg-indigo-300/50', 'bg-orange-300/50', 'bg-emerald-300/40'][i]}`} />
                  <PhoneFrame src={b.img} alt={b.alt} className="relative" />
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- The math ---------- */}
      <section className="mx-auto max-w-6xl px-5 py-16 sm:px-6 md:py-24">
        <div className="max-w-2xl">
          <div className="text-xs font-bold uppercase tracking-[0.14em] text-orange-700">{c.mathKicker}</div>
          <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">{c.mathTitle}</h2>
        </div>
        <div className="mt-8 grid gap-5 lg:grid-cols-[1.6fr_1fr]">
          <div className="overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-slate-900/[0.07]">
            <div className="hidden grid-cols-[1.3fr_1fr_1.2fr] gap-4 border-b border-slate-100 bg-slate-50 px-6 py-3 text-xs font-bold uppercase tracking-wider text-slate-500 sm:grid">
              {c.mathCols.map((h, i) => <div key={i}>{h}</div>)}
            </div>
            <ul className="divide-y divide-slate-100">
              {c.mathRows.map(([what, before, after]) => (
                <li key={what} className="grid gap-1.5 px-5 py-4 sm:grid-cols-[1.3fr_1fr_1.2fr] sm:items-center sm:gap-4 sm:px-6">
                  <div className="font-bold text-slate-900">{what}</div>
                  <div className="text-sm text-slate-500"><span className="sm:hidden">{c.mathCols[1]}: </span><span>{before}</span></div>
                  <div className="flex items-center gap-2 text-sm font-semibold text-emerald-700"><span aria-hidden="true">→</span>{after}</div>
                </li>
              ))}
            </ul>
            <p data-testid="math-sources" className="border-t border-slate-100 px-5 py-3 text-[11px] leading-snug text-slate-400 sm:px-6">{c.mathNote}</p>
          </div>
          <div className="flex flex-col justify-between rounded-3xl bg-gradient-to-br from-emerald-600 to-teal-700 p-7 text-white shadow-xl shadow-emerald-700/20">
            <div>
              <div className="text-3xl" aria-hidden="true">🎯</div>
              <div className="mt-3 text-2xl font-extrabold leading-tight [text-wrap:balance]">{c.keepTitle}</div>
              <p className="mt-3 leading-relaxed text-emerald-50/90">{c.keepBody}</p>
            </div>
            <a href="/pricing#roi" className="mt-6 inline-flex w-fit items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-emerald-800 shadow hover:bg-emerald-50">{c.keepCta} →</a>
          </div>
        </div>
      </section>

      {/* ---------- Recordings ---------- */}
      <section className="bg-[#0f1430] py-16 text-white md:py-24">
        <div className="mx-auto max-w-5xl px-5 sm:px-6">
          <div className="text-center">
            <div className="text-xs font-bold uppercase tracking-[0.14em] text-orange-300">{c.watchKicker}</div>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight [text-wrap:balance] sm:text-4xl">{c.watchTitle}</h2>
            <p className="mt-2 text-slate-400">{c.watchSub}</p>
          </div>
          <div role="tablist" aria-label={c.watchTitle} className="no-scrollbar mx-auto mt-8 flex w-fit max-w-full gap-1 overflow-x-auto rounded-2xl bg-white/[0.06] p-1 ring-1 ring-white/10">
            {c.tabs.map((x, i) => (
              <button key={x.id} role="tab" aria-selected={tab === i} onClick={() => setTab(i)}
                className={`shrink-0 rounded-xl px-4 py-2.5 text-sm font-bold transition ${tab === i ? 'bg-white text-slate-900 shadow' : 'text-slate-300 hover:text-white'}`}>
                {x.label}
              </button>
            ))}
          </div>
          <div className="mt-6 overflow-hidden rounded-2xl bg-black shadow-2xl ring-1 ring-white/10">
            <video key={v.id} src={v.video} poster={v.poster} controls muted playsInline preload="none" autoPlay={tab !== 0 && !reduced && !saveData} className="aspect-[16/10] w-full bg-black object-contain" />
          </div>
          <p className="mx-auto mt-4 max-w-2xl text-center text-sm leading-relaxed text-slate-400">{v.caption}</p>
        </div>
      </section>

      {/* ---------- Trust ---------- */}
      <section className="mx-auto max-w-6xl px-5 py-16 sm:px-6 md:py-24">
        <div className="max-w-2xl">
          <div className="text-xs font-bold uppercase tracking-[0.14em] text-orange-700">{c.trustKicker}</div>
          <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900 [text-wrap:balance] sm:text-4xl">{c.trustTitle}</h2>
        </div>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {c.trust.map(([icon, h, b]) => (
            <div key={h} className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-900/[0.07]">
              <div aria-hidden="true" className="grid h-11 w-11 place-items-center rounded-2xl bg-slate-100 text-xl">{icon}</div>
              <div className="mt-4 text-lg font-extrabold text-slate-900">{h}</div>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{b}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ---------- Price + final call ---------- */}
      <section className="px-5 pb-16 sm:px-6 md:pb-24">
        <div className="relative mx-auto max-w-6xl overflow-hidden rounded-[2rem] bg-[#0f1430] text-white shadow-2xl">
          <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-orange-500/30 blur-[100px]" />
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 -left-20 h-80 w-80 rounded-full bg-indigo-500/30 blur-[100px]" />
          <div className="relative grid gap-10 p-7 sm:p-10 md:grid-cols-2 md:p-14">
            <div>
              <div className="text-xs font-bold uppercase tracking-[0.14em] text-orange-300">{c.priceKicker}</div>
              <div className="mt-3 flex flex-wrap items-baseline gap-x-3">
                <span className="text-5xl font-extrabold tracking-tight sm:text-6xl">{c.price}</span>
                <span className="text-slate-300">{c.priceUnit}</span>
              </div>
              <p className="mt-3 max-w-md leading-relaxed text-slate-300">{c.priceDay}</p>
              <p className="mt-3 text-sm font-semibold text-emerald-300">{c.priceNote}</p>
              <a href="/pricing" className="mt-6 inline-flex items-center gap-2 rounded-xl px-1 py-2 text-sm font-bold text-white underline decoration-white/30 underline-offset-4 hover:decoration-white">{c.priceCta} →</a>
            </div>
            <div className="flex flex-col justify-center">
              <div className="text-2xl font-extrabold tracking-tight sm:text-3xl">{c.finalTitle}</div>
              <p className="mt-2 leading-relaxed text-slate-300">{c.finalSub}</p>
              <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                <button onClick={() => enter('student', true)} disabled={busy !== null}
                  className="rounded-2xl bg-gradient-to-b from-orange-400 to-orange-600 px-6 py-4 text-lg font-extrabold shadow-xl shadow-orange-600/30 transition hover:-translate-y-0.5 disabled:opacity-70">
                  ▶ {busy === 'student' ? t('signingIn') : c.tryLesson}
                </button>
                <button onClick={() => setForm('signup')} className="rounded-2xl bg-white px-6 py-4 text-base font-bold text-slate-900 transition hover:bg-orange-50">{c.pilot}</button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <PublicFooter />

      {/* Sign-up / sign-in sheet: slides up from the bottom on phones, centred on larger screens. */}
      {form && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 backdrop-blur-sm sm:items-center" onClick={(e) => e.target === e.currentTarget && setForm(null)}>
          <div ref={dialogRef} role="dialog" aria-modal="true" aria-label={form === 'signup' ? c.pilot : t('signInTitle')} className="max-h-[92dvh] w-full overflow-y-auto overscroll-contain px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 sm:w-auto sm:p-0 [&>form]:mx-auto [&>form]:w-full [&>form]:sm:w-[420px]">
            {form === 'signup' ? <Signup onCancel={() => setForm(null)} /> : <SignIn onCancel={() => setForm(null)} />}
          </div>
        </div>
      )}
    </div>
  )
}
