// physics.ts — v6 lightweight prop physics (Phase 3, Agent 20): PURE
// closed-form motion segments between anchored events. No rendering.
//
// CONTRACT — read this before building on this file.
// Agents 19 (interactions) and any recipe/shots seat MAY RELY ON the
// semantics below. Changing them needs a phase-gate note in findings6
// (integrator + Agent 01 arbitration), exactly like the clips.ts/ik.ts
// contracts.
//
// BOARD LAW 3 / BATCH RULE 5 — THE WHOLE POINT OF THIS MODULE:
// every function here is a pure function of (t, params). There is NO
// integration, NO previous-frame state, NO accumulation. Motion is a set
// of CLOSED-FORM SEGMENTS between anchored events (launch / apex /
// impact / bounce / rest). Bounce trains are PRECOMPUTED as data tables
// at build time (builders run once, when a shot is authored); evaluating
// at time t is a table lookup + one quadratic evaluation. Evaluating
// t=5000 then t=0 gives exactly what fresh evaluations give — proven in
// tests6/20 (determinism + shuffled order + seek-to-rest).
//
// COORDINATES — the engine's own stage plane (drawToon's plane, ik.ts):
//   x grows RIGHT, y grows DOWN, units are stage units, times in seconds.
//   A floor is a horizontal line y = floorY; "above the floor" means
//   SMALLER y. Gravity g is a POSITIVE number pulling +y (downward).
//   Velocity vy > 0 means moving down. An apex is a MINIMUM of y.
//   Points are plain { x, y } — structurally identical to the points
//   ik.ts / handTarget deal in, so grip points pass straight through.
//
// GRAVITY DEFAULT: PHYS_G = 2400 stage units/s². The toon plane is
// ~1024 units tall for a ~1.7 m character, so true Earth gravity would
// be ~5900 units/s² — objects would cross the frame in a blink. 2400
// reads as brisk-but-legible cartoon gravity for hand-height drops
// (~0.65 s from grip height to floor). Every function takes `g` —
// pass a larger g for heavy/fast, smaller for floaty. This is a LOOK
// parameter, not a physics claim.
//
// THE REACH CONTRACT (threeDims, v5): a prop held at a grip is fully
// drawn only within 200 units of the grip. Physics positions are the
// PROP ORIGIN's position; keeping the drawn prop inside its reach
// circle around that origin remains the prop function's job, exactly
// as with hold()/attach3D (toon.ts:721).
//
// EVENTS: every builder returns `events: PhysEvent[]` — the anchored
// segment boundaries (launch, apex, impact, each bounce, release,
// rest). Recipes compile events to cues (S3 seam) the same way clip
// events are compiled; this module never touches Cue[] itself.
//
// ERROR POLICY (ik.ts precedent): impossible parameters throw
// RangeError at BUILD time (g ≤ 0, restitution outside [0, 1), an
// object starting below its floor, a slide with no deceleration).
// Evaluation NEVER throws and never returns NaN for finite t: times
// before a segment clamp to its first frame, times after it clamp to
// its rest state. Velocity at an exact impact instant is the
// RIGHT-CONTINUOUS value (just after the bounce) — documented because
// impacts are discontinuities and a renderer sampling that exact frame
// should see the rebound, not the arrival.

/** A stage-plane point / vector. Structurally identical to ik.ts points. */
export interface Vec {
  x: number;
  y: number;
}

/** Position + velocity at one instant. vel is in stage units/second. */
export interface MotionSample {
  pos: Vec;
  vel: Vec;
}

export type PhysEventType = 'launch' | 'apex' | 'impact' | 'bounce' | 'release' | 'rest';

/** An anchored segment boundary. `index` is set on per-bounce events. */
export interface PhysEvent {
  type: PhysEventType;
  t: number;
  index?: number;
}

/** Default cartoon gravity, stage units/s² (see header). */
export const PHYS_G = 2400;

/** Default rest threshold: a bounce whose apex rises less than this
 *  many stage units above the floor is not performed — the prop rests. */
