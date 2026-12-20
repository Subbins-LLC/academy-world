# Submission sheet — Fireworks Ultra-fast Buildathon (Startup track)

Copy-paste text for the submission form. Keep the links and the video in step with the repo.

## Links

- **Live app (one click, no sign-up):** https://academy.subbins.com
- **How it was built (with phase times and the catches):** https://academy.subbins.com/built
- **Pricing (with a does-it-pay calculator):** https://academy.subbins.com/pricing
- **Repository:** https://github.com/Subbins-LLC/academy-world (make sure the latest commit is pushed)
- **Demo video:** uploaded directly in the online submission dashboard (not linked here). Official guidance: aim for 4 minutes; recording stops at 5. Raw clips of the final app: `scripts/record-demo.ts` with `REC_OUT`.

## Title

**Academy World — an English academy run by AI staff, in a 3D campus you can walk through**

## One-line pitch

Every student gets a speaking teacher who remembers them; owners watch their AI staff work instead of trusting a
black box.

## Short description (about 100 words)

English academies can't give every student a speaking coach, and owners drown in parent messages and reports.
Academy World adds an AI teacher who greets each student by name, recalls last week's mistake and runs a 2–3 minute
voice lesson in a 3D campus kids walk into; an AI front desk that answers parents and books trials; AI billing
drafts; and weekly parent reports in English and Korean — all on one live owner's board. Students, parents,
teachers and owners each get their own screen and their own guide to how to use it. $20 (₩25,000) per student a
month.

## Project description (180 characters or fewer)

AI speaking teachers who remember every student, an AI front desk and weekly parent reports for English academies, in a 3D campus you can walk through.

(151 characters.)

## What a judge can do in two minutes

1. **Try the live demo** (orange button on the first screen; the demo student walks toward Ms. Kim automatically, or
   press **Take me there** in "Where to go") → **Talk to Ms. Kim → This week's unit**. Hold Space (or type) and say:
   "Last weekend I go to the park with my brother." Watch the original sentence, the improved sentence and the reason
   appear, plus the points chip and reply-speed chip.
2. Sign out → **Parent** → your child's page opens: last 30 days, the weekly report (English / 한국어), and **Front
   desk** to ask Sunny for a trial class.
3. Sign out → **Academy Owner** → the board opens: **Pilot results** (what the pilot did, from real records, with
   sourced estimates next to the monthly price) and **Plan & billing** (30-day free pilot, days left, students ×
   ₩25,000, nothing due, automatic charging off, **Request paid activation**). Then today's classes, students slipping,
   trials booked. Press **Write this week's parent reports** (20 reports in English and Korean in seconds), or **Ask
   Ben to draft next month's tuition invoices** (test mode).
4. Sign out → **Teacher** → pick a class and a student: every AI lesson with transcript and corrections, flagged
   moments, and a **Note for Ms. Kim** she follows next lesson.
5. Back on the landing: **Start a free pilot** creates a real, empty academy with a launch checklist — add a class,
   snap a textbook page, share a student's link, and that student can take a lesson the same day.

## How this maps to the Startup rubric

