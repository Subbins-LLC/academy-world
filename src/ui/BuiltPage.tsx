import { useT } from '../lib/i18n'

// /built: how Academy World was made with Claude Code on Fireworks Nexus. Every number here comes from BUILD_LOG.md
// (phase start and done-check times) and the repo's own check suite; nothing is estimated.

const PHASES: [string, string, string][] = [
  ['1', 'Foundation: campus, login, data, first Fireworks call', '14 min'],
  ['2', 'The teacher talks: streaming voice, live corrections', '34 min'],
  ['3', 'The teacher remembers: memory across lessons', '4 min'],
  ['4', 'Front office and owner’s board, 20 reports in seconds', '15 min'],
  ['5', 'Performance pass: 3D lazy-loaded, landing page 238 KB (deploy waited on Chris)', '42 min*'],
  ['6', 'Live on Firebase, natural voice chosen from 20 samples', '36 min'],
  ['7', 'Weekly units, drafted by AI from a word list', '20 min'],
  ['8', 'The human teacher’s room and notes the AI follows', '13 min'],
  ['9', 'Self-serve sign-up, classes, CSV import, invite links', '18 min'],
  ['10', 'Trust and safety: 31-prompt suite at 100%, export/delete', '55 min'],
  ['11', 'CEFR levels Pre-A1 to B2, placement chat, role-plays', '52 min'],
  ['12–13', 'Skill map, certificate, daily missions, streaks, badges', '90 min'],
  ['14', 'Look and feel: light, doors, sparkles, sound', '8 min'],
  ['15–17', 'Live group class, three teachers + iPad, pricing', '106 min'],
]

const CATCHES: [string, string][] = [
  ['Empty replies', 'Traced to hidden reasoning tokens eating the reply budget; set reasoning off for live lessons.'],
  ['A faster format that lied', 'A speech-first reply format was ~200 ms faster but praised wrong sentences. Nexus measured it, rejected it, and kept correction-first.'],
  ['A Fireworks outage', 'Mid-test, Fireworks returned 503s and then stopped answering. Nexus confirmed it, added a fallback to the same model on OpenScale with a one-minute circuit breaker, and proved the lesson still works.'],
  ['Checks leaking into each other', 'Tests passed alone but failed in a full sweep. Nexus found the shared state (a unit left current, a student deleted by another check) and isolated every check.'],
  ['A teacher that kept glitching', 'Patching seams in a stitched-together outfit never ended. Nexus rebuilt every character with clothes made from the body’s own surface, so nothing can poke through, and checked each one in the real app.'],
  ['A listener storm', 'The owner’s usage card re-subscribed to Firestore on every render. Found while diagnosing a database emulator at 870% CPU.'],
  ['A cap that would cut off customers', 'Measured cost per lesson from the usage meter, then saw a flat $20 monthly cap would stop a 50-student academy mid-month. The allowance now scales with enrollment.'],
  ['A stale deploy', 'Caught that a deploy had shipped the morning’s client build (a failed build hidden by a pipe), rebuilt with failures caught, and redeployed.'],
]

const CHECKS: [string, string][] = [
  ['25', 'automated checks: real browser flows as student, parent, teacher and owner, security rules, abuse protection, safety suite and unit tests, re-run before each commit'],
  ['59', 'unit tests (movement, reply parsing, safety filters, pronunciation, AI allowance, rate limits, provider hedging)'],
  ['23', 'Firestore security-rule tests: one academy can never read another’s data'],
  ['31/31', 'safety prompts handled well: off-topic, unsafe, personal details'],
]

