import { useMemo } from 'react'
import * as THREE from 'three'

/** A cheap gradient sky (no textures, no post-processing): warm horizon, soft blue above. */
export function Sky() {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          top: { value: new THREE.Color('#6fb7f0') },
          horizon: { value: new THREE.Color('#eaf4ff') },
          ground: { value: new THREE.Color('#cfe3c4') },
        },
        vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 ground; varying vec3 vDir;
          void main(){
            float h = vDir.y;
            vec3 c = h > 0.0 ? mix(horizon, top, pow(clamp(h, 0.0, 1.0), 0.6)) : mix(horizon, ground, clamp(-h * 4.0, 0.0, 1.0));
            gl_FragColor = vec4(c, 1.0);
          }`,
      }),
    [],
  )
  return <mesh material={material} scale={[120, 120, 120]} renderOrder={-1}><sphereGeometry args={[1, 24, 16]} /></mesh>
}
