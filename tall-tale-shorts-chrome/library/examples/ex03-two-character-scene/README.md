# EX03 — Two-Character Scene: The Parcel

**Teaches: control priorities + dialogue listener behaviour** — `core/control.ts`'s PriorityRig, `core/dialogue.ts`'s listenerTrack, `core/face.ts` layering.

## The story
Finn carries a parcel across the meadow (line 0), delivers his line to Pip (line 1 — on camera: "careful, a butterfly lives inside"), and Pip promises not to peek (line 2).

## What to look at in the code
- `FINN_RIG` — a **PriorityRig**: the locomotion controller (idle ⇄ walk ⇄ run) is the base; two priority states ride over it in **bands** — `carry` (interact) engages on the word "parcel"; `gasp` (react, `startleClip`) engages on "butterfly" and **preempts** the carry. Because every clip plays on its own clock from entry, the carry **resumes mid-action** when the gasp ends — watch for the re-grip key, not a restart.
- `validatePriorityRig(FINN_RIG, FINN_CLIPS)` runs at module load and throws on a dangling clip id — the loud half of the contract. (Seat-verified: it returns `[]`, the carry engages with armR [40,−30], the gasp peaks at mood `shock`, and the resumed carry is at its [46,−34] re-grip key.)
- One clip is **project-authored data** (`CARRY_DEF`, a plain ClipDef) — authoring clip data is using the frozen contract, not new engine code.
- Position is still the shot's job (`finnX` lerp): the rig owns the POSE, never the placement (ΔC-6).
- **Pip's listening** is `listenerTrack(speakerWords, { dir: -1 })`: gaze held on Finn, blinks at his phrase ends, micro-nods after each phrase. Her expression arc (neutral → awe → happy) layers OVER it via `combineFace` — expression last, per face.ts's ordering rule. Her mouth never opens: she is not the speaker.

## Run it
Copy `script.json`, `src/shots.ts` and `data/` into a fresh template copy, then the usual pipeline. The shipped `data/` is estimate.py output.

## Honest limits
- The gasp's startle peaks ~0.45 s after the "butterfly" anchor (startleClip's hit offset) — by design; the anchor is the word, the hit is the reaction's peak.
- Pip's placement and Finn's path are hand-staged; ex02 teaches the driver that would own Finn's root motion in a longer scene.
