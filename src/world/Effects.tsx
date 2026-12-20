import { Environment, Lightformer } from '@react-three/drei'
import { Bloom, BrightnessContrast, EffectComposer, HueSaturation, N8AO, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import { localGet, localSet } from '../lib/storage'

/**
 * Graphics quality tier, picked once per visit:
 * - high: laptops and desktops: full-resolution ambient occlusion, bloom, anti-aliasing, grading.
 * - medium: tablets: half-resolution ambient occlusion, the rest the same.
 * - low: phones (and ?gfx=low): no ambient occlusion, light bloom and grading only.
 * ?gfx=high|medium|low overrides it (handy for comparisons and checks).
 */
export type Quality = 'high' | 'medium' | 'low' | 'off'

/** True when WebGL runs on the CPU (no usable GPU, or a blocklisted driver): full-screen effects would crawl there. */
function softwareRenderer(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2') ?? document.createElement('canvas').getContext('webgl')
    if (!gl) return true
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    const name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return /swiftshader|llvmpipe|softpipe|software/i.test(name)
  } catch {
    return false
  }
}

const TIERS: Quality[] = ['high', 'medium', 'low', 'off']
/** The tier this device settled on last time (the adaptive controller only ever steps down, and remembers it). */
export function rememberedQuality(): Quality | null {
  const v = localGet('gfx-auto')
  return TIERS.includes(v as Quality) ? (v as Quality) : null
}
export function rememberQuality(q: Quality) {
  localSet('gfx-auto', q)
}
export const lowerQuality = (q: Quality): Quality => TIERS[Math.min(TIERS.length - 1, TIERS.indexOf(q) + 1)]

export function pickQuality(): Quality {
  const forced = new URLSearchParams(location.search).get('gfx')
  if (forced === 'high' || forced === 'medium' || forced === 'low' || forced === 'off') return forced
  // - off: software rendering: the plain lit scene, no effect passes, so it stays usable.
  if (softwareRenderer()) return 'off'
  const touch = matchMedia('(pointer: coarse)').matches
  const short = Math.min(screen.width, screen.height)
  const byDevice: Quality = touch && short < 600 ? 'low' : 'medium'
  // Device type says little about speed (a gaming laptop can run the browser on its weak built-in GPU at a huge
  // resolution, while a phone is fast): start no higher than what this device managed last time.
  const seen = rememberedQuality()
  return seen && TIERS.indexOf(seen) > TIERS.indexOf(byDevice) ? seen : byDevice
}

/** Highest pixel ratio for this window: at most 1.5 (1.25 on low), and never more than ~2.4 million pixels drawn. */
export function maxDpr(quality: Quality): number {
  const cap = quality === 'high' ? 1.5 : quality === 'medium' ? 1.25 : 1
  const px = Math.max(1, window.innerWidth * window.innerHeight)
  return Math.max(0.6, Math.min(cap, window.devicePixelRatio || 1, Math.sqrt(2.4e6 / px)))
}

/**
 * Image-based light from a soft studio made of light panels (no downloaded HDRI): a warm sun-side panel, a cool sky
 * dome and a bounce from the lawn. Rendered once into a small cube map, so it costs nothing per frame. It gives every
 * material a gentle sheen and fills shadows with sky colour instead of flat grey.
 */
export function SceneEnvironment() {
  return (
    <Environment resolution={128} frames={1} environmentIntensity={0.35}>
      <color attach="background" args={['#bcd9f2']} />
      <Lightformer form="rect" intensity={2.4} color="#fff1d6" position={[12, 14, 9]} scale={[14, 8, 1]} target={[0, 0, 0]} />
      <Lightformer form="circle" intensity={1.2} color="#cfe6ff" position={[0, 18, 0]} scale={18} rotation-x={Math.PI / 2} />
      <Lightformer form="rect" intensity={0.7} color="#a6d38f" position={[0, -6, 0]} scale={[40, 40, 1]} rotation-x={-Math.PI / 2} />
      <Lightformer form="rect" intensity={0.6} color="#ffd9b0" position={[-14, 6, -10]} scale={[10, 6, 1]} target={[0, 0, 0]} />
    </Environment>
  )
}

/**
 * The finishing pass: contact shadows in every corner and under every desk (ambient occlusion), a soft glow on
 * lamps and screens (bloom), a warm, slightly richer grade and a gentle vignette. Filmic tone mapping happens here
 * (the renderer's own tone mapping is switched off while the composer runs).
 */
export function Effects({ quality }: { quality: Quality }) {
  if (quality === 'off') return null
  const finish = [
    <Bloom key="bloom" mipmapBlur luminanceThreshold={0.92} luminanceSmoothing={0.12} intensity={quality === 'low' ? 0.35 : 0.55} radius={0.7} />,
    // Grade after tone mapping, on display values: grading HDR values can push channels negative (black specks).
    <ToneMapping key="tm" mode={ToneMappingMode.ACES_FILMIC} />,
    <HueSaturation key="sat" saturation={0.14} />,
    <BrightnessContrast key="bc" contrast={0.1} />,
    <Vignette key="vig" offset={0.32} darkness={0.42} eskil={false} />,
    <SMAA key="smaa" />,
  ]
  if (quality === 'low') return <EffectComposer multisampling={0}>{finish}</EffectComposer>
  return (
    <EffectComposer multisampling={0}>
      <N8AO
        halfRes={quality === 'medium'}
        quality={quality === 'high' ? 'medium' : 'performance'}
        aoRadius={0.6}
        distanceFalloff={0.5}
        intensity={2.2}
        color="#2a2440"
      />
      {finish}
    </EffectComposer>
  )
}