export const REST_APEX_EPSILON = 2;

/** Hard cap on precomputed bounces (a pathological e→1 train is data,
 *  not a hang: the builder stops tabulating and rests the prop). */
export const MAX_BOUNCES = 64;

const clampT = (t: number): number => (t < 0 ? 0 : t);

function need(cond: boolean, msg: string): void {
  if (!cond) throw new RangeError(`physics: ${msg}`);
}

function checkG(g: number): void {
  need(Number.isFinite(g) && g > 0, `gravity must be a positive finite number, got ${g}`);
}

function checkE(e: number): void {
  need(Number.isFinite(e) && e >= 0 && e < 1, `restitution must be in [0, 1), got ${e}`);
}

/**
 * The one ballistic kernel every segment is built from: position and
 * velocity of a point launched from p0 with velocity v0 under gravity
 * g, tau seconds later. Pure arithmetic — exported because recipes and
 * tests legitimately need the raw kernel (e.g. a custom arc).
 */
export function ballisticPoint(p0: Vec, v0: Vec, g: number, tau: number): MotionSample {
  return {
    pos: { x: p0.x + v0.x * tau, y: p0.y + v0.y * tau + 0.5 * g * tau * tau },
    vel: { x: v0.x, y: v0.y + g * tau },
  };
}

// ---------------------------------------------------------------------
// ballisticArc — one throw/flight from `from` to `to`, shaped by
// EITHER an apex height OR a flight time (never both).
// ---------------------------------------------------------------------

export interface BallisticArcOpts {
  /** Apex height in stage units ABOVE the launch point (from.y − apexY). */
  apex?: number;
  /** Total flight time in seconds. */
  flightTime?: number;
  g?: number;
}

export interface BallisticArc {
  kind: 'arc';
  from: Vec;
  to: Vec;
  g: number;
  /** Constant horizontal velocity. */
  vx: number;
  /** Initial vertical velocity (negative = upward). */
  vy0: number;
  /** Flight time; at() clamps to `to` after it. */
  duration: number;
  /** Time of the apex, or null when the arc never rises (vy0 ≥ 0). */
  apexT: number | null;
  apexPos: Vec;
  events: PhysEvent[];
  at(t: number): MotionSample;
}

/**
 * Build an arc from `from` to `to`. Give `apex` (height above the
 * LAUNCH point) or `flightTime`; giving both throws (ambiguous), giving
 * neither uses apex = 120. When `to` is far below `from`, the apex form
 * still works: the launch velocity is fixed by the apex, and the flight
 * time is the positive root of the landing equation.
 */
export function ballisticArc(from: Vec, to: Vec, opts: BallisticArcOpts = {}): BallisticArc {
  const g = opts.g ?? PHYS_G;
  checkG(g);
  const hasApex = opts.apex !== undefined;
  const hasTime = opts.flightTime !== undefined;
  need(!(hasApex && hasTime), 'give apex OR flightTime, not both');
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  let vx: number;
  let vy0: number;
  let duration: number;
  if (hasTime) {
    duration = opts.flightTime as number;
    need(Number.isFinite(duration) && duration > 0, `flightTime must be > 0, got ${duration}`);
    vx = dx / duration;
    vy0 = (dy - 0.5 * g * duration * duration) / duration;
  } else {
    const apex = hasApex ? (opts.apex as number) : 120;
    need(Number.isFinite(apex) && apex >= 0, `apex must be ≥ 0, got ${apex}`);
    vy0 = -Math.sqrt(2 * g * apex);
    // Positive root of ½gT² + vy0·T − dy = 0 (lands exactly on `to`).
    const disc = vy0 * vy0 + 2 * g * dy;
    need(disc >= 0, `apex ${apex} cannot reach a target ${-dy} units above the launch point — raise the apex or use flightTime`);
    duration = (-vy0 + Math.sqrt(disc)) / g;
    vx = duration > 0 ? dx / duration : 0;
  }
  const apexT = vy0 < 0 ? -vy0 / g : null;
  const apexPos = apexT === null ? { ...from } : ballisticPoint(from, { x: vx, y: vy0 }, g, apexT).pos;
  const events: PhysEvent[] = [{ type: 'launch', t: 0 }];
  if (apexT !== null) events.push({ type: 'apex', t: apexT });
  events.push({ type: 'impact', t: duration });
  const arc: BallisticArc = {
    kind: 'arc', from: { ...from }, to: { ...to }, g, vx, vy0, duration, apexT, apexPos, events,
    at(t: number): MotionSample {
      const tau = Math.min(clampT(t), duration);
      if (tau >= duration) return { pos: { ...to }, vel: { x: vx, y: vy0 + g * duration } };
      return ballisticPoint(from, { x: vx, y: vy0 }, g, tau);
    },
  };
  return arc;
}

