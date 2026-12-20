// Browser voice: speech synthesis for the teacher, speech recognition for the student (SPEC section 5).
// Free and in-browser; no paid voice service.

import { speakable } from '../../functions/src/speakable'
import { teacherBody } from './body'
import { duckRoomTone, isMuted, subscribeMuted } from '../sound/sound'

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
  try {
    audioCtx ??= new AudioContext()
    if (audioCtx.state === 'suspended') void audioCtx.resume()
  } catch {
    /* no Web Audio: the browser voice or the silent fallback is used */
  }
}

// Every teacher voice goes through one gain that follows the HUD mute button, so muting takes effect at once,
// even in the middle of a sentence.
let voiceGain: GainNode | null = null
function voiceOut(ctx: AudioContext): AudioNode {
  if (!voiceGain || voiceGain.context !== ctx) {
    voiceGain = ctx.createGain()
    voiceGain.gain.value = isMuted() ? 0 : 1
    voiceGain.connect(ctx.destination)
  }
  return voiceGain
}
if (typeof window !== 'undefined') {
  subscribeMuted(() => {
    if (voiceGain) voiceGain.gain.value = isMuted() ? 0 : 1
    // The browser voice can't be turned down mid-sentence: stop it (the sentence finishes silently).
    if (isMuted() && canSpeak()) speechSynthesis.cancel()
  })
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
  /** browser-voice speaking rate (the slower repeat uses 0.78) */
  rate?: number
  audio?: string
  decoded?: Promise<AudioBuffer> | null
  /** streamed sentence (Gemini TTS): PCM chunks (or a fallback clip) arrive while it is queued or playing */
  stream?: { id: number; chunks: string[]; clip?: string | null; ended: boolean; play: StreamPlay | null }
}

/** Plays one sentence of streamed PCM (24 kHz, 16-bit mono) with no gaps: each chunk is scheduled right after the last. */
class StreamPlay {
  readonly analyser: AnalyserNode
  private nextTime = 0
  private pending = 0
  private sources = new Set<AudioBufferSourceNode>()
  private ended = false
  private finished = false
  private started = false

  constructor(private ctx: AudioContext, private onStart: () => void, private onDone: (started: boolean) => void) {
    this.analyser = ctx.createAnalyser()
    this.analyser.fftSize = 512
    this.analyser.connect(voiceOut(ctx))
  }

  push(b64: string) {
    const bin = atob(b64)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    const n = bytes.length >> 1
    if (!n) return
    const buf = this.ctx.createBuffer(1, n, 24000)
    const ch = buf.getChannelData(0)
    const dv = new DataView(bytes.buffer)
    for (let i = 0; i < n; i++) ch[i] = dv.getInt16(i * 2, true) / 32768
    const src = this.ctx.createBufferSource()
    src.buffer = buf
    src.connect(this.analyser)
    const now = this.ctx.currentTime
    if (!this.started) {
      this.started = true
      this.nextTime = now + 0.06
      this.onStart()
    }
    const at = Math.max(this.nextTime, now + 0.02)
    src.start(at)
    this.nextTime = at + buf.duration
    this.pending++
    this.sources.add(src)
    src.onended = () => {
      this.sources.delete(src)
      this.pending--
      this.finish()
    }
  }

  end() {
    this.ended = true
    this.finish()
  }

  private finish() {
    if (this.finished || !this.ended || this.pending > 0) return
    this.finished = true
    this.analyser.disconnect()
    this.onDone(this.started)
  }

  stop() {
    this.finished = true
    for (const s of this.sources) {
      try {
        s.stop()
      } catch {
        /* already stopped */
      }
    }
    this.sources.clear()
    this.pending = 0
    this.analyser.disconnect()
  }
}

export class Speaker {
  private queue: QueueItem[] = []
  private source: AudioBufferSourceNode | null = null
  private active: { item: QueueItem; play: StreamPlay } | null = null
  private busy = false
  private voice: SpeechSynthesisVoice | null = null
  private mouthTimer = 0
  private lastBoundary = 0
  // Bumped by stop(): a decode, utterance or silent timer from before a stop never plays or advances the queue.
  private epoch = 0
  private silentTimer: ReturnType<typeof setTimeout> | null = null
  // A strong reference to the utterance being spoken (some browsers drop unreferenced utterances mid-sentence).
  private utterance: SpeechSynthesisUtterance | null = null
  onStart?: () => void
  onIdle?: () => void

  constructor() {
    void teacherVoice().then((v) => (this.voice = v))
    void loadVoices()
  }

  /** Queue a sentence. With `audio` (base64 MP3 from the speech model) it plays that; otherwise the browser voice. */
  speak(sentence: string, audio?: string | null, rate?: number) {
    // Decode right away so the next sentence is ready the moment the current one ends.
    let decoded: Promise<AudioBuffer> | null = null
    try {
      decoded = audio ? decode(audio) : null
    } catch {
      decoded = null // a broken clip falls back to the browser voice
    }
    this.queue.push({ text: sentence, rate, audio: audio ?? undefined, decoded })
    if (!this.busy) this.next()
  }

