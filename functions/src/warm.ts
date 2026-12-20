// Always-warm instances for the shared demo. Turned on 2026-12-17. Keep them on through buildathon judging (judging
// starts 2026-12-21 18:30 UTC, end not announced): leave on until winners are announced, at least until 2027-01-04.
// About $0.35 a day per warm instance; without them a judge's first lesson can wait 10-20 s for a cold start.
// Used by teacherTurn, frontDesk and writeReports. To switch them off (the bill drops to zero),
// set this to 0 and run: firebase deploy --only functions --project academy-world-subbins
export const MIN_INSTANCES = 1
