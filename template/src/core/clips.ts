// clips.ts — v6 clip + track contracts (Phase 1, Agents 09+10 seat P1-C).
//
// CONTRACT — read this before building on this file.
// Phase 2 seats (09 clip library, 10 controller implementation, 11 locomotion)
// MAY RELY ON everything exported here and MUST NOT change the semantics below
// without a phase-gate note in findings6 (integrator + Agent 01 arbitration).
//
// SEAM S1 (ADR-1): a clip evaluates, at a clip-local time t, into a
// Partial<ToonState> — the same currency poses.ts already deals in — and a
// shot still ends with exactly ONE toon.set(merged) per character per frame.
// Layer precedence is fixed (LAYER_ORDER): base pose → locomotion → action
// clip → acting track → face track; mergePartials applies it left-to-right,
// later layers win. With zero v6 layers active the merged object is the v5
// object, so v5 projects render identically BY CONSTRUCTION.
//
// DETERMINISM (Hard Law 3): every function here is pure and stateless.
// evalClip(def, t) reads only (def, t, params) — no previous-frame state, no
// accumulation, no Date/Math.random. Evaluating t=3.0 then t=1.0 yields
// exactly what a fresh evaluation at t=1.0 yields (unit-proven in
// p1c-tests/clips.test.mjs). Keys are copied and sorted by the evaluator
// (moodCue precedent, motion.ts:438); inputs are never mutated and returned
// objects never alias input arrays.
//
// CHANNELS — interpolation is defined per ToonState field by VALUE SHAPE,
// fenced against ToonState's [key: string]: unknown escape hatch (W4):
//   numeric  (blink, talk, sweat, phase, lean, bob, squash, headTilt,
//             headTurn, camPitch, sitOn, sitDrop — and `tears` when both
//             endpoints are numbers): lerped through the segment's easing.
//             NOTE: author `sitOn` (metres, what a human means); `sitDrop`
//             is the stage-unit field Toon#set derives — clips keying it
//             directly fight the conversion.
//             NOTE: `phase` is an angle in radians owned by walkPhase's
//             distance law (motion.ts:229); it lerps linearly like any
//             scalar, so keying it across a wrap spins backwards — clip
//             authors should drive phase via locomotion, not keyframes.
//   tuple    (look, armL, armR — [number, number]): lerped componentwise.
//   discrete (mood, legs, flip, holdL, holdR, tears otherwise, and ANY
//             other key): never interpolated. Inside a state track a
//             discrete field keeps its accumulated value through the move
//             window and STEPS at the incoming key's time — moodCue's
//             semantics (motion.ts:438), because drawFace cannot blend a
//             brow path into a spiral eye.
// Scalar tracks are FENCED at the type level: `field` is the NumericField
// union, so a typo'd or discrete field name is a compile error, not a
// silently-dropped channel. (JSON-authored defs are fenced by the Phase 1
// JSON schemas, Agent 03.)
//
// EASINGS: EaseName is a CLOSED set naming functions that already exist —
// eo/eio/eob from lib.ts, smootherstep/anticipate/overshoot/snap/softLand
// from motion.ts — plus 'linear', the identity u↦u those modules use
// unnamed (e.g. crane's raw-k lerps). EASINGS maps each name to the actual
// function; nothing is re-implemented here. Like poseTrack, the evaluator
// clamps u to [0,1] before easing and NEVER clamps the curve's output:
// anticipate dips below 0 and overshoot exceeds 1 BY DESIGN (motion.ts:57).
//
// PARAMS (brief Rule 5): ClipDef.params DECLARES the customisation surface
// (def/min/max/unit) for discovery + recipes. Evaluation honours exactly
// ONE generic param: `speed` (time scale, applied before loop/clamp,
// clamped to its declared range). All other declared params are metadata
// for data-form clips — a data track's values are literals and cannot read
// them; param-driven behaviour belongs to hand-written ClipFns (Phase 2,
// Agent 09), which receive the resolved params record. resolveClipParams
// is the shared resolver (defaults applied, ranges clamped).
//
// ROOT MOTION + EVENTS: rootMotion is descriptive metadata tying a clip to
// walkPhase's distance law — ToonState carries no position (position is
// toon.at(), the shot's job), so evalClip does not apply it; Agent 11's
// locomotion turns the declaration into phase/position. events are typed
// here but compiling them to Cue[] is the recipe/shots seam (S3), not this
// file's job.
import { clamp, eo, eio, eob, lerp } from './lib';
import { anticipate, overshoot, poseTrack, smootherstep, snap, softLand } from './motion';
import type { PoseKey } from './motion';
import type { Mood, ToonState } from './toon';

