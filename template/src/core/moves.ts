// moves.ts — v6 ADVANCED MOVEMENT SET (Phase 2, Agent 15): the movement
// vocabulary that is neither plain locomotion nor a one-shot action —
// turning, crawling, climbing, swimming, dancing, sitting down / standing
// up, kneeling, pushing / pulling, carrying, and tightrope balance — as
// parameterised ClipFns (clips.ts contract) plus the small driver helpers
// other seats compose with.
//
// EVERYTHING HERE IS A PURE FUNCTION OF (t, params). No frame state, no
// accumulation, no Date/Math.random — capture may seek anywhere in any
// order and gets identical states (brief §7, seam S5). Cyclic moves are
// built ONLY from integer harmonics of their cycle phase, so state(t) ==
// state(t + period) exactly (up to float dust) — the loop-wrap tests in
// tests6/15 prove it per move. Oneshots hold their end state for t > dur.
//
// DEPENDENCIES (same batch, integrator wires — see findings6/p2-15.md):
//   Agent 11 (locomotion.ts) — NOT imported. carryClip takes Agent 11's
//     walk/run ClipFn as an INJECTED argument, so this file compiles and
//     tests today against the frozen LocomotionParams contract (p0-01
//     §4.6) with a local stub, and the integrator swaps the stub for the
//     real gait with zero changes here.
//   Agent 12 (actions.ts) — no runtime dependency. Falls/recoveries after
//     a balance loss belong to the controller layer (12's clips), not
//     inside balanceClip.
//   Agent 13 (mechanics) — balanceClip's correction rings use motion.ts's
//     settle() TODAY (it exists and is episode-proven). If 13 lands named
//     spring presets, balance is the one-line swap noted in p2-15.
//
// CHANNEL HONESTY (what ToonState can and cannot say):
//   - bodyPitch EXISTS (v7 P3, toon.ts): crawlClip is re-authored on it —
//     the upper assembly pitches about the hip pivot while the legs stay
//     'walk' (Option A). LegPose still has no 'crawl': a grounded-knee
//     crawl leg pose (Option B, solveCrawlBody) is v7.1 scope, not a
//     channel gap (p3-12).
//   - kneelClip steps through the landed 'kneel' LegPose. Its held pose is
//     exact for kid proportions; the descent bob is still adult-tuned.
//   - A 180° turn is the cut-out turnaround: profile → flip swap at the
//     midpoint (masked by the squash bulge + stepping) → profile → front.
//     The flip lives in the clip's returned state; pivotTurnEndState() tells
//     the caller what to HOLD on lower layers after the clip ends.
//   - sitDown/standUp author the sitOn channel (metres) per the clips.ts
//     contract — never sitDrop. The standing part of the descent carries
//     the SAME body drop as a crouch-bob, computed from the seat height,
//     so the body-drop channel is continuous across the legs step.

// PHASE SIGN LAW (v7 D1, roadmap §5; finding b2-12 §2): cycle phase
// follows motion.ts's walkPhase law — phase DECREASES as the cycle
// advances (v6 FIX-WALK). crawl/swim negate their clock AT SOURCE
// (ph = -TAU·rate·t) so legs, diagonal/windmill arms, bob and squash
// stay mutually consistent; dance/push/pull negate ONLY the emitted
// phase field (their beat/heave clocks are contracts with music and
// object motion and stay bit-identical); carryClip computes no phase
// and transmits its wrapped gait's sign unchanged (signed pass-through
// regression in tests/15); climbClip is staged in place against a
// surface — no travel direction to reverse against — and is
// deliberately NOT sign-flipped. Signed assertions: tests/15 (D1).

import { clamp, lerp, TAU, sitBodyDrop, kneelBodyDrop } from './lib';
import { DEFAULT_RIG_GEOMETRY as GEO } from './rig';
import { settle, smootherstep, walkBob, walkPhase } from './motion';
import { mergePartials, resolveClipParams } from './clips';
import type { ClipDef, ClipFn, ClipParamDef } from './clips';
import type { ToonState } from './toon';

type P = Record<string, number>;
type Arm = [number, number];

const pair = (x: number, y: number): Arm => [x, y];
const blendArm = (a: Arm, b: Arm, w: number): Arm => pair(lerp(a[0], b[0], w), lerp(a[1], b[1], w));
const def = (id: string, duration: number, params: Record<string, ClipParamDef>, rootMotion: ClipDef['rootMotion']): ClipDef =>
  ({ id, duration, params, rootMotion, tracks: [] });

// ROOT-MOTION HONESTY (v7 P3, finding p3-14; b2-12 G1/P5): every def
// below carries a MEASURED rootMotion, not a name-asserted one. Method:
// each ClipFn was sampled over its span (n=201/clip at defaults) and its
// emitted keys censused — the union across all eleven factories (+carry
// on a stub gait) is 14 pose channels and ZERO position/root channels:
// no clip in this file generates root displacement (ToonState has no
// position; the root is toon.at(), the shot's job — clips.ts header).
// So ClipDef.rootMotion.kind here means the PHASE COUPLING the clip
// carries: 'forward' iff the clip emits a gait `phase` that exists to
// phase-lock to root travel (crawl/swim/dance/push/pull — the D1 set),
// with `stride` declared iff the clip declares a metre stride param
// (the speed/stride coupling below); 'none' for clips whose root stays
// put by design (pivot/climb/sit/kneel/balance — climb's travel is
// vertical and shot-owned, per its own captionSafe). The library item
// values (who SUPPLIES displacement) are the crosswalk in
// library/index.json: every moves item is 'inplace'/'none' there —
// crawl/swim/carry previously claimed 'external', which the census
// disproves; corrected in the same change.

