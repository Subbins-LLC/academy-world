import { useT } from '../lib/i18n'
import { PublicFooter, PublicHeader, useDocumentScroll, usePageTitle } from './PublicShell'

const EN = {
  title: 'Privacy at Academy World',
  updated: 'Last updated December 2026',
  sections: [
    ['Who we are', 'Academy World is software that English academies use for speaking practice with AI teachers, parent messages and reports. Each academy decides who joins it.'],
    ['AI is always labelled', 'Every teacher and staff member inside Academy World (for example the AI teacher, the front desk and the billing clerk) is an AI, and is labelled as AI in the classroom, in chats and in parent reports. Human teachers at your academy can read lessons and leave notes for the AI teacher.'],
    ['What we keep about a student', "The student's first name and class, lesson transcripts, the AI teacher's short notes (goals, recurring mistakes, interests, the last three lesson summaries), practice minutes, earned lesson points (10 for a sentence right first time, 4 after a correction — not a percentage), the skill map, streaks and badges, group-class participation counts, invoices in test mode, and weekly reports. A group class has one shared transcript that classmates in that class can read; each student's own private lesson record keeps only their own turns and the AI teacher's replies to them (with other students' names removed). Parents see only their own children."],
    ['What we never ask for', 'The AI teacher never asks children for personal details. If a child shares one (a phone number, an address, an email, a school name), it is removed before the AI sees it and is not stored in the transcript; the event is noted in the academy owner\'s safety log without the detail itself.'],
    ['Which services process data', 'Lessons, chats and reports are written by AI language models (DeepSeek V4.1 Flash, run by Fireworks AI and OpenScale) and the teacher\'s voice is made by ElevenLabs (Google Cloud Text-to-Speech is the backup). Data is stored in Google Firebase. These services process the text needed for each request; we do not sell data or use it for advertising.'],
    ['Safety', 'Messages that match our safety filters (English and Korean) are not sent to the AI: they get a kind reply that steers back to the lesson, and a blocked message is never saved in the transcript or sent on later. If a child says something that suggests they may be at risk, the reply asks them to talk to a trusted adult, and the academy owner sees it in the safety log. Filters are best-effort and can miss unusual wording; a human teacher reviews lessons and flagged moments.'],
    ['Export and delete', "The academy owner can download all data about a student, or delete it permanently (profile, memory, lessons, reports, skills, streaks, invoices, safety-log entries, the student's own turns in shared group classes, and the student's login), from Setup > Privacy & safety. Shared group records keep only the other students' own content. If a login cannot be removed, the owner sees a warning instead of a success message. Parents can ask their academy to do this."],
    ['Closing an academy', 'The owner can close the academy from Setup > Privacy & safety. That permanently deletes every student, lesson, report, memory, invoice, log, group class (including its shared transcript) and contact request tied to the academy, and every login, straight away. If any login cannot be removed, the owner is told and the login profile is deleted so it cannot enter the academy. We keep data only while the academy uses Academy World.'],
    ['Contact requests', 'The contact form on this site stores the email address, message, optional name and academy, and language you send, together with your sign-in id and academy if you are signed in, so Subbins LLC can reply. Nothing is emailed automatically. Contact requests tied to an academy are deleted when the academy closes; you can ask us to delete one at any time.'],
    ['Where data is stored', 'Data is stored and processed by Google Cloud in the United States (us-central1). AI requests are processed by the providers above, also outside your country. By using Academy World, the academy agrees to this transfer and tells its families about it.'],
    ['Children', 'Academy World is used by children through their academy. The academy collects any consent its local law requires from parents or guardians (for example, in Korea a legal guardian for children under 14, and in the United States a parent for children under 13) before creating a child\'s login. Children never pay and never enter card details; an academy owner (18 or older) is the only person who can subscribe.'],
    ['Parents and guardians', 'A parent or guardian can ask their academy, or write to us at info@subbins.com, to see what is kept about their child, correct it, withdraw consent or delete it. Export and delete in the academy\'s Setup → Privacy & safety removes the child\'s profile, memory, lessons, reports, skills, streaks, invoices, safety records, group-class turns and login.'],
    ['What we never do with it', 'We do not sell personal data, do not show advertising, do not build profiles for advertising, and do not use children\'s data to train AI models. Data is used only to run lessons, reports, the front desk and billing for the academy.'],
    ['How long it is kept', 'Student records stay while the academy uses Academy World and are deleted when the owner deletes the student or closes the academy. The shared demo academy is rebuilt every night. Sign-in, security and abuse-prevention records are kept only as long as needed to protect the service.'],
    ['Security checks', 'Sign-in and every AI request are protected by Google reCAPTCHA Enterprise (App Check), which checks that requests come from a real browser on our site.'],
    ['Payments and messages', 'Academy World never sees or stores card details. If an academy owner subscribes, the payment happens on the checkout page of Stripe, our payment processor, which handles the card under its own privacy policy; we receive the academy id, the email used and the subscription status. Tuition invoices to parents are drafts in test mode, and the app never sends emails or text messages.'],
  ],
}
const KO = {
  title: '아카데미 월드 개인정보 보호',
  updated: '최종 업데이트: 2026년 12월',
  sections: [
    ['우리는 누구인가요', '아카데미 월드는 영어 학원이 AI 선생님과의 말하기 연습, 학부모 상담, 리포트에 사용하는 소프트웨어입니다. 누가 참여할지는 각 학원이 정합니다.'],
    ['AI는 항상 표시됩니다', '아카데미 월드 안의 선생님과 직원(AI 선생님, 안내 데스크, 수납 담당 등)은 모두 AI이며, 교실과 채팅, 학부모 리포트에서 AI로 표시됩니다. 학원의 실제 선생님은 수업 기록을 보고 AI 선생님에게 메모를 남길 수 있습니다.'],
    ['학생에 대해 저장하는 정보', '학생의 이름과 반, 수업 대화 기록, AI 선생님의 짧은 메모(목표, 자주 하는 실수, 관심사, 최근 세 번의 수업 요약), 연습 시간, 수업 포인트(한 번에 맞힌 문장 10점, 고친 문장 4점 — 백분율이 아님), 스킬 맵, 연속 기록과 배지, 그룹 수업 참여 횟수, 테스트 모드 청구서, 주간 리포트입니다. 그룹 수업은 같은 반 친구들이 읽을 수 있는 공용 대화 기록이 하나 있고, 학생 개인의 수업 기록에는 자기 차례와 선생님의 답변만(다른 학생 이름은 지워서) 저장됩니다. 학부모는 자기 자녀의 정보만 볼 수 있습니다.'],
    ['절대 묻지 않는 정보', 'AI 선생님은 아이들에게 개인정보를 묻지 않습니다. 아이가 전화번호, 주소, 이메일, 학교 이름 등을 말하면 AI가 보기 전에 지워지고 대화 기록에도 남지 않으며, 원장님의 안전 기록에는 해당 정보 없이 기록만 남습니다.'],
    ['데이터를 처리하는 서비스', '수업, 채팅, 리포트는 AI 언어 모델(DeepSeek V4.1 Flash, Fireworks AI와 OpenScale에서 실행)이 작성하고, 선생님의 목소리는 ElevenLabs(예비: Google Cloud Text-to-Speech)가 만듭니다. 데이터는 Google Firebase에 저장됩니다. 각 요청에 필요한 텍스트만 처리하며, 데이터를 판매하거나 광고에 사용하지 않습니다.'],
    ['안전', '안전 필터(영어·한국어)에 걸린 메시지는 AI에게 보내지 않고 수업으로 돌아가도록 친절하게 답하며, 차단된 메시지는 대화 기록에 저장되지 않고 이후에도 전달되지 않습니다. 아이가 위험할 수 있는 말을 하면 믿을 수 있는 어른과 이야기하라고 안내하고, 원장님이 안전 기록에서 확인할 수 있습니다. 필터는 최선의 노력이며 표현에 따라 놓칠 수 있고, 실제 선생님이 수업과 표시된 순간을 확인합니다.'],
    ['내보내기와 삭제', '원장님은 설정 > 개인정보와 안전에서 학생의 모든 데이터를 내려받거나 영구 삭제(프로필, 메모, 수업, 리포트, 스킬, 연속 기록, 청구서, 안전 기록, 공용 그룹 수업에 남긴 본인 차례, 학생 로그인)할 수 있습니다. 공용 그룹 기록에는 다른 학생들의 내용만 남습니다. 로그인을 지우지 못하면 성공 메시지 대신 경고가 표시됩니다. 학부모는 학원에 요청할 수 있습니다.'],
    ['학원 계정 닫기', '원장님은 설정 > 개인정보와 안전에서 학원 계정을 닫을 수 있습니다. 그러면 모든 학생, 수업, 리포트, 메모, 청구서, 기록, 그룹 수업(공용 대화 기록 포함), 학원에 연결된 문의 요청과 모든 로그인이 즉시 영구 삭제됩니다. 일부 로그인을 지우지 못하면 원장님에게 알리고, 학원에 로그인할 수 없도록 프로필을 삭제합니다. 데이터는 학원이 아카데미 월드를 사용하는 동안에만 보관합니다.'],
    ['문의 요청', '이 사이트의 문의 양식은 답장을 위해 보내신 이메일 주소, 메시지, 이름·학원(선택), 언어와 로그인한 경우 로그인 ID와 학원을 저장합니다. 자동으로 이메일을 보내지는 않습니다. 학원에 연결된 문의 요청은 학원을 닫으면 삭제되며, 언제든 삭제를 요청할 수 있습니다.'],
    ['데이터 저장 위치', '데이터는 미국(us-central1)의 Google Cloud에 저장되고 처리됩니다. AI 요청도 위의 서비스가 국외에서 처리합니다. 학원은 아카데미 월드를 사용함으로써 이 국외 이전에 동의하고 학부모에게 이를 알립니다.'],
    ['아동', '아이들은 학원을 통해 아카데미 월드를 사용합니다. 학원은 아이의 로그인을 만들기 전에 법이 요구하는 보호자 동의(한국에서는 만 14세 미만 아동의 법정대리인 동의, 미국에서는 만 13세 미만 아동의 부모 동의)를 받습니다. 아이는 결제하지 않고 카드 정보를 입력하지 않으며, 구독은 성인인 원장님만 할 수 있습니다.'],
    ['학부모와 보호자', '부모나 보호자는 학원에 요청하거나 info@subbins.com으로 연락해 아이에 대해 저장된 정보를 확인·정정하거나 동의를 철회·삭제할 수 있습니다. 학원의 설정 → 개인정보와 안전에서 내보내기·삭제를 하면 아이의 프로필, 메모, 수업, 리포트, 스킬, 연속 기록, 청구서, 안전 기록, 그룹 수업 차례, 로그인이 삭제됩니다.'],
    ['하지 않는 일', '개인정보를 판매하지 않고, 광고를 보여 주지 않으며, 광고용 프로필을 만들지 않고, 아이의 데이터를 AI 모델 학습에 쓰지 않습니다. 데이터는 학원의 수업, 리포트, 안내 데스크, 청구를 위해서만 사용됩니다.'],
    ['보관 기간', '학생 기록은 학원이 아카데미 월드를 쓰는 동안 보관되고, 원장님이 학생을 삭제하거나 학원을 닫으면 삭제됩니다. 공유 데모 학원은 매일 밤 새로 만들어집니다. 로그인·보안·남용 방지 기록은 서비스를 보호하는 데 필요한 기간만 보관합니다.'],
    ['보안 확인', '로그인과 모든 AI 요청은 실제 브라우저에서 우리 사이트로 온 요청인지 확인하는 Google reCAPTCHA Enterprise(App Check)로 보호됩니다.'],
    ['결제와 메시지', '아카데미 월드는 카드 정보를 보거나 저장하지 않습니다. 원장님이 구독하면 결제는 결제 대행사인 Stripe의 결제 화면에서 이루어지며, 카드 정보는 Stripe가 자체 개인정보처리방침에 따라 처리합니다. 저희는 학원 ID, 사용한 이메일, 구독 상태만 받습니다. 학부모 수강료 청구서는 테스트 모드 초안이며, 앱은 이메일이나 문자를 보내지 않습니다.'],
  ],
}

