# CAMERAS — transitions, movement discipline, and the distance rule

When to cut, when to move, and how far away the camera has to be. The named
shot helpers live in `core/shots.ts` (the template's `src/shots.ts`
re-exports them); the catalog below is the contract, and the rules after it
govern how the moves are used.

## The named shots (SHOT_CATALOG, core/shots.ts)

Every helper returns a `RigFrame { pos, look, fov? }` to feed `shoot()`.
Distances are camera→subject metres from the catalog; `anchor: word` means
the move completes exactly on its `Wd()` word (built on `anchored()`).

| catalog name | helper | use it for | dist | fov |
|---|---|---|---|---|
| hook-smash-in | `smashIn(from, to, look, lt, landSecs = 0.5)` | the hook; the punchline return (max 2×/film) | 3.5–9 | 36–44 |
| slow-push | `slowPush(from, to, look, k)` | explanation / intimacy build — the serious default | 4–5.5 | 36–44 |
| whip-pan | `whipPan(centre, radius, height, a0, a1, lt, dur = 0.25)` | intra-line change of place, one continuous space | 4–7 | 44–55 |
| dolly-reveal | `reveal(from, to, lookFrom, lookTo, t, wordAt, dur = 0.55)` | a hidden person/thing revealed **on its word** | 3–5 | 36–50 |
| punch-in | `punchIn(from, to, at, t, wordAt, dur = 0.28)` | the biggest reveal / the punchline word | 2.2–5 | 36 |
| over-shoulder | `overShoulder(fg, target, opts)` | dialogue / confrontation (fg cropped at the lower corner) | 2.5–5 | 44–55 |
| dutch | `dutch(deg = 5)` → spread `{ roll }` into the look | unease / a lie / the villain — never hook or punchline, ≤2×/film | — | — |
| orbit | `orbitShot(centre, k, { radius, height, swing, from })` | wonder / a new place / scale | radius 4.5–7 | 36–44 |
| crane-down | `craneDown(from, to, lookFrom, lookTo, k)` | establishing hook that lands on the subject (6 m → 1.7 m) | 4–9 | 40–48 |
| crane-up | `craneUp(from, to, lookFrom, lookTo, k)` | endings / scale — the loop-return finale (T7) | 4–9 | 36–44 |
| reaction-cut-in | `cutIn(subj, faceY, camPos, opts)` | the listener's answer face after a reveal — a CUT, not a move | 2.2–3.0 | — |
| wide-gag | `wideGag(centre, camPos, k, { fov })` | deadpan wide; falls, chases, scale jokes taken whole | 7–11 | 55–65 |

Helpers under the catalog: `anchored(t, wordAt, dur = 0.3, curve = snap)`
(progress that completes exactly on a word), `headY(heightM)` (a standing
figure's face height, for `cutIn`), and `ShotLook.roll` (degrees; the
dutch mechanism — `shoot()` applies it to the camera).

All twelve are registered in `library/index.json` (kind `shot`) with
copy-paste snippets — the index holds a 13th `shot` entry, `anchored`,
the helper the catalog shots are built on.

## The distance rule (learn this before blocking a single shot)

