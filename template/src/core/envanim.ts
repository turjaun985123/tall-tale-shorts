// envanim.ts — v6 environment animation (Phase 4, Agent 22).
//
// THE GAP THIS FILLS: env.ts dresses a scene STILL (10 atmosphere presets:
// sky/fog/light values at one instant) and world.ts builds sets that, with
// three exceptions in props.ts (train wheels, chick bob, aircraft prop —
// the hand-rolled `update(t)` idiom), DO NOT MOVE: tree() canopies are
// rigid, clouds() sprites sit where they were placed, beach() returns its
// foam strips precisely so the SHOT can slide them by hand ("the set
// itself never animates" — world.ts beach doc), the sea is a flat colour
// plane, snowfield's `blizzard` only re-tints the clouds (no snow falls),
// there is no rain, no fire, and the sun never travels. This module is the
// missing motion layer: deterministic environment life as pure functions
// of t, in the same closed-form spirit as motion.ts (S5's analytic rule,
// applied to the world instead of a character).
//
// THE SEAM — EnvState, parallel to ToonState (S1's currency, clips.ts):
// characters evaluate clips into Partial<ToonState>; the ENVIRONMENT
// evaluates into EnvState, a flat record of scalar channels:
//
//   wind        normalised wind speed right now (0..1)
//   gust        wind-weighted gust envelope (0..1)
//   waterLevel  water-plane height offset, metres (waves)
//   wavePhase   the shared wind/water phase, radians — flags, water and
//               tree sway all read THIS phase, so they agree by
//               construction instead of by three separate clocks
//   cloudDrift  metres the base cloud layer has travelled (wrap consumer-
//               side by the layer's repeat width)
//   lightFlicker  fire-light multiplier (1 = perfectly steady)
//   sunAngle    sun azimuth, radians (dayCycle)
//   sunElev     sun elevation, radians (negative = below horizon)
//   rainAmt     rain intensity actually falling (0..1)
//   snowAmt     snow intensity actually falling (0..1)
//
// envStateAt(t, params) composes every system below into one EnvState.
// evalEnvClip(def, t) evaluates a data clip over EnvState channels reusing
// clips.ts' OWN machinery (clipLocalTime loop mapping, EASINGS, poseTrack
// scalar semantics) — an environment cue ("rain swells as the line lands")
// is authored exactly like a character cue, then layered over envStateAt
// with envClipState(). A shot applies the state to its set however the set
// exposes handles (group rotations, sprite positions, light intensity) —
// this module never touches three.js, so it unit-tests without a DOM.
//
// DETERMINISM (Hard Law 3): every function is a pure function of
// (t, params, seed). No accumulated state, no frame-to-frame simulation,
// no Math.random — per-particle variation comes from seeded hashes of
// (index, cycle), so rain is infinite with zero state and any timestamp
// evaluates identically in any order (unit-proven). The wind's phase is
// the CLOSED-FORM INTEGRAL of the gust envelope, so phase-locked systems
// stay locked under arbitrary seeking — nothing is integrated per frame.
//
// THE STILL LAW (back-compat): every system has an intensity/wind knob
// whose 0 is an exact no-op — treeSway at wind 0 returns exactly 0,
// rain/snow at intensity 0 activate zero particles, fireFlicker at
// intensity 0 returns exactly base/0, cloudDrift at wind 0 never moves,
// water at wind 0 is level 0 / sparkle 0. A scene that opts into these
// functions with zeroed intensities is the v5 static scene, unchanged.
// Defaults are CALM, not zero (a default scene breathes gently); the
// still setting is the explicit 0.
import { clamp, lerp, rnd, TAU } from './lib';
import { poseTrack } from './motion';
import type { PoseKey } from './motion';
import { EASINGS, clipLocalTime } from './clips';
import type { LoopMode, ScalarKey } from './clips';

// ---------------------------------------------------------------------------
// Seeded helpers — the house hash family (lib.rnd) composed for 2-D indices,
// plus a smooth band-limited noise whose integral is also closed-form.
// ---------------------------------------------------------------------------