// SPEED/STRIDE COUPLING (v7 P3, b2-12 G1+G2/P5): swim/dance/push/pull
// accept optional `speed` (m/s) + `stride` (m) params. speed = 0 (the
// default) is OFF: the legacy t-clock runs and the state is
// byte-identical to the pre-coupling clip (no strideU emitted). With
// speed > 0 the gait phase derives from DISTANCE via motion.ts's
// walkPhase(speed·t, stride) and the clip emits strideU (stage units at
// the house default height 1.75 m — STRIDE_U_PER_METRE below equals
// locomotion.ts's stageUnitsPerMetre(1.75) exactly; per-character
// heights remain the locomotion driver's job), so the painter runs the
// stance-linear foot-lock profile instead of the legacy sinusoid.
// Derivation mirrors D1's split: swim derives its clock AT SOURCE
// (kick = walkPhase, stroke = walkPhase/2 — windmill arms stay locked
// to the kick); dance/push/pull derive ONLY the emitted phase field
// (their beat/heave clocks are contracts with music/object motion).
// Matched-speed identities: dance phase coincides with the beat clock
// when speed = stride·bpm/60; push/pull when speed = stride·rate.
export const SPEED_PARAM: ClipParamDef = { def: 0, min: 0, max: 6, unit: 'm/s' };
export const STRIDE_PARAM: ClipParamDef = { def: 0.62, min: 0.03, max: 2.5, unit: 'm' };
/** Stage units per metre at the house default height (1.75 m):
 *  1024·0.96/1.75 = 561.737142857… — locomotion.ts stageUnitsPerMetre(1.75). */
export const STRIDE_U_PER_METRE = 1024 * 0.96 / 1.75;

// =====================================================================
// PIVOT TURN — 90°/180° pivot IN PLACE, with steps. Oneshot ('none').
// Named pivotTurnClip, NOT turnClip: Agent 11's locomotion.ts owns
// turnClip — a gait-integrated turn for a character who keeps
// TRAVELLING. This is the other tool: a stationary character turning
// on the spot, including the flip-swap turnaround a gait turn cannot
// do. (Collision found and resolved during Batch 1 — see p2-15.)
// Below ~135° the head carries the turn (headTurn sweep, no flip). At
// 135°+ the classic turnaround runs: sweep to profile, flip at the
// midpoint, sweep back out of the mirrored profile. The VISUAL face
// offset (flip ? -headTurn : headTurn) is continuous through the swap —
// tests6/15 asserts exactly that.
// =====================================================================

export const PIVOT_PARAMS: Record<string, ClipParamDef> = {
  dur: { def: 0.9, min: 0.3, max: 3, unit: 's' },
  angle: { def: 180, min: 30, max: 180, unit: 'deg' },
  dir: { def: 1, min: -1, max: 1 },
  steps: { def: 0, min: 0, max: 6 },
};
const PIVOT_DEF = def('pivot', 0.9, PIVOT_PARAMS, { kind: 'none' });

export function pivotTurnClip(params?: P): ClipFn {
  return (t) => {
    const p = resolveClipParams(PIVOT_DEF, params);
    const dir = p.dir >= 0 ? 1 : -1;
    const angle = p.angle;
    const steps = p.steps > 0 ? Math.round(p.steps) : (angle >= 135 ? 3 : 2);
    const flipped = angle >= 135;
    const u = clamp(t / p.dur);
    const st: Partial<ToonState> = {};
    // squash: travel bulge through the pivot + a landing ring after it
    st.squash = 0.05 * Math.sin(Math.PI * Math.min(u * 1.12, 1)) + 0.05 * settle(t, p.dur, 2.7, 5.5);
    // stepping feet while the pivot runs
    if (u > 0.06 && u < 0.94) {
      // D1: sign UNIFIED with locomotion.ts's turnClip (-PI*steps on
      // smootherstep). Safe: ph feeds only `phase` and walkBob(ph, 3),
      // and walkBob is even in phase, so bob stays bit-identical.
      const ph = -smootherstep(u) * steps * Math.PI;
      st.legs = 'walk'; st.phase = ph; st.bob = walkBob(ph, 3);
    } else { st.legs = 'stand'; st.bob = 0; }
    st.lean = dir * 3.5 * Math.sin(Math.PI * u);
    const sw = Math.sin(Math.PI * u);
    st.armL = pair(12 + 10 * sw, -14 - 8 * sw);
    st.armR = pair(12 + 10 * sw, -14 - 8 * sw);
    if (!flipped) {
      const target = Math.min((angle / 90) * 0.92, 0.98);
      st.headTurn = dir * target * smootherstep(u);
    } else if (u < 0.5) {
      st.headTurn = dir * 0.92 * smootherstep(u * 2);
      st.flip = false; // assert facing until the swap instant
    } else {
      const end = -dir * ((180 - angle) / 90) * 0.92;
      st.headTurn = -dir * 0.92 + (end + dir * 0.92) * smootherstep((u - 0.5) * 2);
      st.flip = true;
    }
    return st;
  };
}

/** The facing state a caller must HOLD on lower layers after a turn ends
 *  (the clip only asserts it while it runs). */
export function pivotTurnEndState(params?: P): Partial<ToonState> {
  const p = resolveClipParams(PIVOT_DEF, params);
  const dir = p.dir >= 0 ? 1 : -1;
  if (p.angle >= 135) {
    const ht = -dir * ((180 - p.angle) / 90) * 0.92;
    return Math.abs(ht) < 1e-9 ? { flip: true } : { flip: true, headTurn: ht };
  }
  return { headTurn: dir * Math.min((p.angle / 90) * 0.92, 0.98) };
}

