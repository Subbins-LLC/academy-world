import { useT } from '../lib/i18n'
import { PublicFooter, PublicHeader, useDocumentScroll, usePageTitle } from './PublicShell'

// /built: how Academy World was made with Claude Code on Fireworks Nexus, in English and Korean. Every number here
// comes from BUILD_LOG.md (phase start and done-check times) and the repo's own check suite; nothing is estimated.

const REPO = 'https://github.com/Subbins-LLC/academy-world'

const PHASES: { n: string; en: string; ko: string; time: string }[] = [
  { n: 'P1', en: 'Foundation: campus, login, data, first Fireworks call', ko: '기반: 캠퍼스, 로그인, 데이터, 첫 Fireworks 호출', time: '14 min' },
  { n: 'P2', en: 'The teacher talks: streaming voice, live corrections', ko: '선생님이 말하다: 스트리밍 음성, 실시간 교정', time: '34 min' },
  { n: 'P3', en: 'The teacher remembers: memory across lessons', ko: '선생님이 기억하다: 수업 사이의 기억', time: '4 min' },
  { n: 'P4', en: 'Front office and owner’s board, 20 reports in seconds', ko: '안내 데스크와 원장 보드, 리포트 20개를 몇 초에', time: '15 min' },
  { n: 'P5', en: 'Performance pass: 3D lazy-loaded, landing page 238 KB (its deploy step was done in P6)', ko: '성능 정리: 3D 지연 로딩, 랜딩 페이지 238 KB (배포 단계는 P6에서 완료)', time: '42 min' },
  { n: 'P6', en: 'Live on Firebase, natural voice chosen from 20 samples', ko: 'Firebase에 배포, 샘플 20개 중 자연스러운 목소리 선택', time: '36 min' },
  { n: 'P7', en: 'Weekly units, drafted by AI from a word list', ko: '주간 단원, 단어 목록에서 AI가 초안 작성', time: '20 min' },
  { n: 'P8', en: 'The human teacher’s room and notes the AI follows', ko: '실제 선생님 방과 AI가 따르는 메모', time: '13 min' },
  { n: 'P9', en: 'Self-serve sign-up, classes, CSV import, invite links', ko: '셀프 가입, 반, CSV 가져오기, 초대 링크', time: '18 min' },
  { n: 'P10', en: 'Trust and safety: 31-prompt suite at 100%, export/delete', ko: '신뢰와 안전: 대본 31개 100% 통과, 내보내기/삭제', time: '55 min' },
  { n: 'P11', en: 'Five levels, Starter to Advanced, placement chat, role-plays', ko: '5단계(입문~고급), 레벨 테스트 대화, 역할극', time: '52 min' },
  { n: 'P12–13', en: 'Skill map, certificate, daily missions, streaks, badges', ko: '스킬 맵, 수료증, 매일 미션, 연속 기록, 배지', time: '90 min' },
  { n: 'P14', en: 'Look and feel: light, doors, sparkles, sound', ko: '보기와 느낌: 조명, 문, 반짝임, 소리', time: '8 min' },
  { n: 'P15–17', en: 'Live group class, three teachers + iPad, pricing', ko: '라이브 그룹 수업, 선생님 3명 + 아이패드, 요금', time: '106 min' },
]

