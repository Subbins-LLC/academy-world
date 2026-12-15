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