// =====================================================================
// CRAWL — hands-and-knees cycle on the bodyPitch channel (loop 'wrap',
// period 1/rate). v7 P3 re-author (Option A, ROADMAP-V7 §4.8; b2-12 §4;
// p3-12): the upper assembly pitches about the hip pivot by `posture`
// degrees (bodyPitch, toon.ts p3-04) while the legs stay 'walk' in the
// un-pitched frame. Contralateral gait: armL shares phase with legR
// and armR with legL (drawToon's legs are +sin(phase) / -sin(phase),
// so an arm at phase ph+PI is on the legR diagonal).
//
// DROP, DERIVED (replaces the pre-v7 hard-coded bob 40): pitching the
// torso axis (hip pivot → neck pivot, GEO.hipY − GEO.headPivotY = 256
// stage units) by θ shortens its vertical projection by
// 256·(1 − cos θ) units; the clip drops the body by exactly that
// shortening, expressed in bob units (the painter's by formula falls
// 0.98 units at the hip per bob unit) — crawlBodyDrop() below. At the
// default posture 62° the drop is ≈138.6 (55°: ≈111.4; 70°: ≈171.9).
//
// ARMS, SUPPORT LIMBS: arm angles are authored in the pitched frame,
// where a local arm angle `a` points at world angle a − θ from straight
// down (the pitch rotation subtracts θ from every upper-assembly
// direction). The clip therefore authors a = θ + φ, with φ the intended
// WORLD support angle: φ swings ±30°·amp about a 50° down-forward mean,
// so the hands plant down-forward of the shoulders and cycle fore/aft
// with the diagonal legs at any posture in the declared range. The
// elbow keeps the old cycle's +1.2 rad phase lead on the shoulder.
// HEAD: headTilt −7 is the NET world tilt — bodyPitchCounter defaults
// to 1 (full counter), so the painter subtracts the pitch and the face
// stays camera-readable (p3-04 §8).
// =====================================================================

export const CRAWL_PARAMS: Record<string, ClipParamDef> = {
  rate: { def: 0.7, min: 0.1, max: 2, unit: 'cycles/s' },
  reach: { def: 0.8, min: 0, max: 1 },
  effort: { def: 0.3, min: 0, max: 1 },
  posture: { def: 62, min: 55, max: 70, unit: 'deg' },
};
const CRAWL_DEF = def('crawl', 1 / 0.7, CRAWL_PARAMS, { kind: 'forward' }); // rootMotion: p3-14 metadata (MEASURED, see header block)

export const CRAWL_TORSO_AXIS = GEO.hipY - GEO.headPivotY;
/** crawlBodyDrop(postureDeg) — the pitch-derived body drop, in bob
 *  units: the vertical shortening of the torso axis under the pitch,
 *  256·(1 − cos θ), converted at the painter's 0.98 hip-fall rate. */
export function crawlBodyDrop(postureDeg: number): number {
  return (CRAWL_TORSO_AXIS * (1 - Math.cos((postureDeg * Math.PI) / 180))) / 0.98;
}

export function crawlClip(params?: P): ClipFn {
  return (t) => {
    const p = resolveClipParams(CRAWL_DEF, params);
    const ph = -TAU * p.rate * t; // D1: clock negated AT SOURCE — legs, diagonal arms, bob, squash stay consistent
    const amp = 0.35 + 0.65 * p.reach;
    const pitch = p.posture;
    const armAt = (off: number): Arm => pair(
      pitch + 50 + 30 * amp * Math.sin(ph + off),
      -25 + 26 * amp * Math.sin(ph + off + 1.2));
    const st: Partial<ToonState> = {
      legs: 'walk',
      phase: ph,
      bodyPitch: pitch,
      bob: crawlBodyDrop(pitch) + walkBob(ph, 4),
      headTilt: -7,
      look: [0, -0.15],
      squash: 0.02 * Math.sin(2 * ph),
      armL: armAt(Math.PI), // legR diagonal
      armR: armAt(0),       // legL diagonal
    };
    if (p.effort >= 0.65) st.sweat = 1;
    return st;
  };
}

// =====================================================================
// CLIMB — reach-pull cycle against a surface (loop 'wrap'). The
// `surface` param (ledge/wall height in metres) sets how high the hands
// reach; the body rides UP a few px on each pull (negative bob pulse),
// feet hunt for holds a quarter-cycle behind the hands.
// =====================================================================

export const CLIMB_PARAMS: Record<string, ClipParamDef> = {
  rate: { def: 0.55, min: 0.1, max: 1.5, unit: 'cycles/s' },
  surface: { def: 1.6, min: 0.6, max: 2.6, unit: 'm' },
  grip: { def: 0.8, min: 0, max: 1 },
  effort: { def: 0.4, min: 0, max: 1 },
};
const CLIMB_DEF = def('climb', 1 / 0.55, CLIMB_PARAMS, { kind: 'none' });

export function climbClip(params?: P): ClipFn {
  return (t) => {
    const p = resolveClipParams(CLIMB_DEF, params);
    const ph = TAU * p.rate * t;
    const reachDeg = 112 + 58 * clamp((p.surface - 0.6) / 2) * (0.35 + 0.65 * p.grip);
    const mid = (reachDeg + 54) / 2, half = (reachDeg - 54) / 2;
    const armAt = (off: number): Arm => pair(
      mid + half * Math.sin(ph + off),
      -16 - 30 * (0.5 + 0.5 * Math.sin(ph + off + 0.9)));
    const pull = Math.pow(Math.max(0, Math.sin(ph - 0.7)), 1.5)
      + Math.pow(Math.max(0, Math.sin(ph + Math.PI - 0.7)), 1.5);
    const st: Partial<ToonState> = {
      legs: 'walk',
      phase: ph + Math.PI / 2,
      bob: 2 - 5.5 * pull,
      lean: 2,
      headTilt: -7,
      look: [0, -0.3],
      squash: 0.015 * Math.sin(2 * ph),
      armL: armAt(0),
      armR: armAt(Math.PI),
    };
    if (p.effort >= 0.65) st.sweat = 1;
    return st;
  };
}

