# Submission sheet — Fireworks Ultra-fast Buildathon (Startup track)

Copy-paste text for the submission form. Keep the links and the video in step with the repo.

## Links

- **Live app (one click, no sign-up):** https://academy-world-subbins.web.app
- **How it was built (with phase times and the catches):** https://academy-world-subbins.web.app/built
- **Pricing (with a does-it-pay calculator):** https://academy-world-subbins.web.app/pricing
- **Repository:** https://github.com/Subbins-LLC/academy-world (make sure the latest commit is pushed)
- **Demo video:** [link to the 2-minute video]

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

## What a judge can do in two minutes

1. **Try a lesson now** (orange button on the first screen) → **Where to go → Talk to Ms. Kim → Take me there** →
   **Talk to Ms. Kim → This week's unit**. Hold Space (or type) and say: "Last weekend I go to the park with my
   brother." Watch the correction, the score and the reply-speed chip.
2. Sign out → **Parent** → your child's page opens: last 30 days, the weekly report (English / 한국어), and **Front
   desk** to ask Sunny for a trial class.
3. Sign out → **Academy Owner** → the board opens: today's classes, practice minutes, students slipping, trials
   booked. Press **Write this week's parent reports** (20 reports in ~15 s), or **Ask Ben to draft next month's
   invoices**.
4. Sign out → **Teacher** → pick a class and a student: every AI lesson with transcript and corrections, flagged
   moments, and a **Note for Ms. Kim** she follows next lesson.
5. Back on the landing: **Start a free pilot** creates a real, empty academy with a launch checklist — add a class,
   snap a textbook page, share a student's link, and that student can take a lesson the same day.

## Built with Fireworks Nexus

- **Coding agent:** Claude Code running on Fireworks Nexus (Nexus Auto), working phase by phase from a written spec
  (SPEC.md). Every phase finished only when an automated check drove the real app in a real browser and passed.
- **All 17 phases of the spec: 9 hours 29 minutes** from first line to last done check (Dec 14 19:13 → Dec 15 04:42
  Mountain time). BUILD_LOG.md in the repo has each work block and timing.
- **Product AI:** the AI teachers run on **DeepSeek V4.1 Flash on Fireworks**, streamed sentence by sentence, with
  the same model on OpenScale as an automatic fallback if Fireworks is down (it happened once during the build and
  the lesson kept working). Front desk, memory notes and reports use the same model family on OpenScale.
- **Voice:** ElevenLabs eleven_v4 (Ms. Kim, Ms. Luna, Mr. Max), streamed; Chirp 3 HD is the automatic fallback.
- **Checks:** 27-step sweep (`scripts/check-all.sh`), 82 unit tests, 28 Firestore rules tests, a 31-prompt safety
  suite, and browser checks across Chrome, Safari's engine (WebKit) and Firefox at phone, tablet and desktop sizes.

## Numbers a judge may ask about

- First spoken word from Ms. Kim: **under 2 s** (measured in the lesson check; 0.87–1.45 s on Fireworks).
- 20 parent reports, English and Korean: **~15 s** in one click.
- Levels: **Starter → Advanced** (Pre-A1 to B2), set by a short placement chat.
- Safety: **31 of 31** scripted prompts handled well (off-topic, unsafe, personal details).
- Unit economics: **72–90% gross margin** at $20 / ₩25,000; voice is ~95% of the AI cost; break-even at 3–24 paying
  students. Full model in `docs/UNIT_ECONOMICS.md`.

## Honest limits (pilot)

- No live payments: invoices are drafted in test mode and nothing is sent by email or SMS.
- The shared demo academy is view-only for its people, classes and name so every visitor sees the same demo.
- All people in the demo (Sunshine English Academy, Mina Park, Director Han…) are made up.
- Every AI character is labelled as AI; there is no real student, parent or teacher data.

## Demo video checklist (see DEMO_SCRIPT.md for the shot list)

- [ ] Problem (15 s) — say why 3D.
- [ ] Walkthrough of how it was built (20 s) — `/built`, `BUILD_LOG.md`, a clip of the agent at work.
- [ ] Working demo with real input (75 s) — a real spoken sentence to Ms. Kim; the front desk booking a trial; the
      owner writing 20 reports.
- [ ] "My favorite feature about Fireworks Nexus is…" (20 s) — exact phrase, Chris's own words.
- [ ] Closing line and the live link.
- [ ] Submitted before 12:59 AM Monday, Nampa time.
