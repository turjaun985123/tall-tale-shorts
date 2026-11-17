# ex07 — bridged scene transcription (v7 P2, Seat 6, disposition CD-1)

`s01..s03.scene.json` transcribe `../src/shots.ts` (Seat 2's ex06
method; see ex01's README for the shared conventions), with ONE
disclosed convention choice, recorded here rather than hidden:

- S01 carries its segment-START state, as everywhere else.
- S02 and S03 are TRANSITION segments (a fall into a held lie; a
  kneel descent into a held kneel). They carry their segment-END
  states — the held states that fill most of each segment (the lie:
  2.16 s of the 3.90 s segment, and its final state) and the states
  this example exists to prove. A segment-start transcription of
  S02 would bridge the pre-trip gait and the strict check would
  never execute on the held lie at all — the D4 claim would be
  unexecuted in a new costume. The transient states (gait, stumble,
  tip, descent) are canvas-clean by Seat 3's scale matrix and are
  not what CHECKS.md asserts.

What is exact (measured, not eyeballed):

- Segments from `cut()` (0 / 4.032 / 7.935; durations 4.032 / 3.903 /
  5.136; film 13.071 s).
- S02 Finn = `tripFall` evaluated at the segment end: lean 82°,
  armL [150, 20], armR [138, −30], mood `dizzy` — the D4 held lie
  itself, at the trip's end position (−1.05 + `rootOffsetM` dx
  0.085 = −0.965, 0, 0.8), tail at idle sway. The trip spot sits
  LEFT of centre on purpose: a dir:+1 fall needs ~1.8 m of frame
  to land in — the first transcription placed it at −0.2 and the
  binary's overflow audit measured the lie 681 units past the
  right edge (the head out of frame); the staging, not the state,
  was wrong, and `shots.ts` now teaches the room rule. Pre-fix this state
  painted up to ~370 stage units past the canvas edge (Seat 3's
  matrix: 38/58 poses over at 0.5 m/kid, 40/58 adult); post-fix the
  TS painter's canvas audit passes on it. KNOWN GAP (P2 Seat 6,
  finding p2-06): the native binary's painter does not yet carry
  the re-anchor, so its film telemetry still reports this state as
  CANVAS OVERFLOW (681 units, position-independent) and ex07's
  strict leg cannot go green until the talerender painter ports
  `solveCanvasAnchor`. The claim in CHECKS.md stands unmarked —
  the gate's FAIL on this example is the honest verdict until
  the parity fix lands.
- S03 Finn = `kneelClip` evaluated past its duration (settled):
  legs `kneel`, kneelSide 1, kneelDepth 1, armL [48, −58] (hand to
  the raised knee), armR [26, −10], with the berry back in hand
  (`holdR` plate, as staged for lt > 1.5).
- Tail/ear channels are in the states as composed: S01 tailSegs
  stream from the gait's phase/speed; S02/S03 tailSegs are the idle
  sway; earA is 0 at the sampled starts/ends (the flicks are
  mid-segment, anchored at `berry0` = 3.520 and `thank2` = 11.326 —
  both declared as scene anchors).
- Cameras: the `shoot()` start/end eyes and constant looks, fovY 36;
  post is the FIELD look (bloom 0.25).
- Cues: whoosh 0.05 g0.4; thud at the clip's own fall-impact event
  (cut(1) + 0.9 + 0.84 = 5.772) g0.85; pop at `Wd('thank',2)` g0.45.
- The berry plate is ex06's berry raster (same prop, #B5372E),
  declared via `holdR` + generator texture + the scene `assets`
  map, per the ex06 apple precedent.
- Captions: 12 authored chunks (C2: median 1.11 s, 0% < 0.45 s,
  0 > 2.2 s, min fit 1.00); strips in `../assets/`.

Representative: noon light rig intensities, sky/grass parameters,
the meadow bush.

## Re-stage (post-flip reconciliation, Seat 6X — M3 caption-zone)

P3's M3 caption-zone gate (strict) failed S02/S03 on Pip's face sitting
in the caption zone (y 1340–1550) on caption-visible frames — the same
defect class Seat 6 re-staged in ex03/ex04/ex06. Ruled disposition:
re-stage, never exempt. The fix is a pure camera translation: S02's
and S03's eye and target (base + both keys) are lowered by 0.25 m,
view direction unchanged, so both characters rise in frame while
ground contact, positions, states and beats are untouched. Measured
with the telemetry projection (plane → fig → face fractions, 0.25 s
cadence): Pip's face-box bottom falls from 1406 px (S02) to 1287 px —
53 px clear of the zone top — and from 1381 px (S03) to 1252 px —
88 px clear; worst zone-overlap fraction 0.41 / 0.55 → 0. Finn's face
stays mid-frame (worst bottoms 880 / 815 px). S01's camera is
unchanged (Pip already clear: bottom 1282 px). `../src/shots.ts`
carries the identical camera change, so this transcription still
represents the staging exactly. Note: the KNOWN GAP paragraph above
is pre-flip history — on the reconciled tree the shipped binary's
telemetry prints `CANVAS OVERFLOW: none` for this film (the B-1 leg
is closed; Seat 6, finding rec-06), and with this re-stage the strict
check passes in full.