/** Deterministic hash of (a, b, seed) into [0, 1) — decorrelated sin-hash. */
function hash2(a: number, b: number, seed: number): number {
  return rnd(a * 127.1 + b * 311.7 + seed * 74.7);
}

const NOISE_FREQ = [1, 2.17, 4.33];
const NOISE_AMP = [1, 0.5, 0.25];
const NOISE_AMP_SUM = 1.75;

/**
 * Smooth deterministic noise in [-1, 1]: a fixed 3-component sine sum
 * (band-limited, so it never aliases into jitter), phased by `seed`.
 * smoothNoise(u, seed) — u is in "cycles" of the base component.
 */
export function smoothNoise(u: number, seed = 1): number {
  let s = 0;
  for (let j = 0; j < 3; j++) {
    s += NOISE_AMP[j] * Math.sin(TAU * NOISE_FREQ[j] * u + TAU * rnd(seed * 5.31 + j * 7.77));
  }
  return s / NOISE_AMP_SUM;
}

/** Wrap an angle difference to (-PI, PI]. */
function wrapPi(a: number): number {
  return ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;
}

// ---------------------------------------------------------------------------
// WIND — one gust field drives everything. The gust envelope is a sine-sum
// noise; its time-integral is closed-form, so the shared PHASE is exact at
// any t. A gust is also a travelling wave: the field at position x is the
// field at 0 delayed by x / waveSpeed, which is what makes NEARBY trees
// sway together while distant ones decorrelate.
// ---------------------------------------------------------------------------

export interface WindOpts {
  /** field seed — different seeds are different weather days. Default 1. */
  seed?: number;
  /** base wind strength 0..1 (0 = dead calm = the still setting). Default 0.45. */
  wind?: number;
  /** gust depth 0..1: 0 = perfectly steady wind, 1 = full gust/lull swing. Default 0.6. */
  gustiness?: number;
  /** fraction of base wind that never dies, even in a lull. Default 0.25. */
  gustFloor?: number;
  /** tree-sway oscillation rate at full wind, Hz. Default 0.14. */
  swayHz?: number;
  /** gust travel speed across the set, m/s. Default 6. */
  waveSpeed?: number;
  /** wind direction sign: +1 blows toward +x, -1 toward -x. Default 1. */
  dir?: number;
}

export interface WindSample {
  /** instantaneous wind speed, 0..wind (never exceeds the base wind). */
  speed: number;
  /** gust envelope shape at this instant, 0..1 (unweighted by base wind). */
  gust: number;
  /** the shared sway phase, radians — water/flags/trees lock to this. */
  phase: number;
}

const GUST_FREQ = [0.043, 0.11, 0.231, 0.517];
const GUST_AMP = [1, 0.55, 0.3, 0.16];
const GUST_AMP_SUM = 2.01;

interface WindResolved { seed: number; wind: number; gustiness: number; gustFloor: number; swayHz: number; waveSpeed: number; dir: number }

function resolveWind(o: WindOpts = {}): WindResolved {
  return {
    seed: o.seed ?? 1,
    wind: clamp(o.wind ?? 0.45, 0, 1),
    gustiness: clamp(o.gustiness ?? 0.6, 0, 1),
    gustFloor: clamp(o.gustFloor ?? 0.25, 0, 0.95),
    swayHz: clamp(o.swayHz ?? 0.14, 0.01, 2),
    waveSpeed: Math.max(0.5, o.waveSpeed ?? 6),
    dir: (o.dir ?? 1) < 0 ? -1 : 1,
  };
}

function gustPhase(seed: number, j: number): number {
  return TAU * rnd(seed * 7.13 + j * 3.71);
}

/** The gust envelope shape, 0..1, at local field time s (pre-travel). */
function gustShape(s: number, w: WindResolved): number {
  let raw = 0;
  for (let j = 0; j < GUST_FREQ.length; j++) {
    raw += GUST_AMP[j] * Math.sin(TAU * GUST_FREQ[j] * s + gustPhase(w.seed, j));
  }
  return 0.5 + 0.5 * w.gustiness * (raw / GUST_AMP_SUM);
}