// =====================================================================
// SWIM — surface stroke cycle + bob (loop 'wrap'). Alternating windmill
// arms, a double-rate flutter kick (legs phase = 2*ph, an integer
// harmonic so the loop wraps), the body pitched at the surface, and a
// breath lift: once per cycle the head rises by `breath`.
// =====================================================================

export const SWIM_PARAMS: Record<string, ClipParamDef> = {
  rate: { def: 0.8, min: 0.2, max: 2, unit: 'cycles/s' },
  stroke: { def: 0.7, min: 0, max: 1 },
  breath: { def: 0.6, min: 0, max: 1 },
  depth: { def: 0.5, min: 0, max: 1 },
  speed: SPEED_PARAM,
  stride: STRIDE_PARAM,
};
const SWIM_DEF = def('swim', 1 / 0.8, SWIM_PARAMS, { kind: 'forward', stride: 0.62 });

export function swimClip(params?: P): ClipFn {
  return (t) => {
    const p = resolveClipParams(SWIM_DEF, params);
    // speed > 0: the clock derives AT SOURCE from distance — the kick
    // phase IS walkPhase(speed·t, stride), the stroke runs at half of
    // it (kick = 2·stroke, as below), so arms/bob/breath stay locked.
    // speed = 0 (default): the legacy rate clock, byte-identical.
    const ph = p.speed > 0 ? walkPhase(p.speed * t, p.stride) / 2 : -TAU * p.rate * t; // D1: clock negated AT SOURCE — flutter kick, windmill arms, bob, breath stay consistent
    const amp = 30 + 30 * p.stroke;
    const lift = Math.max(0, Math.sin(ph));
    const armAt = (off: number): Arm => pair(
      122 + amp * Math.sin(ph + off),
      -20 + 24 * Math.sin(ph + off + 1.1));
    const st: Partial<ToonState> = {
      legs: 'walk',
      phase: 2 * ph,
      bob: lerp(-4, 14, p.depth) + 4 * Math.sin(ph + 0.7),
      lean: 11,
      headTilt: -3 - 7 * p.breath * lift,
      look: [0, -0.15 - 0.25 * p.breath * lift],
      armL: armAt(0),
      armR: armAt(Math.PI),
    };
    if (p.speed > 0) st.strideU = p.stride * STRIDE_U_PER_METRE;
    return st;
  };
}

// =====================================================================
// DANCE — a beat-driven GENERIC bounce/step pattern (loop 'wrap',
// period = one 4-beat phrase). Not a choreography: bpm sets the clock,
// energy the bounce, sway the 4-beat lean phrase, arms the groove
// amplitude. Steps land one per beat (legs phase = PI * beat, the
// walkPhase step law); the body lands ON the beat (bob peaks there).
// =====================================================================

export const DANCE_PARAMS: Record<string, ClipParamDef> = {
  bpm: { def: 112, min: 40, max: 200, unit: 'bpm' },
  energy: { def: 0.6, min: 0, max: 1 },
  sway: { def: 0.6, min: 0, max: 1 },
  arms: { def: 0.5, min: 0, max: 1 },
  speed: SPEED_PARAM,
  stride: STRIDE_PARAM,
};
const DANCE_DEF = def('dance', 240 / 112, DANCE_PARAMS, { kind: 'forward', stride: 0.62 });

export function danceClip(params?: P): ClipFn {
  return (t) => {
    const p = resolveClipParams(DANCE_DEF, params);
    const beat = t * p.bpm / 60;
    const phB = TAU * beat;
    const land = 0.5 + 0.5 * Math.cos(phB); // 1 ON the beat
    const armAt = (off: number): Arm => pair(
      24 + p.arms * (30 + 26 * p.energy) * (0.5 + 0.5 * Math.sin(phB / 2 + off)),
      -20 - p.arms * 30 * (0.5 + 0.5 * Math.sin(phB / 2 + off + 0.8)));
    const lean = p.sway * 7 * Math.sin(phB / 4);
    const st: Partial<ToonState> = {
      legs: 'walk',
      // D1 SIGN-ONLY: beat clock (phB, land, arms, sway) untouched, bit-identical.
      // speed > 0 (travelling dance): ONLY the phase field derives from
      // distance via walkPhase; it coincides with the beat clock when
      // speed = stride·bpm/60. speed = 0 (default): byte-identical.
      phase: p.speed > 0 ? walkPhase(p.speed * t, p.stride) : -Math.PI * beat,
      bob: (1.5 + 5.5 * p.energy) * land,
      squash: 0.045 * p.energy * land,
      lean,
      headTilt: -lean * 0.45,
      headTurn: p.sway * 0.3 * Math.sin(phB / 4 + 0.6),
      armL: armAt(0),
      armR: armAt(Math.PI),
    };
    if (p.speed > 0) st.strideU = p.stride * STRIDE_U_PER_METRE;
    return st;
  };
}

