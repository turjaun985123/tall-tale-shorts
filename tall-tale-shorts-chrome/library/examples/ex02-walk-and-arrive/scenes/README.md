# ex02 — bridged scene transcription (v7 P2, Seat 6, disposition CD-1)

`s01..s02.scene.json` transcribe `../src/shots.ts` (Seat 2's ex06
method; see ex01's README for the shared conventions).

What is exact (measured, not eyeballed):

- Segments from `cut()` (0 / 4.086; durations 4.086 / 4.885; film
  8.971 s).
- Finn's segment-start states AND positions from the example's own
  `locomotion()` driver evaluated in bun: S01 = `DRIVE(0)` (accel
  segment, mood `determined`, at (−4.4, 1.2)); S02 = the resting
  frame `DRIVE(driveDur + 0.01)` (at (−0.799, 1.2)) under
  idle + `poseClipFn('read', 2.6)` at lt 0 + `nodClip(t − Wd('Home',1))`,
  mood `puzzled` (segment start precedes the word).
- Cameras: S01 is the tracking camera — eye/target keys are the
  driver's start and resting positions under the shot's fixed offset
  (−1.5, 1.7, 5.9) / look rule; S02 keys are the `shoot()` start/end
  eyes with its constant look. fovY 36 throughout.
- The signpost stands at its staged position (driver end + 1.0 m,
  z 0.7); its board is geometry only — the lettering is a canvas
  painter in the TS staging and has no scene-v2 text form.
- Cues: whoosh 0.05 g0.4; pop at `cut(1)` = 4.086 g0.45. Anchor
  `home1` = `Wd('Home',1)` = 5.553 declared in S02.
- Captions: 8 authored chunks (C2: median 1.02 s, 0% < 0.45 s,
  0 > 2.2 s, min fit 1.00); strips in `../assets/`.

Representative: noon light rig intensities, sky/grass parameters,
signpost timber colours.