// ---------------------------------------------------------------------
// bounceSeq — the bounce TRAIN after an impact, fully precomputed.
// ---------------------------------------------------------------------

export interface BounceDef {
  index: number;
  /** Train-local time this bounce leaves the floor. */
  tStart: number;
  tApex: number;
  /** Train-local time this bounce returns to the floor. */
  tEnd: number;
  /** Upward speed at tStart (= e^(index+1) · vImpact). */
  rebound: number;
  /** Height of this bounce's apex above the floor, stage units. */
  apexHeight: number;
}

export interface BounceSeqOpts {
  /** Downward speed at the FIRST impact (> 0). */
  vImpact: number;
  /** Restitution, [0, 1). Rebound speed = e × impact speed, per bounce. */
  e: number;
  floorY: number;
  g?: number;
  /** Constant horizontal velocity during the train (default 0). */
  vx?: number;
  /** Horizontal position at the first impact (default 0). */
  x0?: number;
  /** Apex height below which bouncing stops (default REST_APEX_EPSILON). */
  epsilon?: number;
  maxBounces?: number;
}

export interface BounceTrain {
  kind: 'bounceTrain';
  floorY: number;
  g: number;
  e: number;
  vImpact: number;
  vx: number;
  x0: number;
  /** The whole train, as data. Empty when e = 0 or vImpact is tiny. */
  bounces: BounceDef[];
  /** Train-local time from which the prop is at rest on the floor. */
  restT: number;
  restPos: Vec;
  /** impact (t=0), one 'bounce' event per bounce start, rest. */
  events: PhysEvent[];
  at(t: number): MotionSample & { phase: 'bounce' | 'rest'; index: number };
}

/**
 * Precompute the bounce train that follows an impact at speed
 * `vImpact` on floor `floorY`. Bounce k rebounds at e^(k+1)·vImpact,
 * rises rebound²/(2g), and lasts 2·rebound/g. The train TERMINATES at
 * the first bounce whose apex would be < epsilon (that bounce is not
 * tabulated) or at maxBounces — so `bounces`, `restT` and `restPos`
 * are exact data, and at() never iterates a simulation: it binary-
 * searches the table and evaluates ONE quadratic.
 * Horizontal motion is frictionless during the train (vx constant);
 * at rest the prop stays at restPos. Ground friction after the train
 * is slideFriction's job — compose them if a shot needs both.
 */
