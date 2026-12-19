# Academy World

**Every student gets a speaking teacher who remembers them.** Academy World is an English academy run by AI staff,
in a 3D campus you can walk through in the browser. Built in one week for the Fireworks Buildathon (Startup track)
by Subbins LLC, with Claude Code on Fireworks Nexus.

**Live:** https://academy-world-subbins.web.app (one click, no sign-up: "Demo, enter as: Demo Student")

| | |
|---|---|
| ![Landing page](docs/screenshots/landing.jpg) | ![The courtyard](docs/screenshots/courtyard.jpg) |
| Landing page: one-click demo, free pilot, EN/KO | The 3D campus: courtyard, nine rooms, a teacher in each classroom |
| ![Ms. Kim's lesson close-up](docs/screenshots/lesson-closeup.jpg) | ![The owner's board](docs/screenshots/owner-board.jpg) |
| The lesson close-up: streamed voice, corrections, memory card | The owner's board: live numbers, AI staff log, cost and skill progress |

More: [classroom](docs/screenshots/classroom.jpg), [parent view](docs/screenshots/parent-view.jpg).

## What it does

| Who | What they get |
|---|---|
| **Students** | Ms. Kim, an AI teacher who greets them by name, recalls last week's mistake, runs a 2 to 3 minute voice lesson with gentle live corrections, and writes notes for next time. Daily 5-minute missions, streaks, badges, a live group class. |
| **Parents** | Sunny, the AI front desk: questions, free trial bookings, moving or cancelling classes. A weekly report in English and Korean and their child's progress. |
| **Teachers** | A teacher's room: every AI lesson with transcript and corrections, flagged moments, notes the AI teacher follows in the next lesson. Snap a textbook page and the AI drafts this week's unit. |
| **Owners** | A live board: today's classes, practice minutes, students slipping, new trials, invoices drafted by Ben (AI billing, test mode), and every parent report written in one click. Usage and AI cost per month. |

