// actions.ts — v6 action sequences (Phase 2, Agent 12): jump / fall / recover
// as parameterised ClipFns + closed-form root-motion arcs.
//
// CONTRACT — Phase 2/3 seats (10 controller, 19 interactions, 25 audio) may
// rely on everything exported here. Changes to phase timings, the gravity
// fit, or event cue names need a phase-gate note in findings6.
//
// SEAM S1 (ADR-1) + the ΔC-5 corollary: a clip cannot move a character —
// ToonState carries no position, position is toon.at() (the shot's job).
// So an ActionClip is a BUNDLE of pure functions of clip-local t:
//   fn(t)     → Partial<ToonState>   (the S1 state currency, set() as usual)
//   rootY(t)  → height above the ground the clip started on, STAGE UNITS, +up
//   rootX(t)  → horizontal displacement from clip start, STAGE UNITS,
//               + = the clip's `dir` (pre-flip; a flipped toon mirrors it)
// The shot composes them, e.g.:
//   const j = jump({ apex: 200, distance: 260 });
//   hero.set(j.fn(lt));
//   hero.at(x0 + stageToM(j.rootX(lt), h), groundY + stageToM(j.rootY(lt), h), z);
// rootOffsetM(clip, t, heightM) returns that {dx, dy} in metres directly.
// rootY/rootX are CLOSED FORM (ballistic segments between anchored events),
// never integrated — evaluating t=3.0 then t=1.0 is exact (Hard Law 3,
// unit-proven in tests6/12).
//
// UNITS: seconds; stage units (the drawToon stage, 512×1024 — rig.ts);
// degrees for lean/arm channels (toon convention); squash follows
// drawToon's own sign (toon.ts:282 scales the head (1 − 0.3·s, 1 + s)):
// POSITIVE squash = stretch, NEGATIVE = compression. Every *Squash param
// below is a positive DEPTH, applied negative by the code.
//
// GRAVITY — fitted, not physical. STAGE_UNITS_PER_M = 1024·0.96/1.75 ≈
// 561.74 (the stage is H = height/0.96 metres tall, toon.ts:569; default
// height 1.75 m). Real gravity would be 9.81 m/s² ≈ 5511 units/s²
// (G_REAL, exported for high-drama falls). The DEFAULT is fitted to the
// only shipped jump in delivered work: the chicken's hop off the block
// (headless-chicken S07) — a 0.22 m sine arc over 0.55 s. Matched to a
// ballistic parabola with the same apex and airtime, that arc implies
// g = 8h/T² = 8·0.22/0.55² ≈ 5.82 m/s² ≈ 3268 units/s² = G_DEFAULT.
// At G_DEFAULT a 1 m hop (562 units) flies for ≈ 1.17 s — the floaty,
// readable cadence the shipped film already uses. QA should judge new
// work against that hop (apex + airtime), not against a physics textbook:
// if a jump reads "heavy", raise apex before touching g; g is the module's
// shared clock and changing it re-times every action at once.
//
// FALLS in a 2D cut-out are lean-tips: drawToon rotates the whole figure
// about the FEET (toon.ts:197), so a fall is lean → ±82° with gravity-
// shaped (accelerating) easing, variant choreography in the arms/head/
// legs, and an impact squash + settle ring (motion.ts settle, the
// episode-proven 2.7 Hz / 5.5 decay wobble) on contact. A figure at 82°
// lies along the ground from its feet anchor toward `dir` — frame for
// that length (≈ the character's height) in the WORLD. On the cut-out
// CANVAS the lying family paints past the side edge at its rest
// anchor: lean rotates about the feet, and the measured zero-excursion
// lean ceiling is 37° (adult) / 52° (kid & 0.5 m) (LEAN_CANVAS_CEILING_DEG
// below; P2 scale matrix p2-03, re-verified p3-12). LIE_LEAN_DEG (82°)
// and SIDE_LIE_LEAN_DEG (64°) exceed that ceiling BY DESIGN — they are
// the sequence-join contract, and capping them would rewrite the
// fall/recovery clips. Canvas safety is the painter's job, not the
// clips': solveCanvasAnchor (toon.ts, v7 P2) re-anchors high-|lean|
// states inside the canvas and Toon#set counter-offsets the mesh, so
// the world lie stays exact while the canvas audit passes (measured
// post-anchor: every lying-family row fits within the solver's 4-unit
// inset at all scales, op-stream residue ≤ 2.0 units — p3-12 re-run).
// The lying states are exported (lyingState /
// sideLyingState) because sequence joins depend on them: a fall's
// endState IS lyingState(dir), rollOver starts exactly there, and
// pushUpToStand's `from` names which lying state it starts from.
//
// EVENTS: ClipEvent markers (clips.ts) at takeoff / impact / recovery
// beats. Compiling them to Cue[] is the S3 seam; Agent 25 maps the cue
// names ('takeoff', 'land', 'trip', 'slip', 'fall-impact',
// 'lose-balance', 'recover', 'roll', 'push-up') to sounds. Gains are
// impact-scaled where the impact has a speed, constants otherwise.
import { clamp, lerp, seg } from './lib';
import { settle, smootherstep, springStep } from './motion';
import type { ClipEvent, ClipFn } from './clips';
import type { Mood, ToonState } from './toon';

// ---------------------------------------------------------------------------
// Scale + gravity
// ---------------------------------------------------------------------------

/** Stage units per metre at the default 1.75 m character height:
 *  the stage is H = height/0.96 m tall for 1024 units (toon.ts:569). */
export const STAGE_UNITS_PER_M = (1024 * 0.96) / 1.75;

/** Module gravity, stage units/s² — FITTED to shipped work (see header):
 *  ≈ 5.82 m/s² at default scale. Cartoon-floaty on purpose. */
export const G_DEFAULT = 3268;

/** True gravity in stage units/s² (≈ 9.81 m/s² at default scale) —
 *  pass as `g` for falls that should feel dangerous, never as a default. */
export const G_REAL = 5511;

/** stageToM(units, heightM) — stage units → metres for a character of
 *  the given height (root arcs feed toon.at(), which speaks metres). */
export function stageToM(units: number, heightM = 1.75): number {
  return (units * (heightM / 0.96)) / 1024;
}

// ---------------------------------------------------------------------------
// Ballistic arcs — the closed-form root trajectories everything composes.
// All pure; degenerate inputs (apex/height/g ≤ 0, non-finite) yield 0s,
// never NaN.
// ---------------------------------------------------------------------------