export function bounceSeq(opts: BounceSeqOpts): BounceTrain {
  const g = opts.g ?? PHYS_G;
  checkG(g);
  checkE(opts.e);
  need(Number.isFinite(opts.vImpact) && opts.vImpact > 0, `vImpact must be > 0, got ${opts.vImpact}`);
  const epsilon = opts.epsilon ?? REST_APEX_EPSILON;
  need(epsilon > 0, `epsilon must be > 0, got ${epsilon}`);
  const maxBounces = opts.maxBounces ?? MAX_BOUNCES;
  const vx = opts.vx ?? 0;
  const x0 = opts.x0 ?? 0;
  const floorY = opts.floorY;
  const bounces: BounceDef[] = [];
  let tCursor = 0;
  let rebound = opts.e * opts.vImpact;
  while (bounces.length < maxBounces && rebound > 0) {
    const apexHeight = (rebound * rebound) / (2 * g);
    if (apexHeight < epsilon) break;
    const half = rebound / g;
    bounces.push({
      index: bounces.length,
      tStart: tCursor,
      tApex: tCursor + half,
      tEnd: tCursor + 2 * half,
      rebound,
      apexHeight,
    });
    tCursor += 2 * half;
    rebound *= opts.e;
  }
  const restT = tCursor;
  const restPos: Vec = { x: x0 + vx * restT, y: floorY };
  const events: PhysEvent[] = [{ type: 'impact', t: 0 }];
  for (const b of bounces) events.push({ type: 'bounce', t: b.tStart, index: b.index });
  events.push({ type: 'rest', t: restT });
  const train: BounceTrain = {
    kind: 'bounceTrain', floorY, g, e: opts.e, vImpact: opts.vImpact, vx, x0, bounces, restT, restPos, events,
    at(t: number): MotionSample & { phase: 'bounce' | 'rest'; index: number } {
      const tau = clampT(t);
      if (tau >= restT || bounces.length === 0) {
        return { pos: { ...restPos }, vel: { x: 0, y: 0 }, phase: 'rest', index: -1 };
      }
      // Binary search: last bounce with tStart <= tau.
      let lo = 0;
      let hi = bounces.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (bounces[mid].tStart <= tau) lo = mid; else hi = mid - 1;
      }
      const b = bounces[lo];
      const local = tau - b.tStart;
      return {
        pos: { x: x0 + vx * tau, y: floorY - (b.rebound * local - 0.5 * g * local * local) },
        vel: { x: vx, y: -b.rebound + g * local },
        phase: 'bounce',
        index: b.index,
      };
    },
  };
  return train;
}

// ---------------------------------------------------------------------
// dropAndSettle — ballistic fall + bounce train + rest, composed.
// ---------------------------------------------------------------------

export interface DropSettleOpts {
  /** Initial velocity at `from` (default: dropped from rest). */
  vel0?: Vec;
  floorY: number;
  e: number;
  g?: number;
  epsilon?: number;
  maxBounces?: number;
}

export interface DropSettle {
  kind: 'settle';
  from: Vec;
  vel0: Vec;
  floorY: number;
  g: number;
  e: number;
  /** Time of the first floor impact. */
  fallT: number;
  impactPos: Vec;
  /** Downward speed at the first impact. */
  vImpact: number;
  /** The bounce train (its times are LOCAL to the impact; add fallT). */
  train: BounceTrain;
  /** Absolute time from which the prop rests. */
  restT: number;
  restPos: Vec;
  events: PhysEvent[];
  at(t: number): MotionSample & { phase: 'fall' | 'bounce' | 'rest'; index: number };
}

/**
 * Drop (or throw) a prop from `from` with initial velocity `vel0`:
 * closed-form fall to the floor, then the precomputed bounce train,
 * then rest. `from.y` must be ≤ floorY (on or above the floor — y is
 * down). A prop starting ON the floor with upward velocity arcs and
 * lands normally; one starting on the floor at rest rests immediately.
 */
