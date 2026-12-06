// locomotion.ts — v6 locomotion library (Phase 2, Agent 11): distance-aware
// walking/running as parameterised ClipFns + a pure root-motion driver.
//
// THE DISTANCE LAW (house law since v3, motion.ts:229): gait phase is ALWAYS
// derived from DISTANCE TRAVELLED — phase = walkPhase(distance, stride) —
// never from t. Phase-from-t makes feet slide whenever speed and stride
// disagree; phase-from-distance cannot disagree, because the same integrated
// distance drives both the legs (here) and the position (the driver below,
// whose output the shot passes to Toon#at — position is the shot's job,
// clips.ts ΔC-6: ToonState carries no position, so a clip never moves a
// character; this module's driver is where ClipDef.rootMotion stops being
// a declaration and becomes phase/position, p1-GATE.md Agent 11 row).
//
// PURITY (Hard Law 3): everything here is a pure function of (t, params,
// spec). The driver precomputes a segment table of CLOSED-FORM sums
// (distances, phases, positions per segment) — evaluating a frame is a
// table lookup + one closed-form segment evaluation. No accumulation at
// eval time, no previous-frame state, no simulation. Evaluating frames in
// any order (capture seeks randomly) yields identical results.
//
// STYLES ARE DATA, NOT CODE PATHS (p0-01 §4.6): a style is one
// LocoStyleDef parameter block (speed / strideFactor / bob / lean / arm
// swing / posture channels) evaluated by the single locoState() evaluator.
// The brief's style lists map onto presets of that block over the two
// painter gaits (LegPose 'walk' | 'run'); a new style is a new block, not
// a new function. Styles deliberately do NOT set `mood` — mood is the face
// layer's field (clips.ts LAYER_ORDER: locomotion sits below acting/face);
// pair styles with moods at the shot (happy gait + 'happy', sad + 'sad', …).
//
// FOOT-LOCKING — CLOSED by Agent 07's painter seam (findings6/p7-07.md
// seam a); the pre-seam state of the problem is kept here because the
// legacy profile still exists and the numbers explain it.
// drawToon's leg painter (toon.ts leg(), see footOffsetX below) confines
// each foot to ±(60 ∓ A) stage units around the centre: the feet scissor
// ±A (A = 34·amp: 18.7 walk / 34 run) around fixed ±60 bases on a
// SINUSOIDAL path, and never separate by more than 120 + 2A units. In
// the travel frame (painter +x ALIGNED with travel — the staging the
// distance law assumes since the v6 FIX-WALK phase-sign correction in
// walkPhase: phase decreases over distance, so lift = 0 while the foot
// sweeps back under the body), one contact's stance-foot drift
// under this module's distance law is, in stage units:
//     drift = max( |strideUnits − 2A|,  wobble(strideUnits) )
// The first term is the NET slide: the anchor advances strideUnits per
// step while the foot's contact sweep covers only 2A. The second is the
// SHAPE residual: a sinusoid is not a line, so even where the net slide
// vanishes (strideUnits = 2A, the painter's native stride) the foot
// breathes ±0.211·A (≈ 3.9 units walk / 7.2 run) around its plant point
// mid-contact — the floor for ANY driver obeying phase = walkPhase(dist)
// WITH THE SINUSOIDAL PROFILE. The alternatives within that profile are
// provably worse trades (tests6/11 proves all three numerically):
// pinning the anchor to the plant forces stride ≡ native (the feet
// cannot reach plants farther apart than their separation range) AND
// makes phase lead/lag distance by ±0.33 rad mid-step — it breaks the
// distance law to save the plant. At the production stride guidance
// (0.35 × height ≈ 344 units at 1.75 m) the net slide is ≈ 307 units
// ≈ 0.55 m per contact — measured pre-seam by Agent 07 with this very
// tool: 303.9 units walk / 482.5 units jog. Stated, not hidden.
// THE FIX (this module + toon.ts + lib.ts gaitSweep): the painter gained
// a stance-LINEAR profile gated on a new state channel, `strideU` (the
// stride in stage units). This module's driver and gait ClipFns emit it
// from the resolved stride; with it, the planted foot travels at exactly
// the body's speed in the opposite direction through contact — world
// velocity ≈ 0 at ANY stride (post-seam measureStanceDrift on the same
// specs: ≤ 0.1 units, the sampling residual; tests6/07 + tests6/11).
// States staged WITHOUT strideU (hand-rolled phase, pivot turns) keep
// the sinusoidal profile and its bound above — footOffsetX without the
// strideU argument still transcribes that legacy path exactly.
// Measure, don't trust: measureStanceDrift().
import { clamp, lerp, seg, gaitSweep } from './lib';
import { smootherstep, walkBob, walkPhase } from './motion';
import { terrainPose } from './terrain';
import type { GroundSampler } from './terrain';
import { blendPartials, mergePartials } from './clips';
import type { ClipFn, ClipParamDef, RootMotionDef } from './clips';
import type { ToonState } from './toon';

// ---------------------------------------------------------------------------
// Units + painter foot geometry (cited to toon.ts; rig.ts DEFAULT_RIG_GEOMETRY)
// ---------------------------------------------------------------------------

/** Default character height in metres (toon.ts:558, rig.ts geometry). */
export const LOCO_HEIGHT_DEFAULT = 1.75;

/**
 * metresPerStageUnit(heightM) — the toon plane's scale: the plane is
 * H = height / 0.96 stage units tall over 1024 units (toon.ts:569 via
 * rig.ts DEFAULT_RIG_GEOMETRY), so one stage unit is (height/0.96)/1024 m.
 */
export function metresPerStageUnit(heightM = LOCO_HEIGHT_DEFAULT): number {
  return (heightM / 0.96) / 1024;
}

/** stageUnitsPerMetre(heightM) — inverse of metresPerStageUnit. */
export function stageUnitsPerMetre(heightM = LOCO_HEIGHT_DEFAULT): number {
  return 1 / metresPerStageUnit(heightM);
}

/** LOCO_HEAD_TURN — the default headTurn at full lateral travel:
 *  a clear three-quarter turn of the face toward the walk direction that
 *  stays inside the cut-out's readable yaw range (face.ts: gaze saturates
 *  ≈ ±50°; headTurn 0.45 ≈ the feature shift of a firm look-sideways). */
export const LOCO_HEAD_TURN = 0.45;

/** Foot ellipse base offset from the figure centre: hip anchor 42
 *  (toon.ts leg(bx ± 42)) + fx side term 8 + ellipse side term 10 = 60. */
export const FOOT_BASE_X = 60;

/**
 * footSwingAmp(legs) — the painter's foot-swing amplitude A in stage
 * units: fx = sx + sin(phase + sideOffset) · amp · 34 with amp = 0.55 for
 * 'walk' and 1.0 for 'run' (toon.ts leg painter; rig.ts walkAmp/runAmp).
 */
