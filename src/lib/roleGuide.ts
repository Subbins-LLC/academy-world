// Plain answers to "what is this, and how do I use it?" for each kind of person, in one place so the landing page
// and the in-app panels always say the same thing. UI labels quoted here match the real buttons.
import type { DemoRole } from './demoAccounts'

export interface RoleGuideEntry {
  name: string
  emoji: string
  /** What Academy World is, for this person, in one or two sentences. */
  what: string
  /** How to use it: three short steps with the real button names. */
  steps: [string, string, string]
  /** Button on the landing page that opens the demo as this role. */
  cta: string
}

export const ROLE_GUIDE: Record<'en' | 'ko', Record<DemoRole, RoleGuideEntry>> = {
  en: {
    student: {
      name: 'Students',
      emoji: '🎒',
      what: 'Walk into the 3D campus, go to your AI teacher and have a one-on-one voice lesson. She remembers your last mistake and what you care about. Then do a 5-minute mission.',
      steps: [
        'Open the link and press “Try the live demo” — no sign-up.',
        'In “Where to go”, press “Take me there” to walk to Ms. Kim.',
        'Press “Talk to Ms. Kim”, hold Space (or type) and answer. Try “Say it slower” any time.',
      ],
      cta: 'Try it as a student',
    },
    parent: {
      name: 'Parents',
      emoji: '👪',
      what: 'See your child’s last 30 days, read this week’s report in English or Korean, and ask Sunny at the front desk anything — any hour.',
      steps: [
        'Enter as Parent — your child’s page opens by itself.',
        'Read the weekly report; switch English / 한국어 or copy it.',
        'Press “Front desk” and type a question, like “Can my son try a class on Friday?”',
      ],
      cta: 'Try it as a parent',
    },
    teacher: {
      name: 'Teachers',
      emoji: '🧑‍🏫',
      what: 'Read every AI lesson with its transcript and corrections, see who needs a look, and leave notes Ms. Kim follows in the next lesson.',
      steps: [
        'Enter as Teacher — your classes and this week’s numbers open.',
        'Pick a class, then a student, to read their lessons and flagged moments.',
        'Leave a “Note for Ms. Kim”; she follows it in the next lesson.',
      ],
      cta: 'Try it as a teacher',
    },
    owner: {
      name: 'Academy owners',
      emoji: '🏫',
      what: 'One live board: today’s classes, practice minutes, students slipping, trials booked, what your AI staff did, and this month’s cost. Reports and invoices are one click.',
      steps: [
        'Enter as Academy Owner — the board opens on your live numbers.',
        'Press “Write this week’s parent reports”, then open any report to check it.',
        'Press “Ask Ben to draft next month’s invoices”, or “Setup” to add classes, students and invites.',
      ],
      cta: 'Try it as an owner',
    },
  },
  ko: {
    student: {
      name: '학생',
      emoji: '🎒',
      what: '3D 캠퍼스에 들어가 AI 선생님께 가서 1:1 음성 수업을 해요. 선생님은 지난주 실수와 관심사를 기억하고, 수업 뒤에는 5분 미션을 해요.',
      steps: [
        '링크를 열고 “라이브 데모 체험하기”를 누르세요 — 가입 없이 바로.',
        '“어디로 갈까요”에서 “데려다 줘”를 눌러 김 선생님께 걸어가세요.',
        '“김 선생님과 대화하기”를 누르고 스페이스를 누른 채(또는 입력해서) 대답하세요. “천천히 다시 듣기”도 눌러 보세요.',
      ],
      cta: '학생으로 체험하기',
    },
    parent: {
      name: '학부모',
      emoji: '👪',
      what: '아이의 최근 30일과 이번 주 리포트를 영어나 한국어로 읽고, 안내 데스크 써니에게 언제든 무엇이든 물어보세요.',
      steps: [
        '학부모로 들어가면 아이 화면이 저절로 열려요.',
        '주간 리포트를 읽고 English / 한국어를 바꾸거나 복사해요.',
        '“안내 데스크”를 누르고 “우리 아이가 금요일에 체험 수업을 할 수 있을까요?”처럼 물어보세요.',
      ],
      cta: '학부모로 체험하기',
    },
    teacher: {
      name: '선생님',
      emoji: '🧑‍🏫',
      what: '모든 AI 수업의 대화 기록과 교정을 읽고, 주의가 필요한 학생을 보고, 김 선생님이 다음 수업에 따를 메모를 남겨요.',
      steps: [
        '선생님으로 들어가면 담당 반과 이번 주 숫자가 열려요.',
        '반을 고르고 학생을 눌러 수업과 표시된 순간을 읽어요.',
        '“김 선생님에게 메모”를 남기면 다음 수업에서 김 선생님이 따라요.',
      ],
      cta: '선생님으로 체험하기',
    },
    owner: {
      name: '원장님',
      emoji: '🏫',
      what: '하나의 실시간 보드: 오늘 수업, 연습 시간, 주의가 필요한 학생, 체험 예약, AI 직원이 한 일, 이번 달 비용까지. 리포트와 청구서는 클릭 한 번.',
      steps: [
        '원장님으로 들어가면 보드가 실시간 숫자로 열려요.',
        '“이번 주 학부모 리포트 작성”을 누르고 리포트를 열어 확인해요.',
        '“벤에게 다음 달 청구서 작성 요청”을 누르거나 “설정”에서 반, 학생, 초대를 추가해요.',
      ],
      cta: '원장님으로 체험하기',
    },
  },
}

/** Landing-page framing of the same guide: what the product is, in one paragraph. */
export const GUIDE_INTRO: Record<'en' | 'ko', { kicker: string; title: string; intro: string; footnote: string }> = {
  en: {
    kicker: 'What it is · how to use it',
    title: 'Four people. One academy. Here’s how each one uses it.',
    intro: 'Academy World is a 3D campus run by AI staff for an English academy: an AI speaking teacher who remembers every student, an AI front desk that answers parents and books trials, AI billing drafts, and weekly parent reports — all on one board.',
    footnote: 'Starting your own academy? “Start a free pilot” creates an empty academy with a launch checklist: add a class, invite students and share a link.',
  },
  ko: {
    kicker: '무엇인지 · 어떻게 쓰는지',
    title: '네 사람, 하나의 학원. 각자 어떻게 쓰는지 볼까요.',
    intro: '아카데미 월드는 영어 학원의 업무를 AI 직원이 맡는 3D 캠퍼스예요. 모든 학생을 기억하는 AI 말하기 선생님, 학부모 문의에 답하고 체험을 예약하는 AI 안내 데스크, AI 청구서 초안, 주간 학부모 리포트가 하나의 보드에 모여요.',
    footnote: '직접 학원을 시작하려면 “무료 파일럿 시작”을 누르세요. 빈 학원과 시작 체크리스트가 만들어져요: 반 만들기, 학생 초대, 링크 공유.',
  },
}
