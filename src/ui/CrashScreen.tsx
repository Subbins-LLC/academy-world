import { Component, type ReactNode } from 'react'
import { localGet, sessionGet, sessionPersists, sessionSet } from '../lib/storage'
import { signOut } from 'firebase/auth'
import { auth } from '../lib/firebase'

// Last line of defence: anything that throws while drawing the app shows a calm, bilingual screen
// with a way forward instead of a blank white page.

function hasWebGL() {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') ?? c.getContext('webgl'))
  } catch {
    return false
  }
}

/** A lazy code file that 404s after a deploy (an old tab asking for last version's file). */
function isStaleChunk(e: unknown) {
  // Only real code-file failures (a plain "Failed to fetch" from an API call is not a reason to reload).
  return /dynamically imported module|Importing a module script failed|error loading dynamically|ChunkLoadError|Loading chunk \d+ failed/i.test(String((e as Error)?.message ?? e))
}

const TEXT = {
  en: {
    title: 'Something went wrong',
    body: 'Academy World hit a problem it could not recover from. Lessons that were already finished are saved.',
    noGl: '3D is turned off in this browser',
    noGlBody: 'The campus needs 3D graphics (WebGL), which this browser or device isn’t providing right now. Try another browser or device, or turn on hardware acceleration in your browser’s settings. The public pages work without 3D.',
    reload: 'Reload',
    home: 'Home page',
    signOut: 'Sign out',
    pricing: 'Pricing',
    contact: 'Contact us',
  },
  ko: {
    title: '문제가 생겼어요',
    body: '아카데미 월드에서 복구할 수 없는 문제가 생겼어요. 이미 끝낸 수업은 저장되어 있어요.',
    noGl: '이 브라우저에서 3D가 꺼져 있어요',
    noGlBody: '캠퍼스는 3D 그래픽(WebGL)이 필요한데, 지금 이 브라우저나 기기에서는 쓸 수 없어요. 다른 브라우저나 기기로 열거나, 브라우저 설정에서 하드웨어 가속을 켜 보세요. 공개 페이지는 3D 없이도 볼 수 있어요.',
    reload: '새로고침',
    home: '홈페이지',
    signOut: '로그아웃',
    pricing: '요금',
    contact: '문의하기',
  },
}

export class CrashBoundary extends Component<{ children: ReactNode }, { error: unknown }> {
  state = { error: null as unknown }

  static getDerivedStateFromError(error: unknown) {
    return { error }
  }

  componentDidCatch(error: unknown) {
    console.error('[academy-world] crash', error)
    // An old tab after a deploy: reload once to pick up the new version (guarded against loops).
    // Only when online and when the one-time guard can actually be remembered (otherwise it could loop).
    if (isStaleChunk(error) && navigator.onLine !== false && sessionPersists() && !sessionGet('aw-reloaded')) {
      sessionSet('aw-reloaded', '1')
      location.reload()
    }
  }

  render() {
    if (!this.state.error) return this.props.children
    const L = TEXT[/^ko/i.test(localGet('lang') ?? '') ? 'ko' : 'en']
    const signedIn = (() => { try { return !!auth.currentUser } catch { return false } })()
    const noGl = !hasWebGL()
    return (
      <div data-testid="crash-screen" className="flex min-h-full items-center justify-center bg-slate-950 p-6 text-white">
        <div className="max-w-md text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-2xl" aria-hidden>{noGl ? '🖥️' : '⚠️'}</div>
          <h1 className="text-xl font-bold">{noGl ? L.noGl : L.title}</h1>
          <p className="mt-2 text-sm text-slate-300">{noGl ? L.noGlBody : L.body}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {!noGl && <button onClick={() => location.reload()} className="rounded-xl bg-amber-400 px-5 py-2.5 font-semibold text-slate-950 hover:bg-amber-300">{L.reload}</button>}
            {/* Signed in, "Home" would open the same campus again: offer the public pages and signing out instead. */}
            {signedIn ? (
              <>
                <a href="/pricing" className="rounded-xl bg-white/10 px-5 py-2.5 font-semibold hover:bg-white/20">{L.pricing}</a>
                <a href="/contact" className="rounded-xl bg-white/10 px-5 py-2.5 font-semibold hover:bg-white/20">{L.contact}</a>
                <button data-testid="crash-signout" onClick={() => void signOut(auth).catch(() => undefined).finally(() => location.assign('/'))} className="rounded-xl bg-white/10 px-5 py-2.5 font-semibold hover:bg-white/20">{L.signOut}</button>
              </>
            ) : (
              <a href="/" className="rounded-xl bg-white/10 px-5 py-2.5 font-semibold hover:bg-white/20">{L.home}</a>
            )}
          </div>
        </div>
      </div>
    )
  }
}
