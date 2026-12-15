import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import * as THREE from 'three'
import type { Vec2 } from './layout'

/**
 * Soft glowing rings where the player should go next. Cheap: 3 meshes, no textures, no shadows.
 * `tall`: the destination is in another room, so a light column rises well above the walls to be seen from afar.
 */
export function Beacon({ at, tall = false, color = '#ffb347' }: { at: Vec2; tall?: boolean; color?: string }) {
  const ring = useRef<THREE.Mesh>(null)
  const ring2 = useRef<THREE.Mesh>(null)
  const column = useRef<THREE.Mesh>(null)
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    // Two rings ripple outward one after the other; the column breathes.
    for (const [m, off] of [[ring.current, 0], [ring2.current, 0.5]] as const) {
      if (!m) continue
      const k = (t * 0.6 + off) % 1
      m.scale.setScalar(0.6 + k * 1.1)
      ;(m.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - k)
    }
    if (column.current) (column.current.material as THREE.MeshBasicMaterial).opacity = 0.16 + 0.06 * Math.sin(t * 2.4)
  })
  return (
    <group position={[at[0], 0.03, at[1]]}>
      <mesh ref={ring} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[0.7, 0.82, 48]} />
        <meshBasicMaterial color={color} transparent depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh ref={ring2} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[0.7, 0.82, 48]} />
        <meshBasicMaterial color={color} transparent depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh ref={column} position-y={tall ? 3.5 : 1.6} visible={tall}>
        <cylinderGeometry args={[0.55, 0.75, tall ? 7 : 3.2, 32, 1, true]} />
        <meshBasicMaterial color={color} transparent depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
    </group>
  )
}
