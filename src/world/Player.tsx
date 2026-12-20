import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { teacherBody } from '../teacher/body'
import { stage } from './stage'
import { JOG_NATURAL, WalkingCharacter } from './Character'
import { moveWithCollision, planPath, roomAt, SPAWN, type RoomId, type Vec2 } from './layout'
import { touch } from './touch'
import { footstep, play } from '../sound/sound'
import { sessionGet, sessionSet } from '../lib/storage'

let lastDoor = 0
function playDoor() {
  if (Date.now() - lastDoor > 800) {
    lastDoor = Date.now()
    void play('door', 0.35)
  }
}

const SPEED = 5
const CAMERA_OFFSET = new THREE.Vector3(0, 9, 9)
/** Follow-camera offset. A portrait screen (phone, iPad held upright) sees a narrow slice of the campus,
 *  so the camera rises and steps back until about as much of the academy is in view as on a laptop. */
const followOffset = (aspect: number) => {
  const scale = THREE.MathUtils.clamp(Math.pow(1.3 / Math.max(0.3, aspect), 0.75), 1, 1.85)
  return CAMERA_OFFSET.clone().multiplyScalar(scale)
}

// Lesson close-up: like a video call with the student's own teacher (in their own classroom, see stage.ts).
// The camera sits in front of her at head height, shifted right so the teacher is on the left and the board fits right.
// It is aimed a little below her face, so her eyes sit near the top third of the frame, not mid-screen.
/** How far the camera sits to the side of the teacher, so she sits in the free area left of the lesson board.
 *  A narrow portrait screen has a narrow field of view, so the offset shrinks with it (otherwise she'd be cut off). */
/** The lesson board is a bottom sheet below 640 px wide (unless the window is short, where it is a side panel): the
 *  same rule as the board's CSS (max-sm, short), so the camera frames her above the sheet in any narrow window. */
const boardIsSheet = () => typeof window !== 'undefined' && window.innerWidth < 640 && window.innerHeight > 500
/** With a side board she sits left of it; with a bottom-sheet board she is centred, clear of the corner badges. */
const closeupOffsetX = (aspect: number) => (boardIsSheet() ? 0 : 0.42 * THREE.MathUtils.clamp(aspect / 1.3, 0.45, 1))
/** On a phone (board as a bottom sheet) aim lower so the teacher sits higher, above the sheet. On a portrait
 *  tablet the board is a side panel, so keep her face in the upper third. */
const closeupLook = (aspect: number) => {
  const phone = aspect < 0.6 || boardIsSheet()
  const drop = phone ? THREE.MathUtils.clamp((1.3 - aspect) * 0.75, 0, 0.55) : THREE.MathUtils.clamp((1.0 - aspect) * 0.3, 0, 0.12)
  return new THREE.Vector3(stage.pos[0] + closeupOffsetX(aspect), 1.38 - drop, stage.pos[1])
}
/** On a portrait screen step back: far on a phone (teacher + bottom-sheet board), a little on an upright tablet. */
const closeupPos = (aspect: number) => {
  const phone = aspect < 0.6 || boardIsSheet()
  const back = phone ? THREE.MathUtils.clamp(1 / Math.max(0.3, aspect), 1, 2.1) : THREE.MathUtils.clamp(1 / Math.max(0.3, aspect), 1, 1.3)
  return new THREE.Vector3(stage.pos[0] + closeupOffsetX(aspect), phone ? 1.6 : 1.55, stage.pos[1] + 1.25 * back)
}

// First visit in a session: the camera starts high above the whole campus, then glides down to the avatar.
// Skipped by any key, click or tap, and never in the automated checks (?e2e).
const OVERVIEW_POS = new THREE.Vector3(0, 40, 33)
const OVERVIEW_LOOK = new THREE.Vector3(0, 0, -2)
export const intro = {
  // ?intro=1 forces the fly-over even in automated runs (screenshots and landing-page videos).
  on: typeof window !== 'undefined' && (location.search.includes('intro=1') || !location.search.includes('e2e')) && !sessionGet('introSeen') && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  startedAt: 0, // wall-clock, so a slow device gets the same ~3.4 s fly-over instead of a longer one
}
const endIntro = () => {
  if (!intro.on) return
  intro.on = false
  sessionSet('introSeen', '1')
}
const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))

