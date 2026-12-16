import { useFrame, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { useEffect, useMemo, useRef } from 'react'
import { playerState } from './Player'
import { DOORS } from './layout'
import { BENCHES, FLOWER_BEDS, LAMPS, PROPS, ROOMS, WALL_HEIGHT, WALLS, type Rect, type RoomId } from './layout'
import { surfaceTexture, type SurfaceKind } from './surfaces'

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

/**
 * A stylised broadleaf crown: three overlapping faceted blobs, merged into one geometry (one draw per tree kind).
 * Vertex colours shade the underside darker and the top lighter, so crowns read as round under any light.
 */
function crownGeometry(seed: number): THREE.BufferGeometry {
  let s = seed
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
  const blobs = [
    new THREE.IcosahedronGeometry(0.95, 1).translate(0, 1.95, 0),
    new THREE.IcosahedronGeometry(0.7, 1).translate(0.55, 1.6 + rnd() * 0.2, 0.2),
    new THREE.IcosahedronGeometry(0.68, 1).translate(-0.5, 1.7 + rnd() * 0.2, -0.25),
    new THREE.IcosahedronGeometry(0.55, 1).translate(0.05, 2.55, 0.1),
  ]
  const geo = BufferGeometryUtils.mergeGeometries(blobs.map((b) => b.toNonIndexed()), false)!
  const pos = geo.getAttribute('position')
  const col = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i++) {
    // jitter the facets a little so blobs aren't perfect spheres
    const y = pos.getY(i)
    const shade = 0.62 + Math.min(1, Math.max(0, (y - 1.0) / 2.0)) * 0.45
    col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = shade
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  geo.computeVertexNormals()
  return geo
}
const TRUNK_GEO = new THREE.CylinderGeometry(0.12, 0.2, 1.4, 7).translate(0, 0.7, 0)
const CROWN_GEO = crownGeometry(3)
const TRUNK_MAT = new THREE.MeshStandardMaterial({ color: '#7a5230', roughness: 0.9, flatShading: true })
const CROWN_MAT = new THREE.MeshStandardMaterial({ color: '#58a35a', roughness: 0.85, flatShading: true, vertexColors: true })

function Tree({ x, z }: { x: number; z: number }) {
  // Courtyard trees stay small enough not to hide the academy sign or the doors from the follow camera.
  return (
    <group position={[x, 0, z]} scale={0.72}>
      <mesh geometry={TRUNK_GEO} material={TRUNK_MAT} castShadow />
      <mesh geometry={CROWN_GEO} material={CROWN_MAT} castShadow receiveShadow />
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
  // Trim, merged the same way: a wooden baseboard and a light stone cap along the top of every wall.
  const [base, cap] = useMemo(() => {
    const strip = (h: number, y: number, grow: number) =>
      BufferGeometryUtils.mergeGeometries(
        WALLS.map((w) => {
          const [sx, sz] = size(w)
          const [cx, cz] = center(w)
          return new THREE.BoxGeometry(sx + grow * 2, h, sz + grow * 2).translate(cx, y, cz)
        }),
        false,
      )!
    return [strip(0.16, 0.08, 0.025), strip(0.09, WALL_HEIGHT + 0.03, 0.06)]
  }, [])
  useEffect(() => () => [geo, base, cap].forEach((g) => g.dispose()), [geo, base, cap])
  return (
    <group>
      <mesh geometry={geo} castShadow receiveShadow>
        <meshStandardMaterial color="#f3eadb" roughness={0.92} />
      </mesh>
      <mesh geometry={base} receiveShadow>
        <meshStandardMaterial color="#a8774b" roughness={0.7} />
      </mesh>
      <mesh geometry={cap} castShadow receiveShadow>
        <meshStandardMaterial color="#d9ccb4" roughness={0.85} />
      </mesh>
    </group>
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
    const trunk = new THREE.InstancedMesh(TRUNK_GEO, TRUNK_MAT, FOREST.length)
    // White base colour: each instance's own green times the crown's vertex shading.
    const crown = new THREE.InstancedMesh(CROWN_GEO, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, flatShading: true, vertexColors: true }), FOREST.length)
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const greens = ['#4f9a4f', '#5eab55', '#3f8a48', '#6db35c', '#8fbf5a', '#4a9460']
    FOREST.forEach((t, i) => {
      q.setFromAxisAngle(new THREE.Object3D().up, i * 2.399)
      m.compose(new THREE.Vector3(t.x, 0, t.z), q, new THREE.Vector3(t.s * 1.25, t.s * 1.25, t.s * 1.25))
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
  // A mounted fascia sign above the classroom door: small enough never to block the view of the courtyard.
  return (
    <mesh position={[-4, 1.95, -5.81]}>
      <planeGeometry args={[4.2, 0.525]} />
      <meshBasicMaterial map={tex} transparent toneMapped={false} />
    </mesh>
  )
}

// ---------- Courtyard dressing (Dec 15 polish): grass texture, stone paths, flower beds, benches, lamps ----------
function useGrassTexture(repeatX = 26, repeatY = 26) {
  const tex = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 256
    const g = c.getContext('2d')!
    g.fillStyle = '#7cbf6a'
    g.fillRect(0, 0, 256, 256)
    let seed = 11
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < 520; i++) {
      g.fillStyle = rnd() > 0.5 ? 'rgba(164, 216, 132, 0.22)' : 'rgba(70, 136, 80, 0.2)'
      g.beginPath()
      g.ellipse(rnd() * 256, rnd() * 256, 4 + rnd() * 14, 3 + rnd() * 8, rnd() * Math.PI, 0, Math.PI * 2)
      g.fill()
    }
    for (let i = 0; i < 320; i++) {
      g.fillStyle = 'rgba(56, 118, 68, 0.28)'
      g.fillRect(rnd() * 256, rnd() * 256, 2, 4 + rnd() * 5)
    }
    const t = new THREE.CanvasTexture(c)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(repeatX, repeatY)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 4
    return t
  }, [repeatX, repeatY])
  useEffect(() => () => tex.dispose(), [tex])
  return tex
}

