// ik.ts — v6 inverse kinematics (Phase 2, Agent 08): PURE solvers, no rendering.
//
// CONTRACT — read this before building on this file.
// Agents 19 (interactions) and 20 (prop physics) build on this API; its
// stability matters more than its size. Semantics below are frozen at the
// Phase 2 gate; changing them needs a phase-gate note in findings6
// (integrator + Agent 01 arbitration), exactly like the clips.ts contract.
//
// SEAM S2 (ADR-4, p0-01 §3): IK is a PRE-SOLVER. It computes angles and
// points; it never draws, never touches a Toon, never imports the renderer.
// Its outputs write the state fields v5 already consumes — handTarget
// returns a Partial<ToonState> fragment a shot spreads into its ONE set()
// call (S1), so a character using IK renders through the untouched v5 path.
//
// THE GEOMETRY IS drawToon's, VERBATIM. The arm painter (toon.ts arm()):
//   root = (bx + side*66, top + 46)                 — the shoulder
//   elbow = root + lenA * (side*sin(a1), cos(a1))   — a1 = shoulder degrees
//   hand  = elbow + lenB * (side*sin(a1+a2), cos(a1+a2))
// with lenA = 118 (upperArm), lenB = 112 (foreArm), angles in DEGREES,
// 0 = hanging straight down, + = rotating toward the chain's own side
// (for the right arm, + swings the hand toward screen-right; elbow a2 is
// RELATIVE — the forearm's absolute angle is a1 + a2). y grows DOWNWARD
// (stage/canvas space). fkChain below is this formula and nothing else;
// the solvers invert it. If drawToon's arm() ever changes, this file must
// change in the same commit or the solvers are lying.
//
// NAMING (one ambiguity, killed here): drawToon's arm() has LOCAL variables
// named a1/a2 that are the ABSOLUTE segment angles in radians. This module's
// a1/a2 are the STATE values — a1 is the shoulder angle (armL/armR element
// [0]) and a2 is the RELATIVE elbow angle (element [1]), so a solved pair
// drops straight into set():  toon.set({ armR: [sol.a1, sol.a2] }).
// The forearm's absolute angle is a1 + a2. Round-trip tests pin this.
//
// THE POLE CONVENTION (diagram in words). A two-bone chain reaching for a
// target has exactly two mirror solutions: the middle joint sits on one
// side of the root→target line or the other. Picture the right arm
// reaching down-and-out for a cup: one solution keeps the elbow LOW,
// tucked under the shoulder→hand line, forearm rising to the cup — the
// natural arm. The mirror puts the elbow HIGH, cocked above the line like
// a chicken wing. `poleDir` chooses: it is a stage-space direction, and
// the solver picks the solution whose middle joint lies furthest ALONG
// poleDir from the root. The default pole (0, +1) is straight DOWN in
// stage space (elbow hangs). Pass poleDir {x: 0, y: -1} for elbow-up
// reaches (holding something overhead, a shrug). Only the direction of
// poleDir matters, never its length; (0, 0) means the default. Exact ties
// (target straight along the pole axis) break toward a2 >= 0 — the
// elbow sign shipped v5 content uses at rest ([8, 6], toon.ts:192) and
// the branch that holds props in front of the body. One exception that
// proves the rule: for a target very CLOSE under the root, the lowest
// elbow can be the across-the-body branch — two-hand work (holding
// hands, carrying together) passes an out-and-down pole {x: side,
// y: 0.35} so the elbow stays on its own side (see tests6/08 example).
//
// LIMITS ARE ADVISORY (rig.ts header + gate D-B2): drawToon clamps
// NOTHING; the envelopes in DEFAULT_RIG are the envelope of angles shipped
// v5 content produces, recorded so solvers tighten from evidence. The raw
// solver (twoBoneIK) applies limits only when given them; the state-facing
// helpers (handTarget, footTarget) take them from the rig's joints by
// default. Clamping order is part of the contract: reach-clamp first,
// solve, then clamp a1 and RE-AIM the forearm at the target from the
// clamped elbow, then clamp a2 and accept the miss — `error` always
// reports the final miss distance honestly (Rule 8).
//
// DETERMINISM (Hard Law 3): every solver is closed-form (atan2 + law of
// cosines). No iteration, no accumulation, no state — solving the same
// target twice, in any order, bit-matches (unit-proven in tests6/08).

import { DEFAULT_RIG } from './rig';
import type { RigDef } from './rig';
import type { ToonState } from './toon';

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;
const EPS = 1e-9;

