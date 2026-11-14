// mechanics.ts — v6 body-mechanics library (Phase 2, Agent 13).
//
// THE PRINCIPLES LAYER ABOVE motion.ts. motion.ts owns the curves and the
// analytic event responses (anticipate / overshoot / settle / springStep /
// walkBob). This file owns the named 12-principles staging tools an agent
// reaches for while directing a performance: anticipation, squash & stretch,
// follow-through, overlapping action, weight/balance, recoil, drag and
// controlled exaggeration. It introduces NO new easing and NO simulator.
//
// RETURN CONTRACT — read this before composing:
//   * CONTRIBUTION functions (anticipation, squashStretch, followThrough,
//     overlap, weightShiftPhase, weightShiftTo, recoil, drag) return a FRESH
//     Partial<ToonState> (squashStretch returns a MechanicsPartial: that
//     Partial plus its exact scale factors). Merge contributions with
//     clips.ts mergePartials in S1 layer order, then make the shot's ONE
//     toon.set(merged) call. A contribution only contains the channels it
//     owns; fields it does not mention are absent, never zero-filled, except
//     where a function's own doc says a value is an absolute channel value.
//   * TRANSFORM: exaggerate(partial, k) is the one transform — it returns a
//     NEW Partial and never mutates its input.
//   * followThrough's driver is an ANCHORED STEP (from → to at a time), and
//     overlap/drag take a pure driver FUNCTION of t. Both restrictions are
//     the determinism law (BOARD6 law 3) speaking: lagging an arbitrary
//     signal exactly needs its history integral, which a random-access
//     renderer must not keep. Anchored events + pure functions of t are the
//     closed-form shapes that stay exact under arbitrary seeking.
//
// DETERMINISM: every export is a pure function of its arguments. No state,
// no Date/Math.random, no previous frame. Evaluating t = 3, then t = 1,
// gives exactly what a fresh t = 1 evaluation gives (unit-proven in
// tests6/13). Springs are motion.ts's closed forms (settle / springStep),
// which are bounded and decay to their targets — see the extreme-t tests.
//
// UNITS (toon.ts conventions): angles in degrees; lean/headTilt are degrees;
// bob is stage px (+ = body drops); squash is drawToon's unitless channel
// (vertical head scale = 1 + squash); times are seconds; phase is radians.
import { clamp, lerp, seg } from './lib';
import { settle, smootherstep, springStep, walkBob } from './motion';
import type { ToonState } from './toon';

/** Numeric ToonState channels the mechanics evaluators may address by name. */
export type MechanicsNumericField =
  | 'blink' | 'talk' | 'sweat' | 'phase' | 'lean' | 'bob' | 'squash'
  | 'headTilt' | 'headTurn' | 'camPitch' | 'sitOn' | 'sitDrop';

/** A Partial plus the exact deformation factors squashStretch computes.
 *  scaleX/scaleY/headOffsetY are rig-facing outputs (Agent 07/16 seams);
 *  squash + bob are the channels today's painter consumes. */
export interface MechanicsPartial extends Partial<ToonState> {
  scaleX?: number;
  scaleY?: number;
  headOffsetY?: number;
}

/** A pure driver of a Partial over time — the shape overlap/drag consume. */
export type PartialDriver = (t: number) => Partial<ToonState>;

function finite(v: number, fallback: number): number {
  return Number.isFinite(v) ? v : fallback;
}
function dirSign(v: number | undefined, fallback = 1): 1 | -1 {
  return (v ?? fallback) < 0 ? -1 : 1;
}
function copyVal(v: unknown): unknown {
  return Array.isArray(v) ? [...v] : v;
}

// ---------------------------------------------------------------------------
// ANTICIPATION — the counter-move before the move (principle: Anticipation).
// Staging note: wind the body the WRONG way first, briefly, so the audience's
// eye is already travelling when the real action fires.
// ---------------------------------------------------------------------------

export interface AnticipationOptions {
  /** unitless intensity 0..2 (default 1) */
  amount?: number;
  /** direction of the UPCOMING action: +1 = toward screen-right (default), -1 = left */
  direction?: number;
  /** length of the counter-move window in seconds (default 0.38) */
  duration?: number;
  /** peak counter-lean in degrees at amount 1 (default 4.5) */
  leanDeg?: number;
  /** peak downward drop in stage px at amount 1 (default 6) */
  dropPx?: number;
  /** peak squash at amount 1 (default 0.055) */
  squashAmt?: number;
}

