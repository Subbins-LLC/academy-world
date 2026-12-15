# Academy World — build spec (Fireworks Buildathon, Startup track)

Owner: Subbins LLC · Build agent: Claude Code on Fireworks Nexus (Nexus Auto)
Build week: starts Mon Dec 14 evening, Nampa time (once Nexus is connected) · Due: 12:59 AM Mon Dec 21 Nampa time (11:59 PM Pacific Sun Dec 20)

## 1. What it is
Academy World is an online academy campus in low-poly 3D, in the browser. Students walk into a classroom, and an AI teacher who remembers them runs a short lesson by voice. Next door, AI office staff answer parents, handle trial-class sign-ups and billing, and write weekly reports. The owner watches it all from one board.

One-line pitch: "A whole academy run by AI staff who remember every student, and you can walk through it."

**The star is the AI teacher with memory.** Every other part supports that moment.

## 2. Who pays
- Academies and tutoring centers (English academies first, Korea and the US): monthly per student.
- Later: learners directly, for after-hours practice.

## 3. Why it wins the Startup track
- Customers could use it tomorrow: academies already pay for software, extra speaking practice and parent communication.
- Real system, not a feature: a 3D client, AI characters with memory, three user roles, data, and an owner dashboard.
- Speed shows on screen: voice replies with no lag, staff handing off work in seconds.
- Chris taught English at an academy, so the problems and the demo are real.

## 4. Scope that fits a week (cuts are deliberate)
- One campus, four rooms: courtyard, classroom, front office, owner's room.
- Low-poly only. Ready-made free models with a CC0 license (for example Kenney or Quaternius packs). Check each license and list it in CREDITS.md. Download only from kenney.nl or quaternius.com and record each file's source page. If a model isn't working in the scene within 30 minutes, stop and ask Chris to pick and download one. No custom modeling. Animation: idle and walk for everyone, plus the teacher's talking animations (section 7b).
- Simple movement: click to move (or WASD), third-person follow camera, no physics beyond walls.
- AI characters: one teacher, one front desk, one billing clerk. Two kinds of office staff only.
- Multiplayer is a stretch goal on Friday: up to 6 students sharing a classroom.
- Real SMS, real payments and real student data are all out for the buildathon.

## 5. Stack (suggested; the build agent may propose changes, ask Chris first)
- Vite + React + TypeScript, React Three Fiber + drei for the 3D scene, Tailwind for overlays.
- Firebase: Auth, Firestore, Cloud Functions, Storage, Hosting.
- Fireworks API (OpenAI-compatible) called only from Cloud Functions. Keys in Secret Manager; Chris sets them himself.
- Voice: browser speech recognition and speech synthesis as the default; a speech model is optional and Chris's choice.
- English and Korean UI strings from day one.

## 6. AI models — Chris's choice
The build agent runs on Nexus Auto. The app's own models are env vars, and the agent asks Chris before picking or changing any of them:
`TEACHER_MODEL`, `STAFF_MODEL`, `MEMORY_MODEL` (summarizing and updating student memory), `REPORT_MODEL`, and optional `STT_MODEL` and `TTS_MODEL`.

## 7. The AI teacher (the star)
- Walk up and press Talk (or hold Space). Letting go of Space sends right away; don't wait for silence. Next to Talk, a type-to-talk box and 2 to 3 one-click sample replies, so the lesson works without a microphone or on browsers with no voice input (such as Firefox).
- Speed: when the student walks into the classroom, quietly wake the teacher's server so the first reply isn't slow. Stream the teacher's reply so speech starts before the whole answer is ready. No always-on paid server instances.
- The teacher turns, greets the student by name and recalls something specific: "Last time you mixed up 'since' and 'for'. Let's fix that."
- A 2 to 3 minute lesson by voice: a warm-up question, practice on the student's weak point, live gentle corrections, one new phrase.
- A small board in the classroom shows the transcript, each correction and a running score.
- At the end: a scorecard, and the teacher writes back to memory what improved, what still needs work and the next goal.
- Memory per student: goals, level, recurring mistakes, interests, last three lesson summaries. Short and readable, so the owner and parents can see it.
- The teacher stays on lesson topics, has a content filter, and never asks for personal details.

