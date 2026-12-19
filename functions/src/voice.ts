// The AI teachers' voice. Server-side only.
//   TTS_PROVIDER=elevenlabs (main, Dec 15 at Chris's request): ElevenLabs text-to-speech, streamed as raw 24 kHz PCM
//     while it is generated. Key: ELEVENLABS_API_KEY in Secret Manager (functions/.secret.local for the emulator).
//     Model: ELEVENLABS_MODEL (default eleven_v4). Voices: one ElevenLabs voice per teacher (teachers.ts), overridable
//     by the academy's own pick. If ElevenLabs fails, Chirp 3 HD keeps the lesson speaking, then the browser voice.
//   TTS_PROVIDER=gemini (default): Google Gemini TTS on Vertex AI (gemini-2.5-flash-tts), chosen by Chris 2026-12-15
//     for its natural, expressive English. Audio is streamed to the browser as raw PCM (first sound ~0.7 s).
//     Uses the function's own service account; no key needed. Locally (emulator) it falls back to the operator's gcloud login.
//     If Vertex AI is unreachable it falls back to Google Cloud Text-to-Speech (Chirp 3 HD), then the browser voice.
//   TTS_PROVIDER=google: Google Cloud Text-to-Speech, Chirp 3 HD voices (~0.35 s per sentence, MP3).
//   TTS_PROVIDER=polly: Amazon Polly (AWS keys in Secret Manager: AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY).
import { exec, execSync } from 'node:child_process'
import { PollyClient, SynthesizeSpeechCommand, type Engine, type VoiceId } from '@aws-sdk/client-polly'
import { GoogleAuth } from 'google-auth-library'
import { defineSecret } from 'firebase-functions/params'
import type { ElevenLabsClient } from '@elevenlabs/elevenlabs-js'
import { speakable } from './speakable.js'

export const AWS_ACCESS_KEY_ID = defineSecret('AWS_ACCESS_KEY_ID')
export const AWS_SECRET_ACCESS_KEY = defineSecret('AWS_SECRET_ACCESS_KEY')
// ElevenLabs key: ELEVENLABS_API_KEY in Secret Manager, exposed to these functions as an env var.
export const VOICE_SECRETS = [AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, 'ELEVENLABS_API_KEY']

type Provider = 'elevenlabs' | 'gemini' | 'google' | 'polly'
const provider = () => (process.env.TTS_PROVIDER?.trim().toLowerCase() || 'elevenlabs') as Provider
export const voiceName = () => process.env.TTS_VOICE?.trim() || 'en-US-Chirp3-HD-Sulafat'

/** The stored voice names keep their Chirp 3 HD form ("en-US-Chirp3-HD-Sulafat"); Gemini uses the same voice names. */
export const geminiVoice = (voice?: string | null) => {
  const raw = (voice || voiceName()).trim()
  const short = raw.replace(/^en-[A-Z]{2}-Chirp3-HD-/i, '').replace(/^.*-HD-/, '')
  return /^[A-Za-z]+$/.test(short) ? short : 'Sulafat'
}
const geminiModel = () => process.env.TTS_MODEL?.trim() || 'gemini-2.5-flash-tts'
const geminiLocation = () => process.env.TTS_LOCATION?.trim() || 'us-central1'

/** Style and pace instructions for Gemini TTS (it takes natural-language direction instead of a speaking-rate number). */
export function geminiPrompt(text: string, rate?: number, voiceStyle?: string): string {
  const style = voiceStyle?.trim() || 'Speak warmly, like a kind, encouraging English teacher talking to a student.'
  const r = rate ?? (Number(process.env.TTS_RATE) || 1.0)
  const pace = r <= 0.92 ? ' Speak slowly and clearly, with gentle pauses.' : r >= 1.08 ? ' Speak at a slightly brisker, lively pace.' : ' Speak clearly at a natural teaching pace.'
  return `${style}${pace} ${text}`
}

