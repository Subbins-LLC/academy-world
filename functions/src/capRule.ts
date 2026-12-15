// The monthly AI allowance per academy (SPEC Phase 10), shared by the server (which enforces it) and the Setup screen.
// It scales with enrollment: measured usage is about $0.80 per student per month (3 lessons a week plus daily missions,
// voice included), so $2 per student leaves room for heavy months, with a $20 floor for new academies.
// An owner can set their own number in Setup > Privacy & safety; that always wins.
export const CAP_PER_STUDENT_USD = 2
export const MIN_CAP_USD = 20

export function monthlyCap(ownerSetting: unknown, students: number): number {
  const set = Number(ownerSetting)
  if (set > 0) return set
  return Math.max(MIN_CAP_USD, CAP_PER_STUDENT_USD * Math.max(0, students))
}
