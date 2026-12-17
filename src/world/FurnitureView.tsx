import { useGLTF } from '@react-three/drei'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { FURNITURE, type Furniture } from './layout'

declare const __BUILD_ID__: string
const url = (m: string) => `/models/kenney-furniture-kit/${m}.glb?v=${__BUILD_ID__}`

/**
 * Every copy of one Kenney model is drawn as instances: all 40 desks cost one draw call per material, not 40.
 * The model is centred on its origin first (Kenney models sit at a corner), so it rotates about its middle.
 */
function ModelInstances({ model, items }: { model: string; items: Furniture[] }) {
  const gltf = useGLTF(url(model))
  const parts = useMemo(() => {
    const src = gltf.scene.clone(true)
    const box = new THREE.Box3().setFromObject(src)
    const c = box.getCenter(new THREE.Vector3())
    src.position.set(-c.x, -box.min.y, -c.z)
    src.updateMatrixWorld(true)
    const byMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>()
    src.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      const g = m.geometry.clone().applyMatrix4(m.matrixWorld)
      const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material
      byMaterial.set(mat, [...(byMaterial.get(mat) ?? []), g])
    })
    const out: { geo: THREE.BufferGeometry; mat: THREE.Material }[] = []
    for (const [mat, geos] of byMaterial) {
      const geo = geos.length === 1 ? geos[0] : BufferGeometryUtils.mergeGeometries(geos, false)
      if (geo) out.push({ geo, mat })
    }
    return out
  }, [gltf])

  const matrices = useMemo(() => {
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const up = new THREE.Vector3(0, 1, 0)
    return items.map((f) => {
      const x = (f.rect.minX + f.rect.maxX) / 2
      const z = (f.rect.minZ + f.rect.maxZ) / 2
      const s = f.scale ?? 1
      return m.compose(new THREE.Vector3(x, f.y ?? 0, z), q.setFromAxisAngle(up, f.rotY ?? 0), new THREE.Vector3(s, s, s)).clone()
    })
  }, [items])

  const meshes = useMemo(
    () =>
      parts.map(({ geo, mat }) => {
        const im = new THREE.InstancedMesh(geo, mat, matrices.length)
        matrices.forEach((mx, i) => im.setMatrixAt(i, mx))
        im.instanceMatrix.needsUpdate = true
        im.castShadow = true
        im.receiveShadow = true
        im.computeBoundingSphere()
        return im
      }),
    [parts, matrices],
  )
  useEffect(() => () => meshes.forEach((m) => m.dispose()), [meshes])
  return (
    <group>
      {meshes.map((m, i) => (
        <primitive key={i} object={m} />
      ))}
    </group>
  )
}

const BY_MODEL = (() => {
  const map = new Map<string, Furniture[]>()
  for (const f of FURNITURE) map.set(f.model, [...(map.get(f.model) ?? []), f])
  return [...map.entries()]
})()

export function FurnitureView() {
  return (
    <group>
      {BY_MODEL.map(([model, items]) => (
        <ModelInstances key={model} model={model} items={items} />
      ))}
    </group>
  )
}

for (const [m] of BY_MODEL) useGLTF.preload(url(m))
