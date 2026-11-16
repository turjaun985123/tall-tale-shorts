# EX02 — CHECKS (integration render list)

Project: `library/examples/ex02-walk-and-arrive/` → overlay `script.json`, `src/shots.ts`, `data/` onto a template copy.
Duration (estimate): **8.97 s**, 2 lines. Set: meadow, noon. Signpost at the driver's end point + 1.0 m.

| Shot | At | Line | Render check |
|---|---|---|---|
| S01 | cut(0) = 0 | 0 | Finn accelerates from a standstill (no pop into motion), cruises, and decelerates into a stop with a slight skid settle — one continuous driver. Camera tracks at a fixed offset; feet must not skate during the steady segment. | <!-- gate: human-only -->
| S02 | cut(1) ≈ 4.64 | 1 | He is STOPPED before he reads. Head/gaze down at the sign (read pose), mood puzzled → happy + a nod exactly on "Home". | <!-- gate: human-only -->

## Engine features exercised
- `locomotion.locomotion` / `locoDuration` (accel + steady + decel/skid segments; narration-budgeted durations)
- `LocoFrame` application idiom (`f.at` → `Toon#at`, `f.state` → `Toon#set`)
- `cliplib.poseClipFn('read')`, `cliplib.nodClip`, `cliplib.idleBreatheClip`
- `props.signpost`, `world.meadow`, `env.applyAtmosphere('noon')`

## QA pass criteria
- Canvas overflow: none. The stop must read as a stop: no residual bob-cycle walking in S02. <!-- gate: human-only -->
- Skid: a small forward ring/settle at the stop, not a slide. <!-- gate: human-only -->
- Signpost text legible in S02 framing; Finn's read gaze points at it, not at the camera. <!-- gate: human-only -->
