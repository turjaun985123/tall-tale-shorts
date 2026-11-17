# ex04 — bridged scene transcription (v7 P2, Seat 6, disposition CD-1)

`s01..s03.scene.json` transcribe `../src/shots.ts` (Seat 2's ex06
method; see ex01's README for the shared conventions).

What is exact (measured, not eyeballed):

- Segments from `cut()` (0 / 4.192 / 9.658; durations 4.192 / 5.466 /
  4.633; film 14.291 s).
- Both characters' segment-start states from the example's own
  weather composition evaluated in bun: `envClipState(SQUALL, t)`
  (S01/S02 starts: wind 0.3, rain 0; S03 start: wind 0.95, rain 0.8 —
  so Pip's S03 squash measures 0.048 = 0.02 + 0.035·0.8), Finn's lean
  = −2 − 7·`springResponse(gustDriver, t)` (lag 0.388 / 0.477 /
  0.605), the ear-flick at S01/S02 starts (before/at the blast anchor
  `L(1)` + 1.0 = 5.252 it contributes 0 headTilt at the sampled
  starts), and S03's `laughClip(−0.15)` overlay with mood `laugh`.
  Finn at (−0.8, 0, 0.6), Pip at (1.5, 0, 0), heights 1.75 / 0.5 m.
- The three planted trees stand at their staged positions
  (−4.5/−2.6 round, 3.8/−4 pine, 6.5/−2.6 round); their sway is a
  per-frame rotation in the TS staging and is not carried by scene
  v2 — the trees are present at rest pose.
- Cameras: the `shoot()` start/end eyes and constant looks, fovY 36.
  Post: the FIELD look with bloom 0.30 (this example's own FIELD).
- Cues: whoosh at `L(1)` + 0.4 = 4.652 g0.7 (S02); pop at
  `cut(2)` + 0.2 = 9.858 g0.5 (S03). S01 has no cues, as staged.
- Captions: 13 authored chunks (C2: median 1.04 s, 0% < 0.45 s,
  0 > 2.2 s, min fit 1.00); strips in `../assets/`.
- Rain is a 2D overlay drawn in `draw()` after the 3D frame in the
  TS staging; it has no scene-v2 form and is not transcribed (the
  weather STATE — wind/rain amounts — is what the states above
  carry, and what CHECKS.md's claims turn on).

Representative: golden light rig intensities/angle, sky/grass
parameters, the three cloud masses (the staging's cloud sprites at
their staged positions, drawn as flattened spheres).

## Re-stage (post-flip reconciliation, Seat 6 — M3 caption-zone)

P3's M3 caption-zone gate (strict) failed S02 only: Pip's face entered
the caption zone (y 1340–1550) from t=7.50 s as the shot's dolly
closed in (9 sampled frames). Ruled disposition: re-stage, never
exempt. S02's camera (base + both keys, eye and target) is lowered by
0.20 m — a pure translation, view direction unchanged — so Pip rises
in frame; her huddle, Finn's lean and the weather curve are untouched.
Measured with the telemetry projection: Pip's worst face-box bottom
in S02 falls from 1359 px to 1274 px (66 px clear of the zone top).
S01/S03 cameras are unchanged (they never entered the zone).
`../src/shots.ts` carries the identical change.
