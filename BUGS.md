# Bugs

One line per bug: what you did, what happened, what you expected.
Example: Held Space and said "I go school" - Ms. Kim didn't correct it - expected a correction on the board.

## Open

## Fixed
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
