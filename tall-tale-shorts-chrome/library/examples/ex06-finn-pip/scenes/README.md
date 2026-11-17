# ex06 — bridged scene transcription (v7 P2, Seat 2, disposition CD-1)

`s01..s05.scene.json` transcribe `../src/shots.ts` into the
talerender-scene v2 format so `scripts/examples_gate.py`'s strict leg
(bridge build + `CAP_CHECK=strict RENDERER=native` telemetry check)
can execute on this example. The transcription REPRESENTS the staging;
it does not redesign it.

What is exact (measured, not eyeballed):

- Segment ids, `at`, durations and line assignment from `shots.ts`
  `cut()` over `data/lines.json` (0 / 5.042 / 8.569 / 12.574 / 17.11;
  durations 5.042 / 3.527 / 4.005 / 4.536 / 5.312; film 22.422 s).
- Character positions, heights (Finn 1.75 m, Pip 0.5 m) and
  segment-start states: the template core's own clip functions
  (`locomotion`, `handoff`, `chainActing`, `poseClipFn('listen')`,
  `trembleClip`, `hop`, …) evaluated at each segment's first frame,
  exactly as `shots.ts` composes them — e.g. Pip's S02 state is the
  trembling sit with `sitOn: 0.44` (the fallen log's `seatY`), Finn's
  S04 state is `PAIR.a(0)` with `holdR` on the apple plate (holder at
  pair t=0 is `a`), Pip's S03/S04 x is `0.55 + 330·PAIR_UNIT_M = 1.137`.
- Cameras: fovY 36 everywhere (`camera(36)`); eye/target keys are the
  shot code's own start/end values (slowPush / dolly / craneUp /
  follow-cam endpoints; S01's follow cam is keyed at the DRIVE start
  and clamped end positions).
- Cues at absolute film times, from `shots.ts`: whoosh 0.05 g0.4;
  pop at `Wd('cry',1)` = 8.157 g0.5; two pops at 16.546 g0.35 (the
  DROP impact and bounce events share a timestamp in `shots.ts` and
  each authors a cue); whoosh at `Wd('flew',4)` = 20.676 g0.6.
- Post: the FIELD look (`bloom 0.25, aperture 0.001, maxblur 0.007`).
- Captions: the film's 21 chunks (authored `caps` in `../script.json`),
  each with its rasterised strip in `../assets/cap_NNN.png` (PIL
  recipe from talerender `tools/captions/gen_caption_strips.py`,
  template `fonts/Inter-Black.otf`).

What is representative (dressing, per the Lighthouse Cat transcription
precedent): the noon light rig's exact intensities, the sky/grass
texture parameters, and the set dressing geometry — treeLine
(46 wide, 3 rows, seed 7 at z=−18) is drawn as six pines, underbrush
(22 blobs, seed 3 at z=−4.5) as three, the meadow as a ground disc.
The fallen log (len 3.2, r 0.26, at (1.9, 0, −1.2), rotY 0.4) and the
pond (r 2.6 at (−4.8, 0, −3.2)) carry their exact staging transforms,
since the log's seat is load-bearing for S02.

The apple plate is declared three ways, each for a different
consumer: Finn's S04 `holdR` carries it with its origin (−90/−90, the
hand-plate precedent) — the bridge derives `plates.json` from that
declaration; the S04 scene's `textures` declares it as a generator
texture (`solid #B5372E`, the berry prop's colour), which is what the
scene-sequence validator requires of a held plate; and the scene's
`assets` map points the bridge at the rasterised plate PNG in
`../assets/apple.png` (180×180, drawn to the berry's colour), which
the bridge copies into `film/assets/` for the render path. The
telemetry cutout path resolves file plates only, so its samples note
the generator-declared plate and exclude its ink — the same outcome
class as Lighthouse Cat's lens-cloth.

Word anchors the staging reads (`Wd('cry',1)`, `Wd('flew',4)`) are
declared in scene data (`anchors` in s02/s05, `<word><line>` naming:
`cry1` 8.157, `flew4` 20.676) — the film data the bridge assembles
carries them, and the binary's legacy-anchor guard is satisfied by
the manifest's `driver: scene-sequence`, not by Onoda's anchor set.

## Re-stage (post-flip reconciliation, Seat 6 — M3 caption-zone)

P3's M3 caption-zone gate (strict) failed S03/S04/S05 on Pip's face in
the caption zone (y 1340–1550) on caption-visible frames. Ruled
disposition: re-stage, never exempt. The fix is camera-only, in
`../src/shots.ts` and transcribed here identically: S03 and S04 eye +
target (base + both keys) lowered by 0.25 m; S05's crane lowered by
0.30 m at its start key and 0.55 m at its end key (crane rise 1.45 m
retained, vs 1.70 m before). Positions, states, the handoff geometry
and every beat are untouched. Measured with the telemetry projection:
Pip's worst face-box bottom falls from 1397 px (S03) / 1389 px (S04)
/ 1465 px (S05) to 1266 / 1250 / 1281 px — 59–90 px clear of the zone
top at every sampled time.
