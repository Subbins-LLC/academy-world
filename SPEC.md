# Academy World — build spec (Fireworks Buildathon, Startup track)

Owner: Subbins LLC · Build agent: Claude Code on Fireworks Nexus (Nexus Auto)
Build week: starts Mon Dec 14 evening, Nampa time (once Nexus is connected) · Due: Sun Dec 20, 8:59 PM Pacific (9:59 PM Sun Dec 20 in Nampa, Mountain time; Mon Dec 21 04:59 UTC) — official deadline checked Dec 18, 2026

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

## 4. Scope
- One campus, four rooms: courtyard, classroom, front office, owner's room.
- Stylized 3D, higher detail allowed (changed Dec 14 by Chris: no longer low-poly only). Use free CC0 models (for example Kenney or Quaternius packs) and/or custom models made for this project (for example in Blender, by hand or by script). Check each downloaded model's license and list it in CREDITS.md; downloads only from kenney.nl or quaternius.com, with each file's source page recorded. Custom models are listed in CREDITS.md as made for this project, with the tool used. If a model isn't working in the scene within 30 minutes, stop and ask Chris. Keep it fast on a normal laptop and an iPad. Animation: idle and walk for everyone, plus the teacher's talking animations (section 7b).
- Simple movement: click to move (or WASD), third-person follow camera, no physics beyond walls.
- AI characters: three AI teachers (Ms. Kim first, two more in Phase 16), one front desk, one billing clerk.
- Group class: up to 6 students sharing a classroom live (Phase 15).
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
- **Model:** a free CC0 character model (for example Kenney or Quaternius) or a custom model made for this project (for example in Blender), listed in CREDITS.md. Friendly and natural-looking, never scary. If it has no mouth shapes, add them (custom modeling is allowed) or move the jaw in time with the speech.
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
- `presence/{roomId}` for the group class
- Added in Phases 7 to 17: `classes/{id}` (level, teacher, current unit), `units/{id}` (target phrases, grammar point, practice prompts), `skills/{studentId}` (each grammar point or phrase: new, practising, mastered), `teacherNotes/{id}`, `missions/{id}`, `safetyLog/{id}`, `usage/{academyId_month}`
- Security rules: users see only their academy; parents see only their own children.

## 10. Demo data
Seed one academy ("Sunshine English Academy") with 20 made-up students, made-up parents, and two weeks of lesson history and memory, so the teacher has something to recall. From Phase 7: three classes at different levels with four weekly units each, and a made-up human teacher account. No real people's data.

## 11. Build phases
Build in this order. Each phase ends with a done check. **Don't start the next phase until its done check passes.** Before committing a phase, re-run every earlier done check: nothing that worked may break. At the end of each phase, show Chris the result, commit and stop. If a phase runs more than half a day late, stop and ask Chris what to cut. A feature that needs a new AI model waits for Chris to pick it.

**Testing and bugs:** each done check is automated in a real browser, and all earlier checks re-run before every commit. Chris tests the judge path in section 13 for about 15 minutes each day and writes bugs in BUGS.md; open bugs are fixed before the next phase starts. **Feature freeze: Fri Dec 18 at 6 PM Nampa time.** After it, only bug fixes, the video and submitting; any unfinished phase is hidden, not shipped half-working.

**Done (Mon Dec 14):** the first plan's Phases 1 to 5: foundation, the teacher talks, the teacher remembers, office and owner, performance pass. Still open: deploy, seeding the real project, and Chris's own voice check in Chrome.

**Phase 6: Go live early (Tue morning)**
- Deploy to Firebase Hosting once Chris approves the Blaze plan, seed the real project, and redeploy at the end of each later phase (ask Chris each time). If Chris doesn't approve billing yet, keep building on the emulators.
- *Done check:* section 13 passes on the live link, and Chris has had a voice lesson in Chrome.

**Phase 7: This week's unit (Tue)**
- Each class has a weekly unit: target phrases, a grammar point and practice prompts. The owner or teacher picks the current unit.
- Paste a textbook page or word list and the AI drafts a unit; the teacher edits it before publishing.
- Ms. Kim's lesson mixes the class's unit with the student's own weak spots. Parent reports mention the unit.
- *Done check:* two students in the same class practise the same unit, each with their own mistakes mixed in; a pasted word list becomes a usable unit in under 30 seconds.

**Phase 8: The human teacher (Tue)**
- A teacher's room (in the 3D campus and as a page): class list, each student's AI lessons, transcripts, Ms. Kim's notes, practice minutes and flagged moments.
- The teacher leaves a note for Ms. Kim ("focus on past tense with Jiwoo") and the next lesson follows it. The teacher can correct Ms. Kim's notes.
- *Done check:* a teacher note shows up in the next lesson's greeting and practice.

