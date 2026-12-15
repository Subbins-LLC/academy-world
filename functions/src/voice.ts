// Ms. Kim's voice: Amazon Polly (generative voice), chosen by Chris. Server-side only.
// AWS keys come from Secret Manager (AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY) and are never logged.
import { PollyClient, SynthesizeSpeechCommand, type Engine, type VoiceId } from '@aws-sdk/client-polly'
import { defineSecret } from 'firebase-functions/params'

export const AWS_ACCESS_KEY_ID = defineSecret('AWS_ACCESS_KEY_ID')
export const AWS_SECRET_ACCESS_KEY = defineSecret('AWS_SECRET_ACCESS_KEY')
export const VOICE_SECRETS = [AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY]

let client: PollyClient | null = null
function polly(): PollyClient {
  client ??= new PollyClient({
    region: process.env.AWS_REGION?.trim() || 'us-west-2',
    credentials: { accessKeyId: AWS_ACCESS_KEY_ID.value(), secretAccessKey: AWS_SECRET_ACCESS_KEY.value() },
  })
  return client
}

export const voiceName = () => process.env.TTS_VOICE?.trim() || 'Ruth'

/** One sentence to MP3 (24 kHz). Returns null if the voice service fails, so the lesson can fall back to the browser voice. */
export async function synthesize(text: string): Promise<Buffer | null> {
  try {
    const r = await polly().send(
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
  } catch (e) {
    console.error(`Polly failed: ${(e as Error).name}`)
    return null
  }
}
