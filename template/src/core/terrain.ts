// terrain.ts — v7.6 terrain-following locomotion (mission §7: walking on
// uneven terrain and stairs must be physically believable — feet on the
// ground, body aligned to the ground it stands on).
//
// A GroundSampler is the whole terrain model: a pure function (x, z) ->
// ground height in metres. It is deliberately NOT a mesh and NOT a
// three.js object: a sampler composes analytically (ramps, stairs, hills
// stacked by max), evaluates exactly at any point (no raycast, no frame
// state), and stays seek-safe under random-access capture (Hard Law 3 —
// every function here is a pure function of its arguments).
//
// Builders return samplers; terrainPose() turns a sampler into the
// height + tilt a character standing at (x, z) should adopt;
// terrainWalker() walks a timed waypoint path over a sampler and — per
// the engine's standing DISTANCE LAW (locomotion.ts header) — reports
// the distance accumulated along the path, so gait phase is driven by
// walkPhase(distance, stride), never by t directly.
//
// HEADING CONVENTION (the engine's, motion.ts orbit / locomotion.ts
// dirOf): heading is radians and the travel direction is
// [sin(heading), cos(heading)] in (x, z). All angles returned here are
// RADIANS. pitch > 0 means the ground RISES along the heading; roll > 0
// means the ground rises toward the character's right-hand side axis
// r = [cos(heading), −sin(heading)] (the heading direction rotated to
// the character's right in a y-up world).

/** GroundSampler — ground height in metres at world (x, z). Pure. */
export type GroundSampler = (x: number, z: number) => number;

/** TerrainPose — where the ground puts a character at one point:
 *  y = ground height (m); pitch / roll = ground tilt (radians, see the
 *  header for sign conventions). */
export interface TerrainPose { y: number; pitch: number; roll: number }

/** flatGround(y) — a level floor at height y (default 0). */
export function flatGround(y = 0): GroundSampler {
  return () => y;
}

export interface SlopeOpts {
  /** height (m) at and before the ramp's start */
  from: number;
  /** height (m) at and after the ramp's end */
  to: number;
  /** ramp direction in (x, z); need not be normalised. Default +x. */
  dir?: [number, number];
  /** world point the ramp starts at (projection 0). Default [0, 0]. */
  origin?: [number, number];
  /** ramp run length in metres over which from -> to. Default 1. */
  length?: number;
}

/**
 * slopeGround(opts) — a straight ramp: height `from` on the plateau
 * before the origin (along dir), rising linearly to `to` over `length`
 * metres, then holding `to` on the far plateau. Height depends only on
 * the projection onto dir — the ramp is infinitely wide across dir.
 */
export function slopeGround(opts: SlopeOpts): GroundSampler {
  const dir = opts.dir ?? [1, 0];
  const len = Math.hypot(dir[0], dir[1]);
  if (!(len > 0)) throw new Error('terrain.slopeGround: dir must be a non-zero vector');
  if (!(opts.length === undefined || opts.length > 0)) throw new Error('terrain.slopeGround: length must be > 0');
  const ux = dir[0] / len, uz = dir[1] / len;
  const [ox, oz] = opts.origin ?? [0, 0];
  const run = opts.length ?? 1;
  return (x, z) => {
    const s = (x - ox) * ux + (z - oz) * uz;
    const u = s <= 0 ? 0 : s >= run ? 1 : s / run;
    return opts.from + (opts.to - opts.from) * u;
  };
}

export interface StepsOpts {
  /** world point where the first riser stands (projection 0). Default [0, 0]. */
  origin?: [number, number];
  /** height gained per step (m) */
  stepHeight: number;
  /** tread depth (m) — the run of one step along dir */
  stepDepth: number;
  /** number of steps */
  count: number;
  /** stair direction in (x, z); need not be normalised. Default +x. */
  dir?: [number, number];
  /** ground height before the first riser (m). Default 0. */
  base?: number;
}