Three AI teachers (Ms. Kim; Ms. Luna for young kids; Mr. Max for teens), levels Pre-A1 to B2 with a placement chat,
lesson types (this week's unit, free talk, role-plays, picture talk, story retell), a skill map and certificate.
Lesson extras: a "What Ms. Kim remembers" card, a **Say it slower** button, question progress ("Question 2/6"),
and optional soft campus music (off by default, with its own toggle). Keyboard focus rings, reduced-motion support,
screen-reader announcements for the transcript, and a copy button for the parent report.
Every AI character is labelled as AI. Safety: a content filter, personal details removed before any model sees them,
a safety log, per-student export and delete.

## For judges: a 2-minute tour

1. Open the live link → **Try a lesson now** (or **Demo Student**). The demo student is walked to Ms. Kim's classroom
   automatically (or press **Take me there** in "Where to go"). Press **Talk to Ms. Kim** → **This week's unit**. She
   greets Mina and recalls her last lesson. Hold Space (or type) and say: *"Last weekend I go to the park with my
   brother."* The original sentence, the improved sentence and the reason appear on the board; **What Ms. Kim
   remembers** is visible, with **Say it slower** beside it.
2. Sign out → **Parent** → **Take me there** (front desk) → ask Sunny: *"Can my son try a class on Friday?"*
   Sunny books it and hands billing a job; a paper flies across the office to Ben.
3. Sign out → **Academy Owner**. The owner's room has a live wall: today's numbers and what your AI staff just did.
   **Open the owner's board** → **Write this week's parent reports** (20 reports, English and Korean, in seconds).
   The **AI speed** card shows each AI role's response time and provider; **Measure now** times a fresh teacher-model call.
4. Back on the landing page: **Start your free pilot** creates a real, empty academy. Add a class, snap a textbook page,
   share a student's link, and that student can take a lesson the same day.

## How it was built: Claude Code on Fireworks Nexus

Every line was written this week by Claude Code running on Fireworks Nexus (Nexus Auto), working phase by phase from
[SPEC.md](SPEC.md). [BUILD_LOG.md](BUILD_LOG.md) records each work block, how long each phase took, and what Nexus
caught along the way (for example: hidden reasoning tokens eating the reply budget, a teacher praising wrong sentences
in a faster format it then rejected, checks leaking state into each other, an outfit-shredding model rebuild it
rendered, caught and reverted). Each phase ends with an automated done check that drives the real app in headless Chrome.

**Phase times** (Nampa time, from BUILD_LOG.md; all 17 phases of SPEC section 11 ran on Dec 14–15, 2026):

| Phase | What | Started | Done check passed | Time |
|---|---|---|---|---|
| 1 | Foundation: campus blockout, emulators, rules, seed | Dec 14 19:13 | 19:27 | 14 min |
| 2 | The teacher talks: streamed lesson, board, close-up | 19:59 | 20:33 | 34 min |
| 3 | The teacher remembers: notes, recall next lesson | 20:33 | 20:37 | 4 min |
| 4 | Office and owner: front desk, billing, reports, live board | 20:37 | 20:52 | 15 min |
| 5 | Look, speed and launch: lazy 3D, furniture | 20:52 | folded into Phase 6 | — |
| 6 | Go live early: Firebase project, Secret Manager, live link | 21:34 | 22:10 | 36 min |
| 7 | This week's unit: class units, AI unit drafting | 22:10 | 22:30 | 20 min |
| 8 | The human teacher: teacher's room, notes the AI follows | 22:59 | 23:12 | 13 min |
| 9 | Academy setup and accounts: sign-up from empty, invites | 23:13 | 23:31 | 18 min |
| 10 | Trust and safety: filters, privacy, export/delete, allowance | 23:31 | Dec 15 00:26 | 55 min |
| 11 | Levels and placement: Pre-A1 to B2, placement chat | (in Phase 10) | 01:18 | — |
| 12 | Progress you can see: skill map, chart, certificate | — | 02:48 | — |
| 13 | Practice habits: missions, streaks, badges, cosmetics | — | 02:48 | — |
| 14 | Look and feel: sky, lights, doors, sounds, mute | — | 02:56 | — |
| 15 | Group class: live multi-student lesson | — | 04:42 | — |
| 16 | More teachers and tablets: Ms. Luna, Mr. Max, touch d-pad | — | 04:42 | — |
| 17 | Ready to sell: pricing page, minutes and cost on the board | — | 04:42 | — |

**First line to all 17 done checks passing: 9 hours 29 minutes** (Dec 14 19:13 to Dec 15 04:42). Dec 15–16 was then
spent on the parts a judge touches most: the landing page and wayfinding, the live wall screens, a bigger nine-room
campus, the voice (Polly → Chirp 3 HD → ElevenLabs eleven_v4, streamed), the look and sound pass, a feature audit, an
every-action audit, a device pass, and a graphics pass — all logged with timings in [BUILD_LOG.md](BUILD_LOG.md).

## Business

- **Customer:** English academies and tutoring centres (Korea and the US first). They already pay for software,
  extra speaking practice and parent communication.
- **Price:** $20 (₩25,000) per student per month. No setup fee. Free during the pilot.
- **Unit economics (measured from the usage meter, Dec 17 — full model in [docs/UNIT_ECONOMICS.md](docs/UNIT_ECONOMICS.md)):**
  one teacher turn is about 1,124 tokens in, 105 out and 121 characters of voice. That is about $0.0003 of model
  (hedged across Fireworks and OpenScale) and $0.011 of voice at $80 per million characters, so **voice is ~95% of
  the AI cost**. A student doing three lessons a week plus daily missions costs about **$2.54 a month**: **72–90%
  gross margin** at $20 / ₩25,000 across voice prices of $60–220 per million characters (the one number to confirm
  is ElevenLabs' real rate for eleven_v4). Fixed costs of $43–373 a month put break-even at **3–24 paying students**.
- **Cost control:** every AI call is metered per academy; the monthly allowance scales with enrollment ($5 per
  student, $25 minimum) and the owner's board shows this month's minutes and cost. During the free pilot a $150 a
  month ceiling per academy is locked in the security rules, so no sign-up can spend more than that. Local automated
  checks run on Chirp 3 HD (`functions/.env.local`, emulator only) so they never spend ElevenLabs credits.
- **Resilience:** if Fireworks is down, teachers answer through the same model on OpenScale and switch back after a
  minute (this happened for real on Dec 15).
- **Ready to use:** self-serve sign-up, CSV import, invite links (no email needed), EN/KO everywhere, works on laptops,
  iPads and phones. No live payments during the pilot.

## Run locally (no real Firebase project needed)

Needs Node 22+ and Java 21+ (for the Firebase emulators).

```sh
npm install && npm --prefix functions install && npm --prefix functions run build
npm run emulators      # terminal 1: Auth, Firestore, Functions emulators (UI on http://127.0.0.1:4000)
npm run seed           # terminal 2: loads Sunshine English Academy (made-up people, history ending today)
npm run dev            # open http://localhost:5173 and click a "Demo, enter as:" button
```

Everything works with no API keys: the 3D campus, all four roles, the emulated data and the rules tests. Lessons and
the AI staff need model keys, which are never in the repo. For a local run, copy `functions/.env.example` to
`functions/.env` and put your own `OPENSCALE_API_KEY`, `FIREWORKS_API_KEY` and (optional) `ELEVENLABS_API_KEY` in
`functions/.secret.local` (git-ignored). Without them the teacher falls back to the browser's voice.

## Credits (CC0)

Full table with authors, licenses and source pages: [CREDITS.md](CREDITS.md).

## Security and abuse protection

- **App Check (reCAPTCHA Enterprise)** on every Cloud Function: only our own web page can call them.
- **Sign-in on every call** (except the invite lookup), **rate limits** per user and per IP, a **daily spend cap** on the
  demo academies (voice falls back to the free device voice) and a **monthly AI allowance** per academy.
- **Firestore rules** (28 rules tests): one academy never sees another; parents see only their own children; a student
  reads only their own memory, lessons, reports, skills and streaks, and only their own class's group class.
- **Invitations never replace an existing member**: an owner (or any member) opening an invite for their own academy
  keeps their role, profile and claims; a spent link is refused; parent invitations link skills and streaks too;
  duplicate student or class names are reported instead of guessed (`npm run check:accounts`).
- **Safety filters (English and Korean)** remove personal details before any model sees them and block unsafe or
  self-harm messages (including a blocked message never being re-sent in later history or notes). Filters are
  best-effort; human teachers review lessons and flagged moments.
- **The shared live demo is locked** (`demoLocked`, set by `npm run seed:live`): its name, teacher settings, people,
  class add/remove and student deletions are refused by the rules and the server. Everything else (lessons, units,
  notes, front desk, reports) works, and the whole demo academy (including group sessions and their nested turns) is
  rebuilt fresh every day at 04:00 Korea time by a scheduled function (`functions/src/demoReset.ts`), so one
  visitor's activity never carries over for long. A subtle notice in the demo asks visitors to use fictional
  information only. Only the demo academy (`sunshine`) is ever touched.
- Content filters and personal-detail redaction on everything students type; no live payments, no email or SMS.

## Public repository and secrets

This repository is public. Its full history was scanned with gitleaks (76 commits, one finding: the Firebase web
API key in `.env.production`, which is public web config that every Firebase web app ships to the browser). No
model, voice or cloud keys were ever committed: they live in Secret Manager (live) and in git-ignored files
(`.env`, `functions/.secret.local`, `functions/.env.local`) locally. `.gitignore` also excludes emulator data, logs,
screenshots, `voice-samples/`, `dist/`, `functions/lib/` and `node_modules/`.

## Checks

```sh
npm run check:all      # everything below, from a fresh seed, one line per check (about 35-40 min)
npm test               # unit tests: reply parser, safety filters, pricing calculator, time zones/DST, invites, habits, board metrics, reports, voice
npm run test:rules     # Firestore security rules: one academy can never see another's data
npm run check:accounts # invitation protection, parent linking (incl. skills/streaks), concurrent acceptance (needs emulators)
```

`check:all` (28 steps) runs every phase's done check in a real browser (headless Chrome): login and walking, lessons with voice
timing and corrections, memory recall across lessons, front desk and billing, units (pasted list and textbook photo),
the teacher's room, sign-up from empty, the safety suite, privacy export/delete, levels and placement, progress,
habits, look and sound, group class, the three teachers on a touch screen, pricing and usage, wayfinding, the
feature audit, an accounts/invitation check, and a device check that lays out every main screen at phone, tablet and desktop sizes. Unit tests: 110. Rules tests: 28. Safety suite: 31 prompts.
Headless Chrome has no microphone or voices, so the checks type; voice needs a quick manual check in Chrome.

The same checks can run against the live site (`npm run live:lesson`, `live:pricing`, `live:sell`, `live:devices`). The live
functions enforce App Check, and reCAPTCHA Enterprise refuses automated headless Chrome with a 403, so live headless runs need
a registered App Check debug token in the `APPCHECK_DEBUG_TOKEN` environment variable (created for this project on Dec 19 and
not committed; revoke it after judging). Without it, `HEADED=1` opens a normal Chrome window, which gets a real token.

## Architecture

- **Client:** Vite + React + TypeScript, React Three Fiber for the campus, Tailwind. The 3D world is lazy-loaded.
- **Server:** Firebase Auth, Firestore (security rules per academy and per family), Cloud Functions, Hosting.
- **AI:** OpenAI-compatible chat calls from Cloud Functions only; keys in Secret Manager.
  - Teachers (live lessons, streamed): DeepSeek V4.1 Flash on **Fireworks** (`accounts/fireworks/models/deepseek-v4p1-flash-1214`),
    chosen after measuring first spoken word at 0.9 to 2.0 s (typically 1–2 s; varies with the network). Warm-up
    calls only boot the instance and load the student — they never synthesize speech or spend unmetered credits.
  - Front desk, billing, memory notes, reports, textbook photos: DeepSeek V4.1 Flash on OpenScale.
  - Voices: ElevenLabs (`eleven_v4`; Jessica for Ms. Kim, Laura for Ms. Luna, Chris for Mr. Max), streamed to the
    browser as raw PCM while the model writes. "Say it slower" uses ElevenLabs Flash v2.5 (speed control). If
    ElevenLabs fails or takes over 1.2 s for the first audio, a circuit breaker sends sentences to Google Chirp 3 HD
    for a minute, then the browser voice. Key: `ELEVENLABS_API_KEY` in Secret Manager.
- **3D assets:** Quaternius and Kenney CC0 packs plus custom Blender scripts (`tools/blender/`); see [CREDITS.md](CREDITS.md).
- **Abuse protection:** every callable needs a signed-in user (the only public one, `inviteInfo`, just names an
  invite code). Every AI or voice function has a per-user and per-IP rate limit in Firestore (`functions/src/rateLimit.ts`):
  30 teacher replies / 10 min, 40 "Say it slower" / 10 min, 30 front-desk messages / 10 min, 30 lesson finishes / 10 min,
  5 report runs / hour, 20 unit drafts / hour, 10 billing runs / hour, 30 group turns / 10 min, 10 AI-speed checks /
  10 min, 5 academy sign-ups / hour; a refused call gets a friendly English + Korean message. The shared demo
  academy's logins are public and used by every visitor, so it is limited per IP (the generous IP limit) rather
  than per user, which would otherwise be one budget shared by all judges. The shared demo academies have a daily AI
  budget (`DEMO_DAILY_CAP_USD`, default $2, set to $6 for the judging window): past it lessons keep working in text,
  the voice falls back to the browser's free voice and the lesson board shows a notice. App Check is enforced on every
  callable: the web app proves it is our own site with a reCAPTCHA Enterprise score key (free up to 10,000
  assessments a month; `VITE_RECAPTCHA_SITE_KEY`), and signed-in calls without a valid App Check token are refused.
  The local emulator sets `FUNCTIONS_EMULATOR=true`, which is the only case where App Check is not enforced.

Model ids and providers live in `functions/.env` (not secrets). Keys: `functions/.secret.local` for the emulator
(git-ignored), Secret Manager for the live project.

## Deploy

Firebase project `academy-world-subbins` (Blaze plan). `firebase deploy --only hosting,functions,firestore` from the
repo root (the functions build runs first), then `npm run seed:live` to reset the demo academy.
