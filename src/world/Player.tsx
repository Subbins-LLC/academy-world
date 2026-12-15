import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { moveWithCollision, planPath, roomAt, SPAWN, type RoomId, type Vec2 } from './layout'

const SPEED = 5
const CAMERA_OFFSET = new THREE.Vector3(0, 9, 9)

const KEY_DIRS: Record<string, Vec2> = {
  KeyW: [0, -1], ArrowUp: [0, -1],
  KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
}

function useHeldKeys() {
  const held = useRef(new Set<string>())
  useEffect(() => {
    const isTyping = (e: KeyboardEvent) => (e.target as HTMLElement)?.closest?.('input, textarea')
    const down = (e: KeyboardEvent) => {
      if (KEY_DIRS[e.code] && !isTyping(e)) {
        held.current.add(e.code)
        e.preventDefault()
      }
    }
    const up = (e: KeyboardEvent) => held.current.delete(e.code)
    const clear = () => held.current.clear()
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', clear)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', clear)
    }
  }, [])
  return held
}

/** Blockout avatar: plain shapes, with an idle bob and a leg/arm swing while walking. */
function BlockAvatar({ walkRef }: { walkRef: React.RefObject<number> }) {
  const legL = useRef<THREE.Mesh>(null)
  const legR = useRef<THREE.Mesh>(null)
  const armL = useRef<THREE.Mesh>(null)
  const armR = useRef<THREE.Mesh>(null)
  const body = useRef<THREE.Group>(null)
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    const walking = walkRef.current ?? 0
    const swing = Math.sin(t * 10) * 0.6 * walking
    if (legL.current) legL.current.rotation.x = swing
    if (legR.current) legR.current.rotation.x = -swing
    if (armL.current) armL.current.rotation.x = -swing
    if (armR.current) armR.current.rotation.x = swing
    if (body.current) body.current.position.y = walking ? Math.abs(Math.sin(t * 10)) * 0.06 : Math.sin(t * 2) * 0.02
  })
  return (
    <group ref={body}>
      <mesh ref={legL} position={[-0.13, 0.4, 0]} castShadow>
        <boxGeometry args={[0.18, 0.7, 0.2]} />
        <meshStandardMaterial color="#334c80" flatShading />
      </mesh>
      <mesh ref={legR} position={[0.13, 0.4, 0]} castShadow>
        <boxGeometry args={[0.18, 0.7, 0.2]} />
        <meshStandardMaterial color="#334c80" flatShading />
      </mesh>
      <mesh position={[0, 1.05, 0]} castShadow>
        <boxGeometry args={[0.5, 0.65, 0.3]} />
        <meshStandardMaterial color="#e8623a" flatShading />
      </mesh>
      <mesh ref={armL} position={[-0.33, 1.05, 0]} castShadow>
        <boxGeometry args={[0.13, 0.6, 0.15]} />
        <meshStandardMaterial color="#e8623a" flatShading />
      </mesh>
      <mesh ref={armR} position={[0.33, 1.05, 0]} castShadow>
        <boxGeometry args={[0.13, 0.6, 0.15]} />
        <meshStandardMaterial color="#e8623a" flatShading />
      </mesh>
      <mesh position={[0, 1.6, 0]} castShadow>
        <icosahedronGeometry args={[0.25, 0]} />
        <meshStandardMaterial color="#f2c9a0" flatShading />
      </mesh>
      {/* nose so you can see which way the avatar faces */}
      <mesh position={[0, 1.6, 0.24]}>
        <boxGeometry args={[0.06, 0.06, 0.08]} />
        <meshStandardMaterial color="#d9a77c" />
      </mesh>
    </group>
  )
}

export function Player({ target, onRoomChange }: { target: Vec2 | null; onRoomChange: (r: RoomId) => void }) {
  const group = useRef<THREE.Group>(null)
  const pos = useRef<Vec2>(SPAWN)
  const path = useRef<Vec2[]>([])
  const walking = useRef(0)
  const room = useRef<RoomId | null>(null)
  const held = useHeldKeys()
  const { camera } = useThree()

  // New click target -> new path through doorways
  useEffect(() => {
    if (target) path.current = planPath(pos.current, target)
  }, [target])

  // Dev-only hook for the automated browser check (scripts/browser-check.ts). Not in production builds.
  useEffect(() => {
    if (!import.meta.env.DEV) return
    ;(window as unknown as { __academy: unknown }).__academy = {
      pos: () => [...pos.current],
      room: () => roomAt(pos.current[0], pos.current[1]),
    }
  }, [])

  useEffect(() => {
    camera.position.set(SPAWN[0] + CAMERA_OFFSET.x, CAMERA_OFFSET.y, SPAWN[1] + CAMERA_OFFSET.z)
    camera.lookAt(SPAWN[0], 0, SPAWN[1])
  }, [camera])

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05)
    let dx = 0
    let dz = 0
    for (const code of held.current) {
      dx += KEY_DIRS[code][0]
      dz += KEY_DIRS[code][1]
    }
    if (dx || dz) {
      path.current = [] // keyboard overrides click-to-move
      const len = Math.hypot(dx, dz)
      dx = (dx / len) * SPEED * dt
      dz = (dz / len) * SPEED * dt
    } else if (path.current.length) {
      const [tx, tz] = path.current[0]
      const ex = tx - pos.current[0]
      const ez = tz - pos.current[1]
      const d = Math.hypot(ex, ez)
      if (d < 0.1) path.current.shift()
      else {
        const s = Math.min(SPEED * dt, d)
        dx = (ex / d) * s
        dz = (ez / d) * s
      }
    }

    const before = pos.current
    pos.current = moveWithCollision(before, dx, dz)
    const moved = Math.hypot(pos.current[0] - before[0], pos.current[1] - before[1])
    if ((dx || dz) && moved < 1e-4) path.current = [] // blocked: give up on the click target
    walking.current = moved > 1e-4 ? 1 : 0

    const g = group.current
    if (g) {
      g.position.set(pos.current[0], 0, pos.current[1])
      if (moved > 1e-4) {
        const want = Math.atan2(pos.current[0] - before[0], pos.current[1] - before[1])
        let diff = want - g.rotation.y
        diff = Math.atan2(Math.sin(diff), Math.cos(diff))
        g.rotation.y += diff * Math.min(1, dt * 12)
      }
    }

    // Follow camera
    const goal = new THREE.Vector3(pos.current[0], 0, pos.current[1]).add(CAMERA_OFFSET)
    camera.position.lerp(goal, Math.min(1, dt * 4))
    camera.lookAt(camera.position.x - CAMERA_OFFSET.x, 0.8, camera.position.z - CAMERA_OFFSET.z)

    const r = roomAt(pos.current[0], pos.current[1])
    if (r && r !== room.current) {
      room.current = r
      onRoomChange(r)
    }
  })

  return (
    <group ref={group}>
      <BlockAvatar walkRef={walking} />
    </group>
  )
}