// ---------- Google auth (shared by Vertex AI and Cloud Text-to-Speech) ----------
const auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-platform'] })
let tokenCache: { token: string; until: number } | null = null
async function googleToken(fresh = false): Promise<string> {
  // In the cloud the Google auth library caches and refreshes the token itself; don't add our own cache there.
  if (process.env.FUNCTIONS_EMULATOR !== 'true') return (await (await auth.getClient()).getAccessToken()).token ?? ''
  // Emulator: the operator's gcloud login, cached briefly (gcloud may hand back a token that is close to expiring).
  // A minute before the cache runs out it is refreshed in the background, so a lesson turn never waits for gcloud.
  if (!fresh && tokenCache && tokenCache.until > Date.now()) {
    if (tokenCache.until - Date.now() < 60_000 && !refreshing) {
      refreshing = true
      exec('gcloud auth print-access-token', (err, out) => {
        refreshing = false
        if (!err && out.trim()) tokenCache = { token: out.trim(), until: Date.now() + 5 * 60_000 }
      })
    }
    return tokenCache.token
  }
  const token = execSync('gcloud auth print-access-token', { encoding: 'utf8' }).trim()
  tokenCache = { token, until: Date.now() + 5 * 60_000 }
  return token
}
let refreshing = false
const realProject = () => {
  const project = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT || 'academy-world-subbins'
  return project.startsWith('demo-') ? 'academy-world-subbins' : project
}

// ---------- Google Gemini TTS (Vertex AI) ----------
function geminiUrl(stream: boolean): string {
  const loc = geminiLocation()
  return `https://${loc}-aiplatform.googleapis.com/v1/projects/${realProject()}/locations/${loc}/publishers/google/models/${geminiModel()}:${stream ? 'streamGenerateContent?alt=sse' : 'generateContent'}`
}

function geminiBody(prompt: string, voice?: string | null) {
  return JSON.stringify({
    contents: [{ role: 'user', parts: [{ text: prompt.slice(0, 1800) }] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: { languageCode: 'en-US', voiceConfig: { prebuiltVoiceConfig: { voiceName: geminiVoice(voice) } } },
    },
  })
}

async function geminiFetch(stream: boolean, prompt: string, voice?: string | null, retry = true): Promise<Response> {
  const token = await googleToken(!retry)
  const r = await fetch(geminiUrl(stream), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      // Needed when calling with a user login (emulator); harmless with the service account.
      'x-goog-user-project': realProject(),
    },
    body: geminiBody(prompt, voice),
  })
  if (r.status === 401 && retry) return geminiFetch(stream, prompt, voice, false) // expired token: fetch a fresh one once
  if (!r.ok) {
    const msg = (await r.text()).replace(/\s+/g, ' ').slice(0, 160)
    throw new Error(`Gemini TTS ${r.status}: ${msg}`)
  }
  return r
}

/** All the PCM (24 kHz, 16-bit mono) for one sentence, from a non-streaming Gemini call. */
async function geminiSynthesize(text: string, voice?: string | null, rate?: number, voiceStyle?: string): Promise<Buffer> {
  const r = await geminiFetch(false, geminiPrompt(text, rate, voiceStyle), voice)
  const j = (await r.json()) as { candidates?: { content?: { parts?: { inlineData?: { data?: string } }[] } }[] }
  const parts = j.candidates?.[0]?.content?.parts ?? []
  const pcm = parts.map((p) => Buffer.from(p.inlineData?.data ?? '', 'base64'))
  const out = Buffer.concat(pcm)
  if (!out.length) throw new Error('Gemini TTS returned no audio')
  return out
}

