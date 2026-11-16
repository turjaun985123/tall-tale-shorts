# EX06 — Finn and Pip: the DoD story at miniature scale

**Teaches: everything, composed** — the v6 Definition-of-Done pairing (Finn the Fox + Pip the Bird) as a ~22 s miniature: discovery, care, recovery, release. This is the wave's integration proof in story form.

## The story
Finn trots through the pine forest (line 0). Beneath a fallen log, a tiny cry (line 1): Pip has hurt her wing (line 2). Finn shares his berries and waits with her while she heals (line 3). One bright morning, Pip spreads her wings — and flies (line 4).

## Beat by beat, system by system
- **S01 — locomotion (Agent 11).** A `locomotion()` driver (accel → steady) budgeted by line 0's length, exactly as in ex02.
- **S02 — reaction clips (Agent 09).** Finn's `startleClip` lands on the word "cry". Pip sits on the log (`legs: 'sit'`, `sitOn: log.seatY` — the fallen log exports its seat height) under `trembleClip`, in tears.
- **S03 — acting (Agent 17).** Pip's fear is the front half of ONE `chainActing` performance (fearTrembleBuild → reliefExhale) whose clock starts here and keeps running across the cut into S04 — a performance, not per-shot moods. Finn kneels into the `listen` pose-clip.
- **S04 — interaction + physics (Agents 19 + 20).** `interact.handoff` solves both characters' arms around ONE shared object path; the berry is drawn by the current holder's painter (`holderAt`) per the handoff contract. Then Pip fumbles it: `physics.dropAndSettle` from her achieved grip point (`gripB`) bounces it to rest at their feet — drawn as a real 3D sphere, pair-frame → world via `PAIR_UNIT_M`. The drop's physics **events are compiled to cues** (the S3 seam).
- **S05 — actions + gesture + release (Agents 12 + 18).** Pip's recovery test is `actions.hop` — state via `fn`, root arc via `rootOffsetM` on `at()`. On the word "flew" she arcs away (`motion.arcV`); Finn's farewell is `gestures.waveGoodbyeClip` under a v5 `craneUp`.
- **The set** is `world.meadow` dressed with `world2`'s forest kit (`treeLine`, `underbrush`, `fallenLog`, `pond`) — Agent 23's assets in a shipped set.

## Run it
Copy `script.json`, `src/shots.ts` and `data/` into a fresh template copy, then the usual pipeline. The shipped `data/` is estimate.py output (22.42 s estimated — inside this miniature's 20–30 s brief).

## Honest limits
- Pip's flight is a position arc + lean/bob staging: ex06's S05 never sets `wingA`, so her wing does not visibly flap in this example. The wing appendage painter HAS landed — it draws the wing rotating on the `wingA` state channel (`template/src/core/toon.ts`, wing appendage block; 0 = folded along the body) — ex06 simply does not drive it, so the release reads through trajectory, posture and Finn's reaction. Driving `wingA` in S05 is an example-staging choice, not an engine gap.
- The berry's pair→world mapping assumes the frontal staging of S04 (both characters on one ground line facing camera) — stated in the code where the mapping lives.
- Pip's S02→S03 relocation (log → ground) happens across a cut, as productions stage it.
