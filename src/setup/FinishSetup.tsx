import { signOut } from 'firebase/auth'
import { useEffect, useState } from 'react'
import { friendlyError } from '../lib/errors'
import { auth } from '../lib/firebase'
import { useT } from '../lib/i18n'
import { useSession } from '../lib/session'
import { Logo } from '../ui/PublicShell'
import { createAcademy } from './Signup'
import { deviceTz } from '../../functions/src/kst'
import { sessionGet, sessionRemove } from '../lib/storage'

// Signed in, but no academy yet: the login was made and the "create academy" step failed (no connection, the
// browser couldn't be verified, a timeout). Or the profile couldn't load at all. Never an empty campus.

/** The sign-up form is still creating the academy (a flag older than a minute is a leftover from a reload). */
const stillCreating = () => Date.now() - Number(sessionGet('creating') ?? 0) < 60_000

const TEXT = {
  en: {
    title: 'Finish setting up your academy',
    body: 'Your login is ready, but your academy wasn’t created yet. Check the names and try again.',
    offline: 'Can’t reach Academy World',
    offlineBody: 'Your account is fine. Check your internet connection and try again.',
    academy: 'Academy name',
    you: 'Your name',
    create: 'Create my academy',
    creating: 'Creating…',
    retry: 'Try again',
    verify: 'If this keeps happening: turn off VPNs or strict privacy extensions for this site, or try Chrome or Safari. We check that each sign-up comes from a real browser.',
    invited: 'Were you invited by an academy? Open the invite link or QR card they gave you instead.',
    signOut: 'Sign out',
  },
  ko: {
    title: '학원 설정을 마무리해 주세요',
    body: '로그인은 만들어졌지만 학원이 아직 만들어지지 않았어요. 이름을 확인하고 다시 시도해 주세요.',
    offline: '아카데미 월드에 연결할 수 없어요',
    offlineBody: '계정에는 문제가 없어요. 인터넷 연결을 확인하고 다시 시도해 주세요.',
    academy: '학원 이름',
    you: '내 이름',
    create: '학원 만들기',
    creating: '만드는 중…',
    retry: '다시 시도',
    verify: '계속 안 되면 이 사이트에서 VPN이나 강한 개인정보 보호 확장 프로그램을 끄거나, Chrome이나 Safari로 열어 주세요. 가입이 실제 브라우저에서 이루어지는지 확인하고 있어요.',
    invited: '학원에서 초대를 받으셨나요? 받은 초대 링크나 QR 카드를 열어 주세요.',
    signOut: '로그아웃',
  },
}