/** The S1 layer precedence (ADR-1), as data: merge in this order, later wins. */
export const LAYER_ORDER = ['base', 'locomotion', 'action', 'acting', 'face'] as const;
export type ClipLayer = (typeof LAYER_ORDER)[number];

/** Closed easing-name set — every name resolves to an existing lib/motion function. */
export type EaseName = 'linear' | 'smootherstep' | 'eo' | 'eio' | 'eob' | 'anticipate' | 'overshoot' | 'snap' | 'softLand';
export const EASINGS: Record<EaseName, (u: number) => number> = {
  linear: (u) => u,
  smootherstep,
  eo,
  eio,
  eob,
  anticipate,
  overshoot,
  snap,
  softLand,
};

/** ToonState fields a scalar track may drive — the numeric channels. */
export type NumericField = 'blink' | 'talk' | 'sweat' | 'phase' | 'lean' | 'bob' | 'squash'
  | 'headTilt' | 'headTurn' | 'camPitch' | 'sitOn' | 'sitDrop';

/**
 * One scalar keyframe: [time, value, moveSecs?, ease?]. The shape is
 * motion.ts's PoseKey VERBATIM except element 4: PoseKey carries the curve
 * FUNCTION; a serialisable ClipDef cannot, so it carries the curve's NAME
 * (EaseName). Semantics are poseTrack's exactly: the move INTO this key
 * runs over moveSecs (default 0.35), ENDING at this key's time, eased by
 * this key's curve (default smootherstep); the value holds before that.
 */
export type ScalarKey = readonly [number, number, number?, EaseName?];

/** One state-track keyframe: a whole Partial<ToonState> arriving at time t. */
export interface StateKey {
  t: number;
  state: Partial<ToonState>;
  /** seconds the move INTO this key takes (default 0.35, poseTrack's default) */
  moveSecs?: number;
  /** easing for the move INTO this key (default 'smootherstep') */
  ease?: EaseName;
}

/**
 * One face-track keyframe. mood steps AT the key time (moodCue semantics).
 * look/blink, when present, are HELD values from the latest key at or
 * before t — deliberately NOT moodCue's blink-mask triangle: masked mood
 * swaps remain moodCue's job (motion.ts:438); a face track is the held
 * facial state a controller can sit in.
 */
export interface FaceKey {
  t: number;
  mood: Mood;
  look?: [number, number];
  blink?: number;
}

export type Track =
  | { kind: 'state'; keys: StateKey[] }
  | { kind: 'scalar'; field: NumericField; keys: ScalarKey[] }
  | { kind: 'face'; keys: FaceKey[] };

export interface ClipParamDef { def: number; min?: number; max?: number; unit?: string }

/** A timed event marker; compiled to Cue[] by the recipe/shots seam (S3), not here. */
export interface ClipEvent { t: number; cue: string; gain?: number }

/**
 * Declared root motion (metadata only — see header). `stride` ties a
 * forward clip to walkPhase(distance, stride): phase is derived from
 * DISTANCE, never from t (motion.ts:229).
 */
export interface RootMotionDef { kind: 'none' | 'forward' | 'arc' | 'path'; stride?: number }

export type LoopMode = 'none' | 'wrap' | 'pingpong';

export interface ClipDef {
  id: string;
  /** clip-local duration in seconds at speed 1 */
  duration: number;
  loop?: LoopMode;
  rootMotion?: RootMotionDef;
  tracks: Track[];
  events?: ClipEvent[];
  params?: Record<string, ClipParamDef>;
}

/** The S1 currency: a clip as a pure function of local time (+ params). */
export type ClipFn = (t: number, params?: Record<string, number>) => Partial<ToonState>;

// ---------------------------------------------------------------------------
// Evaluation
// ---------------------------------------------------------------------------

function isNum(v: unknown): v is number {
  return typeof v === 'number';
}
function isTuple(v: unknown): v is [number, number] {
  return Array.isArray(v) && v.length === 2 && typeof v[0] === 'number' && typeof v[1] === 'number';
}

/**
 * mergePartials(...layers) — the S1 merge: pure, inputs unmutated, tuple
 * values copied (no aliasing). Precedence is uniform LAST-WINS for every
 * field actually present in a later layer — numeric fields are overridden
 * (not added, not maxed) and discrete fields (mood/legs/…) are last-wins;
 * that uniformity IS the seam rule. A key explicitly set to `undefined`
 * counts as ABSENT: it never erases an earlier layer's value. Unknown
 * (escape-hatch) keys pass through untouched — the shot's cache-busting
 * keys ride the same set() call; clips should not author them.
 */
