# EX01 — CHECKS (integration render list)

Project: `library/examples/ex01-first-character/` → overlay `script.json`, `src/shots.ts`, `data/` onto a template copy.
Duration (estimate): **9.08 s**, 2 lines. Set: meadow, noon.

| Shot | At | Line | Render check |
|---|---|---|---|
| S01 | cut(0) = 0 | 0 | Wren stands centre-frame, garden behind. She must look ALIVE at rest: breath bob + gaze wandering (idle layer). No talk — line 0 is voice-over. | <!-- gate: human-only -->
| S02 | cut(1) ≈ 4.70 | 1 | Mouth moves with the words (talk loop, line 1 only). Wave peaks on "Hello". Mood happy. | <!-- gate: human-only -->

## Engine features exercised
- `characters.defineCharacter` / `instantiate` / registry freeze (def validated: `validateCharacterDef(wren) = []`, seat-verified)
- `cliplib.idleBreatheClip`, `cliplib.idleLookAroundClip`, `cliplib.makeTalkLoop`
- `gestures.waveHelloClip` (word-offset one-shot)
- `clips.mergePartials` layering (base → talk → gesture)
- `env.applyAtmosphere('noon')`, `world.meadow`, `shots.createShoot`

## QA pass criteria
- Canvas overflow: none. Continuity: one character, signature stable across both shots.
- S01: no mouth motion. S02: mouth CLOSED in the gaps between words. <!-- gate: human-only -->
- The wave's raised arm stays inside the canvas border strips at this framing. <!-- gate: human-only -->