/** The wind multiplier m(s) = gustFloor + (1-gustFloor) * gustShape(s), in [gustFloor, 1]. */
function windMult(s: number, w: WindResolved): number {
  return w.gustFloor + (1 - w.gustFloor) * gustShape(s, w);
}

/**
 * travel(s) = the exact integral of windMult from 0 to s. Closed form
 * (each sine integrates to a cosine difference), valid for negative s,
 * travel(0) = 0. This is what makes the shared phase seek-safe.
 */
function windTravel(s: number, w: WindResolved): number {
  let rawInt = 0;
  for (let j = 0; j < GUST_FREQ.length; j++) {
    const f = GUST_FREQ[j];
    rawInt += (GUST_AMP[j] * (Math.cos(gustPhase(w.seed, j)) - Math.cos(TAU * f * s + gustPhase(w.seed, j)))) / (TAU * f);
  }
  rawInt /= GUST_AMP_SUM;
  const shapeInt = s / 2 + (w.gustiness / 2) * rawInt;
  return w.gustFloor * s + (1 - w.gustFloor) * shapeInt;
}

/**
 * windField(t, opts, x) — sample the wind at time t and set position x
 * (metres along the wind axis; default 0). The gust arriving at x left
 * the origin x/waveSpeed seconds ago: phase and gust are evaluated at
 * (t - x/waveSpeed), speed likewise — one travelling field, sampled.
 */
export function windField(t: number, opts: WindOpts = {}, x = 0): WindSample {
  const w = resolveWind(opts);
  // The still field: at wind 0 the sample is exactly still — speed, gust
  // AND phase all 0, so no downstream channel can move. (For wind > 0 the
  // phase rate follows the gust multiplier, not the base wind, by design:
  // a light breeze and a gale sway at similar rates, differing in bend.)
  if (w.wind === 0) return { speed: 0, gust: 0, phase: 0 };
  const s = t - x / w.waveSpeed;
  const m = windMult(s, w);
  return {
    speed: w.wind * m,
    gust: gustShape(s, w),
    phase: TAU * w.swayHz * windTravel(s, w),
  };
}

// ---------------------------------------------------------------------------
// TREE SWAY — per-tree angles from the shared field. Spatial coherence is
// inherited, not faked: tree i samples windField at its own x, so a gust
// front visibly travels down a row of trees. A small seeded per-tree phase
// jitter (±0.175 rad) stops the row looking cloned without breaking the
// shared front.
// ---------------------------------------------------------------------------

export type TreeKind = 'round' | 'pine' | 'palm';

export interface TreeSwayOpts extends WindOpts {
  /** the tree's position along the wind axis, metres. Default: index * 2.2 (a planted row). */
  x?: number;
  /** stiffness: >1 stiffer (less bend, smaller lag). Default by kind: round 1, pine 1.6, palm 0.6. */
  stiffness?: number;
  /** bend scale, radians at full normalised wind. Default by kind: round/palm 0.06/0.11, pine 0.04. */
  maxBend?: number;
  kind?: TreeKind;
}

export interface SwayAngles {
  /** total downwind bend, radians — apply as rotation.z (for a +x wind) on the canopy/trunk group. */
  bend: number;
  /** slow cross-axis wobble, radians — apply as rotation.x. */
  bendZ: number;
  /** the steady downwind lean component of `bend` (grows with wind squared). */
  lean: number;
  /** the oscillating component of `bend`. */
  osc: number;
}

const KIND_STIFF: Record<TreeKind, number> = { round: 1, pine: 1.6, palm: 0.6 };
const KIND_BEND: Record<TreeKind, number> = { round: 0.06, pine: 0.04, palm: 0.11 };

