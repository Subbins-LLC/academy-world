import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js'

// Characters built from Quaternius CC0 parts (Universal Base Characters + Modular Character Outfits + Universal
// Animation Library) with tools/blender/build_character.py. Humanoid rig: root, pelvis, spine_01-03, neck_01, Head,
// clavicle/upperarm/lowerarm/hand _l/_r, fingers, thigh/calf/foot. Animations: Idle_Loop, Idle_Talking_Loop, Walk_Loop...
export type CharacterName = 'ms-kim' | 'teacher-b' | 'sunny' | 'ben' | 'student'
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
        if (r.current === clipName || !actions[clipName]) return
        const next = actions[clipName]
        const prev = actions[r.current]
        next.reset().setEffectiveWeight(1).fadeIn(fade).play()
        prev?.fadeOut(fade)
        r.current = clipName
      },
    }
    return r
  }, [gltf])
  useEffect(() => () => void rig.mixer.stopAllAction(), [rig])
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

/** A character that idles, and walks while walkRef > 0 (player and office staff). */
export function WalkingCharacter({ name, height, walkRef, talkingRef }: {
  name: CharacterName
  height: number
  walkRef?: React.RefObject<number>
  talkingRef?: React.RefObject<boolean>
}) {
  const rig = useCharacter(name)
  const scale = rig.scaleFor(height)
  const state = useRef('')
  useEffect(() => {
    rig.play('Idle_Loop', 0)
    state.current = 'Idle_Loop'
  }, [rig])
  useFrame((_, dt) => {
    const want = (walkRef?.current ?? 0) > 0 ? 'Walk_Loop' : talkingRef?.current && rig.actions['Idle_Talking_Loop'] ? 'Idle_Talking_Loop' : 'Idle_Loop'
    if (want !== state.current) {
      state.current = want
      rig.play(want, 0.25)
    }
    rig.mixer.update(Math.min(dt, 0.05))
  })
  return <primitive object={rig.root} scale={scale} />
}

for (const n of ['ms-kim', 'sunny', 'ben', 'student'] as const) useGLTF.preload(CHARACTER_URL(n))
