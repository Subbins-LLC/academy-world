import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import * as THREE from 'three'
import { WalkingCharacter } from '../world/Character'
import { STAFF } from '../world/layout'
import { getOffice } from './officeBus'

export const STAFF_HEIGHT = 1.64
const FLIGHT_MS = 1300

/** The AI front desk (Sunny) and billing clerk (Ben): smaller low-poly characters, no close-up (SPEC 7b). */
export function OfficeStaff() {
  // Staff use their talking animation while their speech bubble is up.
  const sunnyTalking = useRef(false)
  const benTalking = useRef(false)
  useFrame(() => {
    const now = Date.now()
    sunnyTalking.current = (getOffice().bubbles.frontDesk?.until ?? 0) > now
    benTalking.current = (getOffice().bubbles.billing?.until ?? 0) > now
  })
  return (
    <group>
      <group position={[STAFF.frontDesk.pos[0], 0, STAFF.frontDesk.pos[1]]} rotation-y={STAFF.frontDesk.rotY}>
        <WalkingCharacter name="sunny" height={STAFF_HEIGHT} talkingRef={sunnyTalking} />
      </group>
      <group position={[STAFF.billing.pos[0], 0, STAFF.billing.pos[1]]} rotation-y={STAFF.billing.rotY}>
        <WalkingCharacter name="ben" height={STAFF_HEIGHT + 0.08} talkingRef={benTalking} />
      </group>
      <HandoffPaper />
    </group>
  )
}

/** A sheet of paper that arcs from the front desk to billing when a job is handed off. */
function HandoffPaper() {
  const mesh = useRef<THREE.Mesh>(null)
  const from = new THREE.Vector3(STAFF.frontDesk.pos[0], 1.3, STAFF.frontDesk.pos[1] + 0.3)
  const to = new THREE.Vector3(STAFF.billing.pos[0] - 0.4, 1.2, STAFF.billing.pos[1])
  useFrame(() => {
    const m = mesh.current
    if (!m) return
    const t = (performance.now() - getOffice().handoffAt) / FLIGHT_MS
    m.visible = getOffice().handoffAt > 0 && t >= 0 && t <= 1
    if (!m.visible) return
    m.position.lerpVectors(from, to, t)
    m.position.y += Math.sin(t * Math.PI) * 1.4
    m.rotation.set(t * Math.PI * 2, t * Math.PI * 3, 0.3)
  })
  return (
    <mesh ref={mesh} visible={false}>
      <boxGeometry args={[0.32, 0.02, 0.42]} />
      <meshStandardMaterial color="#fffdf5" emissive="#fff3c4" emissiveIntensity={0.35} />
    </mesh>
  )
}
