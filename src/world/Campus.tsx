import type { ThreeEvent } from '@react-three/fiber'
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
