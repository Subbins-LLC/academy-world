// Teacher replies are hedged: Fireworks and OpenScale are asked at the same time and the first reply text wins,
// so one slow provider never adds seconds to a lesson. Uses a local fake provider server (no network, no keys).
import { createServer, type Server } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

let server: Server
let base = ''
let slowAborted = 0
let slowStarted = 0
let jsonCalls = 0
let jsonAborted = 0

function sse(res: import('node:http').ServerResponse, text: string, delayMs: number, onAbort?: () => void) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream' })
  const send = (delta: string) => res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: delta } }] })}\n\n`)
  const t = setTimeout(() => { send(text); res.write('data: [DONE]\n\n'); res.end() }, delayMs)
  res.on('close', () => { clearTimeout(t); if (!res.writableEnded) onAbort?.() })
}

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => {
      const model = (JSON.parse(body || '{}') as { model?: string }).model
      if (req.url === '/slow') { slowStarted++; sse(res, 'slow reply', 1500, () => slowAborted++) }
      else if (req.url === '/fast') sse(res, 'fast reply', 20)
      else if (req.url === '/quick') sse(res, 'primary reply', 0)
      else if (req.url === '/slower') sse(res, 'fallback reply', 250)
      else if (req.url === '/broken') { res.writeHead(503); res.end('down') }
      else if (req.url === '/json-hang-once') {
        // The first request hangs (a slow provider response); any later one answers at once.
        jsonCalls++
        const reply = () => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ choices: [{ message: { content: `answer ${jsonCalls}` } }] })) }
        if (jsonCalls === 1) { const t = setTimeout(reply, 3000); res.on('close', () => { clearTimeout(t); if (!res.writableEnded) jsonAborted++ }) } else reply()
      }
      else if (req.url === '/json-503') { jsonCalls++; res.writeHead(503); res.end('down') }
      else if (req.url === '/empty') { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.end('data: [DONE]\n\n') }
      else { res.writeHead(404); res.end(String(model)) }
    })
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()))
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`
  Object.assign(process.env, {
    INFERENCE_PROVIDER: 'fireworks', TEACHER_PROVIDER: 'fireworks', TEACHER_MODEL: 'primary-model',
    TEACHER_FALLBACK_PROVIDER: 'openscale', TEACHER_FALLBACK_MODEL: 'fallback-model',
    FIREWORKS_API_KEY: 'test-key', OPENSCALE_API_KEY: 'test-key',
  })
})
afterAll(() => new Promise<void>((r) => server.close(() => r())))

async function collect(llm: typeof import('../functions/src/llm'), timeoutMs = 4000) {
  const t0 = Date.now()
  let firstAt = 0
  let text = ''
  let provider = ''
  for await (const d of llm.chatStream('TEACHER_MODEL', [{ role: 'user', content: 'hi' }], { onProvider: (p) => (provider = p) })) {
    if (!firstAt) firstAt = Date.now() - t0
    text += d
    if (Date.now() - t0 > timeoutMs) break
  }
  return { text, firstAt, provider, total: Date.now() - t0 }
}

describe('hedged teacher stream', () => {
  it('a slow primary does not delay the reply: the fast fallback wins and the slow request is cancelled', async () => {
    process.env.FIREWORKS_ENDPOINT = `${base}/slow`
    process.env.OPENSCALE_ENDPOINT = `${base}/fast`
    const llm = await import('../functions/src/llm')
    slowAborted = 0
    slowStarted = 0
    const r = await collect(llm)
    expect(r.text).toBe('fast reply')
    expect(r.provider).toBe('openscale')
    expect(r.firstAt).toBeLessThan(600) // not the 1500 ms the slow provider needed
    expect(slowStarted).toBe(1) // both were asked at once
    await new Promise((x) => setTimeout(x, 150))
    expect(slowAborted).toBe(1) // the loser was cancelled
  })
  it('a healthy primary wins the race', async () => {
    process.env.FIREWORKS_ENDPOINT = `${base}/quick`
    process.env.OPENSCALE_ENDPOINT = `${base}/slower`
    const llm = await import('../functions/src/llm')
    const r = await collect(llm)
    expect(r.text).toBe('primary reply')
    expect(r.provider).toBe('fireworks')
  })
  it('a failing primary (503) falls back to the other provider', async () => {
    process.env.FIREWORKS_ENDPOINT = `${base}/broken`
    process.env.OPENSCALE_ENDPOINT = `${base}/fast`
    const llm = await import('../functions/src/llm')
    const r = await collect(llm)
    expect(r.text).toBe('fast reply')
    expect(r.provider).toBe('openscale')
  })
  it('when neither provider answers, the turn fails cleanly', async () => {
    process.env.FIREWORKS_ENDPOINT = `${base}/empty`
    process.env.OPENSCALE_ENDPOINT = `${base}/broken`
    const llm = await import('../functions/src/llm')
    await expect(collect(llm)).rejects.toThrow(/No AI provider answered/)
  })
})

describe('hedged one-shot calls (notes, reports, front desk)', () => {
  it('a hung request loses to a second identical request sent after the hedge delay; the hung one is cancelled', async () => {
    Object.assign(process.env, { STAFF_PROVIDER: 'fireworks', STAFF_MODEL: 'staff-model', LLM_HEDGE_MS: '200', FIREWORKS_ENDPOINT: `${base}/json-hang-once` })
    const llm = await import('../functions/src/llm')
    jsonCalls = 0
    jsonAborted = 0
    const t0 = Date.now()
    const r = await llm.chat('STAFF_MODEL', [{ role: 'user', content: 'hi' }])
    expect(r.text).toBe('answer 2')
    expect(Date.now() - t0).toBeLessThan(1500) // not the 3 s the hung request needed
    expect(jsonCalls).toBe(2)
    await new Promise((x) => setTimeout(x, 100))
    expect(jsonAborted).toBe(1)
  })
  it('a quick failure ends the call at once (no hang, no second request)', async () => {
    Object.assign(process.env, { STAFF_PROVIDER: 'fireworks', STAFF_MODEL: 'staff-model', LLM_HEDGE_MS: '500', FIREWORKS_ENDPOINT: `${base}/json-503` })
    const llm = await import('../functions/src/llm')
    jsonCalls = 0
    const t0 = Date.now()
    await expect(llm.chat('STAFF_MODEL', [{ role: 'user', content: 'hi' }])).rejects.toThrow(/503/)
    expect(Date.now() - t0).toBeLessThan(400)
    expect(jsonCalls).toBe(1)
  })
})