/**
 * stepsGround(opts) — a staircase climbing along dir. RISER BEHAVIOUR
 * (defined, not accidental): the first riser stands AT the origin, so
 * tread k (k = 0 … count−1) occupies projection [k·depth, (k+1)·depth)
 * at height base + (k+1)·stepHeight — a point exactly on a riser line
 * belongs to the UPPER tread. Before the first riser (projection < 0)
 * the height is `base`; past the last tread it holds the top landing,
 * base + count·stepHeight. The sampler is a true step function: the
 * discontinuity at each riser is real (a character's root y snaps at a
 * riser exactly as a foot planting on the next tread does — shots that
 * want the body eased over a riser layer that ease on the pose, the
 * ground itself does not pretend to be a ramp).
 */
export function stepsGround(opts: StepsOpts): GroundSampler {
  const dir = opts.dir ?? [1, 0];
  const len = Math.hypot(dir[0], dir[1]);
  if (!(len > 0)) throw new Error('terrain.stepsGround: dir must be a non-zero vector');
  if (!(opts.stepDepth > 0)) throw new Error('terrain.stepsGround: stepDepth must be > 0');
  if (!(opts.count >= 1)) throw new Error('terrain.stepsGround: count must be >= 1');
  const ux = dir[0] / len, uz = dir[1] / len;
  const [ox, oz] = opts.origin ?? [0, 0];
  const base = opts.base ?? 0;
  return (x, z) => {
    const s = (x - ox) * ux + (z - oz) * uz;
    if (s < 0) return base;
    const k = Math.min(opts.count - 1, Math.floor(s / opts.stepDepth));
    return base + (k + 1) * opts.stepHeight;
  };
}

export interface HillsOpts {
  /** bump amplitude (m): heights stay within ±amp */
  amp: number;
  /** base spatial frequency (radians per metre) */
  freq: number;
  /** deterministic variation seed. Default 0. */
  seed?: number;
}

