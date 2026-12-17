// Always-warm instances for the shared demo. Turned on 2026-12-17 for 7 days of judging traffic.
// Used by teacherTurn, frontDesk and writeReports. To switch them off (the bill drops to zero),
// set this to 0 and run: firebase deploy --only functions --project academy-world-subbins
export const MIN_INSTANCES = 1
