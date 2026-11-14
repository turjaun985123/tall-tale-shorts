// interact.ts — v6 character interactions (Phase 3, Agent 19): PURE pair
// evaluators, no rendering.
//
// CONTRACT — read this before building on this file.
// Every interaction here is a factory returning an InteractionPair: TWO
// ClipFns (one per partner) plus the placement functions posA/posB. All of
// it — both partners' states, both placements, every shared anchor (the
// handshake's contact point, the handoff's object position, the crate's
// grips) — is derived from SHARED anchor functions of the pair-local time
// t. There is no per-partner timeline that could drift: partner B's hand
// target and partner A's hand target are literally the same function value
// at the same t. Evaluating B before A, or t=3 before t=1, changes nothing
// (Hard Law 3; unit-proven in tests6/19, including swapped order).
//
// SEAMS: S1 — the ClipFns evaluate into Partial<ToonState>, spread into
// each character's ONE set() call. S3 — a pair is a recipe in function
// form: roles (opts.a comforts opts.b in console; a/b otherwise stage
// left/right by their x), a sync anchor (contactAt), IK target bindings
// (every hand is solved by Agent 08's handTarget — this file contains NO
// arm math of its own), and a proximity guard (minGap: the smallest
// feet-centre spacing the pair ever reaches, exposed for the capture
// audit). That is p0-01 §4.7's InteractionDef, executable.
//
// THE PAIR FRAME. Interactions are staged in ONE shared 2D frame, in
// "pair units": stage units (toon.ts's 512×1024 stage, y DOWN, feet line
// y = 1000) at the reference adult scale (heightM 1.75). A partner's
// PartnerPlace says where their stage sits in that frame:
//   x      — pair x of their feet centre (their local (256, 1000))
//   ground — pair y of their feet line (default 1000: the shared floor)
//   scale  — pair units per local stage unit = their height ratio
//            (heightM / 1.75); a 1.35 m kid beside an adult ≈ 0.77.
//            ALL local offsets (shoulders ±66, heights 624/822, arm
//            reach 230) multiply by scale when they enter the pair frame.
//   flip   — true when the shot stages the partner with flip: true. The
//            canvas mirrors, so authored +x maps to pair −x. State is
//            still AUTHORED un-flipped (ik.ts's convention): every helper
//            here converts, so recipes never think about it.
//   by     — drawToon's body-drop offset for the partner's shoulder/head
//            roots (kid look +190 — the same `by` handTarget documents);
//            factories add their animated bob on top.
//   rig    — proportions + advisory envelopes for handTarget.
// placeMetres() builds a PartnerPlace from the numbers a shot already
// has (toon.at() metres + Toon height); PAIR_UNIT_M converts pair-unit
// offsets back to metres for at().
//
// PLACEMENT IS HALF THE CONTRACT. ToonState has no position channel
// (position is toon.at(), the shot's job — clips.ts says the same of
// root motion). Static pairs (handshake, highFive, handoff, point,
// console) keep posA/posB constant; hug and push/pull MOVE the partners,
// and their ClipFns solve hands against the MOVED places. A shot using
// those pairs MUST apply posA(t)/posB(t) every frame (converted with
// PAIR_UNIT_M around the staging origin) or the bodies detach from the
// hands. The example in tests6/19 shows the idiom.
//
// REACH + THE 200-UNIT GRIP CONTRACT. Canvas prop painters are bound by
// the engine's reach contract: everything a PropFn draws sits within 200
// stage units of the grip (toon.ts PROPS keep ≤ 190; PROP_REACH_MAX
// below is the contract bound). Interactions respect it structurally:
// every grip target IS a hand position, so a compliant painter — or an
// attach3D object the shot keeps within the same spirit — stays
// compliant at every t. handoff() additionally takes the object's own
// extent from its grip (objectReach) and REFUSES values over 200: an
// object too big for the contract cannot be handed over honestly.
// Arm reach itself is the rig's upperArm + foreArm (230 on DEFAULT_RIG);
// solveHand reports reached/error for every solve — recipes surface
// staging that is too wide as solver error, never as a silent stretch
// (Rule 8). Staging guidance per recipe is in its doc comment.
//
// POLES (Agent 08's field guidance, p2-08): two-hand work and close
// in-front grips pass the out-and-down pole { x: side, y: 0.35 } so the
// elbow stays on its own side; single-hand outward reaches use the
// default down pole. Every pole below follows that rule.

import { clamp, lerp, seg } from './lib';
import { smootherstep, walkBob, walkPhase } from './motion';
import { EASINGS, mergePartials } from './clips';
import type { ClipEvent, ClipFn } from './clips';
import { fkArm, handTarget, headLookAt, shoulderRoot } from './ik';
import type { IkLimits, Vec } from './ik';
import { DEFAULT_RIG } from './rig';
import type { RigDef } from './rig';
import type { Mood, ToonState } from './toon';

export type { Vec };

/** pair-frame y of the shared ground line (the stage feet line) */
export const PAIR_GROUND = 1000;
/** metres per pair unit at the reference height (1.75 m): (1.75/0.96)/1024.
 *  Multiply a pair-unit offset by this to feed toon.at(). */
export const PAIR_UNIT_M = (1.75 / 0.96) / 1024;
/** the engine's prop-reach contract bound: a held object's drawn extent
 *  from its grip point, in stage units (toon.ts PROPS keep ≤ 190) */
export const PROP_REACH_MAX = 200;
/** drawToon's rest arm pair (toon.ts ResolvedState default) */
const REST_ARM: readonly [number, number] = [8, 6];
/** body half-width at the hips (toon.ts drawToonLayer: bw = 92) */
const BODY_HALF = 92;

// ---------------------------------------------------------------------------
// Partner placement + the pair frame
// ---------------------------------------------------------------------------

export interface PartnerPlace {
  /** pair-frame x of the character's feet centre (their local (256, 1000)) */
  x: number;
  /** pair-frame y of the character's feet line; default 1000 (shared floor) */
  ground?: number;
  /** pair units per local stage unit (heightM / 1.75); default 1 */
  scale?: number;
  /** true when the shot stages this partner flipped (canvas mirrored);
   *  authored state stays un-flipped either way. Default false. */
  flip?: boolean;
  /** drawToon body-drop offset for shoulder/head roots (kid +190);
   *  factories add animated bob. Default 0. */
  by?: number;
  /** rig for proportions + advisory envelopes; default DEFAULT_RIG */
  rig?: RigDef;
}

/** a PartnerPlace with every default resolved (internal + test surface) */
export interface ResolvedPlace {
  x: number; ground: number; scale: number; flip: boolean; by: number; rig: RigDef;
}

export function resolvePlace(p: PartnerPlace): ResolvedPlace {
  return {
    x: p.x,
    ground: p.ground ?? PAIR_GROUND,
    scale: p.scale ?? 1,
    flip: p.flip ?? false,
    by: p.by ?? 0,
    rig: p.rig ?? DEFAULT_RIG,
  };
}

/**
 * placeMetres(x, groundY, heightM) — build a PartnerPlace from shot
 * numbers: the toon.at() x (metres, in a staging frame whose origin the
 * shot also uses for the other partner), the world height of the surface
 * they stand on, and the Toon's height. Pair (0, 1000) = world (0, 0).
 */
