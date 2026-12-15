import { createPortal, useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { MODEL_HEIGHT, useCharacter } from '../world/Character'
import { teacherBody } from './body'

export const TEACHER_POS: [number, number, number] = [0, 0, -16.1]
export const TEACHER_HEIGHT = 1.75
const SCALE = TEACHER_HEIGHT / MODEL_HEIGHT

// Face overlay positions in the head bone's local space (native model units), tuned from close-up renders.
const FACE = {
  z: 0.2125, // just in front of the face
  eyeY: 0.14,
  eyeX: 0.098,
  eyeW: 0.1,
  eyeH: 0.072,
  mouthY: 0.089,
  mouthW: 0.09,
  skinUV: [0.3438, 0.525] as const, // the face's skin texel in Kenney's palette texture
}

// Dev only: ?facedebug holds the eyes shut and the mouth open, to check the face overlay lines up.
const FACE_DEBUG = import.meta.env.DEV && typeof location !== 'undefined' && location.search.includes('facedebug')

/** A flat box whose every vertex samples the skin texel, so eyelids shade exactly like the face. */
function skinBox(w: number, h: number, d: number) {
  const g = new THREE.BoxGeometry(w, h, d)
  const uv = g.attributes.uv as THREE.BufferAttribute
  for (let i = 0; i < uv.count; i++) uv.setXY(i, FACE.skinUV[0], FACE.skinUV[1])
  uv.needsUpdate = true
  return g
}

/** Ms. Kim: Kenney CC0 character with blinking, a talking mouth, nods, a smile and simple gestures, all done in code. */
export function TeacherCharacter() {
  const rig = useCharacter('female-e')
  const group = useRef<THREE.Group>(null)
  const mouth = useRef<THREE.Mesh>(null)
  const lids = useRef<THREE.Group>(null)
  const nextBlink = useRef(1.5)
  const blinkT = useRef(-1)

  // The head's own material, reused for the eyelids.
  const skinMat = useMemo(() => {
    let m: THREE.Material | undefined
    rig.root.traverse((o) => {
      if (o.name === 'head-mesh' && (o as THREE.Mesh).material) m = (o as THREE.Mesh).material as THREE.Material
    })
    // The face texel reads slightly lighter than the shaded face, so tint the eyelids down a little.
    const lid = (m as THREE.MeshStandardMaterial | undefined)?.clone() ?? new THREE.MeshStandardMaterial({ color: '#eeb993' })
    lid.color.multiplyScalar(0.74)
    return lid
  }, [rig])
  const lidGeo = useMemo(() => skinBox(FACE.eyeW, FACE.eyeH, 0.004), [])

  // Face parts are children of the head bone so they follow nods and turns.
  const face = useMemo(() => {
    const g = new THREE.Group()
    g.position.set(0, 0, FACE.z)
    return g
  }, [])
  useEffect(() => {
    rig.bones.head?.add(face)
    rig.play('idle', 0)
    return () => void rig.bones.head?.remove(face)
  }, [rig, face])

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05)
    const time = clock.elapsedTime
    rig.mixer.update(dt)
    const b = teacherBody
    const head = rig.bones.head
    const torso = rig.bones.torso

    // Turn toward the student
    if (group.current) {
      const want = b.lookAt ? Math.atan2(b.lookAt[0] - TEACHER_POS[0], b.lookAt[1] - TEACHER_POS[2]) : 0
      let diff = want - group.current.rotation.y
      diff = Math.atan2(Math.sin(diff), Math.cos(diff))
      group.current.rotation.y += diff * Math.min(1, dt * 4)
    }

    // Breathing
    if (torso) torso.scale.setScalar(1 + Math.sin(time * 1.6) * 0.012)

    // Head: talking bob, listening nods, thinking tilt
    if (head) {
      let rx = 0
      let rz = 0
      if (b.speaking) rx += Math.sin(time * 7) * 0.035 * b.mouth
      if (b.mood === 'listening') {
        const cycle = time % 3.2
        rx += cycle < 0.9 ? Math.sin((cycle / 0.9) * Math.PI * 2) * 0.12 : 0
        rz += 0.07
      }
      if (b.mood === 'thinking') rz -= 0.1
      head.rotation.x += rx
      head.rotation.z += rz
    }

    // Gestures (on top of the idle clip)
    const g = b.gesture
    if (g) {
      const s = (performance.now() - g.startedAt) / 1000
      const env = Math.min(1, s / 0.25) * Math.min(1, Math.max(0, (g.name === 'wave' ? 1.8 : 1.4) - s) / 0.3)
      if (g.name === 'wave' && rig.bones.armRight) {
        // out to the side and a little forward, so the big head doesn't hide it
        rig.bones.armRight.rotation.z += (-1.5 + Math.sin(s * 12) * 0.4) * env
        rig.bones.armRight.rotation.x += -0.6 * env
      } else if (g.name === 'point' && rig.bones.armLeft) {
        rig.bones.armLeft.rotation.z += 1.35 * env
        rig.bones.armLeft.rotation.x += -0.2 * env
      } else if (g.name === 'nod' && head) {
        head.rotation.x += Math.sin(s * Math.PI * 3) * 0.18 * env
      }
      if (env <= 0 && s > 0.5) b.gesture = null
    }

    // Mouth: the model's own drawn smile when quiet; an open mouth over it that moves with speech
    if (mouth.current) {
      mouth.current.visible = b.speaking || FACE_DEBUG
      mouth.current.scale.set(1, 0.35 + b.mouth * 1.0, 1)
    }

    // Blinking every 2 to 5 seconds
    nextBlink.current -= dt
    if (nextBlink.current <= 0) {
      blinkT.current = 0
      nextBlink.current = 2 + Math.random() * 3
    }
    if (lids.current) {
      let closed = 0
      if (blinkT.current >= 0) {
        blinkT.current += dt
        closed = Math.max(0, 1 - Math.abs(blinkT.current - 0.07) / 0.07)
        if (blinkT.current > 0.14) blinkT.current = -1
      }
      if (FACE_DEBUG) closed = 1
      lids.current.scale.y = Math.max(0.001, closed)
      lids.current.visible = closed > 0.01
    }
  })

  return (
    <group ref={group} position={TEACHER_POS}>
      <primitive object={rig.root} scale={SCALE} />
      {/* face parts, mounted onto the head bone */}
      {createFacePortal(face, mouth, lids, lidGeo, skinMat)}
    </group>
  )
}

function createFacePortal(
  face: THREE.Group,
  mouth: React.RefObject<THREE.Mesh | null>,
  lids: React.RefObject<THREE.Group | null>,
  lidGeo: THREE.BufferGeometry,
  skinMat: THREE.Material,
) {
  return createPortal(
    <>
      <mesh ref={mouth} position={[0, FACE.mouthY, 0.001]} visible={false}>
        <boxGeometry args={[FACE.mouthW, 0.05, 0.004]} />
        <meshBasicMaterial color="#3a1420" />
      </mesh>
      <group ref={lids} position={[0, FACE.eyeY, 0.002]}>
        {[-FACE.eyeX, FACE.eyeX].map((x) => (
          <group key={x} position={[x, 0, 0]}>
            <mesh geometry={lidGeo} material={skinMat} />
            {/* lash line */}
            <mesh position={[0, -FACE.eyeH * 0.32, 0.003]}>
              <boxGeometry args={[FACE.eyeW * 0.8, 0.008, 0.002]} />
              <meshBasicMaterial color="#2a1a14" />
            </mesh>
          </group>
        ))}
      </group>
    </>,
    face,
  )
}