export function dropAndSettle(from: Vec, opts: DropSettleOpts): DropSettle {
  const g = opts.g ?? PHYS_G;
  checkG(g);
  checkE(opts.e);
  need(from.y <= opts.floorY, `from.y (${from.y}) is below floorY (${opts.floorY}) — y grows downward`);
  const vel0: Vec = opts.vel0 ? { ...opts.vel0 } : { x: 0, y: 0 };
  const drop = opts.floorY - from.y;
  // Positive root of ½gτ² + vy0·τ − drop = 0.
  const fallT = drop === 0 && vel0.y >= 0
    ? 0
    : (-vel0.y + Math.sqrt(vel0.y * vel0.y + 2 * g * drop)) / g;
  const impact = ballisticPoint(from, vel0, g, fallT);
  const vImpact = Math.max(0, impact.vel.y);
  const train = vImpact > 0
    ? bounceSeq({ vImpact, e: opts.e, floorY: opts.floorY, g, vx: vel0.x, x0: impact.pos.x, epsilon: opts.epsilon, maxBounces: opts.maxBounces })
    : bounceSeq({ vImpact: 1e-9, e: 0, floorY: opts.floorY, g, vx: 0, x0: impact.pos.x });
  const restT = fallT + train.restT;
  const restPos: Vec = { ...train.restPos };
  const events: PhysEvent[] = [{ type: 'launch', t: 0 }];
  if (fallT > 0) events.push({ type: 'impact', t: fallT });
  for (const b of train.bounces) events.push({ type: 'bounce', t: fallT + b.tStart, index: b.index });
  events.push({ type: 'rest', t: restT });
  const settle: DropSettle = {
    kind: 'settle', from: { ...from }, vel0, floorY: opts.floorY, g, e: opts.e, fallT,
    impactPos: impact.pos, vImpact, train, restT, restPos, events,
    at(t: number): MotionSample & { phase: 'fall' | 'bounce' | 'rest'; index: number } {
      const tau = clampT(t);
      if (tau < fallT) {
        const s = ballisticPoint(from, vel0, g, tau);
        return { ...s, phase: 'fall', index: -1 };
      }
      const s = train.at(tau - fallT);
      return { pos: s.pos, vel: s.vel, phase: s.phase === 'rest' ? 'rest' : 'bounce', index: s.index };
    },
  };
  return settle;
}

// ---------------------------------------------------------------------
// rollCircle — a circle rolling on the floor with friction decel.
// ---------------------------------------------------------------------

export interface RollOpts {
  /** Centre x at t = 0. */
  x0: number;
  floorY: number;
  radius: number;
  /** Initial horizontal velocity (sign = direction). */
  v0: number;
  /** Friction deceleration, stage units/s² (default 240; 0 = rolls forever). */
  decel?: number;
}

export interface RollSample extends MotionSample {
  /** Accumulated rotation, radians (sign follows travel direction). */
  angle: number;
  angleDeg: number;
}

export interface Roll {
  kind: 'roll';
  floorY: number;
  radius: number;
  v0: number;
  decel: number;
  /** Time the roll stops (Infinity when decel = 0). */
  stopT: number;
  /** Total distance travelled before stopping (Infinity when decel = 0). */
  distance: number;
  events: PhysEvent[];
  at(t: number): RollSample;
}

/**
 * A circle of `radius` rolling on floor `floorY` (centre rides at
 * floorY − radius). Rotation is the no-slip law θ = distance / radius,
 * accumulated as a closed form of t — never integrated. With decel > 0
 * the roll stops at stopT and stays stopped; the rotation freezes at
 * distance / radius.
 */
export function rollCircle(opts: RollOpts): Roll {
  need(Number.isFinite(opts.radius) && opts.radius > 0, `radius must be > 0, got ${opts.radius}`);
  const decel = opts.decel ?? 240;
  need(Number.isFinite(decel) && decel >= 0, `decel must be ≥ 0, got ${decel}`);
  const v0 = opts.v0;
  const dir = Math.sign(v0);
  const speed = Math.abs(v0);
  const stopT = decel > 0 ? speed / decel : Infinity;
  const distance = decel > 0 ? (speed * speed) / (2 * decel) : Infinity;
  const cy = opts.floorY - opts.radius;
  const events: PhysEvent[] = [{ type: 'launch', t: 0 }];
  if (Number.isFinite(stopT)) events.push({ type: 'rest', t: stopT });
  const distAt = (tau: number): number => {
    const tc = Math.min(tau, stopT);
    return dir * (speed * tc - 0.5 * decel * tc * tc);
  };
  const roll: Roll = {
    kind: 'roll', floorY: opts.floorY, radius: opts.radius, v0, decel, stopT, distance, events,
    at(t: number): RollSample {
      const tau = clampT(t);
      const d = distAt(tau);
      const moving = tau < stopT;
      const v = moving ? dir * (speed - decel * tau) : 0;
      const angle = d / opts.radius;
      return {
        pos: { x: opts.x0 + d, y: cy },
        vel: { x: v, y: 0 },
        angle,
        angleDeg: (angle * 180) / Math.PI,
      };
    },
  };
  return roll;
}

