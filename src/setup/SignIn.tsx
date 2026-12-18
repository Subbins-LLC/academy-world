import { sendPasswordResetEmail, signInWithEmailAndPassword } from 'firebase/auth'
import { useState } from 'react'
import { auth } from '../lib/firebase'
import { useT } from '../lib/i18n'
import { useSession } from '../lib/session'

/** Returning academy owners and teachers sign in with the email and password they signed up with. */
export function SignIn({ onCancel }: { onCancel: () => void }) {
  const { t } = useT()
  const { refresh } = useSession()
  const [f, setF] = useState({ email: '', password: '' })
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const emailOk = /.+@.+\..+/.test(f.email.trim())

  const submit = async () => {
    setBusy(true)
    setMsg(null)
    try {
      await signInWithEmailAndPassword(auth, f.email.trim(), f.password)
      await refresh()
    } catch (e) {
      const code = (e as { code?: string }).code ?? ''
      setMsg({ ok: false, text: /invalid-credential|wrong-password|user-not-found|invalid-email/.test(code) ? t('signInWrong') : t('signInFailed') })
      setBusy(false)
    }
  }
  const reset = async () => {
    if (!emailOk) return setMsg({ ok: false, text: t('resetNeedsEmail') })
    try {
      await sendPasswordResetEmail(auth, f.email.trim())
    } catch {
      /* Same answer either way, so the form never reveals which emails have accounts. */
    }
    setMsg({ ok: true, text: t('resetSent') })
  }

  const field = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-base outline-none focus:border-orange-400'
  return (
    <form data-testid="signin" onSubmit={(e) => (e.preventDefault(), emailOk && f.password && void submit())} className="w-[min(420px,92vw)] space-y-2 rounded-2xl bg-white p-5 text-left shadow-lg">
      <div className="text-lg font-bold">{t('signInTitle')}</div>
      <div className="text-xs text-slate-500">{t('signInHelp')}</div>
      <input data-testid="si-email" className={field} type="email" autoComplete="email" aria-label={t('email')} placeholder={t('email')} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
      <input data-testid="si-password" className={field} type="password" autoComplete="current-password" aria-label={t('password')} placeholder={t('password')} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
      {msg && <div className={`text-sm ${msg.ok ? 'text-emerald-700' : 'text-red-600'}`}>{msg.text}</div>}
      <div className="flex items-center justify-between gap-2 pt-1">
        <button type="button" onClick={() => void reset()} className="text-xs text-slate-500 underline">{t('forgotPassword')}</button>
        <div className="flex gap-2">
          <button data-testid="si-cancel" type="button" onClick={onCancel} className="rounded-lg px-3 py-2 text-sm text-slate-600">{t('cancel')}</button>
          <button data-testid="si-submit" disabled={!emailOk || !f.password || busy} className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{busy ? t('signingIn') : t('signIn')}</button>
        </div>
      </div>
    </form>
  )
}
