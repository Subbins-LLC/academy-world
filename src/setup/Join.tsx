import { signInAnonymously } from 'firebase/auth'
import { httpsCallable } from 'firebase/functions'
import { useEffect, useState } from 'react'
import { auth, functions } from '../lib/firebase'
import { useT } from '../lib/i18n'
import { useSession } from '../lib/session'

const inviteInfo = httpsCallable<{ code: string }, { academyName: string; name: string; role: string }>(functions, 'inviteInfo')
const acceptInvite = httpsCallable<{ code: string }, { academyId: string }>(functions, 'acceptInvite')

/** /join/CODE: someone the owner invited joins with one click (no email needed). */
export function Join({ code }: { code: string }) {
  const { t } = useT()
  const { refresh } = useSession()
  const [info, setInfo] = useState<{ academyName: string; name: string; role: string } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    inviteInfo({ code }).then((r) => setInfo(r.data), (e) => setErr(friendly(e)))
  }, [code])
  const join = async () => {
    setBusy(true)
    try {
      if (!auth.currentUser) await signInAnonymously(auth)
      await acceptInvite({ code })
      await refresh()
      history.replaceState(null, '', '/' + location.search)
      location.reload()
    } catch (e) {
      setErr(friendly(e))
      setBusy(false)
    }
  }
  // Plain words for the people who open invite links (kids and parents), in their language: no error codes.
  function friendly(e: unknown) {
    const c = String((e as { code?: string }).code ?? '')
    if (c.endsWith('not-found')) return t('inviteInvalid')
    if (c.endsWith('already-exists')) return t('inviteUsed')
    if (c.endsWith('failed-precondition')) return t('inviteOtherAcademy')
    return t('inviteFailed')
  }
  const roleLabel = info?.role === 'teacher-admin' ? t('role.teacher-admin') : info?.role === 'parent' ? t('role.parent') : t('role.student')
  return (
    <div className="flex h-full items-center justify-center bg-gradient-to-b from-sky-200 to-emerald-100 p-6">
      <div data-testid="join" className="w-[min(420px,92vw)] rounded-2xl bg-white p-6 text-center shadow-lg">
        {err ? (
          <div>
            <div className="text-3xl">🔗</div>
            <div data-testid="join-error" className="mt-2 font-semibold text-slate-800">{err}</div>
            <div className="mt-1 text-sm text-slate-500">{t('inviteAskAcademy')}</div>
            <a href="/" className="mt-4 inline-block rounded-xl bg-orange-500 px-5 py-2.5 font-bold text-white">{t('goHome')}</a>
          </div>
        ) : !info ? (
          <div className="text-slate-500">{t('loading')}</div>
        ) : (
          <>
            <div className="text-sm text-slate-500">{info.academyName}</div>
            <div className="mt-1 text-2xl font-extrabold">{t('welcome')}, {info.name}!</div>
            <div className="mt-1 text-sm text-slate-600">{t('joinAs')} {roleLabel}</div>
            <button data-testid="join-btn" disabled={busy} onClick={() => void join()} className="mt-4 rounded-xl bg-orange-500 px-6 py-3 font-bold text-white disabled:opacity-60">
              {busy ? t('signingIn') : t('joinNow')}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