export function placeMetres(x: number, groundY: number, heightM: number): PartnerPlace {
  return { x: x / PAIR_UNIT_M, ground: PAIR_GROUND - groundY / PAIR_UNIT_M, scale: heightM / 1.75 };
}

/** pair-frame direction of authored +x: +1 un-flipped, −1 flipped */
export function facingOf(place: ResolvedPlace): 1 | -1 {
  return place.flip ? -1 : 1;
}

const sideSign = (side: 'L' | 'R'): 1 | -1 => (side === 'L' ? -1 : 1);

/** local stage point → pair frame (the partner's canvas placement) */
export function toPairPoint(place: ResolvedPlace, p: Vec): Vec {
  const f = facingOf(place);
  return { x: place.x + f * (p.x - 256) * place.scale, y: place.ground - (1000 - p.y) * place.scale };
}

/** pair frame → local stage point (canvas/drawn-frame coordinates) */
export function toLocalPoint(place: ResolvedPlace, p: Vec): Vec {
  const f = facingOf(place);
  return { x: 256 + (f * (p.x - place.x)) / place.scale, y: 1000 - (place.ground - p.y) / place.scale };
}

/** rotate a local point about the feet pivot (256, 1000) — drawToon's lean
 *  transform, canvas semantics (the same formula ik.ts uses privately). */
function rotAboutFeet(p: Vec, deg: number): Vec {
  if (!deg) return { x: p.x, y: p.y };
  const c = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180);
  const x = p.x - 256, y = p.y - 1000;
  return { x: 256 + x * c - y * s, y: 1000 + x * s + y * c };
}

/**
 * sideToward(place, pairX) — the AUTHORED arm ('L' | 'R') whose reach
 * direction points toward a pair-frame x. Flip-aware: a flipped partner's
 * authored R reaches toward pair −x.
 */
export function sideToward(place: ResolvedPlace, pairX: number): 'L' | 'R' {
  const dir = pairX >= place.x ? 1 : -1; // wanted pair direction
  const s = dir * facingOf(place); // authored side sign that maps to it
  return s > 0 ? 'R' : 'L';
}

/** the partner's shoulder root (authored side) in the pair frame */
export function shoulderPair(place: ResolvedPlace, side: 'L' | 'R', byNow = place.by): Vec {
  return toPairPoint(place, shoulderRoot(side, byNow));
}

/** the partner's head centre in the pair frame: local (256, 178 + by·0.99) */
export function headPair(place: ResolvedPlace, byNow = place.by): Vec {
  return toPairPoint(place, { x: 256, y: 178 + byNow * 0.99 });
}

/** the partner's resting hand (rest pair [8, 6] through FK) in the pair
 *  frame, in the DRAWN frame — i.e. with the authored lean applied. */
export function restHandPair(place: ResolvedPlace, side: 'L' | 'R', byNow = place.by, leanDeg = 0): Vec {
  const root = shoulderRoot(side, byNow);
  const { hand } = fkArm(root, place.rig.proportions.upperArm, place.rig.proportions.foreArm, REST_ARM, sideSign(side));
  return toPairPoint(place, rotAboutFeet(hand, leanDeg));
}

/**
 * handOf(place, side, state, byNow) — where a state fragment's arm
 * actually puts the hand, in the pair frame (drawn frame: the state's
 * own lean is applied). The verification twin of solveHand: tests and
 * shots audit achieved hands with it.
 */
export function handOf(place: ResolvedPlace, side: 'L' | 'R', state: Partial<ToonState>, byNow = place.by): Vec {
  const pair = (side === 'L' ? state.armL : state.armR) ?? REST_ARM;
  const root = shoulderRoot(side, byNow);
  const { hand } = fkArm(root, place.rig.proportions.upperArm, place.rig.proportions.foreArm, pair, sideSign(side));
  return toPairPoint(place, rotAboutFeet(hand, state.lean ?? 0));
}

export interface SolvedHand {
  /** spread into the partner's one set() call: { armL } or { armR } */
  state: Partial<ToonState>;
  /** the achieved hand position, pair frame, drawn frame */
  achieved: Vec;
  /** the pair-frame target that was solved for */
  target: Vec;
  /** the solver reached the target (within its 0.5 local-unit tolerance) */
  reached: boolean;
  /** final miss distance, PAIR units */
  error: number;
  clamped: 'none' | 'far' | 'near' | 'limits';
}

/**
 * solveHand(place, side, pairTarget, opts) — THE hand solver every recipe
 * uses: converts the pair-frame target into the partner's local frame and
 * delegates to Agent 08's handTarget (rig proportions + advisory
 * envelopes). `leanDeg` is the AUTHORED lean the partner's state will
 * carry at this t — handTarget reads the target in the drawn (leaned)
 * frame, so pass the same value you put in the state. Default pole:
 * straight down (single-hand outward reach); two-hand/close work passes
 * { x: side, y: 0.35 } per Agent 08's guidance. `limits` overrides the
 * rig's advisory envelopes for this solve — a deliberate, per-recipe
 * escape hatch (console uses it: a hand folded onto a partner's shoulder
 * is a deep fold by nature, outside the shipped-content envelope;
 * drawToon itself clamps nothing).
 */
export function solveHand(
  place: ResolvedPlace,
  side: 'L' | 'R',
  pairTarget: Vec,
  opts: { pole?: Vec; byNow?: number; leanDeg?: number; limits?: IkLimits } = {},
): SolvedHand {
  const byNow = opts.byNow ?? place.by;
  const leanDeg = opts.leanDeg ?? 0;
  const r = handTarget({
    side,
    target: toLocalPoint(place, pairTarget),
    rig: place.rig,
    by: byNow,
    poleDir: opts.pole,
    lean: leanDeg,
    limits: opts.limits,
  });
  const achievedLocal = rotAboutFeet(r.result.hand, leanDeg);
  return {
    state: r.state,
    achieved: toPairPoint(place, achievedLocal),
    target: { x: pairTarget.x, y: pairTarget.y },
    reached: r.result.reached,
    error: r.result.error * place.scale,
    clamped: r.result.clamped,
  };
}

/**
 * gazeAt(place, pairTarget, opts) — both partners look at a shared pair
 * point: Agent 08's headLookAt evaluated in the partner's local drawn
 * frame (head centre lean-rotated, target converted). Returns
 * { headTurn, headTilt, look } for the partner's set().
 */
export function gazeAt(
  place: ResolvedPlace,
  pairTarget: Vec,
  opts: { byNow?: number; leanDeg?: number; maxTilt?: number } = {},
): Partial<ToonState> {
  const byNow = opts.byNow ?? place.by;
  const headLocal = rotAboutFeet({ x: 256, y: 178 + byNow * 0.99 }, opts.leanDeg ?? 0);
  const r = headLookAt(headLocal, toLocalPoint(place, pairTarget), { maxTilt: opts.maxTilt });
  return { headTurn: r.headTurn, headTilt: r.headTilt, look: r.look };
}

// ---------------------------------------------------------------------------
// Timeline glue (all closed-form in t)
// ---------------------------------------------------------------------------

/** eased 0→1 over [a, b] (smootherstep of the segment parameter) */
const win = (t: number, a: number, b: number) => smootherstep(seg(t, a, b));

/** point travelling from→to with eased parameter u, bowing UP by `lift`
 *  (pair units) mid-path. u < 0 (anticipation) extrapolates past `from`. */