export function treeSway(t: number, index: number, opts: TreeSwayOpts = {}): SwayAngles {
  const w = resolveWind(opts);
  if (w.wind === 0) return { bend: 0, bendZ: 0, lean: 0, osc: 0 };
  const kind = opts.kind ?? 'round';
  const stiffness = Math.max(0.1, opts.stiffness ?? KIND_STIFF[kind]);
  const maxBend = opts.maxBend ?? KIND_BEND[kind];
  const x = opts.x ?? index * 2.2;
  const wf = windField(t, opts, x);
  const sn = clamp(wf.speed / 0.5, 0, 1); // normalised response: full bend near wind 0.5 in a gust
  const jitter = (hash2(index, 41, w.seed) - 0.5) * 0.35;
  const lag = 0.5 / Math.sqrt(stiffness) - 0.5; // flexible trees trail the gust; stiff ones lead slightly
  const ph = wf.phase + jitter + lag;
  const oscShape = 0.72 * Math.sin(ph) + 0.28 * Math.sin(ph * 2.63 + 0.7);
  const lean = w.dir * maxBend * 0.8 * sn * sn;
  const osc = (w.dir * maxBend * sn * oscShape) / Math.sqrt(stiffness);
  const bendZ = maxBend * 0.3 * sn * Math.sin(ph * 0.5 + jitter * 3);
  return { bend: lean + osc, bendZ, lean, osc };
}

// ---------------------------------------------------------------------------
// WATER — shimmer and shoreline waves, phase-locked to the SAME wind phase
// (waterShimmer multiplies windField's phase by `coupling`), so a flag, a
// tree and the water surface all answer the same gust at the same moment.
// ---------------------------------------------------------------------------

export interface WaterOpts extends WindOpts {
  /** how many water-phase radians per wind-phase radian. Default 2.2. */
  coupling?: number;
  /** surface height amplitude, metres, at full normalised wind. Default 0.05. */
  waveAmp?: number;
  /** spatial frequency of the shimmer along x, rad/m. Default 1.9. */
  waveNumber?: number;
}

export interface WaterSample {
  /** water height offset at this point, metres. Exactly 0 in calm (wind 0). */
  level: number;
  /** sun-glitter strength 0..1 at this point. Exactly 0 in calm. */
  sparkle: number;
  /** the water phase at this point, radians, wrapped to [0, TAU). */
  phase: number;
}

export function waterShimmer(t: number, x: number, opts: WaterOpts = {}): WaterSample {
  const w = resolveWind(opts);
  if (w.wind === 0) return { level: 0, sparkle: 0, phase: 0 };
  const coupling = opts.coupling ?? 2.2;
  const waveAmp = opts.waveAmp ?? 0.05;
  const waveNumber = opts.waveNumber ?? 1.9;
  const wf = windField(t, opts, x);
  const sn = clamp(wf.speed / 0.5, 0, 1);
  const ph = wf.phase * coupling + x * waveNumber;
  const level = waveAmp * sn * (0.7 * Math.sin(ph) + 0.3 * Math.sin(ph * 2.33 + 1.1));
  const glint = clamp(0.5 + 0.5 * Math.sin(ph * 1.71 + 2.2), 0, 1);
  return { level, sparkle: sn * glint * glint, phase: ((ph % TAU) + TAU) % TAU };
}

export interface WaveOpts extends WindOpts {
  /** farthest shoreline advance, metres. Default 0.4 (beach()'s hand-slid range). */
  maxFoam?: number;
  /** water-plane bob amplitude, metres. Default 0.04. */
  bobAmp?: number;
}

export interface WaveSample {
  /** foam-line advance toward the shore, metres, in [0, maxFoam]. */
  advance: number;
  /** whole-surface height bob, metres (feeds EnvState.waterLevel). */
  level: number;
  /** the surge phase (half the wind phase), radians, wrapped. */
  phase: number;
}

/**
 * waves(t, opts) — the shoreline surge: a slow swell at HALF the wind
 * phase (sets of waves ride under the gust rhythm), plus a chop term.
 * Replaces the hand-slid beach() foam strips: feed `advance` to the foam
 * groups' z and `level` to the sea group's y.
 */
export function waves(t: number, opts: WaveOpts = {}): WaveSample {
  const w = resolveWind(opts);
  const maxFoam = opts.maxFoam ?? 0.4;
  const bobAmp = opts.bobAmp ?? 0.04;
  if (w.wind === 0) return { advance: 0, level: 0, phase: 0 };
  const wf = windField(t, opts, 0);
  const sn = clamp(wf.speed / 0.5, 0, 1);
  const surge = wf.phase * 0.5;
  const adv = maxFoam * clamp(0.5 - 0.5 * Math.cos(surge) + 0.18 * sn * Math.sin(wf.phase * 1.5 + 0.4), 0, 1);
  return { advance: adv, level: bobAmp * sn * Math.sin(surge + 0.9), phase: ((surge % TAU) + TAU) % TAU };
}

