// Screen-space labels pinned to 3D positions (room names, the "AI teacher" badge, staff speech bubbles).
// The DOM lives outside the Canvas; a projector inside the Canvas moves each label every frame (no React re-renders).
import { useFrame, useThree } from '@react-three/fiber'
import type { ReactNode } from 'react'
import * as THREE from 'three'

export interface LabelSpec {
  id: string
  /** world position [x, y, z] */
  at: [number, number, number]
  content: ReactNode
  /** hide when farther than this from the camera */
  maxDistance?: number
  hidden?: boolean
}

const elements = new Map<string, HTMLDivElement>()
const positions = new Map<string, { v: THREE.Vector3; max: number; hidden: boolean }>()
const tmp = new THREE.Vector3()

/** Inside the Canvas: projects every label to the screen. */
export function LabelProjector() {
  const { camera, size } = useThree()
  useFrame(() => {
    // Screen boxes of the HUD (cards and buttons): a label never shows underneath them.
    const blocks = Array.from(document.querySelectorAll<HTMLElement>('[data-hud-block]')).map((b) => b.getBoundingClientRect())
    const root = document.querySelector('[data-label-layer]')?.getBoundingClientRect()
    for (const [id, el] of elements) {
      const p = positions.get(id)
      if (!p) continue
      const dist = camera.position.distanceTo(p.v)
      tmp.copy(p.v).project(camera)
      let visible = !p.hidden && tmp.z < 1 && dist < p.max && Math.abs(tmp.x) < 1.1 && tmp.y > -1 && tmp.y < 1
      let x = 0
      let y = 0
      if (visible) {
        // Nudge sideways so a room name near the edge is shown whole, not cut off.
        const w = el.offsetWidth
        const h = el.offsetHeight
        const half = w / 2 + 6
        x = THREE.MathUtils.clamp((tmp.x * 0.5 + 0.5) * size.width, half, Math.max(half, size.width - half))
        y = (-tmp.y * 0.5 + 0.5) * size.height
        if (y - h < 2) visible = false // would stick out past the top edge
        else if (root) {
          const L = root.left + x - w / 2, R = L + w, B = root.top + y, T = B - h
          if (blocks.some((r) => L < r.right && R > r.left && T < r.bottom && B > r.top)) visible = false
        }
      }
      // Hide with visibility, not display: a display:none label measures 0 wide, so the HUD-overlap test
      // above would pass and the label would flash on and off under a HUD card every frame.
      el.style.visibility = visible ? 'visible' : 'hidden'
      if (!visible) continue
      el.style.transform = `translate(-50%, -100%) translate(${x}px, ${y}px)`
      el.style.zIndex = String(Math.round(1000 - dist * 10))
    }
  })
  return null
}

/** Outside the Canvas: the label elements. `isolate` keeps their z-index inside this layer, so panels and the HUD stay on top. */
export function LabelLayer({ labels }: { labels: LabelSpec[] }) {
  return (
    <div data-label-layer className="pointer-events-none absolute inset-0 isolate overflow-hidden">
      {labels.map((l) => {
        positions.set(l.id, { v: new THREE.Vector3(...l.at), max: l.maxDistance ?? 60, hidden: Boolean(l.hidden) })
        return (
          <div
            key={l.id}
            data-label={l.id}
            ref={(el) => {
              if (el) elements.set(l.id, el)
              else elements.delete(l.id)
            }}
            className="absolute left-0 top-0 select-none whitespace-nowrap"
            style={{ visibility: 'hidden' }}
          >
            {l.content}
          </div>
        )
      })}
    </div>
  )
}
