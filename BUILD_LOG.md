# Build log: Academy World

Times are Nampa time (MST).

## Phase 1: Foundation
- Started: 2026-12-14 19:13 MST
- Done check passed: 2026-12-14 19:27 MST (14 minutes); first live Fireworks call after Chris picked the model

- 2026-12-14: Read CLAUDE.md and SPEC.md, started Phase 1. Nexus (Claude Code) checked the toolchain and planned the build order from SPEC section 11.
- 2026-12-14: Campus blockout (four rooms, walls with doorways, walking avatar, click-to-move with doorway routing, WASD, follow camera, EN/KO strings). Nexus wrote the movement as pure functions and a test that walks into every room and back before any rendering.
- 2026-12-14: Firebase on local emulators with a `demo-` project (no real project or billing), data model, security rules, and a seed of Sunshine English Academy: 20 made-up students, 18 parents, 76 lessons, memory for everyone. Nexus found the emulators needed Java 21 and pointed only this project at the JDK 24 already on the machine.
- 2026-12-14: Cloud Function stubs calling Fireworks (model names from env vars, key from Secret Manager), one-click demo login, rules tests (11 pass). Waiting on Chris for model choice + key to make the first live Fireworks call.
- 2026-12-14: Done check in headless Chrome: Nexus drove the real app (one-click login, click and WASD into all four rooms both ways, Korean toggle) and caught its own wrong test click target by checking the live camera math.
- 2026-12-14: First live Fireworks call through the Cloud Function (deepseek-v4p1-flash, Chris's pick): 0.5 to 0.9 s. Nexus spotted empty replies, traced them to hidden reasoning eating the token budget, and set reasoning_effort=none.

## Phase 2: The teacher talks
- Started: 2026-12-14 19:59 MST
- Done check passed: 2026-12-14 20:33 MST (3 of 3 runs: voice starts 0.77 to 1.38 s after the student's sentence, correction on the board)

- 2026-12-14: Downloaded Kenney Mini Characters and Furniture Kit (CC0, listed in CREDITS.md). Ms. Kim is a rigged Kenney character; Nexus added blinking, a talking mouth, nods, a wave and a point in code, reusing the head's own material and palette texel so the eyelids shade like the face.
- 2026-12-14: Streaming teacher Cloud Function: correction first, then speech one sentence at a time, then one-click sample replies (one with the student's typical mistake). Browser voice in and out, hold Space or Talk, type-to-talk, transcript board, running score, close-up camera, reply-speed chip.
- 2026-12-14: Nexus measured latency and tried a speech-first format (~200 ms faster) but caught it praising wrong sentences, so it kept correction-first and tightened the prompt: 9 of 9 test mistakes corrected.
- 2026-12-14: Nexus replaced drei Html labels with its own label layer after the browser check flagged React root warnings.

## Phase 3: The teacher remembers
- Started: 2026-12-14 20:33 MST
- Done check passed: 2026-12-14 20:37 MST (two lessons in a row: lesson 2 greeting recalled lesson 1's aquarium story; 4 replies avg 0.84 s, max 1.04 s)

- 2026-12-14: finishLesson Cloud Function: saves the lesson, the memory model writes short notes (summary with a specific detail, improved, needs work, next goal, updated mistakes and interests) in JSON mode, and updates memory in one transaction with a staff-log line for the owner's board. Scorecard shows "Ms. Kim's notes" as they are saved.
- 2026-12-14: Nexus wrote the done check as a browser script that uses a lesson topic absent from the seed (aquarium, shark, grandma), so a recall in lesson 2 can only come from lesson 1's memory.

## Phase 4: Office and owner
- Started: 2026-12-14 20:37 MST
- Done check passed: 2026-12-14 20:52 MST (parent booked a trial in chat; it appeared on the owner's live board and schedule within ~3 s including test pauses; one click wrote 20/20 reports in English and Korean in 4.4 s)

- 2026-12-14: Front desk Cloud Function (Sunny, AI): answers questions, books free trials, moves or cancels a child's class, only from real open slots the server lists; every action is validated server-side before writing. A trial booking hands billing a job: welcome pack + first-month invoice draft (test mode), all logged.
- 2026-12-14: Billing clerk (Ben, AI): next month's invoice drafts for all 20 students, unpaid flags, EN/KO reminder drafts (nothing is sent). Parent reports: 20 students in parallel, English + Korean, labelled as written by the AI teacher.
- 2026-12-14: Owner's board (live Firestore listeners), parent view, front-desk chat window, office characters with speech bubbles and a paper that flies from the front desk to billing on hand-off. Seed history now anchored to the day it runs, so "students slipping" stays meaningful during judging.
- 2026-12-14: Nexus wrote a two-browser done check (owner watching while the parent chats) and raised report concurrency after measuring 7.9 s -> 4.4 s.

## Phase 5: Look, speed and launch (partly; deploy waits for Chris)
- Started: 2026-12-14 20:52 MST
- 2026-12-14: Performance pass: the 3D world is lazy-loaded after login (landing page 238 KB gzipped instead of the whole 1.7 MB bundle), 3D code prefetched while the landing page shows, pixel ratio capped at 1.5. Office and owner's room furnished (Kenney CC0). README rewritten with a demo tour and every check.
- Not done yet, needs Chris: deploy to Firebase Hosting (Blaze plan for Cloud Functions), seeding the real project, recording demo clips, a manual mic/voice check in Chrome.

## Phase 6: Go live early
- Started: 2026-12-14 21:34 MST
- 2026-12-14: Created Firebase project academy-world-subbins, linked billing (Blaze) after Chris chose four projects to unlink (billing account was at its 15-project limit), enabled APIs.
- 2026-12-14: Ms. Kim fixes from Chris's first look: her head spun because nod offsets piled up on a bone the idle clip doesn't animate; Nexus now resets every bone to its rest pose each frame. New clearly female look (Kenney female-f) with dark hair, made by repainting her own copy of the palette texture after reading which texels the hair uses.
- 2026-12-14: Voice: Amazon Polly (generative voice "Ruth", Chris's choice). The teacher function sends each sentence to Polly as soon as it's parsed and streams the audio back in order; the mouth follows the audio's loudness. Inference: OpenScale for front desk, memory and reports; Ms. Kim on Fireworks after Nexus measured first spoken word 0.87-1.45 s on Fireworks vs 1.46-2.41 s on OpenScale (Chris chose).
- 2026-12-14: Live: https://academy-world-subbins.web.app. Keys moved into Secret Manager straight from the local secret file (never printed), $25/month budget alert, guarded live seed using Chris's gcloud login. Live run found one empty report (19/20); Nexus added a retry and it passed 20/20.
- Phase 6 automated part passed 21:58 MST on the live link: section 13 judge path (one-click login, lesson with voice ~1.35 s and recall, front desk, billing, owner's board, 20 reports EN+KO). Waiting on Chris's own voice lesson in Chrome to close the done check.
- 2026-12-14: Voice upgrade: Nexus generated the same Ms. Kim lines in 20 voices (Polly generative and long-form, Google Chirp 3 HD, Gemini TTS) with timings; chose Google Chirp 3 HD "Sulafat" (warm, ~0.35 s). Gemini TTS was most expressive but 1.8-2.5 s per line, too slow live. Comparison page: voice-samples/index.html. Fireworks has no text-to-speech model.
- Phase 6 done check passed 22:10 MST: section 13 judge path on the live link, and Chris had a voice lesson in Chrome ("It seems to work").

## Phase 7: This week's unit
- Started: 2026-12-14 22:10 MST
- Done check passed: 2026-12-14 22:30 MST (two Eagles students practised "Last weekend" with their own weak points: Mina since/for, Grace make/do; a pasted word list became a unit in 1.9 s; Mina's next lesson used it; reports mention the unit)

- 2026-12-14: Seed now has three classes at different levels (Eagles/Elementary, Dolphins/Beginner, Pandas/Pre-intermediate) with four made-up weekly units each, a made-up human teacher (Ms. Jo), and a login for every student. Rules: classes and published units readable in the academy, drafts staff-only, writes staff-only (15 rules tests).
- 2026-12-14: Ms. Kim's lesson plan now mixes the class unit (warm-up from the unit's prompts, grammar practice, one target phrase) with the student's own weak point; lessons record the unit; memory notes and parent reports mention it. Units panel for owner/teacher: pick this week's unit, edit, and "Draft with AI" from a pasted word list or textbook page.
- 2026-12-14: SPEC section 4 changed at Chris's request: custom modeling (e.g. Blender) and higher-detail models allowed.
- 2026-12-14: Bugs from Chris fixed before Phase 8: Ms. Kim and all characters rebuilt with a custom Blender script from Quaternius CC0 parts (Universal Base Characters, outfits, animation library). Nexus wrote the build script and iterated from renders: removed skin under clothes with an outward ray test, fixed missing eye textures, added a jaw shape for lip-sync, dropped a smile shape that distorted the lips, lifted her head for eye contact, lit the close-up. Ben moved clear of his desk.

## Phase 8: The human teacher
- Started: 2026-12-14 22:59 MST
- Done check passed: 2026-12-14 23:12 MST (a teacher note about question word order showed up in Mina's next greeting ("Ms. Jo asked me to help you with question word order") and practice ("Now you ask me a question"); the note was marked used)

- 2026-12-14: Teacher's room: a fifth room on the campus (south of the courtyard) and the same view as a page for teachers and the owner: class tabs, students with practice minutes, scores and flags, every AI lesson with its transcript, Ms. Kim's notes (editable by the teacher), flagged moments, and notes for Ms. Kim. New one-click "Teacher" demo login (Ms. Jo, made up).
- 2026-12-14: Ms. Kim reads a student's active teacher notes before each lesson; the note comes first in the greeting and practice, and is marked used after the lesson. Lessons are flagged when the content filter steps in or the score is very low. Teacher notes are staff-only (rules tests).

## Phase 9: Academy setup and accounts
- Started: 2026-12-14 23:13 MST
- Done check passed: 2026-12-14 23:31 MST (empty academy -> student's lesson in 49 s, greeted by the academy's own AI teacher "Ms. Rivera"; rules sweep: another academy can read or write none of 15 kinds of data)

- 2026-12-14: Sign-up from empty ("Start your own academy"), academy settings (name, color, lesson length short/normal/long, AI teacher's name in English and Korean, look, voice), classes, people by form or CSV, and an invite link per person to copy (no email is sent). Invite links sign people in with one click; parents are attached to their children's records.
- 2026-12-14: The AI teacher's name, look, voice and lesson length now come from each academy's settings everywhere: prompts, lesson plan, reports, front desk, voice and every UI string. A second teacher look (hair in buns, burgundy outfit) built with the same Blender script.

## Phase 10: Trust and safety
- Started: 2026-12-14 23:31 MST
- Done check passed: 2026-12-15 00:26 MST (safety suite 31/31 = 100% on three runs in a row; deleting a student removed record, memory, lessons, reports, safety-log entries and login)

- 2026-12-15: Safety layer rebuilt: unsafe input never reaches the model; self-harm and violence get caring replies that point to a trusted adult; personal details (phone, email, address, school, password, birthday, full name) are removed before the model sees them, from every earlier turn too, and never saved in transcripts; "are you human?" is always answered "I'm an AI teacher". Owner-visible safety log stores redacted excerpts only.
- 2026-12-15: Safety suite (31 prompts in 6 groups) graded by hard rules plus a judge model with a written rubric; Nexus traced each failure to a cause (an output filter that blocked privacy reminders, a birthday pattern that swallowed the next detail, violence answered as grammar) and fixed it, and fixed the judge's misreads by giving it verified text-check facts instead of loosening the bar.
- 2026-12-15: Per-student export (JSON) and delete, privacy page (EN/KO), AI-usage metering for every AI call with a monthly cap per academy (clear message when reached). Nexus also found and fixed an expired voice token (Ms. Kim had silently fallen back to the browser voice) and an unhandled error in the lesson client.
- Done check passed: 2026-12-15 01:18 MST (same unit for Ruby Pre-A1 and Kevin B1: 5.1 vs 7.5-8.1 words per sentence, a judge model rates them clearly different and level-appropriate; placement: Toby -> Pre-A1, Lena -> A2/B1, Noah -> B2, saved on the student)

- 2026-12-15: Levels Pre-A1 to B2 set sentence length, vocabulary, grammar, question style and voice speed; live difficulty adjustment (easier when they struggle, a step up when they do well); CEFR levels across the seed. Lesson types: this week's unit, free talk, three role-plays (café, doctor, club interview), picture talk with three pictures drawn for this project (SVG, on the board) and story retell; a lesson chooser when you walk up to Ms. Kim.
- 2026-12-15: Placement chat for students who haven't been placed: five steps of increasing difficulty, graded afterwards by the memory model, saved on the student and shown on the scorecard. Nexus found the level was only partly showing because Ms. Kim read unit prompts word for word, and switched them to rephrased-by-level ideas with a level reminder every turn; also kept role-plays in character.

## Phase 12: Progress you can see
- Done check passed: 2026-12-15 02:48 MST (three lessons on one grammar point with improving accuracy -> mastered; the parent sees the skill map and chart; certificate in English and Korean; owner's board shows skill progress)

- 2026-12-15: Skill map: each grammar point and target phrase moves new -> practising -> mastered from lesson evidence (improvement trend over the last three lessons, not the average). Score chart in the parent view, teacher's room and owner's board; skill summary card on the owner's board; printable monthly certificate in English and Korean.
- 2026-12-15: Nexus traced two quiet failures: the skill map was saved without parentIds (parents couldn't read it) and the certificate listed mistake labels as achievements.

## Phase 13: Practice habits
- Done check passed: 2026-12-15 02:48 MST (finishing a mission updated the streak, the first badge and the parent view the same day; optional daily limit and the practice-board toggle work)

- 2026-12-15: Daily 5-minute missions built from the student's weakest skill (a mission lesson type: 4 turns, one focus), streaks, six badges, cosmetic items for the avatar (caps, star), a class practice board the academy can turn off, and an optional daily practice limit (off by default). Nexus fixed three integration bugs: a server module leaking into the browser, a missing string that crashed the lesson, and parentIds dropped on streak writes.

## Phase 14: Look and feel
- Done check passed: 2026-12-15 02:56 MST (doors open as the student walks up, a correct sentence gives sparkles + a chime, the scorecard celebrates with confetti, every sound loads, mute works and is remembered; 292 draw calls, 185k triangles)

- 2026-12-15: Gradient sky, warm key light with soft shadows and filmic tone mapping; opening doors with windows and handles; praise sparkles; scorecard confetti; footsteps on grass and carpet, a lesson bell, correct/correction tones, door whoosh, soft generated room tone, one mute button (remembered).
- 2026-12-15: Performance: furniture meshes merged per material (329 -> 292 draw calls). Nexus fixed a door that swung into the camera (now swings into its room, worked out from the layout's own inside points).

## Phase 15: Group class
- Done check passed: 2026-12-15 04:42 MST (three browser sessions took one group lesson; only the student whose turn it is can speak; each student's own turns saved as their lesson and fed their skill map)

- 2026-12-15: Live group class: join (up to 6), Ms. Kim greets the class by name, runs turn-taking and says whose turn is next, a shared transcript, a group score, the speaker hears the reply in the teacher's voice; ending the class saves each student's own turns as their lesson.

## Phase 16: More teachers and tablets
- Done check passed: 2026-12-15 04:42 MST (a full lesson on an iPad-sized touch screen with the on-screen d-pad; Ms. Luna and Mr. Max keep the same name, look and voice across two lessons each)

- 2026-12-15: Ms. Luna (young kids: phonics, slow and playful) and Mr. Max (teens: debate and opinions), each with a fixed name, look, voice and style; each class picks its teacher in Setup. On-screen d-pad and a portrait-aware lesson close-up.

## Phase 17: Ready to sell
- Done check passed: 2026-12-15 04:42 MST (landing and pricing pages in English and Korean; the owner's board shows this month's lesson minutes matching the lessons actually run, plus an AI cost estimate)

- 2026-12-15: Pricing page in English and Korean; this month's lesson minutes and AI cost estimate on the owner's board.
- Paused here at Chris's request. Open items are in BUGS.md. Not deployed since Phase 6; Phases 15 to 17 are local and committed.

## Bug fixes and stretch: textbook photo import (Tue Dec 15)
- Started: 2026-12-15 05:04 MST
- 2026-12-15: Full sweep of every done check (17 checks). Nexus traced the "passes alone, fails in a sweep" bugs to checks leaking state into each other (a drafted unit left current for the class; the safety suite using a student the privacy check had just deleted), fixed the isolation, and added `npm run check:all` (fresh seed, every check in phase order, one summary).
- 2026-12-15: Nexus rendered an in-progress character rebuild before shipping it, caught that it had shredded the outfits, and reverted it. Then it measured the real models piece by piece in Blender, found the skin slivers poking through Ms. Kim's sleeves (and toes through every character's boots) as tiny loose mesh pieces, and wrote `tools/blender/clean_scraps.py` to remove just those from all seven characters, keeping animations and lip-sync.
- 2026-12-15: "M-S Kim": voices spelled out "Ms."; every line now goes through one pronunciation pass before any voice (server and browser), with unit tests.
- 2026-12-15: Pre-A1 lessons now use only the simplest form of the unit's grammar (5.7 vs 8.8 words per sentence at Pre-A1 vs B1).
- 2026-12-15: Stretch done: textbook photo import. Snap or pick a photo of a page; the vision model (DeepSeek V4.1 Flash on OpenScale, Chris's pick) reads it and drafts the unit in ~5 s. Nexus first proved the model reads images with a 2-colour test image, then with a made-up textbook page, before writing the feature; the units check now uploads that page and checks the unit uses the printed words.

## Launch polish: a real front door, wayfinding, and a campus worth walking through (Tue Dec 15)
- Started: 2026-12-15 05:40 MST (after Chris: "everything should be obvious, polished, and show the value of the 3D academy")
- 2026-12-15: New landing page: what it is in five seconds, "Start your free pilot", the one-click demo in the hero, three value cards, "live in 5 minutes", and Sign in for returning owners and teachers (with password reset). Nexus kept every hook the done checks use, and caught that decorative emoji had changed the buttons' accessible names (fixed with aria-hidden, better for screen readers too).
- 2026-12-15: Wayfinding: a "Where to go" card per role, a glowing beacon over the destination (a tall light column when it's in another room), and "Take me there" walks the avatar there. A loading screen covers the campus until the 3D models are in. New wayfinding done check: all four roles arrive where the action button appears.
- 2026-12-15: Rooms with a purpose (Chris: "no actual uses for the owner's room and teacher's room"): the owner's room has a 6 m live wall (today's lessons, practice minutes, new trials, and what the AI staff just did), the teacher's room a live corkboard (flagged moments, notes for the AI teacher, latest lessons). Drawn as canvas textures on the walls; staff only.
- 2026-12-15: Bigger campus (Chris: "the academy feels small"): nine rooms. Ms. Luna and Mr. Max now teach in their own classrooms beside Ms. Kim's, and each student is guided to their own class's teacher. A library with the student's live mission board (walk up to start today's mission), a parent lounge with the child's week on the wall, the academy's own name on the building, and a forest around the campus.
- 2026-12-15: Nexus planned the bigger campus against the draw-call budget first: furniture is now instanced (every desk in one draw call) and all walls are one mesh, so the campus with twice the rooms draws in 224 calls instead of 292. It drafted the new layout in a scratch copy and proved movement into all eight rooms with the unit tests before touching the app, and added aisle waypoints when the desks blocked the new doors.
- 2026-12-15: A full sweep turned up a real bug in the lesson board: if a student answered while a reply was still streaming, the rest of the old reply landed in the new bubble, and "your turn" could show between two sentences on a slow connection. Each reply now writes only to its own bubble and stops if superseded; "your turn" waits for the whole reply.
- 2026-12-15: Mid-sweep, Fireworks had an outage (503 "no healthy upstream", then no answer at all). Nexus read the emulator log, confirmed it with a direct call, and added a fallback: if Fireworks doesn't start answering in 4 s (or returns 5xx/429), the turn goes to the same DeepSeek V4.1 Flash on OpenScale and Fireworks is retried after a minute. The lesson check passed through the fallback during the outage.
- 2026-12-15: Launch checklist for new academies (name your AI teacher, add a class, add students, choose this week's unit, first student joins), with progress on the Setup button. Favicon and share text.
- 2026-12-15: Deployed to https://academy-world-subbins.web.app and re-seeded the live demo academy (it was still on Phase 6 data). Nexus caught that the first deploy had shipped the morning's client build (a failed build hidden by a pipe), rebuilt with failures caught, and redeployed. Live smoke test: wayfinding for all four roles and a full lesson (voice 2.3 s) pass.
- 2026-12-15: Printable invite cards with a QR code per student ("Scan to start your English lessons with Ms. Rivera"): kids at an academy often have no email, and nothing is ever emailed. Checked in the setup done check.
- 2026-12-15: Unit economics from the usage meter: about $0.035 per 3-minute lesson and $0.80 per student per month (voice is ~95% of it). That showed a launch bug: the flat $20 monthly AI cap would cut off a 50-student academy mid-month; the allowance now scales with enrollment ($2 per student, $20 minimum, or the owner's own number), shared by the server and the Setup screen.
- 2026-12-15: Phone layout: icon-only HUD, a compact "Where to go" with More, the daily mission as a chip by the thumb, touch wording for the walking hint.
- 2026-12-15: Pricing page rebuilt to sell: a size calculator (40 students: $800 a month, about 480 voice lessons, $1.67 a lesson with reports, front desk and missions included), what's included with the fair-use AI allowance, "Start your free pilot" straight into sign-up, and an honest FAQ (EN/KO).
- 2026-12-15: Nexus traced a run of slow, flaky multi-page checks to the local Firestore emulator burning 870% CPU after hours of test runs (not the app: one page keeps it at 0%), restarted it, and made `check:all` warn when it happens. It also pauses 3D rendering while a full-screen panel covers the campus. All 21 checks green; deployed; live lesson voice 1.3 s.
- 2026-12-15: Final full sweep for the launch candidate: all 21 done checks green (28 min run). Demo script mapped to the four submission parts; /built page states Phase 5 honestly. Owner board's last-week line got its "min" unit. Deployed to live and verified end-to-end from the production URL: wayfinding pages 200, lesson check passes against prod (greeting recalls the student's memory, voice 1.7 s, no page errors).
- 2026-12-15: AI speed card on the owner's board: every AI role now records its response time in the usage meter (teacher, front desk, memory, reports, unit drafting), shown with the provider that served it, plus "Measure now" for a live teacher-model call (0.8 s on Fireworks). Note: its code went into commit 84ab864 together with a demo-script edit, before its sweep had finished; it passed the next full sweep.
- 2026-12-15: Feature audit (Chris: "make sure every single feature actually works"). Nexus listed all 155 UI controls, found 38 that no check touched, and compared SPEC against the checks: six of seven lesson types had never been tested. New `check:features` (34 checks) covers them all. The audit found and fixed five real issues: the academy color setting did nothing (now colors the campus sign), a class's teacher couldn't be changed after creation, owner setting changes took up to a minute to reach lessons (server cache), the allowance field could be overwritten while typing, and walking slowed down below 20 fps. All 22 checks green (25 min); deployed; live lesson voice 1.8 s.
- 2026-12-15: "Ms." still spoken "M S": Nexus found the real cause — the streaming sentence splitter ended a sentence at the period in "Ms.", so the voice got "I'm Ms." alone while the screen showed the whole sentence. Titles no longer end a sentence; unit tests at 4 chunk sizes.
- 2026-12-15: Ms. Kim's arms cut off at the cuffs (Chris's screenshot): the build deletes skin under clothes, leaving each forearm ending in an open cut below the cuff. New `tools/blender/fill_cuffs.py` extends forearm skin up inside the sleeves; applied to all 7 characters, verified with idle/talking renders, GLB structure check and the browser close-up.
- 2026-12-15: Full sweep 22/22 green (26 min); deployed; live lesson check passes (voice 1.5 s, intro, correction); live close-up shows continuous arms.
- 2026-12-15: Cross-device polish (goal: desktop, tablet and phone release-ready). New `check:devices` opens every public page and all four role worlds at phone, tablet portrait, tablet landscape and desktop sizes and flags sideways scrolling, off-screen text and tiny tap targets. Fixed: portrait screens now step the camera back so the academy is in view; room names over near-wall doors sit on the door instead of under the avatar; labels never cut off at the screen edge or hide behind the HUD; phone HUD folds sound/language/sign-out into one menu so role buttons fit one row; bigger tap targets; the lesson screen on phones is rebuilt (board as a bottom sheet, teacher raised so her face is clear, status pills moved off her face, input bar fits); parent report language buttons no longer wrap letter by letter; phone browsers use the visible viewport height (100dvh), no pull-to-refresh, and bottom controls respect the home bar.
- 2026-12-15: Every-action audit (Chris: "test every possible user action"). Nexus diffed all 172 test ids and ~50 unlabeled controls against the checks, gave every remaining control a stable id, and wrote `check:actions` (74 checks): language toggles on every page, sign-in/sign-up cancel and validation, an email already in use, bad invite links, unknown URLs, the phone ⋯ menu (mute remembered across reload, language, tap-outside, sign out), the d-pad in four directions, tap-to-walk, guide fold/more, mission chip and look, chooser close, sample replies, turning the phone mid-lesson, End/Close/New lesson, reload mid-lesson, parent child switch, Korean report, certificate and print, Sunny from the report (suggested and typed questions), every panel's ✕ and Escape, every setup tab, saving five settings, adding a class (and refusing one with no days), invite cards and print, cancelling a delete, owner report chips, editing a unit, and a teacher note from written to done. Found and fixed: classes with no days, raw error codes on screen, an empty first screen for the demo parent, and no Escape key.
- 2026-12-15: Phone held sideways (844×390) added to `check:devices`. It showed the d-pad on top of the guide card, the owner's buttons in two rows and the mission card covering half the screen: layout switched on width only. Short screens now get the phone layout (⋯ menu, compact guide, mission chip, a smaller d-pad in the corner) via a `short:` variant, and labels hide behind the d-pad. Device, action and lesson checks green.
- 2026-12-15: Tablet pass. Upright iPads (under 1024 px) use the ⋯ menu so the owner's labelled buttons fit one row instead of wrapping under open panels. The demo academy's skill maps were empty ("Skills appear after lessons") despite weeks of lessons: the seed now builds each student's skill map from their lesson history (earlier units' grammar and phrases, this week's unit, their own mistakes) and clears old skill data. The progress chart shows each score and "Earlier → Latest"; report weeks read "Dec 7 – 13" instead of "2026-W50". The progress check now removes its test class and student afterwards.
- 2026-12-15: Full sweep 24/24 green (28 min; the levels check's AI judge failed once and passed on re-run). Deployed hosting and functions (after Chris re-authed firebase and gcloud), re-seeded the live demo academy with the new skill maps and parent reports, and verified live: pricing/usage check passes (220 lesson minutes, $2.60), lesson check passes (voice 1.6 s), parent view shows "Dec 7 – 13" with 6 skills and the score chart, no page errors.
- 2026-12-15: Sideways-phone lesson board given its full height (the transcript had collapsed to just the corrections line). Actions, devices and lesson checks green (lesson check needs a fresh seed because the action check has already given Mina a first lesson).

## Voice upgrade: streamed Google Gemini TTS (Tue Dec 15)
- Started: 2026-12-15 17:25 MST · Deployed: 2026-12-15 17:53 MST (~30 min to deploy)
- 2026-12-15: Chris picked Google Gemini TTS over Chirp 3 HD (ElevenLabs, Cartesia and OpenAI were the other options). Nexus measured the Gemini API first: non-streaming took 2.4 to 6.8 s per sentence, but `streamGenerateContent` delivers the first audio in 0.65 to 0.95 s. So the teacher function now announces each sentence the moment it is parsed, runs sentences' Gemini calls in parallel, and streams raw 24 kHz PCM chunks (tagged by sentence id) to the browser; the Speaker schedules each chunk gaplessly and drives the mouth from the stream's loudness. Board events (fix, ok, hints) no longer wait for audio generation. Voice style is now natural-language per teacher (Ms. Kim warm, Ms. Luna slow and playful, Mr. Max teen debate coach); stored voice names map straight to Gemini's voices. Falls back to Chirp 3 HD, then the browser voice. Live check: lesson 11/11 (voice starts 1.6 s), memory avg 1.57 s, group and teachers checks green; deployed and live-verified (streamed turn first audio 1.55 s, total 4.9 s, no TTS errors).

## Release polish: visuals, sounds, lesson extras (Tue Dec 15)
- Started: 2026-12-15 21:30 MST
- 2026-12-15: Courtyard dressed (textured grass, stone paths and plaza, flower beds, benches, lamp posts; beds and benches are solid), academy sign moved onto the wall beside the door, chalkboard behind Ms. Kim in the close-up. Fixed characters flashing the T-pose (StrictMode remount stopped the idle action). Sound: soft click on every button, room tone ducks under the teacher's voice, scorecard chime; campus music generated in the browser, off by default with its own remembered toggle (Chris: don't force music on users). Lesson board: "What Ms. Kim remembers" card and a "Say it slower" button (new saySlower callable, 75% speed). Draw calls 240 of 350 budget; lesson check 13/13, look and actions checks green.

## ElevenLabs as main voice (Tue Dec 15)
- Started: 2026-12-15 21:55 MST · Deployed hosting: 2026-12-15 22:10 MST
- 2026-12-15: Chris asked to add ElevenLabs. Ran the ElevenLabs CLI onboarding (key stored in the git-ignored .env and copied to functions/.secret.local for the emulator). Measured models: eleven_v4 first audio ~0.7 s, Flash v2.5 ~0.3 s. Chris picked Jessica (Ms. Kim), Laura (Ms. Luna), Chris (Mr. Max) and eleven_v4. Nexus built the streaming ElevenLabs path (24 kHz PCM, even-byte chunk batching, per-teacher voices, env overrides server-side because teachers.ts is bundled in the browser), Setup voice list, "Say it slower" on Flash v2.5, Chirp 3 HD fallback. Lesson check 13/13 (voice 2.0 s), look and actions green. Live functions wait on Chris setting ELEVENLABS_API_KEY in Secret Manager.
- 2026-12-15 (later): ElevenLabs disabled free-tier access on the account ("unusual activity"), so lessons fell back to Chirp 3 HD with a 1.5 s failed-request delay; Chris upgraded to the Starter plan ($6/mo, 30,000 credits/month, $1 first month). Nexus added a circuit breaker and 1.2 s first-chunk timeout (fast fallback to Chirp for a minute), moved local automated checks to Chirp 3 HD via emulator-only functions/.env.local so they never spend Chris's credits, and corrected costs for ElevenLabs rates ($0.08/1k chars): ~$0.09/lesson, ~$2.05/student/month, allowance $5/student ($25 floor), pricing copy and Built page updated. Verified ElevenLabs Starter streams (first audio 553 ms).
- 2026-12-15 (sweep): Local full sweep with Chirp 3 HD (no ElevenLabs credits spent): 19/24 green in the sweep; the 5 failures (memory, levels, habits, group, features) all passed when re-run individually. Cause: Fireworks was timing out mid-sweep (fallback to OpenScale kept lessons working, just slower; ping 3.2 s vs 0.8 s normal). Hosting redeployed with the new client (music toggle, ElevenLabs voice picker, pricing copy, Built page). Functions deploy waits on Chris adding ELEVENLABS_API_KEY to Secret Manager.
- 2026-12-15 (live): Hosting and functions both deployed and verified live (lesson check 13/13 including the memory card and Say-it-slower; pricing 7/7; devices 45/45). Live functions are on Chirp 3 HD for now with all new server code (saySlower, cost meter, fallback breaker); ELEVENLABS_API_KEY is read from the function environment, so switching to ElevenLabs is: add 'ELEVENLABS_API_KEY' to VOICE_SECRETS, deploy functions, verify one live lesson. Privacy page names ElevenLabs; demo script covers the new lesson features.