/**
 * anticipation(t, tAction, opts) — CONTRIBUTION: the counter-motion bundle
 * for an action whose peak lands at tAction. Active only inside
 * [tAction - duration, tAction): a smooth sin² pulse that is 0 at both ends,
 * so the anticipation hands off cleanly to the action at tAction (where it
 * returns {}). lean leans OPPOSITE `direction` (the sign law the tests pin:
 * direction +1 → lean < 0 before the beat); bob drops the body (+ = down);
 * squash pre-compresses. Pair with beatStart() when the action is word-timed.
 * Usage: `p.set(mergePartials(base, anticipation(lt, wJump, { direction: 1 })))`
 *   — or spread it under the action's own partial so the action wins at tAction.
 */
export function anticipation(t: number, tAction: number, opts: AnticipationOptions = {}): Partial<ToonState> {
  const amount = clamp(finite(opts.amount ?? 1, 1), 0, 2);
  const duration = clamp(finite(opts.duration ?? 0.38, 0.38), 0.08, 1.2);
  const tt = finite(t, 0), ta = finite(tAction, 0);
  const u = (tt - (ta - duration)) / duration;
  if (amount <= 0 || !(u > 0) || u >= 1) return {};
  const env = Math.sin(Math.PI * u) ** 2;
  return {
    lean: -dirSign(opts.direction) * amount * finite(opts.leanDeg ?? 4.5, 4.5) * env,
    bob: amount * finite(opts.dropPx ?? 6, 6) * env,
    squash: amount * finite(opts.squashAmt ?? 0.055, 0.055) * env,
  };
}

// ---------------------------------------------------------------------------
// SQUASH & STRETCH — volume-preserving deformation (principle: Squash and
// Stretch). Staging note: the figure may deform, but its area must not
// change — squash it down and it MUST get wider by the exact reciprocal.
// ---------------------------------------------------------------------------

export interface SquashStretchOptions {
  /** feet→head-centre distance in stage units (default 822: feet 1000 − head centre 178, rig.ts) */
  headLever?: number;
  /** how much of that lever the painter's head drop follows (default 0.99, drawToon's by*0.99) */
  headCoupling?: number;
  /** clamp for the vertical scale (defaults 0.55 / 1.65) */
  minScale?: number;
  maxScale?: number;
}

function squashScale(verticalScale: number, opts: SquashStretchOptions): number {
  const lo = finite(opts.minScale ?? 0.55, 0.55);
  const hi = finite(opts.maxScale ?? 1.65, 1.65);
  const a = Math.min(lo, hi), b = Math.max(lo, hi);
  return clamp(finite(verticalScale, 1), a, b);
}

/**
 * squashStretchFactors(verticalScale, opts) — the exact deformation pair:
 * scaleY = the (clamped) vertical scale requested, scaleX = 1 / scaleY, so
 * scaleX · scaleY = 1 — area preserved exactly (the 2D cut-out form of the
 * volume law). Pure math; no state channels involved.
 */
export function squashStretchFactors(
  verticalScale: number,
  opts: SquashStretchOptions = {},
): { scaleX: number; scaleY: number } {
  const s = squashScale(verticalScale, opts);
  return { scaleX: 1 / s, scaleY: s };
}

/**
 * squashStretch(verticalScale, opts) — CONTRIBUTION: a volume-preserving
 * deformation of the figure, anchored at the feet. Returns a MechanicsPartial:
 *   squash      = scaleY − 1 (drawToon's channel: vertical scale 1 + squash)
 *   bob         = headOffsetY = (1 − scaleY) · headLever · headCoupling —
 *                 a squash (scaleY < 1) pushes the head DOWN (+ px), a stretch
 *                 lifts it (− px), keeping the feet planted
 *   scaleX/scaleY/headOffsetY — the exact factors, for rig/secondary
 *                 consumers that scale horizontally themselves.
 * NOTE: today's drawToon approximates the horizontal response inside its
 * squash painter (1 − 0.3·squash); scaleX is the canonical factor the rig
 * seam (Agent 07) consumes for exact work — see the integration note in
 * findings6/p2-13.md. verticalScale 1 is the identity (all-zero channels).
 * Usage: `const ss = squashStretch(0.84); p.set({ ...base, squash: ss.squash, bob: (base.bob ?? 0) + (ss.headOffsetY ?? 0) });`
 */