/**
 * Lawn material: the grass texture, plus broad patches of lighter and deeper green in world space (value noise in
 * the shader), so the repeating texture never shows a visible grid from the fly-over or the follow camera.
 */
const lawnCache = new WeakMap<THREE.Texture, THREE.MeshStandardMaterial>()
function lawnMaterial(map: THREE.Texture): THREE.MeshStandardMaterial {
  const hit = lawnCache.get(map)
  if (hit) return hit
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.95 })
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWorldXZ;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWorldXZ = (modelMatrix * vec4(transformed, 1.0)).xz;')
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vWorldXZ;
        float lhash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float lnoise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(lhash(i), lhash(i+vec2(1,0)), f.x), mix(lhash(i+vec2(0,1)), lhash(i+vec2(1,1)), f.x), f.y); }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float pn = lnoise(vWorldXZ * 0.09) * 0.65 + lnoise(vWorldXZ * 0.31) * 0.35;
        diffuseColor.rgb *= mix(vec3(0.86, 0.92, 0.82), vec3(1.08, 1.06, 0.94), pn);`,
      )
  }
  lawnCache.set(map, m)
  return m
}

const FLOWER_COLORS = ['#f472b6', '#facc15', '#ffffff', '#a78bfa', '#fb7185', '#60a5fa', '#fb923c']

/** Flower beds: stone planters, soil, foliage and blossoms, all instanced (4 draw calls for every bed). */
function Garden() {
  const { planters, soil, foliage, blossoms } = useMemo(() => {
    const planter = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.34, 1).translate(0, 0.17, 0), new THREE.MeshStandardMaterial({ color: '#cfc2a6', flatShading: true }), FLOWER_BEDS.length)
    const dirt = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.05, 1).translate(0, 0.35, 0), new THREE.MeshStandardMaterial({ color: '#6f4d35' }), FLOWER_BEDS.length)
    const spots: { x: number; y: number; z: number; c: number }[] = []
    let seed = 23
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const m = new THREE.Matrix4()
    FLOWER_BEDS.forEach((b, i) => {
      m.makeScale(b.w, 1, b.d).setPosition(b.x, 0, b.z)
      planter.setMatrixAt(i, m)
      m.makeScale(Math.max(0.1, b.w - 0.16), 1, Math.max(0.1, b.d - 0.16)).setPosition(b.x, 0, b.z)
      dirt.setMatrixAt(i, m)
      const alongX = b.w >= b.d
      const len = alongX ? b.w : b.d
      const n = Math.max(3, Math.round(len / 0.42))
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n - 0.5
        const px = alongX ? b.x + t * (b.w - 0.36) : b.x + (rnd() - 0.5) * 0.16
        const pz = alongX ? b.z + (rnd() - 0.5) * 0.16 : b.z + t * (b.d - 0.36)
        spots.push({ x: px, y: 0.45 + rnd() * 0.05, z: pz, c: Math.floor(rnd() * FLOWER_COLORS.length) })
      }
    })
    const leaf = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 6, 5), new THREE.MeshStandardMaterial({ color: '#3f8a4a', flatShading: true }), spots.length)
    const petal = new THREE.InstancedMesh(new THREE.SphereGeometry(0.08, 8, 6), new THREE.MeshStandardMaterial({ flatShading: true }), spots.length)
    const c = new THREE.Color()
    spots.forEach((s, i) => {
      m.makeScale(1, 0.8, 1).setPosition(s.x, s.y, s.z)
      leaf.setMatrixAt(i, m)
      m.makeScale(1, 0.9, 1).setPosition(s.x, s.y + 0.11, s.z)
      petal.setMatrixAt(i, m)
      petal.setColorAt(i, c.set(FLOWER_COLORS[s.c]))
    })
    for (const im of [planter, dirt, leaf, petal]) {
      im.castShadow = im !== dirt
      im.receiveShadow = true
      im.computeBoundingSphere()
    }
    return { planters: planter, soil: dirt, foliage: leaf, blossoms: petal }
  }, [])
  useEffect(() => () => [planters, soil, foliage, blossoms].forEach((m) => m.dispose()), [planters, soil, foliage, blossoms])
  return (
    <group>
      <primitive object={planters} />
      <primitive object={soil} />
      <primitive object={foliage} />
      <primitive object={blossoms} />
    </group>
  )
}

function Bench({ x, z, rotY }: { x: number; z: number; rotY: number }) {
  return (
    <group position={[x, 0, z]} rotation-y={rotY}>
      <mesh position={[0, 0.44, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.7, 0.08, 0.46]} />
        <meshStandardMaterial color="#b07a45" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.78, -0.22]} rotation-x={-0.12} castShadow>
        <boxGeometry args={[1.7, 0.36, 0.06]} />
        <meshStandardMaterial color="#b07a45" roughness={0.8} />
      </mesh>
      {[-0.7, 0.7].map((dx) => (
        <mesh key={dx} position={[dx, 0.21, 0]} castShadow>
          <boxGeometry args={[0.08, 0.42, 0.42]} />
          <meshStandardMaterial color="#4b5563" flatShading />
        </mesh>
      ))}
    </group>
  )
}

/** Four lamp posts around the plaza: instanced (3 draw calls). */
function Lamps() {
  const { poles, lanterns, caps } = useMemo(() => {
    const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.09, 2.2, 8).translate(0, 1.1, 0), new THREE.MeshStandardMaterial({ color: '#3d4a40', flatShading: true }), LAMPS.length)
    const lantern = new THREE.InstancedMesh(new THREE.BoxGeometry(0.26, 0.32, 0.26).translate(0, 2.32, 0), new THREE.MeshStandardMaterial({ color: '#fff3c4', emissive: '#ffd77a', emissiveIntensity: 0.9, roughness: 0.4 }), LAMPS.length)
    const cap = new THREE.InstancedMesh(new THREE.ConeGeometry(0.22, 0.16, 4).translate(0, 2.56, 0), new THREE.MeshStandardMaterial({ color: '#3d4a40', flatShading: true }), LAMPS.length)
    const m = new THREE.Matrix4()
    LAMPS.forEach(([x, z], i) => {
      m.makeTranslation(x, 0, z)
      pole.setMatrixAt(i, m)
      lantern.setMatrixAt(i, m)
      cap.setMatrixAt(i, m)
    })
    for (const im of [pole, lantern, cap]) {
      im.castShadow = true
      im.computeBoundingSphere()
    }
    return { poles: pole, lanterns: lantern, caps: cap }
  }, [])
  useEffect(() => () => [poles, lanterns, caps].forEach((m) => m.dispose()), [poles, lanterns, caps])
  return (
    <group>
      <primitive object={poles} />
      <primitive object={lanterns} />
      <primitive object={caps} />
    </group>
  )
}

/** A classroom board behind the teacher (Ms. Kim's is the one in the lesson close-up): chalk writing and a frame. */
function Chalkboard({ x = 0, title = 'Welcome!', frame = '#8b5a2b', board = '#2f5d50' }: { x?: number; title?: string; frame?: string; board?: string }) {
  const tex = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 1024
    c.height = 340
    const g = c.getContext('2d')!
    g.fillStyle = frame
    g.fillRect(0, 0, 1024, 340)
    g.fillStyle = board
    g.fillRect(14, 14, 996, 312)
    // chalk dust smudges
    let seed = 5
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < 40; i++) {
      g.fillStyle = `rgba(255,255,255,${0.015 + rnd() * 0.03})`
      g.beginPath()
      g.ellipse(rnd() * 1024, rnd() * 340, 40 + rnd() * 90, 12 + rnd() * 26, rnd() * Math.PI, 0, Math.PI * 2)
      g.fill()
    }
    // Writing sits in the top band of the board: above Ms. Kim's head in the lesson close-up, and clear of
    // the "AI teacher" badge in the classroom view.
    g.fillStyle = 'rgba(255, 250, 235, 0.9)'
    g.textAlign = 'center'
    // The writing sits left of centre and is ~2.4 m wide: that is the part of the board the lesson close-up
    // frames (the board panel covers the right), so the whole line is readable in both views.
    // Short title (~0.7 m wide): the portrait close-up shows only about 1.1 m of board between the screen edge
    // and the board panel, so a longer line gets cut. It sits above Ms. Kim's head in every view.
    g.font = '700 30px "Chalkboard SE", "Comic Sans MS", "Marker Felt", cursive, sans-serif'
    g.fillText(title, 512, 54)
    // little chalk stars in the corners
    const star = (cx: number, cy: number, r: number) => {
      g.beginPath()
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5 - Math.PI / 2
        const rr = i % 2 ? r * 0.45 : r
        g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr)
      }
      g.closePath()
      g.stroke()
    }
    g.strokeStyle = 'rgba(255, 236, 179, 0.75)'
    g.lineWidth = 3
    star(70, 278, 20)
    star(954, 278, 20)
    star(60, 60, 13)
    star(964, 60, 13)
    // a chalk doodle line and plus signs, so the board feels used
    g.beginPath()
    g.moveTo(70, 232)
    g.quadraticCurveTo(150, 212, 236, 234)
    g.stroke()
    g.beginPath()
    g.moveTo(800, 236)
    g.quadraticCurveTo(880, 218, 956, 236)
    g.stroke()
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 4
    return t
  }, [title, frame, board])
  useEffect(() => () => tex.dispose(), [tex])
  return (
    <mesh position={[x, 1.02, -17.48]}>
      <planeGeometry args={[5.9, 1.95]} />
      <meshStandardMaterial map={tex} roughness={0.95} />
    </mesh>
  )
}

// Each room's floor: classrooms and the library in warm wood, office and owner's room in glazed tiles, the lounge carpeted.
const FLOOR_KIND: Partial<Record<RoomId, [SurfaceKind, number]>> = {
  classroom: ['planks', 3.2],
  lunaRoom: ['planks', 3.2],
  maxRoom: ['planks', 3.2],
  library: ['planks', 3.2],
  teachers: ['planks', 3.2],
  office: ['tiles', 2.4],
  owner: ['tiles', 2.4],
  lounge: ['carpet', 2],
}

export function Campus({ onGroundClick, academyName, academyColor }: { onGroundClick: (x: number, z: number) => void; academyName: string; academyColor: string }) {
  const click = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    onGroundClick(e.point.x, e.point.z)
  }
  const grass = useGrassTexture()
  const yardGrass = useGrassTexture(3.25, 2.6)
  const plaza = useMemo(() => surfaceTexture('pavers', '#ddcfb0', 5, 5, 1.25), [])
  const pavers = useMemo(() => [surfaceTexture('pavers', '#e6dac0', 2.2, 16, 1.6), surfaceTexture('pavers', '#e6dac0', 20, 2.2, 1.6)], [])
  const floors = useMemo(
    () =>
      Object.fromEntries(
        (Object.keys(ROOMS) as RoomId[]).filter((id) => id !== 'courtyard').map((id) => {
          const [w, d] = size(ROOMS[id].rect)
          const [kind, metres] = FLOOR_KIND[id] ?? ['planks', 3]
          return [id, surfaceTexture(kind, ROOMS[id].floor, w, d, metres)]
        }),
      ) as Record<RoomId, THREE.Texture>,
    [],
  )
  return (
    <group>
      {/* Grass around the campus; clicks outside rooms are ignored by the path planner */}
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.02, 0]} receiveShadow material={lawnMaterial(grass)}>
        <planeGeometry args={[160, 160]} />
      </mesh>

      {/* Stone paths from every door to the central plaza (walkable: clicks on them still move the avatar) */}
      {[
        { pos: [0, 0.02, 2] as const, args: [2.2, 16] as const },
        { pos: [0, 0.02, 1] as const, args: [20, 2.2] as const },
      ].map((p, i) => (
        // Decals sit 1 cm apart and push forward in depth (polygonOffset), so they never z-fight far away.
        <mesh key={i} rotation-x={-Math.PI / 2} position={p.pos} receiveShadow onPointerDown={click}>
          <planeGeometry args={p.args} />
          <meshStandardMaterial map={pavers[i]} roughness={0.95} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-2} />
        </mesh>
      ))}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.03, 1]} receiveShadow onPointerDown={click}>
        <circleGeometry args={[2.5, 40]} />
        <meshStandardMaterial map={plaza} roughness={0.95} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-4} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.04, 1]} receiveShadow onPointerDown={click}>
        <ringGeometry args={[1.55, 1.75, 40]} />
        <meshStandardMaterial color="#d4c3a0" roughness={0.95} polygonOffset polygonOffsetFactor={-3} polygonOffsetUnits={-6} />
      </mesh>

      {(Object.keys(ROOMS) as RoomId[]).map((id) => {
        const { rect } = ROOMS[id]
        const [w, d] = size(rect)
        const [x, z] = center(rect)
        return (
          <group key={id}>
            <mesh rotation-x={-Math.PI / 2} position={[x, id === 'courtyard' ? 0 : 0.01, z]} receiveShadow onPointerDown={click}>
              <planeGeometry args={[w, d]} />
              {id === 'courtyard' ? <primitive object={lawnMaterial(yardGrass)} attach="material" /> : <meshStandardMaterial map={floors[id]} roughness={FLOOR_KIND[id]?.[0] === 'tiles' ? 0.45 : 0.78} envMapIntensity={0.6} />}
            </mesh>
          </group>
        )
      })}

      {DOORWAYS.map((d, i) => (
        <Door key={i} hinge={d.hinge} rotY={d.rotY} width={d.width} inside={d.inside} />
      ))}
      <Walls />
      <AcademySign name={academyName} color={academyColor} />
      <Chalkboard x={0} title="Welcome!" />
      {/* Ms. Luna's and Mr. Max's boards: same board, their own colours and line. */}
      <Chalkboard x={-12} title="Hello, friends!" board="#3f6f9a" />
      <Chalkboard x={12} title="Speak up!" board="#334155" frame="#2b2f3a" />
      <Garden />
      {BENCHES.map((b, i) => (
        <Bench key={i} x={b.x} z={b.z} rotY={b.rotY} />
      ))}
      <Lamps />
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