const sane = (v: number, def: number) => (Number.isFinite(v) ? v : def);

/** jumpFlightTime(apex, g) — airtime of a symmetric ballistic hop that
 *  peaks at `apex` stage units: T = 2·√(2·apex/g). */
export function jumpFlightTime(apex: number, g: number = G_DEFAULT): number {
  if (!(apex > 0) || !(g > 0)) return 0;
  return 2 * Math.sqrt((2 * apex) / g);
}

/** jumpY(tau, apex, g) — height at tau seconds after takeoff:
 *  v0·tau − g·tau²/2 with v0 = √(2·g·apex). 0 outside [0, flightTime];
 *  exactly 0 at both ends, exactly `apex` at the midpoint. */
export function jumpY(tau: number, apex: number, g: number = G_DEFAULT): number {
  const T = jumpFlightTime(apex, g);
  if (T <= 0 || tau <= 0 || tau >= T) return 0;
  const v0 = Math.sqrt(2 * g * apex);
  return v0 * tau - 0.5 * g * tau * tau;
}

/** jumpVelY(tau, apex, g) — vertical velocity (units/s, +up); at tau=0
 *  it is +√(2·g·apex), at landing −√(2·g·apex). For stretch shaping and
 *  impact gains. */
export function jumpVelY(tau: number, apex: number, g: number = G_DEFAULT): number {
  if (!(apex > 0) || !(g > 0)) return 0;
  return Math.sqrt(2 * g * apex) - g * tau;
}

/** fallTime(height, g) — seconds to drop `height` stage units from rest:
 *  √(2·height/g). */
export function fallTime(height: number, g: number = G_DEFAULT): number {
  if (!(height > 0) || !(g > 0)) return 0;
  return Math.sqrt((2 * height) / g);
}

/** fallY(tau, height, g) — height REMAINING at tau into a drop from rest:
 *  height − g·tau²/2, floored at 0 (0 from impact on). */
export function fallY(tau: number, height: number, g: number = G_DEFAULT): number {
  if (!(height > 0) || !(g > 0)) return 0;
  if (tau <= 0) return height;
  return Math.max(0, height - 0.5 * g * tau * tau);
}

/** fallSpeed(tau, height, g) — downward speed at tau, capped at the
 *  impact speed once the drop is over. */
export function fallSpeed(tau: number, height: number, g: number = G_DEFAULT): number {
  if (!(height > 0) || !(g > 0) || tau <= 0) return 0;
  return Math.min(g * tau, Math.sqrt(2 * g * height));
}

/** impactSpeed(height, g) — speed at the ground after dropping `height`:
 *  √(2·g·height). The number landing squash is proportional to. */
export function impactSpeed(height: number, g: number = G_DEFAULT): number {
  if (!(height > 0) || !(g > 0)) return 0;
  return Math.sqrt(2 * g * height);
}

// ---------------------------------------------------------------------------
// The ActionClip bundle + composition
// ---------------------------------------------------------------------------

export interface ActionClip {
  /** state evaluator (S1 currency); params are bound at factory time */
  fn: ClipFn;
  /** total seconds at speed 1 */
  duration: number;
  /** clip-local event markers for the S3 seam / Agent 25's audio */
  events: ClipEvent[];
  /** height above the clip's starting ground, stage units (+up) */
  rootY: (t: number) => number;
  /** horizontal displacement from clip start, stage units (+ = dir) */
  rootX: (t: number) => number;
  /** fn(duration), captured — sequence authors join against this */
  endState: Partial<ToonState>;
}

/** rootOffsetM(clip, t, heightM) — the root arc in METRES, ready for
 *  toon.at(x0 + dx, groundY + dy, z). */
export function rootOffsetM(clip: ActionClip, t: number, heightM = 1.75): { dx: number; dy: number } {
  return { dx: stageToM(clip.rootX(t), heightM), dy: stageToM(clip.rootY(t), heightM) };
}

/**
 * sequenceActions(...parts) — concatenate ActionClips into one.
 * duration = Σ parts; fn evaluates the active part at local time;
 * rootY is the ACTIVE part's height (heights are not cumulative);
 * rootX IS cumulative (each part starts where the previous ended);
 * events are re-timed by their part's offset. CONTINUITY IS THE PARTS'
 * CONTRACT, not automatic: joins are exact when part[i].endState equals
 * part[i+1].fn(0) on the numeric channels — the shipped falls/recoveries
 * are built to satisfy this via the shared lying states (unit-proven).
 * Discrete fields (mood) may step at a join — that is the engine's idiom
 * (moodCue), not a glitch.
 */
export function sequenceActions(...parts: ActionClip[]): ActionClip {
  if (parts.length === 0) throw new Error('sequenceActions: no parts');
  const starts: number[] = [];
  let duration = 0;
  for (const p of parts) { starts.push(duration); duration += p.duration; }
  const events: ClipEvent[] = [];
  parts.forEach((p, i) => { for (const e of p.events) events.push({ ...e, t: e.t + starts[i] }); });
  const locate = (t: number): number => {
    let i = parts.length - 1;
    while (i > 0 && t < starts[i]) i--;
    return i;
  };
  const fn: ClipFn = (t) => {
    const i = locate(clamp(t, 0, duration));
    return parts[i].fn(t - starts[i]);
  };
  const rootY = (t: number): number => {
    const i = locate(clamp(t, 0, duration));
    return parts[i].rootY(t - starts[i]);
  };
  const rootX = (t: number): number => {
    const i = locate(clamp(t, 0, duration));
    let x = parts[i].rootX(t - starts[i]);
    for (let j = 0; j < i; j++) x += parts[j].rootX(parts[j].duration);
    return x;
  };
  return { fn, duration, events, rootY, rootX, endState: parts[parts.length - 1].endState };
}

// ---------------------------------------------------------------------------
// Shared lying states — the joins every fall/recovery sequence depends on.
// ---------------------------------------------------------------------------

/** The lean a fallen figure rests at (degrees). drawToon pivots lean at
 *  the feet, so at 82° the figure lies along the ground from its anchor.
 *  Exceeds the measured canvas lean ceiling (37° adult / 52° kid) by
 *  design — see the header: solveCanvasAnchor owns canvas fit for this
 *  family; this constant is the sequence-join contract. */
export const LIE_LEAN_DEG = 82;
/** Lean of the side-lying "ready to push up" rest. */
export const SIDE_LIE_LEAN_DEG = 64;