function pathPt(from: Vec, to: Vec, u: number, lift = 0): Vec {
  return {
    x: lerp(from.x, to.x, u),
    y: lerp(from.y, to.y, u) - Math.sin(Math.PI * clamp(u)) * lift,
  };
}

/** authored lean (degrees) that tips the DRAWN figure toward pair
 *  direction `pairDeg` (signed: + tips toward pair +x) */
const authoredLean = (place: ResolvedPlace, pairDeg: number) => pairDeg * facingOf(place);

/** the ClipFn local time, honouring the generic `speed` param the way
 *  clips.ts's evaluator does (t scaled before everything) */
const lt = (t: number, params?: Record<string, number>) => t * (params?.speed ?? 1);

// ---------------------------------------------------------------------------
// The pair contract
// ---------------------------------------------------------------------------

export interface PairOpts {
  a: PartnerPlace;
  b: PartnerPlace;
  /** pair-local duration in seconds (at speed 1) */
  duration?: number;
}

export interface InteractionPair {
  /** partner A's state at pair-local t (S1 ClipFn — spread into set()) */
  a: ClipFn;
  /** partner B's state at pair-local t */
  b: ClipFn;
  duration: number;
  /** the shared sync anchor: when contact is established (seconds) */
  contactAt: number;
  /** proximity guard: the smallest feet-centre spacing ever reached */
  minGap: number;
  /** partner A's feet centre (pair frame) at t — the shot applies this */
  posA: (t: number) => Vec;
  /** partner B's feet centre (pair frame) at t */
  posB: (t: number) => Vec;
  /** current feet-centre spacing |posB.x − posA.x| */
  gap: (t: number) => number;
  /** cue markers on the shared timeline (S3 seam: compile to Cue[]) */
  events: ClipEvent[];
}

function basePair(
  duration: number,
  contactAt: number,
  minGap: number,
  posA: (t: number) => Vec,
  posB: (t: number) => Vec,
  events: ClipEvent[],
): Omit<InteractionPair, 'a' | 'b'> {
  return {
    duration,
    contactAt,
    minGap,
    posA,
    posB,
    gap: (t) => Math.abs(posB(t).x - posA(t).x),
    events,
  };
}

const stillPos = (place: ResolvedPlace) => (_t: number): Vec => ({ x: place.x, y: place.ground });

function needDuration(duration: number, who: string): number {
  if (!(duration > 0)) throw new RangeError(`interact.${who}: duration must be > 0 (got ${duration})`);
  return duration;
}

// ---------------------------------------------------------------------------
// handshake — hands meet at a computed midpoint, shake together, release
// ---------------------------------------------------------------------------

export interface HandshakeOpts extends PairOpts {
  /** when the grip lands; default duration × 0.45 */
  contactAt?: number;
  /** how long the grip holds (the shake lives here); default 0.9 */
  holdSecs?: number;
  /** hand travel time into and out of the grip; default 0.55 */
  raiseSecs?: number;
  /** grip height above the shared ground line, pair units; default 500 */
  contactHeight?: number;
  /** full shake oscillations during the hold; default 2 */
  shakes?: number;
  /** shake amplitude, pair units; default 10 */
  shakeAmp?: number;
  /** lean toward the partner at the grip, degrees; default 4 */
  leanDeg?: number;
  /** hand-path arc lift, pair units; default 26 */
  lift?: number;
}

/**
 * handshake(opts) — the contact point is the midpoint between the two
 * feet centres at contactHeight, ONE function of t (with the shake
 * oscillation inside the hold); both partners solve their toward-partner
 * hand onto it, so the hands coincide at the grip by construction.
 * Staging: feet-centre gap ≲ 500 pair units keeps both grips inside the
 * 230-unit arm reach at the default height (the lean extends it a
 * little); wider staging surfaces as solveHand error, not a stretch.
 * Mixed heights: the grip must sit inside BOTH partners' reaches — a
 * much shorter partner (scale ≲ 0.8) wants a lower contactHeight.
 */
export function handshake(opts: HandshakeOpts): InteractionPair & { contactPoint: (t: number) => Vec } {
  const A = resolvePlace(opts.a), B = resolvePlace(opts.b);
  const duration = needDuration(opts.duration ?? 3.4, 'handshake');
  const contactAt = opts.contactAt ?? duration * 0.45;
  const holdSecs = opts.holdSecs ?? 0.9;
  const raiseSecs = opts.raiseSecs ?? 0.55;
  const contactHeight = opts.contactHeight ?? 500;
  const shakes = opts.shakes ?? 2, shakeAmp = opts.shakeAmp ?? 10;
  const leanDeg = opts.leanDeg ?? 4, lift = opts.lift ?? 26;
  const groundRef = (A.ground + B.ground) / 2;
  const midX = (A.x + B.x) / 2;

  const contactPoint = (t: number): Vec => {
    const p: Vec = { x: midX, y: groundRef - contactHeight };
    if (t >= contactAt && t <= contactAt + holdSecs && holdSecs > 0) {
      const ph = (t - contactAt) / holdSecs;
      p.y += Math.sin(ph * shakes * Math.PI * 2) * shakeAmp * Math.sin(Math.PI * ph);
    }
    return p;
  };
  /** the contact envelope: 0 at rest, 1 from grip to release start */
  const env = (t: number) =>
    t < contactAt ? win(t, contactAt - raiseSecs, contactAt)
    : t <= contactAt + holdSecs ? 1
    : 1 - win(t, contactAt + holdSecs, contactAt + holdSecs + raiseSecs);

  const makeFn = (P: ResolvedPlace, O: ResolvedPlace): ClipFn => {
    const side = sideToward(P, O.x);
    const dirToOther = O.x >= P.x ? 1 : -1;
    return (t0, params) => {
      const t = lt(t0, params);
      const u = env(t);
      const leanA = authoredLean(P, dirToOther * leanDeg * u);
      const target = u >= 1 ? contactPoint(t) : pathPt(restHandPair(P, side, P.by, leanA), contactPoint(t), u, lift);
      const solved = solveHand(P, side, target, { byNow: P.by, leanDeg: leanA });
      const gaze = gazeAt(P, u > 0.05 ? contactPoint(t) : headPair(O), { leanDeg: leanA });
      return mergePartials(solved.state, { lean: leanA }, gaze);
    };
  };

  return {
    ...basePair(duration, contactAt, Math.abs(B.x - A.x), stillPos(A), stillPos(B), [{ t: contactAt, cue: 'contact' }]),
    a: makeFn(A, B),
    b: makeFn(B, A),
    contactPoint,
  };
}

// ---------------------------------------------------------------------------
// highFive — a fast slap at a high shared point, recoil, lower
// ---------------------------------------------------------------------------

export interface HighFiveOpts extends PairOpts {
  /** when the slap lands; default 1.0 */
  contactAt?: number;
  /** slap height above the shared ground line, pair units; default 800
   *  (just under head height 822: reachable straight up, reads as a jump
   *  slap without leaving the ground) */
  contactHeight?: number;
  /** wind-up + raise time; default 0.38 (anticipation-eased: the hand
   *  dips before it snaps up) */
  raiseSecs?: number;
  /** how far the hands bounce apart after the slap, pair units; default 16 */
  recoil?: number;
  /** lean toward the partner at the slap, degrees; default 2.5 */
  leanDeg?: number;
  /** hand-path arc lift, pair units; default 10 */
  lift?: number;
}

