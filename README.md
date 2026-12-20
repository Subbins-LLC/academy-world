# Academy World

**Every student gets a speaking teacher who remembers them.** Academy World is an English academy run by AI staff,
in a 3D campus you can walk through in the browser. Built in one week for the Fireworks Buildathon (Startup track)
by Subbins LLC, with Claude Code on Fireworks Nexus.

**Live:** https://academy.subbins.com (one-click demo login, no sign-up: "Try the live demo", or enter as Parent, Academy Owner or Teacher)

| | |
|---|---|
| ![Landing page](docs/screenshots/landing.jpg) | ![The courtyard](docs/screenshots/courtyard.jpg) |
| Landing page: one-click demo, free pilot, EN/KO | The 3D campus: courtyard, nine rooms, a teacher in each classroom |
| ![Ms. Kim's lesson close-up](docs/screenshots/lesson-closeup.jpg) | ![The owner's board](docs/screenshots/owner-board.jpg) |
| The lesson close-up: streamed voice, corrections, memory card | The owner's board: live numbers, AI staff log, cost and skill progress |

More: [classroom](docs/screenshots/classroom.jpg), [parent view](docs/screenshots/parent-view.jpg).

## How Academy World makes money

**B2B: the academy pays Subbins LLC per student per month** (students enrolled in the academy).
**$20 per student/month in the US · ₩25,000 in Korea.** No setup fee, no contract, cancel any month.

| Stage | What happens | Where in the app |
|---|---|---|
| 1. Demo | An owner tries the live demo (one click, no sign-up) | Landing page |
| 2. Free pilot | **30-day free pilot, no credit card** | "Start a free pilot" |
| 3. Set up | Add classes and students (form or CSV), share invite links | Setup + launch checklist |
| 4. Lessons | Students practise; reports, trials and invoice drafts run | Campus, owner's board |
| 5. Pilot results | The owner sees what the pilot did, next to what it would cost | Owner's board → **Pilot results** |
| 6. Activation | The owner presses **Request paid activation** | Owner's board → **Plan & billing** |
| 7. Subscription | Monthly subscription: students × price | Today activated by Subbins by hand |

- **Billing today:** on **Plan & billing** the owner can **Subscribe with card via Stripe**: a Stripe-hosted
  checkout (Payment Link) at $20 or ₩25,000 per student a month, with the student count as the quantity. Stripe
  handles the card; Academy World never sees card details, and the academy's id travels as `client_reference_id`
  so each subscription is matched to its academy. Or the owner presses **Request paid activation** (saved and shown
  in the admin-only list at `/admin`; Subbins staff flag set with `scripts/set-subbins-admin.ts`). Either way
  Subbins switches the academy to paid by hand. The app itself sends no email or SMS (Stripe sends its own receipts).
- **Next:** automatic activation from Stripe webhooks and a customer portal for seat changes and cancellation.
- **Later (future, SPEC section 2):** learners paying directly for after-hours practice.

Two money flows, never mixed up:
1. **The Academy World subscription** the academy pays Subbins LLC: the **Plan & billing** card.
2. **Tuition invoices to parents** that Ben (the AI billing clerk) drafts *for the academy*, in **test mode only**:
   the **Billing** card. Academy World never collects tuition.

**Illustrative revenue (not a forecast):** students × price, per month and per year.

| Students | US, per month ($20) | US, per year | Korea, per month (₩25,000) | Korea, per year |
|---:|---:|---:|---:|---:|
| 10 | $200 | $2,400 | ₩250,000 | ₩3,000,000 |
| 30 | $600 | $7,200 | ₩750,000 | ₩9,000,000 |
| 100 | $2,000 | $24,000 | ₩2,500,000 | ₩30,000,000 |
| 500 | $10,000 | $120,000 | ₩12,500,000 | ₩150,000,000 |