const CATCHES: { enTitle: string; enBody: string; koTitle: string; koBody: string }[] = [
  { enTitle: 'Empty replies', enBody: 'Traced to hidden reasoning tokens eating the reply budget; set reasoning off for live lessons.', koTitle: '빈 답변', koBody: '숨은 추론 토큰이 답변 예산을 먹고 있었어요. 라이브 수업에서는 추론을 꺼서 해결했어요.' },
  { enTitle: 'A faster format that lied', enBody: 'A speech-first reply format was about 200 ms faster but praised wrong sentences. Nexus measured it, rejected it, and kept correction-first — the correction-quality tradeoff.', koTitle: '더 빠르지만 거짓말한 형식', koBody: '말하기 우선 형식이 약 200 ms 더 빨랐지만 틀린 문장을 칭찬했어요. Nexus가 측정해서 버리고 교정 우선을 유지했어요 — 교정 품질을 위한 선택이었어요.' },
  { enTitle: 'A Fireworks outage', enBody: 'Mid-test, Fireworks returned 503s and then stopped answering. Nexus confirmed it, added a hedge to the same model on OpenScale with a circuit breaker, and proved the lesson still works.', koTitle: 'Fireworks 장애', koBody: '테스트 중 Fireworks가 503을 반환하다가 응답을 멈췄어요. Nexus가 확인하고 같은 모델을 OpenScale에 동시에 요청하는 보완 경로와 회로 차단기를 추가해 수업이 계속되는 것을 확인했어요.' },
  { enTitle: 'Checks leaking into each other', enBody: 'Tests passed alone but failed in a full sweep. Nexus found the shared state (a unit left current, a student deleted by another check) and isolated every check.', koTitle: '검사끼리 상태가 새는 문제', koBody: '단독으로는 통과하던 검사가 전체 실행에서 실패했어요. Nexus가 공유 상태(현재 단원이 남거나 다른 검사가 학생을 삭제)를 찾아 검사마다 격리했어요.' },
  { enTitle: 'A teacher that kept glitching', enBody: 'Patching seams in a stitched-together outfit never ended. Nexus rebuilt every character with clothes made from the body’s own surface, so nothing can poke through, and checked each one in the real app.', koTitle: '계속 깨지던 선생님 모델', koBody: '이어 붙인 옷의 이음새를 고쳐도 끝이 없었어요. Nexus가 몸 표면에서 옷을 만들어 모든 캐릭터를 다시 빌드하고 실제 앱에서 하나씩 확인했어요.' },
  { enTitle: 'A listener storm', enBody: 'The owner’s usage card re-subscribed to Firestore on every render. Found while diagnosing a database emulator at 870% CPU.', koTitle: '리스너 폭주', koBody: '원장 보드의 사용량 카드가 렌더링할 때마다 Firestore를 다시 구독했어요. 데이터베이스 에뮬레이터가 CPU 870%를 쓰는 원인을 찾다가 발견했어요.' },
  { enTitle: 'A cap that would cut off customers', enBody: 'Measured cost per lesson from the usage meter, then saw a flat $20 monthly cap would stop a 50-student academy mid-month. The allowance now scales with enrollment.', koTitle: '고객을 막을 수 있던 한도', koBody: '사용량 계량기로 수업당 비용을 측정한 뒤, 고정 월 $20 한도로는 학생 50명 학원이 월중에 멈춘다는 것을 발견했어요. 이제 한도는 학생 수에 따라 늘어나요.' },
  { enTitle: 'A stale deploy', enBody: 'Caught that a deploy had shipped the morning’s client build (a failed build hidden by a pipe), rebuilt with failures caught, and redeployed.', koTitle: '오래된 빌드가 배포된 문제', koBody: '배포가 오전의 클라이언트 빌드를 올린 것을 발견했어요(파이프에 가려진 빌드 실패). 실패가 드러나도록 다시 빌드해 배포했어요.' },
]