## 7b. A teacher you can see (animated 3D, the centerpiece)
Approach: the teacher is an animated 3D character standing in the classroom, a little more detailed than the rest of the low-poly world but in the same style. When a lesson starts, the camera moves in to a close-up of the teacher, like a video call in the room. It all runs in the browser: no video or avatar service, no per-minute cost, no account to sign up for.
- **Close-up:** the teacher faces the student, with the transcript and corrections board beside them. The teacher answers within about a second or two.
- **Animation:** idle breathing, blinking, a mouth that moves with the teacher's speech, nods while the student talks, a smile when the student gets it right, and a few simple gestures (wave hello, point at the board). Use the model's own animations or simple ones made in code; no other custom animation work.
- **Model:** a free CC0 character model (for example Kenney or Quaternius), listed in CREDITS.md. If it has no mouth shapes, move the jaw or a simple mouth in time with the speech.
- Build the teacher against one small interface (`speak(text|audio)`, `setMood()`), so a better model or voice can plug in later.
- **Look and voice:** each teacher gets a name, a look and a voice that stay the same every lesson. Never base the look on a real person.
- **Always labeled as AI:** an "AI teacher" badge on the character and in the close-up, a one-line spoken intro on the first lesson ("I'm Ms. Kim, an AI teacher"), and the same label in parent reports and on the pricing page.
- Front desk and billing staff stay as smaller low-poly characters with speech bubbles and voice; no close-up for them.

## 8. Front office and owner
- **Front desk character:** a parent chat window (web, in place of SMS for the demo). It answers questions about classes, books a free trial class, and moves or cancels a class, writing to the schedule.
- **Billing clerk character:** drafts the month's invoices in test mode and flags unpaid ones. No live payments.
- **Hand-offs are visible:** when the front desk passes a job to billing, a small paper or speech-bubble animation goes between them, and the owner's board logs it.
- **Owner's room:** a board with today's classes, practice minutes, students slipping, new trial bookings, and "Write this week's parent reports" for everyone at once (English and Korean).
- **Parent view:** a simple web page with the weekly report and the child's progress.
- **One-click demo login:** the landing screen has "Demo, enter as:" buttons for Demo Student (with two weeks of history), Parent and Academy Owner, using seeded demo accounts. Judges never type an email or password.

