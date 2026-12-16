import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js'

// Characters built from Quaternius CC0 parts (Universal Base Characters + Modular Character Outfits + Universal
// Animation Library) with tools/blender/build_character.py. Humanoid rig: root, pelvis, spine_01-03, neck_01, Head,
// clavicle/upperarm/lowerarm/hand _l/_r, fingers, thigh/calf/foot. Animations: Idle_Loop, Idle_Talking_Loop, Walk_Loop...
export type CharacterName = 'ms-kim' | 'teacher-b' | 'luna' | 'max' | 'sunny' | 'ben' | 'student'
export const CHARACTER_URL = (name: CharacterName) => `/models/academy/${name}.glb`

const FINGER = /(index|middle|ring|pinky|thumb)_/

export interface CharacterRig {
  root: THREE.Group
  /** scale that makes the model `height` metres tall */
  scaleFor: (height: number) => number
  bone: (name: string) => THREE.Bone | undefined
  mixer: THREE.AnimationMixer
  actions: Record<string, THREE.AnimationAction>
  morph: (name: string, value: number) => void
  play: (name: string, fade?: number) => void
  /** Rest pose for every bone. Call before mixer.update when adding procedural motion on top. */
  resetPose: () => void
  current: string
}

/** Loads a character (a fresh clone per use). Call rig.mixer.update yourself in useFrame. */
export function useCharacter(name: CharacterName): CharacterRig {
  const gltf = useGLTF(CHARACTER_URL(name))
  const rig = useMemo(() => {
    const root = SkeletonUtils.clone(gltf.scene) as THREE.Group
    const morphMeshes: THREE.Mesh[] = []
    root.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh) {
        m.castShadow = true
        m.receiveShadow = true
        m.frustumCulled = false // skinned meshes' bounds don't follow animation
        if (m.morphTargetDictionary) {
          morphMeshes.push(m)
          m.morphTargetInfluences?.fill(0)
        }
        // Hair and eyebrows are alpha cards: draw them as cut-outs so they sort correctly.
        const mat = m.material as THREE.MeshStandardMaterial
        if (mat?.transparent || mat?.alphaTest) {
          mat.transparent = false
          mat.alphaTest = 0.5
          mat.side = THREE.DoubleSide
        }
      }
    })
    const bones = new Map<string, THREE.Bone>()
    root.traverse((o) => {
      if ((o as THREE.Bone).isBone) bones.set(o.name, o as THREE.Bone)
    })
    const rest = [...bones.values()].map((b) => ({ b, p: b.position.clone(), q: b.quaternion.clone(), s: b.scale.clone() }))
    const box = new THREE.Box3().setFromObject(root)
    const nativeHeight = Math.max(0.1, box.max.y - box.min.y)

    const mixer = new THREE.AnimationMixer(root)
    const actions: Record<string, THREE.AnimationAction> = {}
    for (const clip of gltf.animations) {
      // Idle clips clench the fists; drop finger tracks so hands stay relaxed (bind pose).
      const c = /Idle/.test(clip.name) ? new THREE.AnimationClip(clip.name, clip.duration, clip.tracks.filter((t) => !FINGER.test(t.name))) : clip
      actions[clip.name] = mixer.clipAction(c)
    }
    const r: CharacterRig = {
      root,
      scaleFor: (h) => h / nativeHeight,
      bone: (n) => bones.get(n),
      mixer,
      actions,
      current: '',
      morph(nm, v) {
        for (const m of morphMeshes) {
          const i = m.morphTargetDictionary?.[nm]
          if (i !== undefined && m.morphTargetInfluences) m.morphTargetInfluences[i] = v
        }
      },
      resetPose() {
        for (const x of rest) {
          x.b.position.copy(x.p)
          x.b.quaternion.copy(x.q)
          x.b.scale.copy(x.s)
        }
      },
      play(clipName, fade = 0.3) {
        const next = actions[clipName]
        if (!next || (r.current === clipName && next.isRunning())) return
        const prev = actions[r.current]
        next.reset().setEffectiveWeight(1).fadeIn(fade).play()
        if (prev && prev !== next) prev.fadeOut(fade)
        // The very first clip is applied at once, so no frame ever shows the bind (T) pose.
        if (!prev || !prev.isRunning()) r.mixer.update(0)
        r.current = clipName
      },
    }
    // Apply the idle pose right away, before the first frame is drawn, so no one ever flashes the bind (T) pose.
    if (actions['Idle_Loop']) r.play('Idle_Loop', 0)
    return r
  }, [gltf])
  useEffect(
    () => () => {
      // StrictMode mounts, unmounts and mounts again in development: clear the current clip so the next play applies it.
      rig.mixer.stopAllAction()
      rig.current = ''
    },
    [rig],
  )
  return rig
}

