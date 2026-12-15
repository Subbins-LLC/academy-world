import { useEffect, useState } from 'react'
import { touch } from './touch'

/** On-screen d-pad for tablets and phones (SPEC Phase 16). Tap-to-move works on touch already. */
export function TouchControls() {
  const [show, setShow] = useState(false)
  useEffect(() => {
    const check = () => setShow(matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window)
    check()
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [])
  if (!show) return null
  const press = (x: number, z: number) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault()
      touch.x = x
      touch.z = z
    },
    onPointerUp: () => (touch.x = 0, touch.z = 0),
    onPointerLeave: () => (touch.x = 0, touch.z = 0),
    onPointerCancel: () => (touch.x = 0, touch.z = 0),
  })
  const btn = 'pointer-events-auto flex h-14 w-14 short:h-11 short:w-11 short:text-xl select-none items-center justify-center rounded-2xl bg-white/85 text-2xl shadow active:bg-white'
  return (
    <div data-testid="touch-controls" data-hud-block className="pointer-events-none absolute bottom-[calc(5rem+env(safe-area-inset-bottom))] left-4 grid grid-cols-3 gap-1 short:bottom-2 short:left-2">
      <span />
      <button data-testid="pad-up" className={btn} {...press(0, -1)}>▲</button>
      <span />
      <button data-testid="pad-left" className={btn} {...press(-1, 0)}>◀</button>
      <span />
      <button data-testid="pad-right" className={btn} {...press(1, 0)}>▶</button>
      <span />
      <button data-testid="pad-down" className={btn} {...press(0, 1)}>▼</button>
      <span />
    </div>
  )
}
