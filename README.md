# Academy World

A low-poly 3D academy campus in the browser, run by AI staff who remember every student. See SPEC.md.

- **Ms. Kim (AI teacher)** greets each student by name, recalls the last lesson, runs a short voice lesson with gentle corrections, and writes notes back to memory.
- **Sunny (AI front desk)** chats with parents: questions, free trial bookings, moving or cancelling classes, and hands jobs to **Ben (AI billing clerk)**.
- **The owner's board** shows today's classes, practice minutes, students slipping, trial bookings and everything the AI staff did, live. One click writes every parent report in English and Korean.

## Run locally (no real Firebase project needed)

Needs Node 22+ and Java 21+ (for the Firebase emulators).

```sh
npm install && npm --prefix functions install && npm --prefix functions run build
npm run emulators      # terminal 1: Auth, Firestore, Functions emulators (UI on http://127.0.0.1:4000)
npm run seed           # terminal 2: loads Sunshine English Academy (made-up people, history ending today)
npm run dev            # open http://localhost:5173 and click a "Demo, enter as:" button
```

Demo tour: **Demo Student** → walk north into the classroom → "Talk to Ms. Kim" (hold Space or Talk to speak, or type).
**Parent** → walk east into the front office → chat with Sunny; "My child" shows the weekly report.
**Academy Owner** → "Owner's board" (or walk west to the board in the owner's room).

## Checks

```sh
npm test               # campus movement + teacher reply parser
npm run test:rules     # Firestore security rules (emulators running)
npm run check          # seeded data: 20 students with memory; parent can't read another family's child
npm run check:browser  # Phase 1: walk into all four rooms both ways, one-click login, Korean UI
npm run check:lesson   # Phase 2: teacher answers within ~2 s with transcript and a correction on the board
npm run check:memory   # Phase 3: two lessons in a row; the second greeting recalls the first
npm run check:office   # Phase 4: parent books a trial -> owner's board in seconds; 20 reports in EN + KO
npm run ping           # one Fireworks call through the Cloud Function
npm run lesson -- "sentence 1" "sentence 2"   # a typed lesson from the command line, with timings (TWICE=1 for recall)
npm run office -- "message 1" "message 2"     # chat with the front desk as the demo parent (OWNER=1: billing + reports)
```

The browser checks drive the real app in headless Chrome (emulators + seed + dev server running). Headless Chrome has
no microphone or voices, so they type instead of speaking; voice in and out needs a quick manual check in Chrome.

## AI setup

- Model ids: `functions/.env` (all four roles use `accounts/fireworks/models/deepseek-v4p1-flash-1214`, Chris's choice).
  `*_REASONING` env vars set reasoning effort per role (default `none`, fastest).
- API key: for the emulator, `FIREWORKS_API_KEY=...` in `functions/.secret.local` (git-ignored).
  For deploy: `firebase functions:secrets:set FIREWORKS_API_KEY` (Chris runs this himself).

## Deploy (not done yet: needs Chris's go-ahead)

Cloud Functions need the Firebase Blaze (pay-as-you-go) plan. Steps once approved: create or pick the Firebase project,
put its web config in `.env.production` (`VITE_FIREBASE_*`, `VITE_USE_EMULATORS=false`), set the secret, deploy
rules, indexes, functions and hosting, then seed the demo academy into that project.
