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
const positions = new Map<string, { v: THREE.Vector3; max: number }>()
const tmp = new THREE.Vector3()

/** Inside the Canvas: projects every label to the screen. */
export function LabelProjector() {
  const { camera, size } = useThree()
  useFrame(() => {
    for (const [id, el] of elements) {
      const p = positions.get(id)
      if (!p) continue
      const dist = camera.position.distanceTo(p.v)
      tmp.copy(p.v).project(camera)
      const visible = tmp.z < 1 && dist < p.max && Math.abs(tmp.x) < 1.2 && Math.abs(tmp.y) < 1.2
      el.style.display = visible ? '' : 'none'
      if (!visible) continue
      const x = (tmp.x * 0.5 + 0.5) * size.width
      const y = (-tmp.y * 0.5 + 0.5) * size.height
      el.style.transform = `translate(-50%, -100%) translate(${x}px, ${y}px)`
      el.style.zIndex = String(Math.round(1000 - dist * 10))
    }
  })
  return null
}

/** Outside the Canvas: the label elements. `isolate` keeps their z-index inside this layer, so panels and the HUD stay on top. */
export function LabelLayer({ labels }: { labels: LabelSpec[] }) {
  return (
    <div className="pointer-events-none absolute inset-0 isolate overflow-hidden">
      {labels.map((l) => {
        positions.set(l.id, { v: new THREE.Vector3(...l.at), max: l.maxDistance ?? 60 })
        return (
          <div
            key={l.id}
            data-label={l.id}
            ref={(el) => {
              if (el) elements.set(l.id, el)
              else elements.delete(l.id)
            }}
            className="absolute left-0 top-0 select-none whitespace-nowrap"
            style={{ display: 'none', visibility: l.hidden ? 'hidden' : 'visible' }}
          >
            {l.content}
          </div>
        )
      })}
    </div>
  )
}
