# EX07 — The Trip: Falls, Kneeling, and a Thank-You

**Teaches: the fall/kneel action clips and the appendage channels** — `core/actions.ts` `tripFall` (post-fix), `core/moves.ts` `kneelClip`, and `core/secondary.ts` `tailChain` / `earFlicks` routed to the painter's `tailSegs` / `earA` channels. These are the four systems the v6 examples never exercised (b2-19 F3): `tripFall` had zero example usage — and its held lie was the canvas-overflow case Finn's DoD run hit.

## The story
Finn races across the meadow with Pip's breakfast berry (line 0), trips on a root and loses it (line 1), and kneels to thank Pip when she brings it back (line 2).

## What to look at in the code
- `tripFall({ dir: 1 })` returns an ActionClip bundle: `fn` owns the pose (stumble → tip → impact → held lie), `rootOffsetM(TRIP, lt, 1.75)` owns the travel, and its events (`trip`, `fall-impact` at 0.84 s) are where the shot's `thud` cue comes from. The held lie is the v7 P2 proving case: before the canvas re-anchor (`solveCanvasAnchor` in `core/toon.ts`), this exact end state painted up to ~370 stage units past the canvas edge; the TS canvas audit now passes on it. The native binary's painter does not carry the re-anchor yet, so ex07's strict leg reports the overflow and the examples gate FAILs this example until the talerender parity port lands (finding p2-06 — the claim is deliberately left unexempted).
- `kneelClip({ dur: 1.4 })` — the descent is a clip; the knee CONTACT is the painter's solver. The clip only carries the descent + settle ring.
- The appendage layer is composed identically in every shot: `tailChain(motion, 3, {}, t)` → `tailSegs` (streaming + gait wag while moving, idle sway while still) and `earFlicks(t, hits)` → `earA` (radians, superposed impulses — a double flick on "thank you"). Compare ex04, which routes its single `earFlick` into `headTilt`: that is the accent routing; this is the ear channel itself.

## Run it
One command: `bash scripts/run_example.sh ex07` (scaffold + overlay + build + bridge + strict check). Or copy `script.json`, `src/shots.ts` and `data/` into a fresh template copy and run the usual pipeline; the shipped `data/` is estimated timing, like every example's.

## Honest limits
- Miniature: ~13 s, one set. The get-up between the lie (S02) and the kneel (S03) happens across the cut — this example teaches the fall and the kneel, not the recovery (`getUp` / `pushUpToStand` are the recovery clips).
- The berry's flight after the drop is not simulated: it leaves Finn's hand at impact and returns in Pip's keeping across the cut. `dropAndSettle` (ex06) is the physics version of that beat.