// ---------------------------------------------------------------------------
// PRECIPITATION — infinite rain/snow with ZERO state: drop i's fall cycle
// has a seeded duration and offset; its position within cycle k is a hash
// of (i, k). At any t the whole field is recomputed from scratch, and a
// drop that finishes a cycle re-enters at the top on a fresh hash — the
// standard wrap teleport happens at the frame edge (y≈1 → y≈0), where
// the streak has already left the picture. Positions are FIELD-NORMALISED
// (x, y in [0, 1], y down) so a consumer maps them onto any overlay plane,
// sprite batch or canvas without this module knowing the set's size.
// ---------------------------------------------------------------------------

export interface RainOpts extends WindOpts {
  /** 0..1; 0 = no rain (the still setting — zero active drops). Default 0.7. */
  intensity?: number;
  /** drop pool size; active count = round(intensity * drops). Default 90. */
  drops?: number;
  /** mean fall speed, m/s (visual). Default 9. */
  fallSpeed?: number;
  /** field height the fall crosses, metres (sets cycle durations). Default 12. */
  fieldH?: number;
}

export interface RainDrop {
  /** field x in [0, 1], wind-drifted during the fall. */
  x: number;
  /** field y in [0, 1]: 0 = top (entering), 1 = bottom (leaving). */
  y: number;
  /** streak length as a field-height fraction. */
  len: number;
  /** streak opacity 0..1. */
  alpha: number;
  /** which fall cycle this drop is on (diagnostics / hash audit). */
  cycle: number;
}

export interface RainField {
  /** drops actually falling: round(intensity * drops). 0 = dry. */
  active: number;
  /** streak tilt from vertical, radians (signed, follows wind direction). */
  slant: number;
  /** the active drops, pool order. */
  drops: RainDrop[];
}

export function rain(t: number, opts: RainOpts = {}): RainField {
  const w = resolveWind(opts);
  const intensity = clamp(opts.intensity ?? 0.7, 0, 1);
  const pool = Math.max(0, Math.floor(opts.drops ?? 90));
  const fallSpeed = Math.max(0.5, opts.fallSpeed ?? 9);
  const fieldH = Math.max(1, opts.fieldH ?? 12);
  const active = Math.round(intensity * pool);
  const wf = windField(t, opts, 0);
  const slant = w.dir * wf.speed * 0.5;
  const drift = w.dir * wf.speed * 0.22; // field-widths of sideways drift over one fall
  const out: RainDrop[] = [];
  for (let i = 0; i < active; i++) {
    const dur = fieldH / (fallSpeed * (0.85 + 0.3 * hash2(i, 7, w.seed)));
    const off = hash2(i, 13, w.seed);
    const cyc = Math.floor(t / dur + off);
    const frac = t / dur + off - cyc;
    const x0 = hash2(i, cyc, w.seed);
    const x = ((x0 + drift * frac) % 1 + 1) % 1;
    out.push({
      x,
      y: frac,
      len: 0.018 + 0.02 * (fallSpeed / 12) + 0.012 * intensity,
      alpha: (0.2 + 0.5 * intensity) * (0.6 + 0.4 * hash2(i, 29, w.seed)),
      cycle: cyc,
    });
  }
  return { active, slant, drops: out };
}

export interface SnowOpts extends WindOpts {
  /** 0..1; 0 = no snow (the still setting). Default 0.6. */
  intensity?: number;
  /** flake pool size; active = round(intensity * flakes). Default 70. */
  flakes?: number;
  /** mean fall speed, m/s — snow is slow. Default 0.55. */
  fallSpeed?: number;
  /** field height, metres. Default 12. */
  fieldH?: number;
}

