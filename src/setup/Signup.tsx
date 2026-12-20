import { friendlyError } from '../lib/errors'
import { createUserWithEmailAndPassword } from 'firebase/auth'
import { httpsCallable } from 'firebase/functions'
import { useState } from 'react'
import { auth, functions } from '../lib/firebase'
import { useT } from '../lib/i18n'
import { useSession } from '../lib/session'
import { deviceTz } from '../../functions/src/kst'
import { sessionRemove, sessionSet } from '../lib/storage'

export const createAcademy = httpsCallable<{ academyName: string; ownerName: string; timezone?: string }, { academyId: string }>(functions, 'createAcademy')

/** Start a new academy from empty (SPEC Phase 9). */
export function Signup({ onCancel }: { onCancel: () => void }) {
  const { t, lang } = useT()
  const { refresh } = useSession()
  const [f, setF] = useState({ academyName: '', ownerName: '', email: '', password: '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const submit = async () => {
    setBusy(true)
    setErr(null)
    // Once the login exists the app shows FinishSetup (this form unmounts), so the outcome of the academy step is
    // handed over through sessionStorage: "creating" while it runs, "pendingError" if it fails.
    sessionSet('pendingAcademy', JSON.stringify({ academyName: f.academyName, ownerName: f.ownerName }))
    sessionRemove('pendingError')
    sessionSet('creating', String(Date.now()))
    try {
      if (!auth.currentUser) await createUserWithEmailAndPassword(auth, f.email.trim(), f.password)
      await createAcademy({ academyName: f.academyName, ownerName: f.ownerName, timezone: deviceTz() })
      sessionRemove('pendingAcademy')
      await refresh()
    } catch (e) {
      const m = friendlyError(e, t)
      sessionSet('pendingError', m)
      setErr(m)
      setBusy(false)
    } finally {
      sessionRemove('creating')
    }
  }
  const field = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-base outline-none focus:border-orange-400'
  const ok = f.academyName.trim().length > 1 && f.ownerName.trim() && /.+@.+\..+/.test(f.email) && f.password.length >= 6
  return (
    <form data-testid="signup" onSubmit={(e) => (e.preventDefault(), ok && void submit())} className="w-[min(420px,92vw)] space-y-2 rounded-2xl bg-white p-5 text-left shadow-lg">
      <div className="text-lg font-bold">{t('startAcademy')}</div>
      <div className="text-xs text-slate-500">{t('startAcademyHelp')}</div>
      <input data-testid="su-academy" className={field} autoComplete="organization" aria-label={t('academyName')} placeholder={t('academyName')} value={f.academyName} onChange={(e) => setF({ ...f, academyName: e.target.value })} />
      <input data-testid="su-owner" className={field} autoComplete="name" aria-label={t('yourName')} placeholder={t('yourName')} value={f.ownerName} onChange={(e) => setF({ ...f, ownerName: e.target.value })} />
      <input data-testid="su-email" className={field} type="email" autoComplete="email" inputMode="email" aria-label={t('email')} placeholder={t('email')} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
      <input data-testid="su-password" className={field} type="password" autoComplete="new-password" aria-label={t('passwordMin')} placeholder={t('passwordMin')} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
      {err && <div role="alert" className="text-sm text-red-600">{err}</div>}
      <div data-testid="su-terms" className="text-[11px] leading-snug text-slate-500">
        {lang === 'ko'
          ? <>학원을 만들면 <a href="/terms" target="_blank" className="underline">이용약관</a>과 <a href="/privacy" target="_blank" className="underline">개인정보 처리방침</a>에 동의하게 됩니다. 만 18세 이상이며, 학생을 추가하기 전에 보호자 동의를 받을 책임이 원장님에게 있음을 확인해 주세요.</>
          : <>By creating an academy you agree to the <a href="/terms" target="_blank" className="underline">terms</a> and the <a href="/privacy" target="_blank" className="underline">privacy policy</a>. You confirm you are 18 or older and that you will get parent or guardian consent before adding any student.</>}
      </div>
      <div className="flex justify-end gap-2 pt-1">
        <button data-testid="su-cancel" type="button" onClick={onCancel} className="rounded-lg px-3 py-2 text-sm text-slate-600">{t('cancel')}</button>
        <button data-testid="su-submit" disabled={!ok || busy} className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{busy ? t('creating') : t('createAcademy')}</button>
      </div>
    </form>
  )
}
