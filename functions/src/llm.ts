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
/** Endpoints can be overridden with env vars (tests point them at a local fake server; production uses the defaults). */
const endpointOf = (id: keyof typeof PROVIDERS) =>
  (id === 'fireworks' ? process.env.FIREWORKS_ENDPOINT : process.env.OPENSCALE_ENDPOINT)?.trim() || PROVIDERS[id].endpoint
/** The provider for a role: <ROLE>_PROVIDER (e.g. TEACHER_PROVIDER) overrides INFERENCE_PROVIDER. */
export function provider(modelVar?: ModelVar) {
  const roleVar = modelVar ? process.env[modelVar.replace('_MODEL', '_PROVIDER')]?.trim() : ''
  const p = ((roleVar || process.env.INFERENCE_PROVIDER?.trim() || 'openscale').toLowerCase()) as keyof typeof PROVIDERS
  const cfg = PROVIDERS[p]
  if (!cfg) throw new HttpsError('failed-precondition', `Unknown INFERENCE_PROVIDER "${p}"`)
  return { ...cfg, endpoint: endpointOf(p), id: p }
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
  /** Which provider actually answered (the fallback, if the primary was down). */
  providerId: 'fireworks' | 'openscale'
}

// ---------- Resilience: a fallback provider per role ----------
// <ROLE>_FALLBACK_PROVIDER / <ROLE>_FALLBACK_MODEL (e.g. TEACHER_FALLBACK_PROVIDER=openscale): if the primary doesn't
// start answering within PRIMARY_HEADERS_MS, or returns 5xx/429, the same request goes to the fallback. After a failure
// the primary is skipped for COOLDOWN_MS, so an outage costs one slow turn, not every turn. Only before the first byte:
// a reply that already started streaming is never switched mid-sentence.
const PRIMARY_HEADERS_MS = 2500 // a healthy Fireworks starts answering in well under 1 s; slower means switch to the fallback
const COOLDOWN_MS = 60_000
const primaryDownUntil: Partial<Record<ModelVar, number>> = {}

interface Route {
  id: 'fireworks' | 'openscale'
  name: string
  endpoint: string
  model: string
  key: () => string
}
function routesFor(v: ModelVar): Route[] {
  const p = provider(v)
  const primary: Route = { id: p.id, name: p.name, endpoint: p.endpoint, model: modelFor(v), key: () => apiKey(v) }
  const fbName = process.env[v.replace('_MODEL', '_FALLBACK_PROVIDER')]?.trim().toLowerCase() as keyof typeof PROVIDERS | undefined
  const fbModel = process.env[v.replace('_MODEL', '_FALLBACK_MODEL')]?.trim()
  const fb = fbName && fbModel ? PROVIDERS[fbName] : undefined
  if (!fb || fb === p) return [primary]
  const fallback: Route = {
    id: fbName === 'fireworks' ? 'fireworks' : 'openscale', name: fb.name, endpoint: endpointOf(fbName as keyof typeof PROVIDERS), model: fbModel!,
    key: () => {
      const k = fb.key.value()
      if (!k) throw new HttpsError('failed-precondition', `${fb.key.name} is not set.`)
      return k
    },
  }
  return (primaryDownUntil[v] ?? 0) > Date.now() ? [fallback] : [primary, fallback]
}

/** POST to the role's provider, falling back once if the primary is down. Returns the response and who answered. */
async function post(v: ModelVar, body: Record<string, unknown>, accept: string, signal?: AbortSignal): Promise<{ res: Response; route: Route }> {
  const routes = routesFor(v)
  for (let i = 0; i < routes.length; i++) {
    const route = routes[i]
    const last = i === routes.length - 1
    const ctrl = new AbortController()
    const timer = last ? null : setTimeout(() => ctrl.abort(), PRIMARY_HEADERS_MS)
    try {
      const res = await fetch(route.endpoint, {
        method: 'POST',
        headers: { Authorization: `Bearer ${route.key()}`, 'Content-Type': 'application/json', Accept: accept },
        body: JSON.stringify({ ...body, model: route.model }),
        signal: signal ? AbortSignal.any([ctrl.signal, signal]) : ctrl.signal,
      })
      if (timer) clearTimeout(timer) // headers are in: never abort the body that follows
      if (res.ok || last || !(res.status >= 500 || res.status === 429)) return { res, route }
      // Log status and the API's error message only; never the request headers.
      console.warn(`${route.name} ${res.status} for ${v}: ${(await res.text()).slice(0, 160)}; using ${routes[i + 1].name}`)
    } catch (e) {
      if (timer) clearTimeout(timer)
      if (signal?.aborted || last) throw e
      console.warn(`${route.name} did not answer ${v} in time (${(e as Error).name}); using ${routes[i + 1].name}`)
    }
    primaryDownUntil[v] = Date.now() + COOLDOWN_MS
  }
  throw new HttpsError('unavailable', 'No AI provider answered.')
}