export interface SnowFlake {
  /** field x in [-0.07, 1.07] — the margin band is where wraps happen, offscreen. */
  x: number;
  /** field y in [0, 1). */
  y: number;
  /** flake radius, px at the consumer's reference scale. */
  r: number;
  /** the flake's flutter phase, radians (spin/rock a sprite with it). */
  phase: number;
}

export interface SnowField {
  active: number;
  flakes: SnowFlake[];
}

/**
 * snowFall(t, opts) — the blizzard snowfield never had: flakes fall slowly,
 * drift with the wind's INTEGRATED travel (so drift gusts and lulls with
 * the same envelope as the trees), and flutter on a per-flake sine. This is
 * the `blizzard: true` the snowfield set always promised.
 */
export function snowFall(t: number, opts: SnowOpts = {}): SnowField {
  const w = resolveWind(opts);
  const intensity = clamp(opts.intensity ?? 0.6, 0, 1);
  const pool = Math.max(0, Math.floor(opts.flakes ?? 70));
  const fallSpeed = Math.max(0.05, opts.fallSpeed ?? 0.55);
  const fieldH = Math.max(1, opts.fieldH ?? 12);
  const active = Math.round(intensity * pool);
  const drift = w.dir * 0.05 * w.wind * windTravel(t, w); // field-widths travelled
  const out: SnowFlake[] = [];
  for (let i = 0; i < active; i++) {
    const dur = fieldH / (fallSpeed * (0.7 + 0.6 * hash2(i, 3, w.seed)));
    const off = hash2(i, 17, w.seed);
    const y = ((t / dur + off) % 1 + 1) % 1;
    const flutterPh = TAU * 0.4 * t + TAU * hash2(i, 23, w.seed);
    const x0 = hash2(i, 31, w.seed) * 1.14 - 0.07;
    const x = ((x0 + drift + 0.02 * Math.sin(flutterPh)) % 1.14 + 1.14) % 1.14 - 0.07;
    out.push({ x, y, r: 1.2 + 2.3 * hash2(i, 37, w.seed), phase: flutterPh % TAU });
  }
  return { active, flakes: out };
}

// ---------------------------------------------------------------------------
// CLOUDS — drift offsets per parallax layer. Offsets are INTEGRATED wind
// travel (closed form), so clouds speed up inside gusts exactly like the
// trees do, and at wind 0 they have never moved — not "moved and come
// back", never moved. Consumers wrap offsets by their layer's repeat
// width; offsets grow linearly forever (documented, no hidden state).
// ---------------------------------------------------------------------------

export interface CloudOpts extends WindOpts {
  /** drift speed of the nearest layer at wind 1 inside a full gust, m/s. Default 1.2. */
  baseSpeed?: number;
  /** parallax factor per layer, nearest first. Default [1, 0.55, 0.3]. */
  layers?: number[];
}

export interface CloudDrift {
  /** metres travelled per layer, same order as `layers`. */
  offsets: number[];
  /** current drift speed of the nearest layer, m/s (signed by wind dir). */
  speed: number;
}

export function cloudDrift(t: number, opts: CloudOpts = {}): CloudDrift {
  const w = resolveWind(opts);
  const baseSpeed = opts.baseSpeed ?? 1.2;
  const layers = opts.layers ?? [1, 0.55, 0.3];
  const travel = windTravel(t, w);
  return {
    offsets: layers.map((p) => w.dir * w.wind * baseSpeed * p * travel),
    speed: w.dir * w.wind * baseSpeed * windMult(t, w),
  };
}

// ---------------------------------------------------------------------------
// FIRE — a lantern flame / campfire light as two smooth-noise rates: a
// slow swell (the fire breathing) and a fast flicker (the flame edge).
// Output is a light MULTIPLIER + a warmth shift, ready for a PointLight's
// intensity and a colour lerp. Intensity 0 = exactly steady (the still
// setting): level === base, warmth === 0, for every t.
// ---------------------------------------------------------------------------

export interface FireOpts {
  seed?: number;
  /** 0..1; 0 = a perfectly steady light. Default 0.8. */
  intensity?: number;
  /** the light's authored intensity; flicker multiplies it. Default 1. */
  base?: number;
}