/** Shared player position, read by the scene (proximity to the teacher). */
export const playerState = { pos: [...SPAWN] as Vec2, room: 'courtyard' as RoomId }

const KEY_DIRS: Record<string, Vec2> = {
  KeyW: [0, -1], ArrowUp: [0, -1],
  KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
}

/** A key press aimed at something that handles keys itself (a form field, a button, a link, editable text). */
export function isInteractiveTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null
  return !!el?.closest?.('input, textarea, select, button, a[href], summary, [role="button"], [role="dialog"], [contenteditable=""], [contenteditable="true"]')
}

/** A key press aimed at text the person is editing. */
function isEditableTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null
  return !!el?.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"]')
}

function useHeldKeys(paused: boolean) {
  const held = useRef(new Set<string>())
  const pausedRef = useRef(paused)
  pausedRef.current = paused
  // Opening a panel, chooser or lesson drops any key still held, so nothing walks on behind it.
  useEffect(() => {
    if (paused) held.current.clear()
  }, [paused])
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      // Behind an overlay the arrows scroll and edit natively; in a field they move the caret.
      // (A HUD button that keeps focus after a click must not stop walking: only text fields keep the arrows.)
      if (!KEY_DIRS[e.code] || pausedRef.current || isEditableTarget(e.target)) return
      held.current.add(e.code)
      e.preventDefault()
    }
    const up = (e: KeyboardEvent) => held.current.delete(e.code)
    const clear = () => held.current.clear()
    const hidden = () => { if (document.hidden) clear() }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', clear)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', clear)
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [])
  return held
}