export function squashStretch(verticalScale = 0.88, opts: SquashStretchOptions = {}): MechanicsPartial {
  const { scaleX, scaleY } = squashStretchFactors(verticalScale, opts);
  const headOffsetY = (1 - scaleY) * finite(opts.headLever ?? 822, 822) * finite(opts.headCoupling ?? 0.99, 0.99);
  return { squash: scaleY - 1, bob: headOffsetY, scaleX, scaleY, headOffsetY };
}

// ---------------------------------------------------------------------------
// FOLLOW-THROUGH — a channel arriving late, on a spring (principle:
// Follow Through and Overlapping Action). Staging note: the hand that
// carries the prop, the hat, the held letter — they land AFTER the arm does.
// ---------------------------------------------------------------------------

/** An anchored step: the driver channel holds `from` until `at`, then its
 *  target becomes `to`. The follower chases the step on a spring. */
export interface FollowThroughDriver { from: number; to: number; at: number }

export interface FollowThroughOptions {
  /** extra dead time before the follower starts, seconds (default 0.06) */
  delay?: number;
  /** spring frequency, Hz (default 2.2 — springStep's house value) */
  freq?: number;
  /** spring decay rate (default 3.5 — springStep's house value) */
  decay?: number;
}

/**
 * followThroughValue(t, driver, opts) — the follower's scalar value: `from`
 * before (at + delay), then from → to along motion.ts springStep's closed-form
 * underdamped response (overshoot + ring-down to EXACTLY the target as
 * t → ∞; bounded for all t — the extreme-t tests pin this). Pure: the value
 * depends only on (t, driver, opts).
 */
export function followThroughValue(t: number, driver: FollowThroughDriver, opts: FollowThroughOptions = {}): number {
  const from = finite(driver?.from ?? 0, 0);
  const to = finite(driver?.to ?? from, from);
  const at = finite(driver?.at ?? 0, 0);
  const delay = clamp(finite(opts.delay ?? 0.06, 0.06), 0, 1);
  const freq = clamp(finite(opts.freq ?? 2.2, 2.2), 0.1, 12);
  const decay = clamp(finite(opts.decay ?? 3.5, 3.5), 0, 20);
  return lerp(from, to, springStep(finite(t, 0), at + delay, { freq, decay }));
}

/**
 * followThrough(field, t, driver, opts) — CONTRIBUTION: followThroughValue
 * addressed to one numeric ToonState channel.
 * Usage: `p.set(mergePartials(armMove, followThrough('squash', lt, { from: 0, to: 0.05, at: wLand })))`
 */
export function followThrough(
  field: MechanicsNumericField,
  t: number,
  driver: FollowThroughDriver,
  opts: FollowThroughOptions = {},
): Partial<ToonState> {
  return { [field]: followThroughValue(t, driver, opts) } as Partial<ToonState>;
}

// ---------------------------------------------------------------------------
// OVERLAP — one driver, many clocks (principle: Overlapping Action).
// Staging note: nothing on a body starts or stops together — the hips lead,
// the arms follow, the head arrives last and settles the read.
// ---------------------------------------------------------------------------

/** Per-channel lag in seconds. These defaults are the body’s usual cascade:
 *  root first, extremities and head last. */
export const DEFAULT_OVERLAP_LAGS: Readonly<Record<string, number>> = {
  bob: 0.02, phase: 0.02, lean: 0.04, armL: 0.06, armR: 0.06,
  squash: 0.08, headTilt: 0.1, headTurn: 0.11, look: 0.12,
};

/**
 * overlap(driver, t, lags) — CONTRIBUTION: evaluate the SAME pure driver at
 * (t − lag) per channel and take that channel from the delayed evaluation.
 * Channels not named in `lags` are not returned (the caller's current-time
 * layer owns them). Lags clamp to [0, 0.5] s. Because the driver is a pure
 * function, each delayed sample is exact — no history is kept.
 * Usage: `p.set(mergePartials(overlap(bodyDriver, lt), faceNow))`
 *   where bodyDriver(lt) returns the full body Partial for any lt.
 */
export function overlap(
  driver: PartialDriver,
  t: number,
  lags: Readonly<Record<string, number>> = DEFAULT_OVERLAP_LAGS,
): Partial<ToonState> {
  if (typeof driver !== 'function') return {};
  const tt = finite(t, 0);
  const out: Record<string, unknown> = {};
  for (const [field, rawLag] of Object.entries(lags)) {
    const lag = clamp(finite(rawLag, 0), 0, 0.5);
    const sample = driver(tt - lag);
    if (!sample) continue;
    const v: unknown = (sample as Record<string, unknown>)[field];
    if (v !== undefined) out[field] = copyVal(v);
  }
  return out as Partial<ToonState>;
}

