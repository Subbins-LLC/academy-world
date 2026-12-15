import { useGLTF } from '@react-three/drei'
import { useMemo } from 'react'
import * as THREE from 'three'
import { FURNITURE, type Furniture } from './layout'

const url = (m: string) => `/models/kenney-furniture-kit/${m}.glb`

function Piece({ f }: { f: Furniture }) {
  const gltf = useGLTF(url(f.model))
  const obj = useMemo(() => {
    const o = gltf.scene.clone(true)
    o.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.castShadow = true
        c.receiveShadow = true
      }
    })
    // Centre the model on its origin (Kenney models sit at a corner), so it rotates about its middle.
    const box = new THREE.Box3().setFromObject(o)
    const c = box.getCenter(new THREE.Vector3())
    o.position.set(-c.x, -box.min.y, -c.z)
    const g = new THREE.Group()
    g.add(o)
    return g
  }, [gltf])
  const x = (f.rect.minX + f.rect.maxX) / 2
  const z = (f.rect.minZ + f.rect.maxZ) / 2
  return <primitive object={obj} position={[x, f.y ?? 0, z]} rotation-y={f.rotY ?? 0} scale={f.scale ?? 1} />
}

export function FurnitureView() {
  return (
    <group>
      {FURNITURE.map((f, i) => (
        <Piece key={i} f={f} />
      ))}
    </group>
  )
}

for (const m of new Set(FURNITURE.map((f) => f.model))) useGLTF.preload(url(m))