/** One sentence of speech as base64 PCM chunks (24 kHz, 16-bit mono), as they are generated. */
export async function* geminiStream(text: string, voice?: string | null, rate?: number, voiceStyle?: string): AsyncGenerator<string> {
  const r = await geminiFetch(true, geminiPrompt(text, rate, voiceStyle), voice)
  if (!r.body) throw new Error('Gemini TTS returned no stream')
  const reader = r.body.getReader()
  const dec = new TextDecoder()
  let buf = ''
  let got = 0
  const parse = (line: string): Buffer | null => {
    const l = line.trim()
    if (!l.startsWith('data:')) return null
    const js = l.slice(5).trim()
    if (!js || js === '[DONE]') return null
    try {
      const d = JSON.parse(js) as { candidates?: { content?: { parts?: { inlineData?: { data?: string } }[] } }[] }
      const parts = (d.candidates?.[0]?.content?.parts ?? []).map((p) => p.inlineData?.data).filter(Boolean) as string[]
      return parts.length ? Buffer.concat(parts.map((x) => Buffer.from(x, 'base64'))) : null
    } catch {
      return null
    }
  }
  // The first chunk goes out at once (so speech starts early); after that, chunks are batched to ~0.25 s of audio.
  let batch: Buffer[] = []
  let bytes = 0
  const take = (pcm: Buffer | null): string | null => {
    if (!pcm?.length) return null
    if (!got) {
      got++
      return pcm.toString('base64')
    }
    batch.push(pcm)
    bytes += pcm.length
    if (bytes < 12000) return null
    const out = Buffer.concat(batch)
    batch = []
    bytes = 0
    return out.toString('base64')
  }
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    buf += dec.decode(value, { stream: true })
    let nl: number
    while ((nl = buf.indexOf('\n')) >= 0) {
      const chunk = take(parse(buf.slice(0, nl)))
      buf = buf.slice(nl + 1)
      if (chunk) yield chunk
    }
  }
  const last = take(parse(buf))
  if (last) yield last
  if (batch.length) yield Buffer.concat(batch).toString('base64')
  if (!got) throw new Error('Gemini TTS returned no audio')
}

/** Wraps raw PCM (24 kHz, 16-bit mono) in a WAV header so the browser can decode it like an MP3. */
export function wav(pcm: Buffer, rate = 24000): Buffer {
  const h = Buffer.alloc(44)
  h.write('RIFF', 0)
  h.writeUInt32LE(36 + pcm.length, 4)
  h.write('WAVE', 8)
  h.write('fmt ', 12)
  h.writeUInt32LE(16, 16)
  h.writeUInt16LE(1, 20) // PCM
  h.writeUInt16LE(1, 22) // mono
  h.writeUInt32LE(rate, 24)
  h.writeUInt32LE(rate * 2, 28)
  h.writeUInt16LE(2, 32)
  h.writeUInt16LE(16, 34)
  h.write('data', 36)
  h.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([h, pcm])
}

// ---------- Google Cloud Text-to-Speech (Chirp 3 HD; fallback) ----------
async function googleSynthesize(text: string, voice?: string | null, rate?: number, retry = true): Promise<Buffer> {
  const token = await googleToken(!retry)
  const r = await fetch('https://texttospeech.googleapis.com/v1/text:synthesize', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      // Needed when calling with a user login (emulator); harmless with the service account.
      'x-goog-user-project': realProject(),
    },
    body: JSON.stringify({
      input: { text: text.slice(0, 1500) },
      voice: { languageCode: 'en-US', name: voice || voiceName() },
      audioConfig: { audioEncoding: 'MP3', sampleRateHertz: 24000, speakingRate: rate ?? (Number(process.env.TTS_RATE) || 1.0) },
    }),
  })
  if (r.status === 401 && retry) return googleSynthesize(text, voice, rate, false) // expired token: fetch a fresh one once
  const j = (await r.json()) as { audioContent?: string; error?: { message?: string } }
  if (!j.audioContent) throw new Error(`Google TTS ${r.status}: ${j.error?.message?.slice(0, 120) ?? ''}`)
  return Buffer.from(j.audioContent, 'base64')
}

// ---------- Amazon Polly (fallback) ----------
let polly: PollyClient | null = null
async function pollySynthesize(text: string): Promise<Buffer> {
  polly ??= new PollyClient({
    region: process.env.AWS_REGION?.trim() || 'us-west-2',
    credentials: { accessKeyId: AWS_ACCESS_KEY_ID.value(), secretAccessKey: AWS_SECRET_ACCESS_KEY.value() },
  })
  const r = await polly.send(
    new SynthesizeSpeechCommand({
      Text: text.slice(0, 1500),
      VoiceId: voiceName() as VoiceId,
      Engine: (process.env.TTS_ENGINE?.trim() || 'generative') as Engine,
      OutputFormat: 'mp3',
      SampleRate: '24000',
    }),
  )
  const chunks: Uint8Array[] = []
  for await (const c of r.AudioStream as AsyncIterable<Uint8Array>) chunks.push(c)
  return Buffer.concat(chunks)
}