// The chosen model reasons by default and can spend the whole token budget thinking (empty reply).
// Per-role override, e.g. TEACHER_REASONING=low. Default "none" keeps replies fast.
export function reasoningFor(v: ModelVar): string {
  return process.env[v.replace('_MODEL', '_REASONING')]?.trim() || 'none'
}

// Tail-latency hedge for one-shot calls (notes, reports, front desk): most answer in ~3 s, but about 1 in 10 hung for
// 30-60 s on a slow provider response. If a call hasn't finished after its expected time (see hedgeMs), the identical request is sent once
// more and whichever finishes first wins (the other is cancelled). Same model and provider; only slow calls pay twice.
// Scales with the requested length: long generations (reports, units: 800-900 tokens) normally take 10-16 s and must
// not be duplicated; only calls stuck well past their expected time are. LLM_HEDGE_MS overrides it (tests).
const hedgeMs = (maxTokens: number) => Number(process.env.LLM_HEDGE_MS) || 8000 + maxTokens * 15

export async function chat(modelVar: ModelVar, messages: (ChatMessage | VisionMessage)[], opts: { maxTokens?: number; temperature?: number; json?: boolean } = {}): Promise<ChatResult> {
  const started = Date.now()
  const body = {
    messages, max_tokens: opts.maxTokens ?? 200, temperature: opts.temperature ?? 0.6, reasoning_effort: reasoningFor(modelVar),
    ...(opts.json ? { response_format: { type: 'json_object' } } : {}),
  }
  const attempt = async (signal: AbortSignal): Promise<ChatResult> => {
    const { res, route } = await post(modelVar, body, 'application/json', signal)
    if (!res.ok) {
      // Log status and the API's error message only; never the request headers.
      const detail = (await res.text()).slice(0, 300)
      console.error(`${route.name} ${res.status} for ${modelVar}: ${detail}`)
      throw new HttpsError('unavailable', `${route.name} returned ${res.status}`)
    }
    const json = (await res.json()) as { choices: { message: { content: string } }[]; usage?: ChatResult['usage'] }
    return { model: route.model, text: json.choices[0]?.message?.content ?? '', ms: Date.now() - started, usage: json.usage, providerId: route.id }
  }
  const a = new AbortController()
  const b = new AbortController()
  let hedgeTimer: ReturnType<typeof setTimeout> | undefined
  const first = attempt(a.signal)
  let hedged = false
  const second = new Promise<ChatResult>((resolve, reject) => {
    hedgeTimer = setTimeout(() => {
      hedged = true
      console.warn(`${modelVar} still running after ${hedgeMs(body.max_tokens)} ms; sending a second request`)
      attempt(b.signal).then(resolve, reject)
    }, hedgeMs(body.max_tokens))
    // If the first attempt settles before the hedge fires, the hedge never starts; a failure then ends the call.
    first.then(
      () => clearTimeout(hedgeTimer),
      (e) => {
        clearTimeout(hedgeTimer)
        if (!hedged) reject(e)
      },
    )
  })
  try {
    const r = await Promise.any([first, second])
    return r
  } catch (e) {
    // Both failed (or the first failed before the hedge): report the first attempt's error.
    throw (e as AggregateError).errors?.[0] ?? e
  } finally {
    clearTimeout(hedgeTimer)
    a.abort()
    b.abort()
  }
}