// ---------------------------------------------------------------------------
// WEIGHT & BALANCE — the mass sits over the supporting foot (principles:
// Weight, Balance, Timing). Staging note: sway reads as weight only when it
// is locked to the step phase — sway on any other clock reads as wobble.
// ---------------------------------------------------------------------------

export interface WeightShiftPhaseOptions {
  /** peak lean toward the supporting side, degrees (default 3.4) */
  swayDeg?: number;
  /** which side phase-positive means: +1 (default) / -1 */
  direction?: number;
  /** downward settle at full split, stage px (default 1.7) */
  bobPx?: number;
}

/**
 * weightShiftPhase(phase, opts) — CONTRIBUTION from a walk/run phase (the
 * distance-law phase of motion.ts walkPhase — pass the SAME phase the legs
 * use): lean = direction · swayDeg · sin(phase) (weight committed over the
 * planted foot at full split, |sin| = 1) and bob from walkBob's shape
 * (body LOWEST at full split, |sin| = 1; highest at the passing position,
 * sin ≈ 0 — the FIX-WALK-corrected doctrine: the pre-fix walkBob was
 * inverted, putting the body highest at split; see fix-WALK.md D3).
 * phase is echoed so the bundle can go straight into set().
 * Usage: `p.set({ legs: 'walk', ...weightShiftPhase(phase, { swayDeg: 4 }) })`
 */
export function weightShiftPhase(phase: number, opts: WeightShiftPhaseOptions = {}): Partial<ToonState> {
  const p = finite(phase, 0);
  const sway = clamp(finite(opts.swayDeg ?? 3.4, 3.4), 0, 12);
  const bobPx = clamp(finite(opts.bobPx ?? 1.7, 1.7), 0, 10);
  return {
    phase: p,
    lean: dirSign(opts.direction) * sway * Math.sin(p),
    bob: bobPx * walkBob(p, 1),
  };
}

export interface WeightShiftToOptions {
  /** when the transfer starts, seconds (default 0) */
  at?: number;
  /** transfer duration, seconds (default 0.45) */
  duration?: number;
}

/**
 * weightShiftTo(fromLean, toLean, t, opts) — CONTRIBUTION: a deliberate
 * weight transfer between two leans (a character settling onto one hip, a
 * listener shifting toward a speaker): smootherstep interpolation over
 * [at, at + duration], holding both ends. Pure in t.
 * Usage: `p.set(mergePartials(base, weightShiftTo(0, 6, lt, { at: wListen, duration: 0.5 })))`
 */
export function weightShiftTo(
  fromLean: number,
  toLean: number,
  t: number,
  opts: WeightShiftToOptions = {},
): Partial<ToonState> {
  const at = finite(opts.at ?? 0, 0);
  const duration = Math.max(0.01, finite(opts.duration ?? 0.45, 0.45));
  const k = smootherstep(seg(finite(t, 0), at, at + duration));
  return { lean: lerp(finite(fromLean, 0), finite(toLean, 0), k) };
}

// ---------------------------------------------------------------------------
// RECOIL — impact in, ring out (principles: Slow In and Slow Out, Exaggeration
// kept honest by mass). Staging note: the same shove moves a light character
// twice as far as a heavy one — impulse ÷ mass is the audience's scale.
// ---------------------------------------------------------------------------

export interface RecoilOptions {
  /** direction the blow knocks the character toward: +1 right (default) / -1 left */
  direction?: number;
  /** ring frequency, Hz (default 2.7 — the episode-proven settle feel) */
  freq?: number;
  /** ring decay (default 5.5 — the episode-proven settle feel) */
  decay?: number;
  /** peak lean per unit amplitude, degrees (default 5) */
  leanDeg?: number;
  /** peak head counter-tilt per unit amplitude, degrees (default 2.5) */
  headDeg?: number;
  /** squash per unit amplitude (default 0.05) */
  squashAmt?: number;
  /** bob per unit amplitude, stage px (default 3) */
  bobPx?: number;
}

/**
 * recoil(t, tHit, impulse, mass, opts) — CONTRIBUTION: the body's answer to
 * an impact at tHit, built on motion.ts settle (the existing closed-form
 * damped oscillation — no new spring math). Amplitude = impulse / mass
 * (impulse clamps to [0, 4], mass to [0.25, 8]): a heavy character barely
 * rings, a light one gets launched. lean follows the blow's direction; the
 * head counter-tilts against it (its own small anticipation of recovery);
 * squash and bob ride the same ring. {} before/at tHit.
 * Usage: `p.set(mergePartials(pose, recoil(lt, wHit, 1.4, 0.8)))` — a child-sized mass.
 */
