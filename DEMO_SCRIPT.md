# Demo video: cue sheet (about 4 minutes, hard stop at 5)

Live: https://academy.subbins.com · Chrome, 1440×900 (or 1280×720), sound on, real microphone.
Official rules (checked Dec 19): your own voice (no AI voiceover), real input on screen, the four parts **in this
order**, and the exact phrase "My favorite feature about Fireworks Nexus is…". Aim for 4:00; recording stops at 5:00.

Before recording: open the site once (warms the demo), mute notifications, sign out of everything.
If a reply is slow, keep talking; if Ms. Kim's voice switches to the backup voice for one sentence, retake.
Glance at the **bold** cue, say it in your own words. Times are targets, not rules.

---

## 1. The problem — 0:00–0:30

**Screen:** landing page (hero), slow scroll to the comparison table.

- **Academies can't give every kid a speaking coach.**
- **In a 50-minute class of ten, a child speaks about a minute and a half.**
  (point at the table: teacher talk 65–75% of class time, source under the table)
- **And owners drown in parent messages: teachers spend about 1.8 hours a week on parents (OECD TALIS 2024).**
- **Academy World: an AI teacher who remembers every student, and AI staff for the front office.**
- **Why 3D? Kids want to show up. Owners watch their AI staff work, not a black box.**

---

## 2. How I built it — 0:30–1:15

**Screen:** `/built` page → scroll `BUILD_LOG.md` on GitHub → a terminal clip of Claude Code running a check.

- **Fireworks Nexus, Claude Code as the coding agent, model option: Nexus Auto.**
- **One week, written spec, 17 phases. Every line new this week.**
- **A phase only counts when an automated check drives the real app in a real browser.**
- **Example: Fireworks had an outage mid-test — it added a fallback and proved lessons still work.**
- **Inside the app: DeepSeek V4.1 Flash on Fireworks — the teacher answers in about a second.**
- (optional) **Today's hardening pass: 37-minute full sweep, 28 checks.**

---

## 3. The product, with real input — 1:15–3:30

**3a. Student: the teacher remembers — 1:15–2:05**

**Screen:** landing → **Try the live demo** → courtyard → **Where to go → Talk to Ms. Kim → Take me there** →
**Talk to Ms. Kim → This week's unit**.

- **She greets Mina by name and remembers last lesson.**
- Hold **Space**, say for real: *"Last weekend I go to the park with my brother."* Let go.
- **Correction on the board, the reason, the score, the reply speed.**
- Say one more sentence; let her praise it.
- **"What Ms. Kim remembers" — that's what she'll bring up next time.**

**3b. Parent: the front desk — 2:05–2:30**

**Screen:** Sign out → **Parent** → **Take me there** (front desk). Type: *"Can my son try a class on Friday?"*

- **Sunny, the AI front desk, books the trial — at 11 PM too.**
- **The job flies to Ben in billing.**
- (flash the parent view) **This week's report, English and Korean.**

**3c. Owner: the business — 2:30–3:15 (includes the 20-second business segment)**

**Screen:** Sign out → **Academy Owner** → **Owner's board**.

- **Who pays: the academy. $20 a student a month — ₩25,000 in Korea.**
- **30-day free pilot, no credit card.**
- (point at **Pilot results**) **Real numbers from the pilot: students who practised, lessons, reports, trials.**
- **Estimates are labelled, with their sources — and the monthly price is right next to them.**
- (point at **Plan & billing**) **Days left, students times price, nothing due today, auto-charging off.**
- Point at **Subscribe with card via Stripe**: a real academy pays on Stripe's hosted checkout (student count as the quantity; the shared demo shows a note instead of a live checkout). Or click **Request paid activation** → **"Request received"**. Either way Subbins switches the academy to paid by hand.
- Click **Write this week's parent reports** → **Twenty reports, two languages, in seconds.**

**3d. Starting a pilot — 3:15–3:30**

**Screen:** landing → **Start a free pilot** (show the form) → or the launch checklist / Weekly units panel.

- **An owner signs up, pastes their students as CSV, shares invite links.**
- **Empty academy to a student's first lesson: 48 seconds in our automated check.**

---

## 4. My favorite Nexus feature — 3:30–3:55

- **"My favorite feature about Fireworks Nexus is ____________."**
- **"For example, in this build ____________."**

(Ideas, in your own words: Nexus Auto never needed a model switch across 17 phases; or the agent proving every
phase in a real browser and catching its own mistakes — e.g. it rejected a faster reply format that praised wrong
sentences.)

---

## Close — 3:55–4:05

- **"Academy World: every student gets a speaking teacher who remembers them."**
- **"Free 30-day pilot at academy.subbins.com."**

---

## Backup clips to record once (so editing never blocks)

- A full lesson with a real microphone (3a), 50 s.
- The front desk booking a trial (3b), 25 s.
- The owner's board: Pilot results, Plan & billing, Request paid activation, writing 20 reports (3c), 45 s.
- The `/built` page and a terminal check run (2), 20 s.

## Submit checklist

- [ ] Four parts, in order; the exact phrase "My favorite feature about Fireworks Nexus is…" said by you.
- [ ] Real input on screen (your voice in the lesson, a typed question at the front desk).
- [ ] Under 5:00 (aim for about 4:00).
- [ ] No real student, parent or teacher data on screen (the demo academy is made up).
- [ ] Submit before 8:59 PM Pacific on Sunday, December 20 (9:59 PM Nampa; 04:59 UTC Monday).

## Ready-to-read narration (about 3:50, in your own voice)

Read each line in your own words; the times are targets, not rules. Screen order: Part 1 over the landing page
(`academy.subbins.com`), Part 2 over `/built` and `BUILD_LOG.md`, Part 3 over your own screen capture (or the clips in
`screenshots/video-clips/`: lesson 63 s, office 22 s, owner 23 s), Part 4 straight to camera.

**1. The problem (0:00–0:30)** — landing page
> English academies can't give every student enough speaking time. In a 50-minute class of ten kids, each one talks
> for about a minute and a half. And owners spend almost two hours a week on parent messages and reports. That's the
> problem I built Academy World for.

**2. How I built it (0:30–1:15)** — `/built`, then `BUILD_LOG.md`
> I built it with Claude Code on Fireworks Nexus Auto. Nexus wrote the code, ran the tests, and read the live logs
> when something broke. For example, lessons were freezing, and Nexus traced it to the cloud function running out of
> memory, not to the AI model. The whole app went from an empty folder to live in one week, and you can read every
> step and every mistake in BUILD_LOG.md.

**3. Working demo (1:15–3:30)** — screen capture with your own voice
> This is a real student walking into the 3D campus. Ms. Kim is an AI teacher. She remembers what the student got
> wrong last time. [Hold Talk and say: "Last weekend I go to the park with my brother."] She hears it, and corrects it
> to "went", and explains why.
> Now a parent. At the front desk, Sunny answers questions and books a trial class. Ben, the billing clerk, drafts
> the invoice in test mode.
> And the owner's board. Every parent report in English and Korean, twenty of them, in one click. Pilot results next
> to the price: twenty dollars or twenty-five thousand won per student a month, with a 30-day free pilot. The owner
> subscribes on Stripe's checkout, or requests activation.

**4. My favorite feature (3:30–3:50)** — to camera
> My favorite feature about Fireworks Nexus is … [your own words and one example].

**Closing (3:50–3:55)**
> It's live today at academy dot subbins dot com. Try the demo with one click.
