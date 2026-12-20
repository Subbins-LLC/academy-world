#!/bin/sh
# Every done check, in phase order, from a fresh seed. Needs the emulators and the dev server running:
#   npm run emulators   (one terminal)      npm run dev   (another)
#   npm run check:all [screenshot dir]
# Prints one line per check and a summary; full logs go to <dir>/logs. Exit code 1 if anything failed.
cd "$(dirname "$0")/.." || exit 1
OUT=${1:-screenshots/all}
mkdir -p "$OUT/logs"
FAILED=""
# After many hours of runs the Firestore emulator (Java) can bog down and starve the browser checks: warn first.
JAVA_CPU=$(ps -Ao pcpu,comm | awk '/java/ {s+=$1} END {print int(s)}')
if [ "${JAVA_CPU:-0}" -gt 150 ]; then
  echo "Warning: the Firestore emulator is using ${JAVA_CPU}% CPU. Restart it (npm run emulators) for reliable timings."
fi
T0=$(date +%s)

run() {
  name=$1; shift
  s=$(date +%s)
  "$@" > "$OUT/logs/$name.log" 2>&1
  code=$?
  pass=$(grep -c '^PASS' "$OUT/logs/$name.log")
  fail=$(grep -c '^FAIL' "$OUT/logs/$name.log")
  [ $code -ne 0 ] && FAILED="$FAILED $name"
  printf '%-4s %-10s %3s pass %3s fail %4ss\n' "$([ $code -eq 0 ] && echo ok || echo FAIL)" "$name" "$pass" "$fail" "$(( $(date +%s) - s ))"
}

run seed     npm run -s seed
run unit     npx vitest run tests/errors.test.ts tests/layout.test.ts tests/teacherFormat.test.ts tests/safety.test.ts tests/speakable.test.ts tests/capRule.test.ts tests/rateLimit.test.ts tests/hedge.test.ts tests/levels.test.ts tests/timezone.test.ts tests/voice.test.ts tests/release.test.ts
run rules    npx vitest run tests/rules.test.ts
run data     npx tsx scripts/check-phase1.ts
run phase1   npx tsx scripts/browser-check.ts "$OUT/p1"
run lesson   npx tsx scripts/lesson-browser-check.ts "$OUT/p2"
run robust   npx tsx scripts/lesson-robust-check.ts "$OUT/robust"
run layout   npx tsx scripts/lesson-layout-check.ts "$OUT/layout"
# Units before memory: the memory check rewrites Mina's memory, and the units check expects her seeded weak point.
run units    npx tsx scripts/units-browser-check.ts "$OUT/p7"
run memory   npx tsx scripts/memory-browser-check.ts "$OUT/p3"
run office   npx tsx scripts/office-browser-check.ts "$OUT/p4"
run teacher  npx tsx scripts/teacher-browser-check.ts "$OUT/p8"
run setup    npx tsx scripts/setup-browser-check.ts "$OUT/p9"
run owflow   npx tsx scripts/owner-flow-check.ts "$OUT/owflow"
run accounts npx tsx scripts/accounts-check.ts
run bulk     npx tsx scripts/bulk-check.ts
run entry    npx tsx scripts/entry-browser-check.ts "$OUT/entry"
run safety   npx tsx scripts/safety-suite.ts
run abuse    npx tsx scripts/abuse-check.ts
run privacy  npx tsx scripts/privacy-browser-check.ts "$OUT/p10"
run levels   npx tsx scripts/levels-browser-check.ts "$OUT/p11"
run progress npx tsx scripts/progress-browser-check.ts "$OUT/p12"
run habits   npx tsx scripts/habits-browser-check.ts "$OUT/p13"
run missions npx tsx scripts/missions-check.ts
run look     npx tsx scripts/look-browser-check.ts "$OUT/p14"
run group    npx tsx scripts/group-browser-check.ts "$OUT/p15"
run teachers npx tsx scripts/teachers-browser-check.ts "$OUT/p16"
run pricing  npx tsx scripts/pricing-browser-check.ts "$OUT/p17"
run guide    npx tsx scripts/guide-browser-check.ts "$OUT/guide"
run features npx tsx scripts/features-browser-check.ts "$OUT/features"
run sell     npx tsx scripts/sell-browser-check.ts "$OUT/sell"
run release  npx tsx scripts/release-browser-check.ts "$OUT/release"
run devices  npx tsx scripts/devices-browser-check.ts "$OUT/devices"
run actions  npx tsx scripts/actions-browser-check.ts "$OUT/actions"
run seed2    npm run -s seed
run business npx tsx scripts/business-browser-check.ts "$OUT/business"

echo "Total $(( ($(date +%s) - T0) / 60 )) min."
if [ -n "$FAILED" ]; then echo "FAILED:$FAILED (logs in $OUT/logs)"; exit 1; fi
echo "All checks passed."