/** One server-sent-event stream: yields the reply text as it is generated, reporting usage as it goes. */
async function* sseDeltas(res: Response, onUsage?: (u: { prompt_tokens: number; completion_tokens: number }) => void): AsyncGenerator<string> {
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
        if (j.usage && onUsage) onUsage(j.usage)
        const delta = j.choices?.[0]?.delta?.content
        if (delta) yield delta as string
        const why = j.choices?.[0]?.finish_reason
        if (why && why !== 'stop') console.warn(`[llm] reply ended early: finish_reason=${why}`)
      } catch {
        /* ignore keep-alive or partial lines */
      }
    }
  }
}

/**
 * Streams the reply text as it is generated (server-sent events).
 *
 * When the role has a fallback provider, both are asked at the same time (a hedged request): the first one to send
 * reply text wins and the other is cancelled. Waiting for the primary to time out first (2.5 s) and only then trying
 * the fallback cost 4 s on a slow Fireworks turn; racing them keeps the teacher's first word within about 2 s as long
 * as either provider is healthy. The cancelled request costs a few hundredths of a cent of prompt tokens.
 */
export async function* chatStream(
  modelVar: ModelVar,
  messages: ChatMessage[],
  opts: {
    maxTokens?: number
    temperature?: number
    signal?: AbortSignal
    onUsage?: (u: { prompt_tokens: number; completion_tokens: number }) => void
    /** Told which provider answered (the fallback during an outage), for usage metering. */
    onProvider?: (id: 'fireworks' | 'openscale') => void
  } = {},
): AsyncGenerator<string> {
  const payload = (route: Route) => JSON.stringify({
    model: route.model, messages, stream: true, stream_options: { include_usage: true },
    max_tokens: opts.maxTokens ?? 200, temperature: opts.temperature ?? 0.6, reasoning_effort: reasoningFor(modelVar),
  })
  const open = async (route: Route, ctrl: AbortController): Promise<Response> => {
    const signal = opts.signal ? AbortSignal.any([ctrl.signal, opts.signal]) : ctrl.signal
    const res = await fetch(route.endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${route.key()}`, 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: payload(route),
      signal,
    })
    if (!res.ok || !res.body) {
      const detail = (await res.text().catch(() => '')).slice(0, 300)
      console.error(`${route.name} stream ${res.status} for ${modelVar}: ${detail}`)
      throw new HttpsError('unavailable', `${route.name} returned ${res.status}`)
    }
    return res
  }
  const routes = routesFor(modelVar)

  // Single provider (no fallback configured, or the fallback is cooling down): one request, as before.
  if (routes.length < 2) {
    const route = routes[0]
    const ctrl = new AbortController()
    const res = await open(route, ctrl)
    opts.onProvider?.(route.id)
    yield* sseDeltas(res, opts.onUsage)
    return
  }

  // Hedged: start both, the first reply text wins.
  type Opened = { route: Route; ctrl: AbortController; it: AsyncGenerator<string>; first: IteratorResult<string> }
  const started: { route: Route; ctrl: AbortController }[] = []
  const attempt = async (route: Route): Promise<Opened> => {
    const ctrl = new AbortController()
    started.push({ route, ctrl })
    const res = await open(route, ctrl)
    const it = sseDeltas(res, opts.onUsage)
    const first = await it.next()
    if (first.done) throw new Error(`${route.name} ended without reply text`)
    return { route, ctrl, it, first }
  }
  let winner: Opened
  try {
    winner = await Promise.any(routes.map(attempt))
  } catch (e) {
    const why = e instanceof AggregateError ? e.errors.map((x) => (x as Error).message).join('; ') : String(e)
    console.warn(`No provider answered ${modelVar}: ${why}`)
    throw new HttpsError('unavailable', 'No AI provider answered.')
  }
  // Cancel the other provider(s); their pending promises were already handled by Promise.any.
  for (const s of started) if (s.route !== winner.route) s.ctrl.abort()
  opts.onProvider?.(winner.route.id)
  try {
    yield winner.first.value as string
    for (;;) {
      const next = await winner.it.next()
      if (next.done) break
      yield next.value
    }
  } catch (e) {
    // The winning stream broke mid-reply: keep what was already said instead of failing the turn.
    console.warn(`${winner.route.name} stream broke mid-reply for ${modelVar}: ${(e as Error).message}`)
  }
}
