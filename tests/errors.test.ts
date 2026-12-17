import { beforeEach, describe, expect, it } from 'vitest'
import { friendlyError, pickLang } from '../src/lib/errors'

// errors.ts reads the reader's language from localStorage / <html lang>; give it a tiny stand-in.
const store: Record<string, string> = {}
beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k]
  ;(globalThis as Record<string, unknown>).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => (store[k] = v) }
  ;(globalThis as Record<string, unknown>).document = { documentElement: { lang: 'en' } }
})
const t = (k: string) => `<${k}>`

describe('server messages in the reader\'s language', () => {
  const both = "You're going a bit fast! · 요청이 조금 빠르네요!"
  it('shows only English to an English reader', () => expect(pickLang(both)).toBe("You're going a bit fast!"))
  it('shows only Korean to a Korean reader', () => {
    store.lang = 'ko'
    expect(pickLang(both)).toBe('요청이 조금 빠르네요!')
  })
  it('leaves a normal sentence with a dot alone', () => expect(pickLang('Mina · Grace')).toBe('Mina · Grace'))
})

describe('friendlyError', () => {
  it('a failed bot check says what to do, not "something went wrong"', () =>
    expect(friendlyError({ code: 'functions/unauthenticated', message: 'Unauthenticated' }, t as never)).toBe('<errVerify>'))
  it('our own plain server messages pass through, in one language', () =>
    expect(friendlyError({ code: 'functions/resource-exhausted', message: "This academy has used this month's AI allowance. · 이번 달 AI 사용 한도를 모두 썼어요." }, t as never)).toBe("This academy has used this month's AI allowance."))
  it('internal errors stay generic', () => expect(friendlyError({ code: 'functions/internal', message: 'boom' }, t as never)).toBe('<errGeneric>'))
})
