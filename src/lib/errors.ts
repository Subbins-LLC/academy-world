// One place that turns an error into a sentence a parent, teacher or child can read, in their language.
import { localGet } from './storage'
// No "Firebase:" prefixes, no "(auth/…)" or "[404]" codes on screen.
type T = (k: 'errEmailInUse' | 'errBadEmail' | 'errWeakPassword' | 'errWrongPassword' | 'errNetwork' | 'errTooMany' | 'errGeneric' | 'errVerify') => string

const AUTH: Record<string, Parameters<T>[0]> = {
  'auth/email-already-in-use': 'errEmailInUse',
  'auth/invalid-email': 'errBadEmail',
  'auth/weak-password': 'errWeakPassword',
  'auth/wrong-password': 'errWrongPassword',
  'auth/invalid-credential': 'errWrongPassword',
  'auth/user-not-found': 'errWrongPassword',
  'auth/network-request-failed': 'errNetwork',
  'auth/too-many-requests': 'errTooMany',
}

/** Server messages come as "English · 한국어": show only the reader's language. */
export function pickLang(msg: string): string {
  const parts = msg.split(' · ')
  if (parts.length !== 2 || !/[가-힣]/.test(parts[1])) return msg
  const ko = /^ko/i.test(localGet('lang') || document.documentElement.lang || '')
  return (ko ? parts[1] : parts[0]).trim()
}

export function friendlyError(e: unknown, t: T): string {
  const code = String((e as { code?: string })?.code ?? '')
  if (AUTH[code]) return t(AUTH[code])
  if (/network|unavailable|deadline/i.test(code)) return t('errNetwork')
  // Our callables only say "unauthenticated" to a signed-in person when the App Check bot test failed.
  if (code === 'functions/unauthenticated') return t('errVerify')
  // Our own server functions already speak plainly (e.g. "Paste a word list or a textbook page first.").
  if (code.startsWith('functions/') && !/internal|unknown/.test(code)) {
    const msg = String((e as Error).message ?? '')
      .replace(/^Firebase:\s*/, '')
      .replace(/\s*\[[^\]]*\]\s*$/, '')
      .replace(/\s*\((auth|functions)\/[^)]*\)\.?\s*$/, '')
      .trim()
    if (msg && msg.length < 400) return pickLang(msg)
  }
  return t('errGeneric')
}
