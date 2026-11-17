# EX07 — CHECKS (integration render list)

Project: `library/examples/ex07-trip-and-thanks/` → overlay `script.json`, `src/shots.ts`, `data/` onto a template copy (or run `bash scripts/run_example.sh ex07`).
Duration (estimate): **13.07 s**, 3 lines. Set: meadow, noon.

| Shot | At | Line | Render check |
|---|---|---|---|
| S01 | cut(0) = 0 | 0 | Finn jogs in with the berry in his right hand. His tail streams behind the gait (tailSegs from the gait's own phase/speed); one ear flicks as "berry" lands. Pip waits at frame right. | <!-- gate: human-only -->
| S02 | cut(1) ≈ 4.03 | 1 | The trip: gait until the root (0.9 s in), then stumble → tip → impact, and the HELD LIE fills the rest of the shot — the post-fix lie must paint fully inside the canvas for its whole hold. The berry leaves his hand at impact. Pip's mood turns worried. | <!-- gate: human-only -->
| S03 | cut(2) ≈ 7.93 | 2 | Pip hops back with the berry. Finn kneels (kneelClip descent + settle) to receive it; the berry is in his hand again after the kneel; his ears flick twice on "thank you". | <!-- gate: human-only -->

## Engine features exercised
- `actions.tripFall` (post-fix held lie) + `actions.rootOffsetM` staging
- `moves.kneelClip` (descent + settle ring, painter contact)
- `secondary.tailChain` → `tailSegs`; `secondary.earFlicks` → `earA`
- `locomotion.runCycle` gait under the fall's approach
- `cliplib.idleBreatheClip`, `cliplib.nodClip`, `clips.mergePartials` layering
- `env.applyAtmosphere('noon')`, `world.meadow`, `shots.createShoot`

## QA pass criteria
- Canvas overflow: none. Continuity: Finn + Pip signatures stable across all 3 shots.
- The held lie reads as a lie for the whole hold: no recovery, no slide, arms settled in the sprawl. <!-- gate: human-only -->
- The kneel's knee contact reads planted: no float or sink at the settle. <!-- gate: human-only -->
- The tail never freezes: streaming in S01, idle sway in the lie and the kneel. <!-- gate: human-only -->