// =====================================================================
// SIT DOWN / STAND UP — oneshots composing sitOn semantics. One shared
// DESCENT profile drives both: standUp is the descent evaluated in
// exact reverse (standUp(t) == sitDown(dur - t) on every channel), so
// the pair can never drift apart. During the standing part the body
// drop is carried by bob (a crouch); at stepU the legs cut to 'sit'
// and sitOn takes over — the crouch depth is COMPUTED from the seat
// height (via the Toon#set conversion sitDrop = sitOn * 1024 / H), so
// the body-drop channel sitBodyDrop(sitDrop) (lib.ts — toon.ts's
// seat-contact solver value, v6 FIX-SIT) is identical on both sides of
// the step: no pop.
// `heightM` must match the Toon's height.
//
// CONTRACT (v7 P3, p3-12 — settles p2-03 V4):
//   - heightM envelope is [0.5, 2.2]: 0.5 is the shipped minimum
//     (characters.ts pip_bird). Before this fix min was 1, so
//     resolveClipParams silently CLAMPED a correct heightM: 0.5 caller
//     to 1.0 and the crouch was computed for the wrong character
//     (measured pre-fix: max crouch 251.4 units at seat 0.15 where the
//     true 0.5 m value is 107.2; descent step at the legs cut up to
//     494.5 units at the default seat under the real conversion).
//   - The conversion below is Toon#set's EXACT one: sitDrop =
//     sitOn·1024/H with H = heightM/0.96 (toon.ts). The pre-v7 code
//     divided by heightM directly, leaving a measured 10.9-unit step
//     at the legs cut (adult, default seat) even at adult heights.
//   - SEAT CEILING (joint contract, measured p2-03 / re-verified
//     p3-12): a seated figure's head reaches the canvas top at
//     sitDrop ≈ 692 units, i.e. seat ≈ 0.704·heightM
//     (sitSeatCeilingM below: 0.35 m at 0.5 m, 0.95 m at 1.35 m,
//     1.23 m at 1.75 m). The default seat 0.45 m therefore exceeds the
//     0.5 m ceiling — above the ceiling the painter's
//     solveCanvasAnchor re-anchors the figure inside the canvas
//     (world position preserved), so exceeding it is anchor-dependent
//     staging, stated here, never silent. Measured anchor-curable
//     domain (p3-12): at 0.5 m the full descent fits post-anchor up
//     to seat 0.5 m; from seat 0.6 m the rising descent's envelope is
//     taller than the canvas and a post-anchor residue remains
//     (84.6 units at 0.6, growing ~99 per +0.1 m of seat) — that
//     corner of the parameter rectangle is FILED, not absorbed
//     (p3-12 §3). At 1.35 m / 1.75 m every declared seat fits.
// =====================================================================

export const SIT_PARAMS: Record<string, ClipParamDef> = {
  seat: { def: 0.45, min: 0.15, max: 0.9, unit: 'm' },
  dur: { def: 1.15, min: 0.4, max: 3, unit: 's' },
  heightM: { def: 1.75, min: 0.5, max: 2.2, unit: 'm' },
  hands: { def: 1, min: 0, max: 2 },
};

/** The sitDrop (stage units) at which a seated figure's head reaches
 *  the canvas top (measured: p2-03 seat ceilings at three scales all
 *  land on this one value, 691–693). */
export const SIT_CANVAS_CEILING_SITDROP = 692;

/** sitSeatCeilingM(heightM) — the highest seat (metres) whose seated
 *  figure still fits the cut-out canvas at its rest anchor for a
 *  character of the given height: ceiling·(heightM/0.96)/1024. */
export function sitSeatCeilingM(heightM: number): number {
  return (SIT_CANVAS_CEILING_SITDROP * (heightM / 0.96)) / 1024;
}
const SITDOWN_DEF = def('sitDown', 1.15, SIT_PARAMS, { kind: 'none' });
const STANDUP_DEF = def('standUp', 1.15, SIT_PARAMS, { kind: 'none' });
const SIT_STEP_U = 0.62;

function sitDescent(v: number, p: P): Partial<ToonState> {
  const sitS = (p.seat * 1024) / (p.heightM / 0.96); // == Toon#set's sitDrop for this seat (H = heightM/0.96, toon.ts)
  // NO clamp on the crouch depth (v7 P3, p3-12): the pre-v7
  // clamp(sitBodyDrop, 0, 420) silently broke this section's own
  // no-pop identity for every seat above 0.407·heightM (sitDrop > 400
  // ⇒ sitBodyDrop < 0 ⇒ the crouch floored at 0 while the seated body
  // sits higher — measured steps: 107 units at adult seat 0.9, 494.5
  // at 0.5 m / seat 0.45). A high seat now carries a negative crouch
  // (the body rises onto the seat through the descent), so the
  // identity holds on the whole declared parameter rectangle.
  const crouchBy = sitBodyDrop(sitS);
  const st: Partial<ToonState> = {};
  if (v < SIT_STEP_U) {
    st.legs = 'stand';
    st.bob = crouchBy * smootherstep(v / SIT_STEP_U);
  } else {
    st.legs = 'sit';
    st.sitOn = p.seat;
    st.bob = 3.5 * settle(v * p.dur, SIT_STEP_U * p.dur, 2.7, 5.5); // landing ring
  }
  st.lean = 7 * Math.sin(Math.PI * Math.min(v * 1.15, 1))
    + (v >= SIT_STEP_U ? 2.5 * smootherstep((v - SIT_STEP_U) / (1 - SIT_STEP_U)) : 0);
  st.headTilt = 3;
  st.look = [0, 0.25];
  const gentle: Arm = pair(12, -8), brace: Arm = pair(66, -50), lap: Arm = pair(34, -48);
  const armNow: Arm = v < SIT_STEP_U
    ? blendArm(gentle, brace, smootherstep(v / SIT_STEP_U))
    : blendArm(brace, lap, smootherstep((v - SIT_STEP_U) / (1 - SIT_STEP_U)));
  const hands = Math.round(p.hands);
  if (hands >= 2) { st.armL = armNow; st.armR = armNow; }
  else if (hands === 1) { st.armR = armNow; st.armL = gentle; }
  else { st.armL = gentle; st.armR = gentle; }
  return st;
}