// ---------- ElevenLabs ----------
/** An ElevenLabs voice id (20 letters/digits), as opposed to a Google voice name. */
export const isElevenVoice = (v?: string | null) => Boolean(v && /^[A-Za-z0-9]{20}$/.test(v))
const elevenModel = () => process.env.ELEVENLABS_MODEL?.trim() || 'eleven_v4'
const DEFAULT_ELEVEN_VOICE = 'cgSgspJ2msm6clMCkdW9' // Jessica: Ms. Kim's voice (Chris's pick, ElevenLabs pre-made)
let eleven: ElevenLabsClient | null = null
// Loaded on first use: the ElevenLabs SDK is ~90% of this bundle's start-up time, and every function instance
// (front desk, reports, ...) would otherwise pay for it on a cold start.
const elevenClient = async () => {
  if (!eleven) {
    const { ElevenLabsClient } = await import('@elevenlabs/elevenlabs-js')
    eleven = new ElevenLabsClient({ apiKey: process.env.ELEVENLABS_API_KEY?.trim() || '' })
  }
  return eleven
}
/** Load the ElevenLabs SDK ahead of the first sentence (the classroom warm-up calls this). No request, no credits. */
export async function preloadVoice(): Promise<void> {
  if (provider() === 'elevenlabs') await elevenClient().catch(() => undefined)
}
// Circuit breaker: after an ElevenLabs failure (no key, plan limit, outage) skip it for a minute so every sentence
// falls straight back to Chirp 3 HD instead of paying the failed request's latency again and again.
let elevenDownUntil = 0
const ELEVEN_COOLDOWN_MS = 60_000
const elevenUp = () => Date.now() >= elevenDownUntil
function elevenFailed(e: unknown): never {
  elevenDownUntil = Date.now() + ELEVEN_COOLDOWN_MS
  throw e instanceof Error ? e : new Error(String(e))
}
/** Time allowed for ElevenLabs to produce its first audio before falling back (keeps replies under ~2 s). */
const ELEVEN_FIRST_MS = Number(process.env.ELEVENLABS_FIRST_MS) || 1200
/** Time allowed to open the stream (client ready, request accepted) before the first-audio clock starts. */
const ELEVEN_OPEN_MS = Number(process.env.ELEVENLABS_OPEN_MS) || 2500
// A slow first byte is not an outage: live on Dec 18 one 1.2 s first byte paused ElevenLabs for a whole minute and
// switched every lesson's voice to Chirp 3 HD. A slow sentence now falls back for that sentence only (the caller
// asks Chirp directly for it); only ELEVEN_SLOW_LIMIT slow sentences in a row count as an outage. Hard errors
// (refused connection, plan limit, no audio) still pause it at once.
const ELEVEN_SLOW_LIMIT = Number(process.env.ELEVENLABS_SLOW_LIMIT) || 3
const ELEVEN_SLOW_MARK = 'ElevenLabs took over '
let elevenSlowStreak = 0
function elevenSlow(e: unknown): never {
  elevenSlowStreak++
  if (elevenSlowStreak >= ELEVEN_SLOW_LIMIT) elevenFailed(e)
  throw e instanceof Error ? e : new Error(String(e))
}

/** Request options for one sentence. Eleven v4 takes only stability/similarity (no speed); v2.5 Flash also takes speed. */
function elevenRequest(text: string, rate: number | undefined, outputFormat: 'pcm_24000' | 'mp3_44100_128', model = elevenModel()) {
  const v4 = model.startsWith('eleven_v4') || model === 'eleven_v3'
  const speed = Math.max(0.7, Math.min(1.2, rate ?? 1))
  return {
    text: text.slice(0, 1500),
    modelId: model,
    outputFormat,
    applyTextNormalization: 'auto' as const,
    ...(model === 'eleven_multilingual_v2' ? {} : { languageCode: 'en' }),
    voiceSettings: v4 ? { stability: 0.5, similarityBoost: 0.75 } : { stability: 0.5, similarityBoost: 0.75, style: 0.15, useSpeakerBoost: true, speed },
  }
}

