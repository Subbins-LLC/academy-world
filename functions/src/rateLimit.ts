// Abuse protection: per-user and per-IP rate limits for the Cloud Functions that call an AI or voice provider.
// Counters live in Firestore (rateLimits/{bucket}_{u|ip}_{id}_{windowStart}); each window is a fixed bucket aligned
// to the window length, so old counters simply stop being read (and expire via `expireAt`).
import { createHash } from 'node:crypto'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import { HttpsError, type CallableRequest } from 'firebase-functions/v2/https'
import { isDemoAcademy } from './usage.js'

export interface RateRule {
  /** short name used in the counter key, e.g. 'teacher' */
  bucket: string
  /** max calls per signed-in user in one window */
  max: number
  /** max calls from one IP address in one window (default: twice the user limit, for a shared school connection) */
  ipMax?: number
  /** window length in seconds */
  windowSec: number
}

/** The limits, one per AI or voice callable. (The examples in the brief: 30 teacher replies per user per 10 min, 5 report runs per hour.) */
export const RATE_LIMITS = {
  // ipMax is generous on purpose: a whole class behind one school connection shares an IP (10 students x 30).
  teacher: { bucket: 'teacher', max: 30, ipMax: 300, windowSec: 600 },
  warm: { bucket: 'warm', max: 20, ipMax: 200, windowSec: 600 },
  slower: { bucket: 'slower', max: 40, ipMax: 300, windowSec: 600 },
  finish: { bucket: 'finish', max: 30, ipMax: 200, windowSec: 600 },
  desk: { bucket: 'desk', max: 30, ipMax: 100, windowSec: 600 },
  billing: { bucket: 'billing', max: 10, ipMax: 20, windowSec: 3600 },
  reports: { bucket: 'reports', max: 5, ipMax: 10, windowSec: 3600 },
  unit: { bucket: 'unit', max: 20, ipMax: 40, windowSec: 3600 },
  groupTurn: { bucket: 'groupTurn', max: 30, ipMax: 300, windowSec: 600 },
  groupEnd: { bucket: 'groupEnd', max: 10, ipMax: 20, windowSec: 600 },
  ping: { bucket: 'ping', max: 10, ipMax: 20, windowSec: 600 },
  // Account sign-up and public invite lookup: per-IP only (no signed-in user yet).
  signup: { bucket: 'signup', max: 5, ipMax: 5, windowSec: 3600 },
  invite: { bucket: 'invite', max: 60, ipMax: 60, windowSec: 600 },
  contact: { bucket: 'contact', max: 5, ipMax: 5, windowSec: 3600 },
} satisfies Record<string, RateRule>

/** One friendly line, in both languages (the app shows server messages as they are). */
export const RATE_MESSAGE = "You're going a bit fast! Please wait a few minutes and try again. · 요청이 조금 빠르네요! 잠시 후에 다시 시도해 주세요."

/** The caller's IP address as Cloud Functions sees it (proxy header first, then the socket address). */
export function clientIp(req: CallableRequest): string {
  const raw = req.rawRequest as { ip?: string; headers?: Record<string, unknown>; socket?: { remoteAddress?: string } } | undefined
  const fwd = String(raw?.headers?.['x-forwarded-for'] ?? '').split(',')[0].trim()
  return (fwd || raw?.ip || raw?.socket?.remoteAddress || '').replace(/^::ffff:/, '')
}

const ipKey = (ip: string) => createHash('sha1').update(ip).digest('hex').slice(0, 16)

/** The counter documents a call touches, with the limit for each. Pure, so it can be unit-tested. */
export function rateKeys(rule: RateRule, uid: string | undefined, ip: string, now = Date.now()): { id: string; max: number }[] {
  const win = rule.windowSec * 1000
  const start = Math.floor(now / win) * win
  const out: { id: string; max: number }[] = []
  if (uid) out.push({ id: `${rule.bucket}_u_${uid}_${start}`, max: rule.max })
  if (ip) out.push({ id: `${rule.bucket}_ip_${ipKey(ip)}_${start}`, max: rule.ipMax ?? rule.max * 2 })
  return out
}

/**
 * The counter keys for one call. The shared demo academy has one public login for every visitor (demo-student@,
 * demo-owner@, ...), so its per-user counters would be a single budget shared by all judges: four lessons in ten
 * minutes and the next judge is told to slow down. Demo academies are therefore limited per IP only (the IP
 * limits are the generous ones meant for a whole class on one connection). Every other academy is unchanged.
 */
export function rateKeysFor(rule: RateRule, uid: string | undefined, ip: string, demo: boolean, now = Date.now()): { id: string; max: number }[] {
  // If no IP could be read, keep the per-user limit rather than letting the shared demo login have no limit at all.
  return rateKeys(rule, demo && ip ? undefined : uid, ip, now)
}

/**
 * Counts this call for the signed-in user and for the caller's IP; throws resource-exhausted (with the friendly
 * EN/KO message) when either is over its limit. `ip: false` skips the IP counter (e.g. for staff-only calls).
 */
export async function rateLimit(req: CallableRequest, rule: RateRule, opts: { ip?: boolean } = {}): Promise<void> {
  const academyId = req.auth?.token?.academyId as string | undefined
  let demo = false
  if (academyId && req.auth?.uid) {
    try {
      demo = await isDemoAcademy(academyId)
    } catch {
      demo = false // if the flag can't be read, keep the stricter per-user limit
    }
  }
  const keys = rateKeysFor(rule, req.auth?.uid, opts.ip === false ? '' : clientIp(req), demo)
  if (!keys.length) return
  const db = getFirestore()
  const expireAt = Timestamp.fromMillis(Math.floor(Date.now() / (rule.windowSec * 1000)) * rule.windowSec * 1000 + rule.windowSec * 1000 + 60_000)
  for (const k of keys) {
    const ref = db.collection('rateLimits').doc(k.id)
    const over = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref)
      const n = Number(snap.get('n') ?? 0)
      if (n >= k.max) return true
      tx.set(ref, { n: n + 1, max: k.max, bucket: rule.bucket, expireAt, at: Timestamp.now() })
      return false
    })
    if (over) throw new HttpsError('resource-exhausted', RATE_MESSAGE)
  }
}