export function footSwingAmp(legs: 'walk' | 'run'): number {
  return legs === 'run' ? 34 : 34 * 0.55;
}

/**
 * footOffsetX(phase, legs, side, strideU?) — the foot ELLIPSE CENTRE's
 * stage-x offset from the figure centre (256), in stage units, EXACTLY
 * as the painter places it. Legacy path (no strideU): fx = (256 +
 * side·42) + sin(phase + (side>0 ? π : 0)) · amp · 34 + side·8, ellipse
 * centre at fx + side·10 (toon.ts leg()). With strideU (the foot-lock
 * channel the driver/gait clips emit), the painter's sweep term is
 * gaitSweep(−(phase + sideOffset)) · strideU/2 instead — the stance-
 * linear profile (lib.ts gaitSweep, shared verbatim with the painter).
 * side −1 = the leg drawn at bx − 42, +1 = bx + 42.
 */
export function footOffsetX(phase: number, legs: 'walk' | 'run', side: -1 | 1, strideU?: number): number {
  if (strideU != null && strideU > 0) {
    return side * FOOT_BASE_X + gaitSweep(-(phase + (side > 0 ? Math.PI : 0))) * (strideU / 2);
  }
  const a = Math.sin(phase + (side > 0 ? Math.PI : 0)) * (legs === 'run' ? 1.0 : 0.55);
  return side * FOOT_BASE_X + a * 34;
}

/**
 * footLift(phase, legs, side) — how high the painter lifts the foot off
 * the feet line (stage units, ≥ 0): max(0, −cos(phase + (side>0 ? π : 0)))
 * · (run 70 / walk 34) (toon.ts leg()). Lift 0 IS ground contact: each
 * foot is in contact for exactly half the cycle, centred where the other
 * foot's lift peaks.
 */
export function footLift(phase: number, legs: 'walk' | 'run', side: -1 | 1): number {
  return Math.max(0, -Math.cos(phase + (side > 0 ? Math.PI : 0))) * (legs === 'run' ? 70 : 34);
}

/**
 * stanceSide(phase) — which foot is in contact at this phase: the side
 * whose lift is 0 and falling/rising through its contact centre. Left
 * (side −1) contact is centred at phase ≡ 0, right (+1) at phase ≡ π.
 */
export function stanceSide(phase: number): -1 | 1 {
  return Math.cos(phase) >= 0 ? -1 : 1;
}

/**
 * nativeLockStride(heightM, legs) — the stride (metres) at which the
 * stance foot's NET slide per contact is zero under the LEGACY
 * sinusoidal profile: strideUnits = 2A (contact endpoints coincide; the
 * sinusoidal mid-contact wobble ±0.211·A remains — see the header note).
 * ≈ 0.067 m walking / 0.121 m running at 1.75 m — the painter's native
 * shuffle stride. Since Agent 07's seam the driver emits strideU and
 * the stance-linear profile locks at any stride; this helper remains
 * the reference for states staged without strideU (hand-rolled phase),
 * where the gap to the 0.35·height production guidance IS the bound.
 */
export function nativeLockStride(heightM = LOCO_HEIGHT_DEFAULT, legs: 'walk' | 'run' = 'walk'): number {
  return 2 * footSwingAmp(legs) * metresPerStageUnit(heightM);
}

// ---------------------------------------------------------------------------
// Styles — one parameter block for all gaits (p0-01 §4.6)
// ---------------------------------------------------------------------------

/**
 * LocoStyleDef — the parameter block every gait style is a preset of.
 * Angles are degrees in drawToon's conventions (lean, arm [shoulder,
 * elbow]); bob values are stage px (drawToon's `bob` adds DOWNWARD px).
 * `strideFactor` multiplies the walkPhase guidance stride (0.35 × height,
 * motion.ts:229). `speed` is the style's natural speed in m/s — a default,
 * always overridable per call.
 */
export interface LocoStyleDef {
  id: string;
  legs: 'walk' | 'run';
  speed: number;
  strideFactor: number;
  /** walkBob amplitude (stage px) */
  bobAmp: number;
  /** constant bob offset (stage px): crouch / stoop drop, added always */
  bobBase: number;
  lean: number;
  headTilt: number;
  /** shoulder swing ±degrees, counter-phase to the same-side leg */
  armAmp: number;
  /** resting [shoulder, elbow] both arms start from */
  armRest: [number, number];
  /** squash accent at the passing phase (weight transfer), ± */
  squashAmp: number;
  /** constant sweat channel (exertion styles), omitted = none */
  sweat?: number;
  /** constant look, for styles with a fixed gaze (sneak) */
  look?: [number, number];
  /** phase-driven look (nervous darting); wins over `look` when present */
  lookFn?: (phase: number) => [number, number];
}

const WALK_BASE = {
  legs: 'walk' as const, bobBase: 0, headTilt: 0, squashAmp: 0,
};

/** Walking styles (brief §Agent 11). Posture channels carry the emotion;
 *  pair with the same-named mood at the shot (face layer owns mood). */
export const WALK_STYLES = {
  normal: { ...WALK_BASE, id: 'walkNormal', speed: 1.35, strideFactor: 1.0, bobAmp: 6, lean: 2, armAmp: 10, armRest: [8, 6] },
  slow: { ...WALK_BASE, id: 'walkSlow', speed: 0.6, strideFactor: 0.8, bobAmp: 4, lean: 1, armAmp: 6, armRest: [8, 6] },
  fast: { ...WALK_BASE, id: 'walkFast', speed: 1.9, strideFactor: 1.18, bobAmp: 7, lean: 5, armAmp: 16, armRest: [10, 10] },
  happy: { ...WALK_BASE, id: 'walkHappy', speed: 1.45, strideFactor: 1.05, bobAmp: 11, lean: 1, armAmp: 17, armRest: [12, 14], squashAmp: 0.025 },
  sad: { ...WALK_BASE, id: 'walkSad', speed: 0.7, strideFactor: 0.85, bobAmp: 3, lean: 7, headTilt: -4, armAmp: 4, armRest: [14, 2] },
  nervous: {
    ...WALK_BASE, id: 'walkNervous', speed: 1.15, strideFactor: 0.55, bobAmp: 3, lean: 3, armAmp: 5, armRest: [16, 30],
    lookFn: (phase: number): [number, number] => [0.28 * Math.sin(phase * 2), 0],
  },
  sneak: {
    ...WALK_BASE, id: 'walkSneak', speed: 0.55, strideFactor: 0.6, bobAmp: 3, bobBase: 6, lean: 9, armAmp: 3,
    // arms + look are POSES.sneak's values (poses.ts:21: armL/armR
    // [35, -55], look [0.5, 0], lean 8 — lean 9 here adds the gait's
    // forward drive) — this style is the locomotion form of that pose;
    // strideFactor 0.6 is poses.ts:51's own pairing note for the pose
    // (walkPhase(dist, stride·0.6) + walkBob(phase, 3)).
    armRest: [35, -55] as [number, number],
    look: [0.5, 0] as [number, number],
  },
  tired: { ...WALK_BASE, id: 'walkTired', speed: 0.8, strideFactor: 0.9, bobAmp: 4, lean: 6, headTilt: -3, armAmp: 3, armRest: [12, 4], squashAmp: -0.012 },
  heavy: { ...WALK_BASE, id: 'walkHeavy', speed: 1.0, strideFactor: 1.05, bobAmp: 8, lean: 4, armAmp: 7, armRest: [10, 8], squashAmp: -0.02 },
} satisfies Record<string, LocoStyleDef>;

