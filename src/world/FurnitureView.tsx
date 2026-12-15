import { useGLTF } from '@react-three/drei'
import { useMemo } from 'react'
import * as THREE from 'three'
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { FURNITURE, type Furniture } from './layout'

const url = (m: string) => `/models/kenney-furniture-kit/${m}.glb`

function Piece({ f }: { f: Furniture }) {
  const gltf = useGLTF(url(f.model))
  const obj = useMemo(() => {
    const src = gltf.scene.clone(true)
    // Centre the model on its origin (Kenney models sit at a corner), so it rotates about its middle.
    const box = new THREE.Box3().setFromObject(src)
    const c = box.getCenter(new THREE.Vector3())
    src.position.set(-c.x, -box.min.y, -c.z)
    src.updateMatrixWorld(true)
    // Merge each material's meshes into one: a desk goes from several draw calls to one or two.
    const byMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>()
    src.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      const g = m.geometry.clone().applyMatrix4(m.matrixWorld)
      const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material
      byMaterial.set(mat, [...(byMaterial.get(mat) ?? []), g])
    })
    const group = new THREE.Group()
    for (const [mat, geos] of byMaterial) {
      const merged = geos.length === 1 ? geos[0] : BufferGeometryUtils.mergeGeometries(geos, false)
      if (!merged) continue
      const mesh = new THREE.Mesh(merged, mat)
      mesh.castShadow = true
      mesh.receiveShadow = true
      group.add(mesh)
    }
    return group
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