**Phase 9: Academy setup and accounts (Wed)**
- A new academy can sign up from empty. The owner adds classes, teachers, students and parents (form and CSV import) and gets an invite link per person to copy (no email sent).
- Academy settings: name, colors, lesson length, and the AI teacher's name, look and voice.
- *Done check:* from an empty academy to a student taking a lesson in under 5 minutes without demo data; rules tests prove one academy can't see another's data.

**Phase 10: Trust and safety (Wed)**
- A safety test suite of off-topic, unsafe and personal-detail prompts, all handled well. An owner-visible safety log. Per-student data export and delete. A privacy page. AI labels everywhere. A monthly AI-usage cap per academy.
- *Done check:* the safety suite passes 100%; deleting a student removes their memory, lessons and reports.

**Phase 11: Levels and lesson types (Wed)**
- Levels from Pre-A1 to B2 set vocabulary, sentence length and speaking speed. A short placement chat on the first visit sets the level. Ms. Kim adjusts difficulty live.
- Lesson types: free conversation, role-play scenes (ordering at a café, a doctor visit, a school club interview), picture description (a CC0 picture on the board) and story retell.
- *Done check:* a Pre-A1 and a B1 demo student get clearly different lessons on the same unit; placement gives sensible levels to three scripted students.

**Phase 12: Progress you can see (Thu)**
- A skill map per student: each grammar point and phrase moves from new to practising to mastered, based on lesson evidence. Progress charts on the parent view, the owner's board and the teacher's room. A printable monthly certificate in English and Korean.
- *Done check:* after three lessons with improving accuracy on one grammar point, it moves to mastered and the parent chart shows it.

**Phase 13: Practice habits (Thu)**
- Daily 5-minute missions built from each student's weak points, streaks, badges, and cosmetic items for the avatar on campus. A class board of practice minutes that the academy can turn off. An optional daily practice limit in academy settings, off by default.
- *Done check:* finishing a mission updates the streak, badge and parent view the same day.

**Phase 14: Look and feel (Thu)**
- Lighting: soft shadows, warm light, a sky, and light post-processing that stays fast on a laptop and an iPad.
- Small reactions: a sparkle when Ms. Kim praises a sentence, a bounce on the avatar, doors that open, a celebration on the scorecard.
- Sound: footsteps, a classroom bell, a chime for a correct answer, soft room sounds; one mute button. Free CC0 sounds only, listed in CREDITS.md.
- Smooth camera moves into and out of the lesson.
- *Done check:* the whole judge path (section 13) has sound and reactions and still runs smoothly in a normal laptop browser.

**Phase 15: Group class (Thu)**
- Up to 6 students share the classroom live. Ms. Kim runs turn-taking, pair practice and a group score; memory stays per student.
- *Done check:* three browser sessions take one group lesson, and each student's memory is updated with their own turns.

**Phase 16: More teachers and tablets (Fri)**
- Two more AI teachers, each with their own name, look, voice and style: one for young kids (phonics, slow and playful) and one for teens (debate and opinions). Each class picks its teacher.
- Touch controls, so the campus and lessons work in an iPad or phone browser.
- *Done check:* a full lesson works on an iPad-sized touch screen; each teacher keeps the same name, look and voice every lesson.

**Phase 17: Ready to sell (Fri)**
- Landing page in English and Korean, pricing page (per student per month), usage metering per academy (lesson minutes and an AI cost estimate) on the owner's board.
- *Done check:* the owner's board shows this month's lesson minutes and cost estimate, matching the lessons actually run.

**Phase 18: Demo video and submit (Sat to Sun)**
- Sat: record clips and edit the demo video (section 12). Sun: buffer, final fixes, final deploy; submit before 8:59 PM Pacific (9:59 PM Nampa).

**Stretch, only if Phases 6 to 17 are done:** pronunciation feedback (needs a speech model Chris picks), textbook photo import (needs a vision model Chris picks), weekly lesson-plan suggestions for the human teacher.

**If time runs short, cut in this order:** 1. Phase 16, 2. Phase 15, 3. Phase 13, 4. Phase 17 except the pricing page, 5. Phase 12 charts (keep the skill map). Never cut Phases 6 to 11.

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
- An academy owner can sign up from empty, set up a class and its weekly unit, and have a student take a lesson the same day.
- Deployed to Firebase Hosting; runs smoothly on a normal laptop browser and an iPad.