export interface FireSample {
  /** light intensity multiplier around `base`: within base * (1 ± 0.35 * intensity). */
  level: number;
  /** colour-temperature shift -1..1 (positive = warmer); scale by intensity. */
  warmth: number;
}

export function fireFlicker(t: number, opts: FireOpts = {}): FireSample {
  const seed = opts.seed ?? 1;
  const intensity = clamp(opts.intensity ?? 0.8, 0, 1);
  const base = opts.base ?? 1;
  if (intensity === 0) return { level: base, warmth: 0 };
  const slow = smoothNoise(t * 0.9, seed);
  const fast = smoothNoise(t * 6.5, seed + 11);
  return {
    level: base * (1 + intensity * (0.22 * slow + 0.13 * fast)),
    warmth: intensity * 0.55 * smoothNoise(t * 0.5, seed + 23),
  };
}

// ---------------------------------------------------------------------------
// DAY CYCLE — the sun as a function of t across a COMPRESSED day, for
// shots that play dawn-to-dusk inside a minute. Pure trig: elevation is a
// sine over the cycle (0 = sunrise, 0.25 = noon, 0.5 = sunset, 0.75 =
// midnight), azimuth sweeps with it. Feed sunAngle/sunElev to a rig's key
// position, dayAmt/keyI to its intensity, keyWarm to its colour lerp —
// or crossfade between env.ts atmosphere presets at the quarter marks.
// dayLength 0 (the default) = FROZEN at startPhase: the still setting,
// matching how every v5 set ships with one fixed sun.
// ---------------------------------------------------------------------------

export interface DayOpts {
  /** seconds per full day cycle; 0 = frozen at startPhase. Default 0. */
  dayLength?: number;
  /** cycle phase the film starts at: 0 sunrise, 0.25 noon, 0.5 sunset, 0.75 midnight. Default 0.3. */
  startPhase?: number;
  /** peak sun elevation, radians. Default 1.05 (~60°). */
  maxElev?: number;
  /** azimuth at sunrise, radians. Default 0. */
  az0?: number;
}

export interface DayState {
  /** position in the cycle, [0, 1). */
  phase: number;
  /** sun azimuth, radians (sweeps a full turn per cycle; use mod TAU). */
  sunAngle: number;
  /** sun elevation, radians; negative below the horizon. */
  sunElev: number;
  /** daylight amount 0..1 — 0 all night, 1 by mid-morning. */
  dayAmt: number;
  /** key-light warmth 0..1 — peaks at sunrise/sunset, ~0 at noon. */
  keyWarm: number;
  /** key-light intensity multiplier 0.1..1 (0.1 = the moonlight floor). */
  keyI: number;
}

export function dayCycle(t: number, opts: DayOpts = {}): DayState {
  const dayLength = opts.dayLength ?? 0;
  const startPhase = opts.startPhase ?? 0.3;
  const maxElev = opts.maxElev ?? 1.05;
  const az0 = opts.az0 ?? 0;
  const phase = dayLength > 0
    ? (((t / dayLength + startPhase) % 1) + 1) % 1
    : (((startPhase % 1) + 1) % 1);
  const ang = TAU * phase;
  const elev01 = Math.sin(ang);
  const dayAmt = clamp((elev01 + 0.12) / 0.5, 0, 1);
  const daySmooth = dayAmt * dayAmt * (3 - 2 * dayAmt);
  return {
    phase,
    sunAngle: az0 + ang,
    sunElev: elev01 * maxElev,
    dayAmt: daySmooth,
    keyWarm: daySmooth * clamp(1.15 - elev01 * 1.5, 0, 1),
    keyI: clamp(0.1 + 0.9 * daySmooth * (0.4 + 0.6 * Math.max(0, elev01)), 0, 1),
  };
}

// ---------------------------------------------------------------------------
// EnvState — the composed environment at time t, and the clip seam over it.
// ---------------------------------------------------------------------------

