import { useFrame, type ThreeEvent } from '@react-three/fiber'
import type * as THREE from 'three'
import { useRef } from 'react'
import { playerState } from './Player'
import { DOORS } from './layout'
import { PROPS, ROOMS, WALL_HEIGHT, WALLS, type Rect, type RoomId } from './layout'

const size = (r: Rect) => [r.maxX - r.minX, r.maxZ - r.minZ] as const
const center = (r: Rect) => [(r.minX + r.maxX) / 2, (r.minZ + r.maxZ) / 2] as const

function Block({ rect, height, color }: { rect: Rect; height: number; color: string }) {
  const [w, d] = size(rect)
  const [x, z] = center(rect)
  return (
    <mesh position={[x, height / 2, z]} castShadow receiveShadow>
      <boxGeometry args={[w, height, d]} />
      <meshStandardMaterial color={color} flatShading />
    </mesh>
  )
}

function Tree({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.5, 0]} castShadow>
        <cylinderGeometry args={[0.15, 0.2, 1, 6]} />
        <meshStandardMaterial color="#7a5230" flatShading />
      </mesh>
      <mesh position={[0, 1.5, 0]} castShadow>
        <coneGeometry args={[0.8, 1.6, 6]} />
        <meshStandardMaterial color="#3f8f4a" flatShading />
      </mesh>
    </group>
  )
}

// Doorways that swing open as the player walks up to them (Phase 14). Each swings into its room,
// which is worked out from the layout's own "inside" points.
function Door({ hinge, rotY, width, inside }: { hinge: [number, number]; rotY: number; width: number; inside: [number, number] }) {
  const leaf = useRef<THREE.Group | null>(null)
  const open = useRef(0)
  // Pick the swing direction that moves the far edge toward the room.
  const tipAt = (a: number): [number, number] => {
    const lx = width * Math.cos(a)
    const lz = -width * Math.sin(a)
    return [hinge[0] + lx * Math.cos(rotY) + lz * Math.sin(rotY), hinge[1] - lx * Math.sin(rotY) + lz * Math.cos(rotY)]
  }
  const d = (p: [number, number]) => Math.hypot(p[0] - inside[0], p[1] - inside[1])
  const sign = d(tipAt(1.3)) <= d(tipAt(-1.3)) ? 1 : -1
  useFrame((_, dt) => {
    const [x, z] = playerState.pos
    const near = Math.hypot(x - hinge[0] - (width / 2) * Math.cos(rotY), z - hinge[1] + (width / 2) * Math.sin(rotY)) < 2.8
    open.current += ((near ? 1 : 0) - open.current) * Math.min(1, dt * 6)
    if (leaf.current) leaf.current.rotation.y = sign * open.current * 1.35
    if (import.meta.env.DEV || location.search.includes('e2e')) doorState[`${hinge[0]},${hinge[1]}`] = open.current
  })
  return (
    <group position={[hinge[0], 0, hinge[1]]} rotation-y={rotY}>
      <group ref={leaf}>
        {/* a door leaf with a little window, so it reads as a door */}
        <mesh position={[width / 2, WALL_HEIGHT / 2, 0]} castShadow>
          <boxGeometry args={[width - 0.1, WALL_HEIGHT - 0.08, 0.05]} />
          <meshStandardMaterial color="#c98f55" roughness={0.65} />
        </mesh>
        <mesh position={[width / 2, WALL_HEIGHT * 0.62, 0.028]}>
          <boxGeometry args={[width * 0.42, WALL_HEIGHT * 0.28, 0.012]} />
          <meshStandardMaterial color="#cfe8ff" transparent opacity={0.75} roughness={0.1} />
        </mesh>
        <mesh position={[width * 0.86, WALL_HEIGHT * 0.48, 0.05]}>
          <sphereGeometry args={[0.045, 10, 10]} />
          <meshStandardMaterial color="#e8c25a" metalness={0.6} roughness={0.3} />
        </mesh>
      </group>
    </group>
  )
}

export const doorState: Record<string, number> = {}

const DOORWAYS = [
  { hinge: [-1.5, -6] as [number, number], rotY: 0, width: 3, inside: DOORS.classroom.inside },
  { hinge: [10, -0.5] as [number, number], rotY: -Math.PI / 2, width: 3, inside: DOORS.office.inside },
  { hinge: [-10, -0.5] as [number, number], rotY: -Math.PI / 2, width: 3, inside: DOORS.owner.inside },
  { hinge: [-1.5, 10] as [number, number], rotY: 0, width: 3, inside: DOORS.teachers.inside },
]

export function Campus({ onGroundClick }: { onGroundClick: (x: number, z: number) => void }) {
  const click = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    onGroundClick(e.point.x, e.point.z)
  }
  return (
    <group>
      {/* Grass around the campus; clicks outside rooms are ignored by the path planner */}
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.02, 0]} receiveShadow>
        <planeGeometry args={[80, 80]} />
        <meshStandardMaterial color="#7cbf6a" />
      </mesh>

      {(Object.keys(ROOMS) as RoomId[]).map((id) => {
        const { rect, floor } = ROOMS[id]
        const [w, d] = size(rect)
        const [x, z] = center(rect)
        return (
          <group key={id}>
            <mesh rotation-x={-Math.PI / 2} position={[x, id === 'courtyard' ? 0 : 0.01, z]} receiveShadow onPointerDown={click}>
              <planeGeometry args={[w, d]} />
              <meshStandardMaterial color={floor} />
            </mesh>
          </group>
        )
      })}

      {DOORWAYS.map((d, i) => (
        <Door key={i} hinge={d.hinge} rotY={d.rotY} width={d.width} inside={d.inside} />
      ))}
      {WALLS.map((w, i) => (
        <Block key={i} rect={w} height={WALL_HEIGHT} color="#f7f3ea" />
      ))}
      {PROPS.map((p, i) => (
        <Block key={i} rect={p.rect} height={p.height} color={p.color} />
      ))}

      {[
        [-8, 8],
        [8, 8],
        [-8, -4],
        [8, -4],
      ].map(([x, z]) => (
        <Tree key={`${x},${z}`} x={x} z={z} />
      ))}
    </group>
  )
}
