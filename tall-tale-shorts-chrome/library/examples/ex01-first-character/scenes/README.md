# ex01 — bridged scene transcription (v7 P2, Seat 6, disposition CD-1)

`s01..s02.scene.json` transcribe `../src/shots.ts` into the
talerender-scene v2 format so `scripts/examples_gate.py`'s strict leg
(bridge build + `CAP_CHECK=strict RENDERER=native` telemetry check)
can execute on this example. The transcription REPRESENTS the
staging; it does not redesign it. Method is Seat 2's ex06 method.

What is exact (measured, not eyeballed):

- Segment ids, `at`, durations and line assignment from `shots.ts`
  `cut()` over `data/lines.json` (0 / 4.697; durations 4.697 / 4.380;
  film 9.077 s).
- Character position (Wren at (0, 0, 0.5), height 1.62 m from
  `WREN_DEF`) and segment-start states: the template core's own clip
  functions evaluated exactly as `shots.ts` composes them
  (`mergePartials(idleBreatheClip, idleLookAroundClip)` for S01;
  idle + `makeTalkLoop` (line 1) + `waveHelloClip(t − Wd('Hello',1))`
  for S02), via a bun extractor over the scaffolded project.
- Cameras: fovY 36 (`camera(36)`); eye keys are the `shoot()` call's
  own start/end eye values, target its look value, per segment.
- Cues at absolute film times, from `shots.ts`: whoosh 0.05 g0.4;
  pop at `Wd('Hello',1)` = 4.757 g0.5 (declared as anchor `hello1`).
- Post: the FIELD look (`bloom 0.25, aperture 0.001, maxblur 0.007`).
- Captions: the film's 7 chunks (authored `caps` in `../script.json`,
  C2-measured: median 1.14 s, 0% < 0.45 s, 0 > 2.2 s, min fit 1.00),
  each with its rasterised strip in `../assets/cap_NNN.png` (PIL
  recipe from talerender `tools/captions/gen_caption_strips.py`,
  template `fonts/Inter-Black.otf`).

What is representative (dressing, per the ex06 precedent): the noon
light rig's exact intensities, the sky/grass texture parameters, and
the two garden bushes. Wren's look omits `hairCol` — the scene v2
look carries no hair-colour field; her cap/scarf colours are exact
from `WREN_DEF`.