/** a point/direction in drawToon stage units (512×1024 stage, y down) */
export interface Vec { x: number; y: number }

/** advisory angle envelopes for a chain, degrees: [min, max] per joint */
export interface IkLimits { a1?: readonly [number, number]; a2?: readonly [number, number] }

export interface TwoBoneResult {
  /** shoulder (arm) / hip (leg) angle, degrees — state pair element [0] */
  a1: number;
  /** RELATIVE elbow (arm) / knee (leg) angle, degrees — element [1].
   *  The second segment's absolute angle is a1 + a2. */
  a2: number;
  /** the solved middle joint (elbow / knee), achieved — after any clamping */
  elbow: Vec;
  /** the solved end point (hand / ankle), achieved — after any clamping.
   *  Compare with the target: `error` is the distance between them. */
  hand: Vec;
  /** true when the achieved end point is within 0.5 stage units of the
   *  target (the wave's round-trip tolerance) */
  reached: boolean;
  /** |hand − target| in stage units, always reported */
  error: number;
  /** what, if anything, kept the chain from the exact solution:
   *  'far' (target beyond lenA+lenB — chain fully extended toward it),
   *  'near' (target inside |lenA−lenB| — chain folded to its closest
   *  approach), 'limits' (an advisory envelope clamped a joint),
   *  'none'. Reach clamps outrank 'limits' when both bite. */
  clamped: 'none' | 'far' | 'near' | 'limits';
}

/** options for the raw solver and its leg flavour */
export interface IkOpts {
  /** which side of the body the chain belongs to: +1 = screen-right chain
   *  (armR / right leg), −1 = screen-left. Matches drawToon's `side`. */
  side?: 1 | -1;
  /** advisory envelopes; absent = pure math, no clamping */
  limits?: IkLimits;
}

const clampN = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** normalise degrees to [−180, 180) */
const normDeg = (v: number) => ((v + 180) % 360 + 360) % 360 - 180;
/** direction of a chain segment at absolute angle `deg`, drawToon's formula */
const segDir = (deg: number, side: number): Vec => ({ x: side * Math.sin(deg * D2R), y: Math.cos(deg * D2R) });

/**
 * fkChain(root, lenA, lenB, a1, a2, side) — forward kinematics, drawToon
 * arm()'s exact math: returns the middle joint (`elbow`) and end point
 * (`hand`) for a state pair. Legs share the formula (hip→knee→ankle);
 * only the roots and lengths differ. This is the ground truth every
 * solver here inverts, and the function the round-trip tests pin.
 */
export function fkChain(root: Vec, lenA: number, lenB: number, a1: number, a2: number, side: 1 | -1): { elbow: Vec; hand: Vec } {
  const dA = segDir(a1, side);
  const elbow = { x: root.x + dA.x * lenA, y: root.y + dA.y * lenA };
  const dB = segDir(a1 + a2, side);
  const hand = { x: elbow.x + dB.x * lenB, y: elbow.y + dB.y * lenB };
  return { elbow, hand };
}

/** fkArm(root, lenA, lenB, pair, side) — fkChain taking the [a1, a2] state
 *  pair as stored in ToonState (armL/armR), for set()-shaped call sites. */
export function fkArm(root: Vec, lenA: number, lenB: number, pair: readonly [number, number], side: 1 | -1): { elbow: Vec; hand: Vec } {
  return fkChain(root, lenA, lenB, pair[0], pair[1], side);
}

/**
 * twoBoneIK(root, lenA, lenB, target, poleDir?, opts?) — the raw solver.
 * Closed-form: direction to target → law-of-cosines shoulder offset α →
 * two mirror branches → pole picks one → optional advisory-limit clamps.
 * Throws RangeError on non-positive segment lengths (a programmer error,
 * reported loudly rather than solved around — Rule 8).
 */
