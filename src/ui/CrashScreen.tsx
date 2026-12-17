import { Component, type ReactNode } from 'react'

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
  return /dynamically imported module|Importing a module script failed|error loading dynamically|ChunkLoadError|Failed to fetch/i.test(String((e as Error)?.message ?? e))
}

const TEXT = {
  en: {
    title: 'Something went wrong',
    body: 'Academy World hit a problem it could not recover from. Your lessons and progress are saved.',
    noGl: '3D is turned off in this browser',
    noGlBody: 'Academy World needs 3D graphics (WebGL). Turn off Lockdown Mode on iPhone or iPad, or turn on hardware acceleration in your browser settings, or try Chrome, Safari or Edge.',
    reload: 'Reload',
    home: 'Home page',
  },
  ko: {
    title: '문제가 생겼어요',
    body: '아카데미 월드에서 복구할 수 없는 문제가 생겼어요. 수업과 진도는 저장되어 있어요.',
    noGl: '이 브라우저에서 3D가 꺼져 있어요',
    noGlBody: '아카데미 월드는 3D 그래픽(WebGL)이 필요해요. iPhone/iPad의 차단 모드를 끄거나, 브라우저 설정에서 하드웨어 가속을 켜거나, Chrome·Safari·Edge로 열어 주세요.',
    reload: '새로고침',
    home: '홈페이지',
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
    if (isStaleChunk(error) && !sessionStorage.getItem('aw-reloaded')) {
      sessionStorage.setItem('aw-reloaded', '1')
      location.reload()
    }
  }

  render() {
    if (!this.state.error) return this.props.children
    const L = TEXT[(localStorage.getItem('lang') as 'en' | 'ko') === 'ko' ? 'ko' : 'en']
    const noGl = !hasWebGL()
    return (
      <div data-testid="crash-screen" className="flex min-h-full items-center justify-center bg-slate-950 p-6 text-white">
        <div className="max-w-md text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-2xl" aria-hidden>{noGl ? '🖥️' : '⚠️'}</div>
          <h1 className="text-xl font-bold">{noGl ? L.noGl : L.title}</h1>
          <p className="mt-2 text-sm text-slate-300">{noGl ? L.noGlBody : L.body}</p>
          <div className="mt-6 flex justify-center gap-3">
            <button onClick={() => location.reload()} className="rounded-xl bg-amber-400 px-5 py-2.5 font-semibold text-slate-950 hover:bg-amber-300">{L.reload}</button>
            <a href="/" className="rounded-xl bg-white/10 px-5 py-2.5 font-semibold hover:bg-white/20">{L.home}</a>
          </div>
        </div>
      </div>
    )
  }
}
