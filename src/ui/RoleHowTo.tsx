import { useT } from '../lib/i18n'
import { ROLE_GUIDE } from '../lib/roleGuide'
import type { DemoRole } from '../lib/demoAccounts'

/**
 * "What this is · how to use it" at the top of each role's main panel: the same words as the landing page's guide
 * (src/lib/roleGuide.ts), so a judge who walks in as a parent, owner or teacher always knows where they are and
 * what to press first. Students get the same in their "Where to go" card.
 */
export function RoleHowTo({ role, className = '' }: { role: Exclude<DemoRole, 'student'>; className?: string }) {
  const { lang } = useT()
  const ko = lang === 'ko'
  const g = ROLE_GUIDE[ko ? 'ko' : 'en'][role]
  return (
    <div data-testid="role-howto" className={`rounded-2xl bg-amber-50 p-3 text-left text-amber-950 ring-1 ring-amber-200 ${className}`}>
      <div className="text-sm font-extrabold">👋 {ko ? '이 화면은 무엇이고, 어떻게 쓰나요' : 'What this is · how to use it'}</div>
      <p className="mt-1 text-[13px] leading-relaxed text-amber-950/90">{g.what}</p>
      <ol className="mt-1.5 list-decimal space-y-0.5 pl-5 text-[13px] leading-snug text-amber-950/90">
        {g.steps.map((s) => <li key={s}>{s}</li>)}
      </ol>
    </div>
  )
}