/**
 * highFive(opts) — both toward-partner hands snap to the shared point
 * above the midpoint; at contactAt they recoil apart along the pair axis
 * (each hand's target is the contact point pushed toward its owner), then
 * lower. A small in-plane hop (bob −20 pulse) sells the slap. Staging:
 * the default height needs the gap ≲ 420 for a clean reach.
 */
export function highFive(opts: HighFiveOpts): InteractionPair & { contactPoint: (t: number) => Vec } {
  const A = resolvePlace(opts.a), B = resolvePlace(opts.b);
  const duration = needDuration(opts.duration ?? 2.6, 'highFive');
  const contactAt = opts.contactAt ?? 1.0;
  const contactHeight = opts.contactHeight ?? 800;
  const raiseSecs = opts.raiseSecs ?? 0.38;
  const recoil = opts.recoil ?? 16, leanDeg = opts.leanDeg ?? 2.5, lift = opts.lift ?? 10;
  const recoilSecs = 0.28, lowerSecs = 0.55;
  const groundRef = (A.ground + B.ground) / 2;
  const C: Vec = { x: (A.x + B.x) / 2, y: groundRef - contactHeight };
  const contactPoint = (_t: number): Vec => ({ x: C.x, y: C.y });

  const makeFn = (P: ResolvedPlace, O: ResolvedPlace): ClipFn => {
    const side = sideToward(P, O.x);
    const away = P.x >= O.x ? 1 : -1; // pair direction from partner to self
    const dirToOther = -away;
    return (t0, params) => {
      const t = lt(t0, params);
      const hop = t >= contactAt && t <= contactAt + 0.3 ? -20 * Math.sin(Math.PI * seg(t, contactAt, contactAt + 0.3)) : 0;
      const byNow = P.by + hop;
      let target: Vec;
      let w: number; // lean/gaze weight
      if (t < contactAt) {
        const u = EASINGS.anticipate(seg(t, contactAt - raiseSecs, contactAt));
        target = pathPt(restHandPair(P, side, byNow), C, u, lift);
        w = clamp(u);
      } else if (t <= contactAt + recoilSecs) {
        // recoil is ZERO at the slap instant (the hands DO touch) and
        // peaks mid-window, settling back to the contact point
        const r = recoil * Math.sin(Math.PI * seg(t, contactAt, contactAt + recoilSecs));
        target = { x: C.x + away * r, y: C.y + r * 0.35 };
        w = 1;
      } else {
        const u = win(t, contactAt + recoilSecs, contactAt + recoilSecs + lowerSecs);
        target = pathPt(C, restHandPair(P, side, byNow), u, lift * 0.6);
        w = 1 - u;
      }
      const leanA = authoredLean(P, dirToOther * leanDeg * w);
      const solved = solveHand(P, side, target, { byNow, leanDeg: leanA });
      const gaze = gazeAt(P, w > 0.05 ? C : headPair(O), { byNow, leanDeg: leanA });
      const extra: Partial<ToonState> = { lean: leanA };
      if (hop) extra.bob = hop;
      return mergePartials(solved.state, extra, gaze);
    };
  };

  return {
    ...basePair(duration, contactAt, Math.abs(B.x - A.x), stillPos(A), stillPos(B), [{ t: contactAt, cue: 'slap' }]),
    a: makeFn(A, B),
    b: makeFn(B, A),
    contactPoint,
  };
}

// ---------------------------------------------------------------------------
// hug — approach to a rig-width spacing, arms wrap, hold, release
// ---------------------------------------------------------------------------

export interface HugOpts extends PairOpts {
  /** delay before the approach starts; default 0.3 */
  startDelay?: number;
  /** approach duration; default 1.2 */
  approachSecs?: number;
  /** arm-wrap time after the approach; default 0.5 */
  wrapSecs?: number;
  /** time to separate + unwrap at the end; default 0.9 */
  releaseSecs?: number;
  /** feet-centre spacing at the hug, pair units; default
   *  (2 × BODY_HALF) × avgScale × 0.95 ≈ 175 — torsos just touching,
   *  derived from the drawn body width (bw 92), not a magic number */
  hugGap?: number;
  /** lean toward the partner while wrapped, degrees; default 3 */
  leanDeg?: number;
}

/**
 * hug(opts) — the partners walk their placements together (posA/posB
 * move; the shot MUST apply them), open their arms during the approach,
 * then wrap: the toward-partner arm crosses to the partner's far
 * shoulder-blade, the far arm to the partner's near shoulder front —
 * both solved with Agent 08's out-and-down two-hand pole. Release
 * mirrors the approach. minGap reports hugGap (the guard value).
 */
export function hug(opts: HugOpts): InteractionPair {
  const A = resolvePlace(opts.a), B = resolvePlace(opts.b);
  const duration = needDuration(opts.duration ?? 5.0, 'hug');
  const startDelay = opts.startDelay ?? 0.3;
  const approachSecs = opts.approachSecs ?? 1.2;
  const wrapSecs = opts.wrapSecs ?? 0.5;
  const releaseSecs = opts.releaseSecs ?? 0.9;
  const leanDeg = opts.leanDeg ?? 3;
  const avgScale = (A.scale + B.scale) / 2;
  const hugGap = opts.hugGap ?? BODY_HALF * 2 * avgScale * 0.95;
  const startGap = Math.abs(B.x - A.x);
  if (!(hugGap < startGap)) throw new RangeError(`interact.hug: hugGap (${hugGap}) must be < the staged gap (${startGap}) — partners are already there`);
  if (hugGap < 100) throw new RangeError(`interact.hug: hugGap (${hugGap}) < 100 pair units — the drawn bodies (half-width ${BODY_HALF} each) would interpenetrate`);
  const midX = (A.x + B.x) / 2;
  const dirAB = B.x >= A.x ? 1 : -1;
  const approachEnd = startDelay + approachSecs;
  const contactAt = approachEnd + wrapSecs;
  const releaseStart = duration - releaseSecs;

  const gapAt = (t: number) => {
    const au = win(t, startDelay, approachEnd);
    const ru = win(t, releaseStart, duration);
    return startGap + (hugGap - startGap) * au * (1 - ru);
  };
  const posOf = (P: ResolvedPlace, isA: boolean) => (t: number): Vec => ({
    x: midX + (isA ? -dirAB : dirAB) * (gapAt(t) / 2),
    y: P.ground,
  });
  const posA = posOf(A, true), posB = posOf(B, false);
  const placeAt = (P: ResolvedPlace, isA: boolean, t: number): ResolvedPlace => ({ ...P, x: (isA ? posA : posB)(t).x });

  const makeFn = (P: ResolvedPlace, isA: boolean): ClipFn => {
    const O = isA ? B : A;
    return (t0, params) => {
      const t = lt(t0, params);
      const pNow = placeAt(P, isA, t);
      const oNow = placeAt(O, !isA, t);
      const au = win(t, startDelay, approachEnd);
      const ru = win(t, releaseStart, duration);
      const wrapU = win(t, approachEnd, contactAt) * (1 - win(t, releaseStart, releaseStart + wrapSecs));
      const unwrapU = win(t, releaseStart, releaseStart + wrapSecs);
      const openU = au * (1 - ru);
      const dirToOther = O.x >= P.x ? 1 : -1;
      const leanA = authoredLean(pNow, dirToOther * leanDeg * wrapU);
      const state: Partial<ToonState> = { lean: leanA };
      // wrap/open heights hang off the SHOULDER line (own for the open
      // arms, the partner's near shoulder for the wrap) — at adult scale
      // these are exactly the classic ground-anchored numbers (open
      // 455, blade 404, front 460), and they stay on the body for a
      // kid-proportioned partner whose shoulder rides far lower
      const oShoulderY = shoulderPair(oNow, sideToward(oNow, pNow.x), oNow.by).y;
      for (const side of ['L', 'R'] as const) {
        const sSign = sideSign(side);
        const authoredPairDir = sSign * facingOf(pNow); // pair direction this arm reaches toward
        const isTowardArm = authoredPairDir === dirToOther;
        // open-arms target: out to this arm's side, just below shoulder
        const openPt: Vec = { x: pNow.x + authoredPairDir * 168 * pNow.scale, y: shoulderPair(pNow, side, pNow.by).y + 79 * pNow.scale };
        // wrap target on the partner: toward-arm crosses to the far
        // shoulder-blade; far arm lands on the near shoulder front
        const wrapPt: Vec = isTowardArm
          ? { x: oNow.x + dirToOther * 52 * oNow.scale, y: oShoulderY + 28 * oNow.scale }
          : { x: oNow.x - dirToOther * 78 * oNow.scale, y: oShoulderY + 84 * oNow.scale };
        let target: Vec;
        if (unwrapU > 0) target = pathPt(wrapPt, restHandPair(pNow, side, pNow.by, leanA), unwrapU, 12);
        else if (wrapU > 0) target = pathPt(openPt, wrapPt, wrapU, 14);
        else target = pathPt(restHandPair(pNow, side, pNow.by, leanA), openPt, openU, 22);
        const solved = solveHand(pNow, side, target, { pole: { x: sSign, y: 0.35 }, leanDeg: leanA });
        Object.assign(state, solved.state);
      }
      const gaze = gazeAt(pNow, headPair(oNow, oNow.by), { leanDeg: leanA });
      return mergePartials(state, gaze, wrapU > 0 ? { headTilt: authoredLean(pNow, dirToOther * 5 * wrapU) } : {});
    };
  };

  return {
    ...basePair(duration, contactAt, hugGap, posA, posB, [{ t: contactAt, cue: 'contact' }]),
    a: makeFn(A, true),
    b: makeFn(B, false),
  };
}

