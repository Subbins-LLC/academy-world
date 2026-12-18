// ElevenLabs streaming circuit breaker: one slow first byte must not pause the voice for everyone (live, Dec 18),
// while repeated slow sentences or a hard error still pause it for a minute. Mocks the ElevenLabs SDK (no network).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ mode: 'fast' as 'fast' | 'slow' | 'fail', streamCalls: 0, convertCalls: 0 }))

// Mock the package where functions/src resolves it from (functions/node_modules), not the root.
vi.mock('../functions/node_modules/@elevenlabs/elevenlabs-js', () => {
  class ElevenLabsClient {
    textToSpeech = {
      stream: async () => {
        state.streamCalls++
        if (state.mode === 'fail') throw new Error('401 unauthorized')
        const slow = state.mode === 'slow'
        return {
          [Symbol.asyncIterator]() {
            let sent = false
            return {
              next: async () => {
                if (slow) await new Promise((r) => setTimeout(r, 400))
                if (!sent) {
                  sent = true
                  return { done: false, value: new Uint8Array(2400) }
                }
                return { done: true, value: undefined }
              },
              return: async () => ({ done: true, value: undefined }),
            }
          },
        }
      },
      convert: async () => {
        state.convertCalls++
        throw new Error('convert should not be called here')
      },
    }
  }
  return { ElevenLabsClient }
})

process.env.TTS_PROVIDER = 'elevenlabs'
process.env.ELEVENLABS_API_KEY = 'test-key'
process.env.ELEVENLABS_FIRST_MS = '40'
process.env.ELEVENLABS_SLOW_LIMIT = '3'

/** Fresh copy of the module each time, so the breaker starts closed. */
async function load() {
  vi.resetModules()
  return import('../functions/src/voice')
}
async function say(voice: typeof import('../functions/src/voice')) {
  const chunks: string[] = []
  for await (const c of voice.synthesizeStream('Hello Mina!')) chunks.push(c)
  return chunks
}

beforeEach(() => {
  state.mode = 'fast'
  state.streamCalls = 0
  state.convertCalls = 0
})

describe('ElevenLabs voice breaker', () => {
  it('streams audio normally when ElevenLabs answers', async () => {
    const voice = await load()
    const chunks = await say(voice)
    expect(chunks.length).toBe(1)
    expect(state.streamCalls).toBe(1)
  })

  it('one slow first byte falls back for that sentence only, without pausing ElevenLabs', async () => {
    const voice = await load()
    state.mode = 'slow'
    await expect(say(voice)).rejects.toThrow(/took over 40 ms/)
    state.mode = 'fast'
    expect((await say(voice)).length).toBe(1)
    expect(state.streamCalls).toBe(2)
  })

  it('three slow sentences in a row pause ElevenLabs for a minute', async () => {
    const voice = await load()
    state.mode = 'slow'
    await expect(say(voice)).rejects.toThrow(/took over/)
    await expect(say(voice)).rejects.toThrow(/took over/)
    await expect(say(voice)).rejects.toThrow(/took over/)
    state.mode = 'fast'
    await expect(say(voice)).rejects.toThrow(/paused after a recent failure/)
    expect(state.streamCalls).toBe(3)
  })

  it('a hard error (refused request) pauses ElevenLabs at once', async () => {
    const voice = await load()
    state.mode = 'fail'
    await expect(say(voice)).rejects.toThrow(/401/)
    state.mode = 'fast'
    await expect(say(voice)).rejects.toThrow(/paused after a recent failure/)
    expect(state.streamCalls).toBe(1)
  })

  it('a slow sentence followed by a good one resets the slow streak', async () => {
    const voice = await load()
    state.mode = 'slow'
    await expect(say(voice)).rejects.toThrow(/took over/)
    await expect(say(voice)).rejects.toThrow(/took over/)
    state.mode = 'fast'
    expect((await say(voice)).length).toBe(1)
    state.mode = 'slow'
    await expect(say(voice)).rejects.toThrow(/took over/)
    await expect(say(voice)).rejects.toThrow(/took over/)
    state.mode = 'fast'
    expect((await say(voice)).length).toBe(1)
  })
})
