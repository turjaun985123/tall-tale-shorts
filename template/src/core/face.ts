// ─────────────────────────────────────────────────────────────────────────────
// face.ts — reusable FACIAL ANIMATION for the Tall Tale engine (v6, Agent 16).
//
// Everything here is a ClipFn factory or a pure helper over the face channels
// that ALREADY exist in ToonState (toon.ts) — this module renders nothing and
// edits nothing. The channels, exactly as drawFace/drawHeadPart consume them:
//
//   mood      one of the 19 Mood values; selects mouth + brow + eye style.
//   look      [dx, dy], each −1..1 — pupil offset (eye(): px = x + lx·9,
//             py = y + ly·8; shock/awe use gain 8). INERT for the arc-eye
//             moods (happy/laugh/relieved draw arcs, no pupils) and for
//             dizzy (spirals). Documented per-helper below.
//   blink     0..1 — >0.6 draws the closed-lid line; below that it squeezes
//             the pupil ellipse (ry · (1 − bl·0.6)).
//   headTurn  −1..1 — shifts the face features sideways (drawHeadPart:
//             turn·30 stage units; eye spacing compresses by 0.18·|turn|).
//             There is NO head-pitch channel: vertical gaze is pupils only.
//   headTilt  degrees, + tips the head top toward screen-right.
//   squash    the whole-figure anticipation dip moodCue pairs with swaps.
//   talk / tears / sweat — owned by talkTrack / story code, not by this file.
//
// THE TWO LAWS this module is built under:
//  1. P1-C's blink rule: in a face TRACK, blink is a HELD value — a face key
//     either authors a held blink or none. A blink MASK (the triangle that
//     peaks at exactly 1 on a mood swap) is moodCue's mechanism; it lives in
//     ClipFns (expressionTrack / expressionBlend / browEmphasis below) and,
//     in the data form (expressionDef), on a SCALAR blink track — never as a
//     triangle inside a face track.
//  2. Determinism: every helper is a pure function of (t, params, anchors).
//     No clocks, no accumulation, no Math.random — the seeded cadence walks a
//     hash (lib.rnd), so evaluating t=3 then t=1 gives the same values as a
//     fresh t=1. The unit tests prove it.
//
// REUSE (library-first): moodCue's mask math is generalised, not forked —
// expressionTrack at accent 1 reproduces moodCue BIT-FOR-BIT (tested against
// the real import). gazePursuit's head runs on clips.evalTrack scalar tracks. The blink
// cadence keeps blinkDirector's doctrine (irregular 2.2–4.6 s intervals,
// ~0.15 s blinks) in a smooth clip form. Easings come from clips.EASINGS.
//
// HONEST LIMITS (also in the findings): the brow is NOT a state channel —
// drawFace derives it from mood alone — so browEmphasis can only work through
// mood swaps + accent, never a continuous brow raise. gazeAt documents its
// own profile-angle limits. Where a helper cannot do something, it says so
// here rather than faking a channel.
// ─────────────────────────────────────────────────────────────────────────────

import { clamp, lerp, rnd } from './lib';
import { EASINGS, evalTrack, type ClipDef, type ClipFn, type EaseName, type ScalarKey } from './clips';
import { smootherstep, snap, type MoodKey, type Vec3Like } from './motion';
import { type Mood, type ToonState } from './toon';

// ═══════════════════════════════════════════════════════════════════════════
// shared internals
// ═══════════════════════════════════════════════════════════════════════════

type Look2 = [number, number];