// ---------------------------------------------------------------------------
// handoff — an object passes from A's grip to B's; ONE object function
// ---------------------------------------------------------------------------

export interface HandoffOpts extends PairOpts {
  /** mid-transfer anchor; default duration / 2 */
  transferAt?: number;
  /** object travel window centred on transferAt; default 1.1 */
  transferSecs?: number;
  /** B starts reaching this long before the window opens; default 0.45.
   *  A's hand takes the same time to come home after transferAt. */
  reachSecs?: number;
  /** how far BELOW the holder's shoulder the object rides, local units
   *  (× holder scale in the pair frame); default 124 — shoulder-anchored
   *  (not ground-anchored) so a short partner's hold point stays a
   *  natural arm's length from THEIR shoulder */
  holdDrop?: number;
  /** how far toward the partner the held object sits, local units
   *  (× holder scale in the pair frame); default 108 */
  holdOut?: number;
  /** arc lift on the object path, pair units; default 34 */
  arcLift?: number;
  /** the object's drawn extent from its grip point, stage units —
   *  bound by the reach contract: must be ≤ PROP_REACH_MAX (200) */
  objectReach?: number;
}

export interface HandoffPair extends InteractionPair {
  /** THE object position (pair frame) — one function of t for both grips */
  objectAt: (t: number) => Vec;
  /** who holds the object at t: 'a' (before the window), 'both' (window
   *  open → transferAt: the double grip), 'b' (after transferAt — A has
   *  peeled off, B rides the object home alone) */
  holderAt: (t: number) => 'a' | 'both' | 'b';
  /** A's achieved grip-hand position (pair frame) at t */
  gripA: (t: number) => Vec;
  /** B's achieved grip-hand position (pair frame) at t */
  gripB: (t: number) => Vec;
}

/**
 * handoff(opts) — the object sits at A's hold point, arcs to B's hold
 * point across the transfer window, and stays. B's hand arrives at the
 * object exactly as the window opens; both grips ride it to the
 * mid-window anchor (transferAt — 'both'); then A's hand peels off home
 * while B rides the object the rest of the way alone. That mid-window
 * release is what makes mixed heights stageable: the binding reach
 * constraint is the arc's midpoint inside BOTH partners' reaches, not
 * the giver's hand following the object all the way to a shorter
 * partner's chest. During 'both', both achieved hands coincide AT the
 * object position — the shot attaches/draws the object from
 * objectAt(t) + holderAt(t) (the holder's holdL/holdR painter, or
 * attach3D to the holder's grip hand).
 */
export function handoff(opts: HandoffOpts): HandoffPair {
  const A = resolvePlace(opts.a), B = resolvePlace(opts.b);
  const duration = needDuration(opts.duration ?? 3.6, 'handoff');
  const objectReach = opts.objectReach ?? 60;
  if (objectReach > PROP_REACH_MAX) {
    throw new RangeError(`interact.handoff: objectReach ${objectReach} exceeds the ${PROP_REACH_MAX}-unit prop-reach contract — the object cannot be drawn fully from a grip`);
  }
  const transferAt = opts.transferAt ?? duration / 2;
  const transferSecs = opts.transferSecs ?? 1.1;
  const reachSecs = opts.reachSecs ?? 0.45;
  const holdDrop = opts.holdDrop ?? 124;
  const holdOut = opts.holdOut ?? 108;
  const arcLift = opts.arcLift ?? 34;
  const t0 = transferAt - transferSecs / 2, t1 = transferAt + transferSecs / 2;

  const sideA = sideToward(A, B.x), sideB = sideToward(B, A.x);
  const poleA: Vec = { x: sideSign(sideA), y: 0.35 }, poleB: Vec = { x: sideSign(sideB), y: 0.35 };

  const holdPt = (P: ResolvedPlace, O: ResolvedPlace): Vec => ({
    x: P.x + (O.x >= P.x ? 1 : -1) * holdOut * P.scale,
    y: shoulderPair(P, sideToward(P, O.x)).y + holdDrop * P.scale,
  });
  const holdA = holdPt(A, B), holdB = holdPt(B, A);
  const objectAt = (t: number): Vec => pathPt(holdA, holdB, win(t, t0, t1), arcLift);
  const holderAt = (t: number): 'a' | 'both' | 'b' => (t < t0 ? 'a' : t <= transferAt ? 'both' : 'b');

  const targetA = (t: number): Vec =>
    t <= transferAt ? objectAt(t) : pathPt(objectAt(transferAt), restHandPair(A, sideA), win(t, transferAt, transferAt + reachSecs), 18);
  const targetB = (t: number): Vec =>
    t < t0 - reachSecs ? restHandPair(B, sideB)
    : t < t0 ? pathPt(restHandPair(B, sideB), objectAt(t0), win(t, t0 - reachSecs, t0), 18)
    : objectAt(t);

  const aFn: ClipFn = (t0p, params) => {
    const t = lt(t0p, params);
    const solved = solveHand(A, sideA, targetA(t), { pole: poleA });
    const gaze = gazeAt(A, objectAt(t));
    return mergePartials(solved.state, gaze);
  };
  const bFn: ClipFn = (t0p, params) => {
    const t = lt(t0p, params);
    const solved = solveHand(B, sideB, targetB(t), { pole: poleB });
    const gaze = gazeAt(B, t >= t0 - reachSecs ? objectAt(t) : headPair(A));
    return mergePartials(solved.state, gaze);
  };

  return {
    ...basePair(duration, transferAt, Math.abs(B.x - A.x), stillPos(A), stillPos(B), [
      { t: t0, cue: 'grip' },
      { t: transferAt, cue: 'release' },
    ]),
    a: aFn,
    b: bFn,
    objectAt,
    holderAt,
    gripA: (t) => solveHand(A, sideA, targetA(t), { pole: poleA }).achieved,
    gripB: (t) => solveHand(B, sideB, targetB(t), { pole: poleB }).achieved,
  };
}