export function recoil(
  t: number,
  tHit: number,
  impulse = 1,
  mass = 1,
  opts: RecoilOptions = {},
): Partial<ToonState> {
  const tt = finite(t, 0), th = finite(tHit, 0);
  if (tt <= th) return {};
  const amp = clamp(finite(impulse, 1), 0, 4) / clamp(finite(mass, 1), 0.25, 8);
  if (amp <= 0) return {};
  const dir = dirSign(opts.direction);
  const s = settle(tt, th, clamp(finite(opts.freq ?? 2.7, 2.7), 0.1, 12), clamp(finite(opts.decay ?? 5.5, 5.5), 0, 20));
  return {
    lean: dir * finite(opts.leanDeg ?? 5, 5) * amp * s,
    headTilt: -dir * finite(opts.headDeg ?? 2.5, 2.5) * amp * s,
    squash: finite(opts.squashAmt ?? 0.05, 0.05) * amp * s,
    bob: finite(opts.bobPx ?? 3, 3) * amp * s,
  };
}

// ---------------------------------------------------------------------------
// DRAG — fast parts trail the move (principle: Drag, a child of Follow
// Through). Staging note: the faster the turn, the further the head and
// hands should be living in the move's past.
// ---------------------------------------------------------------------------

export interface DragOptions {
  /** lag at rest, seconds (default 0.035) */
  baseLag?: number;
  /** extra lag per unit of driver speed (default 0.0015 s per unit/s) */
  speedGain?: number;
  /** lag ceiling, seconds (default 0.18) */
  maxLag?: number;
  /** finite-difference window for the speed estimate, seconds (default 1/30) */
  sampleSecs?: number;
  /** driver channel whose speed sets the lag (default 'lean') */
  velocityField?: string;
  /** channels taken from the lagged evaluation (default: arms, squash, head, gaze) */
  channels?: readonly string[];
}

export interface DragLag { lag: number; velocity: number }

export const DEFAULT_DRAG_CHANNELS: readonly string[] = ['armL', 'armR', 'squash', 'headTilt', 'headTurn', 'look'];

/**
 * dragLag(driverValue, t, opts) — how far behind the move is at time t:
 * velocity is the driver's OWN finite difference over one frame
 * ((v(t) − v(t − sample)) / sample — a difference of a pure function, not
 * stored state), and lag = clamp(baseLag + |velocity| · speedGain, baseLag,
 * maxLag). Bounded by construction: a violent driver can never lag more
 * than maxLag.
 */
export function dragLag(
  driverValue: (t: number) => number,
  t: number,
  opts: Pick<DragOptions, 'baseLag' | 'speedGain' | 'maxLag' | 'sampleSecs'> = {},
): DragLag {
  const base = clamp(finite(opts.baseLag ?? 0.035, 0.035), 0, 0.3);
  const max = Math.max(base, clamp(finite(opts.maxLag ?? 0.18, 0.18), 0, 0.5));
  const gain = clamp(finite(opts.speedGain ?? 0.0015, 0.0015), 0, 0.02);
  const sample = Math.max(1e-4, finite(opts.sampleSecs ?? 1 / 30, 1 / 30));
  const tt = finite(t, 0);
  const velocity = typeof driverValue === 'function'
    ? finite((driverValue(tt) - driverValue(tt - sample)) / sample, 0)
    : 0;
  return { lag: clamp(base + Math.abs(velocity) * gain, base, max), velocity };
}

/**
 * drag(driver, t, opts) — CONTRIBUTION: the lagged channels (head, gaze,
 * arms, squash by default — and any appendage channel an Agent 14 driver
 * exposes, by name) sampled from the driver at (t − lag). Merge it AFTER
 * the current-time body layer so the dragged channels override with their
 * past selves; unlisted channels stay current.
 * Usage: `p.set(mergePartials(bodyNow, drag(bodyDriver, lt, { velocityField: 'headTurn' })))`
 */