const RUN_BASE = {
  legs: 'run' as const, bobBase: 0, headTilt: 0, squashAmp: 0,
};

/** Running styles (brief §Agent 11). */
export const RUN_STYLES = {
  jog: { ...RUN_BASE, id: 'runJog', speed: 2.4, strideFactor: 1.6, bobAmp: 8, lean: 6, armAmp: 20, armRest: [14, 38] },
  sprint: { ...RUN_BASE, id: 'runSprint', speed: 4.2, strideFactor: 2.2, bobAmp: 10, lean: 11, armAmp: 28, armRest: [16, 44] },
  panic: { ...RUN_BASE, id: 'runPanic', speed: 4.6, strideFactor: 2.0, bobAmp: 9, lean: 13, armAmp: 33, armRest: [18, 20], sweat: 0.5 },
  excited: { ...RUN_BASE, id: 'runExcited', speed: 3.3, strideFactor: 1.8, bobAmp: 14, lean: 7, armAmp: 24, armRest: [14, 30], squashAmp: 0.03 },
  exhausted: { ...RUN_BASE, id: 'runExhausted', speed: 1.7, strideFactor: 1.3, bobAmp: 5, lean: 10, headTilt: -5, armAmp: 8, armRest: [14, 6], sweat: 0.7 },
} satisfies Record<string, LocoStyleDef>;

export type WalkStyleId = keyof typeof WALK_STYLES;
export type RunStyleId = keyof typeof RUN_STYLES;
export type LocoStyleRef = WalkStyleId | RunStyleId | LocoStyleDef;

/** styleDefOf(ref) — resolve a style name or a raw def to its block. */
export function styleDefOf(ref: LocoStyleRef): LocoStyleDef {
  if (typeof ref !== 'string') return ref;
  const d = (WALK_STYLES as Record<string, LocoStyleDef>)[ref] ?? (RUN_STYLES as Record<string, LocoStyleDef>)[ref];
  if (!d) throw new Error(`locomotion: unknown style '${ref}'`);
  return d;
}

/** All built-in style defs, walk first — the catalog surface. */
export const LOCO_STYLE_DEFS: LocoStyleDef[] = [
  ...Object.values(WALK_STYLES), ...Object.values(RUN_STYLES),
];

/**
 * GaitOpts — the per-call parameter surface (p0-01 §4.6's
 * LocomotionParams + stride/height). All optional; resolution rules are
 * resolveGait's. NOTE: p0-01's draft `headStabilise` is deliberately NOT
 * here — ToonState has no head-bob channel separable from `bob` (the head
 * rides the body's bob at 0.99×, toon.ts:200), so the parameter would be
 * a no-op, and a no-op parameter is a fake (Rule 8). See p2-11.md.
 */
export interface GaitOpts {
  /** m/s — overrides the style's natural speed */
  speed?: number;
  /** step length in metres — overrides 0.35 · height · strideFactor */
  stride?: number;
  /** character height in metres (stride guidance + unit conversion) */
  height?: number;
  /** multiplier on the style's bob amplitude (def 1) */
  bounce?: number;
  /** absolute shoulder swing ±degrees — overrides the style's armAmp */
  armSwing?: number;
  /** absolute lean degrees — overrides the style's lean */
  lean?: number;
  /** extra constant bob (stage px) — added crouch on top of the style */
  crouch?: number;
  /** 0..1+ energy multiplier on bob + arm swing (def 1) */
  energy?: number;
  /**
   * Travel direction in the plane's local x for facing emission
   * (v6 FIX-WALK): -1, 0 or +1. When non-zero, gait ClipFns merge
   * { flip: dir < 0, headTurn } into the gait state so a clip-driven
   * walker also turns its face into the walk. Default 0 = emit nothing
   * (pre-v6 behaviour; the driver emits facing from its heading instead).
   */
  dir?: number;
  /** headTurn emitted when dir is non-zero (default LOCO_HEAD_TURN) */
  headTurn?: number;
}

export interface ResolvedGait { def: LocoStyleDef; speed: number; stride: number; height: number }

/**
 * resolveGait(def, opts, extra?) — the ONE resolution path for style +
 * options: effective def (bounce/energy/armSwing/lean/crouch applied),
 * speed and stride (guidance stride = 0.35 · height · strideFactor,
 * motion.ts:229). `extra` is a ClipFn's runtime params (same key names;
 * they win over opts). Pure; inputs unmutated.
 */
export function resolveGait(def: LocoStyleDef, opts: GaitOpts = {}, extra?: Record<string, number>): ResolvedGait {
  const o = { ...opts, ...(extra ?? {}) } as GaitOpts;
  const height = o.height ?? LOCO_HEIGHT_DEFAULT;
  const energy = o.energy ?? 1;
  const eff: LocoStyleDef = {
    ...def,
    bobAmp: def.bobAmp * (o.bounce ?? 1) * energy,
    armAmp: (o.armSwing ?? def.armAmp) * (o.armSwing !== undefined ? 1 : energy),
    lean: o.lean ?? def.lean,
    bobBase: def.bobBase + (o.crouch ?? 0),
  };
  return {
    def: eff,
    speed: o.speed ?? def.speed,
    stride: o.stride ?? 0.35 * height * def.strideFactor,
    height,
  };
}

/** gaitStride(def, height, strideOverride?) — the resolved step length (m). */
export function gaitStride(def: LocoStyleDef, height = LOCO_HEIGHT_DEFAULT, strideOverride?: number): number {
  return strideOverride ?? 0.35 * height * def.strideFactor;
}

