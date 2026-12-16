// Sound (SPEC Phase 14). All sounds are free CC0 Kenney packs (see CREDITS.md), except the soft room tone,
// which is generated in the browser. One mute button controls everything; the choice is remembered.

import { useSyncExternalStore } from 'react'

const FILES = {
  bell: '/audio/bong_001.ogg',
  correct: '/audio/confirmation_002.ogg',
  click: '/audio/select_001.ogg',
  door: '/audio/open_001.ogg',
  wrong: '/audio/error_004.ogg',
  stepGrass: ['/audio/footstep_grass_000.ogg', '/audio/footstep_grass_001.ogg', '/audio/footstep_grass_002.ogg'],
  stepCarpet: ['/audio/footstep_carpet_000.ogg', '/audio/footstep_carpet_001.ogg', '/audio/footstep_carpet_002.ogg'],
}
export type SoundName = keyof typeof FILES

let muted = localStorage.getItem('muted') === '1'
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
export const isMuted = () => muted
export function setMuted(v: boolean) {
  muted = v
  localStorage.setItem('muted', v ? '1' : '0')
  if (v) stopRoomTone()
  emit()
}
export function useMuted() {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => muted,
  )
}

let ctx: AudioContext | null = null
const buffers = new Map<string, AudioBuffer>()
let stepIndex = 0

/** Call from a click or key press (browsers only allow audio after a user gesture). */
export function unlockSound() {
  if (typeof window === 'undefined') return
  ctx ??= new AudioContext()
  if (ctx.state === 'suspended') void ctx.resume()
}

// Every button gets a soft click, so the whole app feels responsive (one listener, capture phase).
if (typeof document !== 'undefined') {
  document.addEventListener(
    'click',
    (e) => {
      const el = (e.target as HTMLElement | null)?.closest?.('button, [role=button]') as HTMLButtonElement | null
      if (!el || el.disabled) return
      if (!ctx) unlockSound()
      void play('click', 0.14)
    },
    true,
  )
}

async function load(url: string): Promise<AudioBuffer | null> {
  if (!ctx) return null
  if (buffers.has(url)) return buffers.get(url)!
  try {
    const r = await fetch(url)
    const b = await ctx.decodeAudioData(await r.arrayBuffer())
    buffers.set(url, b)
    return b
  } catch {
    return null
  }
}

/** Play a one-shot sound. `volume` 0..1. */
export async function play(name: SoundName, volume = 0.5) {
  if (muted || !ctx) return
  const entry = FILES[name]
  const url = Array.isArray(entry) ? entry[stepIndex++ % entry.length] : entry
  const buf = await load(url)
  if (!buf || muted) return
  const src = ctx.createBufferSource()
  src.buffer = buf
  const gain = ctx.createGain()
  gain.gain.value = volume
  src.connect(gain).connect(ctx.destination)
  src.start()
}

/** Footsteps: call while walking; the caller decides the pace. */
export function footstep(surface: 'grass' | 'carpet', volume = 0.18) {
  void play(surface === 'grass' ? 'stepGrass' : 'stepCarpet', volume)
}

// ---------- Soft room tone (generated, no file) ----------
let tone: { src: AudioBufferSourceNode; gain: GainNode } | null = null
export function startRoomTone() {
  if (muted || !ctx || tone) return
  const len = ctx.sampleRate * 4
  const buf = ctx.createBuffer(1, len, ctx.sampleRate)
  const data = buf.getChannelData(0)
  let last = 0
  for (let i = 0; i < len; i++) {
    // Brown-ish noise: quiet, warm, loops seamlessly enough at low volume.
    last = (last + (Math.random() * 2 - 1) * 0.02) * 0.995
    data[i] = last
  }
  const src = ctx.createBufferSource()
  src.buffer = buf
  src.loop = true
  const lp = ctx.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.value = 420
  const gain = ctx.createGain()
  gain.gain.value = 0.045
  src.connect(lp).connect(gain).connect(ctx.destination)
  src.start()
  tone = { src, gain }
}
export function stopRoomTone() {
  if (!tone) return
  try {
    tone.src.stop()
  } catch {
    /* already stopped */
  }
  tone = null
}

/** Lower the room tone while the teacher speaks, so her voice sits clearly on top of it. */
export function duckRoomTone(on: boolean) {
  if (!tone || !ctx) return
  tone.gain.gain.setTargetAtTime(on ? 0.012 : 0.045, ctx.currentTime, 0.12)
}