export function twoBoneIK(root: Vec, lenA: number, lenB: number, target: Vec, poleDir?: Vec, opts: IkOpts = {}): TwoBoneResult {
  if (!(lenA > 0) || !(lenB > 0)) throw new RangeError(`twoBoneIK: segment lengths must be > 0 (got ${lenA}, ${lenB})`);
  const side = opts.side ?? 1;
  const pole = poleDir && (poleDir.x !== 0 || poleDir.y !== 0) ? poleDir : { x: 0, y: 1 };

  // ---- reach clamp: work on the closest reachable point T' of the target
  let clamped: TwoBoneResult['clamped'] = 'none';
  const dx = target.x - root.x, dy = target.y - root.y;
  const d = Math.hypot(dx, dy);
  const maxReach = lenA + lenB, minReach = Math.abs(lenA - lenB);
  let tx = target.x, ty = target.y, dd = d;
  if (d > maxReach) {
    clamped = 'far';
    tx = root.x + (dx / d) * maxReach; ty = root.y + (dy / d) * maxReach; dd = maxReach;
  } else if (d < minReach) {
    clamped = 'near';
    const ux = d > EPS ? dx / d : 0, uy = d > EPS ? dy / d : 1; // degenerate: fold downward
    tx = root.x + ux * minReach; ty = root.y + uy * minReach; dd = minReach;
  }

  let a1: number, a2: number;
  if (dd < EPS) {
    // only reachable state: lenA == lenB and target == root — full fold.
    a1 = 0; a2 = 180;
  } else {
    // direction to T' in the chain convention: sin(θ) = side*dx/d, cos(θ) = dy/d
    const theta = Math.atan2(side * (tx - root.x), ty - root.y) * R2D;
    const cosA = clampN((lenA * lenA + dd * dd - lenB * lenB) / (2 * lenA * dd), -1, 1);
    const alpha = Math.acos(cosA) * R2D;
    // the two mirror branches; the pole scores their elbows
    const branch = (a1c: number) => {
      const e = segDir(a1c, side);
      const ex = root.x + e.x * lenA, ey = root.y + e.y * lenA;
      const a2abs = Math.atan2(side * (tx - ex), ty - ey) * R2D;
      return { a1: a1c, a2: normDeg(a2abs - a1c), ex, ey, score: (ex - root.x) * pole.x + (ey - root.y) * pole.y };
    };
    const bA = branch(theta - alpha), bB = branch(theta + alpha);
    const pick = Math.abs(bA.score - bB.score) < EPS ? (bA.a2 >= 0 ? bA : bB) : (bA.score > bB.score ? bA : bB);
    a1 = pick.a1; a2 = pick.a2;

    // ---- advisory limits: clamp a1, re-aim the forearm, clamp a2
    const lim = opts.limits;
    if (lim?.a1 && (a1 < lim.a1[0] || a1 > lim.a1[1])) {
      a1 = clampN(a1, lim.a1[0], lim.a1[1]);
      const e = segDir(a1, side);
      const ex = root.x + e.x * lenA, ey = root.y + e.y * lenA;
      a2 = normDeg(Math.atan2(side * (tx - ex), ty - ey) * R2D - a1);
      if (clamped === 'none') clamped = 'limits';
    }
    if (lim?.a2 && (a2 < lim.a2[0] || a2 > lim.a2[1])) {
      a2 = clampN(a2, lim.a2[0], lim.a2[1]);
      if (clamped === 'none') clamped = 'limits';
    }
  }

  const { elbow, hand } = fkChain(root, lenA, lenB, a1, a2, side);
  const error = Math.hypot(hand.x - target.x, hand.y - target.y);
  return { a1, a2, elbow, hand, reached: error <= 0.5, error, clamped };
}

/** joint envelope lookup on a rig: [minDeg, maxDeg] or undefined when the
 *  rig doesn't declare that joint (then the helper applies no clamp). */
function jointLimits(rig: RigDef, id: string): readonly [number, number] | undefined {
  const j = rig.joints.find((k) => k.id === id);
  return j ? [j.minDeg, j.maxDeg] : undefined;
}

const sideSign = (side: 'L' | 'R'): 1 | -1 => (side === 'L' ? -1 : 1);

/**
 * shoulderRoot(side, by) — the shoulder's stage position for a standing
 * figure: (256 ± 66, 376 + by), from drawToonLayer (sx = bx + side*66,
 * sy = top + 46 with top = 330 + by). `by` is drawToon's body-drop offset
 * (kid +190, bob, the sit formula) — pass the same `by` your pose uses,
 * or 0 for a plain standing adult.
 */
export function shoulderRoot(side: 'L' | 'R', by = 0): Vec {
  const s = sideSign(side);
  return { x: 256 + s * 66, y: 376 + by };
}

/**
 * hipRoot(side, by) — the hip's stage position: (256 ± 42, 574 + 0.98*by),
 * from leg()'s call sites (bx ± 42, hipY) with hipY = bot − 26 and
 * bot = 600 + by*0.98 — note the hip rides the 0.98-scaled body bottom,
 * NOT the linear `by` the shoulders follow.
 */