## 9. Data (Firestore)
- `academies/{id}`, `users/{uid}` (role: owner | teacher-admin | student | parent)
- `students/{id}`: name, level, parentIds, classId
- `memory/{studentId}`: goals, mistakes[], interests[], lastLessons[], updatedAt
- `lessons/{id}`: studentId, turns[], corrections[], score, summary
- `schedule/{id}`, `trialBookings/{id}`, `invoices/{id}` (test mode), `staffLog/{id}` (who did what, for the owner's board)
- `reports/{studentId_week}`: en, ko, sentAt
- `presence/{roomId}` for the Friday multiplayer stretch
- Security rules: users see only their academy; parents see only their own children.

## 10. Demo data
Seed one academy ("Sunshine English Academy") with 20 made-up students, made-up parents, and two weeks of lesson history and memory, so the teacher has something to recall. No real people's data.

## 11. Build phases
Build in this order. Each phase ends with a done check. **Don't start the next phase until its done check passes.** At the end of each phase, show Chris the check result and commit. If a phase runs more than half a day late, stop and ask Chris what to cut. Phases 1 to 3 are the demo; protect them first.

**Phase 1: Foundation (Mon night)**
- Scaffold Vite + React + TypeScript + React Three Fiber + drei + Tailwind, with English and Korean UI strings.
- Firebase Auth with the four roles, Firestore data model and security rules (section 9).
- Seed script for the demo academy (section 10), made-up people only.
- Blockout campus with four rooms, a walking avatar (click to move or WASD) and a follow camera.
- Cloud Function stubs that call the Fireworks API, reading model names from env vars.
- One-click demo login buttons (section 8).
- Build in this order so a late night still leaves something working: 1. campus blockout with plain shapes (no model downloads yet), 2. seed data, 3. one working Fireworks call, 4. one-click demo login, 5. full role rules. If it gets late, the role rules can finish first thing Tuesday.
- *Done check:* the campus opens in the browser; you can walk into all four rooms both ways; the seed loads 20 students with memory; a parent account can't read another family's child.

**Phase 2: The teacher talks (Tue)**
- The teacher character (CC0 model) in a furnished classroom. Walk up, press Talk or hold Space.
- Voice in, the teacher's reply by voice, transcript board, gentle corrections, running score.
- Camera moves in to the close-up; mouth moves with speech, blinking, nods (section 7b).
- *Done check:* speak a sentence and the teacher answers by voice within about 2 seconds, with the transcript and a correction on the board.

**Phase 3: The teacher remembers (Wed, decides the demo)**
- Greeting recalls something specific from memory; the lesson targets the student's weak point; scorecard at the end; memory updated afterwards.
- Tune for speed.
- *Done check:* run two lessons in a row as one demo student; the second greeting brings up something from the first. Replies stay within about 2 seconds.

**Phase 4: Office and owner (Thu)**
- Front desk parent chat (questions, book a trial class, move or cancel a class).
- Billing clerk drafts test invoices and flags unpaid ones; visible hand-off animation; owner's board logs it.
- Owner's board: today's classes, practice minutes, students slipping, trial bookings, "Write this week's parent reports" in English and Korean. Parent view page.
- *Done check:* a parent books a trial in chat and it shows on the schedule and the owner's board within seconds; one click writes all 20 reports in both languages.

**Phase 5: Look, speed and launch (Fri)**
- Low-poly models and furniture for the other rooms, idle front desk and billing characters, all listed in CREDITS.md.
- Performance pass, judge login, deploy to Firebase Hosting (ask Chris first). Record demo clips.
- *Done check:* section 13 passes on the deployed link in a normal laptop browser.

**Phase 6: Demo video and submit (Sat to Sun)**
- Sat: edit the demo video (section 12). Sun: buffer and final fixes; submit before 12:59 AM Mon Nampa time.

**Stretch, only if Phases 1 to 5 are done:** multiplayer classroom (up to 6 students).

**If time runs short, cut in this order:** 1. multiplayer, 2. models and furniture outside the classroom, 3. parent view page, 4. billing clerk (the front desk still logs a hand-off). Never cut Phases 1 to 3.

Event dates (Nampa time): showcase and submissions open Fri Dec 18 at 10 AM. Daily Ultra-fast challenges (Dec 15 to 19) post at 10 AM; the public post is Chris's to make.

## 12. Demo video (about 2 minutes)
1. Problem (15 s): academies can't give every student a speaking coach, and owners drown in parent messages and reports. Answer "why 3D?" here: kids show up to practice in a world they can walk around, and owners watch their AI staff work instead of trusting a black box.
2. Walk in (60 s): the student walks across the campus into the classroom. The camera moves in, the animated AI teacher turns to the student, recalls last week's mistake and runs a fast voice lesson. Cut to the front office: a parent asks about a trial class, the front desk books it and hands billing a job. The owner's board fills in, and every parent report is written in seconds.
3. How it was built (20 s): Claude Code on Fireworks Nexus (Nexus Auto); show BUILD_LOG.md, the phase times and a clip of the agent at work.
4. Live demo with real input (20 s): speak a new sentence to the teacher live.
5. Closing line: "My favorite feature about Fireworks Nexus is…" (Chris fills this in).

## 13. Done means
- A judge can open the link, enter with one click as the demo student, walk to the teacher and have a lesson in which the teacher recalls past lessons.
- Front desk, billing and the owner's board work with the demo academy.
- Deployed to Firebase Hosting; runs smoothly on a normal laptop browser.