/** mulberry32 — tiny deterministic PRNG for seed-derived hill phases. */
function mulberry32(seed: number): () => number {
  let a = (seed | 0) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * hillsGround(opts) — smooth analytic bumps: a fixed sum of three
 * sinusoid products with incommensurate frequencies and seed-derived
 * phases, scaled so the total stays within ±amp. Analytic and smooth
 * everywhere (finite differences in terrainPose are well-behaved), and
 * DETERMINISTIC: the same (amp, freq, seed) always yields the same
 * ground, on any machine, in any evaluation order.
 */
export function hillsGround(opts: HillsOpts): GroundSampler {
  const rnd = mulberry32((opts.seed ?? 0) * 2654435761);
  const p1 = rnd() * Math.PI * 2, p2 = rnd() * Math.PI * 2, p3 = rnd() * Math.PI * 2;
  const { amp, freq } = opts;
  return (x, z) =>
    amp * (
      0.45 * Math.sin(freq * x + p1) * Math.cos(freq * 0.83 * z + p2)
      + 0.35 * Math.sin(freq * 0.61 * (x + z) + p3)
      + 0.20 * Math.cos(freq * 1.37 * z - p1) * Math.sin(freq * 0.53 * x + p2)
    );
}

/**
 * composeGround(...samplers) — max-composition: the ground at a point
 * is the HIGHEST of the composed samplers (a ramp laid over hills, a
 * staircase standing on a slope — the topmost surface is the one feet
 * touch). With no samplers it is flatGround(0).
 */
export function composeGround(...samplers: GroundSampler[]): GroundSampler {
  if (samplers.length === 0) return flatGround(0);
  if (samplers.length === 1) return samplers[0];
  return (x, z) => {
    let h = -Infinity;
    for (const s of samplers) {
      const v = s(x, z);
      if (v > h) h = v;
    }
    return h;
  };
}

/**
 * terrainPose(sampler, x, z, heading, eps = 0.05) — the pose the ground
 * imposes at (x, z) for a character facing `heading`: y is the ground
 * height; pitch / roll are the ground's tilt along / across the
 * heading, estimated by central finite differences over ±eps metres
 * (atan of the height gradient — exact for planes, and for steps it
 * reports tilt only within eps of a riser, which is the truth of a
 * character straddling one). Pure; the sampler is probed 5 times.
 */
export function terrainPose(sampler: GroundSampler, x: number, z: number, heading: number, eps = 0.05): TerrainPose {
  const y = sampler(x, z);
  const fx = Math.sin(heading), fz = Math.cos(heading);
  const rx = fz, rz = -fx; // right-hand axis (see header)
  const dhF = sampler(x + fx * eps, z + fz * eps) - sampler(x - fx * eps, z - fz * eps);
  const dhR = sampler(x + rx * eps, z + rz * eps) - sampler(x - rx * eps, z - rz * eps);
  return {
    y,
    pitch: Math.atan2(dhF, 2 * eps),
    roll: Math.atan2(dhR, 2 * eps),
  };
}

/** One waypoint of a terrainWalker path: world (x, z) reached at `at` seconds. */
export interface TerrainWaypoint { x: number; z: number; at: number }

/** One evaluated frame of terrainWalker: position, ground pose there,
 *  and the DISTANCE accumulated along the path to this frame (m) —
 *  feed it to walkPhase(distance, stride), never phase from t. */
export interface TerrainWalkFrame { x: number; z: number; y: number; pitch: number; roll: number; distance: number }

/**
 * terrainWalker(sampler, path) — build a pure walker over a timed
 * waypoint path (at = seconds, non-decreasing; at least 2 waypoints).
 * Between waypoints the position lerps linearly; the heading is the
 * segment's direction (a zero-length segment — a pause — keeps the
 * previous segment's heading); a zero-duration segment is a teleport
 * (its length still counts into distance, instantly). Outside the
 * path's time range the walker holds the end points. distance is the
 * accumulated path length — monotonic non-decreasing in t by
 * construction — so gait phase derived from it can never slide.
 * Evaluation is a table lookup + one terrainPose: no accumulation at
 * eval time, identical results under random-access seeking.
 */
export function terrainWalker(sampler: GroundSampler, path: TerrainWaypoint[]): (t: number) => TerrainWalkFrame {
  if (!path || path.length < 2) {
    throw new Error('terrain.terrainWalker: path needs at least 2 waypoints');
  }
  interface Seg { x0: number; z0: number; x1: number; z1: number; at0: number; dur: number; len: number; heading: number; dist0: number }
  const segs: Seg[] = [];
  let dist = 0, lastHeading = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1];
    if (b.at < a.at) throw new Error('terrain.terrainWalker: waypoint `at` times must be non-decreasing');
    const dx = b.x - a.x, dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    const heading = len > 0 ? Math.atan2(dx, dz) : lastHeading;
    segs.push({ x0: a.x, z0: a.z, x1: b.x, z1: b.z, at0: a.at, dur: b.at - a.at, len, heading, dist0: dist });
    if (len > 0) lastHeading = heading;
    dist += len;
  }
  const total = dist;
  const first = path[0], last = path[path.length - 1];
  return (t: number) => {
    if (t <= first.at) {
      const pose = terrainPose(sampler, first.x, first.z, segs[0].heading);
      return { x: first.x, z: first.z, ...pose, distance: 0 };
    }
    if (t >= last.at) {
      const pose = terrainPose(sampler, last.x, last.z, segs[segs.length - 1].heading);
      return { x: last.x, z: last.z, ...pose, distance: total };
    }
    // First segment whose time window still contains t. A zero-duration
    // segment's window is empty (at0 + 0 <= t here), so teleports are
    // skipped naturally — the following segment starts where they land.
    let seg = segs[segs.length - 1];
    for (const s of segs) {
      if (t < s.at0 + s.dur) { seg = s; break; }
    }
    const u = seg.dur > 0 ? Math.min(1, Math.max(0, (t - seg.at0) / seg.dur)) : 1;
    const x = seg.x0 + (seg.x1 - seg.x0) * u;
    const z = seg.z0 + (seg.z1 - seg.z0) * u;
    const pose = terrainPose(sampler, x, z, seg.heading);
    return { x, z, ...pose, distance: seg.dist0 + seg.len * u };
  };
}
