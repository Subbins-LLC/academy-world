import { useEffect, useRef, useState } from 'react'
import { useSession } from '../lib/session'
import { useT } from '../lib/i18n'
import { friendlyError } from '../lib/errors'

/** A shared demo login (made-up people, public password): leaving it loses nothing personal. */
export const isDemoLogin = (email: string | null | undefined) => !!email && email.toLowerCase().endsWith('@sunshine.demo')

/**
 * Someone already signed in opened a "start a free pilot" or "sign in" link (/?start=1, /?signin=1).
 *  - In the shared demo: leave it right away and show a fresh sign-up / sign-in sheet (a demo is never mistaken for a
 *    real pilot, and nothing personal is lost).
 *  - A real member: say who they are signed in as and let them choose; never sign them out silently (an invited
 *    student or parent on an anonymous login would need a new link from their academy to get back in).
 */
export function PilotGate({ mode }: { mode: 'start' | 'signin' }) {
  const { user, profile, leave } = useSession()
  const { lang, t } = useT()
  const ko = lang === 'ko'
  const demo = isDemoLogin(user?.email)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const started = useRef(false)

  const signOut = async () => {
    if (busy) return
    setBusy(true)
    setErr(null)
    try {
      await leave() // the app then shows the landing page, which opens the sheet from the URL
    } catch (e) {
      setErr(friendlyError(e, t))
      setBusy(false)
    }
  }

  useEffect(() => {
    if (!demo || started.current) return
    started.current = true
    void signOut()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo])

  const backHome = () => location.assign('/')
  const role = String(profile?.role ?? '')
  const roleName = ko
    ? ({ owner: '원장', 'teacher-admin': '선생님', student: '학생', parent: '학부모' } as Record<string, string>)[role] ?? role
    : ({ owner: 'owner', 'teacher-admin': 'teacher', student: 'student', parent: 'parent' } as Record<string, string>)[role] ?? role
  const name = String(profile?.displayName ?? user?.email ?? (ko ? '이 기기의 계정' : 'this device’s account'))
  const anonymous = !!user?.isAnonymous

  return (
    <main className="flex min-h-full items-center justify-center bg-slate-50 p-4" data-testid="pilot-gate">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 text-slate-800 shadow-xl ring-1 ring-slate-900/5">
        {demo ? (
          <>
            <h1 className="text-lg font-extrabold">{ko ? '공유 데모에서 나가는 중…' : 'Leaving the shared demo…'}</h1>
            <p className="mt-2 text-sm text-slate-600">
              {mode === 'start'
                ? ko ? '무료 파일럿은 새 계정으로 시작해요. 데모 계정은 모두가 함께 쓰는 가상 데이터예요.' : 'A free pilot starts with your own new account. The demo is shared, made-up data.'
                : ko ? '내 계정으로 로그인하려면 먼저 데모에서 나가요.' : 'Leaving the demo so you can sign in with your own account.'}
            </p>
          </>
        ) : (
          <>
            <h1 className="text-lg font-extrabold">{ko ? '이미 로그인되어 있어요' : 'You are already signed in'}</h1>
            <p data-testid="pilot-gate-who" className="mt-2 text-sm text-slate-700">
              {ko ? `현재 ${name}${roleName ? ` (${roleName})` : ''}(으)로 로그인되어 있어요.` : `You are currently signed in as ${name}${roleName ? ` (${roleName})` : ''}.`}
            </p>
            <p className="mt-2 text-sm text-slate-600">
              {mode === 'start'
                ? ko ? '새 학원의 무료 파일럿을 시작하려면 로그아웃한 뒤 새 계정을 만들어요. 지금 학원의 기록은 그대로 남아요.' : 'To start a free pilot for another academy, sign out and create a new account. Your current academy’s records stay as they are.'
                : ko ? '다른 계정으로 로그인하려면 먼저 로그아웃해요.' : 'To sign in with a different account, sign out first.'}
            </p>
            {anonymous && (
              <p data-testid="pilot-gate-anon-warning" className="mt-2 rounded-lg bg-amber-50 p-2.5 text-sm text-amber-900 ring-1 ring-amber-200">
                {ko
                  ? '이 기기는 초대 링크로 들어왔어요. 로그아웃하면 같은 기기에서도 학원에 새 링크를 요청해야 다시 들어올 수 있어요.'
                  : 'This device joined with an invite link. If you sign out, you will need a new link from your academy to get back in, even on this device.'}
              </p>
            )}
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button data-testid="pilot-gate-back" onClick={backHome} className="rounded-xl bg-slate-100 px-4 py-2 font-semibold hover:bg-slate-200">
                {ko ? '내 학원으로 돌아가기' : 'Back to my academy'}
              </button>
              <button data-testid="pilot-gate-signout" disabled={busy} onClick={() => void signOut()} className="rounded-xl bg-slate-900 px-4 py-2 font-semibold text-white disabled:opacity-50">
                {busy ? t('loading') : mode === 'start' ? (ko ? '로그아웃하고 파일럿 시작' : 'Sign out & start a pilot') : (ko ? '로그아웃하고 로그인' : 'Sign out & sign in')}
              </button>
            </div>
          </>
        )}
        {err && (
          <div role="alert" className="mt-3 rounded-lg bg-red-50 p-2.5 text-sm text-red-700">
            {err}{' '}
            <button className="font-semibold underline" onClick={() => void signOut()}>{t('tryAgain')}</button>{' '}
            <button className="font-semibold underline" onClick={backHome}>{ko ? '홈으로' : 'Home'}</button>
          </div>
        )}
      </div>
    </main>
  )
}