const clampLook = (v: readonly number[]): Look2 => [clamp(v[0] ?? 0, -1, 1), clamp(v[1] ?? 0, -1, 1)];
const lerpLook = (a: Look2, b: Look2, u: number): Look2 => [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
const clampTurn = (v: number): number => clamp(v, -1, 1);

/** A key's head target: the authored headTurn, else the house derivation —
 *  the head takes a SHARE of the horizontal gaze (the eyes do the rest). */
const headTargetOf = (look: Look2, headTurn: number | undefined, headShare: number): number =>
  clampTurn(headTurn !== undefined ? headTurn : clamp(look[0], -1, 1) * headShare);

// ═══════════════════════════════════════════════════════════════════════════
// 1 · GAZE — keyed targets (gazeTrack) and continuous pursuit (gazePursuit)
// ═══════════════════════════════════════════════════════════════════════════
//
// Real gaze is two systems on two clocks: the EYES saccade (a near-instant
// jump, ~50–80 ms) and the HEAD follows slower, taking only part of the angle
// — the rest stays in the pupils. Both helpers model exactly that split with
// two independent time constants, so "look at the door, then at me" reads as
// a glance, not a camera pan of the whole face.

export interface GazeKey {
  /** stimulus time (clip-local seconds): the saccade STARTS here. */
  t: number;
  /** pupil target, each component −1..1 (clamped on ingestion). */
  look: [number, number];
  /** head target; omit to derive it from look[0] · headShare. */
  headTurn?: number;
}

export interface GazeOpts {
  /** eye move duration (saccade), seconds. Default 0.06. */
  saccadeSecs?: number;
  /** head move duration, seconds. Default 0.34. */
  headSecs?: number;
  /** the head starts moving this long after the saccade starts. Default 0.07. */
  headDelay?: number;
  /** derived-head share of look[0] when a key omits headTurn. Default 0.55. */
  headShare?: number;
  /** gaze held before the first key. Default: the first key's look. */
  fromLook?: [number, number];
  /** head held before the first key. Default: the first key's resolved target. */
  fromHeadTurn?: number;
  /** head easing (the eyes always snap — that IS the saccade). Default 'smootherstep'. */
  headEase?: EaseName;
}

interface GazeResolved { saccadeSecs: number; headSecs: number; headDelay: number; headShare: number; headEase: EaseName }

function resolveGazeOpts(opts: GazeOpts): GazeResolved {
  const g: GazeResolved = {
    saccadeSecs: opts.saccadeSecs ?? 0.06,
    headSecs: opts.headSecs ?? 0.34,
    headDelay: opts.headDelay ?? 0.07,
    headShare: clamp(opts.headShare ?? 0.55, 0, 1),
    headEase: opts.headEase ?? 'smootherstep',
  };
  if (!(g.saccadeSecs > 0) || !(g.headSecs > 0)) throw new Error('face: saccadeSecs/headSecs must be > 0');
  if (g.headDelay < 0) throw new Error('face: headDelay must be >= 0');
  return g;
}

/**
 * gazeTrack — keyed gaze targets with a saccade/head split.
 *
 * Each key is a stimulus: at key.t the EYES jump to key.look, arriving at
 * key.t + saccadeSecs (snap ease — fast out, hard settle). The HEAD starts at
 * key.t + headDelay and eases to its target over headSecs, so the eyes are
 * always on target before the head is. With default constants the eye lands
 * ~0.35 s before the head — that lag is the life in the move, and the unit
 * tests pin it.
 *
 * Key times are "move ENDS at the key" nowhere here — a gaze key is an event,
 * not a pose: the move starts AT the key (the scalar tracks'
 * convention is the other way round; gaze follows the stimulus, see reactCue).
 *
 * Simplification, stated: if a new stimulus lands mid-saccade, the new
 * saccade starts from the PREVIOUS KEY's target, not the mid-flight value.
 * At a 60 ms saccade the difference is sub-frame; purity beats the recursion.
 * Vertical gaze is pupils only (no head-pitch channel exists).
 */
export function gazeTrack(keys: GazeKey[], opts: GazeOpts = {}): ClipFn {
  if (!keys.length) throw new Error('face.gazeTrack: at least one key is required');
  const g = resolveGazeOpts(opts);
  const ks = [...keys].sort((a, b) => a.t - b.t).map((k) => ({ t: k.t, look: clampLook(k.look), head: headTargetOf(k.look, k.headTurn, g.headShare) }));
  const fromLook: Look2 = opts.fromLook ? clampLook(opts.fromLook) : ks[0].look;
  const fromHead = opts.fromHeadTurn !== undefined ? clampTurn(opts.fromHeadTurn) : ks[0].head;
  const headEase = EASINGS[g.headEase];
  return (t: number): Partial<ToonState> => {
    // eyes: walk the fired keys; each fired key retargets the saccade.
    let prevLook = fromLook, eye = fromLook;
    for (const k of ks) {
      if (t < k.t) break;
      const u = (t - k.t) / g.saccadeSecs;
      eye = u >= 1 ? k.look : lerpLook(prevLook, k.look, snap(u));
      prevLook = k.look;
    }
    // head: same walk on its own, later clock.
    let prevHead = fromHead, head = fromHead;
    for (const k of ks) {
      if (t < k.t + g.headDelay) break;
      const u = (t - k.t - g.headDelay) / g.headSecs;
      head = u >= 1 ? k.head : lerp(prevHead, k.head, headEase(clamp(u)));
      prevHead = k.head;
    }
    return { look: [eye[0], eye[1]], headTurn: head };
  };
}

export interface GazeTarget { look: [number, number]; headTurn?: number }
export type GazeTargetFn = (t: number) => GazeTarget;

export interface PursuitOpts extends GazeOpts {
  /** seconds between saccades — the eyes re-fixate on this grid.
   *  Default 0.3 (≈ real fixation cadence). */
  saccadeEvery?: number;
}

/**
 * gazePursuit — follow a MOVING target (a function of t) with stepped eyes.
 *
 * The eyes do not glide: they hold a fixation, then saccade to wherever the
 * target has got to, on a saccadeEvery grid — sample the target at grid
 * points, snap between them (the same quantisation reactCue's gaze drift
 * implies). The head follows the same samples smoothly via clips.evalTrack scalar tracks
 * (grid keys shifted by headDelay, moveSecs = headSecs), so a crossing
 * target reads as: eyes flick-flick-flick ahead, head cruising behind.
 *
 * Cost note: the head's key list is rebuilt per evaluation, bounded to the
 * current grid cell — O(t / saccadeEvery) scalar keys. Keep targetFn
 * cheap (a position lerp, not a scene query).
 */
export function gazePursuit(targetFn: GazeTargetFn, opts: PursuitOpts = {}): ClipFn {
  const g = resolveGazeOpts(opts);
  const every = opts.saccadeEvery ?? 0.3;
  if (!(every > 0)) throw new Error('face.gazePursuit: saccadeEvery must be > 0');
  const sample = (tt: number): { look: Look2; head: number } => {
    const s = targetFn(Math.max(0, tt));
    const look = clampLook(s.look);
    return { look, head: headTargetOf(look, s.headTurn, g.headShare) };
  };
  return (t: number): Partial<ToonState> => {
    const cell = Math.floor(t / every) * every;
    const prev = sample(cell - every), cur = sample(cell);
    const u = (t - cell) / g.saccadeSecs;
    const eye = u >= 1 ? cur.look : lerpLook(prev.look, cur.look, snap(u));
    // Scalar-track moves END at their key time, so a head key for grid point gg
    // sits at gg + headDelay + headSecs: the move starts at gg + headDelay,
    // exactly gazeTrack's convention (the head never anticipates a stimulus).
    const headKeys: ScalarKey[] = [];
    for (let gg = 0; gg <= cell + every + 1e-9; gg += every) {
      headKeys.push([gg + g.headDelay + g.headSecs, sample(gg).head, g.headSecs, g.headEase]);
    }
    const headTurn = evalTrack({ kind: 'scalar', field: 'headTurn', keys: headKeys }, t).headTurn ?? cur.head;
    return { look: [eye[0], eye[1]], headTurn };
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// 2 · GAZE MATH — gazeAt: aim a character's face at a world point
// ═══════════════════════════════════════════════════════════════════════════
//
// The engine's facing convention (Toon#face + drawHeadPart): the cut-out
// BILLBOARDS to the camera — its plane always yaws to face the camera — and
// "looking" is expressed inside that plane: headTurn shifts the features
// sideways, look moves the pupils. So a world target must be measured in
// CAMERA space relative to the head, not in character space:
//
//   head   = subject.pos + (0, subject.height · headFrac, 0)
//            (pos is the feet/base point shots pass to Toon#at; the head
//            centre sits ≈ 0.80 of the height above it — stage geometry:
//            feet y=1000, head centre y≈178 of the 1024-unit stage)
//   fwd    = normalize(cam.look − cam.pos); right = normalize(fwd × up);
//   upv    = right × fwd                       (camera basis)
//   d      = target − head;  x = d·right, y = d·upv, z = d·fwd
//   ax     = atan2(x, z)          (yaw of the target off the camera axis)
//   ay     = atan2(y, √(x²+z²))   (elevation)
//   headTurn = clamp(ax / 36°)                    (full turn at ±36°)
//   look[0]  = clamp((ax − headTurn·20°) / 10°)   (pupils take the remainder;
//              the head "covers" 20° of offset at full turn)
//   look[1]  = clamp(ay / 12°)                    (pupils only — no head pitch)
//
// LIMITS, honestly: the drawn face is a flat cut-out. headTurn compresses the
// eye spacing by at most 18% and shifts features by 30 stage units — beyond
// ≈ ±50° of yaw the read collapses (both eyes still face camera; there is no
// profile). For bigger angles, restage: flip the character, move the camera,
// or cheat the target nearer the axis. Vertical is weaker still: pupils
// saturate at ±12° and the head cannot nod. And for happy/laugh/relieved
// (arc eyes) and dizzy (spirals) the look channel draws nothing at all —
// gazeAt still returns the numbers, but only headTurn will read.

export interface GazeSubject {
  /** feet/base position — the point Toon#at places (group origin). */
  pos: Vec3Like;
  /** character height in metres (Toon look.height). Default 1.75. */
  height?: number;
}

export interface GazeCam {
  pos: Vec3Like;
  /** the point the camera looks at (ShotLook.look / camera target). */
  look: Vec3Like;
  /** vertical field of view, degrees (the engine camera's fov). Optional —
   *  only used for the inFrame report. */
  fov?: number;
  /** frame aspect w/h. Default: the render frame, 1080/1920. */
  aspect?: number;
}

export interface GazeAtOpts {
  /** head height as a fraction of subject height. Default 0.8. */
  headFrac?: number;
  /** yaw (deg) at which headTurn saturates. Default 36. */
  headDeg?: number;
  /** how much yaw (deg) a full headTurn accounts for. Default 20. */
  headCoverDeg?: number;
  /** horizontal pupil range (deg) beyond the head's share. Default 10. */
  pupilDeg?: number;
  /** vertical pupil range (deg). Default 12. */
  pupilUpDeg?: number;
}

export interface GazeResult {
  look: [number, number];
  headTurn: number;
  /** [yawDeg, elevationDeg] of the target off the camera axis, unclamped —
   *  read these to judge whether the face can sell the angle at all. */
  angleDeg: [number, number];
  /** true when the target is behind the camera plane through the head —
   *  the returned look/headTurn are saturated toward it; restage instead. */
  behind: boolean;
  /** present only when cam.fov was given: is the target inside the frame? */
  inFrame?: boolean;
  /** the world point the angles were measured from (the head centre). */
  head: Vec3Like;
}

const sub = (a: Vec3Like, b: Vec3Like): Vec3Like => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: Vec3Like, b: Vec3Like): number => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec3Like, b: Vec3Like): Vec3Like => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const norm = (a: Vec3Like): Vec3Like => { const n = Math.hypot(a.x, a.y, a.z) || 1; return { x: a.x / n, y: a.y / n, z: a.z / n }; };
const DEG = 180 / Math.PI;

export function gazeAt(subject: GazeSubject, target: Vec3Like, cam: GazeCam, opts: GazeAtOpts = {}): GazeResult {
  const height = subject.height ?? 1.75;
  const head: Vec3Like = { x: subject.pos.x, y: subject.pos.y + height * (opts.headFrac ?? 0.8), z: subject.pos.z };
  const headDeg = opts.headDeg ?? 36, cover = opts.headCoverDeg ?? 20;
  const pupilDeg = opts.pupilDeg ?? 10, pupilUpDeg = opts.pupilUpDeg ?? 12;
  const fwd = norm(sub(cam.look, cam.pos));
  let right = cross(fwd, { x: 0, y: 1, z: 0 });
  right = Math.hypot(right.x, right.y, right.z) < 1e-6 ? { x: 1, y: 0, z: 0 } : norm(right); // camera looking straight up/down
  const upv = cross(right, fwd);
  const d = sub(target, head);
  const dist = Math.hypot(d.x, d.y, d.z);
  if (dist < 1e-6) return { look: [0, 0], headTurn: 0, angleDeg: [0, 0], behind: false, head };
  const x = dot(d, right), y = dot(d, upv), z = dot(d, fwd);
  const ax = Math.atan2(x, z) * DEG;
  const ay = Math.atan2(y, Math.hypot(x, z)) * DEG;
  const headTurn = clamp(ax / headDeg, -1, 1);
  const look: [number, number] = [
    clamp((ax - headTurn * cover) / pupilDeg, -1, 1),
    clamp(ay / pupilUpDeg, -1, 1),
  ];
  const out: GazeResult = { look, headTurn, angleDeg: [ax, ay], behind: z <= 0, head };
  if (cam.fov !== undefined) {
    const tanV = Math.tan((cam.fov / DEG) / 2);
    const aspect = cam.aspect ?? 1080 / 1920;
    out.inFrame = z > 0 && Math.abs(x / z) <= tanV * aspect && Math.abs(y / z) <= tanV;
  }
  return out;
}

// ═══════════════════════════════════════════════════════════════════════════
// 3 · BLINK — seeded ambient cadence (blinkTrack) + anchor masks
// ═══════════════════════════════════════════════════════════════════════════
//
// blinkDirector (motion.ts) is the v5 ambient: an irregular square wave the
// shots max-merge by hand. blinkTrack is its clip-form sibling: the same
// doctrine — irregular intervals in the 2.2–4.6 s band, a ~0.15 s blink —
// but as a SMOOTH eyelid value (trapezoid: ramp, closed plateau, ramp) that
// a layer stack can carry, with two things the square wave cannot express:
// a rate (nervous characters blink faster) and anchors (blink exactly ON a
// story beat — the mask convention moodCue established: the value is 1 AT
// the anchor, not near it). Do not stack blinkTrack and blinkDirector on one
// character in one shot unless you combine them with combineFace on purpose.

export interface BlinkOpts {
  /** cadence seed — any number; the pattern is a hash walk, so nearby seeds
   *  give unrelated patterns. Default 1. */
  seed?: number;
  /** blink-rate multiplier (intervals ÷ rate). 1 = natural, 1.6 = anxious,
   *  0.6 = drowsy. Clamped to [0.25, 4]. Default 1. */
  rate?: number;
  /** seconds the eyelid stays fully closed (the plateau where blink == 1).
   *  Default 0.07. */
  closed?: number;
  /** seconds of ramp on each side of the plateau. Default 0.045. */
  edge?: number;
  /** extra blink anchors (clip-local seconds): a blink peaking exactly AT
   *  each anchor, max-merged over the ambient cadence. */
  anchors?: number[];
}

const BLINK_MIN_IV = 2.2, BLINK_MAX_IV = 4.6; // blinkDirector's cadence band

/** one blink's value at offset dt from its centre: 1 across the plateau,
 *  smootherstep ramps outside it. Pure shape — shared by every blink here. */
function blinkShape(dt: number, closed: number, edge: number): number {
  const a = Math.abs(dt), half = closed / 2;
  if (a <= half) return 1;
  if (a >= half + edge) return 0;
  return 1 - smootherstep((a - half) / edge);
}

function resolveBlinkShape(opts: BlinkOpts): { closed: number; edge: number } {
  const closed = opts.closed ?? 0.07, edge = opts.edge ?? 0.045;
  if (!(closed > 0) || !(edge > 0)) throw new Error('face: blink closed/edge must be > 0');
  return { closed, edge };
}

/** blinkOnAnchors — ONLY the anchor blinks (no ambient cadence): a blink
 *  peaking at exactly 1 at each anchor time. The beat-blink half of
 *  blinkTrack, for shots that drive their own ambient elsewhere. */
export function blinkOnAnchors(anchors: number[], opts: BlinkOpts = {}): ClipFn {
  const { closed, edge } = resolveBlinkShape(opts);
  const as = [...anchors].sort((a, b) => a - b);
  return (t: number): Partial<ToonState> => {
    let blink = 0;
    for (const a of as) blink = Math.max(blink, blinkShape(t - a, closed, edge));
    return { blink };
  };
}

export function blinkTrack(opts: BlinkOpts = {}): ClipFn {
  const { closed, edge } = resolveBlinkShape(opts);
  const seed = opts.seed ?? 1;
  const rate = clamp(opts.rate ?? 1, 0.25, 4);
  const anchors = opts.anchors ? [...opts.anchors].sort((a, b) => a - b) : [];
  const interval = (i: number): number => (BLINK_MIN_IV + rnd(seed * 977 + i * 131) * (BLINK_MAX_IV - BLINK_MIN_IV)) / rate;
  return (t: number): Partial<ToonState> => {
    let blink = 0;
    // walk the cadence: centres are cumulative intervals from t=0. The walk
    // is the same from any t (pure hash), it just runs longer for late t.
    let centre = interval(0);
    for (let i = 1; centre <= t + closed / 2 + edge; i++) {
      blink = Math.max(blink, blinkShape(t - centre, closed, edge));
      centre += interval(i);
    }
    for (const a of anchors) blink = Math.max(blink, blinkShape(t - a, closed, edge));
    return { blink };
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// 4 · EXPRESSION — masked mood swaps (moodCue, generalised)
// ═══════════════════════════════════════════════════════════════════════════
//
// moodCue established the engine's expression grammar: a mood change is
// hidden inside a blink — the mask triangle peaks at blink == 1 EXACTLY on
// the swap, with a small squash dip (−0.02) and head-tilt lift (+2°) as the
// anticipation/follow-through accent. expressionTrack is that grammar as a
// reusable clip: same math (at accent 1 it reproduces moodCue bit-for-bit —
// tested), plus an accent scale for quieter/louder swaps and optional HELD
// look/blink values on the beats (face-key semantics: a held value is a
// state, never a mask — P1-C's rule).

export interface FaceBeat {
  t: number;
  mood: Mood;
  /** this swap's mask width in seconds (the full triangle). Default 0.16. */
  maskSecs?: number;
  /** HELD pupil value from this beat on (a state, not a mask). */
  look?: [number, number];
  /** HELD blink value from this beat on (a state — for a mask, use the
   *  swap itself; a held blink is for winks and long closes). */
  blink?: number;
}

/** a beat, or moodCue's own tuple form [t, mood, maskSecs?] verbatim. */
export type ExpressionKey = FaceBeat | MoodKey;

export interface ExpressionOpts {
  /** scales the swap accents (squash/headTilt) — 1 is moodCue's stock
   *  grammar, 0 is a bare masked swap, up to ~2 for a double-take.
   *  Default 1. */
  accent?: number;
  /** default mask width when a beat doesn't carry one. Default 0.16. */
  maskSecs?: number;
}

interface NormBeat { t: number; mood: Mood; maskSecs?: number; look?: Look2; blink?: number }

function normBeats(keys: ExpressionKey[], who: string): NormBeat[] {
  if (!keys.length) throw new Error(`face.${who}: at least one key is required`);
  const isTuple = (k: ExpressionKey): k is MoodKey => Array.isArray(k);
  return keys
    .map((k): NormBeat => isTuple(k)
      ? { t: k[0], mood: k[1], maskSecs: k[2] }
      : { t: k.t, mood: k.mood, maskSecs: k.maskSecs, look: k.look ? clampLook(k.look) : undefined, blink: k.blink !== undefined ? clamp(k.blink) : undefined })
    .sort((a, b) => a.t - b.t);
}

/** The masked-swap evaluator — moodCue's exact arithmetic, with the accent
 *  scaled. blink here is the MASK (peaks at 1 on each swap after the first
 *  beat), max-merged over any HELD blink the beats author. */
function evalMaskedBeats(beats: NormBeat[], t: number, accent: number, defaultMask: number): Partial<ToonState> {
  let mood: Mood = beats[0].mood;
  let blink = 0, squash = 0, headTilt = 0;
  let look: Look2 | undefined, heldBlink: number | undefined;
  for (let i = 0; i < beats.length; i++) {
    const b = beats[i];
    if (t >= b.t) {
      mood = b.mood;
      if (b.look) look = b.look;
      if (b.blink !== undefined) heldBlink = b.blink;
    }
    if (i > 0) {
      const half = (b.maskSecs ?? defaultMask) / 2;
      const dt = t - b.t;
      if (Math.abs(dt) <= half) {
        const m = 1 - Math.abs(dt) / half;
        blink = Math.max(blink, m);
        squash = Math.min(squash, -0.02 * accent * m);
        headTilt = Math.max(headTilt, 2 * accent * m);
      }
    }
  }
  const out: Partial<ToonState> = { mood, blink: Math.max(blink, heldBlink ?? 0), squash, headTilt };
  if (look) out.look = [look[0], look[1]];
  return out;
}

export function expressionTrack(keys: ExpressionKey[], opts: ExpressionOpts = {}): ClipFn {
  const beats = normBeats(keys, 'expressionTrack');
  const accent = opts.accent ?? 1, defaultMask = opts.maskSecs ?? 0.16;
  return (t: number): Partial<ToonState> => evalMaskedBeats(beats, t, accent, defaultMask);
}

/** expressionBlend — the two-mood case of expressionTrack: hold `from`,
 *  swap to `to` inside a blink mask at time `at`. Endpoints are PURE: well
 *  before `at` the value is exactly { mood: from, blink 0, squash 0,
 *  headTilt 0 }; well after, exactly `to` with zeros (tested). */
export function expressionBlend(from: Mood, to: Mood, at: number, opts: ExpressionOpts & { maskSecs?: number } = {}): ClipFn {
  return expressionTrack([{ t: 0, mood: from }, { t: at, mood: to, maskSecs: opts.maskSecs }], opts);
}

/**
 * expressionDef — expressionTrack as DATA (a clips.ClipDef), for recipes and
 * the clip library. Same grammar, decomposed the way P1-C's model requires:
 *   · the moods (and any held look/blink) step on a FACE track — held values
 *     only, no masks in face keys;
 *   · each swap's blink triangle lives on a SCALAR blink track (keys
 *     [t−h, 0], [t, 1, h, 'linear'], [t+h, 0, h, 'linear'] — the scalar
 *     evaluator's move-into-key timing reproduces moodCue's linear triangle
 *     exactly);
 *   · squash / headTilt accents ride their own scalar tracks the same way.
 * Evaluated through evalClip it matches the ClipFn form to float precision
 * (tested) — with ONE stated exception: a beat that authors a HELD blink
 * loses it here, because the scalar blink track overwrites the face track's
 * blink in merge order. Held blink + masks together = the ClipFn form.
 * Dense swaps (closer than one mask width) throw: their triangles would
 * interleave unsorted — use the ClipFn form, which max-merges them.
 */
export function expressionDef(keys: ExpressionKey[], opts: ExpressionOpts & { id?: string; duration?: number } = {}): ClipDef {
  const beats = normBeats(keys, 'expressionDef');
  const accent = opts.accent ?? 1, defaultMask = opts.maskSecs ?? 0.16;
  const tri = (peak: number): ScalarKey[] => {
    const out: ScalarKey[] = [[0, 0, 0]];
    let prevFall = -Infinity;
    for (let i = 1; i < beats.length; i++) {
      const b = beats[i], h = (b.maskSecs ?? defaultMask) / 2;
      if (b.t - h < prevFall) throw new Error(`face.expressionDef: swaps at ${beats[i - 1].t}s and ${b.t}s are closer than one mask width — use expressionTrack (the ClipFn form) for dense swaps`);
      if (b.t - h > 0) out.push([b.t - h, 0, 0]);
      out.push([b.t, peak, h, 'linear'], [b.t + h, 0, h, 'linear']);
      prevFall = b.t + h;
    }
    return out;
  };
  return {
    id: opts.id ?? 'expression',
    duration: opts.duration ?? beats[beats.length - 1].t + 1,
    tracks: [
      { kind: 'face', keys: beats.map((b) => ({ t: b.t, mood: b.mood, ...(b.look ? { look: b.look } : {}), ...(b.blink !== undefined ? { blink: b.blink } : {}) })) },
      { kind: 'scalar', field: 'blink', keys: tri(1) },
      { kind: 'scalar', field: 'squash', keys: tri(-0.02 * accent) },
      { kind: 'scalar', field: 'headTilt', keys: tri(2 * accent) },
    ],
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// 5 · BROWS — browEmphasis, browTrack, and the state of the brow
// ═══════════════════════════════════════════════════════════════════════════
//
// THE BROW CHANNEL LANDED in v6 CLOSE (Agent 07, p7-07 seam c — this
// section's own integration note, filed when there was none): drawFace
// now adds state browLift / browTilt AFTER the mood's per-side brow, so
// a shot can raise or tilt the brows against ANY held mood — browTrack
// below keys those channels directly. browEmphasis remains for the
// other job: making the brow CHANGE read — dip to a relaxed mood, then
// blink-mask back into the strong-brow mood with a louder accent. A held
// offset and a visible change are different beats; use the one the story
// means. BROW_TABLE is the ground truth both work from, copied from
// drawFace so authors can see what a mood's brow actually does before
// reaching for either — including the moods whose brows are ASYMMETRIC
// per side (a code override in drawFace): both tools preserve the
// asymmetry, because the asymmetry IS the read (a puzzled one-brow raise
// can't be made "both brows, but more").

export interface BrowRow { lift: number; tilt: number; note?: string }

/** [lift, tilt] per mood, copied from toon.ts drawFace (tilt > 0 = the inner
 *  end lower). Per-side overrides in the renderer are noted, not flattened. */
export const BROW_TABLE: Record<Mood, BrowRow> = {
  neutral: { lift: 4, tilt: 0 },
  smug: { lift: -8, tilt: 10, note: 'asymmetric in the renderer: one brow lifts to 16/−4' },
  happy: { lift: 8, tilt: 0 },
  laugh: { lift: 10, tilt: 0 },
  shock: { lift: 24, tilt: 0 },
  worried: { lift: 10, tilt: -16 },
  angry: { lift: -10, tilt: 22 },
  sad: { lift: 8, tilt: -18 },
  sly: { lift: -6, tilt: 12, note: 'asymmetric in the renderer: one brow lifts to 16/−4' },
  proud: { lift: 6, tilt: 4 },
  tired: { lift: -2, tilt: 0 },
  dizzy: { lift: 14, tilt: 0, note: 'the spiral eyes are the read — the brow barely registers' },
  determined: { lift: -4, tilt: 16 },
  embarrassed: { lift: 12, tilt: -10 },
  awe: { lift: 26, tilt: 0 },
  suspicious: { lift: -2, tilt: 6, note: 'asymmetric in the renderer: one brow lifts to 18/−6, and one eye is drawn as a slit' },
  relieved: { lift: 14, tilt: -4 },
  puzzled: { lift: 6, tilt: 4, note: 'fully asymmetric in the renderer: brows at 16/−2 and −2/8 per side' },
  deadpan: { lift: 2, tilt: 0, note: 'near-flat by design — emphasis reads through the accent, not the brow' },
};

export interface BrowEmphasisOpts {
  /** 0..1. Scales the re-assertion: the swap accent (0.35×–1.6× moodCue's
   *  stock) and the mask width grow with it. At ≤0.02 the clip is an honest
   *  no-op (holds the mood, no beats). Default 0.75. */
  intensity?: number;
  /** mask width of the re-assertion swap at intensity 0. Default 0.16. */
  maskSecs?: number;
  /** how long before each anchor the face relaxes. Default 0.28. */
  settleSecs?: number;
  /** the mood to relax INTO before re-asserting. Default 'neutral'
   *  (null = no relax dip; the accent alone carries the beat). For
   *  mood 'neutral' itself there is no relax dip — its brow is the baseline
   *  every other mood relaxes toward. */
  relaxMood?: Mood | null;
}

/**
 * browEmphasis — punch a mood's brow on story anchors.
 *
 * Pattern per anchor a: at a − settleSecs the face dips to the relax mood
 * (brows soften), then at a the masked swap re-asserts `mood` with the
 * accent scaled by intensity — the brow lands harder because it visibly
 * CHANGED. Between anchors the clip simply holds `mood`. Built on
 * expressionTrack (the mask grammar is moodCue's), so it layers with the
 * rest of the face stack like any other clip.
 */
export function browEmphasis(mood: Mood, at: number | number[], opts: BrowEmphasisOpts = {}): ClipFn {
  const intensity = clamp(opts.intensity ?? 0.75);
  const anchors = (Array.isArray(at) ? [...at] : [at]).sort((a, b) => a - b);
  if (!anchors.length) throw new Error('face.browEmphasis: at least one anchor is required');
  if (intensity <= 0.02) return (): Partial<ToonState> => ({ mood });
  const settle = opts.settleSecs ?? 0.28;
  const relax: Mood | null = opts.relaxMood !== undefined ? opts.relaxMood : (mood === 'neutral' ? null : 'neutral');
  const maskSecs = (opts.maskSecs ?? 0.16) * (0.7 + 0.6 * intensity);
  const beats: FaceBeat[] = [{ t: 0, mood }];
  for (const a of anchors) {
    if (relax && a - settle > 0) beats.push({ t: a - settle, mood: relax });
    beats.push({ t: a, mood, maskSecs });
  }
  return expressionTrack(beats, { accent: 0.35 + 1.25 * intensity });
}

export interface BrowKey {
  /** key time (clip-local seconds) */
  t: number;
  /** browLift at this key (stage units; + raises both brows) */
  lift?: number;
  /** browTilt at this key (+ = inner ends lower, mirrored per side) */
  tilt?: number;
}

/**
 * browTrack — key the painter's brow channels (browLift / browTilt)
 * directly, against whatever mood the face layer is holding. Each
 * component is its own key series: keys that omit it don't touch it,
 * values hold before the first key and after the last, and segments
 * ease (default smootherstep). Only components that appear in at least
 * one key are emitted, so layering never clobbers another clip's brow.
 * This is the tool browEmphasis's workaround existed for want of: an
 * emphasis that must survive a mood swap — or needs no swap at all —
 * is a browTrack pulse on a held mood (proof: tests6/07/face.test.mjs).
 */
export function browTrack(keys: BrowKey[], opts: { ease?: EaseName } = {}): ClipFn {
  if (!keys.length) throw new Error('face.browTrack: at least one key is required');
  const ease = EASINGS[opts.ease ?? 'smootherstep'];
  if (!ease) throw new Error(`face.browTrack: unknown ease '${opts.ease}'`);
  const series = (pick: (k: BrowKey) => number | undefined) => {
    const ks = keys.filter((k) => pick(k) !== undefined).map((k) => ({ t: k.t, v: pick(k) as number })).sort((a, b) => a.t - b.t);
    if (!ks.length) return null;
    return (t: number): number => {
      if (t <= ks[0].t) return ks[0].v;
      for (let i = 1; i < ks.length; i++) {
        if (t <= ks[i].t) {
          const u = (t - ks[i - 1].t) / ((ks[i].t - ks[i - 1].t) || 1e-6);
          return ks[i - 1].v + (ks[i].v - ks[i - 1].v) * ease(clamp(u));
        }
      }
      return ks[ks.length - 1].v;
    };
  };
  const liftAt = series((k) => k.lift), tiltAt = series((k) => k.tilt);
  return (t: number): Partial<ToonState> => {
    const out: Partial<ToonState> = {};
    if (liftAt) out.browLift = liftAt(t);
    if (tiltAt) out.browTilt = tiltAt(t);
    return out;
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// 6 · LAYERING — combineFace
// ═══════════════════════════════════════════════════════════════════════════

/**
 * combineFace — layer face clips the way shot code has always layered face
 * state by hand: every channel last-wins (clips.mergePartials order) EXCEPT
 * blink, which max-merges — an ambient blinkTrack and an expression mask
 * must never cancel each other, and the closed eye wins. (This mirrors the
 * shots' own idiom: blink: Math.max(blinkA(t), moodCue(...).blink).)
 * Order still matters for mood/look/headTurn: put the most specific clip
 * LAST (expression over gaze over ambient).
 */
export function combineFace(...clipsIn: ClipFn[]): ClipFn {
  return (t: number, params?: Record<string, number>): Partial<ToonState> => {
    const out: Partial<ToonState> = {};
    let blink = 0, sawBlink = false;
    for (const fn of clipsIn) {
      const p = fn(t, params);
      if (p.blink !== undefined) { sawBlink = true; blink = Math.max(blink, p.blink); }
      Object.assign(out, p);
    }
    if (sawBlink) out.blink = blink;
    return out;
  };
}
