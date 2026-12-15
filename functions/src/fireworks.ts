// Fireworks API client (OpenAI-compatible chat completions). Server-side only.
// The API key comes from Secret Manager (FIREWORKS_API_KEY) and is never logged or returned.
// Model names come from env vars so Chris picks them (SPEC section 6); nothing is hard-coded here.

import { defineSecret } from 'firebase-functions/params'
import { HttpsError } from 'firebase-functions/v2/https'

export const FIREWORKS_API_KEY = defineSecret('FIREWORKS_API_KEY')

const ENDPOINT = 'https://api.fireworks.ai/inference/v1/chat/completions'

export type ModelVar = 'TEACHER_MODEL' | 'STAFF_MODEL' | 'MEMORY_MODEL' | 'REPORT_MODEL'

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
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

export async function chat(modelVar: ModelVar, messages: ChatMessage[], opts: { maxTokens?: number; temperature?: number } = {}): Promise<ChatResult> {
  const model = modelFor(modelVar)
  const key = FIREWORKS_API_KEY.value()
  if (!key) throw new HttpsError('failed-precondition', 'FIREWORKS_API_KEY is not set.')

  const started = Date.now()
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ model, messages, max_tokens: opts.maxTokens ?? 200, temperature: opts.temperature ?? 0.6, reasoning_effort: reasoningFor(modelVar) }),
  })
  if (!res.ok) {
    // Log status and the API's error message only; never the request headers.
    const detail = (await res.text()).slice(0, 300)
    console.error(`Fireworks ${res.status} for ${modelVar}: ${detail}`)
    throw new HttpsError('unavailable', `Fireworks returned ${res.status}`)
  }
  const json = (await res.json()) as { choices: { message: { content: string } }[]; usage?: ChatResult['usage'] }
  return { model, text: json.choices[0]?.message?.content ?? '', ms: Date.now() - started, usage: json.usage }
}
