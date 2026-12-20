import { LegalPage } from './PrivacyPage'

// Plain-language pilot terms. Subbins LLC should have these reviewed before charging anyone.
const EN = {
  title: 'Terms of use',
  updated: 'Last updated December 2026 · Free pilot',
  sections: [
    ['Who we are', 'Academy World is made by Subbins LLC. These terms are between Subbins LLC and the academy that creates an Academy World account. Teachers, students and parents use Academy World through their academy.'],
    ['The free pilot', 'The free pilot lasts 30 days from sign-up, and no credit card is needed. Before the pilot ends we will tell the academy owner the date and the price (currently $20 or ₩25,000 per student each month). Nothing is charged unless the owner chooses to continue by subscribing on Stripe’s checkout page (Stripe, our payment processor, handles the card). The subscription is billed monthly per enrolled student; the owner sets the number of students and can cancel any month through the contact page.'],
    ['Cancelling', 'An academy can stop at any time, with no setup fee and no contract. Closing the academy in Setup > Privacy & safety deletes all of its data immediately.'],
    ['AI teachers and staff', 'Lessons, reports, front-desk answers and invoice drafts are written by AI. AI can make mistakes. Every AI character is labelled as AI. Academy World adds daily speaking practice; it does not replace your teachers, and your staff can review lessons and reports in the teacher’s room.'],
    ['Your academy’s responsibilities', 'The owner must be 18 or older, decides who joins, keeps login links and QR cards safe, and gets the consent its local law requires from parents or guardians before creating a child’s login (in Korea a legal guardian for children under 14; in the United States a parent for children under 13). Use only names and details the academy is allowed to share. Children never pay; only the owner subscribes.'],
    ['Fair use', 'Each academy has a monthly AI allowance of $5 per student, pooled across the academy (at least $25). During the free pilot a hard ceiling of $150 a month per academy also applies and the owner cannot raise it. If the allowance is used up, lessons pause until the next month or until the owner raises it (within the ceiling) in Setup > Privacy & safety.'],
    ['What is not allowed', 'Using Academy World to harm or harass anyone, sharing other people’s personal details, trying to get around its safety filters, or trying to access another academy’s data.'],
    ['Your data', 'The academy’s data belongs to the academy. We use it only to run Academy World for that academy; we do not sell it or use it for advertising. Messages sent through the contact form are used only to reply. See the privacy page for details.'],
    ['During the pilot', 'Academy World is provided as it is, and we work to keep it running but do not promise any uptime. To the extent the law allows, Subbins LLC is not liable for indirect losses, and its total liability is limited to the amount the academy has paid in the last 12 months.'],
    ['Changes', 'If these terms change, the academy owner will see the new version before it applies.'],
  ],
}

const KO = {
  title: '이용약관',
  updated: '최종 업데이트: 2026년 12월 · 무료 파일럿',
  sections: [
    ['우리는 누구인가요', '아카데미 월드는 Subbins LLC가 만듭니다. 이 약관은 Subbins LLC와 아카데미 월드 계정을 만든 학원 사이의 약관입니다. 선생님, 학생, 학부모는 학원을 통해 아카데미 월드를 사용합니다.'],
    ['무료 파일럿', '무료 파일럿은 가입일부터 30일이며 카드 등록이 필요 없습니다. 파일럿이 끝나기 전에 종료일과 요금(현재 학생 1명당 월 ₩25,000 또는 $20)을 원장님께 알려 드립니다. 원장님이 Stripe 결제 화면에서 구독하기로 하지 않으면 어떤 요금도 청구되지 않습니다(카드 정보는 결제 대행사인 Stripe가 처리합니다). 구독료는 재원생 수에 따라 매월 청구되며, 원장님이 학생 수를 정하고 문의하기 페이지를 통해 언제든 해지할 수 있습니다.'],
    ['해지', '학원은 언제든 사용을 멈출 수 있고, 시작 비용이나 약정이 없습니다. 설정 > 개인정보와 안전에서 학원 계정을 닫으면 모든 데이터가 즉시 삭제됩니다.'],
    ['AI 선생님과 직원', '수업, 리포트, 안내 데스크 답변, 청구서 초안은 AI가 작성합니다. AI는 실수할 수 있습니다. 모든 AI 캐릭터는 AI로 표시됩니다. 아카데미 월드는 매일의 말하기 연습을 더해 줄 뿐 선생님을 대신하지 않으며, 학원 선생님은 선생님 방에서 수업과 리포트를 확인할 수 있습니다.'],
    ['학원의 책임', '원장님은 만 18세 이상이어야 하며, 누가 참여할지 정하고, 로그인 링크와 QR 카드를 안전하게 관리하고, 아이의 로그인을 만들기 전에 법이 요구하는 보호자 동의(한국은 만 14세 미만 법정대리인, 미국은 만 13세 미만 부모)를 받습니다. 학원이 공유할 수 있는 이름과 정보만 사용해 주세요. 아이는 결제하지 않으며 구독은 원장님만 합니다.'],
    ['공정 사용', '학원마다 학생 1명당 월 $5의 AI 사용 한도가 있으며, 학원 전체에서 함께 씁니다(최소 $25). 무료 파일럿 기간에는 학원당 월 $150의 상한도 있어 원장님이 올릴 수 없습니다. 한도를 다 쓰면 다음 달이나 원장님이 (상한 안에서) 설정 > 개인정보와 안전에서 한도를 늘릴 때까지 수업이 멈춥니다.'],
    ['허용되지 않는 사용', '다른 사람을 해치거나 괴롭히는 데 사용하기, 다른 사람의 개인정보 공유하기, 안전 필터를 피하려고 하기, 다른 학원의 데이터에 접근하려고 하기.'],
    ['학원의 데이터', '학원의 데이터는 학원의 것입니다. 해당 학원을 위해 아카데미 월드를 운영하는 데에만 사용하며, 판매하거나 광고에 사용하지 않습니다. 문의 양식으로 보낸 메시지는 답장 용도로만 사용합니다. 자세한 내용은 개인정보 보호 페이지를 확인하세요.'],
    ['파일럿 기간', '아카데미 월드는 현재 상태 그대로 제공되며, 안정적으로 운영하려고 노력하지만 가동 시간을 보장하지는 않습니다. 법이 허용하는 범위에서 Subbins LLC는 간접 손해에 책임지지 않으며, 총 책임은 학원이 최근 12개월 동안 지불한 금액으로 제한됩니다.'],
    ['변경', '약관이 바뀌면 적용되기 전에 원장님이 새 버전을 볼 수 있습니다.'],
  ],
}

/** /terms: plain-language pilot terms, English and Korean. */
export function TermsPage() {
  return <LegalPage testId="terms-page" en={EN} ko={KO} titles={['Pilot terms · Academy World', '파일럿 약관 · 아카데미 월드']} />
}