// ---------------------------------------------------------------------
// slideFriction — a prop sliding on the floor, decelerating to a stop.
// ---------------------------------------------------------------------

export interface SlideOpts {
  /** Signed initial horizontal velocity. */
  v0: number;
  /** Friction deceleration, stage units/s² — required > 0 unless v0 = 0. */
  decel: number;
}

export interface Slide {
  kind: 'slide';
  from: Vec;
  v0: number;
  decel: number;
  stopT: number;
  stopPos: Vec;
  /** Signed distance travelled (sign follows v0). */
  distance: number;
  events: PhysEvent[];
  at(t: number): MotionSample;
}

/**
 * Slide from `from` (whose y IS the floor contact line) with initial
 * horizontal velocity v0 against friction decel. Distance to stop is
 * the closed form v0²/(2·decel); after stopT the prop rests at
 * stopPos. Vertical position never changes — for a sliding prop that
 * also gets knocked upward, compose ballisticArc → slideFriction.
 */
export function slideFriction(from: Vec, opts: SlideOpts): Slide {
  const v0 = opts.v0;
  const decel = opts.decel;
  need(Number.isFinite(decel) && decel >= 0, `decel must be ≥ 0, got ${decel}`);
  need(decel > 0 || v0 === 0, 'a slide with v0 ≠ 0 needs decel > 0 (it would never stop)');
  const dir = Math.sign(v0);
  const speed = Math.abs(v0);
  const stopT = decel > 0 ? speed / decel : 0;
  const distance = decel > 0 ? dir * ((speed * speed) / (2 * decel)) : 0;
  const stopPos: Vec = { x: from.x + distance, y: from.y };
  const events: PhysEvent[] = [{ type: 'launch', t: 0 }];
  if (stopT > 0) events.push({ type: 'rest', t: stopT });
  const slide: Slide = {
    kind: 'slide', from: { ...from }, v0, decel, stopT, stopPos, distance, events,
    at(t: number): MotionSample {
      const tau = clampT(t);
      if (tau >= stopT) return { pos: { ...stopPos }, vel: { x: 0, y: 0 } };
      const d = dir * (speed * tau - 0.5 * decel * tau * tau);
      return { pos: { x: from.x + d, y: from.y }, vel: { x: dir * (speed - decel * tau), y: 0 } };
    },
  };
  return slide;
}

// ---------------------------------------------------------------------
// pendulum — analytic damped swing (exact small-angle solution).
// ---------------------------------------------------------------------

export interface PendulumOpts {
  anchor: Vec;
  length: number;
  /** Initial angle from straight-down, RADIANS (+ = toward +x). */
  theta0: number;
  /** Initial angular velocity, rad/s (default 0 — released from rest). */
  omega0?: number;
  /** Exponential damping rate λ ≥ 0, 1/s (default 0 — swings forever). */
  damping?: number;
  g?: number;
}

export interface PendulumSample {
  angle: number;
  /** Angular velocity dθ/dt, rad/s. */
  omega: number;
  bob: Vec;
  /** The bob's linear velocity. */
  vel: Vec;
}

export interface Pendulum {
  kind: 'pendulum';
  anchor: Vec;
  length: number;
  g: number;
  damping: number;
  theta0: number;
  omega0: number;
  regime: 'under' | 'critical' | 'over';
  /** Undamped natural frequency √(g/L), rad/s. */
  omegaN: number;
  events: PhysEvent[];
  at(t: number): PendulumSample;
}

/**
 * A pendulum as the EXACT analytic solution of the linearised
 * (small-angle) equation θ″ + 2λθ′ + (g/L)θ = 0 — all three regimes
 * (under / critical / over-damped) in closed form, so it is seek-safe
 * at any t with no integration. Honest limit: the linearisation is
 * accurate for |θ| ≲ 0.4 rad (~23°); beyond that the real period
 * lengthens and this formula does not. For big theatrical swings use
 * a clips.ts keyframe track instead — this module will not fake a
 * nonlinear solution. The bob hangs from `anchor` at `length`;
 * bob = anchor + L·(sin θ, cos θ) in stage space (y down).
 */