export function mergePartials(...layers: Array<Partial<ToonState> | undefined | null>): Partial<ToonState> {
  const out: Record<string, unknown> = {};
  for (const layer of layers) {
    if (!layer) continue;
    for (const k of Object.keys(layer)) {
      const v: unknown = layer[k];
      if (v === undefined) continue;
      out[k] = Array.isArray(v) ? [...v] : v;
    }
  }
  return out as Partial<ToonState>;
}

/**
 * blendPartials(from, to, w) — crossfade of two evaluated partials, the
 * merge the controller protocol (controller.ts) blends with. w is the
 * INCOMING (`to`) weight, already eased by the caller: w=0 → from's values,
 * w=1 → to's values. Numeric/tuple fields present on both sides lerp;
 * everything else (discrete fields, one-sided fields) switches at the
 * midpoint w >= 0.5 — the classic crossfade cut, which the incoming clip
 * can mask with a blink if it authors one. Pure; inputs unmutated.
 *
 * PHASE IS THE ONE EXCEPTION (v7 P3, b2-12 G4/P6): `phase` is an angle
 * (radians, mod 2π), and a plain lerp across the 0/2π seam sweeps the
 * long way round — blending walk→run as phase crosses the wrap spun the
 * legs backwards through almost a full cycle over a 0.18 s crossfade.
 * Phase therefore blends along the SHORTEST ARC: the result travels
 * from a to the representative of b nearest a, so the total sweep is
 * at most π and both endpoints are exact as DRAWN states (a at w=0;
 * a + shortestDelta ≡ b (mod 2π) at w=1 — every consumer of phase,
 * the leg painter and gaitSweep included, is 2π-periodic). Shortest-arc
 * was chosen over incoming-wins (phase excluded, stepping at w >= 0.5)
 * because a step pops the feet by up to π mid-crossfade — the exact
 * discontinuity a crossfade exists to hide — while the arc keeps both
 * live clip evaluations (control.ts's LIVE FROM-SIDE) in motion.
 * Wrap-boundary proof: tests/10 (P3-14 section).
 */
export function blendPartials(from: Partial<ToonState>, to: Partial<ToonState>, w: number): Partial<ToonState> {
  const k = clamp(w, 0, 1);
  const out: Record<string, unknown> = {};
  const keys = new Set([...Object.keys(from), ...Object.keys(to)]);
  for (const key of keys) {
    const a: unknown = from[key];
    const b: unknown = to[key];
    if (a === undefined && b === undefined) continue;
    if (isNum(a) && isNum(b)) {
      if (key === 'phase') {
        // shortest arc: delta in (-π, π], result = a + delta·k
        const delta = Math.atan2(Math.sin(b - a), Math.cos(b - a));
        out[key] = a + delta * k;
        continue;
      }
      out[key] = lerp(a, b, k); continue;
    }
    if (isTuple(a) && isTuple(b)) { out[key] = [lerp(a[0], b[0], k), lerp(a[1], b[1], k)]; continue; }
    const pick = k >= 0.5 ? b : a;
    if (pick !== undefined) out[key] = Array.isArray(pick) ? [...pick] : pick;
  }
  return out as Partial<ToonState>;
}

/** resolveClipParams(def, params) — declared defaults applied, ranges clamped. */
export function resolveClipParams(def: ClipDef, params?: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  if (def.params) {
    for (const [name, d] of Object.entries(def.params)) {
      let v = params?.[name] ?? d.def;
      if (d.min !== undefined) v = Math.max(d.min, v);
      if (d.max !== undefined) v = Math.min(d.max, v);
      out[name] = v;
    }
  }
  if (params) {
    for (const [name, v] of Object.entries(params)) {
      if (!(name in out)) out[name] = v;
    }
  }
  return out;
}

/**
 * The local-time mapping, by loop mode. `t` is clip-local seconds AFTER
 * the speed scale. duration <= 0 is a def error; evaluation maps it to
 * local 0 (first-key state) rather than producing NaN.
 *   none:     clamp to [0, duration] — after the end, the last state
 *             holds forever (poseTrack's outro behaviour).
 *   wrap:     t mod duration, negative-safe; t == duration IS t == 0.
 *   pingpong: triangle wave of period 2·duration.
 */
export function clipLocalTime(def: ClipDef, t: number): number {
  const d = def.duration;
  if (!(d > 0)) return 0;
  switch (def.loop ?? 'none') {
    case 'wrap':
      return ((t % d) + d) % d;
    case 'pingpong': {
      const p = d * 2;
      const m = ((t % p) + p) % p;
      return m <= d ? m : p - m;
    }
    default:
      return clamp(t, 0, d);
  }
}