/**
 * locoState(phase, def) — THE style evaluator: one phase → the
 * locomotion layer's Partial<ToonState> (S1: spread it into the shot's
 * single set() under the base pose, over nothing else of yours).
 * Channels: legs + phase (the painter's cycle), bob (walkBob + the
 * style's constant crouch), lean/headTilt (posture), arms counter-swinging
 * the same-side leg on BOTH sides, with a 0.6 rad elbow lag; squash accent
 * at the passing phase (weight transfer, where |sin phase| → 0);
 * sweat/look where the style declares them. NO mood (face layer's field),
 * NO position (the driver's job).
 * ARM SIGN (v6 FIX-WALK): both shoulders take the SAME signed deviation
 * (+armAmp·sin(phase)). The arm painter already multiplies by side
 * (hand x ∝ side·sin(shoulder°), toon.ts arm()), so identical shoulder
 * deviations move the hands in OPPOSITE x — counter-phase to the same-side
 * foot on both sides (measured corr(hand-x, foot-x) = −1.000 L and R).
 * The pre-fix armR used −armAmp·sin(phase), which put the right arm
 * IN phase with the right leg (corr +1.000 — a one-sided puppet swing).
 */
export function locoState(phase: number, def: LocoStyleDef, strideU?: number): Partial<ToonState> {
  const s = Math.sin(phase);
  const elbowLag = Math.min(6, def.armAmp * 0.35);
  const out: Partial<ToonState> = {
    legs: def.legs,
    phase,
    bob: def.bobBase + walkBob(phase, def.bobAmp),
    lean: def.lean,
    headTilt: def.headTilt,
    armL: [def.armRest[0] + def.armAmp * s, def.armRest[1] + elbowLag * Math.sin(phase - 0.6)],
    armR: [def.armRest[0] + def.armAmp * s, def.armRest[1] + elbowLag * Math.sin(phase + Math.PI - 0.6)],
    squash: def.squashAmp * (1 - Math.abs(s)),
  };
  // Foot-lock (Agent 07 seam a): callers that resolved a gait (driver,
  // gait ClipFns) pass the stride in stage units; the painter then runs
  // the stance-linear profile. locoState itself stays stride-agnostic —
  // a bare locoState(phase, def) call emits no strideU and the painter
  // keeps the legacy sinusoidal profile (documented in the header).
  if (strideU != null && strideU > 0) out.strideU = strideU;
  if (def.sweat !== undefined) out.sweat = def.sweat;
  if (def.lookFn) out.look = def.lookFn(phase);
  else if (def.look) out.look = [def.look[0], def.look[1]];
  return out;
}

/** lerpStyle(a, b, k) — parameter-block interpolation for transitions:
 *  numeric channels lerp, armRest lerps componentwise, discrete channels
 *  (legs, look source, sweat presence) switch at k ≥ 0.5. */
export function lerpStyle(a: LocoStyleDef, b: LocoStyleDef, k: number): LocoStyleDef {
  const kk = clamp(k, 0, 1);
  const hi = kk >= 0.5 ? b : a;
  return {
    id: hi.id,
    legs: hi.legs,
    speed: lerp(a.speed, b.speed, kk),
    strideFactor: lerp(a.strideFactor, b.strideFactor, kk),
    bobAmp: lerp(a.bobAmp, b.bobAmp, kk),
    bobBase: lerp(a.bobBase, b.bobBase, kk),
    lean: lerp(a.lean, b.lean, kk),
    headTilt: lerp(a.headTilt, b.headTilt, kk),
    armAmp: lerp(a.armAmp, b.armAmp, kk),
    armRest: [lerp(a.armRest[0], b.armRest[0], kk), lerp(a.armRest[1], b.armRest[1], kk)],
    squashAmp: lerp(a.squashAmp, b.squashAmp, kk),
    sweat: hi.sweat,
    look: hi.look,
    lookFn: hi.lookFn,
  };
}

// ---------------------------------------------------------------------------
// Gait ClipFns — the catalog items. A gait ClipFn's t is CLIP-LOCAL seconds
// at CONSTANT speed (the params' speed): phase = walkPhase(speed · t,
// stride). For a varying speed profile use the driver (it integrates the
// profile in closed form and evaluates the same locoState).
// ---------------------------------------------------------------------------

/** gaitCycle(def, opts) — any style block as a looping ClipFn. */
export function gaitCycle(def: LocoStyleDef, opts: GaitOpts = {}): ClipFn {
  return (t, params) => {
    const g = resolveGait(def, opts, params);
    const st = locoState(walkPhase(g.speed * t, g.stride), g.def, g.stride * stageUnitsPerMetre(g.height));
    const dir = params?.dir ?? opts.dir ?? 0;
    if (dir) {
      return mergePartials(st, {
        flip: dir < 0,
        headTurn: params?.headTurn ?? opts.headTurn ?? LOCO_HEAD_TURN,
      });
    }
    return st;
  };
}

/** walkCycle(style, opts) — a walking style as a ClipFn.
 *  Usage: `p.set({ ...POSES.idle, ...walkCycle('happy', { speed: 1.2 })(lt) });` */
export function walkCycle(style: LocoStyleRef = 'normal', opts: GaitOpts = {}): ClipFn {
  return gaitCycle(styleDefOf(style), opts);
}

/** runCycle(style, opts) — a running style as a ClipFn. */
export function runCycle(style: LocoStyleRef = 'jog', opts: GaitOpts = {}): ClipFn {
  return gaitCycle(styleDefOf(style), opts);
}

/** Catalog metadata for one style (ClipDef.rootMotion made concrete:
 *  kind 'forward' + the guidance stride it phase-locks to). */
export interface LocoClipMeta { id: string; def: LocoStyleDef; rootMotion: RootMotionDef; params: Record<string, ClipParamDef> }

/** The ClipParamDef surface every gait exposes (Rule 5 names, resolved
 *  by resolveGait). Defaults shown are 'normal' walk's; per-style
 *  speed/stride defaults differ — resolveGait is the truth. */
export const GAIT_PARAM_DEFS: Record<string, ClipParamDef> = {
  speed: { def: 1.35, min: 0.05, max: 6, unit: 'm/s' },
  stride: { def: 0.6125, min: 0.03, max: 2.5, unit: 'm' },
  height: { def: LOCO_HEIGHT_DEFAULT, min: 0.3, max: 4, unit: 'm' },
  bounce: { def: 1, min: 0, max: 3 },
  armSwing: { def: 10, min: 0, max: 45, unit: 'deg' },
  lean: { def: 2, min: -15, max: 20, unit: 'deg' },
  crouch: { def: 0, min: 0, max: 60, unit: 'stage px' },
  energy: { def: 1, min: 0, max: 2 },
  dir: { def: 0, min: -1, max: 1 },
  headTurn: { def: LOCO_HEAD_TURN, min: 0, max: 1 },
};

/** LOCO_CLIP_META — metadata for every built-in gait style. */
export const LOCO_CLIP_META: LocoClipMeta[] = LOCO_STYLE_DEFS.map((def) => ({
  id: def.id,
  def,
  rootMotion: { kind: 'forward', stride: gaitStride(def) },
  params: GAIT_PARAM_DEFS,
}));

