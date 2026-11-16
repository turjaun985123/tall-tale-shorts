# EX03 — CHECKS (integration render list)

Project: `library/examples/ex03-two-character-scene/` → overlay `script.json`, `src/shots.ts`, `data/` onto a template copy.
Duration (estimate): **12.92 s**, 3 lines. Set: meadow, noon.

| Shot | At | Line | Render check |
|---|---|---|---|
| S01 | cut(0) = 0 | 0 | Finn walks in (walk gait from the base controller) with the parcel painter in his right hand; Pip waits at frame right, watching him. | <!-- gate: human-only -->
| S02 | cut(1) ≈ 4.30 | 1 | The delivery. On "parcel": Finn's arms rise into the carry (0.25 s blend). On "butterfly": the gasp preempts — shock face + squash — then the carry RESUMES at its re-grip pose. Finn's mouth runs the talk loop; Pip listens: gaze on Finn, phrase-end blinks, micro-nods; her face goes awe on "butterfly". | <!-- gate: human-only -->
| S03 | cut(2) ≈ 8.54 | 2 | Pip nods her promise (happy). Finn's rig has settled to idle breathing; the parcel is still held. | <!-- gate: human-only -->

## Engine features exercised
- `control.evaluatePriorityRig`, `control.locomotionController`, `control.locomotionAnchors`, `control.validatePriorityRig` (build-time throw)
- Bands idle < locomotion < interact < react; word-anchored priority states; preempt + mid-action resume
- `locomotion.walkCycle` / `runCycle` as ClipSet ClipFns; project-authored `ClipDef` (carry)
- `cliplib.idleBreatheClip`, `cliplib.startleClip`, `cliplib.makeTalkLoop`, `cliplib.nodClip`
- `dialogue.listenerTrack`; `face.combineFace` + `face.expressionTrack`
- Held-prop painter swap on the carry window (`PROPS.parcels`)

## QA pass criteria
- Canvas overflow: none. Continuity: both characters' signatures stable; Pip's scale (0.5 m) reads against Finn everywhere. <!-- gate: human-only -->
- The gasp must NOT restart the carry: after it, the arms are at the re-grip key, not the entry key. <!-- gate: human-only -->
- Pip's mouth stays shut through line 1; Finn's mouth closes between phrases. <!-- gate: human-only -->
- Seat-verified numerics (bun, no render): rig validation `[]`; carry @ anchor+0.6 → armR [40,−30], mood happy; gasp @ anchor+0.55 → mood shock, squash ≈ 0.029; resumed carry → armR [46,−34].
