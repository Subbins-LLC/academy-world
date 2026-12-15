import { useState } from 'react'
import { DEMO_ACCOUNTS, type DemoRole } from '../lib/demoAccounts'
import { useT } from '../lib/i18n'
import { useSession } from '../lib/session'
import { SignIn } from '../setup/SignIn'
import { Signup } from '../setup/Signup'

const DEMO_EMOJI: Record<DemoRole, string> = { student: '🧒', parent: '👪', owner: '🏫', teacher: '🧑‍🏫' }

/** The product's front door: what it is in five seconds, a one-click demo, a free pilot, and sign-in. */
export function Landing() {
  const { t, toggle } = useT()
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

  return (
    <div className="h-full overflow-y-auto bg-gradient-to-b from-sky-200 via-sky-100 to-emerald-100 text-slate-800">
      {/* Top bar */}
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
        <div className="flex items-center gap-2 whitespace-nowrap text-lg font-extrabold tracking-tight">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-orange-500 text-white shadow">🏫</span>
          <span className="hidden sm:inline">{t('title')}</span>
        </div>
        <nav className="flex items-center gap-0.5 whitespace-nowrap text-sm sm:gap-2">
          <a href="/pricing" className="rounded-lg px-2 py-2 font-semibold text-slate-700 hover:bg-white/70 sm:px-3">{t('pricing')}</a>
          <button data-testid="open-signin" onClick={() => setForm(form === 'signin' ? null : 'signin')} className="rounded-lg px-2 py-2 font-semibold text-slate-700 hover:bg-white/70 sm:px-3">{t('signIn')}</button>
          <button data-testid="lang-toggle" onClick={toggle} className="rounded-lg bg-white/80 px-3 py-2 shadow-sm hover:bg-white">{t('language')}</button>
        </nav>
      </header>

      {/* Hero */}
      <section className="mx-auto grid max-w-6xl items-center gap-8 px-5 pb-10 pt-4 md:grid-cols-[1.15fr_1fr] md:pt-10">
        <div>
          <div className="mb-3 inline-block rounded-full bg-white/80 px-3 py-1 text-xs font-bold uppercase tracking-wider text-orange-600 shadow-sm">{t('heroKicker')}</div>
          <h1 className="text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">{t('heroTitle')}</h1>
          <p className="mt-4 max-w-xl text-lg text-slate-600">{t('heroSub')}</p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button data-testid="start-academy" onClick={() => setForm(form === 'signup' ? null : 'signup')}
              className="rounded-2xl bg-orange-500 px-6 py-3.5 text-lg font-bold text-white shadow-lg shadow-orange-500/30 transition hover:-translate-y-0.5 hover:bg-orange-600">
              {t('startPilot')} →
            </button>
            <span className="text-sm text-slate-500">{t('pilotNote')}</span>
          </div>
          {form && (
            <div className="mt-5">
              {form === 'signup' ? <Signup onCancel={() => setForm(null)} /> : <SignIn onCancel={() => setForm(null)} />}
            </div>
          )}
        </div>

        {/* One-click demo: the judge path */}
        <div className="rounded-3xl bg-white/90 p-6 shadow-xl ring-1 ring-black/5">
          <div className="text-xs font-bold uppercase tracking-wider text-indigo-600">{t('tryDemo')}</div>
          <div className="mt-1 text-xl font-extrabold">{t('demoEnterAs')}</div>
          <p className="mt-1 text-sm text-slate-500">{t('demoHint')}</p>
          <div className="mt-4 grid gap-2">
            {(Object.keys(DEMO_ACCOUNTS) as DemoRole[]).map((r, i) => (
              <button key={r} disabled={busy !== null} onClick={() => enter(r)}
                className={`flex items-center gap-3 rounded-2xl px-4 py-3 text-left font-bold shadow transition hover:-translate-y-0.5 disabled:opacity-60 ${i === 0 ? 'bg-indigo-600 text-white hover:bg-indigo-700' : 'bg-slate-50 text-slate-800 ring-1 ring-slate-200 hover:bg-white'}`}>
                <span aria-hidden="true" className="text-2xl">{DEMO_EMOJI[r]}</span>
                <span className="flex-1">{busy === r ? t('signingIn') : t(DEMO_ACCOUNTS[r].label)}</span>
                <span aria-hidden="true" className="opacity-60">→</span>
              </button>
            ))}
          </div>
          {error && <p className="mt-3 text-sm text-red-600">{t('signInFailed')}</p>}
          <div className="mt-4 text-xs text-slate-500">🤖 {t('aiEverywhere')}</div>
        </div>
      </section>

      {/* Value */}
      <section className="mx-auto grid max-w-6xl gap-4 px-5 pb-10 md:grid-cols-3">
        {([['🎤', 'v1Title', 'v1Body'], ['💬', 'v2Title', 'v2Body'], ['🏫', 'v3Title', 'v3Body']] as const).map(([e, h, b]) => (
          <div key={h} className="rounded-2xl bg-white/85 p-5 shadow-md ring-1 ring-black/5">
            <div className="text-3xl">{e}</div>
            <div className="mt-2 text-lg font-extrabold">{t(h)}</div>
            <p className="mt-1 text-sm text-slate-600">{t(b)}</p>
          </div>
        ))}
      </section>

      {/* How it works */}
      <section className="mx-auto max-w-6xl px-5 pb-12">
        <div className="rounded-3xl bg-slate-900 p-6 text-white shadow-xl">
          <div className="text-xl font-extrabold">{t('howTitle')}</div>
          <ol className="mt-4 grid gap-3 sm:grid-cols-2 md:grid-cols-4">
            {(['how1', 'how2', 'how3', 'how4'] as const).map((k, i) => (
              <li key={k} className="flex gap-3 rounded-2xl bg-white/10 p-4">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-orange-500 text-sm font-bold">{i + 1}</span>
                <span className="text-sm">{t(k)}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <footer className="mx-auto max-w-6xl px-5 pb-8 text-center text-xs text-slate-500">
        {t('footerNote')} · <a href="/built" className="underline">{t('howBuilt')}</a> · <a href="/privacy" className="underline">{t('privacyPage')}</a>
      </footer>
    </div>
  )
}