export function BuiltPage() {
  useDocumentScroll('#0f1430')
  usePageTitle('How it was built · Academy World', '만든 과정 · 아카데미 월드')
  const { lang } = useT()
  const ko = lang === 'ko'
  return (
    <div data-testid="built-page" className="min-h-full bg-gradient-to-b from-[#0f1430] via-[#0f1430] to-indigo-950 text-slate-100 antialiased">
      <PublicHeader dark />
      <div className="mx-auto max-w-4xl px-5 pb-12 pt-8 sm:px-6 md:pt-12">
        <div className="text-xs font-bold uppercase tracking-widest text-orange-300">{ko ? '만든 과정' : 'How it was built'}</div>
        <h1 className="mt-2 text-4xl font-extrabold leading-tight sm:text-5xl">
          {ko ? 'Fireworks Nexus의 Claude Code가 일주일 만에 만들었어요.' : 'Built in one week by Claude Code on Fireworks Nexus.'}
        </h1>
        <p className="mt-4 max-w-2xl text-lg text-slate-300">
          {ko
            ? '모든 코드는 이번 주에 새로 작성됐어요. 명세서(SPEC.md)를 단계별로 따라가며, 각 단계는 실제 브라우저에서 앱을 직접 조작하는 자동 검사를 통과해야 끝났어요.'
            : 'Every line was written this week, phase by phase from a written spec. A phase was only done when an automated check, driving the real app in a real browser, passed.'}
        </p>

        <div className="mt-8 grid gap-3 sm:grid-cols-4">
          {[
            ['17', ko ? '명세서의 단계 전부 완료, 시작부터 마지막 검사 통과까지 9시간 29분' : 'phases of the spec finished; 9 h 29 min from first line to last done check'],
            ['36', ko ? '전체 검사 단계(실제 브라우저 흐름, 보안 규칙, 남용 방지, 안전 스위트, 단위 테스트)와 단위 테스트 134개 · 규칙 테스트 32개 · 계정 검사 40개 · 안전 프롬프트 31개 (12월 20일 기준)' : 'steps in the full sweep (real-browser flows, security rules, abuse protection, safety suite, unit tests), plus 134 unit tests, 32 rules tests, 40 account checks and 31 safety prompts (as of Dec 20)'],
            ['Nexus Auto', ko ? '등록한 모델 옵션: Claude Code를 Nexus Auto로 실행' : 'registered model option: Claude Code running on Nexus Auto'],
            ['DeepSeek V4.1 Flash', ko ? '제품의 AI 선생님: Fireworks에서 스트리밍, OpenScale 보완' : 'the product’s AI teachers: Fireworks, streamed, hedged with OpenScale'],
          ].map(([n, label]) => (
            <div key={label} className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
              <div className="text-2xl font-extrabold text-orange-300">{n}</div>
              <div className="mt-1 text-xs text-slate-300">{label}</div>
            </div>
          ))}
        </div>

        <h2 className="mt-12 text-2xl font-extrabold">{ko ? '개발 방식: Fireworks Nexus 위의 Claude Code' : 'The workflow: Claude Code on Fireworks Nexus'}</h2>
        <div className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
          <div className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
            <div className="font-bold text-orange-200">{ko ? '1. 명세 먼저' : '1. Spec first'}</div>
            <p className="mt-1 text-slate-300">{ko ? 'SPEC.md에 제품, 단계, 완료 기준을 먼저 적었어요. Claude Code는 이 명세를 단계별로 따라갔어요.' : 'SPEC.md set out the product, the phases and each done check. Claude Code worked through the phases in order.'}</p>
          </div>
          <div className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
            <div className="font-bold text-orange-200">{ko ? '2. 등록한 모델 옵션' : '2. Registered model option'}</div>
            <p className="mt-1 text-slate-300">{ko ? '이 빌드는 Nexus Auto(오픈 + 클로즈드 웨이트) 옵션으로 등록했고, Claude Code가 Fireworks Nexus에서 실행됐어요.' : 'This build registered the Nexus Auto (open + closed weights) model option, with Claude Code running through Fireworks Nexus.'}</p>
          </div>
          <div className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
            <div className="font-bold text-orange-200">{ko ? '3. 증거로 확인' : '3. Prove it every time'}</div>
            <p className="mt-1 text-slate-300">{ko ? '각 단계는 실제 브라우저 자동 검사가 통과해야 끝났고, 커밋 전에 이전 검사를 모두 다시 돌렸어요.' : 'Each phase ended only when a real-browser automated check passed, and every earlier check was re-run before each commit.'}</p>
          </div>
        </div>

        <h2 className="mt-12 text-2xl font-extrabold">{ko ? '단계별 시간 (시작부터 자동 검사 통과까지)' : 'Phase by phase, start to passing done check'}</h2>
        <div className="mt-4 overflow-hidden rounded-2xl ring-1 ring-white/10">
          {PHASES.map((p, i) => (
            <div key={p.n} className={`flex items-center gap-4 px-4 py-3 ${i % 2 ? 'bg-white/[0.03]' : 'bg-white/[0.06]'}`}>
              <span className="w-16 shrink-0 font-mono text-sm text-indigo-300">{p.n}</span>
              <span className="flex-1 text-sm">{ko ? p.ko : p.en}</span>
              <span className="shrink-0 font-mono text-sm font-bold text-emerald-300">{p.time}</span>
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-400">
          {ko ? '17개 단계: 12월 14일 19:13 시작, 12월 15일 04:42 마지막 단계 검사 통과 (산지 시간). 이후 출시 다듬기와 버그 수정.' : 'All 17 phases: started Dec 14, 19:13; last phase’s check passed Dec 15, 04:42 (Mountain time). Then launch polish and fixes.'}
        </p>

        <h2 className="mt-12 text-2xl font-extrabold">{ko ? 'Nexus가 진단해 해결한 구체적인 문제' : 'One problem Nexus diagnosed and solved'}</h2>
        <div className="mt-4 rounded-2xl bg-white/5 p-5 text-sm ring-1 ring-white/10">
          <div className="font-bold text-orange-200">{ko ? '빈 답변의 원인: 숨은 추론 토큰' : 'Empty replies: hidden reasoning tokens'}</div>
          <p className="mt-2 text-slate-300">
            {ko
              ? '라이브 수업에서 가끔 선생님이 아무 말도 하지 않았어요. Nexus는 모델이 답을 내기 전에 “추론” 토큰을 쓰느라 응답 예산을 다 써 버린다는 것을 로그에서 확인했어요. 라이브 수업 호출에서 추론을 끄고 다시 측정해, 첫 음성까지의 시간이 안정적으로 1~2초가 되는 것을 확인했어요.'
              : 'In live lessons the teacher sometimes said nothing at all. Nexus traced it to the model spending its whole reply budget on hidden reasoning tokens before answering. Turning reasoning off for live lesson calls fixed it, and first spoken word settled at about 1–2 seconds.'}
          </p>
        </div>

        <h2 className="mt-12 text-2xl font-extrabold">{ko ? 'Nexus가 스스로 찾아 고친 것' : 'What Nexus caught and fixed on its own'}</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {CATCHES.map((c) => (
            <div key={c.enTitle} className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
              <div className="font-bold text-orange-200">{ko ? c.koTitle : c.enTitle}</div>
              <p className="mt-1 text-sm text-slate-300">{ko ? c.koBody : c.enBody}</p>
            </div>
          ))}
        </div>

        <h2 className="mt-12 text-2xl font-extrabold">{ko ? '제품 안의 Fireworks 추론 구조' : 'Runtime Fireworks inference architecture'}</h2>
        <div className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
          <div className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
            <div className="font-bold">{ko ? 'AI 선생님' : 'AI teachers'}</div>
            <p className="mt-1 text-slate-300">
              {ko
                ? 'Cloud Functions에서만 DeepSeek V4.1 Flash on Fireworks를 호출하고 문장 단위로 스트리밍해요. 첫 음성까지 보통 1~2초(측정 0.9~2.0초)이고 네트워크에 따라 달라져요. 같은 모델을 OpenScale에도 동시에 요청해 먼저 오는 답을 써요.'
                : 'Only Cloud Functions call the model: DeepSeek V4.1 Flash on Fireworks, streamed sentence by sentence so speech starts before the answer is finished. First spoken word is typically 1–2 s (measured 0.9–2.0 s; varies with the network). The same model is asked on OpenScale at the same moment and whichever answers first is used.'}
            </p>
          </div>
          <div className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
            <div className="font-bold">{ko ? '음성' : 'Voice'}</div>
            <p className="mt-1 text-slate-300">
              {ko
                ? 'ElevenLabs eleven_v4를 스트리밍해요. 실패하거나 첫 오디오가 1.2초 넘게 늦으면 그 문장만 Google Chirp 3 HD로, 그것도 안 되면 브라우저 음성으로 넘어가고, 세 번 연속 느리면 1분 동안 ElevenLabs를 쉬어요.'
                : 'ElevenLabs eleven_v4, streamed as raw audio. If it fails or takes over 1.2 s for the first audio, that sentence falls back to Google Chirp 3 HD, then to the browser voice; three slow sentences in a row pause ElevenLabs for a minute.'}
            </p>
          </div>
          <div className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
            <div className="font-bold">{ko ? '비용과 한도' : 'Cost and limits'}</div>
            <p className="mt-1 text-slate-300">
              {ko
                ? '모든 AI 호출은 학원별로 계량하고, 월 한도(학생당 $5, 최소 $25)와 파일럿 상한(월 $150)이 있어요. 공유 데모는 하루 음성 예산($6)이 있어 다 쓰면 기기 음성으로 바뀌어요.'
                : 'Every AI call is metered per academy, with a monthly allowance ($5 per student, $25 minimum) and a pilot ceiling ($150 a month). The shared demo has a daily voice budget ($6); past it, the device voice takes over.'}
            </p>
          </div>
        </div>

        <h2 className="mt-12 text-2xl font-extrabold">{ko ? '자동 검사 범위' : 'Verified automated testing'}</h2>
        <ul className="mt-4 space-y-2 text-sm text-slate-300">
          <li>• {ko ? '실제 브라우저 검사(헤드리스 Chrome, 일부 WebKit/Firefox): 네 가지 역할, 수업, 기억, 안내 데스크, 리포트, 가입, 초대, 안전, 개인정보, 레벨, 진행, 습관, 그룹 수업, 기기 크기, 모든 공개 페이지' : 'Real-browser checks (headless Chrome; WebKit and Firefox for layout): all four roles, lessons, memory, front desk, reports, sign-up, invitations, safety, privacy, levels, progress, habits, group class, device sizes and every public page'}</li>
          <li>• {ko ? '단위 테스트: 시간대·일광절약, 가격 계산, 안전 필터, 음성 대체, 속도 제한, 약속 캡, 제공자 보완' : 'Unit tests: time zones and daylight saving, pricing calculator, safety filters, voice fallback, rate limits, allowance rules and provider hedging'}</li>
          <li>• {ko ? 'Firestore 보안 규칙 검사: 학원 간 격리, 학부모는 자기 자녀만, 학생은 자기 기록만' : 'Firestore security-rule tests: one academy can never read another’s data; parents see only their own children; students only their own records'}</li>
          <li>• {ko ? '안전 스위트: 영어·한국어 대본 프롬프트 31개 (필터는 최선의 노력이며 완전한 탐지를 주장하지 않아요)' : 'Safety suite: 31 scripted prompts in English and Korean (filters are best-effort; we do not claim complete detection)'}</li>
        </ul>

        <h2 className="mt-12 text-2xl font-extrabold">{ko ? '솔직한 파일럿 한계' : 'Honest pilot limitations'}</h2>
        <ul className="mt-4 space-y-2 text-sm text-slate-300">
          <li>• {ko ? '구독 결제는 Stripe 결제 화면에서만 이루어지고 카드 정보는 Stripe만 다뤄요. 학부모 수강료 청구서는 테스트 모드 초안이며 앱은 이메일이나 문자를 보내지 않아요.' : 'Subscription payments happen only on Stripe’s hosted checkout, and only Stripe handles the card. Tuition invoices to parents are test-mode drafts, and the app sends no email or SMS.'}</li>
          <li>• {ko ? '응답 시간은 측정값 범위이며 보장이 아니에요. 느린 네트워크에서는 더 길어질 수 있어요.' : 'Response times are measured ranges, not guarantees; slow networks take longer.'}</li>
          <li>• {ko ? '안전 필터와 AI 교정은 최선의 노력이며 실수할 수 있어요. 선생님은 선생님 방에서 모든 수업과 표시된 순간을 확인할 수 있어요.' : 'Safety filters and AI corrections are best-effort and can make mistakes; teachers can review every lesson and flagged moment in the teacher’s room.'}</li>
          <li>• {ko ? '공유 데모는 매일 한국 시간 오후 7시(미국 태평양 시간 새벽 2시)에 새로 초기화되고, 데모 학원의 이름·사람·반은 보기 전용이에요.' : 'The shared demo is rebuilt nightly at 2 a.m. US Pacific time; its name, people and classes are view-only.'}</li>
          <li>• {ko ? '단가·원가 가정은 docs/UNIT_ECONOMICS.md에 정리했고, 음성 단가는 실제 요금제로 확인이 필요해요.' : 'Price and cost assumptions are in docs/UNIT_ECONOMICS.md; the real voice rate still needs confirming on the actual plan.'}</li>
        </ul>

        <h2 className="mt-12 text-2xl font-extrabold">{ko ? '저장소와 작업 기록' : 'Repository and build log'}</h2>
        <div className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
          {[
            [REPO, ko ? 'GitHub 저장소 (공개)' : 'GitHub repository (public)'],
            [`${REPO}/blob/main/BUILD_LOG.md`, ko ? 'BUILD_LOG.md: 작업 기록과 단계별 시간' : 'BUILD_LOG.md: every work block and phase time'],
            [`${REPO}/blob/main/SPEC.md`, ko ? 'SPEC.md: 명세와 완료 기준' : 'SPEC.md: the spec and done checks'],
            [`${REPO}/blob/main/docs/UNIT_ECONOMICS.md`, ko ? 'docs/UNIT_ECONOMICS.md: 단위 경제성' : 'docs/UNIT_ECONOMICS.md: unit economics'],
            [`${REPO}/blob/main/CREDITS.md`, ko ? 'CREDITS.md: 3D 모델과 라이선스' : 'CREDITS.md: 3D models and licenses'],
            [`${REPO}/blob/main/SUBMISSION.md`, ko ? 'SUBMISSION.md: 제출 정보' : 'SUBMISSION.md: submission sheet'],
          ].map(([href, label]) => (
            <a key={href} href={href} target="_blank" rel="noreferrer" className="rounded-xl bg-white/5 px-4 py-3 font-semibold text-indigo-200 ring-1 ring-white/10 hover:bg-white/10">{label} ↗</a>
          ))}
        </div>

        <div className="mt-12 flex flex-wrap gap-3">
          <a href="/#demo" className="rounded-xl bg-orange-500 px-5 py-3 font-bold text-white hover:bg-orange-600">{ko ? '라이브 데모 체험' : 'Try the live demo'}</a>
          <a href="/pricing" className="rounded-xl bg-white/10 px-5 py-3 font-bold hover:bg-white/20">{ko ? '요금' : 'Pricing'}</a>
        </div>
      </div>
      <PublicFooter dark />
    </div>
  )
}