// ---------------------------------------------------------------------------
// push / pull together — a shared heavy object, braced leans, one anchor
// ---------------------------------------------------------------------------

export interface PushPullOpts extends PairOpts {
  mode: 'push' | 'pull';
  /** travel direction along pair x; default +1 */
  dir?: 1 | -1;
  /** how far the object travels across the effort window, pair units;
   *  default 260 */
  travel?: number;
  /** effort window; defaults 0.7 → duration − 0.9 */
  effortStart?: number;
  effortEnd?: number;
  /** grip height above the ground, pair units; default 470 */
  gripHeight?: number;
  /** partner separation while working (= grip-point separation);
   *  default 150 */
  gripSpread?: number;
  /** object half-depth along x, pair units; default 48 */
  crateHalf?: number;
  /** partner centre distance behind their grip point, pair units;
   *  default 118 */
  standoff?: number;
  /** brace lean, degrees (push: into the object; pull: away from the
   *  travel direction); default push 9 / pull 8 */
  leanDeg?: number;
  /** object centre pair x at t = 0; default derived so the partners'
   *  staged midpoint faces the object's working face */
  objectX?: number;
}

export interface PushPullPair extends InteractionPair {
  /** the object's centre (pair frame) at grip height — pose the prop
   *  from this ± crateHalf; the hands live on gripPointAt */
  objectAt: (t: number) => Vec;
  /** a partner's grip-point centre (their two hands straddle it) at t */
  gripPointAt: (who: 'a' | 'b', t: number) => Vec;
}

/**
 * pushPullTogether(opts) — one object anchor drives everything: the
 * object's centre travels `travel` pair units across the effort window;
 * grip points ride it; partner placements are DERIVED from the grip
 * points (standoff behind the working face), so hands and bodies can
 * never detach from the load. Both of each partner's hands grip (their
 * pair straddles the grip point ±24), out-and-down poles, braced lean +
 * strain bob/squash while the effort weight is up. Partners settle from
 * their staged x to the working x before the effort starts — stage them
 * at the working spots and the settle is a no-op. Wrappers:
 * pushTogether / pullTogether fix `mode`.
 */
export function pushPullTogether(opts: PushPullOpts): PushPullPair {
  const A = resolvePlace(opts.a), B = resolvePlace(opts.b);
  const mode = opts.mode;
  const duration = needDuration(opts.duration ?? 5, mode === 'push' ? 'pushTogether' : 'pullTogether');
  const dir = opts.dir ?? 1;
  const travel = opts.travel ?? 260;
  const effortStart = opts.effortStart ?? 0.7;
  const effortEnd = opts.effortEnd ?? duration - 0.9;
  const gripHeight = opts.gripHeight ?? 470;
  const gripSpread = opts.gripSpread ?? 150;
  const crateHalf = opts.crateHalf ?? 48;
  const standoff = opts.standoff ?? 118;
  const leanDeg = opts.leanDeg ?? (mode === 'push' ? 9 : 8);
  const groundRef = (A.ground + B.ground) / 2;
  const midX0 = (A.x + B.x) / 2;
  // push: partners trail the object; pull: partners lead it
  const sideSignMode = mode === 'push' ? -1 : 1;
  const objX0 = opts.objectX ?? midX0 - sideSignMode * dir * (standoff + crateHalf);
  const objX = (t: number) => objX0 + dir * travel * win(t, effortStart, effortEnd);
  const objectAt = (t: number): Vec => ({ x: objX(t), y: groundRef - gripHeight });
  /** the working face: the side of the object the partners grip — the
   *  −dir face when pushing (they trail it), the +dir face when pulling */
  const faceOff = sideSignMode * dir * crateHalf;

  const aIsLeft = A.x <= B.x;
  const gripOff = (isA: boolean) => ((isA === aIsLeft ? -1 : 1) * gripSpread) / 2;
  const gripPoint = (isA: boolean) => (t: number): Vec => ({ x: objX(t) + faceOff + gripOff(isA), y: groundRef - gripHeight });
  const workX = (isA: boolean) => (t: number) => gripPoint(isA)(t).x + sideSignMode * dir * standoff;
  const settleU = (t: number) => win(t, 0.05, effortStart);
  const posOf = (P: ResolvedPlace, isA: boolean) => (t: number): Vec => ({
    x: lerp(P.x, workX(isA)(t), settleU(t)),
    y: P.ground,
  });
  const posA = posOf(A, true), posB = posOf(B, false);
  /** effort weight: ramps in just before the push, out just after */
  const effortW = (t: number) =>
    win(t, effortStart - 0.3, effortStart + 0.2) * (1 - win(t, effortEnd - 0.2, effortEnd + 0.3));

  const makeFn = (P: ResolvedPlace, isA: boolean): ClipFn => {
    return (t0, params) => {
      const t = lt(t0, params);
      const pNow: ResolvedPlace = { ...P, x: (isA ? posA : posB)(t).x };
      const w = effortW(t);
      const bob = Math.sin(t * 2.4) * 2.5 * w;
      const byNow = P.by + bob;
      // brace lean: push tips toward the travel direction (into the
      // object); pull tips away from it (hanging off the load)
      const leanA = authoredLean(pNow, (mode === 'push' ? dir : -dir) * leanDeg * (0.25 + 0.75 * w));
      const grip = gripPoint(isA)(t);
      const state: Partial<ToonState> = { lean: leanA, legs: 'stand' };
      if (bob) state.bob = bob;
      if (w > 0) state.squash = -0.02 * w;
      for (const side of ['L', 'R'] as const) {
        const sSign = sideSign(side);
        const target: Vec = { x: grip.x + sSign * facingOf(pNow) * 24 * pNow.scale, y: grip.y };
        const solved = solveHand(pNow, side, target, { pole: { x: sSign, y: 0.35 }, byNow, leanDeg: leanA });
        Object.assign(state, solved.state);
      }
      const gaze = gazeAt(pNow, grip, { byNow, leanDeg: leanA });
      return mergePartials(state, gaze);
    };
  };

  return {
    ...basePair(duration, 0, Math.min(Math.abs(B.x - A.x), gripSpread), posA, posB, [
      { t: 0, cue: 'grip' },
      { t: effortStart, cue: 'heave' },
    ]),
    a: makeFn(A, true),
    b: makeFn(B, false),
    objectAt,
    gripPointAt: (who, t) => gripPoint(who === 'a')(t),
  };
}

/** pushTogether(opts) — pushPullTogether with mode 'push' */
export function pushTogether(opts: Omit<PushPullOpts, 'mode'>): PushPullPair {
  return pushPullTogether({ ...opts, mode: 'push' });
}

