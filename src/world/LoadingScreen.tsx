import { useProgress } from '@react-three/drei'
import { useEffect, useState } from 'react'
import { useT } from '../lib/i18n'

/**
 * Covers the 3D view until the models are in, so nobody sees an empty sky. It sits under the HUD (no z-index, and the
 * HUD comes later in the page), so the buttons and panels already work while the campus loads.
 */
export function LoadingScreen({ ready }: { ready: boolean }) {
  const { t } = useT()
  const { progress } = useProgress()
  const [gone, setGone] = useState(false)
  useEffect(() => {
    if (!ready) return
    const id = setTimeout(() => setGone(true), 450) // let the fade finish
    return () => clearTimeout(id)
  }, [ready])
  if (gone) return null
  const pct = ready ? 100 : Math.max(8, Math.round(progress))
  return (
    <div data-testid="campus-loading" className={`absolute inset-0 flex flex-col items-center justify-center gap-5 bg-gradient-to-b from-sky-200 to-emerald-100 transition-opacity duration-400 ${ready ? 'pointer-events-none opacity-0' : 'opacity-100'}`}>
      <div className="grid h-16 w-16 animate-bounce place-items-center rounded-2xl bg-orange-500 text-3xl shadow-lg">🏫</div>
      <div className="text-xl font-extrabold text-slate-800">{t('openingCampus')}</div>
      <div className="h-2 w-64 overflow-hidden rounded-full bg-white/70 shadow-inner">
        <div className="h-full rounded-full bg-orange-500 transition-all duration-300" style={{ width: `${pct}%` }} />
      </div>
      <div className="max-w-xs text-center text-sm text-slate-600">{t('loadingTip')}</div>
    </div>
  )
}

/** Mounted inside the same Suspense boundary as the models: its effect runs once they have all loaded. */
export function SceneReady({ onReady }: { onReady: () => void }) {
  useEffect(() => onReady(), [onReady])
  return null
}