Modelled gross margin is 72–90% (US) and 68–88% (Korea); the assumptions and what is still unconfirmed are in
[docs/UNIT_ECONOMICS.md](docs/UNIT_ECONOMICS.md).

## What an academy gains

Every number below is either measured in the app or taken from a cited source, with its assumption next to it.

**1. Speaking time.**
- *In class (estimate):* in a 50-minute class of 10 students, each student speaks about **1.5 minutes**. Assumes
  teacher talk takes 65–75% of class time (an observational study of 12 ESL sessions found about 65%; the literature
  it reviews reports 70–75%) and that students share the rest evenly. Source:
  [core.ac.uk/download/487625692.pdf](https://core.ac.uk/download/487625692.pdf).
- *In Academy World (measured from the code and lesson records):* every AI lesson gives the student **5 answers**
  at the default length (3 short, 7 long; the teacher's greeting is not counted), all one-on-one with the teacher. At
  3 lessons a week that is **15 one-on-one answers a week**, outside class time, plus daily 3-answer missions.
- *Speaking seconds:* from Dec 19 each spoken turn's microphone time is saved with the lesson (`speakingSeconds`,
  typed turns count 0) and shown on the owner's **Pilot results** card. We have no real-student voice lessons yet
  (the demo data is made up and the automated checks type their answers), so **we do not publish a measured
  seconds-per-lesson figure yet**; a pilot academy sees its own.

**2. Parent communication.**
- *Benchmark:* full-time teachers spend about **1.8 hours a week communicating and co-operating with parents and
  guardians** (OECD, [Results from TALIS 2024](https://doi.org/10.1787/90df6235-en), Table 6.1, lower-secondary
  average).
- *What the AI staff handle (measured):* Sunny, the AI front desk, answers parents' questions, books trial classes
  (free when the academy's policy says so) and moves or cancels classes at any hour (the office check books a trial and shows it on the owner's board in about
  3.6 s). One click writes **weekly reports for 20 students in English and Korean in 4.4 s** (Dec 14) and **7.1 s**
  (Dec 19), in our automated checks against the real models.
- We do not claim a number of hours saved: that depends on how much of a teacher's parent time an academy hands over.

**3. Time to start (measured):** from an empty academy to a student's first lesson in **48 s** in the automated
Phase 9 check (Dec 19; 49 s on Dec 14). That is a scripted browser; a person typing takes longer, and the target was
under 5 minutes.

## What could stop an academy adopting it (and what we do about it)

| Barrier | Why it matters | How Academy World lowers it today | Still open |
|---|---|---|---|
| **Parents' consent and children's data** (Korea PIPA, US COPPA) | Academies won't onboard children without it | Names and lesson text only; personal details are removed before any model sees them; per-student export and delete; close-academy deletes everything; the owner collects consent (Terms) | A consent form template per country; legal review of the privacy and terms pages |
| **Teachers fear being replaced, or don't trust AI corrections** | A teacher who ignores it stalls the pilot | Positioned as extra speaking practice outside class; the teacher's room shows every transcript and correction and flagged moment; teachers steer the AI with notes and can correct its memory | Measured accuracy of corrections on real students |
| **Kids need a device and a working microphone** | No device, no practice | Runs in any modern browser (phone, iPad, laptop), no install; typing always works; clear messages when the mic is blocked, missing or hears nothing; graphics adapt to slow devices | Real-microphone tests on more phones |
| **Setup effort for a busy owner** | Pilots die in setup | Self-serve sign-up, a 5-step launch checklist, CSV paste from their current software, invite links and QR cards; 48 s from empty to first lesson in the automated check | Live integration with Korean academy software |
| **Price** | $20 / ₩25,000 per student is a new line item | 30-day free pilot, no card; Pilot results next to the monthly price; the pricing calculator shows the break-even with stated assumptions | Real pilot outcomes to quote |
| **Parents expect KakaoTalk / SMS** | Reports must reach parents where they read | Reports in English and Korean, one tap to copy into KakaoTalk or any messaging app | Direct KakaoTalk / SMS delivery |
| **Live billing** | Paid conversion needs payments | Manual activation on request (Subbins activates by hand); Stripe account approved | Stripe subscriptions |

## Ready for pilots

**How an academy starts today**
1. **Start a free pilot**: email sign-up and the academy's name; the 30-day pilot starts, no card.
2. **Launch checklist** (top of Setup): name your AI teacher, add a class, add students, choose this week's unit,
   first student joins.
3. **Add people**: a form, or **paste CSV** exported from their current academy software (`role, name, class or
   child`, one person per line). It is a paste-in, not a live integration.
4. **Invite links**: one per person to copy into the messaging app they already use, plus printable student cards
   with a QR code. No email is sent.
5. **First lesson**: the student opens their link and the academy's own AI teacher greets them by name
   (48 s from an empty academy in the automated check).

**How it fits the existing workflow**
- **Alongside their academy management software:** students come in by CSV; nothing has to be replaced.
- **Their curriculum and textbook:** each class has a weekly unit; paste a textbook page or word list (or a photo of
  a page) and the AI drafts it; a teacher edits and publishes it.
- **Reports in Korean and English:** the owner opens each weekly report with English and Korean side by side to copy
  into KakaoTalk or any messaging app; parents can read theirs in the app and copy it with one tap.
- **The human teacher stays in charge:** the teacher's room shows every AI lesson's transcript and corrections and
  flagged moments; teachers leave notes the AI teacher follows in the next lesson and can correct its memory.

**Live today vs next**

| Live today (everything a pilot academy needs) | Next |
|---|---|
| Sign-up, launch checklist, CSV paste, invite links and QR cards | **Automatic activation** from Stripe (webhooks) |
| AI lessons with memory, levels, units, missions, group class | **Email / SMS sending** (today nothing is sent) |
| AI front desk, tuition invoice drafts (test mode), bilingual reports | **KakaoTalk delivery** of reports |
| Teacher's room, owner's board, Pilot results, Plan & billing, card subscription via Stripe checkout, activation request | **Email or password sign-in** for parents (today a family joins by link; on a new device the academy makes a **New link** in one click) |
| Privacy export/delete, safety filters, per-academy AI allowance; **New link** for a lost device (same student or parent, old device signed out) | |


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

1. Open the live link → **Try the live demo** (or **Demo Student**). The demo student is walked to Ms. Kim's classroom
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
- **Price:** $20 (₩25,000) per student per month. No setup fee. 30-day free pilot, no credit card.
- **Unit economics (measured from the usage meter, Dec 17 — full model in [docs/UNIT_ECONOMICS.md](docs/UNIT_ECONOMICS.md)):**
  one teacher turn is about 1,124 tokens in, 105 out and 121 characters of voice. That is about $0.0003 of model
  (hedged across Fireworks and OpenScale) and $0.011 of voice at $80 per million characters, so **voice is ~95% of
  the AI cost**. A student doing three lessons a week plus daily missions costs about **$2.54 a month**. Modelled gross
  margin: **72–90% in the US ($20) and 68–88% in Korea (₩25,000)** across voice prices of $60–220 per million
  characters; 72% / 67% for a student at the fair-use cap. Unconfirmed: ElevenLabs' real rate for eleven_v4 (the
  meter assumes $80/M), Korean VAT (67–86% if ₩25,000 includes VAT) and card fees (~3% assumed). Fixed costs of $43–373 a month put break-even at **3–24 paying students**.
- **Cost control:** every AI call is metered per academy; the monthly allowance scales with enrollment ($5 per
  student, $25 minimum) and the owner's board shows this month's minutes and cost. During the free pilot a $150 a
  month ceiling per academy is locked in the security rules, so no sign-up can spend more than that. Local automated
  checks run on Chirp 3 HD (`functions/.env.local`, emulator only) so they never spend ElevenLabs credits.
- **Resilience:** if Fireworks is down, teachers answer through the same model on OpenScale and switch back after a
  minute (this happened for real on Dec 15).
- **Ready to use:** self-serve sign-up, CSV import, invite links (no email needed), EN/KO everywhere, works on laptops,
  iPads and phones. Card payment only when an owner subscribes on Stripe's hosted checkout.

## Run locally (no real Firebase project needed)

Needs Node 22+, Java 21+ (for the Firebase emulators) and the Firebase CLI (`npm i -g firebase-tools`).
Chrome (for the browser checks) is optional.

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

## Run it on your own Firebase project (reproducing the live setup)

The live site is project `academy-world-subbins`. To stand up your own copy:

1. **Create a Firebase project on the Blaze plan** (Cloud Functions need it) and a **web app**; put its config in
   `.env.production` (`VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`,
   `VITE_FIREBASE_APP_ID`) and set the project id in `.firebaserc` (`live`).
2. **Authentication → Sign-in method: enable Email/Password _and_ Anonymous.** Owners sign up with email; invited
   students and parents join with one click through an anonymous login. (The emulators allow both by default; on a
   real project Anonymous is off until you turn it on, and without it nobody can join from an invite link.)
3. **App Check:** create a reCAPTCHA Enterprise score key for your domain, put it in `VITE_RECAPTCHA_SITE_KEY`, and
   register the web app with the reCAPTCHA Enterprise provider (every callable enforces App Check).
4. **Secrets** (never in the repo): `firebase functions:secrets:set FIREWORKS_API_KEY`, then `OPENSCALE_API_KEY`
   and (optional) `ELEVENLABS_API_KEY`. Model ids and providers are plain config in `functions/.env`.
5. **Deploy:** `npm run build && firebase deploy --project live --only firestore,functions,hosting`.
6. **Demo data:** `npm run seed:live` (needs your `gcloud auth login`; touches only the `sunshine` demo academy and
   locks it), and optionally `npx tsx scripts/set-subbins-admin.ts you@example.com --live` for the `/admin` list of
   paid-activation requests.
7. **Verify:** `HEADED=1 npx tsx scripts/live-pilot-check.ts` signs up a throwaway academy, invites a student and a
   parent, joins from fresh browsers and closes the academy again.

## Credits (CC0)

Full table with authors, licenses and source pages: [CREDITS.md](CREDITS.md).

## Security and abuse protection

- **App Check (reCAPTCHA Enterprise)** on every Cloud Function: only our own web page can call them.
- **Sign-in on every call** (except the invite lookup), **rate limits** per user and per IP, a **daily spend cap** on the
  demo academies (voice falls back to the free device voice) and a **monthly AI allowance** per academy.
- **Firestore rules** (32 rules tests): one academy never sees another; parents see only their own children; a student
  reads only their own memory, lessons, reports, skills and streaks, and only their own class's group class.
- **Invitations never replace an existing member**: an owner (or any member) opening an invite for their own academy
  keeps their role, profile and claims; a spent link is refused; parent invitations link skills and streaks too;
  duplicate student or class names are reported instead of guessed (`npm run check:accounts`).
- **Safety filters (English and Korean)** remove personal details before any model sees them and block unsafe or
  self-harm messages (a blocked message is replaced by a placeholder before it is stored, in 1:1 and group classes,
  and is never re-sent in later history or notes). Filters are
  best-effort; teachers can review every lesson and flagged moment in the teacher's room.
- **The shared live demo is locked** (`demoLocked`, set by `npm run seed:live`): its name, teacher settings, people,
  class add/remove and student deletions are refused by the rules and the server, and a browser can't create, rewrite
  or delete its students, lessons, reports, invoices, schedules, trials or skill maps (only the tour's edits: teacher
  memory notes, unit content, a class's AI teacher and unit, teacher notes). Everything else (lessons, units, notes,
  front desk, reports, all through the server) works, and the whole demo academy (including group sessions and their nested turns) is
  rebuilt fresh every night at 2 a.m. US Pacific time by a scheduled function (`functions/src/demoReset.ts`), so one
  visitor's activity never carries over for long. A subtle notice in the demo asks visitors to use fictional
  information only. Only the demo academy (`sunshine`) is ever touched.
- Content filters and personal-detail redaction on everything students type; card details only ever on Stripe's page; no email or SMS from the app.

## Public repository and secrets

This repository is public. Its full history was scanned with gitleaks (76 commits, one finding: the Firebase web
API key in `.env.production`, which is public web config that every Firebase web app ships to the browser). No
model, voice or cloud keys were ever committed: they live in Secret Manager (live) and in git-ignored files
(`.env`, `functions/.secret.local`, `functions/.env.local`) locally. `.gitignore` also excludes emulator data, logs,
screenshots, `voice-samples/`, `dist/`, `functions/lib/` and `node_modules/`.

## Checks

```sh
npm run check:all      # everything below, from a fresh seed, one line per check (about 48 min)
npm test               # unit tests: reply parser, safety filters, pricing calculator, time zones/DST, invites, habits, board metrics, reports, voice
npm run test:rules     # Firestore security rules: one academy can never see another's data
npm run check:accounts # invitation protection, parent linking (incl. skills/streaks), concurrent acceptance (needs emulators)
```

`check:all` (36 steps) runs every phase's done check in a real browser (headless Chrome): login and walking, lessons with voice
timing and corrections, memory recall across lessons, front desk and billing, units (pasted list and textbook photo),
the teacher's room, sign-up from empty, the new-owner flow end to end, the safety suite, privacy export/delete, levels
and placement, progress, habits, look and sound, group class, the three teachers on a touch screen, pricing and usage,
wayfinding, the feature audit, an accounts/invitation check, a 200-row import and 260-student billing, and a device
check that lays out every main screen at phone, tablet and desktop sizes. Since Dec 19 also: lesson layout at 10 screen
sizes plus race, retry and hold-to-talk cases (`check:lesson-layout`, deterministic, no AI calls), entry paths and
hostile browsers (`check:entry`), mission credit (`check:missions`), Stripe checkout links (`check:entry`,
`check:business`), the new-owner flow (`check:owner-flow`) and the business screens (`check:business`).

**Latest full run (Dec 20, 2026, fresh seed, local emulators, real models): 36/36 steps passed in 49 min.**

| Step | Passed | Step | Passed | Step | Passed |
|---|---:|---|---:|---|---:|
| unit tests | 134 | rules tests | 32 | accounts | 40 |
| lesson | 18 | robustness | 15 | lesson layout | 103 |
| units | 13 | memory | 7 | office | 14 |
| teacher | 12 | setup | 14 | owner flow | 12 |
| entry paths | 27 | bulk | 3 | safety suite | 31 |
| abuse | 27 | privacy | 10 | levels | 10 |
| progress | 9 | habits | 14 | missions | 7 |
| look | 11 | group class | 17 | teachers | 12 |
| pricing | 7 | wayfinding | 9 | features | 36 |
| sell | 122 | release | 37 | devices | 45 |
| actions | 79 | business | 29 | | |

Headless Chrome has no microphone or voices, so the checks type, and hold-to-talk is tested with a stand-in
recogniser; voice needs a quick manual check with a real microphone.

The same checks can run against the live site (`npm run live:lesson`, `live:pricing`, `live:sell`, `live:devices`). The live
functions enforce App Check, and reCAPTCHA Enterprise refuses automated headless Chrome with a 403, so live headless runs need
a registered App Check debug token in the `APPCHECK_DEBUG_TOKEN` environment variable (we create one only for a run
and delete it right after; none is committed or left active). Without it, `HEADED=1` opens a normal Chrome window,
which gets a real token.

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