/** pullTogether(opts) — pushPullTogether with mode 'pull' */
export function pullTogether(opts: Omit<PushPullOpts, 'mode'>): PushPullPair {
  return pushPullTogether({ ...opts, mode: 'pull' });
}

// ---------------------------------------------------------------------------
// carryTogether — two carriers, one long object, locomotion phase input
// ---------------------------------------------------------------------------

export interface CarryOpts extends PairOpts {
  /** how far BELOW the carrier's shoulder the grip hangs, local units
   *  (× scale); default 185 — shoulder-anchored so the hand hangs at
   *  the same arm's length from the shoulder whatever the carrier's
   *  proportions (a ground-anchored height lands AT a kid-proportioned
   *  partner's shoulder, an impossible fold) */
  hangDrop?: number;
  /** grip distance from the carrier's centre toward the partner, local
   *  units (× scale); default 46 — each carrier holds their own end of
   *  an object spanning the gap between them */
  gripInset?: number;
  /** gait speed for the derived phase (when params.phase is absent),
   *  m/s; default 1.0 */
  speed?: number;
  /** stride for the derived phase, metres (motion.walkPhase guidance:
   *  0.35 × height); default 0.62 */
  stride?: number;
  /** outer-arm swing ±degrees (locomotion walkNormal armAmp); default 10 */
  armSwing?: number;
  /** walkBob amplitude, stage px; default 6 */
  bobAmp?: number;
}

export interface CarryPair extends InteractionPair {
  /** A's achieved grip hand (pair frame) — the object's A end */
  gripA: (t: number, params?: Record<string, number>) => Vec;
  /** B's achieved grip hand (pair frame) — the object's B end */
  gripB: (t: number, params?: Record<string, number>) => Vec;
  /** the object posed by its two ends: centre + tilt (degrees, pair frame) */
  objectAt: (t: number, params?: Record<string, number>) => { centre: Vec; angleDeg: number };
  /** the gait phase in force at t (params.phase wins, else distance-derived) */
  phaseAt: (t: number, params?: Record<string, number>) => number;
}

/**
 * carryTogether(opts) — side-by-side carriers hold a long object between
 * them, each with the toward-partner hand under their end of it. The
 * gait is LOCOMOTION-COMPATIBLE: pass params.phase (from
 * walkPhase(distance, stride), the house distance law) and both carriers
 * step, bob (walkBob) and swing their outer arms (counter-phase to the
 * same-side leg, locomotion.ts's convention) off that one phase; without
 * it, phase derives from speed × t. Placements are static — the shot
 * advances both toons (and the object, posed from gripA/gripB) by the
 * same distance the phase was derived from.
 */
export function carryTogether(opts: CarryOpts): CarryPair {
  const A = resolvePlace(opts.a), B = resolvePlace(opts.b);
  const duration = needDuration(opts.duration ?? 4, 'carryTogether');
  const hangDrop = opts.hangDrop ?? 185;
  const gripInset = opts.gripInset ?? 46;
  const speed = opts.speed ?? 1.0;
  const stride = opts.stride ?? 0.62;
  const armSwing = opts.armSwing ?? 10;
  const bobAmp = opts.bobAmp ?? 6;
  const gap0 = Math.abs(B.x - A.x);

  const phaseAt = (t: number, params?: Record<string, number>) =>
    params?.phase ?? walkPhase(speed * lt(t, params), stride);

  // the grip hangs hangDrop below the carrier's own shoulder — the
  // shoulder (via byNow) already rides the walk bob, so the object's
  // end bobs with the carrier by construction
  const gripTarget = (P: ResolvedPlace, O: ResolvedPlace, byNow: number): Vec => ({
    x: P.x + (O.x >= P.x ? 1 : -1) * gripInset * P.scale,
    y: shoulderPair(P, sideToward(P, O.x), byNow).y + hangDrop * P.scale,
  });

  const makeFn = (P: ResolvedPlace, O: ResolvedPlace): ClipFn => {
    const inner = sideToward(P, O.x);
    const outer: 'L' | 'R' = inner === 'L' ? 'R' : 'L';
    return (t0, params) => {
      const t = lt(t0, params);
      const phase = phaseAt(t0, params);
      const bob = walkBob(phase, bobAmp);
      const byNow = P.by + bob;
      const solved = solveHand(P, inner, gripTarget(P, O, byNow), {
        pole: { x: sideSign(inner), y: 0.35 },
        byNow,
      });
      // outer arm: pendulum swing counter-phase to the same-side leg
      // (drawToon swings side s's leg with sin(phase + (s>0 ? π : 0));
      // the arm opposes it), around the rest pair — locomotion.ts's form
      const swing = Math.sin(phase + (sideSign(outer) > 0 ? 0 : Math.PI)) * armSwing;
      const outerState: Partial<ToonState> = outer === 'L'
        ? { armL: [REST_ARM[0] + swing, REST_ARM[1]] }
        : { armR: [REST_ARM[0] + swing, REST_ARM[1]] };
      return mergePartials(solved.state, outerState, { legs: 'walk', phase, bob, lean: 2 });
    };
  };

  const gripOf = (P: ResolvedPlace, O: ResolvedPlace) => (t0: number, params?: Record<string, number>): Vec => {
    const phase = phaseAt(t0, params);
    const bob = walkBob(phase, bobAmp);
    const byNow = P.by + bob;
    return solveHand(P, sideToward(P, O.x), gripTarget(P, O, byNow), {
      pole: { x: sideSign(sideToward(P, O.x)), y: 0.35 },
      byNow,
    }).achieved;
  };
  const gripA = gripOf(A, B), gripB = gripOf(B, A);

  return {
    ...basePair(duration, 0, gap0, stillPos(A), stillPos(B), [{ t: 0, cue: 'grip' }]),
    a: makeFn(A, B),
    b: makeFn(B, A),
    gripA,
    gripB,
    objectAt: (t, params) => {
      const ga = gripA(t, params), gb = gripB(t, params);
      return {
        centre: { x: (ga.x + gb.x) / 2, y: (ga.y + gb.y) / 2 },
        angleDeg: (Math.atan2(gb.y - ga.y, gb.x - ga.x) * 180) / Math.PI,
      };
    },
    phaseAt,
  };
}

// ---------------------------------------------------------------------------
// pointTogether — both gaze (and optionally point) at one shared target
// ---------------------------------------------------------------------------

export interface PointOpts extends PairOpts {
  /** the shared target, pair frame */
  target: Vec;
  /** moving target: overrides `target` when present */
  targetAt?: (t: number) => Vec;
  /** when the arms start rising; default 0.3 */
  raiseAt?: number;
  /** raise duration; default 0.55 */
  raiseSecs?: number;
  /** lower the arms over this many seconds at the end; default 0.6
   *  (0 = hold the point to the end) */
  releaseSecs?: number;
  /** hand distance from the shoulder along the gaze ray, local units
   *  (× scale) — inside the 230 reach, arm nearly straight; default 208 */
  pointReach?: number;
  /** lean toward the target while pointing, degrees; default 2 */
  leanDeg?: number;
}

/**
 * pointTogether(opts) — the core beat is Agent 08's headLookAt: BOTH
 * partners' pupils/head/tilt track the one shared target (a static point
 * or a moving targetAt function — a bird crossing the sky). With
 * pointing on (default), each partner also raises the target-side arm
 * and holds the hand on the shoulder→target ray; the pointing side is
 * chosen ONCE at raiseAt so a moving target never flips arms mid-beat.
 */
