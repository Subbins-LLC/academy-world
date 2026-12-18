// AI usage metering and the monthly cap per academy (SPEC Phase 10; shown on the owner's board in Phase 17).
// usage/{academyId}_{YYYY-MM}: calls, tokensIn, tokensOut, ttsChars, lessonMinutes, costUsd (estimate), byKind.<kind>.
import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore'
import { HttpsError } from 'firebase-functions/v2/https'
import { ceilingFor, monthlyCap } from './capRule.js'
import { dateId, monthId, tzOf } from './kst.js'

// Estimated prices in USD per 1M tokens / 1M characters. Overridable with env vars; labelled "estimate" in the UI.
const price = (name: string, fallback: number) => Number(process.env[name]) || fallback
export const PRICES = {
  openscale: { in: price('PRICE_OPENSCALE_IN', 0.06), out: price('PRICE_OPENSCALE_OUT', 0.24) },
  fireworks: { in: price('PRICE_FIREWORKS_IN', 0.15), out: price('PRICE_FIREWORKS_OUT', 0.6) },
  // ElevenLabs eleven_v4 list rate: $0.08 per 1,000 characters = $80 per 1M characters (Chirp 3 HD was $30).
  ttsPerMChars: price('PRICE_TTS_PER_M_CHARS', 80),
}

export const usageDocId = (academyId: string, at = Date.now(), tz?: string) => `${academyId}_${monthId(at, tz)}`

const tzCache = new Map<string, { at: number; tz: string }>()
/** The academy's own time zone (settings.timezone), cached for a minute. Defaults to Korea time. */
export async function academyTz(academyId: string): Promise<string> {
  const hit = tzCache.get(academyId)
  if (hit && Date.now() - hit.at < 60_000) return hit.tz
  const d = await getFirestore().doc(`academies/${academyId}`).get()
  const tz = tzOf(d.get('settings.timezone') ?? d.get('timezone'))
  tzCache.set(academyId, { at: Date.now(), tz })
  return tz
}

/** Throws a friendly error if this academy has used its monthly AI allowance. */
export async function checkCap(academyId: string): Promise<void> {
  const db = getFirestore()
  const [a, n] = await Promise.all([
    db.doc(`academies/${academyId}`).get(),
    db.collection('students').where('academyId', '==', academyId).count().get(),
  ])
  const used = await db.doc(`usage/${usageDocId(academyId, Date.now(), tzOf(a.get('settings.timezone') ?? a.get('timezone')))}`).get()
  const cap = monthlyCap(a.get('settings.aiMonthlyCapUsd'), n.data().count, ceilingFor(a.get('limits.maxMonthlyUsd')))
  if ((Number(used.get('costUsd')) || 0) >= cap)
    throw new HttpsError('resource-exhausted', "This academy has used this month's AI allowance. The owner can raise it in Setup > Privacy & safety. · 이번 달 AI 사용 한도를 모두 썼어요. 원장님이 설정 > 개인정보와 안전에서 늘릴 수 있어요.")
}

export interface Meter {
  kind: 'lesson' | 'memory' | 'frontDesk' | 'reports' | 'unit' | 'billing'
  provider?: 'openscale' | 'fireworks'
  tokensIn?: number
  tokensOut?: number
  ttsChars?: number
  lessonMinutes?: number
  calls?: number
  /** Time until the role's answer started (first streamed sentence, or full reply for non-streaming roles), in ms. */
  firstMs?: number
}

export async function meter(academyId: string, m: Meter): Promise<void> {
  const p = PRICES[m.provider ?? 'openscale']
  const cost = ((m.tokensIn ?? 0) * p.in + (m.tokensOut ?? 0) * p.out) / 1e6 + ((m.ttsChars ?? 0) * PRICES.ttsPerMChars) / 1e6
  const inc = FieldValue.increment
  const now = Date.now()
  const tz = await academyTz(academyId)
  await getFirestore().doc(`usage/${usageDocId(academyId, now, tz)}`).set(
    {
      academyId, month: monthId(now, tz), updatedAt: Timestamp.now(),
      calls: inc(m.calls ?? 1), tokensIn: inc(m.tokensIn ?? 0), tokensOut: inc(m.tokensOut ?? 0),
      ttsChars: inc(m.ttsChars ?? 0), lessonMinutes: inc(m.lessonMinutes ?? 0), costUsd: inc(cost),
      byKind: {
        [m.kind]: {
          calls: inc(m.calls ?? 1), costUsd: inc(cost),
          ...(m.provider ? { provider: m.provider } : {}),
          ...(m.firstMs != null && m.firstMs > 0 ? { msSum: inc(Math.round(m.firstMs)), msN: inc(1), lastMs: Math.round(m.firstMs), lastAt: Timestamp.now() } : {}),
        },
      },
    },
    { merge: true },
  )
  // Demo academies also count toward the shared daily demo budget (read once a minute per academy).
  if (await isDemoAcademy(academyId)) {
    await getFirestore().doc(`demoSpend/${demoSpendDocId()}`).set(
      { usd: inc(cost), calls: inc(m.calls ?? 1), updatedAt: Timestamp.now() },
      { merge: true },
    )
  }
}

// ---- Daily spend cap across the demo academies ----
// The shared demo (every academy flagged demo: true) has a daily AI budget. When it is used up, lessons keep
// working but the teacher's voice falls back to the browser's free voice, and the lesson board says so.
export const demoDailyCapUsd = () => {
  const v = Number(process.env.DEMO_DAILY_CAP_USD)
  return v > 0 ? v : 2
}
export const demoSpendDocId = (at = Date.now()) => dateId(at)
export async function demoSpentToday(at = Date.now()): Promise<number> {
  const d = await getFirestore().doc(`demoSpend/${demoSpendDocId(at)}`).get()
  return Number(d.get('usd')) || 0
}
/** True while the demo academies still have voice budget left today. */
export async function demoVoiceAllowed(at = Date.now()): Promise<boolean> {
  return (await demoSpentToday(at)) < demoDailyCapUsd()
}
const demoCache = new Map<string, { at: number; demo: boolean }>()
/** Whether this academy is part of the shared demo (academies/{id}.demo === true); cached for a minute. */
export async function isDemoAcademy(academyId: string): Promise<boolean> {
  const hit = demoCache.get(academyId)
  if (hit && Date.now() - hit.at < 60_000) return hit.demo
  const d = await getFirestore().doc(`academies/${academyId}`).get()
  const demo = d.get('demo') === true
  demoCache.set(academyId, { at: Date.now(), demo })
  return demo
}

/** Rough token estimate when a provider doesn't report usage (about 4 characters per token). */
export const estimateTokens = (text: string) => Math.ceil(text.length / 4)
