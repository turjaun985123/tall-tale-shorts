# EX04 — CHECKS (integration render list)

Project: `library/examples/ex04-weather-mood/` → overlay `script.json`, `src/shots.ts`, `data/` onto a template copy.
Duration (estimate): **14.29 s**, 3 lines. Set: meadow (treesOn false) + 3 planted `world.tree`, `world.clouds`, golden atmosphere.

| Shot | At | Line | Render check |
|---|---|---|---|
| S01 | cut(0) = 0 | 0 | Golden calm: base wind 0.3 only — trees barely stir, clouds crawl, NO rain streaks. Finn neutral, upright. | <!-- gate: human-only -->
| S02 | cut(1) ≈ 4.62 | 1 | The swell (clip curve): trees bend progressively, cloud drift accelerates, rain streaks appear and thicken, slanted with the wind. Finn's lean LAGS the gusts (spring) and deepens; ear-flick accent at ≈ L(1)+1.0. Pip starts to huddle. | <!-- gate: human-only -->
| S03 | cut(2) ≈ 10.13 | 2 | Full squall continues under the new framing (weather does not reset at the cut). Finn laughs (laughClip over the weather lean); Pip worried + squashed. | <!-- gate: human-only -->

## Engine features exercised
- `envanim.envClipState` + `EnvClipDef` data tracks (wind, rainAmt)
- `envanim.treeSway` (rotation.z/x on planted tree groups), `envanim.cloudDrift` (sprite offsets), `envanim.rain` (2D overlay streaks), `envanim.windField`
- `secondary.springResponse` (gust → lagged lean), `secondary.earFlick` (impulse → headTilt)
- `env.applyAtmosphere('golden')`; `cliplib.laughClip`, `cliplib.idleBreatheClip`

## QA pass criteria
- Canvas overflow: none. Rain streaks never cover captions (overlay draws before captions in main.ts order). <!-- gate: human-only -->
- No weather pop at either cut: compare the last frame of S01/S02 with the first of S02/S03 — tree bend and rain density must match. <!-- gate: human-only -->
- Finn's lean must visibly trail the tree bend (same gust, later peak) — the spring lag is the lesson. <!-- gate: human-only -->
