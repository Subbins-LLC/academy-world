// The /pricing "does it pay for itself?" calculator, kept pure so every edge case (blank, zero, negative,
// unrealistic values, impossible break-even) can be unit-tested. Estimated staff time is never presented as
// actual money saved.

export const REPORT_MIN = 10 // minutes a person spends writing one weekly parent report (same assumption as the owner board)
export const WEEKS = 4.3
export const INVOICE_HOURS = 3 // drafting a month's invoices and chasing the unpaid list
export const MAX_TUITION = 10_000_000
export const MAX_WAGE = 100_000

export type CalcInput = {
  students: number
  /** null / undefined = blank input */
  tuition: number | null | undefined
  wage: number | null | undefined
  pricePerStudent: number
}

export type CalcInvalid = 'tuition-blank' | 'tuition-negative' | 'tuition-zero' | 'tuition-unrealistic' | 'wage-negative' | 'wage-unrealistic'
export type CalcResult =
  | { kind: 'invalid'; reason: CalcInvalid }
  | {
      kind: 'ok'
      students: number
      cost: number
      hours: number
      /** Estimated value of staff time, in the same currency. 0 when no staff cost was entered. */
      timeValue: number
      wageGiven: boolean
      /** Students who would have to stay for the subscription to pay for itself (0 when time savings already cover it). */
      keep: number
      /** Even keeping every student at this tuition does not cover the cost. */
      impossible: boolean
      /** Estimated staff time saved alone is worth at least the subscription. */
      coveredByTime: boolean
      /** keep as a percentage of students (0-100). */
      pct: number
    }

const validNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** Parse a form field: blank -> null, non-numeric -> NaN. */
export function parseField(raw: string): number | null {
  const s = raw.trim()
  if (!s) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : Number.NaN
}

export function calcPricing(input: CalcInput): CalcResult {
  const n = Math.max(1, Math.min(10000, Math.round(Number(input.students) || 0)))
  const { tuition, wage } = input
  if (tuition === null || tuition === undefined || (typeof tuition === 'number' && Number.isNaN(tuition))) return { kind: 'invalid', reason: 'tuition-blank' }
  if (!validNum(tuition)) return { kind: 'invalid', reason: 'tuition-unrealistic' }
  if (tuition < 0) return { kind: 'invalid', reason: 'tuition-negative' }
  if (tuition === 0) return { kind: 'invalid', reason: 'tuition-zero' }
  if (tuition > MAX_TUITION) return { kind: 'invalid', reason: 'tuition-unrealistic' }
  let wageNum = 0
  const wageGiven = wage !== null && wage !== undefined && !(typeof wage === 'number' && Number.isNaN(wage)) && wage !== 0
  if (wage !== null && wage !== undefined) {
    if (!validNum(wage)) return { kind: 'invalid', reason: 'wage-unrealistic' }
    if (wage < 0) return { kind: 'invalid', reason: 'wage-negative' }
    if (wage > MAX_WAGE) return { kind: 'invalid', reason: 'wage-unrealistic' }
    wageNum = wage
  }
  const cost = n * input.pricePerStudent
  const hours = Math.round((n * REPORT_MIN * WEEKS) / 60 + INVOICE_HOURS)
  const timeValue = hours * wageNum
  const coveredByTime = timeValue >= cost
  const keep = coveredByTime ? 0 : Math.ceil((cost - timeValue) / tuition)
  const impossible = keep > n
  const pct = Math.max(1, Math.round((keep / n) * 100))
  return { kind: 'ok', students: n, cost, hours, timeValue, wageGiven, keep, impossible, coveredByTime, pct }
}
