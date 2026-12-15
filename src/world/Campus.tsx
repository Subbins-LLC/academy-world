import { useFrame, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { useEffect, useMemo, useRef } from 'react'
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
  { hinge: [-9.5, -6] as [number, number], rotY: 0, width: 3, inside: DOORS.lunaRoom.inside },
  { hinge: [6.5, -6] as [number, number], rotY: 0, width: 3, inside: DOORS.maxRoom.inside },
  { hinge: [10, -0.5] as [number, number], rotY: -Math.PI / 2, width: 3, inside: DOORS.office.inside },
  { hinge: [-10, -0.5] as [number, number], rotY: -Math.PI / 2, width: 3, inside: DOORS.owner.inside },
  { hinge: [-1.5, 10] as [number, number], rotY: 0, width: 3, inside: DOORS.teachers.inside },
  { hinge: [-9.5, 10] as [number, number], rotY: 0, width: 3, inside: DOORS.library.inside },
  { hinge: [6.5, 10] as [number, number], rotY: 0, width: 3, inside: DOORS.lounge.inside },
]

/** All walls as one mesh (one draw call instead of ~60). */
function Walls() {
  const geo = useMemo(() => {
    const parts = WALLS.map((w) => {
      const [sx, sz] = size(w)
      const [cx, cz] = center(w)
      return new THREE.BoxGeometry(sx, WALL_HEIGHT, sz).translate(cx, WALL_HEIGHT / 2, cz)
    })
    return BufferGeometryUtils.mergeGeometries(parts, false)!
  }, [])
  useEffect(() => () => geo.dispose(), [geo])
  return (
    <mesh geometry={geo} castShadow receiveShadow>
      <meshStandardMaterial color="#f7f3ea" flatShading />
    </mesh>
  )
}

// A band of trees around the campus, so it sits in a landscape instead of floating on an empty lawn.
// Deterministic (no Math.random) so every visit looks the same. Two instanced draws for all of them.
const FOREST: { x: number; z: number; s: number }[] = (() => {
  const out: { x: number; z: number; s: number }[] = []
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < 140; i++) {
    const a = rnd() * Math.PI * 2
    // A rounded rectangle band just outside the walls (campus spans x -20..20, z -18..18)
    const r = 1 + rnd() * 0.55
    const x = Math.cos(a) * 27 * r
    const z = Math.sin(a) * 25 * r
    if (Math.abs(x) < 23 && Math.abs(z) < 21) continue
    out.push({ x, z, s: 0.9 + rnd() * 1.3 })
  }
  return out
})()

function Forest() {
  const [trunks, crowns] = useMemo(() => {
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.26, 1.2, 6).translate(0, 0.6, 0), new THREE.MeshStandardMaterial({ color: '#7a5230', flatShading: true }), FOREST.length)
    const crown = new THREE.InstancedMesh(new THREE.ConeGeometry(1.1, 2.6, 7).translate(0, 2.4, 0), new THREE.MeshStandardMaterial({ color: '#3f8f4a', flatShading: true }), FOREST.length)
    const m = new THREE.Matrix4()
    const greens = ['#3f8f4a', '#4a9a52', '#357a3f', '#5aa65e']
    FOREST.forEach((t, i) => {
      m.makeScale(t.s, t.s, t.s).setPosition(t.x, 0, t.z)
      trunk.setMatrixAt(i, m)
      crown.setMatrixAt(i, m)
      crown.setColorAt(i, new THREE.Color(greens[i % greens.length]))
    })
    // No shadows: they are mostly outside the shadow camera anyway, and it keeps the shadow pass cheap on iPads.
    for (const im of [trunk, crown]) im.computeBoundingSphere()
    return [trunk, crown]
  }, [])
  useEffect(() => () => [trunks, crowns].forEach((m) => m.dispose()), [trunks, crowns])
  return (
    <group>
      <primitive object={trunks} />
      <primitive object={crowns} />
    </group>
  )
}

/** The academy's own name on the building, above Ms. Kim's classroom door: the first thing you see. */
/** Shade a #rrggbb color: f < 0 darkens, f > 0 lightens. */
function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16)
  const ch = (v: number) => Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f)
  return `rgb(${ch(n >> 16)}, ${ch((n >> 8) & 255)}, ${ch(n & 255)})`
}
/** Relative brightness 0..1 of a #rrggbb color, to pick readable text on it. */
function brightness(hex: string): number {
  const n = parseInt(hex.slice(1), 16)
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
}

function AcademySign({ name, color }: { name: string; color: string }) {
  const tex = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 1600
    c.height = 200
    const g = c.getContext('2d')!
    const grad = g.createLinearGradient(0, 0, 0, 200)
    const base = /^#[0-9a-f]{6}$/i.test(color) ? color : '#f97316'
    grad.addColorStop(0, shade(base, 0.15))
    grad.addColorStop(1, shade(base, -0.12))
    g.fillStyle = grad
    g.beginPath()
    g.roundRect(0, 0, 1600, 200, 40)
    g.fill()
    g.fillStyle = brightness(base) > 0.72 ? '#1e293b' : '#ffffff'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    let size = 112
    g.font = `800 ${size}px system-ui, -apple-system, "Segoe UI", "Apple SD Gothic Neo", sans-serif`
    while (g.measureText(name).width > 1480 && size > 40) {
      size -= 4
      g.font = `800 ${size}px system-ui, -apple-system, "Segoe UI", "Apple SD Gothic Neo", sans-serif`
    }
    g.fillText(name, 800, 106)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 4
    return t
  }, [name, color])
  useEffect(() => () => tex.dispose(), [tex])
  return (
    <mesh position={[0, WALL_HEIGHT + 0.55, -5.82]}>
      <planeGeometry args={[8, 1]} />
      <meshBasicMaterial map={tex} transparent toneMapped={false} />
    </mesh>
  )
}

export function Campus({ onGroundClick, academyName, academyColor }: { onGroundClick: (x: number, z: number) => void; academyName: string; academyColor: string }) {
  const click = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    onGroundClick(e.point.x, e.point.z)
  }
  return (
    <group>
      {/* Grass around the campus; clicks outside rooms are ignored by the path planner */}
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.02, 0]} receiveShadow>
        <planeGeometry args={[160, 160]} />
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
      <Walls />
      <AcademySign name={academyName} color={academyColor} />
      <Forest />
      {PROPS.map((p, i) => (
        <Block key={i} rect={p.rect} height={p.height} color={p.color} />
      ))}

      {/* Courtyard trees, kept off the walking lines from the centre to every door */}
      {[
        [-4.6, -3.4],
        [4.6, -3.4],
        [-3.9, 8.7],
        [3.9, 8.7],
      ].map(([x, z]) => (
        <Tree key={`${x},${z}`} x={x} z={z} />
      ))}
    </group>
  )
}
