import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'

/** Read-only for the automated checks: how large a sparkle is drawn right now (metres). */
export const sparkleStats = { active: false, maxRadius: 0, peakRadius: 0, bursts: 0, lastBurstAt: 0 }

/** A short burst of little stars at a point: the reaction when Ms. Kim praises a sentence (SPEC Phase 14). */
export function PraiseSparkles({ at, burstAt }: { at: [number, number, number]; burstAt: React.RefObject<number> }) {
  const group = useRef<THREE.Group>(null)
  const parts = useMemo(
    () =>
      Array.from({ length: 14 }, () => ({
        // Spread up and out from her shoulders, never straight into the camera.
        dir: new THREE.Vector3((Math.random() - 0.5) * 1.3, 0.7 + Math.random() * 0.9, -0.25 + (Math.random() - 0.5) * 0.5).normalize(),
        speed: 0.5 + Math.random() * 0.7,
        size: 0.016 + Math.random() * 0.018, // star radius in metres (3–7 cm across)
        spin: Math.random() * Math.PI,
      })),
    [],
  )
  useFrame(({ clock }) => {
    const g = group.current
    if (!g) return
    const started = burstAt.current ?? 0
    if (started !== sparkleStats.lastBurstAt) {
      // A new praise burst: reset the record the automated check reads.
      sparkleStats.lastBurstAt = started
      sparkleStats.peakRadius = 0
      if (started > 0) sparkleStats.bursts++
    }
    const t = (performance.now() - started) / 1000
    const visible = t >= 0 && t < 1.1
    g.visible = visible
    sparkleStats.active = visible
    if (!visible) {
      sparkleStats.maxRadius = 0
      return
    }
    let maxR = 0
    g.children.forEach((m, i) => {
      const p = parts[i]
      m.position.copy(p.dir).multiplyScalar(p.speed * t * 0.55)
      m.position.y -= 0.3 * t * t // a little gravity
      m.rotation.z = p.spin + t * 6
      const s = p.size * (1 - t / 1.1)
      maxR = Math.max(maxR, s)
      ;(m as THREE.Mesh).scale.setScalar(s)
      ;((m as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.95 * (1 - t / 1.1)
    })
    sparkleStats.maxRadius = maxR
    sparkleStats.peakRadius = Math.max(sparkleStats.peakRadius, maxR)
    void clock
  })
  return (
    <group ref={group} position={at} visible={false}>
      {parts.map((p, i) => (
        <mesh key={i} scale={p.size}>
          <circleGeometry args={[1, 5]} />
          <meshBasicMaterial color="#ffd94a" transparent opacity={0.95} depthWrite={false} />
        </mesh>
      ))}
    </group>
  )
}