/** One sentence as base64 PCM chunks (24 kHz, 16-bit mono): first chunk at once, then ~0.25 s batches. */
async function* elevenStream(text: string, voice: string, rate?: number, model?: string): AsyncGenerator<string> {
  if (!elevenUp()) throw new Error('ElevenLabs paused after a recent failure')
  // Opening the stream (the SDK on a fresh instance, the request, its response headers) has its own deadline: on Dec 19
  // a fresh instance waited ~23 s here with no clock at all. The first-audio clock below starts once it is open, as
  // before (folding both into 1.2 s sent every sentence to the backup voice).
  let stream: ReadableStream<Uint8Array>
  {
    let timer: ReturnType<typeof setTimeout> | undefined
    const deadline = new Promise<never>((_, rej) => (timer = setTimeout(() => rej(new Error(`${ELEVEN_SLOW_MARK}${ELEVEN_OPEN_MS} ms to open`)), ELEVEN_OPEN_MS)))
    try {
      stream = await Promise.race([(async () => (await elevenClient()).textToSpeech.stream(voice, elevenRequest(text, rate, 'pcm_24000', model)))(), deadline])
    } catch (e) {
      if (e instanceof Error && e.message.startsWith(ELEVEN_SLOW_MARK)) elevenSlow(e)
      elevenFailed(e)
    } finally {
      clearTimeout(timer)
    }
  }
  const it = (stream as unknown as AsyncIterable<Uint8Array>)[Symbol.asyncIterator]()
  let pending = Buffer.alloc(0)
  let sent = 0
  for (;;) {
    // The first chunk is on a short clock: if ElevenLabs is slow or refusing, give up and let Chirp 3 HD answer now.
    let next: IteratorResult<Uint8Array>
    if (!sent) {
      let timer: ReturnType<typeof setTimeout> | undefined
      const timeout = new Promise<never>((_, rej) => (timer = setTimeout(() => rej(new Error(`${ELEVEN_SLOW_MARK}${ELEVEN_FIRST_MS} ms`)), ELEVEN_FIRST_MS)))
      try {
        next = await Promise.race([it.next(), timeout])
      } catch (e) {
        try {
          await it.return?.()
        } catch {
          /* already closed */
        }
        if (e instanceof Error && e.message.startsWith(ELEVEN_SLOW_MARK)) elevenSlow(e)
        elevenFailed(e)
      } finally {
        clearTimeout(timer)
      }
    } else {
      try {
        next = await it.next()
      } catch (e) {
        elevenFailed(e)
      }
    }
    if (next.done) break
    const chunk = next.value
    pending = Buffer.concat([pending, Buffer.from(chunk)])
    // Send whole 16-bit samples only: an odd byte waits for the next chunk (an odd split would crackle).
    const want = sent === 0 ? 2 : 12000
    if (pending.length < want) continue
    const even = pending.length - (pending.length % 2)
    if (sent === 0) elevenSlowStreak = 0 // audio arrived: the slow run, if any, is over
    yield pending.subarray(0, even).toString('base64')
    pending = pending.subarray(even)
    sent++
  }
  const even = pending.length - (pending.length % 2)
  if (even > 0) {
    yield pending.subarray(0, even).toString('base64')
    sent++
  }
  if (!sent) throw new Error('ElevenLabs returned no audio')
}

async function elevenSynthesize(text: string, voice: string, rate?: number, model?: string): Promise<Buffer> {
  if (!elevenUp()) throw new Error('ElevenLabs paused after a recent failure')
  try {
    const stream = await (await elevenClient()).textToSpeech.convert(voice, elevenRequest(text, rate, 'mp3_44100_128', model))
    const parts: Buffer[] = []
    for await (const chunk of stream as AsyncIterable<Uint8Array>) parts.push(Buffer.from(chunk))
    const out = Buffer.concat(parts)
    if (!out.length) throw new Error('ElevenLabs returned no audio')
    return out
  } catch (e) {
    elevenFailed(e)
  }
}