export function pendulum(opts: PendulumOpts): Pendulum {
  const g = opts.g ?? PHYS_G;
  checkG(g);
  need(Number.isFinite(opts.length) && opts.length > 0, `length must be > 0, got ${opts.length}`);
  const lambda = opts.damping ?? 0;
  need(Number.isFinite(lambda) && lambda >= 0, `damping must be ≥ 0, got ${lambda}`);
  const theta0 = opts.theta0;
  const omegaInit = opts.omega0 ?? 0;
  const L = opts.length;
  const omegaN = Math.sqrt(g / L);
  const disc = lambda * lambda - omegaN * omegaN;
  const regime: Pendulum['regime'] = Math.abs(disc) < 1e-12 ? 'critical' : disc < 0 ? 'under' : 'over';
  // Regime coefficients (closed forms; see any ODE text).
  let thetaAt: (t: number) => { th: number; om: number };
  if (regime === 'under') {
    const wd = Math.sqrt(-disc);
    const A = theta0;
    const B = (omegaInit + lambda * theta0) / wd;
    thetaAt = (t: number) => {
      const env = Math.exp(-lambda * t);
      const c = Math.cos(wd * t);
      const s = Math.sin(wd * t);
      const th = env * (A * c + B * s);
      const om = env * ((B * wd - lambda * A) * c + (-A * wd - lambda * B) * s);
      return { th, om };
    };
  } else if (regime === 'critical') {
    const A = theta0;
    const B = omegaInit + lambda * theta0;
    thetaAt = (t: number) => {
      const env = Math.exp(-lambda * t);
      const th = (A + B * t) * env;
      const om = (B - lambda * (A + B * t)) * env;
      return { th, om };
    };
  } else {
    const sq = Math.sqrt(disc);
    const r1 = -lambda + sq;
    const r2 = -lambda - sq;
    const A = (omegaInit - r2 * theta0) / (r1 - r2);
    const B = theta0 - A;
    thetaAt = (t: number) => {
      const e1 = Math.exp(r1 * t);
      const e2 = Math.exp(r2 * t);
      return { th: A * e1 + B * e2, om: A * r1 * e1 + B * r2 * e2 };
    };
  }
  const pend: Pendulum = {
    kind: 'pendulum', anchor: { ...opts.anchor }, length: L, g, damping: lambda,
    theta0, omega0: omegaInit, regime, omegaN, events: [{ type: 'launch', t: 0 }],
    at(t: number): PendulumSample {
      const { th, om } = thetaAt(clampT(t));
      const bob: Vec = { x: opts.anchor.x + L * Math.sin(th), y: opts.anchor.y + L * Math.cos(th) };
      const vel: Vec = { x: L * om * Math.cos(th), y: -L * om * Math.sin(th) };
      return { angle: th, omega: om, bob, vel };
    },
  };
  return pend;
}

// ---------------------------------------------------------------------
// propCarry + throwRelease — the grip hand-off.
// ---------------------------------------------------------------------

/**
 * THE GRIP-POINT CONTRACT (defined here alongside the landed pair
 * interactions in interact.ts). This module owns pure single-path
 * carry/throw mechanics; interact.ts owns paired character interactions
 * and handoffs under its InteractionPair contract.
 * A carry path is a PURE pair of functions of t giving a character's
 * grip point in stage space and its analytic velocity — e.g. built by
 * sampling handTarget() solutions along a reach, or by differentiating
 * a clips.ts position track in closed form. Velocity must be ANALYTIC
 * (the derivative of the same path), never finite differences and
 * never stored state: throwRelease's continuity guarantee is exactly
 * as strong as this contract.
 */
export interface CarryPath {
  pos(t: number): Vec;
  vel(t: number): Vec;
}