// ---------------------------------------------------------------------------
// Transitions — accel / decel (incl. skid stop) / turn.
// Distance laws are CLOSED FORM (smootherstep's integral is a polynomial:
// ∫ smootherstep = u⁶ − 3u⁵ + 2.5u⁴), so the driver's phase — derived from
// the same distance — stays coherent with the pose by construction.
// ---------------------------------------------------------------------------

/** smootherInt(u) — ∫₀^u smootherstep(w) dw = u⁶ − 3u⁵ + 2.5u⁴ (u clamped).
 *  smootherInt(1) = 0.5 exactly (the curve is symmetric). */
export function smootherInt(u: number): number {
  const x = clamp(u, 0, 1);
  return x * x * x * x * (x * (x - 3) + 2.5);
}

/** accelDistance(tau, dur, v0, v1) — distance covered by tau into an
 *  accel whose speed profile is v0 → v1 on smootherstep: at tau = dur,
 *  dur · (v0 + v1) / 2 exactly. */
export function accelDistance(tau: number, dur: number, v0: number, v1: number): number {
  if (!(dur > 0)) return 0;
  const u = clamp(tau / dur, 0, 1);
  return dur * (v0 * u + (v1 - v0) * smootherInt(u));
}

/** accelSpeed(tau, dur, v0, v1) — the profile accelDistance integrates. */
export function accelSpeed(tau: number, dur: number, v0: number, v1: number): number {
  if (!(dur > 0)) return v1;
  return lerp(v0, v1, smootherstep(clamp(tau / dur, 0, 1)));
}

/**
 * ringKernel(x) — a damped overshoot ring that starts at EXACTLY 0
 * (motion.settle starts at −1 by design — it models a channel offset —
 * which would teleport the position at τ = 0): e^(−3x)·sin(2π·1.6·x),
 * first peak ≈ +0.68 at x ≈ 0.1 s, ringing to 0. Zero at 0, smooth
 * everywhere, analytic — the skid's surge-and-catch shape.
 */
export function ringKernel(x: number): number {
  return x <= 0 ? 0 : Math.exp(-3 * x) * Math.sin(2 * Math.PI * 1.6 * x);
}

/**
 * decelDistance(tau, dur, v0, skidM = 0) — distance into a stop from v0.
 * Smooth stop (skidM = 0): speed v0·(1 − smootherstep(u)), distance
 * v0·dur·(u − smootherInt(u)); total v0·dur/2 exactly.
 * Skid stop (skidM > 0, metres of overshoot): speed profile (1−u)⁴ —
 * a hard initial bite, total base distance v0·dur/5 — plus a ringing
 * overshoot term skidM · ringKernel(τ) · (1 − u): the position surges
 * past the stop point and rings back, landing EXACTLY on the base
 * total at u = 1 (the (1−u) envelope zeroes the ring there), and
 * starting at exactly 0 (the kernel does).
 */
export function decelDistance(tau: number, dur: number, v0: number, skidM = 0): number {
  if (!(dur > 0)) return 0;
  const u = clamp(tau / dur, 0, 1);
  if (skidM > 0) {
    return v0 * dur * ((1 - Math.pow(1 - u, 5)) / 5) + skidM * ringKernel(tau) * (1 - u);
  }
  return v0 * dur * (u - smootherInt(u));
}

/** decelSpeed(tau, dur, v0, skid) — the base speed profile decelDistance
 *  integrates (skid's ring derivative excluded; informational). */
export function decelSpeed(tau: number, dur: number, v0: number, skid = false): number {
  if (!(dur > 0)) return 0;
  const u = clamp(tau / dur, 0, 1);
  return skid ? v0 * Math.pow(1 - u, 4) : v0 * (1 - smootherstep(u));
}

/**
 * decelState(def, phase, tau, dur, skidM) — the stopping pose: the gait
 * state (at the caller's distance-derived phase) crossfaded into a stand
 * over the last quarter (blendPartials, clips.ts), plus — for a skid —
 * a lean/squash ring (ringKernel, starting once the bite lands at
 * 0.3·dur) as the body overshoots and catches itself. The ring is 0 at
 * the segment's start, so a skid stop never pops against the previous
 * segment's last frame. Phase freezes because distance does.
 */
export function decelState(def: LocoStyleDef, phase: number, tau: number, dur: number, skidM = 0, strideU?: number): Partial<ToonState> {
  const u = dur > 0 ? clamp(tau / dur, 0, 1) : 1;
  const moving = locoState(phase, def, strideU);
  const stand: Partial<ToonState> = {
    legs: 'stand', phase: 0, bob: def.bobBase, lean: def.lean * 0.35,
    headTilt: def.headTilt,
    armL: [def.armRest[0], def.armRest[1]], armR: [def.armRest[0], def.armRest[1]],
    squash: 0,
  };
  let out = blendPartials(moving, stand, smootherstep(seg(u, 0.75, 1)));
  if (skidM > 0) {
    const ring = ringKernel(tau - dur * 0.3);
    out = mergePartials(out, {
      lean: (out.lean ?? 0) + 9 * ring * Math.min(1, skidM / 0.12),
      squash: (out.squash ?? 0) + 0.05 * ring,
    });
  }
  return out;
}

export interface AccelOpts extends GaitOpts { dur?: number; fromSpeed: number; toSpeed: number; from?: LocoStyleRef }

/**
 * accelClip(toStyle, opts) — a one-shot ClipFn accelerating fromSpeed →
 * toSpeed over dur (default 0.6 s), blending the from-style's parameter
 * block into the to-style's on smootherstep while phase follows the
 * closed-form distance. After dur it holds the to-style's gait at
 * toSpeed (it is a transition INTO a gait, not a stop).
 */
export function accelClip(to: LocoStyleRef, opts: AccelOpts): ClipFn {
  const toDef = styleDefOf(to);
  const fromDef = opts.from !== undefined ? styleDefOf(opts.from) : toDef;
  const dur = opts.dur ?? 0.6;
  return (t) => {
    const tau = Math.max(0, t);
    const g = resolveGait(toDef, opts);
    // past dur the gait continues AT toSpeed (a transition INTO a gait)
    const s = tau <= dur
      ? accelDistance(tau, dur, opts.fromSpeed, opts.toSpeed)
      : accelDistance(dur, dur, opts.fromSpeed, opts.toSpeed) + opts.toSpeed * (tau - dur);
    const phase = walkPhase(s, g.stride);
    const eff = lerpStyle(resolveGait(fromDef, opts).def, g.def, smootherstep(dur > 0 ? clamp(tau / dur, 0, 1) : 1));
    return locoState(phase, eff, g.stride * stageUnitsPerMetre(g.height));
  };
}

export interface DecelOpts extends GaitOpts { dur?: number; fromSpeed: number; skid?: number }