/** /privacy (SPEC Phase 10). */
export function PrivacyPage() {
  return <LegalPage testId="privacy-page" en={EN} ko={KO} titles={['Privacy · Academy World', '개인정보 보호 · 아카데미 월드']} />
}

type Legal = { title: string; updated: string; sections: string[][] }

/** One plain-language legal page (privacy, terms), in English and Korean. */
export function LegalPage({ testId, en, ko, titles }: { testId: string; en: Legal; ko: Legal; titles: [string, string] }) {
  useDocumentScroll('#fbf9f5')
  usePageTitle(titles[0], titles[1])
  const { lang } = useT()
  const c = lang === 'ko' ? ko : en
  return (
    <div data-testid={testId} className="min-h-full bg-[#fbf9f5] text-slate-800 antialiased">
      <PublicHeader />
      <div className="mx-auto max-w-2xl px-5 pb-16 pt-8 sm:px-6 md:pt-12">
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">{c.title}</h1>
        <div className="mb-6 text-sm text-slate-500">{c.updated}</div>
        {c.sections.map(([h, p]) => (
          <section key={h} className="mb-5">
            <h2 className="mb-1 text-lg font-bold">{h}</h2>
            <p className="leading-relaxed text-slate-700">{p}</p>
          </section>
        ))}
      </div>
      <PublicFooter />
    </div>
  )
}