export function hipRoot(side: 'L' | 'R', by = 0): Vec {
  const s = sideSign(side);
  return { x: 256 + s * 42, y: 574 + 0.98 * by };
}

/** rotate a stage point by `deg` about a pivot, using canvas rotate()
 *  semantics — the exact transform drawToon applies for `lean` (it
 *  translates to the feet pivot (256, 1000), rotates, translates back). */
function rotateAbout(p: Vec, pivot: Vec, deg: number): Vec {
  const c = Math.cos(deg * D2R), s = Math.sin(deg * D2R);
  const x = p.x - pivot.x, y = p.y - pivot.y;
  return { x: pivot.x + x * c - y * s, y: pivot.y + x * s + y * c };
}

export interface HandTargetOpts {
  side: 'L' | 'R';
  /** where the hand should be, in stage coordinates (the un-flipped,
   *  un-leaned frame drawToon draws in — see `lean`) */
  target: Vec;
  /** rig for proportions + advisory limits; default DEFAULT_RIG */
  rig?: RigDef;
  /** elbow-side selector; default straight down (elbow hangs) */
  poleDir?: Vec;
  /** drawToon's body-drop offset for the shoulder root; default 0 */
  by?: number;
  /** if the pose leans, pass the same lean degrees: the target is
   *  un-rotated about the feet pivot (256, 1000) before solving, so it
   *  names the point in the DRAWN (leaned) frame. Default 0. */
  lean?: number;
  /** override the rig's advisory envelopes */
  limits?: IkLimits;
}

export interface HandTargetResult {
  /** spread into the character's one set() call: { armL: [a1, a2] } or
   *  { armR: [a1, a2] } for the requested side */
  state: Partial<ToonState>;
  /** the full solver result (achieved hand, reach/limit flags) */
  result: TwoBoneResult;
  /** the shoulder root the chain was solved from */
  root: Vec;
}

/**
 * handTarget(opts) — the set()-facing arm solver: aims one hand at a
 * stage-space target using the rig's proportions (upperArm/foreArm) and,
 * by default, its advisory shoulder/elbow envelopes. Two characters
 * holding hands = both aim at the same target point (Agent 19 builds the
 * interaction recipes on exactly this). flip note: drawToon mirrors the
 * whole canvas for `flip`, and state is authored in the un-flipped frame —
 * so targets are always given un-flipped, whichever side is requested.
 */
export function handTarget(o: HandTargetOpts): HandTargetResult {
  const rig = o.rig ?? DEFAULT_RIG;
  const root = shoulderRoot(o.side, o.by ?? 0);
  const target = o.lean ? rotateAbout(o.target, { x: 256, y: 1000 }, -o.lean) : o.target;
  const limits = o.limits ?? {
    a1: jointLimits(rig, o.side === 'L' ? 'shoulderL' : 'shoulderR'),
    a2: jointLimits(rig, o.side === 'L' ? 'elbowL' : 'elbowR'),
  };
  const result = twoBoneIK(root, rig.proportions.upperArm, rig.proportions.foreArm, target, o.poleDir, { side: sideSign(o.side), limits });
  const pair: [number, number] = [result.a1, result.a2];
  return { state: o.side === 'L' ? { armL: pair } : { armR: pair }, result, root };
}

/**
 * legIK(hip, target, opts?) — the leg flavour of the solver: thigh/shin
 * from the rig (210/216 on DEFAULT_RIG), same result shape (a1 = hip
 * angle, a2 = relative knee angle, `elbow` reads as the knee, `hand` as
 * the ankle). The default pole bows the knee DOWN-AND-OUTWARD in the
 * frontal plane — the 2D stand-in for a knee pointing where the step is
 * going; pass poleDir to step across the body. MATH ONLY (conflict F2):
 * v5 legs are procedural (LegPose + phase), no state field consumes leg
 * angles — this is the placement math Agents 11/15 build step planning
 * on, and footTarget wraps it for exactly that use.
 */
export function legIK(hip: Vec, target: Vec, opts: IkOpts & { rig?: RigDef; poleDir?: Vec } = {}): TwoBoneResult {
  const rig = opts.rig ?? DEFAULT_RIG;
  const side = opts.side ?? 1;
  const pole = opts.poleDir ?? { x: side * 1, y: 0.45 };
  return twoBoneIK(hip, rig.proportions.thigh, rig.proportions.shin, target, pole, { side: opts.side, limits: opts.limits });
}

