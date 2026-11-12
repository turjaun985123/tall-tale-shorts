# CAMERAS — transitions, movement discipline, and the distance rule

When to cut, when to move, and how far away the camera has to be. The named
shot helpers (smashIn, slowPush, whipPan, …) join this doc when the camera
seat's `core/shots.ts` lands; the rules below govern any shot code today.

## The distance rule (learn this before blocking a single shot)

The frame is vertical and the horizontal field of view is narrow: at
**fov 36 the horizontal FOV is ≈ 20.7°**. The consequence the audit kept
paying for: **a 10 m object needs 25–30 m of camera distance to read** in
frame. A wide set piece placed at conversational distance fills the frame
edge-to-edge and reads as a flat slab, not a place. Block wide objects
(buildings, aircraft, trains) at backdrop distance, or narrow the object —
do not discover this on the QA sheet. Wider fov buys width at the cost of
distortion; distance is the honest fix.

## Transition rules — when to cut, when to move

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
are reviewer + rubric judgements backed by the sheet. A framing check —
project the subject's bounding box to screen space and warn when it exceeds
the frame or falls under 15 % of frame height — is specced for capture
check with the camera seat's build; until it lands, framing is a sheet
review duty (qa-gates Gate 3).
