# Demo video: shot list and narration (about 2 minutes)

Live site: https://academy-world-subbins.web.app · Record at 1440×900 (or 1280×720) with sound on, in Chrome.
Requirements (official, checked Dec 18, 2026): a real human speaker narrating (no AI voiceover), real input in the
demo, the four parts below, and the exact phrase "My favorite feature about Fireworks Nexus is…".
Before recording: open the site once (so the demo academy is warm), mute notifications, and use a real microphone
for the live input in beat 3. If Fireworks is having a slow day the lesson still works (automatic fallback), just
allow a second more on the first reply. If ElevenLabs is slow on one sentence, that sentence plays in the backup
voice and the next sentence is Ms. Kim's voice again; record the take again if it happens.

Each beat below maps to the submission's four parts.

---

## 1. The problem (15 s)

**On screen:** the landing page, then the 3D campus fly-over.

**Say (approx.):**
"English academies can't give every student a speaking coach, and owners drown in parent messages and reports.
Academy World is an academy run by AI staff who remember every student, and you can walk through it.
Why 3D? Kids show up to practise in a world they want to visit, and owners watch their AI staff work instead of
trusting a black box."

---

## 2. Your walkthrough (20 s)

**On screen:** the "How it was built" page (`/built`), then a slow scroll through `BUILD_LOG.md` in the repo, then
a clip of Claude Code on Nexus working (a check running in the terminal is a good clip).

**Say:**
"My setup: Fireworks Nexus, with Claude Code as the coding agent, on the Nexus Auto model option.
I built this in one week, phase by phase from a written spec, and every line is new this week.
Seventeen phases, each one finished only when an automated check drove the real app in a real browser and passed.
Nexus caught its own mistakes: it measured a faster reply format that praised wrong sentences and rejected it, and
when Fireworks had an outage mid-test it added a fallback and proved the lesson still works."

Optional extra line about the product's own AI (separate from the build setup): "Inside the app, the AI teachers run
on DeepSeek V4.1 Flash on Fireworks, so a student hears the teacher's first word about a second after speaking."

---

## 3. A working demo with real input (75 s)

**3a. The star: the teacher with memory (40 s)**
1. Landing → **Try a lesson now** (the orange button on the first screen; it enters as Demo Student) → the fly-over lands you in the courtyard. (The "Demo Student" card in the "Walk in as anyone" section does the same.)
2. **Where to go → Talk to Ms. Kim → Take me there.** Your avatar walks into the classroom; the camera moves in.
3. Click **Talk to Ms. Kim** → **This week's unit**.
4. She greets Mina by name and recalls last lesson. Hold **Space** and say, as a student would:
   *"Last weekend I go to the park with my brother."* Let go.
5. Point out: the correction on the board, the running score, the reply speed chip, the "What Ms. Kim remembers" card, and the **Say it slower** button.
6. Say one more sentence and let her praise it. (Optional: click **Say it slower** to hear her repeat it more slowly.)

**3b. The office (20 s)**
7. Sign out → **Parent** (in the hero under "Or walk in as", or the Parent card) → **Take me there** (front desk).
8. Type: *"Can my son try a class on Friday?"* She books a free trial and hands billing a job; the paper flies to Ben.

**3c. The owner (15 s)**
9. Sign out → **Academy Owner**. The owner's room wall shows today's numbers and what the AI staff just did.
10. **Open the owner's board** → **Write this week's parent reports**. "Twenty reports, English and Korean, in seconds."
    The **AI speed** card shows each AI role's answer time and the provider that served it; **Measure now** times a fresh call to the teacher model (DeepSeek V4.1 Flash on Fireworks, under a second). The usage card shows this month's lesson minutes and AI cost estimate.

**3d. Setup, if time allows (10 s)**
11. Landing → **Start your free pilot** → the launch checklist; or show the **Weekly units** panel:
    snap a textbook page → a drafted unit in about five seconds.

---

## 4. Your favorite Fireworks Nexus feature (20 s)

**Say:**
"My favorite feature about Fireworks Nexus is **[FILL IN — Chris]**. For example, in this build …"

Two options with a real example from the build, if you want a suggestion:

- **Nexus Auto.** "I never had to pick or switch the agent's model: Nexus Auto handled it while Claude Code built
  seventeen phases. For example, … [Chris: a moment from the week where it just kept going]."
- **Working with the coding agent end to end.** "Nexus ran the whole build: it wrote every phase, drove the real app
  in a browser to prove each one, and when Fireworks had an outage during a test it noticed, added a fallback, and
  kept going. In a week it shipped a live product a customer could sign up for today."

---

## Closing line (5 s)

"Academy World: every student gets a speaking teacher who remembers them. Start your free pilot at
academy-world-subbins.web.app."

---

## One connected story (student → parent → owner)

The three demo beats are one family and one academy, so the video reads as a single story:
1. **Mina (student)** walks in, Ms. Kim recalls her last lesson and corrects "Last weekend I go to the park with my
   brother." → the fixed sentence lands in Mina's lesson and memory.
2. **Mina's parent** opens the same academy, sees that corrected sentence in the parent view, and asks Sunny at the
   front desk for a trial class for her brother → Sunny books it and hands billing a job.
3. **The owner** opens the board: the lesson, the trial and the hand-off are already there; one click writes this
   week's reports for every family in English and Korean, including the sentence Mina fixed.

## Project description (180 characters or fewer)

"AI speaking teachers who remember every student, an AI front desk and weekly parent reports for English academies, in a 3D campus you can walk through."

(Count: 151 characters.)

## Backup clips to record once (so editing never blocks)

- A full lesson with a real microphone (beat 3a), 60 s.
- The front desk booking a trial (3b), 20 s.
- The owner's board writing 20 reports (3c), 15 s.
- The `/built` page (beat 2), 15 s.

## Submit checklist

- [ ] Project is the live link, deployed from the repo (Firebase project `academy-world-subbins`).
- [ ] Video has all four parts, in order, with the exact phrase "My favorite feature about Fireworks Nexus is…".
- [ ] Demo shows a real input (your voice or typed sentence), not a scripted animation.
- [ ] No real student, parent or teacher data anywhere on screen (the demo academy is made up).
- [ ] Submit before 8:59 PM Pacific on Sunday, December 20 (9:59 PM in Nampa, Mountain time; 04:59 UTC Monday).
