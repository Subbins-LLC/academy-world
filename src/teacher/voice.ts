// Browser voice: speech synthesis for the teacher, speech recognition for the student (SPEC section 5).
// Free and in-browser; no paid voice service.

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

/**
 * Speaks text one sentence at a time, as sentences arrive. Drives the teacher's mouth.
 * Falls back to timed mouth movement when the browser has no voices (so the lesson still works silently).
 */
export class Speaker {
  private queue: string[] = []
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

  speak(sentence: string) {
    this.queue.push(sentence)
    if (!this.busy) this.next()
  }

  get idle() {
    return !this.busy && this.queue.length === 0
  }

  stop() {
    this.queue = []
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
    const text = this.queue.shift()
    if (text === undefined) {
      this.busy = false
      this.setSpeaking(false)
      this.onIdle?.()
      return
    }
    this.busy = true
    const done = () => this.next()

    if (!canSpeak() || this.muted || !this.voice) {
      // Silent fallback: move the mouth for about as long as the sentence would take to say.
      this.onStart?.()
      this.setSpeaking(true)
      setTimeout(done, Math.max(700, text.split(/\s+/).length * 330))
      return
    }
    const u = new SpeechSynthesisUtterance(text)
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

  /** Future: play audio from a speech model and move the mouth with its loudness (SPEC 7b: speak(text|audio)). */
  async speakAudio(src: string | Blob) {
    const url = typeof src === 'string' ? src : URL.createObjectURL(src)
    const audio = new Audio(url)
    const ctx = new AudioContext()
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 512
    ctx.createMediaElementSource(audio).connect(analyser)
    analyser.connect(ctx.destination)
    const buf = new Uint8Array(analyser.fftSize)
    teacherBody.speaking = true
    this.onStart?.()
    const tick = () => {
      analyser.getByteTimeDomainData(buf)
      let sum = 0
      for (const v of buf) sum += ((v - 128) / 128) ** 2
      teacherBody.mouth = Math.min(1, Math.sqrt(sum / buf.length) * 6)
      if (!audio.ended) requestAnimationFrame(tick)
    }
    await audio.play()
    tick()
    await new Promise((r) => (audio.onended = r))
    teacherBody.speaking = false
    teacherBody.mouth = 0
    void ctx.close()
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
