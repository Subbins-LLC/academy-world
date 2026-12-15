import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js'

// Kenney "Mini Characters" (CC0, see CREDITS.md). Each GLB has bones: root, torso, head, arm-left/right, leg-left/right,
// and animations including idle, walk, emote-yes, interact-right.
export const CHARACTER_URL = (name: string) => `/models/kenney-mini-characters/character-${name}.glb`
export const MODEL_HEIGHT = 0.716 // native height of these models

export interface CharacterRig {
  root: THREE.Group
  bones: Record<'head' | 'torso' | 'armLeft' | 'armRight' | 'legLeft' | 'legRight', THREE.Object3D | undefined>
  mixer: THREE.AnimationMixer
  actions: Record<string, THREE.AnimationAction>
  play: (name: string, fade?: number) => void
  /** Put every bone back to its rest pose. Call before mixer.update when adding procedural motion on top,
   *  so offsets never pile up on bones the clip doesn't animate (that made the head spin). */
  resetPose: () => void
  current: string
}

/** Loads a character (a fresh clone per use) and gives back its rig. Call rig.mixer.update yourself in useFrame. */
export function useCharacter(name: string): CharacterRig {
  const gltf = useGLTF(CHARACTER_URL(name))
  const rig = useMemo(() => {
    const root = SkeletonUtils.clone(gltf.scene) as THREE.Group
    root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true
        o.receiveShadow = true
      }
    })
    const find = (n: string) => root.getObjectByName(n)
    const mixer = new THREE.AnimationMixer(root)
    const rest: { o: THREE.Object3D; p: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3 }[] = []
    for (const n of ['root', 'torso', 'head', 'arm-left', 'arm-right', 'leg-left', 'leg-right']) {
      const o = find(n)
      if (o) rest.push({ o, p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone() })
    }
    const actions: Record<string, THREE.AnimationAction> = {}
    for (const clip of gltf.animations) actions[clip.name] = mixer.clipAction(clip)
    const r: CharacterRig = {
      root,
      bones: { head: find('head'), torso: find('torso'), armLeft: find('arm-left'), armRight: find('arm-right'), legLeft: find('leg-left'), legRight: find('leg-right') },
      mixer,
      actions,
      current: '',
      resetPose() {
        for (const r of rest) {
          r.o.position.copy(r.p)
          r.o.quaternion.copy(r.q)
          r.o.scale.copy(r.s)
        }
      },
      play(clipName, fade = 0.25) {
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

/** Simple character for the player and office staff: idle when still, walk when moving. */
export function WalkingCharacter({ name, height, walkRef }: { name: string; height: number; walkRef?: React.RefObject<number> }) {
  const rig = useCharacter(name)
  const scale = height / MODEL_HEIGHT
  const walking = useRef(false)
  useEffect(() => {
    rig.play('idle', 0)
  }, [rig])
  useFrame((_, dt) => {
    const w = (walkRef?.current ?? 0) > 0
    if (w !== walking.current) {
      walking.current = w
      rig.play(w ? 'walk' : 'idle', 0.15)
    }
    rig.mixer.update(Math.min(dt, 0.05))
  })
  return <primitive object={rig.root} scale={scale} />
}

useGLTF.preload(CHARACTER_URL('female-f'))
useGLTF.preload(CHARACTER_URL('male-a'))