/** Measured zero-excursion lean ceilings on the cut-out canvas at the
 *  rest anchor (P2 scale matrix, p2-03; re-verified p3-12): a standing
 *  figure leaned past these paints past the side edge BEFORE the
 *  painter's canvas re-anchor engages. The 0.5 m scale shares the kid
 *  value (its canvas geometry is the kid geometry, kid:true). Declared
 *  contract data for staging and gates — the painter does not consume
 *  these numbers; solveCanvasAnchor measures the real envelope of each
 *  state it re-anchors. */
export const LEAN_CANVAS_CEILING_DEG = { adult: 37, kid: 52 } as const;

/** lyingState(dir) — flat on the back after a fall: sprawled arms,
 *  dizzy, a residual compression in the squash channel. Every fall
 *  factory ends here (its endState), and rollOver starts here. */
export function lyingState(dir: 1 | -1 = 1): Partial<ToonState> {
  return {
    lean: dir * LIE_LEAN_DEG, bob: 8, squash: -0.03, mood: 'dizzy',
    armL: [150, 20], armR: [138, -30], legs: 'stand', headTilt: dir * 4,
  };
}

/** sideLyingState(dir) — rolled onto the side, forearms under the chest,
 *  ready to push. rollOver ends here; pushUpToStand({from:'side'})
 *  starts here. */
export function sideLyingState(dir: 1 | -1 = 1): Partial<ToonState> {
  return {
    lean: dir * SIDE_LIE_LEAN_DEG, bob: 5, squash: -0.02, mood: 'tired',
    armL: [60, -80], armR: [55, -70], legs: 'stand', headTilt: dir * 2,
  };
}

// ---------------------------------------------------------------------------
// Small internal helpers
// ---------------------------------------------------------------------------

