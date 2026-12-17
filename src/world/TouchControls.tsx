import { useEffect, useRef, useState } from 'react'
import { touch } from './touch'

const DEAD = 10 // px around the centre that don't move the student

/**
 * On-screen joystick for tablets and phones (SPEC Phase 16). Drag anywhere on the pad (or press one of the four
 * directions) to walk; the further from the centre, the faster. Tap-to-move on the ground works too.
 */
export function TouchControls() {
  const [show, setShow] = useState(false)
  const pad = useRef<HTMLDivElement>(null)
  const [knob, setKnob] = useState<{ x: number; y: number } | null>(null)
  useEffect(() => {
    const check = () => setShow(matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window)
    check()
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [])
  if (!show) return null

  const stop = () => {
    touch.x = 0
    touch.z = 0
    setKnob(null)
  }
  const fromPointer = (e: React.PointerEvent) => {
    const el = pad.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const cx = r.left + r.width / 2
    const cy = r.top + r.height / 2
    const dx = e.clientX - cx
    const dy = e.clientY - cy
    const d = Math.hypot(dx, dy)
    if (d < DEAD) {
      touch.x = 0
      touch.z = 0
      setKnob(null)
      return
    }
    const max = r.width * 0.36
    const k = Math.min(1, d / max)
    const mag = 0.35 + 0.65 * k // slight pushes still walk, a full push walks at full speed
    touch.x = (dx / d) * mag
    touch.z = (dy / d) * mag
    setKnob({ x: (dx / d) * Math.min(d, max), y: (dy / d) * Math.min(d, max) })
  }
  const onDown = (e: React.PointerEvent) => {
    e.preventDefault()
    const btn = (e.target as HTMLElement).closest?.('[data-dir]') as HTMLElement | null
    if (btn) {
      // A direction button: straight up/down/left/right at full speed, wherever on the button you press.
      const [x, z] = btn.dataset.dir!.split(',').map(Number)
      touch.x = x
      touch.z = z
      const r = pad.current!.getBoundingClientRect()
      setKnob({ x: x * r.width * 0.3, y: z * r.width * 0.3 })
    } else {
      fromPointer(e)
    }
    try {
      pad.current?.setPointerCapture?.(e.pointerId)
    } catch {
      /* synthetic or already-released pointer: button press still works without capture */
    }
  }
  const onMove = (e: React.PointerEvent) => {
    if (!pad.current?.hasPointerCapture?.(e.pointerId)) return // only while a finger is held on the pad
    // Dragging from a direction button turns into free dragging as soon as the finger moves.
    fromPointer(e)
  }

  const seg = 'pointer-events-none absolute flex items-center justify-center text-xl font-bold text-slate-600 select-none'
  const ring = 'short:h-32 short:w-32 h-40 w-40'
  const knobSize = 'short:h-12 short:w-12 h-14 w-14'
  return (
    <div data-testid="touch-controls" data-hud-block
      className={`pointer-events-auto absolute bottom-[calc(4.5rem+var(--dock,0px)+env(safe-area-inset-bottom))] left-4 touch-none rounded-full bg-white/45 shadow-lg ring-2 ring-white/80 backdrop-blur short:bottom-2 short:left-2 ${ring}`}
      ref={pad} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}>
      {/* Four direction zones (top, left, right, bottom) with a small gap-free layout; the whole pad also drags. */}
      <button data-testid="pad-up" data-dir="0,-1" aria-label="Walk forward" className={`${seg} inset-x-0 top-0 h-1/3`}>▲</button>
      <button data-testid="pad-left" data-dir="-1,0" aria-label="Walk left" className={`${seg} bottom-1/3 left-0 top-1/3 w-1/3`}>◀</button>
      <button data-testid="pad-right" data-dir="1,0" aria-label="Walk right" className={`${seg} bottom-1/3 right-0 top-1/3 w-1/3`}>▶</button>
      <button data-testid="pad-down" data-dir="0,1" aria-label="Walk back" className={`${seg} inset-x-0 bottom-0 h-1/3`}>▼</button>
      {/* the thumb knob */}
      <span aria-hidden="true"
        className={`pointer-events-none absolute left-1/2 top-1/2 -ml-[1.75rem] -mt-[1.75rem] grid place-items-center rounded-full bg-white/90 text-[10px] font-bold text-slate-400 shadow-md ring-1 ring-slate-200 transition-transform duration-75 short:-ml-6 short:-mt-6 ${knobSize}`}
        style={knob ? { transform: `translate(${knob.x}px, ${knob.y}px)` } : undefined}>
        <span className="h-2.5 w-2.5 rounded-full bg-indigo-500/70" />
      </span>
    </div>
  )
}