/**
 * decelClip(style, opts) — a one-shot ClipFn stopping from fromSpeed
 * over dur (default 0.7 s). `skid` (metres of overshoot, e.g. 0.12)
 * selects the skid stop: hard bite, position ring, lean/squash settle.
 * After the stop the stand holds (the settle tail decays analytically).
 */
export function decelClip(style: LocoStyleRef, opts: DecelOpts): ClipFn {
  const def = styleDefOf(style);
  const dur = opts.dur ?? 0.7;
  const skidM = opts.skid ?? 0;
  return (t) => {
    const tau = Math.max(0, t);
    const g = resolveGait(def, opts);
    const s = decelDistance(Math.min(tau, dur), dur, opts.fromSpeed, skidM);
    return decelState(g.def, walkPhase(s, g.stride), tau, dur, skidM, g.stride * stageUnitsPerMetre(g.height));
  };
}

/**
 * turnState(phase, def, u, dir) — the in-place pivot pose: walk legs at
 * the caller's phase (the driver advances it steps·π over the turn),
 * small bob, a lean INTO the turn peaking mid-pivot (sin π·u), arms at
 * rest (a pivot is a feet-and-hips move; acting layers add the rest).
 */
export function turnState(phase: number, def: LocoStyleDef, u: number, dir: 1 | -1): Partial<ToonState> {
  return {
    legs: 'walk',
    phase,
    bob: def.bobBase + walkBob(phase, 4),
    lean: def.lean + dir * 3 * Math.sin(Math.PI * clamp(u, 0, 1)),
    headTilt: def.headTilt,
    armL: [def.armRest[0], def.armRest[1]],
    armR: [def.armRest[0], def.armRest[1]],
    squash: 0,
  };
}

export interface TurnOpts extends GaitOpts { dir?: 1 | -1; steps?: number; stepDur?: number; style?: LocoStyleRef }

/**
 * turnClip(opts) — pivot in place over `steps` steps (default 3, 0.22 s
 * each): phase advances steps·π on smootherstep; the FACING change is
 * not in ToonState — the driver's turn segment (or the shot, via the
 * plane's yaw) owns it: total angle = steps · stepAngle, see the driver.
 * Returns { duration, fn } — fn is the ClipFn.
 */
export function turnClip(opts: TurnOpts = {}): { duration: number; fn: ClipFn } {
  const steps = opts.steps ?? 3;
  const duration = steps * (opts.stepDur ?? 0.22);
  const dir = opts.dir ?? 1;
  const def = resolveGait(styleDefOf(opts.style ?? 'normal'), opts).def;
  return {
    duration,
    fn: (t) => {
      const u = duration > 0 ? clamp(t / duration, 0, 1) : 1;
      return turnState(-Math.PI * steps * smootherstep(u), def, u, dir);
    },
  };
}

// ---------------------------------------------------------------------------
// The root-motion driver — segments over a path, pure in t.
//
// A path is a start point + heading + a list of segments. Travel segments
// (steady / accel / decel) advance along the CURRENT heading; a turn
// segment pivots in place (position fixed, facing += angle, phase +=
// steps·π of shuffle). The driver integrates NOTHING at eval time: the
// segment table below carries closed-form start distance / phase /
// position / heading per segment, so locoFrameAt(spec, t) is exact under
// random-access seeking (Hard Law 3). One stride per segment (the
// segment's style guidance stride, or spec.stride for all): phase
// accumulates dist/stride·π per segment, so a walk→run accel changes
// stride at the segment boundary without a phase pop.
// ---------------------------------------------------------------------------

export type LocoSegment =
  | { kind: 'steady'; style: LocoStyleRef; speed?: number; dur: number }
  | { kind: 'accel'; style: LocoStyleRef; from?: LocoStyleRef; fromSpeed: number; toSpeed: number; dur: number }
  | { kind: 'decel'; style: LocoStyleRef; fromSpeed: number; dur: number; skid?: number }
  | { kind: 'turn'; angle: number; steps?: number; dur: number; style?: LocoStyleRef };

export interface LocomotionSpec {
  /** start point in the world (x, z), metres */
  start: [number, number];
  /** initial facing, radians: travel direction = [sin(h), cos(h)] in (x, z) — orbit()'s convention (motion.ts) */
  heading: number;
  /** character height (m) for stride guidance; default 1.75 */
  height?: number;
  /** one stride (m) for every segment — overrides per-style guidance */
  stride?: number;
  /** GaitOpts applied to every segment's style (energy, crouch, …) */
  params?: GaitOpts;
  /**
   * Emit facing with the gait (v6 FIX-WALK): every LocoFrame gains
   * `flip` + `headTurn`, merged into `state`, so a walking character's
   * face turns INTO its travel instead of staring front (the second half
   * of the user's "walking backward, face front" report). Default true;
   * set false to stage facing by hand (exotic cameras, deliberate
   * face-front walks). See facingOf for the staging model.
   */
  facing?: boolean;
  /** headTurn amount at full lateral travel (default LOCO_HEAD_TURN) */
  headTurn?: number;
  /**
   * Terrain hook (v7.6, opt-in): a GroundSampler (core/terrain.ts) the
   * path walks over. Each LocoFrame then carries `groundY` — the ground
   * height at the frame's position, for the shot to pass as Toon#at's
   * groundY argument — and the gait state's `lean` gains the ground's
   * pitch along the current heading (degrees, figure-local: lean
   * mirrors with flip in the painter, toon.ts, so an uphill walker tips
   * toward the slope in both travel directions). With no `ground`, the
   * state is byte-identical to pre-v7.6 and groundY reads 0.
   */
  ground?: GroundSampler;
  segments: LocoSegment[];
}

/**
 * facingOf(heading, amt) — the driver's facing emission for one frame.
 * Staging model: profile/billboard staging (the plane face()s the camera;
 * the drawing's local +x projects to screen-right). flip mirrors the
 * drawing when travel's world-x component is negative, so the figure's
 * drawn front-side leads the walk in both directions; headTurn is
 * amt · |sin(heading)| in LOCAL space — because flip mirrors the canvas,
 * a positive local turn shifts the face toward travel on screen in BOTH
 * directions, and purely depth-wise travel (|sin| → 0, toward/away from
 * camera) correctly keeps the face front. During turn segments the
 * caller passes the interpolated heading, so the face leads the pivot.
 */
export function facingOf(heading: number, amt: number = LOCO_HEAD_TURN): { flip: boolean; headTurn: number } {
  const dx = Math.sin(heading);
  return { flip: dx < 0, headTurn: amt * Math.abs(dx) };
}

/** One evaluated frame of the driver. `at` is what the shot hands to
 *  Toon#at (as at[0], groundY, at[1]); `state` goes to Toon#set merged
 *  at the locomotion layer; `facing` is the plane yaw for the shot;
 *  `flip`/`headTurn` are the emitted facing (also merged into `state`
 *  unless the spec set facing: false — then both read false/0). */