export function sitDownClip(params?: P): ClipFn {
  return (t) => {
    const p = resolveClipParams(SITDOWN_DEF, params);
    return sitDescent(clamp(t / p.dur), p);
  };
}

export function standUpClip(params?: P): ClipFn {
  return (t) => {
    const p = resolveClipParams(STANDUP_DEF, params);
    return sitDescent(1 - clamp(t / p.dur), p);
  };
}

/** The held state after sitDown completes (legs 'sit' at the seat). */
export function sitEndState(params?: P): Partial<ToonState> {
  const p = resolveClipParams(SITDOWN_DEF, params);
  return { legs: 'sit', sitOn: p.seat };
}

// =====================================================================
// KNEEL — oneshot descent to a one-knee kneel, held. v6 Agent 07 (seam
// e) landed the 'kneel' LegPose this clip asked for in p2-15: the
// painter now owns the settled drop (solveKneelBody — the knee fixes
// the hip as a seat does), so the clip mirrors sitDescent's contract:
// the standing part of the descent carries the SAME drop as a crouch-
// bob, then legs step to 'kneel' and bob keeps only a landing ring.
// `side` picks the PLANTED leg's hand-to-knee side exactly as before
// (side +1: left hand to the raised knee → the RIGHT knee kneels, so
// kneelSide = +1). The descent bob uses the ADULT solve; the painter's
// held pose is exact for kid proportions too, but a kid descent staged
// through this clip is adult-tuned (≤32 units mid-descent, settling
// exact) — hand-stage { legs: 'kneel' } for an exact kid kneel.
// =====================================================================

export const KNEEL_PARAMS: Record<string, ClipParamDef> = {
  dur: { def: 1.0, min: 0.3, max: 3, unit: 's' },
  side: { def: 1, min: -1, max: 1 },
  depth: { def: 1, min: 0, max: 1 },
};
const KNEEL_DEF = def('kneel', 1.0, KNEEL_PARAMS, { kind: 'none' });
const KNEEL_STEP_U = 0.62; // the legs step, mirroring SIT_STEP_U

export function kneelClip(params?: P): ClipFn {
  return (t) => {
    const p = resolveClipParams(KNEEL_DEF, params);
    const u = clamp(t / p.dur);
    const e = smootherstep(u);
    const gentle: Arm = pair(12, -8);
    const support: Arm = pair(26, -10); // hangs long; the drop brings the hand low
    const toKnee: Arm = pair(48, -58);  // hand to the raised knee
    const st: Partial<ToonState> = {
      lean: 6 * e,
      headTilt: 5 * e,
      look: [0, 0.3],
      armL: blendArm(gentle, p.side >= 0 ? toKnee : support, e),
      armR: blendArm(gentle, p.side >= 0 ? support : toKnee, e),
    };
    if (u < KNEEL_STEP_U) {
      st.legs = 'stand';
      st.bob = kneelBodyDrop(false) * p.depth * smootherstep(u / KNEEL_STEP_U);
    } else {
      st.legs = 'kneel';
      st.kneelSide = p.side >= 0 ? 1 : -1;
      st.kneelDepth = p.depth;
      st.bob = 2.5 * settle(t, KNEEL_STEP_U * p.dur, 2.7, 5.5); // landing ring
    }
    return st;
  };
}

/** The held end state of a kneel (parity with sitEndState). */
export function kneelEndState(params?: P): Partial<ToonState> {
  const p = resolveClipParams(KNEEL_DEF, params);
  return { legs: 'kneel', kneelSide: p.side >= 0 ? 1 : -1, kneelDepth: p.depth };
}

// =====================================================================
// PUSH / PULL — braced lean cycles (loop 'wrap') synced to an object
// anchor through ONE shared effort wave: heavePulse(). The character's
// heave and the object's motion (Agent 20) both read the same pulse at
// the same (rate, sync), so effort and movement lock together without
// either side simulating the other. Push leans INTO the load with arms
// planted (the body rocks, the hands don't move); pull leans AWAY as a
// counterweight and the forearms fold as the load comes.
// LOOP PERIOD (v7 P3 correction, b2-12 G3): the legs advance only PI
// per heave (phase = -ph/2 — one drive step per two heaves), so the
// FULL gait cycle — the period at which the drawn state, phase
// included, repeats — is 2/rate, NOT the heave period 1/rate that
// moveDuration used to declare. Looping at 1/rate snapped the legs by
// PI at the seam (feet swapped discontinuously). moveDuration and the
// defs' nominal durations now declare 2/rate (4 s at the default
// rate 0.5). The heave itself is unchanged: heavePulse and every
// non-phase channel still run on the 1/rate clock, bit-identical.
// =====================================================================

export interface HeaveOpts { rate?: number; sync?: number }

/** The shared effort wave, 0..1, peaking once per heave cycle. */
export function heavePulse(t: number, opts: HeaveOpts = {}): number {
  const rate = opts.rate ?? 0.5, sync = opts.sync ?? 0;
  return Math.pow(Math.max(0, Math.sin(TAU * rate * t + sync)), 1.6);
}

export const PUSH_PARAMS: Record<string, ClipParamDef> = {
  rate: { def: 0.5, min: 0.1, max: 1.5, unit: 'cycles/s' },
  load: { def: 0.5, min: 0, max: 1 },
  reach: { def: 0.7, min: 0, max: 1 },
  sync: { def: 0, min: -6.283, max: 6.283, unit: 'rad' },
  speed: SPEED_PARAM,
  stride: STRIDE_PARAM,
};
const PUSH_DEF = def('push', 4, PUSH_PARAMS, { kind: 'forward', stride: 0.62 });
const PULL_DEF = def('pull', 4, PUSH_PARAMS, { kind: 'forward', stride: 0.62 });

