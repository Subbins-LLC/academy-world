import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'
import * as THREE from 'three'

/**
 * A painted sky in one cheap shader (no textures): a deep blue zenith fading to a warm, hazy horizon, a soft glow
 * around the sun (same direction as the scene's sun light) and slow-drifting cumulus clouds from value noise.
 */
export function Sky() {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          top: { value: new THREE.Color('#3f8fe0') },
          mid: { value: new THREE.Color('#8cc4f2') },
          horizon: { value: new THREE.Color('#e9f1f6') },
          ground: { value: new THREE.Color('#cfe0c4') },
          sunDir: { value: new THREE.Vector3(18, 26, 14).normalize() },
          time: { value: 0 },
        },
        vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 horizon; uniform vec3 ground; uniform vec3 sunDir; uniform float time;
          varying vec3 vDir;
          float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float noise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f*f*(3.0-2.0*f);
            return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
          float fbm(vec2 p){ float v = 0.0; float a = 0.5; for (int i = 0; i < 5; i++){ v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
          void main(){
            vec3 d = normalize(vDir);
            float h = d.y;
            vec3 c;
            if (h > 0.0) {
              c = mix(horizon, mid, smoothstep(0.0, 0.28, h));
              c = mix(c, top, smoothstep(0.25, 0.95, h));
              // clouds: project onto a dome, fade near the horizon so they never band
              vec2 uv = d.xz / (h + 0.18) * 1.6 + vec2(time * 0.006, time * 0.002);
              float n = fbm(uv);
              float cloud = smoothstep(0.52, 0.78, n) * smoothstep(0.02, 0.22, h);
              vec3 cloudCol = mix(vec3(0.86, 0.9, 0.96), vec3(1.0, 0.99, 0.96), smoothstep(0.55, 0.85, n));
              c = mix(c, cloudCol, cloud * 0.85);
            } else {
              c = mix(horizon, ground, clamp(-h * 4.0, 0.0, 1.0));
            }
            float s = max(dot(d, normalize(sunDir)), 0.0);
            c += vec3(1.0, 0.86, 0.62) * (pow(s, 12.0) * 0.25 + pow(s, 600.0) * 1.6);
            gl_FragColor = vec4(c, 1.0);
          }`,
      }),
    [],
  )
  useFrame((_, dt) => {
    material.uniforms.time.value += dt
  })
  return (
    <mesh material={material} scale={[150, 150, 150]} renderOrder={-1} frustumCulled={false}>
      <sphereGeometry args={[1, 32, 20]} />
    </mesh>
  )
}
