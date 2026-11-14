# The v6 intelligence layer — SKILL.md §5 item 5 in full

This file carries the full text of SKILL.md §5's **Animate with the v6 layer** step (moved here verbatim at v6 integration so SKILL.md stays a router under its 3,000-word budget; `tests/02/verify_docs.py` Scope A verifies every identifier below against the named modules). SKILL.md keeps the one-line pointers.

## Animate with the v6 layer

   Every v6 module evaluates to a
   partial toon state at a clip-local time; compose with
   `mergePartials` (layers apply in `LAYER_ORDER`: base → locomotion →
   action → acting → face), one merged set per character per frame.
   All of it is a pure function of (t, params, anchors) — seeking is
   always safe, nothing is simulated frame-to-frame.
   - **Characters** (`core/characters.ts`, `core/character.ts`):
     `defineCharacter` registers a `CharacterDef` (look + capabilities
     + rig) as immutable data; `instantiate` builds its Toon via the
     cast registry; `variantOf` derives age/scale variants without
     touching identity fields. Shipped: `FINN_DEF` (`finn_fox`, fox
     ears + tail), `BIRD_DEF` (`pip_bird`, winged, 0.5 m), adult/kid.
   - **Clips** (`core/clips.ts`, `core/cliplib.ts`): a `ClipDef` is
     data — tracks, params, events; `evalClip` evaluates it, `clipFn`
     adapts it to a `ClipFn`. Ready performances live in
     `CLIP_LIBRARY` (fetch with `getClipFn`): idles, gestures,
     reactions; `poseToClip` turns any POSES pose into a timed clip,
     `makeTalkLoop` builds the word-timed mouth from words.json.
   - **Controllers** (`core/controller.ts`, `core/control.ts`): a
     `ControllerDef` picks the active clip from word/time/event
     anchors; `resolveState` derives state purely from (t, anchors),
     `evaluateController` composes the pose with crossfades.
     `locomotionController` is the ready idle→walk→run rig;
     `validateControllerDef` lints a def first.
   - **Locomotion** (`core/locomotion.ts`): `walkCycle` / `runCycle`
     take a style — walk: normal, slow, fast, happy, sad, nervous,
     sneak, tired, heavy; run: jog, sprint, panic, excited, exhausted.
     Phase derives from DISTANCE via `walkPhase`, never from t — and
     with the corrected FIX-WALK sign: phase DECREASES as distance
     grows (`walkPhase` does this internally; a hand-rolled phase must
     use the same sign or the gait reads as walking backward). Prefer
     the `locomotion` driver for any staged journey: it emits the
     facing (flip + headTurn) and the `strideU` foot-lock with the
     pose, which hand-rolled staging must otherwise supply itself.
     It runs a whole journey (segments, `accelClip`
     starts, `decelClip` stops, `turnClip` turns) and returns the root
     position with the pose — root motion is the driver's job; clips
     never move a character.
   - **Actions** (`core/actions.ts`): closed-form jump/fall/recover
     arcs — `jump`, `hop`, `tripFall`, `loseBalance`, `rollOver`,
     `getUp`, `landFrom`; chain with `sequenceActions`, place the root
     with `rootOffsetM`.
   - **Body mechanics** (`core/mechanics.ts`): the 12-principles layer
     over motion.ts — `anticipation`, `squashStretch`, `followThrough`,
     `overlap`, `weightShiftTo`, `recoil`, `exaggerate`.
   - **IK** (`core/ik.ts`): `twoBoneIK` solves in drawToon's own angle
     convention; `handTarget` / `footTarget` return ready-to-set state
     for reaching and step placement (ankle math — drawing stays
     footless); `headLookAt` aims pupils first, head after.
   - **Secondary motion** (`core/secondary.ts`): analytic springs,
     never simulated — `tailChain`, `earFlick`, `hairSway`,
     `scarfWave`, `accessorySettle`; `springFromAppendage` maps a
     rig's declared stiffness/damping onto them.
   - **Faces** (`core/face.ts`): `gazeTrack`, `gazePursuit`, `gazeAt`,
     `blinkTrack`, `blinkOnAnchors`, `expressionTrack`,
     `expressionBlend`, `browEmphasis` — composed with `combineFace`.
   - **Acting performances** (`core/acting.ts`): full emotional arcs
     in `ACTING_LIBRARY` (fetch with `getActingFn`) — laughing fit,
     crying sob, anger build, grief collapse, joy burst and more;
     sequence with `chainActing`, attach a mood arc to any body clip
     with `withMoodCue`.
   - **Movement set** (`core/moves.ts`): `pivotTurnClip`, `crawlClip`,
     `climbClip`, `swimClip`, `danceClip`, `sitDownClip`,
     `standUpClip`, `kneelClip`, `pushClip`, `pullClip`, `carryClip`,
     `balanceClip`.
   - **Dialogue** (`core/dialogue.ts`): `visemeTrack` shapes the mouth
     over word spans; `emphasisTrack` lands a beat on each stressed
     word; `listenerTrack` keeps the non-speaker alive (gaze, blinks,
     micro-nods); `breathTrack` swells the pauses. Plan use: item 6.
   - **Prop physics** (`core/physics.ts`): closed-form, event-anchored
     — `ballisticArc`, `bounceSeq`, `dropAndSettle`, `rollCircle`,
     `slideFriction`, `pendulum`, `propCarry`, `throwRelease`. Each
     returns its events (launch / apex / impact / bounce / rest) —
     sound for those events goes through the recipe path in item 7,
     never straight into cues.json.
