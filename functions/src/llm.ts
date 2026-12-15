// LLM client (OpenAI-compatible chat completions). Server-side only.
// Provider: INFERENCE_PROVIDER = openscale (default) | fireworks. Each has its own key in Secret Manager
// (OPENSCALE_API_KEY, FIREWORKS_API_KEY); keys are never logged or returned.
// Model names come from env vars so Chris picks them (SPEC section 6); nothing is hard-coded here.

import { defineSecret } from 'firebase-functions/params'
import { HttpsError } from 'firebase-functions/v2/https'

export const FIREWORKS_API_KEY = defineSecret('FIREWORKS_API_KEY')
export const OPENSCALE_API_KEY = defineSecret('OPENSCALE_API_KEY')
/** Bind these to every function that calls a model. */
export const LLM_SECRETS = [OPENSCALE_API_KEY, FIREWORKS_API_KEY]

const PROVIDERS = {
  openscale: { name: 'OpenScale', endpoint: 'https://api.openscale.so/v1/chat/completions', key: OPENSCALE_API_KEY },
  fireworks: { name: 'Fireworks', endpoint: 'https://api.fireworks.ai/inference/v1/chat/completions', key: FIREWORKS_API_KEY },
}
/** The provider for a role: <ROLE>_PROVIDER (e.g. TEACHER_PROVIDER) overrides INFERENCE_PROVIDER. */
export function provider(modelVar?: ModelVar) {
  const roleVar = modelVar ? process.env[modelVar.replace('_MODEL', '_PROVIDER')]?.trim() : ''
  const p = ((roleVar || process.env.INFERENCE_PROVIDER?.trim() || 'openscale').toLowerCase()) as keyof typeof PROVIDERS
  const cfg = PROVIDERS[p]
  if (!cfg) throw new HttpsError('failed-precondition', `Unknown INFERENCE_PROVIDER "${p}"`)
  return cfg
}
function apiKey(modelVar: ModelVar): string {
  const p = provider(modelVar)
  const key = p.key.value()
  if (!key) throw new HttpsError('failed-precondition', `${p.key.name} is not set.`)
  return key
}

export type ModelVar = 'TEACHER_MODEL' | 'STAFF_MODEL' | 'MEMORY_MODEL' | 'REPORT_MODEL' | 'VISION_MODEL'

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}
/** For VISION_MODEL: a user message with text plus images (data URLs). */
export type ContentPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }
export interface VisionMessage {
  role: 'user'
  content: ContentPart[]
}

export function modelFor(v: ModelVar): string {
  const model = process.env[v]?.trim()
  if (!model) throw new HttpsError('failed-precondition', `${v} is not set. Add it to functions/.env (see functions/.env.example).`)
  return model
}

export interface ChatResult {
  model: string
  text: string
  ms: number
  usage?: { prompt_tokens: number; completion_tokens: number }
}

// The chosen model reasons by default and can spend the whole token budget thinking (empty reply).
// Per-role override, e.g. TEACHER_REASONING=low. Default "none" keeps replies fast.
export function reasoningFor(v: ModelVar): string {
  return process.env[v.replace('_MODEL', '_REASONING')]?.trim() || 'none'
}

export async function chat(modelVar: ModelVar, messages: (ChatMessage | VisionMessage)[], opts: { maxTokens?: number; temperature?: number; json?: boolean } = {}): Promise<ChatResult> {
  const model = modelFor(modelVar)
  const key = apiKey(modelVar)

  const started = Date.now()
  const res = await fetch(provider(modelVar).endpoint, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      model, messages, max_tokens: opts.maxTokens ?? 200, temperature: opts.temperature ?? 0.6, reasoning_effort: reasoningFor(modelVar),
      ...(opts.json ? { response_format: { type: 'json_object' } } : {}),
    }),
  })
  if (!res.ok) {
    // Log status and the API's error message only; never the request headers.
    const detail = (await res.text()).slice(0, 300)
    console.error(`${provider(modelVar).name} ${res.status} for ${modelVar}: ${detail}`)
    throw new HttpsError('unavailable', `${provider(modelVar).name} returned ${res.status}`)
  }
  const json = (await res.json()) as { choices: { message: { content: string } }[]; usage?: ChatResult['usage'] }
  return { model, text: json.choices[0]?.message?.content ?? '', ms: Date.now() - started, usage: json.usage }
}

/** Streams the reply text as it is generated (server-sent events). */
export async function* chatStream(
  modelVar: ModelVar,
  messages: ChatMessage[],
  opts: { maxTokens?: number; temperature?: number; signal?: AbortSignal; onUsage?: (u: { prompt_tokens: number; completion_tokens: number }) => void } = {},
): AsyncGenerator<string> {
  const model = modelFor(modelVar)
  const key = apiKey(modelVar)
  const res = await fetch(provider(modelVar).endpoint, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify({
      model, messages, stream: true, stream_options: { include_usage: true },
      max_tokens: opts.maxTokens ?? 200, temperature: opts.temperature ?? 0.6, reasoning_effort: reasoningFor(modelVar),
    }),
    signal: opts.signal,
  })
  if (!res.ok || !res.body) {
    const detail = (await res.text()).slice(0, 300)
    console.error(`${provider(modelVar).name} stream ${res.status} for ${modelVar}: ${detail}`)
    throw new HttpsError('unavailable', `${provider(modelVar).name} returned ${res.status}`)
  }
  const decoder = new TextDecoder()
  let buf = ''
  for await (const part of res.body as unknown as AsyncIterable<Uint8Array>) {
    buf += decoder.decode(part, { stream: true })
    let nl: number
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim()
      buf = buf.slice(nl + 1)
      if (!line.startsWith('data:')) continue
      const data = line.slice(5).trim()
      if (data === '[DONE]') return
      try {
        const j = JSON.parse(data)
        if (j.usage && opts.onUsage) opts.onUsage(j.usage)
        const delta = j.choices?.[0]?.delta?.content
        if (delta) yield delta as string
      } catch {
        /* ignore keep-alive or partial lines */
      }
    }
  }
}
