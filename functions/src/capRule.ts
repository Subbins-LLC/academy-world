// The monthly AI allowance per academy (SPEC Phase 10), shared by the server (which enforces it) and the Setup screen.
// It scales with enrollment: at ElevenLabs eleven_v4 rates ($0.08 per 1,000 characters) a typical student costs about
// $2.05 per month (3 lessons a week plus daily missions, voice included), so $5 per student leaves room for heavy
// months, with a $25 floor for new academies.
// An owner can set their own number in Setup > Privacy & safety; that wins, up to the pilot ceiling below.
export const CAP_PER_STUDENT_USD = 5
export const MIN_CAP_USD = 25

// During the free pilot we pay for every AI call, so no academy can go past a ceiling the owner can't change:
// $150 a month covers about 70 typical students at measured usage (docs/UNIT_ECONOMICS.md). Subbins raises it for
// a bigger academy by setting academies/{id}.limits.maxMonthlyUsd (server or console only; rules block owners).
export const PILOT_CEILING_USD = 150

export function ceilingFor(limitSetting: unknown): number {
  const v = Number(limitSetting)
  return v > 0 ? v : PILOT_CEILING_USD
}

export function monthlyCap(ownerSetting: unknown, students: number, ceiling = PILOT_CEILING_USD): number {
  const set = Number(ownerSetting)
  const wanted = set > 0 ? set : Math.max(MIN_CAP_USD, CAP_PER_STUDENT_USD * Math.max(0, students))
  return Math.min(wanted, ceiling)
}