  /** True when the browser can say a sentence aloud right now (voice available and not muted). */
  get canSpeakAloud() {
    return canSpeak() && !isMuted()
  }

  /** Start a streamed sentence: the text first, then audio chunks (streamChunk), then streamEnd. */
  streamStart(id: number, text: string) {
    this.queue.push({ text, stream: { id, chunks: [], ended: false, play: null } })
    if (!this.busy) this.next()
  }

  streamChunk(id: number, b64: string) {
    const item = this.findStream(id)
    if (!item?.stream) return
    if (this.active?.item === item) this.active.play.push(b64)
    else item.stream.chunks.push(b64)
  }

  /** A complete clip (base64 audio) for a streamed sentence whose stream could not start. */
  streamClip(id: number, audio: string | null) {
    const item = this.findStream(id)
    if (!item?.stream) return
    item.stream.clip = audio
    if (this.active?.item !== item) return
    this.active.play.stop()
    this.active = null
    cancelAnimationFrame(this.mouthTimer)
    teacherBody.mouth = 0
    this.playStreamClip(item, () => this.next())
  }

  streamEnd(id: number) {
    const item = this.findStream(id)
    if (!item?.stream) return
    item.stream.ended = true
    if (this.active?.item === item && item.stream.clip === undefined) this.active.play.end()
  }

  /** The queued or playing streamed sentence with this id. */
  private findStream(id: number): QueueItem | undefined {
    if (this.active?.item.stream?.id === id) return this.active.item
    for (let i = this.queue.length - 1; i >= 0; i--) {
      const q = this.queue[i]
      if (q.stream?.id === id) return q
    }
    return undefined
  }

  private playStreamClip(item: QueueItem, done: () => void) {
    const clip = item.stream?.clip ?? null
    const epoch = this.epoch
    if (clip && audioCtx) {
      let d: Promise<AudioBuffer> | null = null
      try {
        d = decode(clip)
      } catch {
        d = null
      }
      if (d) {
        d.then(
          (buf) => epoch === this.epoch && this.playBuffer(buf, clip, done),
          () => epoch === this.epoch && this.speakWithBrowser(item.text, done),
        )
        return
      }
    }
    this.speakWithBrowser(item.text, done)
  }

  get idle() {
    return !this.busy && this.queue.length === 0
  }

  stop() {
    this.epoch++
    this.queue = []
    if (this.silentTimer) clearTimeout(this.silentTimer)
    this.silentTimer = null
    try {
      this.source?.stop()
    } catch {
      /* already stopped */
    }
    this.source = null
    this.active?.play.stop()
    this.active = null
    this.utterance = null
    if (canSpeak()) speechSynthesis.cancel()
    this.setSpeaking(false)
    this.busy = false
    duckRoomTone(false)
  }

  private setSpeaking(on: boolean) {
    teacherBody.speaking = on
    duckRoomTone(on)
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
    if (item.stream) {
      const stream = item.stream
      if (stream.clip !== undefined) {
        this.playStreamClip(item, done)
        return
      }
      if (!audioCtx) {
        this.speakWithBrowser(item.text, done)
        return
      }
      const play = new StreamPlay(
        audioCtx,
        () => this.onStart?.(),
        (started) => {
          if (this.active?.play !== play) return
          this.active = null
          cancelAnimationFrame(this.mouthTimer)
          teacherBody.mouth = 0
          if (!started) {
            // No audio arrived for this sentence: fall back to the browser voice.
            this.speakWithBrowser(item.text, done)
            return
          }
          done()
        },
      )
      stream.play = play
      this.active = { item, play }
      this.startAnalyserMouth(play.analyser)
      const buffered = stream.chunks.splice(0)
      for (const c of buffered) play.push(c)
      if (stream.ended) play.end()
      return
    }
    if (item.decoded && audioCtx) {
      const epoch = this.epoch
      item.decoded.then(
        (buf) => epoch === this.epoch && this.playBuffer(buf, item.audio!, done),
        () => epoch === this.epoch && this.speakWithBrowser(item.text, done, item.rate),
      )
      return
    }
    this.speakWithBrowser(item.text, done, item.rate)
  }

