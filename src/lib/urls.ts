// Pure helpers for addresses and stored preferences (unit-tested; no browser APIs at import time).

/** /join/<code>: a code is 4–20 letters or digits; anything else under /join is an invalid invitation (code ''). */
export function matchJoin(path: string): { code: string } | null {
  if (!/^\/join(\/|$)/i.test(path)) return null
  const m = path.match(/^\/join\/([A-Za-z0-9]{4,20})$/i)
  return { code: m ? m[1] : '' }
}

/** The section id in a #hash, decoded safely (a stray "%" like /#100% must never crash the page). */
export function hashId(hash: string): string {
  const raw = hash.replace(/^#/, '')
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}

/** A stored or browser language as one we support: "ko", "ko-KR" → ko; anything else ("en-US", junk) → en. */
export function normalizeLang(v: unknown): 'en' | 'ko' {
  return typeof v === 'string' && /^ko(\b|[-_])/i.test(v.trim()) ? 'ko' : 'en'
}
