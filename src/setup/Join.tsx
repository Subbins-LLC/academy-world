import { signInAnonymously, signOut } from 'firebase/auth'
import { httpsCallable } from 'firebase/functions'
import { useEffect, useRef, useState } from 'react'
import { auth, functions } from '../lib/firebase'
import { useT } from '../lib/i18n'
import { useSession } from '../lib/session'
import { friendlyError } from '../lib/errors'
import { usePageTitle } from '../ui/PublicShell'

const inviteInfo = httpsCallable<{ code: string }, { academyName: string; name: string; role: string }>(functions, 'inviteInfo')
const acceptInvite = httpsCallable<{ code: string }, { academyId: string }>(functions, 'acceptInvite')

type Failure = { msg: string; retry: boolean }

/** /join/CODE: someone the owner invited joins with one click (no email needed). */
export function Join({ code }: { code: string }) {
  const { t, lang, toggle } = useT()
  const ko = lang === 'ko'
  usePageTitle('Join · Academy World', '초대 참여 · 아카데미 월드')
  const { user, profile, ready, refresh } = useSession()
  const [info, setInfo] = useState<{ academyName: string; name: string; role: string } | null>(null)
  const [fail, setFail] = useState<Failure | null>(null)
  const [busy, setBusy] = useState(false)
  const [loadTry, setLoadTry] = useState(0)
  const inFlight = useRef(false)

  // Plain words for the people who open invite links (kids and parents), in their language: no error codes.
  // Invalid, spent/replaced and other-academy links say so (and can't be retried); network, throttling and
  // verification problems can be tried again.
  function describe(e: unknown): Failure {
    const c = String((e as { code?: string }).code ?? '')
    if (c.endsWith('not-found')) return { msg: t('inviteInvalid'), retry: false }
    if (c.endsWith('already-exists')) return { msg: friendlyError(e, t) || t('inviteUsed'), retry: false }
    if (c.endsWith('failed-precondition')) return { msg: friendlyError(e, t) || t('inviteOtherAcademy'), retry: false }
    if (c.endsWith('permission-denied')) return { msg: friendlyError(e, t), retry: false }
    return { msg: friendlyError(e, t) || t('inviteFailed'), retry: true }
  }

  useEffect(() => {
    if (!code) {
      setFail({ msg: t('inviteInvalid'), retry: false })
      return
    }
    let live = true
    setFail(null)
    inviteInfo({ code }).then(
      (r) => live && setInfo(r.data),
      (e) => live && setFail(describe(e)),
    )
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, loadTry])

  /** Join with the account on this device, or a fresh one-click (anonymous) login. */
  const join = async (fresh: boolean) => {
    if (inFlight.current) return // one press, one attempt
    inFlight.current = true
    setBusy(true)
    setFail(null)
    let created = false
    try {
      if (fresh && auth.currentUser) await signOut(auth)
      if (!auth.currentUser) {
        await signInAnonymously(auth)
        created = true
      }
      await acceptInvite({ code })
      await refresh()
      history.replaceState(null, '', '/')
      location.reload()
    } catch (e) {
      // A login made just for this attempt and not joined to anything is removed again, so going home never
      // shows "finish setting up your academy" to a family. An existing login is never touched.
      if (created && auth.currentUser?.isAnonymous) {
        await auth.currentUser.delete().catch(() => signOut(auth).catch(() => undefined))
      }
      setFail(describe(e))
      setBusy(false)
      inFlight.current = false
    }
  }

  const roleLabel = (r?: string) => (r === 'teacher-admin' ? t('role.teacher-admin') : r === 'parent' ? t('role.parent') : r === 'owner' ? (ko ? '원장' : 'owner') : t('role.student'))
  const member = !!(user && profile?.academyId)
  const anonymousMember = member && !!user?.isAnonymous

  return (
    <main className="flex h-full items-center justify-center bg-gradient-to-b from-sky-200 to-emerald-100 p-6">
      <button data-testid="join-lang" onClick={toggle} lang={ko ? 'en' : 'ko'} className="absolute right-4 top-4 rounded-xl bg-white/90 px-3 py-1.5 text-sm font-semibold text-slate-700 shadow">
        {ko ? 'English' : '한국어'}
      </button>
      <div data-testid="join" className="w-[min(440px,92vw)] rounded-2xl bg-white p-6 text-center shadow-lg">
        {fail && !info ? (
          <div>
            <div className="text-3xl">🔗</div>
            <h1 data-testid="join-error" role="alert" className="mt-2 font-semibold text-slate-800">{fail.msg}</h1>
            {!fail.retry && <div className="mt-1 text-sm text-slate-500">{t('inviteAskAcademy')}</div>}
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {fail.retry && <button data-testid="join-retry" onClick={() => setLoadTry((n) => n + 1)} className="rounded-xl bg-orange-500 px-5 py-2.5 font-bold text-white">{t('tryAgain')}</button>}
              <a href="/" className={`inline-block rounded-xl px-5 py-2.5 font-bold ${fail.retry ? 'bg-slate-100 text-slate-700' : 'bg-orange-500 text-white'}`}>{t('goHome')}</a>
            </div>
          </div>
        ) : !info || !ready ? (
          <div className="text-slate-500" role="status">{t('loading')}</div>
        ) : (
          <>
            <div className="text-sm text-slate-500">{info.academyName}</div>
            <h1 className="mt-1 text-2xl font-extrabold">{t('welcome')}, {info.name}!</h1>
            <div className="mt-1 text-sm text-slate-600">{t('joinAs')} {roleLabel(info.role)}</div>
            {member ? (
              <div data-testid="join-signed-in" className="mt-4 rounded-xl bg-slate-50 p-3 text-left text-sm text-slate-700 ring-1 ring-slate-200">
                <div>
                  {ko
                    ? `현재 ${String(profile?.displayName ?? '')} (${roleLabel(String(profile?.role ?? ''))})(으)로 로그인되어 있어요.`
                    : `You are currently signed in as ${String(profile?.displayName ?? '')} (${roleLabel(String(profile?.role ?? ''))}).`}
                </div>
                <div className="mt-1 text-slate-500">
                  {ko
                    ? '같은 계정으로 참여하면 지금 계정이 그대로 유지돼요 (예: 학부모가 둘째 아이를 추가할 때). 다른 사람으로 참여하려면 로그아웃해요.'
                    : 'Joining with this account keeps it as it is (for example, a parent adding a second child). To join as someone else, sign out first.'}
                </div>
                {anonymousMember && (
                  <div data-testid="join-anon-warning" className="mt-2 rounded-lg bg-amber-50 p-2 text-amber-900 ring-1 ring-amber-200">
                    {ko
                      ? '이 기기는 초대 링크로 들어온 계정이에요. 로그아웃하면 같은 기기에서도 지금 계정으로 돌아오려면 학원에 새 링크를 받아야 해요.'
                      : 'This device joined with an invite link. If you sign out, getting back into the current account needs a new link from the academy, even on this device.'}
                  </div>
                )}
                <div className="mt-3 flex flex-col gap-2">
                  <button data-testid="join-btn" disabled={busy} onClick={() => void join(false)} className="rounded-xl bg-orange-500 px-4 py-2.5 font-bold text-white disabled:opacity-60">
                    {busy ? t('signingIn') : ko ? '지금 계정으로 참여하기' : 'Join with this account'}
                  </button>
                  <button data-testid="join-switch" disabled={busy} onClick={() => void join(true)} className="rounded-xl bg-slate-800 px-4 py-2.5 font-semibold text-white disabled:opacity-60">
                    {ko ? `로그아웃하고 ${info.name}(으)로 참여` : `Sign out & join as ${info.name}`}
                  </button>
                </div>
              </div>
            ) : (
              <button data-testid="join-btn" disabled={busy} aria-busy={busy} onClick={() => void join(false)} className="mt-4 rounded-xl bg-orange-500 px-6 py-3 font-bold text-white disabled:opacity-60">
                {busy ? t('signingIn') : t('joinNow')}
              </button>
            )}
            {fail && (
              <div data-testid="join-error" role="alert" className="mt-3 rounded-lg bg-red-50 p-2.5 text-sm text-red-700">
                {fail.msg}
                {!fail.retry && <div className="mt-1 text-slate-600">{t('inviteAskAcademy')}</div>}
                {!fail.retry && <a href="/" className="mt-2 inline-block font-semibold underline">{t('goHome')}</a>}
              </div>
            )}
          </>
        )}
      </div>
    </main>
  )
}