export interface EnvParams extends WindOpts {
  /** rain intensity 0..1. Default 0 (dry). */
  rain?: number;
  /** snow intensity 0..1. Default 0. */
  snow?: number;
  /** fire-flicker intensity 0..1. Default 0 (every light steady). */
  fire?: number;
  /** shoreline foam reach, metres — forwarded to waves(). Default 0.4. */
  foam?: number;
  /** day-cycle length, s — forwarded to dayCycle(). Default 0 (frozen sun). */
  dayLength?: number;
  /** day-cycle start phase — forwarded to dayCycle(). Default 0.3. */
  startPhase?: number;
}

/** The still reference: what a v5 static scene reads as. lightFlicker 1 = steady. */
export const REST_ENV_STATE: EnvState = {
  wind: 0, gust: 0, waterLevel: 0, wavePhase: 0, cloudDrift: 0,
  lightFlicker: 1, sunAngle: 0, sunElev: 1, rainAmt: 0, snowAmt: 0,
};

export interface EnvState {
  wind: number;
  gust: number;
  waterLevel: number;
  wavePhase: number;
  cloudDrift: number;
  lightFlicker: number;
  sunAngle: number;
  sunElev: number;
  rainAmt: number;
  snowAmt: number;
}

export type EnvField = keyof EnvState;

/** envStateAt(t, params) — every system above, composed into one EnvState. */
export function envStateAt(t: number, params: EnvParams = {}): EnvState {
  const wf = windField(t, params, 0);
  const wv = waves(t, { ...params, maxFoam: params.foam });
  const cd = cloudDrift(t, params);
  const ff = fireFlicker(t, { seed: params.seed, intensity: params.fire ?? 0 });
  const dc = dayCycle(t, { dayLength: params.dayLength, startPhase: params.startPhase });
  const windBase = clamp(params.wind ?? 0.45, 0, 1);
  return {
    wind: wf.speed,
    gust: wf.gust * windBase,
    waterLevel: wv.level,
    wavePhase: ((wf.phase % TAU) + TAU) % TAU,
    cloudDrift: cd.offsets[0] ?? 0,
    lightFlicker: ff.level,
    sunAngle: dc.sunAngle,
    sunElev: dc.sunElev,
    rainAmt: clamp(params.rain ?? 0, 0, 1),
    snowAmt: clamp(params.snow ?? 0, 0, 1),
  };
}

/**
 * A data clip over environment channels — the EnvState twin of clips.ts'
 * ClipDef. Scalar tracks ONLY (every EnvState channel is a number),
 * evaluated with clips' own semantics: poseTrack hold-then-move keys,
 * EASINGS by name, clipLocalTime loop mapping (none/wrap/pingpong).
 */
export interface EnvClipDef {
  id: string;
  duration: number;
  loop?: LoopMode;
  tracks: Array<{ kind: 'scalar'; field: EnvField; keys: ScalarKey[] }>;
}

/** evalEnvClip(def, t) — the clip's channel overrides at local time t. Pure. */
export function evalEnvClip(def: EnvClipDef, t: number): Partial<EnvState> {
  const lt = clipLocalTime({ id: def.id, duration: def.duration, loop: def.loop, tracks: [] }, t);
  const out: Partial<EnvState> = {};
  for (const track of def.tracks) {
    if (!track.keys || track.keys.length === 0) continue;
    const sorted = [...track.keys].sort((a, b) => a[0] - b[0]);
    const pk: PoseKey[] = sorted.map((k) => [k[0], k[1], k[2], EASINGS[k[3] ?? 'smootherstep']]);
    out[track.field] = poseTrack(pk, lt);
  }
  return out;
}

/** envClipState(def, t, params) — envStateAt with the clip layered over it (clip wins per channel). */
export function envClipState(def: EnvClipDef, t: number, params: EnvParams = {}): EnvState {
  return { ...envStateAt(t, params), ...evalEnvClip(def, t) };
}

/** Linear blend of two EnvStates — for crossfading weather between shots. */
export function blendEnvStates(a: EnvState, b: EnvState, w: number): EnvState {
  const k = clamp(w, 0, 1);
  const out = {} as EnvState;
  (Object.keys(a) as EnvField[]).forEach((f) => { out[f] = lerp(a[f], b[f], k); });
  return out;
}