type Arm = readonly [number, number];
const REST_ARM: Arm = [8, 6];
const lerpArm = (a: Arm, b: Arm, u: number): [number, number] => [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
const dirOf = (v: number | undefined): 1 | -1 => (v !== undefined && v < 0 ? -1 : 1);

/** impact ring: compression envelope `depth` in over `hold` s, out over
 *  `out` s, then the episode-proven settle wobble (2.7 Hz, decay 5.5). */
function impactSquash(t: number, tHit: number, depth: number, hold = 0.12, out = 0.4): number {
  const u = t - tHit;
  if (u <= 0) return 0;
  const env = u < hold ? smootherstep(u / hold) : 1 - smootherstep((u - hold) / out);
  return -depth * env + (u > hold ? 0.03 * settle(t, tHit + hold, 2.7, 5.5) : 0);
}

// ---------------------------------------------------------------------------
// JUMP — anticipation → takeoff → ballistic flight → landing → recovery.
// ---------------------------------------------------------------------------

export interface JumpParams {
  /** peak height of the arc, stage units (def 170 ≈ 0.30 m) */
  apex?: number;
  /** gravity, stage units/s² (def G_DEFAULT) */
  g?: number;
  /** horizontal distance covered during flight, stage units (def 0) */
  distance?: number;
  /** horizontal direction, ±1 (def 1) */
  dir?: number;
  /** anticipation (crouch) seconds (def 0.24) */
  anticipSecs?: number;
  /** anticipation compression depth (def 0.09) */
  anticipSquash?: number;
  /** takeoff (extension) seconds (def 0.12) */
  takeoffSecs?: number;
  /** takeoff stretch, positive squash (def 0.07) */
  stretch?: number;
  /** landing compression depth (def 0.12) */
  landSquash?: number;
  /** landing + recovery seconds (def 0.38) */
  landSecs?: number;
  /** face during flight (def 'happy') */
  mood?: Mood;
}

/**
 * jump(params) — the full jump sequence. Phase map (clip-local t):
 *   [0, anticip)            crouch: squash → −anticipSquash, body dips,
 *                           arms swing back
 *   [anticip, +takeoff)     extension: squash → +stretch, arms sweep up
 *   [+takeoff, +flight)     BALLISTIC: rootY = jumpY(tau), legs 'jump',
 *                           arms high then drifting down, pre-land crouch
 *   [touchdown, +landSecs)  impact squash (impactSquash ring), arms
 *                           settle, squash rings out via settle()
 * Events: 'takeoff' at liftoff−takeoffSecs… precisely at the START of
 * the takeoff extension; 'land' at touchdown, gain ∝ impact speed.
 */
export function jump(opts: JumpParams = {}): ActionClip {
  const apex = Math.max(0, sane(opts.apex ?? 170, 170));
  const g = Math.max(50, sane(opts.g ?? G_DEFAULT, G_DEFAULT));
  const distance = sane(opts.distance ?? 0, 0);
  const dir = dirOf(opts.dir ?? 1);
  const Ta = Math.max(0, sane(opts.anticipSecs ?? 0.24, 0.24));
  const anticipSquash = sane(opts.anticipSquash ?? 0.09, 0.09);
  const Tt = Math.max(0.02, sane(opts.takeoffSecs ?? 0.12, 0.12));
  const stretch = sane(opts.stretch ?? 0.07, 0.07);
  const landSquash = sane(opts.landSquash ?? 0.12, 0.12);
  const Tl = Math.max(0.1, sane(opts.landSecs ?? 0.38, 0.38));
  const mood = opts.mood ?? 'happy';
  const Tf = jumpFlightTime(apex, g);
  const tFly = Ta + Tt, tLand = tFly + Tf, duration = tLand + Tl;

  const fn: ClipFn = (rawT) => {
    const t = clamp(rawT, 0, duration);
    if (t < Ta) {
      const u = smootherstep(seg(t, 0, Ta));
      return {
        squash: -anticipSquash * u, bob: 24 * u,
        armL: lerpArm(REST_ARM, [-12, 16], u), armR: lerpArm(REST_ARM, [-12, 16], u),
        legs: 'stand',
      };
    }
    if (t < tFly) {
      const u = seg(t, Ta, tFly), e = 1 - Math.pow(1 - u, 3);
      return {
        squash: lerp(-anticipSquash, stretch, e), bob: lerp(24, -4, e),
        armL: lerpArm([-12, 16], [124, 12], e), armR: lerpArm([-12, 16], [124, 12], e),
        legs: 'stand',
      };
    }
    if (t < tLand) {
      const tau = t - tFly, w = Tf > 0 ? tau / Tf : 1;
      return {
        legs: 'jump', mood, headTilt: -3,
        squash: stretch * (1 - w) - 0.035 * smootherstep(seg(w, 0.55, 1)),
        armL: lerpArm([128, 10], [96, 26], smootherstep(w)),
        armR: lerpArm([128, 10], [96, 26], smootherstep(w)),
      };
    }
    const u = t - tLand;
    return {
      legs: 'stand',
      squash: impactSquash(t, tLand, landSquash, 0.1, Math.max(0.1, Tl - 0.1)),
      bob: 22 * (u < 0.13 ? smootherstep(u / 0.13) : 1 - smootherstep((u - 0.13) / Math.max(0.05, Tl - 0.13))),
      armL: lerpArm([96, 26], REST_ARM, smootherstep(seg(u, 0.05, Tl))),
      armR: lerpArm([96, 26], REST_ARM, smootherstep(seg(u, 0.05, Tl))),
    };
  };
  const rootY = (rawT: number) => {
    const t = clamp(rawT, 0, duration);
    return t <= tFly || t >= tLand ? 0 : jumpY(t - tFly, apex, g);
  };
  const rootX = (rawT: number) => {
    const t = clamp(rawT, 0, duration);
    if (t <= tFly) return 0;
    if (t >= tLand) return dir * distance;
    return dir * distance * ((t - tFly) / Tf);
  };
  const events: ClipEvent[] = [
    { t: Ta, cue: 'takeoff' },
    { t: tLand, cue: 'land', gain: clamp(Math.sqrt(2 * g * apex) / 2400, 0.25, 1) },
  ];
  const clip: ActionClip = { fn, duration, events, rootY, rootX, endState: {} };
  clip.endState = fn(duration);
  return clip;
}

/** hop(params) — the small everyday jump: jump() with hop defaults
 *  (apex 95 ≈ 0.17 m, quicker anticipation, softer landing). Any
 *  JumpParams field overrides. This is the chicken-hop register. */
export function hop(opts: JumpParams = {}): ActionClip {
  return jump({
    apex: 95, anticipSecs: 0.15, anticipSquash: 0.06, stretch: 0.05,
    landSquash: 0.08, landSecs: 0.3, ...opts,
  });
}

// ---------------------------------------------------------------------------
// FALLS — lean-tips about the feet (see header). Shared tail: an impact
// beat + a held lie, ending exactly in a lying state so getUp() joins.
// ---------------------------------------------------------------------------

export interface FallParams {
  /** facing / travel direction, ±1 (def 1). Side falls: the side tipped
   *  toward. Slip falls: the figure tips BACKWARD from this direction. */
  dir?: number;
  /** impact compression depth (def per variant, 0.15–0.20) */
  impactSquash?: number;
  /** seconds held lying after the impact settles (def 0.6) */
  lieSecs?: number;
}

const LIE_BEAT = 0.45; // impact ring duration before the held lie

/** the shared impact+lie tail evaluator for falls: the lying state
 *  with the impact ring folded into its squash channel. Callers then
 *  re-pose the arms from their pre-impact pose into the sprawl. */
function lieTail(t: number, tHit: number, dirSign: 1 | -1, depth: number): Partial<ToonState> {
  const s = { ...lyingState(dirSign) };
  s.squash = -0.03 + impactSquash(t, tHit, depth, 0.1, 0.35);
  return s;
}

export interface TripFallParams extends FallParams {
  /** stumble (running windmill) seconds (def 0.34) */
  stumbleSecs?: number;
  /** tip-over seconds (def 0.5) */
  tipSecs?: number;
  /** stage units covered during the stumble (def 48) */
  travel?: number;
  /** character height; with no explicit safeRecovery, heights below 0.9 m
   *  get a seated daze recovery after the impact beat */
  heightM?: number;
  /** replace the held lying end pose with a short seated recovery */
  safeRecovery?: boolean;
}

/**
 * tripFall(params) — forward trip: a running stumble (windmilling arms,
 * lean hunting forward), then the tip accelerates (lean ∝ u² — gravity
 * taking the figure) with arms thrown up, feet leaving the ground in the
 * second half, then impact + held lie. Ends in lyingState(dir).
 * Events: 'trip' at the stumble, 'fall-impact' (gain 0.85) on contact.
 */
export function tripFall(opts: TripFallParams = {}): ActionClip {
  const dir = dirOf(opts.dir ?? 1);
  const Ts = Math.max(0.05, sane(opts.stumbleSecs ?? 0.34, 0.34));
  const Tt = Math.max(0.05, sane(opts.tipSecs ?? 0.5, 0.5));
  const depth = sane(opts.impactSquash ?? 0.17, 0.17);
  const lieSecs = Math.max(0, sane(opts.lieSecs ?? 0.6, 0.6));
  const travel = sane(opts.travel ?? 48, 48);
  const safeRecovery = opts.safeRecovery ?? (opts.heightM != null && opts.heightM < 0.9);
  const tHit = Ts + Tt, duration = tHit + LIE_BEAT + lieSecs;

  const fn: ClipFn = (rawT) => {
    const t = clamp(rawT, 0, duration);
    if (t < Ts) {
      const u = t / Ts;
      return {
        lean: dir * (lerp(4, 20, u) + 5 * Math.sin(u * Math.PI * 2) * (1 - u)),
        armR: [95 + 65 * Math.sin(u * Math.PI * 4), -15] as [number, number],
        armL: [95 + 65 * Math.sin(u * Math.PI * 4 + Math.PI), -15] as [number, number],
        legs: 'run', phase: u * Math.PI * 2.5, mood: 'worried',
      };
    }
    if (t < tHit) {
      const u = seg(t, Ts, tHit);
      return {
        lean: dir * lerp(20, LIE_LEAN_DEG, u * u),
        armL: lerpArm([95, -15], [152, -8], smootherstep(u)),
        armR: lerpArm([95, -15], [152, -8], smootherstep(u)),
        headTilt: dir * 5 * u, mood: 'shock',
        legs: u < 0.5 ? 'run' : 'jump', phase: Math.PI * 2.5,
      };
    }
    const s = lieTail(t, tHit, dir, depth);
    s.armL = lerpArm([152, -8], [150, 20], smootherstep(seg(t - tHit, 0, 0.2)));
    s.armR = lerpArm([152, -8], [138, -30], smootherstep(seg(t - tHit, 0, 0.2)));
    if (safeRecovery && t >= tHit + 0.2) {
      const u = smootherstep(seg(t, tHit + 0.2, tHit + 0.45));
      return { ...s, lean: dir * lerp(LIE_LEAN_DEG, 8, u), legs: u < 0.35 ? 'stand' : 'sit', mood: 'dizzy', headTilt: dir * lerp(4, 0, u) };
    }
    return s;
  };
  const rootX = (rawT: number) => dir * travel * seg(rawT, 0, Ts);
  const rootY = () => 0;
  const events: ClipEvent[] = [
    { t: 0, cue: 'trip' },
    { t: tHit, cue: 'fall-impact', gain: 0.85 },
  ];
  const clip: ActionClip = { fn, duration, events, rootY, rootX, endState: {} };
  clip.endState = fn(duration);
  return clip;
}

export interface SlipFallParams extends FallParams {
  /** tip-over seconds after the feet shoot out (def 0.4) */
  tipSecs?: number;
}

/**
 * slipFall(params) — the banana-peel classic: feet shoot FORWARD (+dir),
 * the body tips BACKWARD (−dir): a 0.14 s slip beat (arms snap up), an
 * airborne tip with full-circle windmill arms and kicked-out legs, then
 * impact + held lie. Ends in lyingState(−dir) — the recovery sequence
 * must be authored with dir flipped: getUp({ dir: −dir }).
 * Events: 'slip' at the slip, 'fall-impact' (gain 0.95 — the hardest
 * of the three falls) on contact.
 */
export function slipFall(opts: SlipFallParams = {}): ActionClip {
  const dir = dirOf(opts.dir ?? 1);
  const back: 1 | -1 = dir === 1 ? -1 : 1;
  const Tslip = 0.14;
  const Tt = Math.max(0.05, sane(opts.tipSecs ?? 0.4, 0.4));
  const depth = sane(opts.impactSquash ?? 0.2, 0.2);
  const lieSecs = Math.max(0, sane(opts.lieSecs ?? 0.6, 0.6));
  const tHit = Tslip + Tt, duration = tHit + LIE_BEAT + lieSecs;

  const fn: ClipFn = (rawT) => {
    const t = clamp(rawT, 0, duration);
    if (t < Tslip) {
      const u = smootherstep(t / Tslip);
      return {
        lean: back * 12 * u, mood: 'shock',
        armL: lerpArm(REST_ARM, [150, 0], u), armR: lerpArm(REST_ARM, [150, 0], u),
        legs: 'run', phase: u * Math.PI,
      };
    }
    if (t < tHit) {
      const u = seg(t, Tslip, tHit);
      return {
        lean: back * lerp(12, LIE_LEAN_DEG, Math.pow(u, 1.6)), mood: 'shock',
        armR: [150 + 140 * Math.sin(u * Math.PI * 2), -20] as [number, number],
        armL: [150 + 140 * Math.sin(u * Math.PI * 2 + Math.PI), -20] as [number, number],
        legs: 'jump', headTilt: back * 4 * u,
      };
    }
    const s = lieTail(t, tHit, back, depth);
    s.armL = lerpArm([150, 0], [150, 20], smootherstep(seg(t - tHit, 0, 0.2)));
    s.armR = lerpArm([150, 0], [138, -30], smootherstep(seg(t - tHit, 0, 0.2)));
    return s;
  };
  const rootX = (rawT: number) => dir * 30 * seg(rawT, 0, Tslip);
  const rootY = () => 0;
  const events: ClipEvent[] = [
    { t: 0.05, cue: 'slip' },
    { t: tHit, cue: 'fall-impact', gain: 0.95 },
  ];
  const clip: ActionClip = { fn, duration, events, rootY, rootX, endState: {} };
  clip.endState = fn(duration);
  return clip;
}

export interface SideFallParams extends FallParams {
  /** tip-over seconds after the reach beat (def 0.55) */
  tipSecs?: number;
}

/**
 * sideFall(params) — sideways collapse: a reach toward the falling side
 * (that arm thrown out to catch, the other windmilling once, head turned
 * toward the fall), then an accelerating tip with scissored legs frozen
 * mid-stride, impact + held lie. Ends in lyingState(dir).
 * Events: 'fall-impact' (gain 0.75) on contact.
 */
export function sideFall(opts: SideFallParams = {}): ActionClip {
  const dir = dirOf(opts.dir ?? 1);
  const Treach = 0.3;
  const Tt = Math.max(0.05, sane(opts.tipSecs ?? 0.55, 0.55));
  const depth = sane(opts.impactSquash ?? 0.15, 0.15);
  const lieSecs = Math.max(0, sane(opts.lieSecs ?? 0.6, 0.6));
  const tHit = Treach + Tt, duration = tHit + LIE_BEAT + lieSecs;
  // the arm on the falling side reaches; the other windmills
  const reachArm = (s: Partial<ToonState>, a: [number, number], key: 'armL' | 'armR') => { s[key] = a; };

  const fn: ClipFn = (rawT) => {
    const t = clamp(rawT, 0, duration);
    if (t < Treach) {
      const u = t / Treach, e = smootherstep(u);
      const s: Partial<ToonState> = { lean: dir * 10 * e, mood: 'worried', legs: 'stand', headTurn: dir * 0.5 * u };
      reachArm(s, lerpArm(REST_ARM, [148, -16], e), dir === 1 ? 'armR' : 'armL');
      reachArm(s, [80 + 50 * Math.sin(u * Math.PI * 2), -20], dir === 1 ? 'armL' : 'armR');
      return s;
    }
    if (t < tHit) {
      const u = seg(t, Treach, tHit);
      const s: Partial<ToonState> = {
        lean: dir * lerp(10, LIE_LEAN_DEG, u * u), mood: 'shock',
        legs: 'run', phase: Math.PI * 0.8, headTurn: dir * 0.6,
      };
      reachArm(s, lerpArm([148, -16], [152, -8], smootherstep(u)), dir === 1 ? 'armR' : 'armL');
      reachArm(s, lerpArm([80, -20], [120, -10], smootherstep(u)), dir === 1 ? 'armL' : 'armR');
      return s;
    }
    const s = lieTail(t, tHit, dir, depth);
    s.headTurn = dir * 0.4;
    s.armL = lerpArm(dir === 1 ? [120, -10] : [152, -8], [150, 20], smootherstep(seg(t - tHit, 0, 0.2)));
    s.armR = lerpArm(dir === 1 ? [152, -8] : [120, -10], [138, -30], smootherstep(seg(t - tHit, 0, 0.2)));
    return s;
  };
  const clip: ActionClip = { fn, duration, events: [{ t: tHit, cue: 'fall-impact', gain: 0.75 }], rootY: () => 0, rootX: () => 0, endState: {} };
  clip.endState = fn(duration);
  return clip;
}

export interface LoseBalanceParams extends FallParams {
  /** wobble seconds before the outcome (def 1.1) */
  wobbleSecs?: number;
  /** true: the wobble ends in a forward fall. false: it recovers.
   *  (def true) */
  fall?: boolean;
  /** tip seconds when fall is true (def 0.45) */
  tipSecs?: number;
}

/**
 * loseBalance(params) — the teeter: a wobble whose amplitude GROWS
 * (5° → 30° at ≈1.5 Hz, arms counter-swinging, head counter-tilting),
 * phased so the final sway peaks toward `dir`. Then either:
 *   fall: true  → the tip completes into impact + held lie
 *                 (ends in lyingState(dir); events 'fall-impact' 0.8)
 *   fall: false → a springy recovery (springStep) back to neutral with
 *                 a 'recover' event and a relieved beat.
 */
export function loseBalance(opts: LoseBalanceParams = {}): ActionClip {
  const dir = dirOf(opts.dir ?? 1);
  const Tw = Math.max(0.2, sane(opts.wobbleSecs ?? 1.1, 1.1));
  const fall = opts.fall ?? true;
  const Tt = Math.max(0.05, sane(opts.tipSecs ?? 0.45, 0.45));
  const depth = sane(opts.impactSquash ?? 0.16, 0.16);
  const lieSecs = Math.max(0, sane(opts.lieSecs ?? 0.6, 0.6));
  const TAU15 = Math.PI * 2 * 1.5;
  // phased so lean peaks at +30·dir exactly at t = Tw
  const wobbleLean = (t: number) => dir * lerp(5, 30, seg(t, 0, Tw)) * Math.cos(TAU15 * (t - Tw));
  const wobble = (t: number): Partial<ToonState> => {
    const lean = wobbleLean(t);
    return {
      lean, headTilt: -lean * 0.3, mood: 'worried', legs: 'stand',
      bob: 3 * Math.abs(Math.sin(TAU15 * (t - Tw))),
      armR: [70 + 55 * Math.sin(TAU15 * (t - Tw) + Math.PI), -25] as [number, number],
      armL: [70 + 55 * Math.sin(TAU15 * (t - Tw)), -25] as [number, number],
    };
  };

  if (!fall) {
    const Trec = 0.75, duration = Tw + Trec;
    const fn: ClipFn = (rawT) => {
      const t = clamp(rawT, 0, duration);
      if (t < Tw) return wobble(t);
      const k = springStep(t, Tw, { freq: 2.2, decay: 3.5 });
      const u = smootherstep(seg(t, Tw, duration));
      return {
        lean: 30 * dir * (1 - k) + 2 * settle(t, Tw, 2.7, 5.5),
        armL: lerpArm([70 + 55 * Math.sin(0), -25], REST_ARM, u),
        armR: lerpArm([70 + 55 * Math.sin(Math.PI), -25], REST_ARM, u),
        mood: t - Tw > 0.2 ? 'relieved' : 'worried', legs: 'stand',
      };
    };
    const clip: ActionClip = { fn, duration, events: [{ t: Tw, cue: 'recover' }], rootY: () => 0, rootX: () => 0, endState: {} };
    clip.endState = fn(duration);
    return clip;
  }

  const tHit = Tw + Tt, duration = tHit + LIE_BEAT + lieSecs;
  const fn: ClipFn = (rawT) => {
    const t = clamp(rawT, 0, duration);
    if (t < Tw) return wobble(t);
    if (t < tHit) {
      const u = seg(t, Tw, tHit);
      return {
        lean: lerp(30 * dir, dir * LIE_LEAN_DEG, u * u), mood: 'shock', legs: 'jump',
        armL: lerpArm([125, -25], [152, -8], smootherstep(u)),
        armR: lerpArm([70, -25], [152, -8], smootherstep(u)),
        headTilt: dir * 4 * u,
      };
    }
    const s = lieTail(t, tHit, dir, depth);
    s.armL = lerpArm([152, -8], [150, 20], smootherstep(seg(t - tHit, 0, 0.2)));
    s.armR = lerpArm([152, -8], [138, -30], smootherstep(seg(t - tHit, 0, 0.2)));
    return s;
  };
  const events: ClipEvent[] = [
    { t: Tw, cue: 'lose-balance' },
    { t: tHit, cue: 'fall-impact', gain: 0.8 },
  ];
  const clip: ActionClip = { fn, duration, events, rootY: () => 0, rootX: () => 0, endState: {} };
  clip.endState = fn(duration);
  return clip;
}

// ---------------------------------------------------------------------------
// GROUND RECOVERY — the sequenced way back up. rollOver starts EXACTLY
// in lyingState(dir); pushUpToStand({from:'side'}) starts EXACTLY in
// sideLyingState(dir); getUp = sequenceActions(rollOver, pushUpToStand).
// ---------------------------------------------------------------------------

export interface RollOverParams {
  /** the side the figure is lying toward / rolls further onto (def 1) */
  dir?: number;
  /** roll duration, seconds (def 0.5) */
  secs?: number;
}

/**
 * rollOver(params) — back-lying → side-lying: the lean eases 82° → 64°
 * over a shoulder hump (bob rises mid-roll, squash rounds), arms come
 * from sprawled to tucked under the chest. Starts in lyingState(dir),
 * ends in sideLyingState(dir). Event: 'roll' at the start.
 */
export function rollOver(opts: RollOverParams = {}): ActionClip {
  const dir = dirOf(opts.dir ?? 1);
  const duration = Math.max(0.1, sane(opts.secs ?? 0.5, 0.5));
  const from = lyingState(dir), to = sideLyingState(dir);
  const fn: ClipFn = (rawT) => {
    const t = clamp(rawT, 0, duration);
    const u = smootherstep(seg(t, 0, duration)), hump = Math.sin(Math.PI * seg(t, 0, duration));
    return {
      lean: dir * lerp(LIE_LEAN_DEG, SIDE_LIE_LEAN_DEG, u),
      bob: lerp(8, 5, u) - 6 * hump,
      squash: lerp(-0.03, -0.02, u) - 0.03 * hump,
      mood: 'tired',
      armL: lerpArm(from.armL as Arm, to.armL as Arm, u),
      armR: lerpArm(from.armR as Arm, to.armR as Arm, u),
      legs: 'stand', headTilt: dir * lerp(4, 2, u),
    };
  };
  const clip: ActionClip = { fn, duration, events: [{ t: 0, cue: 'roll' }], rootY: () => 0, rootX: () => 0, endState: {} };
  clip.endState = fn(duration);
  return clip;
}

export interface PushUpParams {
  /** the side the figure is lying toward (def 1) */
  dir?: number;
  /** which lying state it starts from (def 'side') */
  from?: 'side' | 'back';
  /** overall speed multiplier on phase durations (def 1) */
  pace?: number;
}

/**
 * pushUpToStand(params) — ground → standing in four beats:
 *   push    forearms press: lean eases to 46°, body lifts (bob −4)
 *   knees   up onto the knees ('sit' legs read as kneeling at this
 *           scale), lean 30°
 *   crouch  feet under, deep crouch (squash dips), lean 12°
 *   stand   springStep rise with a settle ring, arms to rest,
 *           mood tired → relieved. Ends neutral (endState ≈ {}).
 * Starts exactly in sideLyingState(dir) (from 'side') or lyingState
 * (from 'back', a harder, slower-looking push). Event: 'push-up'.
 */
export function pushUpToStand(opts: PushUpParams = {}): ActionClip {
  const dir = dirOf(opts.dir ?? 1);
  const from = opts.from ?? 'side';
  const pace = Math.max(0.3, sane(opts.pace ?? 1, 1));
  const startLean = from === 'side' ? SIDE_LIE_LEAN_DEG : LIE_LEAN_DEG;
  const startBob = from === 'side' ? 5 : 8;
  const startSquash = from === 'side' ? -0.02 : -0.03;
  const startL: Arm = from === 'side' ? [60, -80] : [150, 20];
  const startR: Arm = from === 'side' ? [55, -70] : [138, -30];
  const D = { push: 0.38 * pace, knees: 0.34 * pace, crouch: 0.3 * pace, stand: 0.65 * pace };
  const tKnees = D.push, tCrouch = tKnees + D.knees, tStand = tCrouch + D.crouch;
  const duration = tStand + D.stand;

  const fn: ClipFn = (rawT) => {
    const t = clamp(rawT, 0, duration);
    if (t < tKnees) {
      const u = smootherstep(seg(t, 0, tKnees));
      return {
        lean: dir * lerp(startLean, 46, u), bob: lerp(startBob, -4, u),
        squash: lerp(startSquash, 0, u), mood: 'tired', legs: 'stand',
        armL: lerpArm(startL, [86, -38], u), armR: lerpArm(startR, [86, -38], u),
      };
    }
    if (t < tCrouch) {
      const u = smootherstep(seg(t, tKnees, tCrouch));
      return {
        lean: dir * lerp(46, 30, u), bob: lerp(-4, 10, u), squash: 0, mood: 'tired', legs: 'sit',
        armL: lerpArm([86, -38], [70, -30], u), armR: lerpArm([86, -38], [70, -30], u),
      };
    }
    if (t < tStand) {
      const u = seg(t, tCrouch, tStand);
      return {
        lean: dir * lerp(30, 12, smootherstep(u)), bob: lerp(10, 14, u),
        squash: -0.06 * Math.sin(Math.PI * u), mood: 'tired', legs: 'stand',
        armL: lerpArm([70, -30], [40, -10], smootherstep(u)), armR: lerpArm([70, -30], [40, -10], smootherstep(u)),
      };
    }
    const u = seg(t, tStand, duration);
    const k = springStep(t, tStand, { freq: 2.0, decay: 3.2 });
    return {
      lean: dir * 12 * (1 - k), bob: 14 * (1 - k),
      squash: 0.025 * settle(t, tStand, 2.7, 5.5), legs: 'stand',
      armL: lerpArm([40, -10], REST_ARM, smootherstep(u)), armR: lerpArm([40, -10], REST_ARM, smootherstep(u)),
      mood: u < 0.5 ? 'tired' : 'relieved',
    };
  };
  const clip: ActionClip = { fn, duration, events: [{ t: 0.15 * pace, cue: 'push-up' }], rootY: () => 0, rootX: () => 0, endState: {} };
  clip.endState = fn(duration);
  return clip;
}

export interface GetUpParams {
  dir?: number;
  /** roll duration (def 0.5) */
  rollSecs?: number;
  /** push-up pace (def 1) */
  pace?: number;
}

/** getUp(params) — the canonical recovery: rollOver + pushUpToStand
 *  composed with sequenceActions. Joins are exact on the numeric
 *  channels via the shared lying states (unit-proven). */
export function getUp(opts: GetUpParams = {}): ActionClip {
  const dir = dirOf(opts.dir ?? 1);
  return sequenceActions(
    rollOver({ dir, secs: opts.rollSecs }),
    pushUpToStand({ dir, from: 'side', pace: opts.pace }),
  );
}

// ---------------------------------------------------------------------------
// LANDFROM — a drop from a height: ballistic fall + impact + outcome.
// ---------------------------------------------------------------------------

export interface LandFromParams {
  /** gravity, stage units/s² (def G_DEFAULT; G_REAL for real menace) */
  g?: number;
  /** facing / travel direction, ±1 (def 1) */
  dir?: number;
  /** horizontal distance covered during the fall (def 0) */
  distance?: number;
  /** impact squash per unit of impact speed (def 0.000115 — a 1 m drop
   *  at G_DEFAULT, v ≈ 1916 u/s, compresses ≈ 0.22) */
  impactK?: number;
  /** hard cap on impact compression depth (def 0.30) */
  maxSquash?: number;
  /** what happens after impact (def 'absorb'):
   *  'absorb' — deep crouch, recover to standing in place;
   *  'down'   — crumple into lyingState(dir) and stay (pair with getUp);
   *  'roll'   — forward roll-through into pushUpToStand (momentum kept:
   *             rootX keeps travelling ≈ 170 units through the roll). */
  outcome?: 'absorb' | 'down' | 'roll';
  /** face during the fall (def 'shock') */
  mood?: Mood;
  /** seconds held lying for outcome 'down' (def 0.6) */
  lieSecs?: number;
}

/**
 * landFrom(height, params) — drop `height` STAGE UNITS (convert metres
 * with STAGE_UNITS_PER_M or author in stage units directly).
 * Phase map: [0, Tf) free fall — rootY = fallY (the caller places the
 * character at groundY + height at t=0), legs tucked, arms flailing,
 * slight fall-stretch; at Tf = fallTime(height, g) the impact lands:
 * squash depth = clamp(impactSpeed · impactK, 0.07, maxSquash) —
 * MONOTONIC in height by construction (unit-proven).
 * Events: 'land' at Tf (gain ∝ impact speed); when the depth reaches
 * 0.20 a second 'fall-impact' fires at the same instant (a hard landing
 * is a fall, for audio); outcome 'roll' adds 'roll' as the roll begins.
 */
export function landFrom(height: number, opts: LandFromParams = {}): ActionClip {
  const H = Math.max(0, sane(height, 0));
  const g = Math.max(50, sane(opts.g ?? G_DEFAULT, G_DEFAULT));
  const dir = dirOf(opts.dir ?? 1);
  const distance = sane(opts.distance ?? 0, 0);
  const impactK = sane(opts.impactK ?? 0.000115, 0.000115);
  const maxSquash = sane(opts.maxSquash ?? 0.3, 0.3);
  const outcome = opts.outcome ?? 'absorb';
  const mood = opts.mood ?? 'shock';
  const lieSecs = Math.max(0, sane(opts.lieSecs ?? 0.6, 0.6));
  const Tf = fallTime(H, g);
  const v = impactSpeed(H, g);
  const depth = clamp(v * impactK, 0.07, maxSquash);
  const gain = clamp(v / 2600, 0.3, 1);

  // outcome segments (all start at Tf)
  const T_ABSORB = 0.8;
  const T_CRUMPLE = 0.35, T_ROLL_IN = 0.28, T_ROLL_THRU = 0.5;
  const push = outcome === 'roll' ? pushUpToStand({ dir, from: 'back', pace: 0.9 }) : null;
  const tRollEnd = Tf + T_ROLL_IN + T_ROLL_THRU;
  const duration =
    outcome === 'absorb' ? Tf + T_ABSORB :
    outcome === 'down' ? Tf + T_CRUMPLE + lieSecs :
    tRollEnd + (push ? push.duration : 0);

  const fallState = (t: number): Partial<ToonState> => ({
    legs: 'jump', mood, squash: 0.04, headTilt: -2,
    armL: [142 + 12 * Math.sin(t * 9), 6] as [number, number],
    armR: [142 + 12 * Math.sin(t * 9 + 1.3), 6] as [number, number],
  });

  const fn: ClipFn = (rawT) => {
    const t = clamp(rawT, 0, duration);
    if (t < Tf) return fallState(t);
    const u = t - Tf;
    if (outcome === 'absorb') {
      const c = u < 0.16 ? smootherstep(u / 0.16) : 1 - smootherstep((u - 0.16) / (T_ABSORB - 0.16));
      const s: Partial<ToonState> = {
        legs: 'stand', bob: 24 * c, lean: dir * 6 * c,
        squash: -depth * c + (u > 0.16 ? 0.03 * settle(t, Tf + 0.16, 2.7, 5.5) : 0),
        armL: lerpArm([142, 6], REST_ARM, smootherstep(seg(u, 0.05, T_ABSORB))),
        armR: lerpArm([142, 6], REST_ARM, smootherstep(seg(u, 0.05, T_ABSORB))),
      };
      if (u < 0.3) s.mood = mood;
      return s;
    }
    if (outcome === 'down') {
      if (u < T_CRUMPLE) {
        const w = seg(u, 0, T_CRUMPLE);
        return {
          lean: dir * lerp(0, LIE_LEAN_DEG, w * w), legs: 'stand',
          squash: -depth * (1 - 0.5 * w), mood, bob: lerp(0, 8, w),
          armL: lerpArm([142, 6], [150, 20], smootherstep(w)),
          armR: lerpArm([142, 6], [138, -30], smootherstep(w)),
        };
      }
      const s = { ...lyingState(dir) };
      const w = smootherstep(seg(u - T_CRUMPLE, 0, 0.3));
      s.squash = lerp(-depth / 2, -0.03, w) + 0.02 * settle(t, Tf + T_CRUMPLE, 2.7, 5.5) * (1 - w);
      return s;
    }
    // roll
    if (u < T_ROLL_IN) {
      const w = smootherstep(u / T_ROLL_IN);
      return {
        lean: dir * 30 * w, legs: 'jump', mood,
        squash: -depth * 0.6 * (1 - w),
        armL: lerpArm([142, 6], [70, -70], w), armR: lerpArm([142, 6], [70, -70], w),
      };
    }
    if (u < T_ROLL_IN + T_ROLL_THRU) {
      const w = smootherstep(seg(u, T_ROLL_IN, T_ROLL_IN + T_ROLL_THRU));
      return {
        lean: dir * lerp(30, LIE_LEAN_DEG, w), legs: 'stand', mood,
        bob: -14 * Math.sin(Math.PI * seg(u, T_ROLL_IN, T_ROLL_IN + T_ROLL_THRU)),
        squash: -0.04 * Math.sin(Math.PI * w),
        armL: [70, -70] as [number, number], armR: [70, -70] as [number, number],
      };
    }
    return push ? push.fn(t - tRollEnd) : {};
  };

  const rootY = (rawT: number) => (rawT <= 0 ? H : rawT >= Tf ? 0 : fallY(rawT, H, g));
  const rootX = (rawT: number) => {
    const t = clamp(rawT, 0, duration);
    if (Tf > 0 && t < Tf) return dir * distance * (t / Tf);
    if (outcome === 'roll') {
      const u = t - Tf;
      let x = dir * distance;
      if (u > 0) x += dir * 60 * smootherstep(seg(u, 0, T_ROLL_IN));
      if (u > T_ROLL_IN) x += dir * 110 * smootherstep(seg(u, T_ROLL_IN, T_ROLL_IN + T_ROLL_THRU));
      return x;
    }
    return dir * distance;
  };

  const events: ClipEvent[] = [{ t: Tf, cue: 'land', gain }];
  if (depth >= 0.2) events.push({ t: Tf, cue: 'fall-impact', gain });
  if (outcome === 'roll') events.push({ t: Tf + T_ROLL_IN, cue: 'roll' });

  const clip: ActionClip = { fn, duration, events, rootY, rootX, endState: {} };
  clip.endState = fn(duration);
  return clip;
}