const _q = new THREE.Quaternion()
const _pq = new THREE.Quaternion()
/** Rotate a bone around a world-space axis (rig-independent nods, tilts and gestures). */
export function rotateBoneWorld(bone: THREE.Object3D | undefined, axis: THREE.Vector3, angle: number) {
  if (!bone || !angle) return
  bone.parent?.getWorldQuaternion(_pq)
  _q.setFromAxisAngle(axis, angle)
  // local delta = parent^-1 * world delta * parent
  const local = _pq.clone().invert().multiply(_q).multiply(_pq)
  bone.quaternion.premultiply(local)
}

/** How fast the model's own Jog_Fwd_Loop carries a foot across the ground at playback rate 1 (measured from the
 *  foot bones in the running app: 4.8 to 5.5 m/s). The student walks at 5 m/s, so the jog clip at rate
 *  SPEED / JOG_NATURAL keeps the planted foot still instead of sliding. */
export const JOG_NATURAL = 5.1

/** A character that idles, and walks (or jogs, for the student) while walkRef > 0 (player and office staff). */
export function WalkingCharacter({ name, height, walkRef, talkingRef, cosmetic, jogScale = 1 }: {
  name: CharacterName
  height: number
  walkRef?: React.RefObject<number>
  talkingRef?: React.RefObject<boolean>
  /** Phase 13: a cosmetic item chosen by the student (purely visual) */
  cosmetic?: string | null
  /** playback rate for the student's jog clip, so its stride matches the walking speed */
  jogScale?: number
}) {
  const rig = useCharacter(name)
  // A cap sits on the head bone; a star badge on the chest (spine_03).
  useEffect(() => {
    const head = rig.bone('Head')
    const chest = rig.bone('spine_03') ?? rig.bone('spine_02')
    if (!head || !chest || !cosmetic || cosmetic === 'none') return
    const added: THREE.Object3D[] = []
    if (cosmetic.startsWith('cap-')) {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.085, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: cosmetic === 'cap-red' ? '#d32f2f' : '#1e63d8' }))
      cap.position.set(0, 0.115, 0.005)
      cap.scale.set(1, 0.85, 1.1)
      cap.castShadow = true
      head.add(cap); added.push(cap)
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.01, 16, 1, false, 0, Math.PI), cap.material)
      brim.position.set(0, 0.112, 0.06); brim.rotation.x = -0.15
      head.add(brim); added.push(brim)
    } else if (cosmetic === 'star') {
      const star = new THREE.Mesh(new THREE.CircleGeometry(0.03, 5), new THREE.MeshStandardMaterial({ color: '#ffd400', emissive: '#a07800', emissiveIntensity: 0.4 }))
      star.position.set(0.06, 0.08, 0.09); star.rotation.z = Math.PI
      chest.add(star); added.push(star)
    }
    return () => added.forEach((o) => o.removeFromParent())
  }, [rig, cosmetic])
  const scale = rig.scaleFor(height)
  const state = useRef('')
  useEffect(() => {
    rig.play('Idle_Loop', 0)
    state.current = 'Idle_Loop'
  }, [rig])
  const jog = rig.actions['Jog_Fwd_Loop']
  useFrame((_, dt) => {
    const moving = (walkRef?.current ?? 0) > 0
    // The student jogs (the clip whose stride matches 5 m/s); staff only stand still on Walk_Loop.
    const want = moving ? (jog && name === 'student' ? 'Jog_Fwd_Loop' : 'Walk_Loop') : talkingRef?.current && rig.actions['Idle_Talking_Loop'] ? 'Idle_Talking_Loop' : 'Idle_Loop'
    if (want !== state.current) {
      state.current = want
      rig.play(want, 0.2)
    }
    if (jog) jog.timeScale = jogScale
    rig.mixer.update(Math.min(dt, 0.05))
  })
  return <primitive object={rig.root} scale={scale} />
}

for (const n of ['ms-kim', 'luna', 'max', 'sunny', 'ben', 'student'] as const) useGLTF.preload(CHARACTER_URL(n))
