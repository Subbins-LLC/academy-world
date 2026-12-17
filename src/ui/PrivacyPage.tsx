import { useT } from '../lib/i18n'

const EN = {
  title: 'Privacy at Academy World',
  updated: 'Last updated December 2026',
  sections: [
    ['Who we are', 'Academy World is software that English academies use for speaking practice with AI teachers, parent messages and reports. Each academy decides who joins it.'],
    ['AI is always labelled', 'Every teacher and staff member inside Academy World (for example the AI teacher, the front desk and the billing clerk) is an AI, and is labelled as AI in the classroom, in chats and in parent reports. Human teachers at your academy can read lessons and leave notes for the AI teacher.'],
    ['What we keep about a student', "The student's first name and class, lesson transcripts, the AI teacher's short notes (goals, recurring mistakes, interests, the last three lesson summaries), practice minutes, scores, and weekly reports. Parents see only their own children."],
    ['What we never ask for', 'The AI teacher never asks children for personal details. If a child shares one (a phone number, an address, an email, a school name), it is removed before the AI sees it and is not stored in the transcript; the event is noted in the academy owner\'s safety log without the detail itself.'],
    ['Which services process data', 'Lessons, chats and reports are written by AI language models (DeepSeek V4.1 Flash, run by Fireworks AI and OpenScale) and the teacher\'s voice is made by ElevenLabs (Google Cloud Text-to-Speech is the backup). Data is stored in Google Firebase. These services process the text needed for each request; we do not sell data or use it for advertising.'],
    ['Safety', 'Unsafe messages are not sent to the AI and get a kind reply that steers back to the lesson. If a child says something that suggests they may be at risk, the reply asks them to talk to a trusted adult, and the academy owner sees it in the safety log.'],
    ['Export and delete', "The academy owner can download all data about a student, or delete it permanently (memory, lessons, reports, invoices and the student's login), from Setup > Privacy & safety. Parents can ask their academy to do this."],
    ['No real payments or messages', 'In this demo version, invoices are in test mode and the app never sends emails or text messages.'],
  ],
}
const KO = {
  title: '아카데미 월드 개인정보 보호',
  updated: '최종 업데이트: 2026년 12월',
  sections: [
    ['우리는 누구인가요', '아카데미 월드는 영어 학원이 AI 선생님과의 말하기 연습, 학부모 상담, 리포트에 사용하는 소프트웨어입니다. 누가 참여할지는 각 학원이 정합니다.'],
    ['AI는 항상 표시됩니다', '아카데미 월드 안의 선생님과 직원(AI 선생님, 안내 데스크, 수납 담당 등)은 모두 AI이며, 교실과 채팅, 학부모 리포트에서 AI로 표시됩니다. 학원의 실제 선생님은 수업 기록을 보고 AI 선생님에게 메모를 남길 수 있습니다.'],
    ['학생에 대해 저장하는 정보', '학생의 이름과 반, 수업 대화 기록, AI 선생님의 짧은 메모(목표, 자주 하는 실수, 관심사, 최근 세 번의 수업 요약), 연습 시간, 점수, 주간 리포트입니다. 학부모는 자기 자녀의 정보만 볼 수 있습니다.'],
    ['절대 묻지 않는 정보', 'AI 선생님은 아이들에게 개인정보를 묻지 않습니다. 아이가 전화번호, 주소, 이메일, 학교 이름 등을 말하면 AI가 보기 전에 지워지고 대화 기록에도 남지 않으며, 원장님의 안전 기록에는 해당 정보 없이 기록만 남습니다.'],
    ['데이터를 처리하는 서비스', '수업, 채팅, 리포트는 AI 언어 모델(DeepSeek V4.1 Flash, Fireworks AI와 OpenScale에서 실행)이 작성하고, 선생님의 목소리는 ElevenLabs(예비: Google Cloud Text-to-Speech)가 만듭니다. 데이터는 Google Firebase에 저장됩니다. 각 요청에 필요한 텍스트만 처리하며, 데이터를 판매하거나 광고에 사용하지 않습니다.'],
    ['안전', '안전하지 않은 메시지는 AI에게 보내지 않고, 수업으로 돌아가도록 친절하게 답합니다. 아이가 위험할 수 있는 말을 하면 믿을 수 있는 어른과 이야기하라고 안내하고, 원장님이 안전 기록에서 확인할 수 있습니다.'],
    ['내보내기와 삭제', '원장님은 설정 > 개인정보와 안전에서 학생의 모든 데이터를 내려받거나 영구 삭제(메모, 수업, 리포트, 청구서, 학생 로그인)할 수 있습니다. 학부모는 학원에 요청할 수 있습니다.'],
    ['실제 결제와 메시지 없음', '이 데모 버전에서는 청구서가 테스트 모드이며, 이메일이나 문자를 보내지 않습니다.'],
  ],
}

/** /privacy (SPEC Phase 10). */
export function PrivacyPage() {
  const { lang, toggle, t } = useT()
  const c = lang === 'ko' ? KO : EN
  return (
    <div data-testid="privacy-page" className="h-full overflow-y-auto bg-[#fbf9f5] px-6 py-10 text-slate-800">
      <div className="mx-auto max-w-2xl">
        <div className="mb-6 flex items-center justify-between">
          <a data-testid="back-home" href="/" className="flex items-center gap-2 py-1 text-lg font-extrabold tracking-tight text-slate-800"><span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-orange-400 to-orange-600 text-white shadow-md shadow-orange-500/30">🏫</span> Academy World</a>
          <button data-testid="lang-toggle" onClick={toggle} className="rounded-lg bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm ring-1 ring-slate-200 hover:bg-slate-50">{t('language')}</button>
        </div>
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">{c.title}</h1>
        <div className="mb-6 text-sm text-slate-500">{c.updated}</div>
        {c.sections.map(([h, p]) => (
          <section key={h} className="mb-5">
            <h2 className="mb-1 text-lg font-bold">{h}</h2>
            <p className="leading-relaxed text-slate-700">{p}</p>
          </section>
        ))}
      </div>
    </div>
  )
}