export interface LocoFrame {
  at: [number, number];
  /** ground height (m) at `at` when the spec declared `ground`
   *  (core/terrain.ts); 0 otherwise. The shot passes it as Toon#at's
   *  groundY argument: `hero.at(f.at[0], f.groundY, f.at[1])`. */
  groundY: number;
  facing: number;
  flip: boolean;
  headTurn: number;
  state: Partial<ToonState>;
  phase: number;
  /** total distance travelled along the path (m) */
  distance: number;
  /** current (analytic) speed (m/s); the skid ring's derivative is excluded */
  speed: number;
  segment: number;
  localT: number;
}

interface SegRow {
  seg: LocoSegment;
  t0: number; dur: number;
  dist: number; phaseAdv: number;
  phase0: number; pos0: [number, number]; heading0: number;
  stride: number; def: LocoStyleDef; fromDef: LocoStyleDef; speed: number;
  /** character height (m) — converts the row's stride to stage units for
   *  the foot-lock channel (strideU) at eval time */
  heightM: number;
}

function dirOf(heading: number): [number, number] {
  return [Math.sin(heading), Math.cos(heading)];
}

function buildRows(spec: LocomotionSpec): SegRow[] {
  if (!spec.segments || spec.segments.length === 0) {
    throw new Error('locomotion: spec.segments is empty — a path needs at least one segment');
  }
  const height = spec.height ?? LOCO_HEIGHT_DEFAULT;
  const rows: SegRow[] = [];
  let t0 = 0, phase = 0, heading = spec.heading;
  let pos: [number, number] = [spec.start[0], spec.start[1]];
  for (const segDef of spec.segments) {
    const dur = Math.max(0, segDef.dur);
    let dist = 0, phaseAdv = 0, stride = spec.stride ?? 0.35 * height;
    let def = WALK_STYLES.normal as LocoStyleDef, fromDef = def, speed = 0;
    if (segDef.kind === 'turn') {
      def = resolveGait(styleDefOf(segDef.style ?? 'normal'), spec.params ?? {}).def;
      fromDef = def;
      phaseAdv = -Math.PI * (segDef.steps ?? 3); // walkPhase's sign: phase DECREASES as the cycle advances (FIX-WALK)
    } else {
      def = resolveGait(styleDefOf(segDef.style), spec.params ?? {}).def;
      fromDef = segDef.kind === 'accel' && segDef.from !== undefined
        ? resolveGait(styleDefOf(segDef.from), spec.params ?? {}).def : def;
      stride = spec.stride ?? gaitStride(def, height);
      if (segDef.kind === 'steady') {
        speed = segDef.speed ?? def.speed;
        dist = speed * dur;
      } else if (segDef.kind === 'accel') {
        speed = segDef.toSpeed;
        dist = accelDistance(dur, dur, segDef.fromSpeed, segDef.toSpeed);
      } else {
        dist = decelDistance(dur, dur, segDef.fromSpeed, segDef.skid ?? 0);
      }
      phaseAdv = walkPhase(dist, stride);
    }
    rows.push({ seg: segDef, t0, dur, dist, phaseAdv, phase0: phase, pos0: pos, heading0: heading, stride, def, fromDef, speed, heightM: height });
    // advance the table (closed-form sums — this is the ONLY accumulation,
    // done once at build, never at eval)
    const d = dirOf(heading);
    pos = [pos[0] + d[0] * dist, pos[1] + d[1] * dist];
    phase += phaseAdv;
    t0 += dur;
    if (segDef.kind === 'turn') heading += segDef.angle;
  }
  return rows;
}

/** locoDuration(spec) — total path duration (s). */
export function locoDuration(spec: LocomotionSpec): number {
  return buildRows(spec).reduce((a, r) => a + r.dur, 0);
}

/** locoTotalDistance(spec) — total path length (m), turns excluded. */
export function locoTotalDistance(spec: LocomotionSpec): number {
  return buildRows(spec).reduce((a, r) => a + r.dist, 0);
}

function evalRow(row: SegRow, t: number): LocoFrame {
  const segDef = row.seg;
  const tau = clamp(t - row.t0, 0, row.dur);
  const u = row.dur > 0 ? tau / row.dur : 1;
  const heading = row.heading0;
  if (segDef.kind === 'turn') {
    const k = smootherstep(u);
    return {
      at: [row.pos0[0], row.pos0[1]],
      groundY: 0, // the locomotion() wrapper samples the spec's ground, when declared
      facing: heading + segDef.angle * k,
      flip: false, headTurn: 0, // the locomotion() wrapper applies facing from the interpolated heading
      state: turnState(row.phase0 + row.phaseAdv * k, row.def, u, (segDef.angle >= 0 ? 1 : -1) as 1 | -1),
      phase: row.phase0 + row.phaseAdv * k,
      distance: 0, speed: 0, segment: -1, localT: tau,
    };
  }
  let sLoc = 0, speed = 0;
  let state: Partial<ToonState>;
  const strideU = row.stride * stageUnitsPerMetre(row.heightM);
  if (segDef.kind === 'steady') {
    speed = segDef.speed ?? row.def.speed;
    sLoc = speed * tau;
    state = locoState(row.phase0 + walkPhase(sLoc, row.stride), row.def, strideU);
  } else if (segDef.kind === 'accel') {
    speed = accelSpeed(tau, row.dur, segDef.fromSpeed, segDef.toSpeed);
    sLoc = accelDistance(tau, row.dur, segDef.fromSpeed, segDef.toSpeed);
    const eff = lerpStyle(row.fromDef, row.def, smootherstep(u));
    state = locoState(row.phase0 + walkPhase(sLoc, row.stride), eff, strideU);
  } else {
    speed = decelSpeed(tau, row.dur, segDef.fromSpeed, (segDef.skid ?? 0) > 0);
    sLoc = decelDistance(tau, row.dur, segDef.fromSpeed, segDef.skid ?? 0);
    state = decelState(row.def, row.phase0 + walkPhase(sLoc, row.stride), tau, row.dur, segDef.skid ?? 0, strideU);
  }
  const d = dirOf(heading);
  const phase = row.phase0 + walkPhase(sLoc, row.stride);
  return {
    at: [row.pos0[0] + d[0] * sLoc, row.pos0[1] + d[1] * sLoc],
    groundY: 0, // the locomotion() wrapper samples the spec's ground, when declared
    facing: heading,
    flip: false, headTurn: 0, // the locomotion() wrapper applies facing from the heading
    state,
    phase,
    distance: sLoc, speed, segment: -1, localT: tau,
  };
}

