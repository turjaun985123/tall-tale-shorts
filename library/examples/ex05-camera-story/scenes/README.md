# ex05 — bridged scene transcription (v7 P2, Seat 6, disposition CD-1)

`s01..s02.scene.json` transcribe `../src/shots.ts` (Seat 2's ex06
method; see ex01's README for the shared conventions).

What is exact (measured, not eyeballed):

- Segments: S01 at `cut(0)` = 0 spanning lines 0–1 (duration 8.941 =
  `cut(2)`), S02 at `cut(2)` = 8.941, duration 4.194; film 13.135 s.
- Cameras evaluated from the example's own cinema composition in
  bun: S01 keys are `extCamAt(0)` (arc start: pos
  (−5.604, 1.6, 6.122), look (−3.2, 0, 2.2)) and `extCamAt(extDur)`
  (follow end: pos (3.8, 1.35, 0.1), look (4.9, 0.85, −3.6)) — the
  arc→push→follow chain's own endpoints. S02 keys are the match-cut
  plan itself: `planMatchCut`'s solved incoming pose (pos
  (1.948, 2.581, 1.092), look (0.964, 0.903, −2.188)) and the
  `INSIDE_PUSH` CamClipDef evaluated at 3.4 s (pos
  (1.791, 2.413, 0.568), same look). S02's post focus is the clip's
  measured focus at segment start (3.814); the rack to 3.241 at
  3.4 s is a channel the scene camera keys do not carry — recorded
  here, not hidden.
- States: Finn outside at START (−3.2, 0, 2.2), idle at lt 0 (the
  walk begins at pushEnd); Finn inside at FINN_IN (0.9, 0, −2.4)
  under idle + `poseClipFn('listen', 3)` at lt 0; the keeper at
  (−1.6, 0, −3.4) under idle (intensity 0.8). All evaluated in bun
  as `shots.ts` composes them. The keeper is the registry's generic
  `adult` (empty look) — her scene look is the castsheet base
  figure's colours, since scene v2 requires a look.
- The cottage stands at its staged transform (6.8, 0, −6.5),
  rotY −0.5, in its staged colours (walls #F2E6CF, roof #B5553C,
  door #3C6FB6); its roof is a 4-segment cone where the TS prop
  builds a prism — representative geometry, exact placement.
- Cues: whoosh 0.1 g0.4 (S01); pop at `cut(2)` + 0.05 = 8.991 g0.45.
- Captions: 11 authored chunks (C2: median 1.04 s, 0% < 0.45 s,
  0 > 2.2 s, min fit 1.00); strips in `../assets/`.

Representative: golden light rig, sky/grass parameters, interior
walls/table geometry (the `world.interior` home preset's room,
reduced to its load-bearing surfaces).