  /** The mouth follows a streamed sentence's loudness. */
  private startAnalyserMouth(analyser: AnalyserNode) {
    cancelAnimationFrame(this.mouthTimer)
    teacherBody.speaking = true
    duckRoomTone(true)
    const data = new Uint8Array(analyser.fftSize)
    const tick = () => {
      analyser.getByteTimeDomainData(data)
      let sum = 0
      for (const v of data) sum += ((v - 128) / 128) ** 2
      teacherBody.mouth = Math.min(1, Math.sqrt(sum / data.length) * 5)
      this.mouthTimer = requestAnimationFrame(tick)
    }
    tick()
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
    analyser.connect(voiceOut(ctx))
    const data = new Uint8Array(analyser.fftSize)
    this.source = src
    cancelAnimationFrame(this.mouthTimer)
    teacherBody.speaking = true
    duckRoomTone(true)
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

  private speakWithBrowser(text: string, done: () => void, rate = 1.02) {
    const epoch = this.epoch
    const finish = () => {
      if (epoch !== this.epoch) return // stopped meanwhile: the queue was already reset
      this.utterance = null
      if (this.silentTimer) clearTimeout(this.silentTimer)
      this.silentTimer = null
      done()
    }
    if (!canSpeak() || isMuted() || !this.voice) {
      // Silent fallback: move the mouth for about as long as the sentence would take to say. Nothing is heard, so
      // this never counts as the voice starting (the reply-speed figure only measures audible speech).
      this.setSpeaking(true)
      this.silentTimer = setTimeout(finish, Math.max(700, (text.split(/\s+/).length * 330) / Math.min(1, rate)))
      return
    }
    const u = new SpeechSynthesisUtterance(speakable(text))
    this.utterance = u
    u.voice = this.voice
    u.lang = this.voice.lang
    u.rate = rate
    u.pitch = 1.08
    u.onstart = () => {
      if (epoch !== this.epoch) return
      this.onStart?.()
      this.setSpeaking(true)
    }
    u.onboundary = () => (this.lastBoundary = performance.now())
    u.onend = finish
    u.onerror = finish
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
  stop: () => void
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
  private session = 0
  private holding = false
  private finals: string[] = []
  private interim = ''
  private startedAt = 0
  private Ctor: (new () => Recognition) | null = null
  /** How long the microphone was open for the last finished turn (ms): the student's speaking time, pauses included. */
  lastMs = 0
  onInterim?: (text: string) => void
  onError?: (error: string) => void

  private text() {
    return [...this.finals, this.interim].join(' ').replace(/\s+/g, ' ').trim()
  }

  /** One recognition run; while the button is still held, a run that ends on its own (a pause, a timeout) restarts. */
  private run(session: number): boolean {
    if (!this.Ctor) return false
    const rec = new this.Ctor()
    rec.lang = 'en-US'
    rec.continuous = true
    rec.interimResults = true
    const base = this.finals.length
    rec.onresult = (e) => {
      if (session !== this.session) return
      // Rebuild this run's text from all of its results (Android Chrome re-sends earlier results; appending them
      // again repeated words).
      const runFinals: string[] = []
      let interim = ''
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i]
        if (r.isFinal) runFinals.push(r[0].transcript.trim())
        else interim += r[0].transcript
      }
      // Some Android builds send each final result as the whole sentence so far: keep the longest, not all of them.
      const merged = runFinals.length > 1 && runFinals.every((f, i) => i === 0 || f.startsWith(runFinals[i - 1])) ? [runFinals[runFinals.length - 1]] : runFinals
      this.finals.splice(base, this.finals.length - base, ...merged.filter(Boolean))
      this.interim = interim.trim()
      this.onInterim?.(this.text())
    }
    rec.onerror = (e) => {
      if (session !== this.session) return
      if (e.error !== 'aborted' && e.error !== 'no-speech') this.onError?.(e.error)
    }
    rec.onend = () => {
      if (session !== this.session) return
      if (this.rec === rec) this.rec = null
      if (this.interim) (this.finals.push(this.interim), (this.interim = ''))
      if (this.holding) this.run(session) // still holding Talk: keep listening
      this.ended?.()
    }
    this.rec = rec
    try {
      rec.start()
    } catch (e) {
      // Chrome throws InvalidStateError if a previous session hasn't fully closed; say so instead of hanging.
      this.rec = null
      this.onError?.((e as Error).message || 'start')
      return false
    }
    return true
  }
  private ended?: () => void

  start() {
    const W = window as unknown as Record<string, new () => Recognition>
    this.Ctor = W.SpeechRecognition || W.webkitSpeechRecognition || null
    if (!this.Ctor) return false
    const session = ++this.session
    this.finals = []
    this.interim = ''
    this.startedAt = Date.now()
    this.holding = true
    if (!this.run(session)) {
      this.holding = false
      return false
    }
    return true
  }

  /**
   * Release: stop listening and wait briefly (at most `graceMs`) for the recogniser to deliver the last words, which
   * arrive about half a second after they are spoken. Aborting at once used to cut off the end of the sentence.
   */
  finish(graceMs = 1200): Promise<string> {
    const session = this.session
    this.holding = false
    this.lastMs = this.startedAt ? Date.now() - this.startedAt : 0
    this.startedAt = 0
    const rec = this.rec
    return new Promise((resolve) => {
      let done = false
      const finishNow = () => {
        if (done) return
        done = true
        clearTimeout(timer)
        this.ended = undefined
        const text = session === this.session ? this.text() : ''
        if (this.rec === rec) this.rec = null
        try { rec?.abort() } catch { /* already closed */ }
        resolve(text)
      }
      const timer = setTimeout(finishNow, rec ? graceMs : 0)
      this.ended = finishNow
      try { rec?.stop() } catch { finishNow() }
      if (!rec) finishNow()
    })
  }

  /** Drop the current turn without sending anything (leaving the lesson, the window losing focus mid-hold). */
  cancel() {
    this.session++
    this.holding = false
    try { this.rec?.abort() } catch { /* already closed */ }
    this.rec = null
  }
}
