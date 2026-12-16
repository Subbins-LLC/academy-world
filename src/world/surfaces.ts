import * as THREE from 'three'

/**
 * Procedural surface textures, drawn once into small canvases (no downloads, no licences to track): wood planks,
 * floor tiles, carpet and stone pavers. Each is tinted with the room's own floor colour, so rooms keep their identity.
 * Textures repeat in world units: `metres` is how many metres one tile of the texture covers.
 */
type Kind = 'planks' | 'tiles' | 'carpet' | 'pavers'

function rng(seed: number) {
  let s = seed
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16)
  return [n >> 16, (n >> 8) & 255, n & 255]
}

/** A tint of the base colour: f in -1..1 (negative darkens, positive lightens). */
function tint([r, g, b]: [number, number, number], f: number, a = 1) {
  const ch = (v: number) => Math.round(Math.max(0, Math.min(255, f < 0 ? v * (1 + f) : v + (255 - v) * f)))
  return `rgba(${ch(r)},${ch(g)},${ch(b)},${a})`
}

function draw(kind: Kind, base: [number, number, number], seed: number): HTMLCanvasElement {
  const S = 512
  const c = document.createElement('canvas')
  c.width = c.height = S
  const g = c.getContext('2d')!
  const rnd = rng(seed)
  g.fillStyle = tint(base, 0)
  g.fillRect(0, 0, S, S)
  if (kind === 'planks') {
    // 8 rows of boards with staggered joints, gentle per-board colour shifts and long grain lines.
    const rows = 8
    const h = S / rows
    for (let r = 0; r < rows; r++) {
      let x = -rnd() * 200
      while (x < S) {
        const w = 150 + rnd() * 140
        g.fillStyle = tint(base, (rnd() - 0.5) * 0.16)
        g.fillRect(x, r * h, w, h)
        for (let k = 0; k < 7; k++) {
          g.strokeStyle = tint(base, -0.12 - rnd() * 0.1, 0.25)
          g.lineWidth = 0.8 + rnd()
          const y = r * h + 4 + rnd() * (h - 8)
          g.beginPath()
          g.moveTo(x + 4, y)
          g.bezierCurveTo(x + w * 0.3, y + (rnd() - 0.5) * 6, x + w * 0.7, y + (rnd() - 0.5) * 6, x + w - 4, y)
          g.stroke()
        }
        if (rnd() < 0.25) {
          g.fillStyle = tint(base, -0.22, 0.35)
          g.beginPath()
          g.ellipse(x + w * (0.2 + rnd() * 0.6), r * h + h / 2, 5 + rnd() * 4, 2.5, 0, 0, Math.PI * 2)
          g.fill()
        }
        g.fillStyle = tint(base, -0.35, 0.8)
        g.fillRect(x, r * h, 2, h) // end joint
        x += w
      }
      g.fillStyle = tint(base, -0.32, 0.85)
      g.fillRect(0, r * h, S, 2) // long seam
    }
  } else if (kind === 'tiles') {
    const n = 4
    const t = S / n
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        g.fillStyle = tint(base, (rnd() - 0.5) * 0.07 + 0.04)
        g.fillRect(i * t + 3, j * t + 3, t - 6, t - 6)
        // a soft highlight on each tile's top-left, like glazed stone
        const grad = g.createLinearGradient(i * t, j * t, i * t + t, j * t + t)
        grad.addColorStop(0, 'rgba(255,255,255,0.10)')
        grad.addColorStop(1, 'rgba(0,0,0,0.04)')
        g.fillStyle = grad
        g.fillRect(i * t + 3, j * t + 3, t - 6, t - 6)
      }
    g.fillStyle = tint(base, -0.28, 0.9)
    for (let i = 0; i <= n; i++) {
      g.fillRect(i * t - 3, 0, 6, S)
      g.fillRect(0, i * t - 3, S, 6)
    }
  } else if (kind === 'carpet') {
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = tint(base, (rnd() - 0.5) * 0.18, 0.5)
      g.fillRect(rnd() * S, rnd() * S, 2, 2)
    }
  } else {
    // Stone pavers: offset rows of rounded stones with mortar between them.
    g.fillStyle = tint(base, -0.18)
    g.fillRect(0, 0, S, S)
    const rows = 6
    const h = S / rows
    for (let r = 0; r < rows; r++) {
      let x = r % 2 ? -h * 0.6 : 0
      while (x < S) {
        const w = h * (0.9 + rnd() * 0.7)
        g.fillStyle = tint(base, (rnd() - 0.5) * 0.12 + 0.03)
        g.beginPath()
        g.roundRect(x + 4, r * h + 4, w - 8, h - 8, 10)
        g.fill()
        // speckle
        for (let k = 0; k < 30; k++) {
          g.fillStyle = tint(base, (rnd() - 0.5) * 0.3, 0.35)
          g.fillRect(x + 6 + rnd() * (w - 12), r * h + 6 + rnd() * (h - 12), 2, 2)
        }
        x += w
      }
    }
  }
  return c
}

const cache = new Map<string, THREE.CanvasTexture>()

/** A repeating texture for a w × d metre surface. Shared per kind+colour; repeat is set on a clone per surface. */
export function surfaceTexture(kind: Kind, color: string, w: number, d: number, metres: number): THREE.Texture {
  const key = `${kind}:${color}`
  let base = cache.get(key)
  if (!base) {
    base = new THREE.CanvasTexture(draw(kind, hexToRgb(color), kind.length * 97 + color.length))
    base.wrapS = base.wrapT = THREE.RepeatWrapping
    base.colorSpace = THREE.SRGBColorSpace
    base.anisotropy = 8
    cache.set(key, base)
  }
  const t = base.clone()
  t.needsUpdate = true
  t.repeat.set(w / metres, d / metres)
  return t
}

export type { Kind as SurfaceKind }
