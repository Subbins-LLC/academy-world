// Listening comparison for the teachers' voice: the same teacher line through the strongest voices on GCP and AWS.
// Run: npx tsx scripts/voice-samples.ts   (writes voice-samples/compare.html + mp3s; voice-samples/ is git-ignored)
// Needs: gcloud login (Google Cloud TTS) and AWS keys in functions/.secret.local (Polly).
import { execSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(new URL('../functions/package.json', import.meta.url))
const { PollyClient, SynthesizeSpeechCommand, DescribeVoicesCommand } = require('@aws-sdk/client-polly')

const OUT = 'voice-samples'
mkdirSync(OUT, { recursive: true })
const LINE = "Hi Mina! I'm Miz Kim, an AI teacher. Great job last time! Now try saying: I have lived here for three years."
const PROJECT = 'academy-world-subbins'

const secrets = Object.fromEntries(
  readFileSync('functions/.secret.local', 'utf8')
    .split('\n')
    .filter((l) => l.includes('='))
    .map((l) => [l.split('=')[0], l.split('=').slice(1).join('=')]),
)
const polly = new PollyClient({
  region: 'us-west-2',
  credentials: { accessKeyId: secrets.AWS_ACCESS_KEY_ID, secretAccessKey: secrets.AWS_SECRET_ACCESS_KEY },
})

const token = () => execSync('gcloud auth print-access-token', { encoding: 'utf8' }).trim()
let tok = token()

async function google(voice: string): Promise<{ file: string; ms: number }> {
  const t0 = Date.now()
  const r = await fetch('https://texttospeech.googleapis.com/v1/text:synthesize', {
    method: 'POST',
    headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json', 'x-goog-user-project': PROJECT },
    body: JSON.stringify({
      input: { text: LINE },
      voice: { languageCode: 'en-US', name: voice },
      audioConfig: { audioEncoding: 'MP3', sampleRateHertz: 24000 },
    }),
  })
  const j = (await r.json()) as { audioContent?: string; error?: { message?: string } }
  if (r.status === 401) {
    tok = token()
    return google(voice)
  }
  if (!j.audioContent) throw new Error(`${voice}: ${j.error?.message ?? r.status}`)
  const file = `cmp-${voice.toLowerCase()}.mp3`
  writeFileSync(`${OUT}/${file}`, Buffer.from(j.audioContent, 'base64'))
  return { file, ms: Date.now() - t0 }
}

async function aws(voice: string, engine: string): Promise<{ file: string; ms: number }> {
  const t0 = Date.now()
  const r = await polly.send(new SynthesizeSpeechCommand({ Text: LINE, VoiceId: voice, Engine: engine, OutputFormat: 'mp3', SampleRate: '24000' }))
  const chunks: Uint8Array[] = []
  for await (const c of r.AudioStream as AsyncIterable<Uint8Array>) chunks.push(c)
  const file = `cmp-polly-${engine}-${voice.toLowerCase()}.mp3`
  writeFileSync(`${OUT}/${file}`, Buffer.concat(chunks))
  return { file, ms: Date.now() - t0 }
}

type Row = { family: string; voice: string; file: string; ms: number; note?: string }
const rows: Row[] = []
async function add(family: string, voice: string, fn: () => Promise<{ file: string; ms: number }>, note?: string) {
  try {
    const { file, ms } = await fn()
    rows.push({ family, voice, file, ms, note })
    console.log(`${family.padEnd(20)} ${voice.padEnd(28)} ${ms}ms`)
  } catch (e) {
    console.log(`${family.padEnd(20)} ${voice.padEnd(28)} FAILED ${(e as Error).message.slice(0, 100)}`)
  }
}

// Which Polly voices support which engine, on this account?
const engines = ['generative', 'long-form', 'neural']
const pollyVoices: Record<string, string[]> = {}
for (const e of engines) {
  const r = await polly.send(new DescribeVoicesCommand({ Engine: e, LanguageCode: 'en-US' }))
  pollyVoices[e] = (r.Voices ?? []).map((v: { Id: string }) => v.Id)
  console.log(`polly ${e}: ${pollyVoices[e].join(', ')}`)
}

const chirpFemale = ['Sulafat', 'Aoede', 'Kore', 'Leda', 'Despina', 'Callirrhoe', 'Achernar', 'Zephyr', 'Pulcherrima', 'Vindemiatrix', 'Sadachbia', 'Laomedeia', 'Autonoe', 'Algieba']
const chirpMale = ['Charon', 'Puck', 'Fenrir', 'Orus', 'Enceladus', 'Iapetus']
for (const v of chirpFemale) await add('GCP Chirp 3 HD', v, () => google(`en-US-Chirp3-HD-${v}`), v === 'Sulafat' ? 'current voice' : undefined)
for (const v of chirpMale) await add('GCP Chirp 3 HD (male)', v, () => google(`en-US-Chirp3-HD-${v}`))
for (const v of ['en-US-Studio-O', 'en-US-Studio-Q', 'en-US-Casual-K', 'en-US-Polyglot-1']) await add('GCP Studio/Casual', v, () => google(v))
for (const v of ['en-US-Neural2-F', 'en-US-Neural2-J', 'en-US-Neural2-C', 'en-US-Neural2-D']) await add('GCP Neural2', v, () => google(v))
for (const v of pollyVoices.generative ?? []) await add('AWS Polly generative', v, () => aws(v, 'generative'))
for (const v of pollyVoices['long-form'] ?? []) await add('AWS Polly long-form', v, () => aws(v, 'long-form'))
for (const v of (pollyVoices.neural ?? []).slice(0, 8)) await add('AWS Polly neural', v, () => aws(v, 'neural'))

const html = `<!doctype html><meta charset=utf-8><title>Teacher voice comparison (GCP + AWS)</title>
<body style="font-family:system-ui;margin:24px;max-width:1000px">
<h2>Teacher voice comparison — GCP and AWS only</h2>
<p>Same line for every voice: <i>${LINE}</i><br>
"Time" = full audio for that line (lower is better; the reply budget is about 2 s). Pick by ear, then tell me the voice name.</p>
<table cellpadding=6 style="border-collapse:collapse">
<tr><th align=left>Family</th><th align=left>Voice</th><th align=left>Time</th><th></th></tr>
${rows
  .map(
    (r) =>
      `<tr><td>${r.family}</td><td><b>${r.voice}</b>${r.note ? ` ← ${r.note}` : ''}</td><td>${r.ms} ms</td><td><audio controls preload='none' src='${r.file}'></audio></td></tr>`,
  )
  .join('\n')}
</table></body>`
writeFileSync(`${OUT}/compare.html`, html)
writeFileSync(`${OUT}/compare.json`, JSON.stringify(rows, null, 1))
console.log(`\n${rows.length} samples -> ${OUT}/compare.html`)
