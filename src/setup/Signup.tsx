import { friendlyError } from '../lib/errors'
import { createUserWithEmailAndPassword } from 'firebase/auth'
import { httpsCallable } from 'firebase/functions'
import { useState } from 'react'
import { auth, functions } from '../lib/firebase'
import { useT } from '../lib/i18n'
import { useSession } from '../lib/session'

const createAcademy = httpsCallable<{ academyName: string; ownerName: string }, { academyId: string }>(functions, 'createAcademy')

/** Start a new academy from empty (SPEC Phase 9). */
export function Signup({ onCancel }: { onCancel: () => void }) {
  const { t } = useT()
  const { refresh } = useSession()
  const [f, setF] = useState({ academyName: '', ownerName: '', email: '', password: '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const submit = async () => {
    setBusy(true)
    setErr(null)
    try {
      await createUserWithEmailAndPassword(auth, f.email.trim(), f.password)
      await createAcademy({ academyName: f.academyName, ownerName: f.ownerName })
      await refresh()
    } catch (e) {
      setErr(friendlyError(e, t))
      setBusy(false)
    }
  }
  const field = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-orange-400'
  const ok = f.academyName.trim().length > 1 && f.ownerName.trim() && /.+@.+\..+/.test(f.email) && f.password.length >= 6
  return (
    <form data-testid="signup" onSubmit={(e) => (e.preventDefault(), ok && void submit())} className="w-[min(420px,92vw)] space-y-2 rounded-2xl bg-white p-5 text-left shadow-lg">
      <div className="text-lg font-bold">{t('startAcademy')}</div>
      <div className="text-xs text-slate-500">{t('startAcademyHelp')}</div>
      <input data-testid="su-academy" className={field} placeholder={t('academyName')} value={f.academyName} onChange={(e) => setF({ ...f, academyName: e.target.value })} />
      <input data-testid="su-owner" className={field} placeholder={t('yourName')} value={f.ownerName} onChange={(e) => setF({ ...f, ownerName: e.target.value })} />
      <input data-testid="su-email" className={field} type="email" placeholder={t('email')} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
      <input data-testid="su-password" className={field} type="password" placeholder={t('passwordMin')} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
      {err && <div className="text-sm text-red-600">{err}</div>}
      <div className="flex justify-end gap-2 pt-1">
        <button data-testid="su-cancel" type="button" onClick={onCancel} className="rounded-lg px-3 py-2 text-sm text-slate-600">{t('cancel')}</button>
        <button data-testid="su-submit" disabled={!ok || busy} className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{busy ? t('creating') : t('createAcademy')}</button>
      </div>
    </form>
  )
}