export function BuiltPage() {
  const { lang, toggle } = useT()
  const ko = lang === 'ko'
  return (
    <div data-testid="built-page" className="h-full overflow-y-auto bg-gradient-to-b from-[#141a35] via-[#141a35] to-indigo-950 px-5 py-8 text-slate-100">
      <div className="mx-auto max-w-4xl">
        <div className="mb-8 flex items-center justify-between">
          <a href="/" className="flex items-center gap-2 text-lg font-extrabold tracking-tight">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-orange-400 to-orange-600 text-white shadow-md shadow-orange-500/30">🏫</span> Academy World
          </a>
          <button data-testid="lang-toggle" onClick={toggle} className="rounded-lg bg-white/10 px-3 py-2 text-sm hover:bg-white/20">{ko ? 'English' : '한국어'}</button>
        </div>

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
          {CHECKS.map(([n, label]) => (
            <div key={label} className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
              <div className="text-3xl font-extrabold text-orange-300">{n}</div>
              <div className="mt-1 text-xs text-slate-300">{label}</div>
            </div>
          ))}
        </div>

        <h2 className="mt-12 text-2xl font-extrabold">{ko ? '단계별 시간 (시작부터 자동 검사 통과까지)' : 'Phase by phase, start to passing done check'}</h2>
        <div className="mt-4 overflow-hidden rounded-2xl ring-1 ring-white/10">
          {PHASES.map(([n, what, time], i) => (
            <div key={n} className={`flex items-center gap-4 px-4 py-3 ${i % 2 ? 'bg-white/[0.03]' : 'bg-white/[0.06]'}`}>
              <span className="w-14 shrink-0 font-mono text-sm text-indigo-300">P{n}</span>
              <span className="flex-1 text-sm">{what}</span>
              <span className="shrink-0 font-mono text-sm font-bold text-emerald-300">{time}</span>
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-400">
          {ko ? '17개 단계: 12월 14일 19:13 시작, 12월 15일 04:42 마지막 단계 검사 통과 (산지 시간). 이후 출시 다듬기와 버그 수정.' : 'All 17 phases: started Dec 14, 19:13; last phase’s check passed Dec 15, 04:42 (Mountain time). Then launch polish and fixes.'}
        </p>

        <h2 className="mt-12 text-2xl font-extrabold">{ko ? 'Nexus가 스스로 찾아 고친 것' : 'What Nexus caught and fixed on its own'}</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {CATCHES.map(([title, body]) => (
            <div key={title} className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
              <div className="font-bold text-orange-200">{title}</div>
              <p className="mt-1 text-sm text-slate-300">{body}</p>
            </div>
          ))}
        </div>

        <h2 className="mt-12 text-2xl font-extrabold">{ko ? '구성' : 'Under the hood'}</h2>
        <div className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
          <div className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
            <div className="font-bold">AI teachers</div>
            <p className="mt-1 text-slate-300">DeepSeek V4.1 Flash on <b>Fireworks</b>, streamed sentence by sentence: the first spoken word in about 1 to 1.5 s. Same model on OpenScale if Fireworks is down.</p>
          </div>
          <div className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
            <div className="font-bold">3D campus</div>
            <p className="mt-1 text-slate-300">React Three Fiber; CC0 Quaternius and Kenney models plus custom Blender scripts; instanced furniture (240 draw calls for nine rooms and the courtyard).</p>
          </div>
          <div className="rounded-2xl bg-white/5 p-4 ring-1 ring-white/10">
            <div className="font-bold">Platform</div>
            <p className="mt-1 text-slate-300">Firebase Auth, Firestore with per-academy security rules, Cloud Functions (keys in Secret Manager), Hosting. ElevenLabs eleven_v4 voices, streamed.</p>
          </div>
        </div>

        <div className="mt-12 flex flex-wrap gap-3">
          <a href="/" className="rounded-xl bg-orange-500 px-5 py-3 font-bold text-white hover:bg-orange-600">{ko ? '라이브 데모 체험' : 'Try the live demo'}</a>
          <a href="/pricing" className="rounded-xl bg-white/10 px-5 py-3 font-bold hover:bg-white/20">{ko ? '요금' : 'Pricing'}</a>
        </div>
        <p className="mt-6 text-xs text-slate-500">{ko ? '자세한 작업 기록: 저장소의 BUILD_LOG.md' : 'Full work log: BUILD_LOG.md in the repository.'}</p>
      </div>
    </div>
  )
}