/** The teacher's ElevenLabs voice, with an optional env override per teacher (ELEVENLABS_VOICE_MS_KIM / _LUNA / _MAX). */
export function teacherElevenVoice(id: string, preset: string): string {
  const key = id === 'ms-kim' ? 'ELEVENLABS_VOICE_MS_KIM' : id === 'luna' ? 'ELEVENLABS_VOICE_LUNA' : id === 'max' ? 'ELEVENLABS_VOICE_MAX' : ''
  return (key && process.env[key]?.trim()) || preset
}

/** The ElevenLabs voice for a request: an ElevenLabs id as given, otherwise the teacher's default. */
const elevenVoiceFor = (voice?: string | null, fallback?: string | null) =>
  isElevenVoice(voice) ? voice! : isElevenVoice(fallback) ? fallback! : process.env.ELEVENLABS_VOICE?.trim() || DEFAULT_ELEVEN_VOICE
/** The Google voice for a request (an ElevenLabs id can't be read by Google: use the default Chirp voice). */
const googleVoiceFor = (voice?: string | null) => (voice && !isElevenVoice(voice) ? voice : voiceName())

/** True when sentences can be streamed to the browser as they are generated. */
export const canStreamVoice = () => provider() === 'gemini' || provider() === 'elevenlabs'

export interface VoiceOpts {
  /** the teacher's own ElevenLabs voice, used when `voice` is a Google name */
  elevenVoice?: string | null
  /** force an ElevenLabs model (e.g. Flash for "Say it slower", which needs speed control) */
  elevenModel?: string
  /** skip ElevenLabs for this clip and use Chirp 3 HD: for a sentence whose ElevenLabs stream just failed */
  noEleven?: boolean
}

/** One sentence of speech as base64 PCM chunks, for the streaming lesson path. */
export async function* synthesizeStream(text: string, voice?: string | null, rate?: number, voiceStyle?: string, opts: VoiceOpts = {}): AsyncGenerator<string> {
  text = speakable(text) // "Ms. Kim" is said "Miz Kim", never spelled out
  if (provider() === 'elevenlabs') yield* elevenStream(text, elevenVoiceFor(voice, opts.elevenVoice), rate, opts.elevenModel)
  else yield* geminiStream(text, googleVoiceFor(voice), rate, voiceStyle)
}

/** One sentence to an audio file (MP3, or WAV from Gemini). Returns null if every voice service fails, so the lesson falls back to the browser voice. */
export async function synthesize(text: string, voice?: string | null, rate?: number, voiceStyle?: string, opts: VoiceOpts = {}): Promise<Buffer | null> {
  text = speakable(text) // "Ms. Kim" is said "Miz Kim", never spelled out
  const p = provider()
  try {
    // A sentence whose ElevenLabs stream just timed out or failed goes straight to Chirp 3 HD: asking ElevenLabs
    // again here would make the student wait through a second slow request.
    if (p === 'elevenlabs' && opts.noEleven) return await googleSynthesize(text, googleVoiceFor(voice), rate)
    if (p === 'elevenlabs') return await elevenSynthesize(text, elevenVoiceFor(voice, opts.elevenVoice), rate, opts.elevenModel)
    if (p === 'gemini') return wav(await geminiSynthesize(text, googleVoiceFor(voice), rate, voiceStyle))
    if (p === 'google') return await googleSynthesize(text, googleVoiceFor(voice), rate)
    return await pollySynthesize(text)
  } catch (e) {
    console.error(`TTS (${p}) failed: ${(e as Error).message}`)
    if (p === 'gemini' || p === 'elevenlabs') {
      try {
        return await googleSynthesize(text, googleVoiceFor(voice), rate) // Chirp 3 HD keeps the lesson speaking
      } catch (e2) {
        console.error(`TTS (google fallback) failed: ${(e2 as Error).message}`)
      }
    }
    return null
  }
}