export function drag(driver: PartialDriver, t: number, opts: DragOptions = {}): Partial<ToonState> {
  if (typeof driver !== 'function') return {};
  const tt = finite(t, 0);
  const field = opts.velocityField ?? 'lean';
  const { lag } = dragLag((x) => {
    const s = driver(x) as Record<string, unknown> | undefined;
    const v: unknown = s?.[field];
    return typeof v === 'number' ? v : 0;
  }, tt, opts);
  const past = driver(tt - lag) as Record<string, unknown> | undefined;
  if (!past) return {};
  const out: Record<string, unknown> = {};
  for (const fieldName of opts.channels ?? DEFAULT_DRAG_CHANNELS) {
    const v: unknown = past[fieldName];
    if (v !== undefined) out[fieldName] = copyVal(v);
  }
  return out as Partial<ToonState>;
}

// ---------------------------------------------------------------------------
// EXAGGERATION — push the read, never past the rig (principle: Exaggeration).
// Staging note: exaggeration scales the DEPARTURE from neutral, not the
// absolute pose — a wave pushed ×2 is a bigger wave, not a broken shoulder.
// ---------------------------------------------------------------------------

/** Safety ranges exaggerate clamps into. Arm ranges are the rig's advisory
 *  shipped envelope (rig.ts: shoulders −30..175, elbows −135..120); head
 *  ranges are the rig's advisory head envelope; the rest keep drawToon's
 *  channels inside values shipped content already produces, widened. */
export const EXAGGERATE_LIMITS = {
  lean: [-24, 24],
  headTilt: [-25, 25],
  headTurn: [-1, 1],
  look: [-1, 1],
  bob: [-18, 18],
  squash: [-0.3, 0.5],
  talk: [0, 1],
  sweat: [0, 1],
  tears: [0, 1],
  armShoulder: [-30, 175],
  armElbow: [-135, 120],
} as const;

/** drawToon's rest arms (toon.ts state defaults) — exaggeration scales arm
 *  angles as departures from THIS pose, so k = 0 returns the rest arms. */
export const EXAGGERATE_ARM_REST: readonly [number, number] = [8, 6];

const scaleAround = (v: number, base: number, k: number, range: readonly [number, number]): number =>
  clamp(base + (v - base) * k, range[0], range[1]);

/**
 * exaggerate(partial, k) — TRANSFORM: returns a NEW Partial with the
 * expressive channels scaled by k (clamped to [0, 3]) around their neutral
 * baselines — lean/headTilt/headTurn/look/bob/squash around 0, arms around
 * the rest pose [8, 6], talk/sweat/tears scaled in [0, 1] — every result
 * clamped into EXAGGERATE_LIMITS, so no k can tear a joint or invert a
 * face. Non-expressive channels are copied untouched: mood, legs, phase
 * (distance law — scaling it would slide feet), blink (a timing mask),
 * camPitch (camera compensation, not acting), holds and unknown keys.
 * The input is never mutated; tuple values are copied.
 * Usage: `p.set(exaggerate(POSES.celebrate, 1.5))` — same pose, bigger read.
 */
export function exaggerate(partial: Partial<ToonState> | undefined | null, k = 1.25): Partial<ToonState> {
  if (!partial) return {};
  const kk = clamp(finite(k, 1), 0, 3);
  const out: Record<string, unknown> = {};
  for (const [field, raw] of Object.entries(partial)) {
    const v: unknown = raw;
    switch (field) {
      case 'lean':
      case 'headTilt':
      case 'headTurn':
      case 'bob':
      case 'squash':
      case 'talk':
      case 'sweat':
        if (typeof v === 'number') { out[field] = scaleAround(v, 0, kk, EXAGGERATE_LIMITS[field]); continue; }
        break;
      case 'tears':
        if (typeof v === 'number') { out[field] = scaleAround(v, 0, kk, EXAGGERATE_LIMITS.tears); continue; }
        break;
      case 'look':
        if (Array.isArray(v) && v.length === 2 && typeof v[0] === 'number' && typeof v[1] === 'number') {
          out[field] = [
            scaleAround(v[0], 0, kk, EXAGGERATE_LIMITS.look),
            scaleAround(v[1], 0, kk, EXAGGERATE_LIMITS.look),
          ];
          continue;
        }
        break;
      case 'armL':
      case 'armR':
        if (Array.isArray(v) && v.length === 2 && typeof v[0] === 'number' && typeof v[1] === 'number') {
          out[field] = [
            scaleAround(v[0], EXAGGERATE_ARM_REST[0], kk, EXAGGERATE_LIMITS.armShoulder),
            scaleAround(v[1], EXAGGERATE_ARM_REST[1], kk, EXAGGERATE_LIMITS.armElbow),
          ];
          continue;
        }
        break;
      default:
        break;
    }
    out[field] = copyVal(v);
  }
  return out as Partial<ToonState>;
}
