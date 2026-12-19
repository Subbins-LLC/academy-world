import { lazy, Suspense } from 'react'
import { useT } from './lib/i18n'
import { useSession } from './lib/session'
import { Landing } from './ui/Landing'
import { Join } from './setup/Join'
import { PrivacyPage } from './ui/PrivacyPage'
import { PricingPage } from './ui/PricingPage'
import { BuiltPage } from './ui/BuiltPage'
import { TermsPage } from './ui/TermsPage'
import { ContactPage } from './ui/ContactPage'
import { FinishSetup } from './setup/FinishSetup'
import { AdminPage } from './ui/AdminPage'

// "/pricing/" and "/pricing" are the same page: drop trailing slashes once, keeping the query and the #section.
if (location.pathname.length > 1 && location.pathname.endsWith('/')) {
  history.replaceState(history.state, '', (location.pathname.replace(/\/+$/, '') || '/') + location.search + location.hash)
}

// The 3D world (three.js, models) loads only after login, so the landing page appears fast.
const Game = lazy(() => import('./world/Game').then((m) => ({ default: m.Game })))
// Prefetch the 3D code at most once per page visit (never on every render, and never on data-saver/slow links).
let gamePrefetched = false
function prefetchGameOnce() {
  if (gamePrefetched) return
  const net = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection
  if (net?.saveData || /(^|-)2g|3g/.test(net?.effectiveType ?? '')) return
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
  gamePrefetched = true
  const idle = (f: () => void) => ('requestIdleCallback' in window ? window.requestIdleCallback(f, { timeout: 4000 }) : setTimeout(f, 2500))
  idle(() => void import('./world/Game'))
}

export default function App() {
  const { user, profile, ready, profileLoading } = useSession()
  const { t } = useT()
  const loading = <div className="flex h-full items-center justify-center text-slate-600">{t('loading')}</div>
  if (location.pathname === '/privacy') return <PrivacyPage />
  if (location.pathname === '/pricing') return <PricingPage />
  if (location.pathname === '/built') return <BuiltPage />
  if (location.pathname === '/terms') return <TermsPage />
  if (location.pathname === '/contact') return <ContactPage />
  if (location.pathname === '/admin') return <AdminPage />
  if (!ready || (user && profileLoading && !profile)) return loading
  const join = location.pathname.match(/^\/join\/([A-Za-z0-9]+)/)
  if (join) return <Join code={join[1]} />
  if (!user) {
    // Start fetching the 3D code while the visitor reads the landing page, once the page is idle, and not on a
    // data-saver or slow connection (it pulls several MB of models). Guarded so it never repeats on re-renders.
    prefetchGameOnce()
    return <Landing />
  }
  // Signed in without an academy (the sign-up's academy step failed, or the profile couldn't load): a way forward,
  // never an empty campus.
  if (!profile) return <FinishSetup />
  return (
    <Suspense fallback={loading}>
      <Game />
    </Suspense>
  )
}
