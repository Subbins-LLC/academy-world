// Ms. Kim's voice. Server-side only.
//   TTS_PROVIDER=google (default): Google Cloud Text-to-Speech, Chirp 3 HD voices (natural, ~0.35 s per sentence).
//     Uses the function's own service account; no key needed. Locally (emulator) it falls back to the operator's gcloud login.
//   TTS_PROVIDER=polly: Amazon Polly (AWS keys in Secret Manager: AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY).
// Chosen 2026-12-14 after comparing samples (voice-samples/index.html): Chirp 3 HD "Sulafat" (warm).
import { exec, execSync } from 'node:child_process'
import { PollyClient, SynthesizeSpeechCommand, type Engine, type VoiceId } from '@aws-sdk/client-polly'
import { GoogleAuth } from 'google-auth-library'
import { defineSecret } from 'firebase-functions/params'
import { speakable } from './speakable.js'

export const AWS_ACCESS_KEY_ID = defineSecret('AWS_ACCESS_KEY_ID')
export const AWS_SECRET_ACCESS_KEY = defineSecret('AWS_SECRET_ACCESS_KEY')
export const VOICE_SECRETS = [AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY]

const provider = () => (process.env.TTS_PROVIDER?.trim().toLowerCase() || 'google') as 'google' | 'polly'
export const voiceName = () => process.env.TTS_VOICE?.trim() || (provider() === 'google' ? 'en-US-Chirp3-HD-Sulafat' : 'Ruth')

// ---------- Google Cloud Text-to-Speech ----------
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

async function googleSynthesize(text: string, voice?: string | null, rate?: number, retry = true): Promise<Buffer> {
  const token = await googleToken(!retry)
  const project = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT || 'academy-world-subbins'
  const r = await fetch('https://texttospeech.googleapis.com/v1/text:synthesize', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      // Needed when calling with a user login (emulator); harmless with the service account.
      'x-goog-user-project': project.startsWith('demo-') ? 'academy-world-subbins' : project,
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

/** One sentence to MP3. Returns null if the voice service fails, so the lesson falls back to the browser voice. */
export async function synthesize(text: string, voice?: string | null, rate?: number): Promise<Buffer | null> {
  text = speakable(text) // "Ms. Kim" is said "Miz Kim", never spelled out
  try {
    return provider() === 'google' ? await googleSynthesize(text, voice, rate) : await pollySynthesize(text)
  } catch (e) {
    console.error(`TTS (${provider()}) failed: ${(e as Error).message}`)
    return null
  }
}
