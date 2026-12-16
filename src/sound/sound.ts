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
  if (v) {
    stopRoomTone()
    stopMusic()
  } else if (musicOn) startMusic()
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
      if (musicOn && !music && !muted) startMusic()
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

// ---------- Campus music (generated in the browser: no files, no licences) ----------
// A slow, warm chord loop (I-vi-IV-V in C) with soft plucked notes on top. Quiet, and it ducks to near-silence
// during a lesson so it never competes with the teacher's voice.
let music: { gain: GainNode; timer: number } | null = null
// Off by default: music is a choice the user makes, never forced on them (Chris, Dec 15).
let musicOn = localStorage.getItem('music') === '1'
const musicListeners = new Set<() => void>()
export const isMusicOn = () => musicOn
export function setMusicOn(v: boolean) {
  musicOn = v
  localStorage.setItem('music', v ? '1' : '0')
  if (v && !muted) startMusic()
  else stopMusic()
  musicListeners.forEach((l) => l())
}
export function useMusicOn() {
  return useSyncExternalStore(
    (l) => (musicListeners.add(l), () => musicListeners.delete(l)),
    () => musicOn,
  )
}
const CHORDS = [
  [261.63, 329.63, 392.0], // C
  [220.0, 261.63, 329.63], // Am
  [174.61, 220.0, 261.63], // F
  [196.0, 246.94, 293.66], // G
]
const MELODY = [523.25, 587.33, 659.25, 783.99, 659.25, 587.33, 523.25, 440.0]

function note(dest: AudioNode, freq: number, at: number, len: number, vol: number, type: OscillatorType) {
  if (!ctx) return
  const o = ctx.createOscillator()
  const g = ctx.createGain()
  o.type = type
  o.frequency.value = freq
  g.gain.setValueAtTime(0, at)
  g.gain.linearRampToValueAtTime(vol, at + Math.min(0.6, len * 0.3))
  g.gain.exponentialRampToValueAtTime(0.0001, at + len)
  o.connect(g).connect(dest)
  o.start(at)
  o.stop(at + len + 0.05)
}

/** Start the campus music if the user has turned it on (call after a user gesture). Safe to call repeatedly. */
export function startMusic() {
  if (!musicOn || muted || music) return
  unlockSound()
  if (!ctx) return
  const gain = ctx.createGain()
  gain.gain.value = 0
  gain.gain.linearRampToValueAtTime(0.05, ctx.currentTime + 2)
  const lp = ctx.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.value = 1800
  gain.connect(lp).connect(ctx.destination)
  const BAR = 3.2
  let bar = 0
  let next = ctx.currentTime + 0.1
  const schedule = () => {
    if (!ctx || !music) return
    while (next < ctx.currentTime + 1.5) {
      const chord = CHORDS[bar % CHORDS.length]
      for (const f of chord) note(gain, f / 2, next, BAR * 1.1, 0.12, 'sine')
      note(gain, chord[0] / 4, next, BAR, 0.14, 'triangle')
      for (let k = 0; k < 4; k++) {
        if ((bar + k) % 3 === 2) continue
        note(gain, MELODY[(bar * 3 + k * 2) % MELODY.length], next + k * (BAR / 4), 0.9, 0.05, 'triangle')
      }
      next += BAR
      bar++
    }
  }
  music = { gain, timer: 0 }
  schedule()
  music.timer = window.setInterval(schedule, 500)
}

export function stopMusic() {
  if (!music) return
  clearInterval(music.timer)
  const g = music.gain
  if (ctx) {
    g.gain.cancelScheduledValues(ctx.currentTime)
    g.gain.setTargetAtTime(0, ctx.currentTime, 0.3)
    setTimeout(() => g.disconnect(), 1500)
  }
  music = null
}

/** Quiet the music during a lesson (it keeps playing very softly under the room tone). */
export function duckMusic(on: boolean) {
  if (!music || !ctx) return
  music.gain.gain.setTargetAtTime(on ? 0.008 : 0.05, ctx.currentTime, 0.6)
}
