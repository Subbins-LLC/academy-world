// Browser voice: speech synthesis for the teacher, speech recognition for the student (SPEC section 5).
// Free and in-browser; no paid voice service.

import { speakable } from '../../functions/src/speakable'
import { teacherBody } from './body'

// ---------- Teacher voice (speech synthesis) ----------

const PREFERRED_VOICES = ['Samantha', 'Google US English', 'Microsoft Aria', 'Microsoft Jenny', 'Karen', 'Moira', 'Tessa', 'Victoria']

let voicesReady: Promise<SpeechSynthesisVoice[]> | null = null
function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  if (!('speechSynthesis' in window)) return Promise.resolve([])
  voicesReady ??= new Promise((resolve) => {
    const got = speechSynthesis.getVoices()
    if (got.length) return resolve(got)
    speechSynthesis.addEventListener('voiceschanged', () => resolve(speechSynthesis.getVoices()), { once: true })
    setTimeout(() => resolve(speechSynthesis.getVoices()), 1500)
  })
  return voicesReady
}

/** Same voice every lesson: the first preferred voice available, else the first English voice. */
export async function teacherVoice(): Promise<SpeechSynthesisVoice | null> {
  const voices = await loadVoices()
  for (const name of PREFERRED_VOICES) {
    const v = voices.find((x) => x.name.startsWith(name) && x.lang.startsWith('en'))
    if (v) return v
  }
  return voices.find((v) => v.lang === 'en-US') ?? voices.find((v) => v.lang.startsWith('en')) ?? null
}

export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window

// ---------- Teacher voice from the speech model (Amazon Polly MP3 via the teacher function) ----------

let audioCtx: AudioContext | null = null
/** Call from a click or key press (browsers only allow audio after a user gesture). */
export function unlockAudio() {
  if (typeof window === 'undefined') return
  audioCtx ??= new AudioContext()
  if (audioCtx.state === 'suspended') void audioCtx.resume()
}

function decode(b64: string): Promise<AudioBuffer> | null {
  if (!audioCtx) return null
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return audioCtx.decodeAudioData(bytes.buffer)
}

/** Dev/recording only: when window.__voiceLog is an array, each played clip is logged (for muxing voice into demo videos). */
function logVoice(b64: string) {
  const w = window as unknown as { __voiceLog?: { at: number; audio: string }[] }
  if (Array.isArray(w.__voiceLog)) w.__voiceLog.push({ at: Date.now(), audio: b64 })
}

/**
 * Speaks text one sentence at a time, as sentences arrive. Drives the teacher's mouth.
 * Falls back to timed mouth movement when the browser has no voices (so the lesson still works silently).
 */
interface QueueItem {
  text: string
  audio?: string
  decoded?: Promise<AudioBuffer> | null
}

export class Speaker {
  private queue: QueueItem[] = []
  private source: AudioBufferSourceNode | null = null
  private busy = false
  private voice: SpeechSynthesisVoice | null = null
  private mouthTimer = 0
  private lastBoundary = 0
  onStart?: () => void
  onIdle?: () => void
  muted = false

  constructor() {
    void teacherVoice().then((v) => (this.voice = v))
    void loadVoices()
  }

  /** Queue a sentence. With `audio` (base64 MP3 from the speech model) it plays that; otherwise the browser voice. */
  speak(sentence: string, audio?: string | null) {
    // Decode right away so the next sentence is ready the moment the current one ends.
    this.queue.push({ text: sentence, audio: audio ?? undefined, decoded: audio ? decode(audio) : null })
    if (!this.busy) this.next()
  }

  get idle() {
    return !this.busy && this.queue.length === 0
  }

  stop() {
    this.queue = []
    try {
      this.source?.stop()
    } catch {
      /* already stopped */
    }
    this.source = null
    if (canSpeak()) speechSynthesis.cancel()
    this.setSpeaking(false)
    this.busy = false
  }

  private setSpeaking(on: boolean) {
    teacherBody.speaking = on
    cancelAnimationFrame(this.mouthTimer)
    if (!on) {
      teacherBody.mouth = 0
      return
    }
    // Mouth: a syllable-like rhythm, boosted at each word boundary.
    const tick = () => {
      const t = performance.now() / 1000
      const sinceWord = (performance.now() - this.lastBoundary) / 1000
      const syllables = 0.45 + 0.35 * Math.abs(Math.sin(t * 13)) + 0.2 * Math.abs(Math.sin(t * 7.3))
      teacherBody.mouth = Math.min(1, syllables * (sinceWord < 0.12 ? 1.15 : 0.9))
      this.mouthTimer = requestAnimationFrame(tick)
    }
    tick()
  }

