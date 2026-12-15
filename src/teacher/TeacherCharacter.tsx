import { useFrame } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { useAcademy } from '../lib/academy'
import { rotateBoneWorld, useCharacter, type CharacterName } from '../world/Character'
import { teacherBody } from './body'

export const TEACHER_POS: [number, number, number] = [0, 0, -16.1]
export const TEACHER_HEIGHT = 1.68

const UP = new THREE.Vector3(0, 1, 0)

/**
 * Ms. Kim: Quaternius CC0 base character + outfit, assembled and given a "jawOpen" shape in Blender
 * (tools/blender/build_character.py). Idle and talking animations from the Universal Animation Library; the jaw follows
 * her voice; nods, tilts and gestures are added in code on top of the animation.
 */
export function TeacherCharacter() {
  const { teacherLook } = useAcademy()
  // Each academy picks its AI teacher's look (Phase 9); the demo academy's is Ms. Kim's.
  const rig = useCharacter((['ms-kim', 'teacher-b', 'luna', 'max'].includes(teacherLook) ? teacherLook : 'ms-kim') as CharacterName)
  const group = useRef<THREE.Group>(null)
  const state = useRef('')
  const right = useRef(new THREE.Vector3())
  const forward = useRef(new THREE.Vector3())

  useEffect(() => {
    rig.play('Idle_Loop', 0)
    state.current = 'Idle_Loop'
  }, [rig])

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05)
    const time = clock.elapsedTime
    const b = teacherBody
    const g = group.current
    if (!g) return

    // Turn toward the student
    const want = b.lookAt ? Math.atan2(b.lookAt[0] - TEACHER_POS[0], b.lookAt[1] - TEACHER_POS[2]) : 0
    let diff = want - g.rotation.y
    diff = Math.atan2(Math.sin(diff), Math.cos(diff))
    g.rotation.y += diff * Math.min(1, dt * 4)
    right.current.set(1, 0, 0).applyAxisAngle(UP, g.rotation.y)
    forward.current.set(0, 0, 1).applyAxisAngle(UP, g.rotation.y)

    // Talking animation while she speaks
    const clip = b.speaking ? 'Idle_Talking_Loop' : 'Idle_Loop'
    if (clip !== state.current) {
      state.current = clip
      rig.play(clip, 0.35)
    }

    // Rest pose -> animation -> small offsets, every frame (offsets never accumulate)
    rig.resetPose()
    rig.mixer.update(dt)

    const head = rig.bone('Head')
    const neck = rig.bone('neck_01')
    // The animations tilt her head down a little; lift it so she makes eye contact (negative = up for this rig).
    let nod = -0.16
    let tilt = 0
    if (b.speaking) nod += Math.sin(time * 6.5) * 0.025 * b.mouth
    if (b.mood === 'listening') {
      const cycle = time % 3.2
      nod += cycle < 0.9 ? Math.sin((cycle / 0.9) * Math.PI * 2) * 0.09 : 0
      tilt += 0.06
    }
    if (b.mood === 'thinking') tilt -= 0.08

    // Gestures
    const gest = b.gesture
    if (gest) {
      const s = (performance.now() - gest.startedAt) / 1000
      const len = gest.name === 'wave' ? 1.9 : 1.4
      const env = Math.min(1, s / 0.3) * Math.min(1, Math.max(0, len - s) / 0.35)
      if (gest.name === 'wave') {
        // raise the right forearm and wave the hand
        rotateBoneWorld(rig.bone('upperarm_r'), forward.current, -1.15 * env)
        rotateBoneWorld(rig.bone('lowerarm_r'), forward.current, (-0.9 + Math.sin(s * 11) * 0.35) * env)
      } else if (gest.name === 'point') {
        // left arm out toward the board (screen right in the close-up)
        rotateBoneWorld(rig.bone('upperarm_l'), forward.current, 0.95 * env)
        rotateBoneWorld(rig.bone('lowerarm_l'), forward.current, 0.25 * env)
      } else if (gest.name === 'nod') {
        nod += Math.sin(s * Math.PI * 3) * 0.14 * env
      }
      if (env <= 0 && s > 0.5) b.gesture = null
    }
    rotateBoneWorld(neck, right.current, nod * 0.4)
    rotateBoneWorld(head, right.current, nod * 0.6)
    rotateBoneWorld(head, forward.current, tilt)

    // Lip-sync: the Blender-made jaw shape follows the voice's loudness
    rig.morph('jawOpen', b.speaking ? Math.min(1, b.mouth * 0.9) : 0)
  })

  return (
    <group ref={group} position={TEACHER_POS}>
      <primitive object={rig.root} scale={rig.scaleFor(TEACHER_HEIGHT)} />
    </group>
  )
}