| Criterion (weight) | Where to look | Evidence |
|---|---|---|
| **Business value (30%)**: a clear user, a valuable problem, a reason to adopt | "How Academy World makes money", "What an academy gains", adoption barriers in the README | Buyer: English academy owners (Korea + US). Problem: each student speaks ~1.5 min in a 50-min class of 10 (sourced estimate); teachers spend ~1.8 h/week on parents (OECD TALIS 2024). Benefit: 5 one-on-one answers per AI lesson, 15 a week at 3 lessons; 20 bilingual parent reports in one click (4–7 s measured); trials booked by the AI front desk. $20 / ₩25,000 per student a month; modelled 68–90% gross margin with stated assumptions; break-even calculator on `/pricing`. Barriers (consent, teacher trust, devices, setup, price, KakaoTalk, billing) with what lowers each, and what is still open. |
| **Market readiness (25%)**: deployable to real customers within existing workflows, robust enough | "Ready for pilots" below | Live and self-serve today: sign-up → launch checklist → CSV paste from their academy software → invite links/QR → first lesson (48 s in the automated check). Proven on the live site on Dec 19–20 (`scripts/live-pilot-check.ts`): a fresh academy signed up, invited a student and a parent who joined from new browsers, then closed and deleted itself. Reports copy straight into KakaoTalk; the human teacher stays in charge in the teacher's room; manual paid activation today, Stripe next. |
| **Technical execution (20%)**: works end to end, careful engineering, aware of failure cases | `/built`, README "Architecture" and "Checks", BUGS.md | 36-step automated sweep (last full run 36/36 on Dec 20): 134 unit, 32 security-rules, 40 account, 103 lesson-layout checks, 12 owner-flow checks, a 31-prompt safety suite. Failure handling: provider fallback (Fireworks → OpenScale), voice circuit breaker (ElevenLabs → Chirp → browser voice), bounded reply waits, idempotent saves, App Check + rate limits + per-academy AI allowance, adaptive graphics for slow GPUs. Every known limit is listed in "Honest limits". |
| **Presentation (20%)**: clear explanation and convincing demo, as yourself | The demo video (uploaded in the dashboard) | Human-narrated, about 4 minutes, following DEMO_SCRIPT.md: problem → how it was built with Nexus → a real spoken sentence corrected live → front desk trial → owner's board, pilot results and activation → 20 reports. |
| **Documentation (5%)**: a judge can set it up and reproduce | README | Run locally with emulators (no keys needed for the campus and all roles), run it on your own Firebase project (every provider and secret listed), model ids in `functions/.env`, every check command with the latest results table. |

## Built with Fireworks Nexus

- **Coding agent:** Claude Code running on Fireworks Nexus (Nexus Auto), working phase by phase from a written spec
  (SPEC.md). Every phase finished only when an automated check drove the real app in a real browser and passed.
  Registered model option: Nexus Auto (open + closed weights).
- **All 17 phases of the spec: 9 hours 29 minutes** from first line to last done check (Dec 14 19:13 → Dec 15 04:42
  Mountain time). BUILD_LOG.md in the repo has each work block and timing.
- **Product AI:** the AI teachers run on **DeepSeek V4.1 Flash on Fireworks**, streamed sentence by sentence, with
  the same model on OpenScale as an automatic fallback if Fireworks is down (it happened once during the build and
  the lesson kept working). Front desk, memory notes and reports use the same model family on OpenScale.
- **Voice:** ElevenLabs eleven_v4 (Ms. Kim, Ms. Luna, Mr. Max), streamed; Chirp 3 HD is the automatic fallback.
- **Checks (Dec 20):** 36-step full sweep (`scripts/check-all.sh`, about 49 min; last full run 36/36), 134 unit tests, 32 Firestore rules tests, a 31-prompt safety suite, a 40-check account/invitation check, a 12-check new-owner flow check,
  and browser checks across Chrome, Safari's engine (WebKit) and Firefox at phone, tablet and desktop sizes.
  (WebKit) and Firefox at phone, tablet and desktop sizes.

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
- *What the AI staff handle (measured):* Sunny, the AI front desk, answers parents' questions, books trial classes (free when the academy's trial policy says so) and
  moves or cancels classes at any hour (the office check books a trial and shows it on the owner's board in about
  3.6 s). One click writes **weekly reports for 20 students in English and Korean in 4.4 s** (Dec 14) and **7.1 s**
  (Dec 19), in our automated checks against the real models.
- We do not claim a number of hours saved: that depends on how much of a teacher's parent time an academy hands over.

**3. Time to start (measured):** from an empty academy to a student's first lesson in **48 s** in the automated
Phase 9 check (Dec 19; 49 s on Dec 14). That is a scripted browser; a person typing takes longer, and the target was
under 5 minutes.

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

## Numbers a judge may ask about

- First spoken word from Ms. Kim: **typically 1–2 s** (measured 0.9–2.0 s in lesson checks; varies with the network).
- 20 parent reports, English and Korean: **4.4 s (Dec 14) and 7.1 s (Dec 19)** in one click, in our automated checks.
- Levels: **Starter → Advanced** (Pre-A1 to B2), set by a short placement chat.
- Safety: **31 of 31** scripted prompts handled well (off-topic, unsafe, personal details).
- Unit economics (modelled): **72–90% gross margin in the US ($20), 68–88% in Korea (₩25,000)**; 72% / 67% for a
  student at the fair-use cap; voice is ~95% of the AI cost; break-even at 3–24 paying students. Unconfirmed: the
  ElevenLabs rate for eleven_v4, Korean VAT treatment, card fees. Full model in `docs/UNIT_ECONOMICS.md`.

