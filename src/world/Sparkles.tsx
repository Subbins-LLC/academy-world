import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'

/** A short burst of little stars at a point: the reaction when Ms. Kim praises a sentence (SPEC Phase 14). */
export function PraiseSparkles({ at, burstAt }: { at: [number, number, number]; burstAt: React.RefObject<number> }) {
  const group = useRef<THREE.Group>(null)
  const parts = useMemo(
    () =>
      Array.from({ length: 14 }, () => ({
        dir: new THREE.Vector3((Math.random() - 0.5) * 1.6, 0.6 + Math.random() * 1.2, (Math.random() - 0.5) * 1.6).normalize(),
        speed: 0.8 + Math.random() * 1.2,
        size: 0.03 + Math.random() * 0.04,
        spin: Math.random() * Math.PI,
      })),
    [],
  )
  useFrame(({ clock }) => {
    const g = group.current
    if (!g) return
    const t = (performance.now() - (burstAt.current ?? 0)) / 1000
    const visible = t >= 0 && t < 1.1
    g.visible = visible
    if (!visible) return
    g.children.forEach((m, i) => {
      const p = parts[i]
      m.position.copy(p.dir).multiplyScalar(p.speed * t * 1.4)
      m.position.y -= 0.5 * t * t // a little gravity
      m.rotation.z = p.spin + t * 6
      const s = (m as THREE.Mesh).scale
      s.setScalar(p.size * (1 - t / 1.1) * 40)
    })
    void clock
  })
  return (
    <group ref={group} position={at} visible={false}>
      {parts.map((p, i) => (
        <mesh key={i} scale={p.size * 40}>
          <circleGeometry args={[1, 5]} />
          <meshBasicMaterial color="#ffd94a" transparent opacity={0.95} depthWrite={false} />
        </mesh>
      ))}
    </group>
  )
}