export function FinishSetup() {
  const { t, lang } = useT()
  const L = TEXT[lang === 'ko' ? 'ko' : 'en']
  const { refresh, profileError } = useSession()
  const saved = (() => {
    try {
      return JSON.parse(sessionGet('pendingAcademy') ?? '{}') as { academyName?: string; ownerName?: string }
    } catch {
      return {}
    }
  })()
  const [f, setF] = useState({ academyName: saved.academyName ?? '', ownerName: saved.ownerName ?? auth.currentUser?.displayName ?? '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(() => sessionGet('pendingError'))
  const [tries, setTries] = useState(() => (sessionGet('pendingError') ? 1 : 0))
  // The sign-up form may still be creating the academy (the login exists a moment before the academy does).
  const [handoff, setHandoff] = useState(stillCreating)
  useEffect(() => {
    if (!handoff) return
    const id = setInterval(() => {
      if (stillCreating()) return
      setHandoff(false)
      const pending = sessionGet('pendingError')
      if (pending) (setErr(pending), setTries(1))
    }, 250)
    return () => clearInterval(id)
  }, [handoff])
  if (handoff) {
    return (
      <div data-testid="finish-creating" className="flex min-h-full items-center justify-center bg-[#0f1430] text-white">
        <div className="flex items-center gap-3 text-lg font-semibold"><span className="h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white" />{lang === 'ko' ? '학원을 만드는 중…' : 'Creating your academy…'}</div>
      </div>
    )
  }

  const create = async () => {
    setBusy(true)
    setErr(null)
    try {
      await createAcademy({ academyName: f.academyName.trim(), ownerName: f.ownerName.trim(), timezone: deviceTz() })
      sessionRemove('pendingAcademy')
      await refresh()
    } catch (e) {
      setErr(friendlyError(e, t))
      setTries((n) => n + 1)
      setBusy(false)
    }
  }
  const field = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-base outline-none focus:border-orange-400'
  const ok = f.academyName.trim().length > 1 && f.ownerName.trim().length > 0
  // A one-click (invite) login that isn't linked to any academy: never ask a family to "set up an academy".
  if (auth.currentUser?.isAnonymous && !profileError) {
    const ko = lang === 'ko'
    return (
      <div data-testid="guest-no-academy" className="flex min-h-full items-center justify-center bg-[#0f1430] p-5">
        <div className="w-[min(440px,100%)] rounded-2xl bg-white p-6 text-slate-800 shadow-2xl">
          <div className="mb-4 flex items-center gap-2 font-extrabold"><Logo /> Academy World</div>
          <h1 className="text-xl font-bold">{ko ? '이 기기는 아직 학원에 연결되지 않았어요' : 'This device isn’t linked to an academy yet'}</h1>
          <p className="mt-1 text-sm text-slate-600">{ko ? '학원에서 받은 초대 링크나 QR 카드를 다시 열어 주세요. 링크가 이미 사용되었다면 학원에 새 링크를 요청하세요.' : 'Open the invite link or QR card from your academy again. If the link was already used, ask your academy for a new one.'}</p>
          <div className="mt-5 flex justify-end gap-2">
            <button data-testid="guest-home" onClick={() => void (auth.currentUser?.delete() ?? Promise.resolve()).catch(() => signOut(auth)).finally(() => location.assign('/'))} className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-bold text-white">{ko ? '홈으로' : 'Go to the home page'}</button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div data-testid="finish-setup" className="flex min-h-full items-center justify-center bg-[#0f1430] p-5">
      <div className="w-[min(440px,100%)] rounded-2xl bg-white p-6 text-slate-800 shadow-2xl">
        <div className="mb-4 flex items-center gap-2 font-extrabold"><Logo /> Academy World</div>
        {profileError ? (
          <>
            <h1 className="text-xl font-bold">{L.offline}</h1>
            <p className="mt-1 text-sm text-slate-600">{L.offlineBody}</p>
            <div className="mt-5 flex justify-end gap-2">
              <button onClick={() => void signOut(auth)} className="rounded-lg px-3 py-2 text-sm text-slate-600">{L.signOut}</button>
              <button data-testid="finish-retry" onClick={() => location.reload()} className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-bold text-white">{L.retry}</button>
            </div>
          </>
        ) : (
          <form onSubmit={(e) => (e.preventDefault(), ok && !busy && void create())} className="space-y-2">
            <h1 className="text-xl font-bold">{L.title}</h1>
            <p className="text-sm text-slate-600">{L.body}</p>
            <input data-testid="finish-academy" aria-label={L.academy} placeholder={L.academy} autoComplete="organization" className={field} value={f.academyName} onChange={(e) => setF({ ...f, academyName: e.target.value })} />
            <input data-testid="finish-owner" aria-label={L.you} placeholder={L.you} autoComplete="name" className={field} value={f.ownerName} onChange={(e) => setF({ ...f, ownerName: e.target.value })} />
            {err && <div data-testid="finish-error" role="alert" className="text-sm text-red-600">{err}</div>}
            {tries > 0 && <div className="text-xs text-slate-500">{L.verify}</div>}
            <div className="text-xs text-slate-500">{L.invited}</div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" data-testid="finish-signout" onClick={() => void signOut(auth)} className="rounded-lg px-3 py-2 text-sm text-slate-600">{L.signOut}</button>
              <button data-testid="finish-create" disabled={!ok || busy} className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{busy ? L.creating : L.create}</button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