function evalScalarTrack(field: NumericField, keys: ScalarKey[], t: number): Partial<ToonState> {
  if (!keys || keys.length === 0) return {};
  // Sorted copy (ClipDef is data; poseTrack trusts author order, a data
  // format must not). Ease names resolve to the real functions so the
  // semantics are poseTrack's own code, not a re-implementation.
  const sorted = [...keys].sort((a, b) => a[0] - b[0]);
  const pk: PoseKey[] = sorted.map((k) => [k[0], k[1], k[2], EASINGS[k[3] ?? 'smootherstep']]);
  return { [field]: poseTrack(pk, t) };
}

function evalStateTrack(keys: StateKey[], t: number): Partial<ToonState> {
  if (!keys || keys.length === 0) return {};
  const sorted = [...keys].sort((a, b) => a.t - b.t);
  if (t < sorted[0].t) return mergePartials(sorted[0].state);
  // j = the incoming key: the first key strictly after t. Its move window
  // is [key.t - moveSecs, key.t]; the floor is the accumulated merge of
  // every earlier key's state (a field set once persists until a later
  // key changes it — Partial semantics, the only usable reading).
  let j = sorted.findIndex((k) => k.t > t);
  if (j === -1) j = sorted.length;
  if (j >= sorted.length) return mergePartials(...sorted.map((k) => k.state));
  const inc = sorted[j];
  const acc = mergePartials(...sorted.slice(0, j).map((k) => k.state));
  const moveSecs = inc.moveSecs ?? 0.35;
  const moveStart = inc.t - moveSecs;
  if (t < moveStart) return acc;
  const u = moveSecs > 0 ? clamp((t - moveStart) / moveSecs) : 1;
  const e = EASINGS[inc.ease ?? 'smootherstep'](u);
  const accRec = acc as Record<string, unknown>;
  const out: Record<string, unknown> = { ...accRec };
  const incRec = inc.state as Record<string, unknown>;
  for (const f of Object.keys(incRec)) {
    const nv: unknown = incRec[f];
    if (nv === undefined) continue;
    const av: unknown = accRec[f];
    if (isNum(av) && isNum(nv)) out[f] = lerp(av, nv, e);
    else if (isTuple(av) && isTuple(nv)) out[f] = [lerp(av[0], nv[0], e), lerp(av[1], nv[1], e)];
    // else discrete or one-sided: keeps the floor value through the window
    // and steps at the key time (a later evaluation's floor includes it).
  }
  return out as Partial<ToonState>;
}

function evalFaceTrack(keys: FaceKey[], t: number): Partial<ToonState> {
  if (!keys || keys.length === 0) return {};
  const sorted = [...keys].sort((a, b) => a.t - b.t);
  const out: Partial<ToonState> = {};
  const apply = (k: FaceKey) => {
    out.mood = k.mood;
    if (k.look !== undefined) out.look = [k.look[0], k.look[1]];
    if (k.blink !== undefined) out.blink = k.blink;
  };
  apply(sorted[0]); // before the first key, the first face holds (poseTrack precedent)
  for (const k of sorted) {
    if (k.t > t) break;
    apply(k);
  }
  return out;
}

/** Evaluate ONE track at an already loop-mapped local time. */
export function evalTrack(track: Track, localT: number): Partial<ToonState> {
  switch (track.kind) {
    case 'scalar': return evalScalarTrack(track.field, track.keys, localT);
    case 'state': return evalStateTrack(track.keys, localT);
    case 'face': return evalFaceTrack(track.keys, localT);
  }
}

/**
 * evalClip(def, t, params) — THE clip evaluator. Pure and stateless.
 * t is clip-local seconds (the caller subtracts the clip's start). The
 * `speed` param (default 1, or the declared params.speed.def) scales t
 * before the loop mapping. Tracks evaluate in array order and merge via
 * mergePartials — within a clip, LATER TRACKS WIN, so author order is
 * precedence (convention: scalar/state tracks first, face track last).
 */
export function evalClip(def: ClipDef, t: number, params?: Record<string, number>): Partial<ToonState> {
  const resolved = resolveClipParams(def, params);
  const speed = Number.isFinite(resolved.speed) ? resolved.speed : 1;
  const lt = clipLocalTime(def, t * speed);
  let out: Partial<ToonState> = {};
  for (const track of def.tracks) out = mergePartials(out, evalTrack(track, lt));
  return out;
}

/** clipFn(def) — adapt a data ClipDef to the ClipFn currency (S1). */
export function clipFn(def: ClipDef): ClipFn {
  return (t, params) => evalClip(def, t, params);
}
