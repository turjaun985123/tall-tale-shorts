# EX05 — CHECKS (integration render list)

Project: `library/examples/ex05-camera-story/` → overlay `script.json`, `src/shots.ts`, `data/` onto a template copy.
Duration (estimate): **13.13 s**, 3 lines (2 shots: the exterior spans lines 0–1). Sets: meadow + `props.house` (golden); `world.interior` (home preset).

| Shot | At | Lines | Render check |
|---|---|---|---|
| S01 | cut(0) = 0 | 0–1 | Arc establish around Finn → push-in (framing tightens medium → mediumClose, both solver-set) → pan-follow as he walks to the door, camera leading him. He arrives AT the door as line 1 ends. | <!-- gate: human-only -->
| S02 | cut(2) ≈ 9.02 | 2 | **THE MATCH CUT**: Finn's head must sit at the same screen position and scale as the last exterior frame — freeze both frames and compare. Then a slow 15% push with focus racking from Finn's distance to the closer distance; the keeper ladles (idle) at frame left. | <!-- gate: human-only -->

## Engine features exercised
- `cinema.arcMove`, `cinema.pushIn`, `cinema.panFollow`, `cinema.camForScale` (medium/mediumClose scale table)
- `cinema.mergeCamPartial`, `cinema.toRigFrame` (+ focus channel into `shoot`)
- `cinema.planMatchCut` with `keepScale` (screen-position + scale continuity across a set change)
- `cinema.evalCamClip` + `CamClipDef` data (cam keys with moveSecs, focus channel track)
- `locomotion.walkCycle` gait state under the follow; `cliplib.poseClipFn('listen')`

## QA pass criteria
- Canvas overflow: none.
- Match-cut measurement: head-centre screen position in the last S01 frame vs first S02 frame — within a few % of frame width; head size within ~5%. <!-- gate: human-only -->
- No camera pop at the arc→push or push→follow segment boundaries (positions are continuous by construction; verify). <!-- gate: human-only -->
- Focus rack must be visible on the keeper↔Finn depth difference by S02's end. <!-- gate: human-only -->
