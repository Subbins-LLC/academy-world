import { useState } from 'react'
import { DEMO_ACCOUNTS, type DemoRole } from '../lib/demoAccounts'
import { useT } from '../lib/i18n'
import { useSession } from '../lib/session'
import { Signup } from '../setup/Signup'

export function Landing() {
  const { t, toggle } = useT()
  const { enterAsDemo } = useSession()
  const [busy, setBusy] = useState<DemoRole | null>(null)
  const [error, setError] = useState(false)
  const [signup, setSignup] = useState(false)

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
    <div className="flex h-full flex-col items-center justify-center gap-8 bg-gradient-to-b from-sky-200 to-emerald-100 p-6 text-center">
      <button onClick={toggle} className="absolute right-4 top-4 rounded-xl bg-white/80 px-3 py-2 text-sm shadow hover:bg-white">
        {t('language')}
      </button>
      <div>
        <h1 className="text-5xl font-extrabold tracking-tight text-slate-800">{t('title')}</h1>
        <p className="mx-auto mt-3 max-w-xl text-lg text-slate-600">{t('pitch')}</p>
      </div>
      <div className="rounded-2xl bg-white/80 p-6 shadow-lg">
        <div className="mb-4 font-semibold text-slate-700">{t('demoEnterAs')}</div>
        <div className="flex flex-wrap justify-center gap-3">
          {(Object.keys(DEMO_ACCOUNTS) as DemoRole[]).map((r) => (
            <button
              key={r}
              disabled={busy !== null}
              onClick={() => enter(r)}
              className="rounded-xl bg-orange-500 px-5 py-3 font-semibold text-white shadow hover:bg-orange-600 disabled:opacity-60"
            >
              {busy === r ? t('signingIn') : t(DEMO_ACCOUNTS[r].label)}
            </button>
          ))}
        </div>
        {error && <p className="mt-4 text-sm text-red-600">{t('signInFailed')}</p>}
      </div>
      <div className="text-xs text-slate-500">
        🤖 {t('aiEverywhere')} · <a href="/pricing" className="underline">{t('pricing')}</a> · <a href="/privacy" className="underline">{t('privacyPage')}</a>
      </div>
      {signup ? (
        <Signup onCancel={() => setSignup(false)} />
      ) : (
        <button data-testid="start-academy" onClick={() => setSignup(true)} className="text-sm font-semibold text-slate-700 underline">
          {t('startAcademy')} →
        </button>
      )}
    </div>
  )
}
