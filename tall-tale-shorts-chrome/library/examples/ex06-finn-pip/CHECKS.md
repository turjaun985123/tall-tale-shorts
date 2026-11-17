# EX06 — CHECKS (integration render list)

Project: `library/examples/ex06-finn-pip/` → overlay `script.json`, `src/shots.ts`, `data/` onto a template copy.
Duration (estimate): **22.42 s**, 5 lines, 5 shots. Set: meadow + world2 forest kit, noon.

| Shot | At | Line | Render check |
|---|---|---|---|
| S01 | cut(0) = 0 | 0 | Finn trots in from frame left through the pines (driver: accel → steady). Pip hidden. Forest dressing reads: tree line depth, log at right, pond at left. | <!-- gate: human-only -->
| S02 | cut(1) ≈ 5.04 | 1 | On "cry": Finn startles (shock + double-take), gaze down-right at the log. Pip sits ON the log (sitOn = seatY), trembling, tears, sad. Slow push throughout. | <!-- gate: human-only -->
| S03 | cut(2) ≈ 8.57 | 2 | Finn in the listen pose, worried. Pip on the ground beside him, fear building (acting chain, segment 1). | <!-- gate: human-only -->
| S04 | cut(3) ≈ 12.57 | 3 | THE HANDOFF: both arms solved to the berry; the painter follows holderAt (Finn → both → Pip). Relief segment of the chain lands. Then the fumble: the berry sphere drops from Pip's grip, bounces once (pop cue), rests at their feet. | <!-- gate: human-only -->
| S05 | cut(4) ≈ 17.11 | 4 | Pip test-hops in place (root arc, no skating), then on "flew" arcs up and away over the pond and exits; Finn waves goodbye (waveGoodbyeClip) under a crane-up. | <!-- gate: human-only -->

## Engine features exercised
- Characters: `characters.instantiate` on shipped `finn_fox` + `pip_bird` defs
- `locomotion.locomotion` (S01 driver) · `cliplib.startleClip` / `trembleClip` / `poseClipFn('listen')`
- `acting.chainActing` across a cut (fearTrembleBuild → reliefExhale, def durations)
- `interact.handoff` (grip-solved pair, `holderAt` painter rule, `gripB`) · `physics.dropAndSettle` (events → cues) · pair→world via `interact.PAIR_UNIT_M`
- `actions.hop` + `actions.rootOffsetM` · `gestures.waveGoodbyeClip` · `motion.arcV` / `camK` · `shots.slowPush` / `craneUp`
- `world2.treeLine` / `underbrush` / `fallenLog` (seatY) / `pond` on a `world.meadow` set

## QA pass criteria
- Canvas overflow: none. Continuity: Finn + Pip signatures stable across all 5 shots; Pip's 0.5 m scale consistent sitting, standing and hopping. <!-- gate: human-only -->
- Handoff: at the transfer midpoint BOTH painted berries coincide (one object, two grips) — no doubling, no gap. <!-- gate: human-only -->
- The dropped berry comes to rest ON the ground line at their feet, not floating or sunk. <!-- gate: human-only -->
- Seat-verified numerics (bun, no render): holderAt transitions a → both → b; gripB at fumble = (299.1, 911.4) pair units; drop restT 0.46 s, rest at floor y = 1000, evaluation deterministic under repeated calls.
- Known limit for the render verdict: Pip's wing does not flap in flight — ex06's S05 staging never sets `wingA`. The wing painter itself has landed (it rotates the wing on the `wingA` channel in `template/src/core/toon.ts`); this is an ex06 staging limit, not an engine gap. Judge the release on trajectory + Finn's farewell, and record the wing as an example limit, not an engine pass/fail. <!-- gate: human-only -->