export function pushClip(params?: P): ClipFn {
  return (t) => {
    const p = resolveClipParams(PUSH_DEF, params);
    const ph = TAU * p.rate * t + p.sync;
    const pulse = Math.pow(Math.max(0, Math.sin(ph)), 1.6);
    const shoulder = 72 + 12 * p.reach - 5 * pulse;
    const st: Partial<ToonState> = {
      legs: 'walk',
      // D1 SIGN-ONLY: one drive step per two heaves; the heave clock ph
      // (pulse/lean/arms) is untouched. speed > 0: ONLY the phase field
      // derives from distance via walkPhase (coincides with the heave
      // stepping when speed = stride·rate); speed = 0: byte-identical.
      phase: p.speed > 0 ? walkPhase(p.speed * t, p.stride) - p.sync * 0.5 : -ph * 0.5,
      bob: 3 + 5 * pulse,
      lean: 7 + (9 + 15 * p.load) * pulse,
      headTilt: 2 + 4 * pulse,
      armL: pair(shoulder, -6 - 5 * p.load),
      armR: pair(shoulder, -6 - 5 * p.load),
    };
    if (p.speed > 0) st.strideU = p.stride * STRIDE_U_PER_METRE;
    if (p.load >= 0.75) st.sweat = 1;
    return st;
  };
}

export function pullClip(params?: P): ClipFn {
  return (t) => {
    const p = resolveClipParams(PULL_DEF, params);
    const ph = TAU * p.rate * t + p.sync;
    const pulse = Math.pow(Math.max(0, Math.sin(ph)), 1.6);
    const st: Partial<ToonState> = {
      legs: 'walk',
      // D1 SIGN-ONLY: rate negated, +PI offset preserved; heave clock
      // untouched. speed > 0: phase derives via walkPhase with the
      // -sync/2 + PI offsets carried over (at sync = 0 the offset is
      // exactly the legacy +PI); speed = 0: byte-identical.
      phase: p.speed > 0 ? walkPhase(p.speed * t, p.stride) - p.sync * 0.5 + Math.PI : -ph * 0.5 + Math.PI,
      bob: 2.5 + 3.5 * pulse,
      lean: -(5 + (7 + 13 * p.load) * pulse),
      headTilt: -2 - 3 * pulse,
      armL: pair(56 + 16 * p.reach + 7 * pulse, -10 - 20 * pulse),
      armR: pair(56 + 16 * p.reach + 7 * pulse, -10 - 20 * pulse),
    };
    if (p.speed > 0) st.strideU = p.stride * STRIDE_U_PER_METRE;
    if (p.load >= 0.75) st.sweat = 1;
    return st;
  };
}

// =====================================================================
// CARRY — a locomotion VARIANT, not a gait: it wraps ANY gait ClipFn
// (Agent 11's walk/run, injected — see the header) and overrides the
// arms with a hold pose while the legs, phase and bob of the gait pass
// through untouched. Load adds body drop + forward tip ON TOP of the
// gait's own values (mergePartials is last-wins, so the additions are
// computed against the gait's returned channels), and the hold sways
// with the gait's own phase — arms and legs can never desync.
// D1 (v7): carry computes NO phase of its own — it transmits the
// wrapped gait's phase, and therefore its FIX-WALK sign, unchanged.
// It is not a D1 offender; no D1 code change. Signed pass-through is
// regression-tested in tests/15 (D1 section).
// =====================================================================

export interface CarryOpts {
  hold?: 'front' | 'shoulder' | 'side';
  /** 0..1 — how heavy the load reads */
  load?: number;
  /** 0..1 — how much the hold sways with the gait phase */
  sway?: number;
}

export function carryClip(gait: ClipFn, opts: CarryOpts = {}): ClipFn {
  const hold = opts.hold ?? 'front';
  const load = clamp(opts.load ?? 0.5);
  const sway = clamp(opts.sway ?? 0.6);
  return (t, params) => {
    const base = gait(t, params);
    const osc = typeof base.phase === 'number' ? Math.sin(base.phase) : 0;
    const eSway = sway * 4 * load * osc;
    const layer: Partial<ToonState> = {};
    if (hold === 'front') {
      layer.armL = pair(54, -92 + eSway);  // forearms folded up under the load
      layer.armR = pair(54, -92 - eSway);
    } else if (hold === 'shoulder') {
      layer.armR = pair(166, -18 + eSway); // hand up at the shoulder, steadying
    } else {
      layer.armR = pair(15, -5);          // hanging straight, load at the side
    }
    layer.bob = (typeof base.bob === 'number' ? base.bob : 0) + 2 + 4 * load;
    layer.lean = (typeof base.lean === 'number' ? base.lean : 0) + 1.5 + 2.5 * load;
    layer.headTilt = (typeof base.headTilt === 'number' ? base.headTilt : 0) + 1.5 * load;
    return mergePartials(base, layer);
  };
}

// =====================================================================
// BALANCE — tightrope wobble (open-ended track, loop 'none'). Arms out
// as a balance pole, counter-rotating against the lean so they stay
// world-level; the body sways on two slow harmonics, and SEEDED
// correction impulses ring through settle() at deterministic,
// seed-varied intervals — same seed, same wobble, every seek, forever.
// The eyes stay on the rope (look down); the head counter-tilts.
// wobble = 0 still gives the arms-out held pose with a level body.
// =====================================================================