export interface FootTargetOpts {
  side: 'L' | 'R';
  /** where the ANKLE should be, in stage coordinates (un-leaned frame) */
  target: Vec;
  rig?: RigDef;
  poleDir?: Vec;
  /** body-drop offset for the hip root; default 0 */
  by?: number;
  /** same lean un-rotation as handTarget, about the feet pivot */
  lean?: number;
}

export interface FootTargetResult {
  result: TwoBoneResult;
  /** the hip root the chain was solved from */
  root: Vec;
  /** the achieved knee position (result.elbow, renamed for leg readers) */
  knee: Vec;
  /** the achieved ankle position (result.hand) — on the ground line
   *  (y = 1000 for a standing figure) when the step target was */
  ankle: Vec;
}

/**
 * footTarget(opts) — step placement: solve the leg chain so the ankle
 * lands on a chosen stage point (e.g. a platform edge, the next
 * foothold). Returns ankle MATH only (F2): the drawn limb stays v5's
 * footless procedural line; consumers use the ankle/knee positions and
 * the reached/error flags to place steps the procedural legs then
 * perform. A target on y = 1000 is a planted foot; above it, a raised
 * step; beyond 426 units of hip distance it reports clamped 'far' with
 * the ankle at full extension toward the target.
 */
export function footTarget(o: FootTargetOpts): FootTargetResult {
  const root = hipRoot(o.side, o.by ?? 0);
  const target = o.lean ? rotateAbout(o.target, { x: 256, y: 1000 }, -o.lean) : o.target;
  const result = legIK(root, target, { side: sideSign(o.side), rig: o.rig, poleDir: o.poleDir });
  return { result, root, knee: result.elbow, ankle: result.hand };
}

/** the headLookAt tuning constants, exported so discovery/docs quote the
 *  real numbers (LIBRARY.md honesty rule): stage units of target offset
 *  at which each channel saturates. Eyes lead, head follows, tilt trails. */
export const HEAD_LOOK = {
  /** |look| saturates at 1 this many stage units from the head centre */
  gazeRange: 240,
  /** headTurn saturates at ±1 this far out — deliberately ~2.7x the gaze
   *  range, so the pupils do most of the looking (drawFace shifts them
   *  ±20 units inside a 138-radius head; the features follow by turn*30) */
  turnRange: 640,
  /** headTilt reaches its cap this far out */
  tiltRange: 900,
  /** headTilt cap in degrees: inside the ±25 advisory envelope (rig
   *  head joint) and near the shipped-content range (−7..+9, poses.ts) */
  tiltMax: 12,
} as const;

export interface HeadLookResult {
  /** −1..1, + = face turns toward screen-right (ToonState.headTurn) */
  headTurn: number;
  /** degrees about the neck pivot, + = head top tips toward the target's
   *  side (ToonState.headTilt) */
  headTilt: number;
  /** pupil offset [−1..1, −1..1] (ToonState.look) */
  look: [number, number];
}

/**
 * headLookAt(headPos, target, opts?) — aim the face at a stage-space
 * point: returns { headTurn, headTilt, look } ready to spread into set().
 * headPos is the head CENTRE (256, 178 + by*0.99 for a standing figure).
 * Both points live in the same stage frame (project a 3D/world target
 * onto the toon plane first — that projection is the shot's job, as with
 * cutouts()). Channels: pupils saturate first (gazeRange), the head turn
 * follows (turnRange), tilt is a slight roll toward the target's side.
 * There is NO pitch channel in this renderer: looking down at something
 * (a bird at the character's feet) is carried by look[1] alone, and this
 * helper says so rather than faking a nod. Bounded by construction:
 * |headTurn| ≤ 1, |look| ≤ 1, |headTilt| ≤ HEAD_LOOK.tiltMax (opts.maxTilt
 * may raise it, never past the ±25 advisory envelope).
 */
export function headLookAt(headPos: Vec, target: Vec, opts: { maxTilt?: number } = {}): HeadLookResult {
  const dx = target.x - headPos.x, dy = target.y - headPos.y;
  const tiltCap = clampN(opts.maxTilt ?? HEAD_LOOK.tiltMax, 0, 25);
  return {
    headTurn: clampN(dx / HEAD_LOOK.turnRange, -1, 1),
    headTilt: clampN((dx / HEAD_LOOK.tiltRange) * tiltCap, -tiltCap, tiltCap),
    look: [clampN(dx / HEAD_LOOK.gazeRange, -1, 1), clampN(dy / HEAD_LOOK.gazeRange, -1, 1)],
  };
}
