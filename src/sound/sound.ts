// Sound (SPEC Phase 14). Every effect is synthesized in the browser (no files, no licences): soft, short and low,
// so the app feels responsive without sounding like a toy. One mute button controls everything; the choice is remembered.

import { useSyncExternalStore } from 'react'
import { localGet, localSet } from '../lib/storage'

export type SoundName = 'bell' | 'correct' | 'click' | 'door' | 'wrong' | 'stepGrass' | 'stepCarpet'

/** Storage can be denied (private modes, strict settings): never let that break sound or the page. */
function readPref(key: string): string | null {
  try {
    return localGet(key)
  } catch {
    return null
  }
}
function writePref(key: string, v: string) {
  try {
    localSet(key, v)
  } catch {
    /* kept in memory for this visit */
  }
}

let muted = readPref('muted') === '1'
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
export const isMuted = () => muted
/** Called on every mute change (the teacher's voice follows the same mute button). Returns an unsubscribe. */
export function subscribeMuted(l: () => void): () => void {
  listeners.add(l)
  return () => listeners.delete(l)
}
export function setMuted(v: boolean) {
  muted = v
  writePref('muted', v ? '1' : '0')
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
// Count of effects actually played, for the automated sound check.
const played: Record<string, number> = {}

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
      void play('click', 0.5)
      if (musicOn && !music && !muted) startMusic()
    },
    true,
  )
}

/** One soft note: a sine with a touch of its octave, gentle attack, natural decay. */
function blip(dest: AudioNode, freq: number, at: number, dur: number, vol: number, type: OscillatorType = 'sine', slideTo?: number) {
  if (!ctx) return
  const o = ctx.createOscillator()
  const g = ctx.createGain()
  o.type = type
  o.frequency.setValueAtTime(freq, at)
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, at + dur * 0.8)
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(vol, at + 0.008)
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur)
  o.connect(g).connect(dest)
  o.start(at)
  o.stop(at + dur + 0.02)
}

/** A short burst of filtered noise: footsteps, door air, the body of a click. */
function noise(dest: AudioNode, at: number, dur: number, vol: number, type: BiquadFilterType, freq: number, q = 0.8, slideTo?: number) {
  if (!ctx) return
  const len = Math.ceil(ctx.sampleRate * (dur + 0.02))
  const buf = ctx.createBuffer(1, len, ctx.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
  const src = ctx.createBufferSource()
  src.buffer = buf
  const f = ctx.createBiquadFilter()
  f.type = type
  f.frequency.setValueAtTime(freq, at)
  f.Q.value = q
  if (slideTo) f.frequency.exponentialRampToValueAtTime(slideTo, at + dur)
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(vol, at + Math.min(0.012, dur * 0.25))
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur)
  src.connect(f).connect(g).connect(dest)
  src.start(at)
  src.stop(at + dur + 0.02)
}

/** Play a one-shot sound. `volume` 0..1 (relative mix). */
export function play(name: SoundName, volume = 0.5) {
  if (muted || !ctx || ctx.state === 'suspended') return
  const t = ctx.currentTime + 0.005
  const v = volume
  const out = ctx.destination
  switch (name) {
    case 'click':
      // a quiet, dry tick: felt more than heard
      noise(out, t, 0.03, 0.035 * v, 'bandpass', 2400, 1.2)
      blip(out, 620, t, 0.035, 0.02 * v, 'sine', 520)
      break
    case 'correct':
      // warm two-note chime (E5 then A5) with a soft octave shimmer
      blip(out, 659.25, t, 0.55, 0.16 * v)
      blip(out, 1318.5, t, 0.25, 0.03 * v)
      blip(out, 880, t + 0.11, 0.8, 0.15 * v)
      blip(out, 1760, t + 0.11, 0.35, 0.028 * v)
      break
    case 'wrong':
      // a gentle, neutral "not quite": one soft low note falling a little, never a buzzer
      blip(out, 349.23, t, 0.22, 0.11 * v, 'triangle', 293.66)
      break
    case 'bell':
      // a school chime: two soft strikes of a bell with quiet partials
      for (const dt of [0, 0.42]) {
        blip(out, 784, t + dt, 1.3, 0.12 * v)
        blip(out, 1176, t + dt, 0.7, 0.04 * v)
        blip(out, 2350, t + dt, 0.3, 0.012 * v)
      }
      break
    case 'door':
      // a soft breath of air as the door swings
      noise(out, t, 0.32, 0.07 * v, 'bandpass', 420, 0.7, 1100)
      break
    case 'stepGrass':
      noise(out, t, 0.07, 0.09 * v, 'lowpass', 750 + Math.random() * 250, 0.7)
      break
    case 'stepCarpet':
      noise(out, t, 0.06, 0.07 * v, 'lowpass', 320 + Math.random() * 120, 0.7)
      break
  }
  played[name] = (played[name] ?? 0) + 1
  ;(window as unknown as { __sound?: unknown }).__sound = { played: () => ({ ...played }) }
}

/** Footsteps: call while walking; the caller decides the pace. */
export function footstep(surface: 'grass' | 'carpet', volume = 0.18) {
  play(surface === 'grass' ? 'stepGrass' : 'stepCarpet', Math.min(1, volume / 0.18) * 0.55)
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
let musicOn = readPref('music') === '1'
const musicListeners = new Set<() => void>()
export const isMusicOn = () => musicOn
export function setMusicOn(v: boolean) {
  musicOn = v
  writePref('music', v ? '1' : '0')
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
    // After the tab was in the background the timer falls behind: skip ahead instead of playing a burst of notes.
    if (next < ctx.currentTime) next = ctx.currentTime + 0.05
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
