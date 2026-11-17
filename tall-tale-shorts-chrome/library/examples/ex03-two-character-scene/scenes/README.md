# ex03 — bridged scene transcription (v7 P2, Seat 6, disposition CD-1)

`s01..s03.scene.json` transcribe `../src/shots.ts` (Seat 2's ex06
method; see ex01's README for the shared conventions).

What is exact (measured, not eyeballed):

- Segments from `cut()` (0 / 4.298 / 8.542; durations 4.298 / 4.244 /
  4.381; film 12.923 s).
- Both characters' segment-start states from the priority rig itself
  (`evaluatePriorityRig` with the example's `FINN_RIG`/`FINN_CLIPS`
  replicated verbatim, the talk loop, and Pip's
  `listenerTrack`+`expressionTrack` face), evaluated in bun exactly
  as `shots.ts` composes them. Cross-check: S03's resumed-carry state
  measures armL/armR [46, −34] with mood happy — the CHECKS.md
  seat-verified numerics, reproduced. Finn's x per segment is the
  shot's own `finnX(t)` lerp (−2.6 / −1.626 / −0.565); Pip stands at
  (0.55, 0, 0.2), 0.5 m.
- Cameras: the `shoot()` start/end eyes and constant looks, fovY 36.
- Cues: whoosh 0.05 g0.4; pop at `Wd('butterfly',1)` = 6.961 g0.55;
  pop at `cut(2)` + 0.5 = 9.042 g0.4. Anchors `parcel1` = 5.341 and
  `butterfly1` = 6.961 declared in S02.
- The parcel: at S03's start Finn's staged state carries
  `holdR: PROPS.parcels` — a canvas painter prop, which scene v2
  cannot carry as a function. Following ex06's apple precedent it is
  declared as the rasterised plate `../assets/parcel.png` (drawn in
  the painter's own colours #C8935A/#B9844E/#D3A26A, origin
  −115/−224 spanning the painter's rects), a generator texture
  declaration in S03, and the scene `assets` map. S01/S02 segment
  starts precede the carry window, so no state there carries it —
  which matches the code (the CHECKS.md S01 prose mentions the
  parcel in hand; the code's carry window opens in line 1, and the
  transcription follows the code).
- Captions: 12 authored chunks (C2: median 1.06 s, 0% < 0.45 s,
  0 > 2.2 s, min fit 1.00); strips in `../assets/`.

Representative: noon light rig intensities, sky/grass parameters.

## Re-stage (post-flip reconciliation, Seat 6 — M3 caption-zone)

P3's M3 caption-zone gate (strict) failed S02/S03 on Pip's face sitting
in the caption zone (y 1340–1550) on caption-visible frames. Ruled
disposition: re-stage, never exempt. The fix is a pure camera
translation: every shot's eye and target (base + both keys) are
lowered by 0.30 m, view direction unchanged, so both characters rise
in frame while ground contact, positions, states and beats are
untouched. Measured with the telemetry projection (plane → fig →
face fractions): Pip's worst face-box bottom across the film falls
from 1421 px (S03 end) to 1293 px — 47 px clear of the zone top;
Finn's face stays mid-frame (worst bottom 883 px). `../src/shots.ts`
carries the identical camera change, so this transcription still
represents the staging exactly.
