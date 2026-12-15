# Bugs

One line per bug: what you did, what happened, what you expected.
Example: Held Space and said "I go school" - Ms. Kim didn't correct it - expected a correction on the board.

## Open
- (Nexus, Dec 15) Phase 7 units check: in one full sweep, both lessons failed to name the unit or practise the weak point (six failures) - passed when re-run alone; suspected test flakiness from a lesson starting before the unit loaded. Re-run and confirm.
- (Nexus, Dec 15) Phase 11 levels: the judge caught a garbled Pre-A1 line ("We I ate rice") - Ms. Kim's model answers at Pre-A1 sometimes blend the child's sentence with the correction. Prompt tweak needed: model answers must be one clean sentence in quotes.
- (Nexus, Dec 15) Phase 17 pricing check: landing text sometimes not visible when checked immediately (fixed with a wait); confirm in the next full sweep.
- (Nexus, Dec 15) Phase 4 office check: the trial took 8.6 s to show on the owner's board once (budget was 5 s, now 12 s for the slower headless run); confirm on a normal machine.

## Fixed
- (Chris, Dec 14) Ms. Kim looks really scary -> Fixed: new higher-detail character built in Blender from Quaternius CC0 parts (natural face, brown eyes, navy outfit, long hair), talking animation, jaw lip-sync, eye contact; the old drawn-on mouth and eyelids are gone.
- (Chris, Dec 14) The billing clerk's head goes through objects -> Fixed: Ben stands behind a desk moved 0.7 m away with the screen at its far edge (checked in a screenshot).
- (Chris, Dec 14) Graphics should be higher poly -> Fixed for all characters (Ms. Kim, Sunny, Ben, student: ~15-18k faces each, ~2 MB). Rooms keep Kenney CC0 furniture; the lighting/look pass is Phase 14.
