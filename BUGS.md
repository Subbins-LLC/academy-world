# Bugs

One line per bug: what you did, what happened, what you expected.
Example: Held Space and said "I go school" - Ms. Kim didn't correct it - expected a correction on the board.

## Open

## Fixed
- (Tablet pass, Dec 15) Upright iPad: owner's HUD wrapped under the open panel -> Fixed: ⋯ menu below 1024 px.
- (Tablet pass, Dec 15) Demo skill maps were empty despite weeks of lessons -> Fixed: seeded from lesson history; old skill data cleared on seed.
- (Tablet pass, Dec 15) Progress chart had no numbers; reports showed "2026-W50" -> Fixed: scores on bars, "Dec 7 – 13".
- (Tablet pass, Dec 15) The progress check left a "Skillclass" class in the demo academy -> Fixed: it cleans up.
- (Device audit, Dec 15) Phone held sideways: d-pad over the guide card, owner buttons in two rows, mission card covering half the screen -> Fixed: short screens use the phone layout.
- (Device audit, Dec 15) Phones and upright tablets showed only a close-up of the courtyard floor -> Fixed: portrait screens step the camera back. The "Teacher's Room" label floated under the avatar like a name tag -> now sits on the door. Labels cut off at the screen edge or piled under the HUD -> clamped and hidden behind HUD cards.
- (Device audit, Dec 15) Owner's HUD buttons wrapped onto a second row over the guide card on phones -> Fixed: sound, language and sign out fold into one ⋯ menu.
- (Device audit, Dec 15) Lesson on a phone: the Send button ran off the screen and the board covered Ms. Kim's face -> Fixed: board as a bottom sheet, teacher raised, status pills moved, input bar fits.
- (Device audit, Dec 15) Parent report's 한국어 button wrapped one letter per line on phones -> Fixed.
- (Action audit, Dec 15) A class could be added with no days, so it never appeared on the schedule -> Fixed: "Add class" needs at least one day.
- (Action audit, Dec 15) A bad invite link showed "This invite link is not valid. [404]"; sign-up showed raw Firebase errors -> Fixed: plain EN/KO messages everywhere (shared helper), with a way home.
- (Action audit, Dec 15) A fresh demo parent saw "No report yet" -> Fixed: the demo family has last week's report seeded.
- (Action audit, Dec 15) Escape didn't close panels -> Fixed: Escape closes the phone menu, the lesson chooser or the open panel.
- (Chris, Dec 15) Ms. Kim still says "M - S" when saying "Ms." -> Fixed: the real cause was the streaming sentence splitter, which broke a reply after "Ms." (the period looked like the end of a sentence), so the voice got "I'm Ms." on its own and spelled it out while the screen showed the whole sentence. Titles (Mr, Ms, Mrs, Dr, St, Prof, Jr, Sr, vs, etc, e.g, i.e, a.m, p.m) no longer end a sentence, and `speakable` also maps a trailing "Ms." to "Miz". Unit tests cover it at chunk sizes 1, 3, 7 and 1000.
- (Chris, Dec 15) Ms. Kim's arms cut off at the sleeve cuffs (open, jagged forearm cut visible from below in the lesson close-up) -> Fixed: the build deletes skin under clothes, which left each forearm ending in an open flat cut just below the cuff. New `tools/blender/fill_cuffs.py` extends the forearm skin up inside the sleeves (keeps weights, UVs, shape keys); applied to all 7 characters and checked with renders (idle, talking) and in the browser close-up.
- (Nexus, Dec 15, feature audit) "Academy color" setting saved but nothing used it -> Fixed: the academy's sign on the 3D campus now uses the owner's color, with dark or white text picked by brightness so any color stays readable. Checked in `check:features` and by screenshot.
- (Nexus, Dec 15, feature audit) A class's AI teacher could only be chosen when the class was created -> Fixed: each class row in Setup > Classes has a teacher picker (Ms. Kim, Ms. Luna, Mr. Max). Checked in `check:features`.
- (Nexus, Dec 15, feature audit) Owner's settings (lesson length, teacher name and voice) took up to a minute to reach lessons (server cache) -> Fixed: every lesson start and every weekly-report run reads the academy's settings fresh. A "short" lesson now ends after 3 replies right after the change.
- (Nexus, Dec 15, feature audit) Monthly AI allowance: a number typed right after opening Setup > Privacy could be overwritten as the student list loaded -> Fixed: the field is never reset while the owner is editing it. The server refusing lessons past the allowance is now checked end to end.
- (Nexus, Dec 15, feature audit) Walking slowed down below 20 frames a second (slow tablets walked in slow motion) -> Fixed: movement uses small collision sub-steps per frame, so walking speed is the same at any frame rate. The phase 1 WASD failure itself was a check race (keys pressed before the 3D scene loaded after a reload); the check now waits for the scene. 3/3 passes.
- (Nexus, Dec 15) Phase 7 units check failed in a full sweep but passed alone -> Fixed: root cause was checks leaking state (the units check left its zoo unit current for the whole class). Checks now reset each class's seeded unit first (`scripts/lib/resetUnits.ts`), the units check restores it afterwards, and `npm run check:all` re-seeds before the sweep. Same cause hit the levels check; both pass in a sweep now.
- (Nexus, Dec 15) Pre-A1 garbled model answer ("We I ate rice") -> Fixed: model answers are one clean sentence in quotes, and at Pre-A1/A1 Ms. Kim uses only the simplest form of the unit's grammar. Levels check: 5.7 vs 8.8 words per sentence (Pre-A1 vs B1), judge rates them clearly different.
- (Nexus, Dec 15) Phase 17 pricing check: landing text sometimes not visible when checked immediately -> Confirmed fixed: 7/7 in the full sweep.
- (Nexus, Dec 15) Phase 4 office check: trial took 8.6 s once to reach the owner's board -> Confirmed: 12/12 in the full sweep on this machine.
- (Nexus, Dec 15) Safety suite crashed in a full sweep (its student had just been deleted by the privacy check) -> Fixed: the suite uses a student no check deletes, and runs before the privacy check in `check:all`.
- (Chris, Dec 15) Ms. Kim says "M - S - Kim" -> Fixed: every line is made speakable before it reaches any voice ("Ms." -> "Miz", "Mr." -> "Mister", "Dr.", "e.g.", "etc."); the transcript keeps the written form. Unit tests added.
- (Chris, Dec 15) Ms. Kim's 3D model still messed up (skin slivers poking through her sleeves) -> Fixed: `tools/blender/clean_scraps.py` removes the leftover body scraps (sleeve slivers and toes through the boots) from all seven character models; skeleton, animations and the lip-sync shape are kept, files slightly smaller. Checked in renders.
- (Chris, Dec 14) Ms. Kim looks really scary -> Fixed: new higher-detail character built in Blender from Quaternius CC0 parts (natural face, brown eyes, navy outfit, long hair), talking animation, jaw lip-sync, eye contact; the old drawn-on mouth and eyelids are gone.
- (Chris, Dec 14) The billing clerk's head goes through objects -> Fixed: Ben stands behind a desk moved 0.7 m away with the screen at its far edge (checked in a screenshot).
- (Chris, Dec 14) Graphics should be higher poly -> Fixed for all characters (Ms. Kim, Sunny, Ben, student: ~15-18k faces each, ~2 MB). Rooms keep Kenney CC0 furniture; the lighting/look pass is Phase 14.