  private next() {
    const item = this.queue.shift()
    if (item === undefined) {
      this.busy = false
      this.setSpeaking(false)
      this.onIdle?.()
      return
    }
    this.busy = true
    const done = () => this.next()
    if (item.decoded && audioCtx) {
      item.decoded.then(
        (buf) => this.playBuffer(buf, item.audio!, done),
        () => this.speakWithBrowser(item.text, done),
      )
      return
    }
    this.speakWithBrowser(item.text, done)
  }

  /** Play speech-model audio; the mouth follows the audio's loudness. */
  private playBuffer(buf: AudioBuffer, b64: string, done: () => void) {
    const ctx = audioCtx!
    if (!this.busy) return
    const src = ctx.createBufferSource()
    src.buffer = buf
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 512
    src.connect(analyser)
    analyser.connect(ctx.destination)
    const data = new Uint8Array(analyser.fftSize)
    this.source = src
    cancelAnimationFrame(this.mouthTimer)
    teacherBody.speaking = true
    const tick = () => {
      analyser.getByteTimeDomainData(data)
      let sum = 0
      for (const v of data) sum += ((v - 128) / 128) ** 2
      teacherBody.mouth = Math.min(1, Math.sqrt(sum / data.length) * 5)
      this.mouthTimer = requestAnimationFrame(tick)
    }
    src.onended = () => {
      if (this.source !== src) return
      this.source = null
      cancelAnimationFrame(this.mouthTimer)
      teacherBody.mouth = 0
      done()
    }
    logVoice(b64)
    src.start()
    this.onStart?.()
    tick()
  }

  private speakWithBrowser(text: string, done: () => void) {
    if (!canSpeak() || this.muted || !this.voice) {
      // Silent fallback: move the mouth for about as long as the sentence would take to say.
      this.onStart?.()
      this.setSpeaking(true)
      setTimeout(done, Math.max(700, text.split(/\s+/).length * 330))
      return
    }
    const u = new SpeechSynthesisUtterance(speakable(text))
    u.voice = this.voice
    u.lang = this.voice.lang
    u.rate = 1.02
    u.pitch = 1.08
    u.onstart = () => {
      this.onStart?.()
      this.setSpeaking(true)
    }
    u.onboundary = () => (this.lastBoundary = performance.now())
    u.onend = done
    u.onerror = done
    speechSynthesis.speak(u)
  }
}

// ---------- Student voice (speech recognition, push to talk) ----------

type Recognition = {
  lang: string
  continuous: boolean
  interimResults: boolean
  start: () => void
  abort: () => void
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
}

export const canListen = () =>
  typeof window !== 'undefined' && Boolean((window as unknown as Record<string, unknown>).SpeechRecognition || (window as unknown as Record<string, unknown>).webkitSpeechRecognition)

/**
 * Push to talk: start() when Talk/Space goes down, finish() when it goes up.
 * finish() returns what was heard so far right away: it does not wait for silence (SPEC section 7).
 */
export class PushToTalk {
  private rec: Recognition | null = null
  private finalText = ''
  private interim = ''
  onInterim?: (text: string) => void
  onError?: (error: string) => void

  start() {
    const W = window as unknown as Record<string, new () => Recognition>
    const Ctor = W.SpeechRecognition || W.webkitSpeechRecognition
    if (!Ctor) return false
    this.finalText = ''
    this.interim = ''
    const rec = new Ctor()
    rec.lang = 'en-US'
    rec.continuous = true
    rec.interimResults = true
    rec.onresult = (e) => {
      let interim = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]
        if (r.isFinal) this.finalText += r[0].transcript + ' '
        else interim += r[0].transcript
      }
      this.interim = interim
      this.onInterim?.((this.finalText + interim).trim())
    }
    rec.onerror = (e) => {
      if (e.error !== 'aborted' && e.error !== 'no-speech') this.onError?.(e.error)
    }
    this.rec = rec
    rec.start()
    return true
  }

  finish(): string {
    const text = (this.finalText + this.interim).trim()
    this.rec?.abort()
    this.rec = null
    return text
  }
}