/**
 * locomotion(spec) — build the driver ONCE, evaluate frames with the
 * returned pure function (the shot-loop form). The returned LocoFrame's
 * `distance` is TOTAL distance along the path (segment-local + all
 * previous segments), `segment` the active segment index.
 * Usage: `const drive = locomotion({ start: [-3, 0], heading: Math.PI / 2,
 *   segments: [{ kind: 'steady', style: 'normal', dur: 2 },
 *              { kind: 'decel', style: 'normal', fromSpeed: 1.35, dur: 0.7 }] });
 *         const f = drive(lt); hero.at(f.at[0], 0, f.at[1]); hero.set({ ...base, ...f.state });`
 */
export function locomotion(spec: LocomotionSpec): (t: number) => LocoFrame {
  const rows = buildRows(spec);
  const distBefore = rows.map((_, i) => rows.slice(0, i).reduce((a, r) => a + r.dist, 0));
  const emitFacing = spec.facing !== false;
  const amt = spec.headTurn ?? LOCO_HEAD_TURN;
  return (t: number) => {
    let idx = rows.findIndex((r) => t < r.t0 + r.dur);
    if (idx === -1) idx = rows.length - 1;
    if (t < 0) idx = 0;
    const frame = evalRow(rows[idx], t);
    frame.segment = idx;
    frame.distance = rows[idx].seg.kind === 'turn' ? distBefore[idx] : distBefore[idx] + frame.distance;
    if (emitFacing) {
      // Facing rides the frame's CURRENT heading (turn segments already
      // interpolated it), so it persists through decel/stand (heading is
      // unchanged after a stop) and leads pivots. Merged LAST into the
      // locomotion layer's state: a shot spreading f.state into set()
      // gets it by default; face-layer state spread after it still wins.
      const fc = facingOf(frame.facing, amt);
      frame.flip = fc.flip;
      frame.headTurn = fc.headTurn;
      frame.state = mergePartials(frame.state, { flip: fc.flip, headTurn: fc.headTurn });
    }
    if (spec.ground) {
      // Terrain hook (see LocomotionSpec.ground): root height for the
      // shot's Toon#at groundY + the ground's pitch along the CURRENT
      // heading folded into lean (degrees; figure-local, so the
      // painter's flip mirroring keeps the tip toward the slope).
      const tp = terrainPose(spec.ground, frame.at[0], frame.at[1], frame.facing);
      frame.groundY = tp.y;
      frame.state = mergePartials(frame.state, { lean: (frame.state.lean ?? 0) + tp.pitch * 180 / Math.PI });
    }
    return frame;
  };
}

/** locoFrameAt(spec, t) — one-shot evaluation (builds the table per
 *  call; prefer locomotion() in a shot loop). */
export function locoFrameAt(spec: LocomotionSpec, t: number): LocoFrame {
  return locomotion(spec)(t);
}

// ---------------------------------------------------------------------------
// Foot-drift measurement — the foot-locking evidence, as a tool (QA and
// Agent 27 consume this; it renders nothing).
//
// Model: profile staging — the plane's local +x axis aligned with the
// travel direction (painter +x TOWARD travel; since the v6 FIX-WALK
// phase-sign correction the painter's contact phase reads correctly in
// this orientation: the planted foot sweeps back under the body). The
// stance foot's world position is at + facingDir · (footOffsetX(phase,
// legs, stance) · metresPerUnit). A contact is a maximal run of samples
// sharing a stance side inside one segment; drift is the max distance
// from the contact's first sample. Analytic prediction per contact:
// |strideUnits − 2A|.
// ---------------------------------------------------------------------------

export interface ContactDrift {
  segment: number; side: -1 | 1; t0: number; t1: number;
  driftM: number; driftUnits: number;
}

export interface StanceDriftReport {
  maxDriftM: number; maxDriftUnits: number;
  contacts: ContactDrift[];
}

/** stanceFootWorld(spec, t) — the stance foot's world (x, z) at t under
 *  the measurement model above, with the side that is in contact. */
export function stanceFootWorld(spec: LocomotionSpec, t: number): { side: -1 | 1; world: [number, number] } {
  const f = locoFrameAt(spec, t);
  const legs = f.state.legs === 'run' ? 'run' : 'walk';
  const side = stanceSide(f.phase);
  const height = spec.height ?? LOCO_HEIGHT_DEFAULT;
  const along = footOffsetX(f.phase, legs, side, f.state.strideU) * metresPerStageUnit(height);
  const d = dirOf(f.facing);
  return { side, world: [f.at[0] + d[0] * along, f.at[1] + d[1] * along] };
}

/**
 * measureStanceDrift(spec, dt = 1/240) — sample the path and report the
 * stance foot's drift per contact + the max. The driver emits strideU,
 * so the painter runs the stance-linear profile and the expectation is
 * now ≈ 0 at EVERY stride (sampling residual only, ≤ ~0.1 units at the
 * default dt) — asserted in tests6/11 + tests6/07. The pre-seam bound
 * (≈ 0.211·A wobble at the native stride, |strideUnits − 2A| net slide
 * at production strides) still governs states staged WITHOUT strideU;
 * footOffsetX without its strideU argument transcribes that path.
 */
export function measureStanceDrift(spec: LocomotionSpec, dt = 1 / 240): StanceDriftReport {
  const drive = locomotion(spec);
  const total = locoDuration(spec);
  const height = spec.height ?? LOCO_HEIGHT_DEFAULT;
  const mpu = metresPerStageUnit(height);
  const contacts: ContactDrift[] = [];
  let cur: (ContactDrift & { ox: number; oz: number; seg: number }) | null = null;
  const n = Math.max(1, Math.ceil(total / dt));
  for (let i = 0; i <= n; i++) {
    const t = Math.min(total, i * dt);
    const f = drive(t);
    const legs = f.state.legs === 'run' ? 'run' : 'walk';
    const side = stanceSide(f.phase);
    const along = footOffsetX(f.phase, legs, side, f.state.strideU) * mpu;
    const d = dirOf(f.facing);
    const wx = f.at[0] + d[0] * along, wz = f.at[1] + d[1] * along;
    if (!cur || cur.side !== side || cur.seg !== f.segment) {
      if (cur) contacts.push({ segment: cur.segment, side: cur.side, t0: cur.t0, t1: cur.t1, driftM: cur.driftM, driftUnits: cur.driftM / mpu });
      cur = { segment: f.segment, side, t0: t, t1: t, driftM: 0, driftUnits: 0, ox: wx, oz: wz, seg: f.segment };
    }
    cur.t1 = t;
    const dd = Math.hypot(wx - cur.ox, wz - cur.oz);
    if (dd > cur.driftM) cur.driftM = dd;
  }
  if (cur) contacts.push({ segment: cur.segment, side: cur.side, t0: cur.t0, t1: cur.t1, driftM: cur.driftM, driftUnits: cur.driftM / mpu });
  const maxDriftM = contacts.reduce((a, c) => Math.max(a, c.driftM), 0);
  return { maxDriftM, maxDriftUnits: maxDriftM / mpu, contacts };
}