export function pointTogether(opts: PointOpts): InteractionPair {
  const A = resolvePlace(opts.a), B = resolvePlace(opts.b);
  const duration = needDuration(opts.duration ?? 3, 'pointTogether');
  const raiseAt = opts.raiseAt ?? 0.3;
  const raiseSecs = opts.raiseSecs ?? 0.55;
  const releaseSecs = opts.releaseSecs ?? 0.6;
  const pointReach = opts.pointReach ?? 208;
  const leanDeg = opts.leanDeg ?? 2;
  const tgt = (t: number): Vec => (opts.targetAt ? opts.targetAt(t) : opts.target);
  const contactAt = raiseAt + raiseSecs;

  const makeFn = (P: ResolvedPlace): ClipFn => {
    // pointing side fixed at the raise moment (authored frame)
    const local0 = toLocalPoint(P, tgt(raiseAt));
    const side: 'L' | 'R' = local0.x >= 256 ? 'R' : 'L';
    return (t0, params) => {
      const t = lt(t0, params);
      let u = win(t, raiseAt, raiseAt + raiseSecs);
      if (releaseSecs > 0) u *= 1 - win(t, duration - releaseSecs, duration);
      const target = tgt(t);
      const shoulder = shoulderPair(P, side);
      const dx = target.x - shoulder.x, dy = target.y - shoulder.y;
      const d = Math.hypot(dx, dy) || 1;
      const handTgt: Vec = { x: shoulder.x + (dx / d) * pointReach * P.scale, y: shoulder.y + (dy / d) * pointReach * P.scale };
      const leanA = authoredLean(P, (target.x >= P.x ? 1 : -1) * leanDeg * u);
      const handTargetPt = u <= 0 ? restHandPair(P, side, P.by, leanA) : pathPt(restHandPair(P, side, P.by, leanA), handTgt, u, 16);
      const solved = solveHand(P, side, handTargetPt, { leanDeg: leanA });
      const gaze = gazeAt(P, target, { leanDeg: leanA });
      return mergePartials(solved.state, { lean: leanA }, gaze);
    };
  };

  return {
    ...basePair(duration, contactAt, Math.abs(B.x - A.x), stillPos(A), stillPos(B), [{ t: contactAt, cue: 'look' }]),
    a: makeFn(A),
    b: makeFn(B),
  };
}

// ---------------------------------------------------------------------------
// console — A's hand rests on B's shoulder; B lifts, slowly
// ---------------------------------------------------------------------------

export interface ConsoleOpts extends PairOpts {
  /** when the hand lands on the shoulder; default 1.3 */
  contactAt?: number;
  /** reach duration into the contact; default 0.9 */
  reachSecs?: number;
  /** gentle pat amplitude, pair units (0 = a still hand); default 5 */
  patAmp?: number;
  /** pat rate, Hz; default 1.5 */
  patHz?: number;
  /** A's lean toward B at contact, degrees; default 5 */
  leanDeg?: number;
  /** B's mood while consoled; default 'sad' */
  moodB?: Mood;
  /** B's mood after the lift lands; default = moodB (no change) */
  moodBEnd?: Mood;
  /** B's gaze begins lifting this long after contact; default 0.9 */
  liftAt?: number;
  /** A takes the hand back over this many seconds at the end;
   *  default 0 (the hand stays) */
  releaseSecs?: number;
}

/**
 * console(opts) — roles are fixed by the opts order: `a` comforts `b`.
 * A's toward-B hand comes to rest ON B's near shoulder (the shoulder
 * root is the shared anchor — B's own placement defines it, so the hand
 * cannot miss), with an optional pat; A leans in and watches B's face.
 * B carries the grief: moodB, gaze down, and — after liftAt — the gaze
 * rises and (optionally) the mood steps to moodBEnd. B's arms stay at
 * rest: the consoled don't perform.
 */
export function consolePair(opts: ConsoleOpts): InteractionPair {
  const A = resolvePlace(opts.a), B = resolvePlace(opts.b);
  const duration = needDuration(opts.duration ?? 4, 'console');
  const contactAt = opts.contactAt ?? 1.3;
  const reachSecs = opts.reachSecs ?? 0.9;
  const patAmp = opts.patAmp ?? 5, patHz = opts.patHz ?? 1.5;
  const leanDeg = opts.leanDeg ?? 5;
  const moodB: Mood = opts.moodB ?? 'sad';
  const moodBEnd: Mood = opts.moodBEnd ?? moodB;
  const liftAt = opts.liftAt ?? 0.9;
  const releaseSecs = opts.releaseSecs ?? 0;

  const sideB = sideToward(B, A.x); // B's authored side facing A
  const shoulderTgt = (): Vec => {
    const s = shoulderPair(B, sideB);
    return { x: s.x, y: s.y - 4 };
  };
  const sideA = sideToward(A, B.x);
  const dirAB = B.x >= A.x ? 1 : -1;

  const aFn: ClipFn = (t0, params) => {
    const t = lt(t0, params);
    let u = win(t, contactAt - reachSecs, contactAt);
    if (releaseSecs > 0) u *= 1 - win(t, duration - releaseSecs, duration);
    const patEnv = t > contactAt
      ? Math.min(1, (t - contactAt) / 0.4) * (releaseSecs > 0 ? 1 - seg(t, duration - releaseSecs, duration) : 1)
      : 0;
    const pat = Math.sin((t - contactAt) * patHz * Math.PI * 2) * patAmp * patEnv;
    const base = shoulderTgt();
    const target = u >= 1 ? { x: base.x, y: base.y + pat } : pathPt(restHandPair(A, sideA), base, u, 14);
    const leanA = authoredLean(A, dirAB * leanDeg * u);
    // the lean pulls A's shoulder toward B, so the drawn grip is a DEEP
    // fold (~89 units from the shoulder at the default staging) whose
    // elbow sits outside the rig's advisory envelope (a2 ≈ 135 > 120 —
    // Agent 08's documented 'limits' case). Widen the elbow envelope for
    // this one solve, deliberately: the pose is a hand RESTING on a
    // shoulder, and drawToon clamps nothing.
    const solved = solveHand(A, sideA, target, { leanDeg: leanA, limits: { a2: [-160, 160] } });
    const gaze = gazeAt(A, headPair(B), { leanDeg: leanA });
    return mergePartials(solved.state, { lean: leanA }, gaze);
  };

  const bFn: ClipFn = (t0, params) => {
    const t = lt(t0, params);
    const liftU = win(t, contactAt + liftAt, contactAt + liftAt + 1.1);
    const mood = t >= contactAt + liftAt && moodBEnd !== moodB ? moodBEnd : moodB;
    const lookX = dirAB * -1 * facingOf(B) * 0.15; // pupils toward A (pair dir −dirAB from B)
    return {
      mood,
      look: [lookX, lerp(0.55, 0.22, liftU)],
      headTilt: authoredLean(B, -dirAB * 4),
      lean: authoredLean(B, -dirAB * 2 * liftU),
    };
  };

  return {
    ...basePair(duration, contactAt, Math.abs(B.x - A.x), stillPos(A), stillPos(B), [{ t: contactAt, cue: 'touch' }]),
    a: aFn,
    b: bFn,
  };
}