## Honest limits (pilot)

- Payments: an owner subscribes on Stripe's hosted checkout (Academy World never sees card details); switching the
  academy to paid is still a manual step by Subbins (automatic activation from Stripe is next). Tuition invoices to
  parents are drafted in test mode, and the app sends nothing by email or SMS.
- Invited parents, students and teachers join by link without a password; on a new device the owner makes a **New
  link** (Setup → People), which rejoins the same person with their history and signs the old device out.
- The shared demo academy is view-only for its people, classes and name, and is rebuilt fresh every night at 2 a.m. US Pacific
  time, so every visitor sees a clean demo. Please enter fictional information only.
- All people in the demo (Sunshine English Academy, Mina Park, Director Han…) are made up.
- Safety filters (English and Korean) are best-effort, not complete detection; teachers can review every lesson and flagged moment in the teacher's room.
- The real ElevenLabs rate for eleven_v4 still needs confirming on the actual plan (see docs/UNIT_ECONOMICS.md).
- Every AI character is labelled as AI; there is no real student, parent or teacher data.
- Privacy and terms are written in plain language and cover children's data (guardian consent, parental rights, no sale/ads/training, retention); they are not legal advice and should be reviewed by a lawyer before the first paying academy.
- Voice input is tested automatically with a stand-in recogniser (full sentence kept, pauses, Android duplicates,
  "didn't catch that"); a real microphone is a manual check. Typing always works, on every browser.
- Graphics adapt to the device: slow or software-rendered GPUs step down to lighter effects automatically.

## Final submission checklist

- [ ] Official pages re-checked (Dec 18 and Dec 19, 2026): Startup track rubric — business value 30%, market readiness 25%,
      technical execution 20%, presentation and demonstration 20%, documentation 5%.
- [ ] Deadline: **Sunday, December 20 at 8:59 PM Pacific** (9:59 PM in Nampa, Mountain time; Monday 04:59 UTC).
- [ ] Project description of 180 characters or fewer (above, 151).
- [ ] Public GitHub repository link and live demo link (make sure the latest commit is pushed).
- [ ] Demo video: real human narration (no AI voiceover), all four sections in order, real input shown, exact phrase
      "My favorite feature about Fireworks Nexus is…" spoken by you, closing line and live link.
- [ ] **Your own** Nexus screenshots with your **Nexus Account ID visible** and API keys, email addresses and billing
      details hidden: Analytics → Usage (build-week dates, total tokens, model names) and Savings (last 7 days of
      savings and spend).
- [ ] Nexus Account ID entered, plus a note on how Nexus was used for one specific task.
- [ ] Social profiles: LinkedIn, X (Twitter), Discord (mark any you don't have).
- [ ] Teammates and coding agent confirmed; track = Startup, same model category as recorded in the application.
- [ ] Explain how you used Nexus and confirm "I'm ready to submit" (every builder on the team confirms the same
      track and model category first).
- [ ] No real student, parent or teacher data on screen (the demo academy is made up).
- [ ] Submission made before the deadline from the dashboard.

## Demo video checklist (see DEMO_SCRIPT.md for the cue sheet)

Official length: aim for 4 minutes, recording stops at 5.

- [ ] 1. Problem (0:00–0:30) — speaking time in class (sourced), parent workload (TALIS 2024), why 3D.
- [ ] 2. How it was built (0:30–1:15) — Fireworks Nexus + Claude Code + Nexus Auto, `/built`, `BUILD_LOG.md`, an agent clip.
- [ ] 3. Working demo with real input (1:15–3:30) — a real spoken sentence to Ms. Kim; the front desk booking a trial;
      the 20-second business segment (who pays, $20 / ₩25,000, 30-day free pilot, Pilot results and Plan & billing,
      Request paid activation); 20 reports written.
- [ ] 4. "My favorite feature about Fireworks Nexus is…" (3:30–3:55) — exact phrase, Chris's own words and example.
- [ ] Closing line and the live link.