export interface CarryTrack extends CarryPath {
  kind: 'carry';
  /** Constant offset from grip point to prop origin (e.g. a cup hangs
   *  below the fingers). Applied to pos, invisible to vel. */
  offset: Vec;
}

/**
 * Carry a prop on a character's grip: the prop's origin rides at
 * path.pos(t) + offset. Build `path` from any pure grip function —
 * pass velFn when a later throwRelease needs the analytic velocity;
 * pos-only carries work without it (vel() then throws, by design:
 * a release without an analytic velocity would break continuity
 * silently, so it fails loudly at build time instead).
 */
export function propCarry(
  posFn: (t: number) => Vec,
  opts: { offset?: Vec; velFn?: (t: number) => Vec } = {},
): CarryTrack {
  const offset: Vec = opts.offset ? { ...opts.offset } : { x: 0, y: 0 };
  const velFn = opts.velFn;
  return {
    kind: 'carry',
    offset,
    pos(t: number): Vec {
      const p = posFn(t);
      return { x: p.x + offset.x, y: p.y + offset.y };
    },
    vel(t: number): Vec {
      need(velFn !== undefined, 'propCarry: no velFn was supplied — a carry without an analytic velocity cannot be released (see CarryPath contract)');
      return (velFn as (t: number) => Vec)(t);
    },
  };
}

export interface ThrowReleaseOpts {
  floorY: number;
  e: number;
  g?: number;
  epsilon?: number;
  maxBounces?: number;
}

export interface ThrowRelease {
  kind: 'release';
  releaseT: number;
  /** Position and velocity at the release instant (from the path). */
  releasePos: Vec;
  releaseVel: Vec;
  /** The post-release settle; its t = 0 is the release instant. */
  settle: DropSettle;
  /** Absolute rest time (releaseT + settle.restT). */
  restT: number;
  restPos: Vec;
  events: PhysEvent[];
  at(t: number): MotionSample & { phase: 'carry' | 'fall' | 'bounce' | 'rest'; index: number };
}

/**
 * Release a carried prop at time t0: for t < t0 the prop rides the
 * carry path; from t0 it continues ballistically with EXACTLY the
 * path's position and analytic velocity at t0, then bounces and
 * settles via dropAndSettle. Continuity at t0 is by construction —
 * position and velocity are continuous across the hand-off (velocity
 * is discontinuous only later, at floor impacts). The path is never
 * consulted for t ≥ t0, so a caller may stop animating the carry at
 * the release frame.
 */
export function throwRelease(path: CarryPath, t0: number, opts: ThrowReleaseOpts): ThrowRelease {
  need(Number.isFinite(t0) && t0 >= 0, `release time must be ≥ 0, got ${t0}`);
  const releasePos = path.pos(t0);
  const releaseVel = path.vel(t0);
  need(releasePos.y <= opts.floorY, `release point y (${releasePos.y}) is below floorY (${opts.floorY})`);
  const settle = dropAndSettle(releasePos, {
    vel0: releaseVel, floorY: opts.floorY, e: opts.e, g: opts.g, epsilon: opts.epsilon, maxBounces: opts.maxBounces,
  });
  const events: PhysEvent[] = [
    { type: 'launch', t: 0 },
    { type: 'release', t: t0 },
    ...settle.events.filter((ev) => ev.type !== 'launch').map((ev) => ({ ...ev, t: ev.t + t0 })),
  ];
  const rel: ThrowRelease = {
    kind: 'release', releaseT: t0, releasePos, releaseVel, settle,
    restT: t0 + settle.restT, restPos: { ...settle.restPos }, events,
    at(t: number): MotionSample & { phase: 'carry' | 'fall' | 'bounce' | 'rest'; index: number } {
      const tau = clampT(t);
      if (tau < t0) return { pos: path.pos(tau), vel: path.vel(tau), phase: 'carry', index: -1 };
      const s = settle.at(tau - t0);
      return { pos: s.pos, vel: s.vel, phase: s.phase, index: s.index };
    },
  };
  return rel;
}