The frame is vertical and the horizontal field of view is narrow: at
**fov 36 the horizontal FOV is ≈ 20.7°**. The consequence the audit kept
paying for: **a 10 m object needs 25–30 m of camera distance to read** in
frame. A wide set piece placed at conversational distance fills the frame
edge-to-edge and reads as a flat slab, not a place. Block wide objects
(buildings, aircraft, trains) at backdrop distance, or narrow the object —
do not discover this on the QA sheet. Wider fov buys width at the cost of
distortion; distance is the honest fix. Likewise for two-shots across a
dining table (`x ≈ ±0.46 m`), stand walk-in characters inside `x ≈ ±0.55 m`
clear in front of the table (`z` ahead of the table's front apron) and
open `fov` to `50–58°` or widen camera distance so neither actor is
half-sliced on the 9:16 side borders.

## Transition rules — when to cut, when to move

**Continuous camera travel (v7.1).** A new shot is still a direct cut by
default. When adjacent beats share geography, author `transitionIn` on the
incoming shot to render a camera journey through a shared connector world.
This is a real 3D camera move, not a dissolve between two finished frames.
Use it for a doorway, corridor, street, tracking move, foreground occlusion,
or a motivated visual bridge such as pushing into a photograph. For unrelated
places or time jumps, keep the cut; do not pretend two independent sets are
one continuous space.

`CameraPathKey` in `core/transitions.ts` describes normalized route time and
camera poses (`pos`, `look`, optional `fov`, `focus`, `roll`). The sampler
uses a smooth Hermite path with eased starts/ends. The incoming shot's
`transitionIn.draw(pose, progress, lt, d, t, blit)` must render the connector
world at that sampled pose; after `duration`, the incoming shot's normal draw
takes over. Plan the route endpoint to match the incoming shot's camera start
and aim, and plan the previous shot's ending frame to motivate the route's
entry. The route callback owns the world and character continuity; the engine
cannot infer geometry or move between unrelated THREE scenes for you.

```ts
const route = {
  duration: 1.4,
  path: [
    { at: 0, pose: { pos: [0, 1.7, 4], look: [0, 1, 0] } },
    { at: 0.55, pose: { pos: [0, 1.7, 1], look: [0, 1, -3] } },
    { at: 1, pose: { pos: [0, 1.7, -2], look: [0, 1, -5] } },
  ],
  draw: (pose, _progress, _lt, _d, _t, blit) => {
    // Render the shared hallway/doorway set with `pose`, then call blit().
  },
};
const nextShot = { id: 'inside', at: cut(4), note: 'track through doorway', transitionIn: route, draw: drawInterior };
```

`node tools/capture.mjs check` lists each camera travel's time span and key
count. Review frames at the route start, midpoint, and endpoint with `frames`;
the timing check cannot judge whether the camera path, actor motion, lighting,
or endpoint composition is visually continuous.

**T1 · Cut on the beat.** Shot boundaries sit at `cut(i)` — the line's start
minus 0.06 s. A cut inside a line happens only at a `Wd()` anchor: a reveal
or a reaction. If a shot boundary is at neither, it is in the wrong place.
*Check:* compare OP.shots() times against data/lines.json starts and the
shot's Wd() anchors in the source.

**T2 · Every move has a named intent.** A shot's note names its intent, and
the move is the catalog move for that intent: push-in = reveal or intimacy,
pan/track = follow, crane = scale, orbit = wonder, wide = deadpan. A move
whose intent cannot be named is decoration — cut it (hold the frame) or
re-block the shot. *Check:* read each shot's note against its camera code;
the rubric scores the match.

**T3 · THE DRIFT BAN. The camera never moves at a constant rate.** The k
that reaches shoot() or any rig must come from camK, or from an ease with
zero slope at both ends (smootherstep / eio family), or from an anchored /
snap helper with a hold after arrival. Raw `lt / d` (or an un-eased clamp of
it) driving the CAMERA is a defect, full stop — it is the single most
reliable tell of AI slop in this format. Subjects may move linearly
(walkers, trains — their physics is linear); the ban is on the camera.
Named exceptions: whipPan (its snap IS the move, ≤ 0.3 s, hold after) and
tracking a moving subject (the subject supplies the energy; the camera
still eases via camK). *Check:* grep the shots source for every shoot() /
rig call and classify the k argument by eye; a linear k is a finding.

**T4 · Holds are part of the move.** Because of T3, the camera is at rest
when a shot opens and when it closes; an action peaking on its word
(beatStart / anchored) then holds 6–10 frames with the camera still.
A shot that is still travelling when it cuts away feels unfinished.
*Check:* camK hold ≥ 0.1 at both ends (the default) or an equivalent
ease; inspect the sheet's first/last tiles of the shot.

**T5 · Emphasis is rationed.** At most ONE dollyZoom per film. punchIn only
on reveal or punchline words. dutch on at most 2 shots, never the hook or
the punchline. smashIn at most twice (hook + punchline return). When
everything is emphasised, nothing is. *Check:* count helper uses in the
shots source — mechanically countable.

**T6 · A reveal earns a reaction.** The film's biggest reveal is followed,
within one line, by a reaction cut-in on the listener's face. The laugh (or
the gasp) lands on the face, not on the next line of narration.
*Check:* shot-list audit against the script's reveal beat; the rubric
requires the cut-in to exist at its top level.

**T7 · The last shot returns to the first.** The final shot restages the
opening shot's set, camera position and subject placement (the loop rule) —
usually the opening helper with its endpoints reversed, or a craneUp out of
the opening framing. *Check:* compare the sheet's first and last tiles.

**Cut vs move, decided:** new place or new time → CUT (whipPan only when
the space is continuous and the beat is comic). New clause, same place →
move (slowPush) or cut-in. A reveal → anchored MOVE (reveal / punchIn),
never a cut: the eye must travel to the thing. A reaction → CUT (cutIn):
cuts land instantly; pans hunt. A gag the audience must take in whole →
wideGag and restraint.

*Machine-checkability, honestly labelled:* T1 and T5 are countable from
source + timing data; T3 is grep-classifiable by a reviewer; T2/T4/T6/T7
are reviewer + rubric judgements backed by the sheet. The framing check
**has landed** in capture check: every subject's drawn-figure box is
projected to screen space on each check sample, and the check prints
`FRAMING (warning)` when it exceeds the frame or falls under 15 % of
frame height, plus caption-zone / safe-area warnings and a thirds
advisory — all summarised in the `COMPOSITION:` line. These are
WARN/ADVISORY only, never part of the CHECK verdict; framing *judgement*
remains a sheet review duty (qa-gates Gate 3).

## v6 camera clips (`core/cinema.ts`, CamClipDef system)

The registered shot-kind camera clips: `pushIn`, `pullOut`, `tiltReveal`,
`arcMove`, `panFollow`, `handheld`, `whipPanMove`, `rackFocus` (the real
BokehPass focus channel, not a blur fake), `focusPullScale`,
`attentionCue`, `planMatchCut`. Each is data: a from/to pose pair, a
duration and the house move curve — compose them per shot, never hand-roll
a camera path. From `core/motion.ts`, the `trackAhead` rig leads a moving
subject (camera holds the subject's frame position while the world
streams past); its sibling rigs `crane`, `dollyZoom` and `orbit` are
registered as shots too. The distance rule above is `distForHeight`'s
derivation — at fov 36 a 10 m subject at 0.55 frame height sits 27.98 m
out; when in doubt, compute, don't guess.