export const BALANCE_PARAMS: Record<string, ClipParamDef> = {
  wobble: { def: 0.6, min: 0, max: 1 },
  rate: { def: 0.5, min: 0.1, max: 1.5, unit: 'cycles/s' },
  seed: { def: 1, min: 0, max: 9999 },
};
const BALANCE_DEF = def('balance', 6, BALANCE_PARAMS, { kind: 'none' });

// deterministic hash (same family as lib.rnd, local so the seed math
// stays readable here): rnd(seed * a + k * b) decorrelates the streams
const hash = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export function balanceClip(params?: P): ClipFn {
  return (t) => {
    const p = resolveClipParams(BALANCE_DEF, params);
    const ph = TAU * p.rate * t;
    let lean = p.wobble * (5.5 * Math.sin(ph) + 3 * Math.sin(2 * ph + 1.3));
    // seeded correction impulses: beat k fires at a seed-varied time and
    // rings as an analytic settle — a fold over past beats, never state
    let acc = 0;
    for (let k = 0; k < 400; k++) {
      const iv = 2.1 * (0.75 + 0.5 * hash(p.seed * 13.7 + k * 3.1));
      const tk = acc + iv;
      if (tk > t) break;
      const dirK = hash(p.seed * 7.3 + k * 5.7) > 0.5 ? 1 : -1;
      const amp = (5 + 6 * hash(p.seed * 3.9 + k * 9.4)) * p.wobble;
      lean += dirK * amp * settle(t, tk, 2.4, 4.5);
      acc = tk;
    }
    lean = clamp(lean, -24, 24);
    const shoulder = 99 - lean * 0.7; // pole stays level as the body tips
    return {
      legs: 'stand',
      bob: 1.5 + 1.5 * Math.sin(2 * ph),
      lean,
      headTilt: -lean * 0.35,
      headTurn: 0.15 * p.wobble * Math.sin(ph + 0.9),
      look: [0, 0.55],
      armL: pair(shoulder + 2, -7 + 3 * Math.sin(ph + 0.4)),
      armR: pair(shoulder - 2, -7 + 3 * Math.sin(ph + 2.5)),
    };
  };
}

// =====================================================================
// DISCOVERY TABLES — the eleven parameter-only factories (carryClip is
// deliberately absent: it needs a gait ClipFn argument, not just
// params), their frozen param contracts, nominal durations (cycles
// report their PERIOD), and loop modes for ClipDef/recipe authors.
// =====================================================================

export type MoveFactory = (params?: P) => ClipFn;

export const MOVE_CLIP_FACTORIES: Record<string, MoveFactory> = {
  pivot: pivotTurnClip, crawl: crawlClip, climb: climbClip, swim: swimClip,
  dance: danceClip, sitDown: sitDownClip, standUp: standUpClip,
  kneel: kneelClip, push: pushClip, pull: pullClip, balance: balanceClip,
};

export const MOVE_PARAMS: Record<string, Record<string, ClipParamDef>> = {
  pivot: PIVOT_PARAMS, crawl: CRAWL_PARAMS, climb: CLIMB_PARAMS, swim: SWIM_PARAMS,
  dance: DANCE_PARAMS, sitDown: SIT_PARAMS, standUp: SIT_PARAMS, kneel: KNEEL_PARAMS,
  push: PUSH_PARAMS, pull: PUSH_PARAMS, balance: BALANCE_PARAMS,
};

/** MOVE_DEFS — the eleven ClipDefs behind the factories above, exported
 *  so discovery/tests can read the metadata the factories close over
 *  (duration, params, rootMotion — v7 P3 root-motion honesty, p3-14).
 *  carryClip has no def: it is a gait WRAPPER, not a def — its
 *  rootMotion is its wrapped gait's, transmitted unchanged (D1 section). */
export const MOVE_DEFS: Record<string, ClipDef> = {
  pivot: PIVOT_DEF, crawl: CRAWL_DEF, climb: CLIMB_DEF, swim: SWIM_DEF,
  dance: DANCE_DEF, sitDown: SITDOWN_DEF, standUp: STANDUP_DEF,
  kneel: KNEEL_DEF, push: PUSH_DEF, pull: PULL_DEF, balance: BALANCE_DEF,
};

export const MOVE_LOOPS: Record<string, 'none' | 'wrap'> = {
  pivot: 'none', crawl: 'wrap', climb: 'wrap', swim: 'wrap', dance: 'wrap',
  sitDown: 'none', standUp: 'none', kneel: 'none',
  push: 'wrap', pull: 'wrap', balance: 'none',
};

/** Nominal seconds for a move at the given params (cycles: the period). */
export function moveDuration(id: string, params?: P): number {
  switch (id) {
    case 'pivot': return resolveClipParams(PIVOT_DEF, params).dur;
    case 'crawl': return 1 / resolveClipParams(CRAWL_DEF, params).rate;
    case 'climb': return 1 / resolveClipParams(CLIMB_DEF, params).rate;
    case 'swim': return 1 / resolveClipParams(SWIM_DEF, params).rate;
    case 'dance': return 240 / resolveClipParams(DANCE_DEF, params).bpm;
    case 'sitDown': return resolveClipParams(SITDOWN_DEF, params).dur;
    case 'standUp': return resolveClipParams(STANDUP_DEF, params).dur;
    case 'kneel': return resolveClipParams(KNEEL_DEF, params).dur;
    case 'push': return 2 / resolveClipParams(PUSH_DEF, params).rate; // FULL gait cycle (v7 P3): 2 heaves per 2PI of leg phase — see PUSH/PULL header
    case 'pull': return 2 / resolveClipParams(PULL_DEF, params).rate; // FULL gait cycle (v7 P3): 2 heaves per 2PI of leg phase — see PUSH/PULL header
    case 'balance': return 6;
    default: return 0;
  }
}
