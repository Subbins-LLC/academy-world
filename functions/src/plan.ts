// The Academy World subscription an academy pays Subbins LLC (not the tuition the academy charges parents, which the
// AI billing clerk drafts in test mode). Shared by the server and the owner's board so both show the same numbers.

/** Price per active student per month (Chris, Dec 15): $20 USD, ₩25,000 KRW. */
export const PLAN_PRICE: Record<'USD' | 'KRW', number> = { USD: 20, KRW: 25000 }
/** The free pilot: 30 days from sign-up, no credit card. */
export const PILOT_DAYS = 30
const DAY = 86_400_000

export interface PlanView {
  plan: 'pilot' | 'pilot-ended'
  daysLeft: number
  pilotEndsMs: number
  students: number
  currency: 'USD' | 'KRW'
  pricePerStudent: number
  /** What the academy would pay each month after the pilot: students × price. */
  monthlyAfterPilot: number
  /** Nothing is ever charged in the app: activation is manual, on request. */
  dueToday: 0
  autoCharge: false
}

/** Academies whose own currency is KRW pay in won; everyone else in US dollars. */
export const planCurrency = (currency: unknown): 'USD' | 'KRW' => (currency === 'KRW' ? 'KRW' : 'USD')

export function planFor(createdAtMs: number, nowMs: number, students: number, currency: unknown): PlanView {
  const cur = planCurrency(currency)
  const start = createdAtMs > 0 ? createdAtMs : nowMs
  const pilotEndsMs = start + PILOT_DAYS * DAY
  const daysLeft = Math.max(0, Math.ceil((pilotEndsMs - nowMs) / DAY))
  const n = Math.max(0, Math.floor(students))
  return {
    plan: daysLeft > 0 ? 'pilot' : 'pilot-ended', daysLeft, pilotEndsMs, students: n, currency: cur,
    pricePerStudent: PLAN_PRICE[cur], monthlyAfterPilot: n * PLAN_PRICE[cur], dueToday: 0, autoCharge: false,
  }
}

export function formatPlanMoney(amount: number, currency: 'USD' | 'KRW'): string {
  return currency === 'KRW' ? `₩${Math.round(amount).toLocaleString('en-US')}` : `$${Math.round(amount).toLocaleString('en-US')}`
}