export function Player({ target, onRoomChange, closeup, paused = false, cosmetic }: { target: Vec2 | null; onRoomChange: (r: RoomId) => void; closeup: boolean; paused?: boolean; cosmetic?: string | null }) {
  const group = useRef<THREE.Group>(null)
  const pos = useRef<Vec2>([...SPAWN] as Vec2)
  // A new campus (sign-in, role switch) starts at the gate, not where the last person stood.
  useEffect(() => {
    playerState.pos = [...SPAWN] as Vec2
    playerState.room = 'courtyard'
  }, [])
  const path = useRef<Vec2[]>([])
  const walking = useRef(0)
  const room = useRef<RoomId | null>(null)
  const held = useHeldKeys(paused || closeup)
  const stopped = paused || closeup
  const { camera, gl } = useThree()
  const lookTarget = useRef(new THREE.Vector3(SPAWN[0], 0.8, SPAWN[1]))
  const stepClock = useRef(0)

  useEffect(() => {
    if (target && !closeup) path.current = planPath(pos.current, target)
  }, [target, closeup])

  useEffect(() => {
    if (closeup || paused) path.current = []
  }, [closeup, paused])

  // Read-only hook for the automated browser checks: always in dev, and in production only with ?e2e in the URL.
  useEffect(() => {
    if (!import.meta.env.DEV && !location.search.includes('e2e')) return
    ;(window as unknown as { __academy: unknown }).__academy = {
      pos: () => [...pos.current],
      room: () => roomAt(pos.current[0], pos.current[1]),
      // Jump straight to a spot (graphics audit tours every room without walking there).
      go: (x: number, z: number) => {
        path.current = []
        pos.current = [x, z]
      },
      // Where the teacher's face (about 1.55 m up) is on screen, in page pixels: the narrow-window check makes sure
      // the lesson board never covers it.
      face: () => {
        const v = new THREE.Vector3(stage.pos[0], 1.55, stage.pos[1]).project(camera)
        const r = gl.domElement.getBoundingClientRect()
        return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height, inFront: v.z < 1 }
      },
    }
  }, [camera, gl])

  useEffect(() => {
    if (intro.on) {
      camera.position.copy(OVERVIEW_POS)
      lookTarget.current.copy(OVERVIEW_LOOK)
      camera.lookAt(OVERVIEW_LOOK)
      // Skip on any key or tap from now on (not earlier: this module is prefetched while the landing page shows).
      const evs = ['keydown', 'pointerdown'] as const
      evs.forEach((ev) => window.addEventListener(ev, endIntro, { once: true }))
      return () => evs.forEach((ev) => window.removeEventListener(ev, endIntro))
    }
    const off = followOffset((camera as THREE.PerspectiveCamera).aspect ?? 1)
    camera.position.set(SPAWN[0] + off.x, off.y, SPAWN[1] + off.z)
    camera.lookAt(SPAWN[0], 0.8, SPAWN[1])
  }, [camera])

  useFrame((_, rawDt) => {
    // Walking speed must not depend on frame rate (a slow tablet used to walk in slow motion), but collision
    // needs small steps: split the frame into sub-steps of at most 50 ms (frames over 250 ms are clamped).
    const frameDt = Math.min(rawDt, 0.25)
    const steps = Math.max(1, Math.ceil(frameDt / 0.05))
    const dt = frameDt / steps
    const start = pos.current
    let movedTotal = 0
    for (let step = 0; step < steps; step++) {
      let dx = 0
      let dz = 0
      if (!stopped) {
        for (const code of held.current) {
          dx += KEY_DIRS[code][0]
          dz += KEY_DIRS[code][1]
        }
        dx += touch.x
        dz += touch.z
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
      }

      const before = pos.current
      pos.current = moveWithCollision(before, dx, dz)
      const stepMoved = Math.hypot(pos.current[0] - before[0], pos.current[1] - before[1])
      if ((dx || dz) && stepMoved < 1e-4) path.current = [] // blocked: give up on the click target
      movedTotal += stepMoved
    }
    const moved = movedTotal
    const smoothDt = Math.min(frameDt, 0.1) // turning and camera easing
    walking.current = moved > 1e-4 ? 1 : 0
    // Footsteps on grass outside and carpet indoors, paced by distance walked.
    if (moved > 1e-4) {
      stepClock.current += moved
      if (stepClock.current > 0.75) {
        stepClock.current = 0
        footstep(roomAt(pos.current[0], pos.current[1]) === 'courtyard' ? 'grass' : 'carpet')
      }
    }

    const g = group.current
    if (g) {
      g.position.set(pos.current[0], 0, pos.current[1])
      g.visible = !closeup
      if (moved > 1e-4) {
        const want = Math.atan2(pos.current[0] - start[0], pos.current[1] - start[1])
        let diff = want - g.rotation.y
        diff = Math.atan2(Math.sin(diff), Math.cos(diff))
        g.rotation.y += diff * Math.min(1, smoothDt * 12)
      }
    }

    // Camera: the first-visit fly-over, follow, or move in to the lesson close-up
    const k = Math.min(1, smoothDt * (closeup ? 2.5 : 4))
    if (intro.on && !closeup) {
      if (!intro.startedAt) intro.startedAt = performance.now()
      const a = smooth(((performance.now() - intro.startedAt) / 1000 - 1.0) / 2.4) // hold the overview for a second, then glide down
      const follow = new THREE.Vector3(pos.current[0], 0, pos.current[1]).add(followOffset((camera as THREE.PerspectiveCamera).aspect ?? 1))
      camera.position.copy(OVERVIEW_POS).lerp(follow, a)
      lookTarget.current.copy(OVERVIEW_LOOK).lerp(new THREE.Vector3(pos.current[0], 0.8, pos.current[1]), a)
      if (a >= 1) endIntro()
    } else if (closeup) {
      camera.position.lerp(closeupPos((camera as THREE.PerspectiveCamera).aspect ?? 1), k)
      lookTarget.current.lerp(closeupLook((camera as THREE.PerspectiveCamera).aspect ?? 1), k)
    } else {
      const goal = new THREE.Vector3(pos.current[0], 0, pos.current[1]).add(followOffset((camera as THREE.PerspectiveCamera).aspect ?? 1))
      camera.position.lerp(goal, k)
      lookTarget.current.lerp(new THREE.Vector3(pos.current[0], 0.8, pos.current[1]), Math.min(1, smoothDt * 8))
    }
    camera.lookAt(lookTarget.current)

    const r = roomAt(pos.current[0], pos.current[1])
    playerState.pos = pos.current
    if (r) playerState.room = r
    // The student's teacher turns to watch them in her classroom, and looks at the camera during the lesson.
    teacherBody.lookAt = closeup ? [camera.position.x, camera.position.z] : r === stage.room ? pos.current : null
    if (r && r !== room.current) {
      if (room.current !== null && (r === 'courtyard' || room.current === 'courtyard')) playDoor()
      room.current = r
      onRoomChange(r)
    }
  })

  return (
    <group ref={group}>
      <WalkingCharacter name="student" height={1.55} walkRef={walking} cosmetic={cosmetic} jogScale={SPEED / JOG_NATURAL} />
    </group>
  )
}
