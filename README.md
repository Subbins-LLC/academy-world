# Academy World

A low-poly 3D academy campus in the browser, run by AI staff who remember every student. See SPEC.md.

## Run locally (no real Firebase project needed)

Needs Node 22+ and Java 21+ (for the Firebase emulators).

```sh
npm install && npm --prefix functions install && npm --prefix functions run build
npm run emulators      # terminal 1: Auth, Firestore, Functions emulators (UI on http://127.0.0.1:4000)
npm run seed           # terminal 2: loads Sunshine English Academy (made-up people)
npm run dev            # open http://localhost:5173 and click a "Demo, enter as:" button
```

## Checks

```sh
npm test               # campus movement: walk into all four rooms and back
npm run test:rules     # security rules (emulators running)
npm run check          # seeded data: 20 students with memory; parent can't read another family's child
npm run check:browser  # drives the real app in headless Chrome (emulators + seed + dev server running)
npm run ping           # one Fireworks call through the Cloud Function (needs model + key, below)
```

## AI setup (Chris does this)

- Model ids: copy `functions/.env.example` to `functions/.env` and fill in the models you choose.
- API key: for the emulator, put `FIREWORKS_API_KEY=...` in `functions/.secret.local` (git-ignored).
  For deploy: `firebase functions:secrets:set FIREWORKS_API_KEY`.
