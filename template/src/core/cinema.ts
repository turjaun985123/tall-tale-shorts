// cinema.ts — v6 cinematic camera intelligence (Phase 4, Agent 21).
//
// CONTRACT — read this before building on this file.
// This module EXTENDS the v5 camera system (core/shots.ts named shots +
// core/motion.ts rigs) without editing it: everything here is NEW, and a
// project that never imports cinema.ts renders exactly as v5 (the golden
// is untouched by construction — nothing here is on any default path).
//
// THE CAMERA AS A CLIP. ToonState (clips.ts) has no camera channels, so
// camera work gets its own state type, CamState, and its own evaluator,
// evalCamClip — a deliberate parallel to evalClip, following the same
// rules: keys sorted by the evaluator, hold-then-move semantics, loop
// modes none/wrap/pingpong via clips.ts's clipLocalTime, the generic
// `speed` param via resolveClipParams, discrete fields switching at the
// key time (never interpolated), and merging in the blendPartials
// PROTOCOL (numeric/tuple lerp, discrete switch at w >= 0.5) — re-
// implemented here as blendCamStates because CamState's tuples are
// 3-vectors and its discrete field is a string, which blendPartials'
// ToonState fencing does not admit. Same semantics, camera-shaped types.
//
// DETERMINISM (Hard Law 3): every function is a pure function of
// (t, params, anchors, seeds). Handheld noise is a closed-form sum of
// sines whose phases/frequencies derive from lib.ts's seeded rnd() —
// same seed + same t = same offset, in any evaluation order, forever.
// No accumulated state, no Math.random, no Date.
//
// GEOMETRY, NOT FOLKLORE. The v5 camera-distance rule ("a 10 m object
// needs the camera 25–30 m away at fov 36", STYLE/cameras.md) is derived
// here, not hardcoded: visible height at distance d is 2·d·tan(fov/2),
// so a 10 m subject at 25–30 m fills 0.51–0.62 of the frame height —
// distForHeight(10, 0.55, 36) = 27.98 m. shotScale/camForScale expose
// the fraction; the metres follow.
//
// RACK FOCUS — AN HONEST CORRECTION TO THE BRIEF. The v6 brief assumed
// depth of field was unavailable and asked for an emulation. It IS
// available: engine.ts runs a BokehPass whose `focus` (metres) and
// `aperture` uniforms are per-render look fields, and createShoot
// already accepts an explicit focus distance. So rackFocus below is the
// REAL move — a focus-distance channel the shot passes to shoot() — not
// an emulation. The two neighbours the brief asked for are also shipped,
// labelled as what they are: focusPullScale (an emphasis scale on the
// focused subject's plane — a 2D layer trick, NOT depth of field) and
// attentionCue (a lighting/atmosphere emphasis param — data the shot's
// grade/atmosphere applies; this module does not touch lights itself).
//
// WHIP PAN — HONEST LIMITS. The engine has no motion blur. whipPanMove
// fakes speed the way shots.ts's whipPan documents (speed itself) plus
// one addition: a brief mid-swing FOV narrowing (the "punch"), which
// reads as acceleration. It is an illusion, labelled as one; pair it
// with a `whoosh` cue. Endpoints are always exact.
import { clamp, lerp, rnd } from './lib';
import { camK, poseTrack, type RigFrame, type Vec3Like } from './motion';
import {
  EASINGS, clipLocalTime, resolveClipParams,
  type ClipDef, type ClipParamDef, type EaseName, type LoopMode, type ScalarKey,
} from './clips';

// ---------------------------------------------------------------------------
// Basic types + conversions
// ---------------------------------------------------------------------------

/** A plain 3-vector as a tuple — CamState's channel shape. */
export type CamVec = [number, number, number];

export const v3 = (v: Vec3Like): CamVec => [v.x, v.y, v.z];
export const v3Like = (v: CamVec): Vec3Like => ({ x: v[0], y: v[1], z: v[2] });

/** A camera pose: position + aim point, optional fov (degrees). */
export interface CamPose { pos: CamVec; look: CamVec; fov?: number }

/**
 * The full camera state — the channels a camera clip can drive.
 * pos/look are 3-tuples; fov degrees; roll radians (ShotLook.roll's
 * convention: positive tips the horizon clockwise); focus is the bokeh
 * focus distance in metres (shoot()'s focus argument); focusScale is
 * the emphasis-scale channel (1 = neutral — see header); lightBias is
 * an attention-cue lighting emphasis in [-1, 1] (data for the shot's
 * grade, applied by the caller); atmosphere names an env.ts preset the
 * caller applies (discrete — steps, never blends).
 */
export interface CamState {
  pos: CamVec;
  look: CamVec;
  fov?: number;
  roll?: number;
  focus?: number;
  focusScale?: number;
  lightBias?: number;
  atmosphere?: string;
}

/** Numeric CamState channels a scalar (channel) track may drive. */
export type CamChannel = 'fov' | 'roll' | 'focus' | 'focusScale' | 'lightBias';
const CAM_CHANNELS: readonly string[] = ['fov', 'roll', 'focus', 'focusScale', 'lightBias'];

/** toRigFrame(state, baseFov) — the bridge back to the v5 idiom: feed the
 *  result's pos/look/fov to shoot() exactly like a motion.ts RigFrame.
 *  (roll/focus are NOT in RigFrame — pass them via the shot look and
 *  shoot's focus argument respectively.) */
export function toRigFrame(s: CamState, baseFov = 36): RigFrame {
  return { pos: v3Like(s.pos), look: v3Like(s.look), fov: s.fov ?? baseFov };
}

/** mergeCamPartial(base, partial) — layer a partial over a full state:
 *  present fields win, `undefined` counts as absent (mergePartials'
 *  rule), tuples are copied, inputs never mutated. */
export function mergeCamPartial(base: CamState, partial: Partial<CamState> | undefined | null): CamState {
  const out: CamState = {
    pos: [...base.pos], look: [...base.look],
    fov: base.fov, roll: base.roll, focus: base.focus,
    focusScale: base.focusScale, lightBias: base.lightBias, atmosphere: base.atmosphere,
  };
  if (partial) {
    if (partial.pos !== undefined) out.pos = [...partial.pos];
    if (partial.look !== undefined) out.look = [...partial.look];
    if (partial.fov !== undefined) out.fov = partial.fov;
    if (partial.roll !== undefined) out.roll = partial.roll;
    if (partial.focus !== undefined) out.focus = partial.focus;
    if (partial.focusScale !== undefined) out.focusScale = partial.focusScale;
    if (partial.lightBias !== undefined) out.lightBias = partial.lightBias;
    if (partial.atmosphere !== undefined) out.atmosphere = partial.atmosphere;
  }
  return out;
}

/**
 * blendCamStates(from, to, w) — the blendPartials protocol for camera
 * states (see header): numeric channels and pos/look lerp when present
 * on both sides; one-sided channels and the discrete `atmosphere` switch
 * at w >= 0.5. w is the INCOMING weight, already eased by the caller.
 * Pure; inputs unmutated; pos/look always present in the output (taken
 * from whichever side has them, lerped when both do).
 */
export function blendCamStates(from: Partial<CamState>, to: Partial<CamState>, w: number): Partial<CamState> {
  const k = clamp(w, 0, 1);
  const out: Partial<CamState> = {};
  const tuple = (a?: CamVec, b?: CamVec): CamVec | undefined => {
    if (a && b) return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
    const pick = k >= 0.5 ? b : a;
    return pick ? [...pick] : undefined;
  };
  const num = (a?: number, b?: number): number | undefined => {
    if (a !== undefined && b !== undefined) return lerp(a, b, k);
    return k >= 0.5 ? b : a;
  };
  const pos = tuple(from.pos, to.pos); if (pos) out.pos = pos;
  const look = tuple(from.look, to.look); if (look) out.look = look;
  for (const f of CAM_CHANNELS as CamChannel[]) {
    const v = num(from[f], to[f]);
    if (v !== undefined) out[f] = v;
  }
  const atm = k >= 0.5 ? to.atmosphere : from.atmosphere;
  if (atm !== undefined) out.atmosphere = atm;
  return out;
}

// ---------------------------------------------------------------------------
// Frame geometry — the shot-scale solvers (fov is VERTICAL, degrees;
// aspect = width/height, the film frame is 1080/1920 = 0.5625)
// ---------------------------------------------------------------------------

export const FRAME_ASPECT = 1080 / 1920;

const tanHalf = (fovDeg: number) => Math.tan((fovDeg * Math.PI / 180) / 2);

/** Visible frame HEIGHT (metres) at `dist` metres from the camera. */
export function frameHeightAt(dist: number, fov = 36): number {
  return 2 * dist * tanHalf(fov);
}

/** Visible frame WIDTH (metres) at `dist` metres from the camera. */
export function frameWidthAt(dist: number, fov = 36, aspect = FRAME_ASPECT): number {
  return frameHeightAt(dist, fov) * aspect;
}

/** Distance at which a subject of `heightM` fills `frac` of frame height. */
export function distForHeight(heightM: number, frac: number, fov = 36): number {
  return heightM / (2 * Math.max(frac, 1e-6) * tanHalf(fov));
}

/** Distance at which a subject of `widthM` fills `frac` of frame width. */
export function distForWidth(widthM: number, frac: number, fov = 36, aspect = FRAME_ASPECT): number {
  return widthM / (2 * Math.max(frac, 1e-6) * tanHalf(fov) * aspect);
}

/**
 * Named shot scales as the fraction of FRAME HEIGHT the subject's height
 * occupies. 'medium' (0.62) is the v5 distance rule's home: a 10 m
 * subject at fov 36 sits 24.8 m away (25–30 m ⇔ fractions 0.51–0.62).
 * closeUp/extremeClose exceed 1 — the subject is cropped by the frame,
 * which is the point of those scales.
 */
export const SHOT_SCALES = {
  extremeWide: 0.14, wide: 0.28, mediumWide: 0.45, medium: 0.62,
  mediumClose: 0.85, closeUp: 1.25, extremeClose: 2.2,
} as const;
export type ShotScaleName = keyof typeof SHOT_SCALES;

export function shotScaleFrac(scale: ShotScaleName | number): number {
  return typeof scale === 'number' ? scale : SHOT_SCALES[scale];
}

/**
 * camForScale(subjectBase, subjectH, scale, opts) — a centred framing of
 * a subject standing at subjectBase (its feet/base point): the camera
 * sits at the scale-derived distance along `azimuth` (radians; 0 = +Z
 * front, the orbit convention), at camHeightFrac × subjectH above the
 * base, aimed at lookFrac × subjectH (0.62 ≈ chest/head line for a
 * standing figure). Returns the pose plus the distance used.
 */
export function camForScale(
  subjectBase: CamVec, subjectH: number, scale: ShotScaleName | number,
  opts: { fov?: number; aspect?: number; azimuth?: number; camHeightFrac?: number; lookFrac?: number } = {},
): CamPose & { dist: number } {
  const fov = opts.fov ?? 36;
  const frac = shotScaleFrac(scale);
  const dist = distForHeight(subjectH, frac, fov);
  const az = opts.azimuth ?? 0;
  // `dist` is the SLANT distance to the subject's centre (the depth the
  // projection actually divides by): the horizontal radius shrinks by
  // the camera's height offset from the centre, or a high camera would
  // silently frame looser than the scale asks.
  const camY = subjectBase[1] + subjectH * (opts.camHeightFrac ?? 0.8);
  const dy = camY - (subjectBase[1] + subjectH / 2);
  const look: CamVec = [subjectBase[0], subjectBase[1] + subjectH * (opts.lookFrac ?? 0.62), subjectBase[2]];
  const poseAt = (d: number): CamPose => {
    const radius = Math.sqrt(Math.max(d * d - dy * dy, (0.1 * d) * (0.1 * d)));
    return { pos: [subjectBase[0] + Math.sin(az) * radius, camY, subjectBase[2] + Math.cos(az) * radius], look, fov };
  };
  // One deterministic refinement pass: a vertical subject seen from an
  // elevated camera foreshortens, so measure the achieved fraction with
  // the module's own projection and rescale the distance once. The
  // result lands within ~0.1% of the requested scale at any distance.
  let d = dist;
  const pose0 = poseAt(d);
  const top0 = screenPosOf(pose0, fov, [subjectBase[0], subjectBase[1] + subjectH, subjectBase[2]], opts.aspect ?? FRAME_ASPECT);
  const bot0 = screenPosOf(pose0, fov, subjectBase, opts.aspect ?? FRAME_ASPECT);
  const achieved = Math.abs(top0.y - bot0.y);
  if (achieved > 1e-6) d = dist * (achieved / frac);
  return { ...poseAt(d), dist: d };
}

// ---------------------------------------------------------------------------
// Projection — the measurement truth the solvers are tested against
// ---------------------------------------------------------------------------

/** A point's position in the frame: fractions with origin at the
 *  BOTTOM-LEFT, (0.5, 0.5) = centre; depth = metres in front of camera. */
export interface ScreenPos { x: number; y: number; depth: number }

function camBasis(cam: CamPose): { right: CamVec; up: CamVec; fwd: CamVec } {
  const f = [cam.look[0] - cam.pos[0], cam.look[1] - cam.pos[1], cam.look[2] - cam.pos[2]];
  const fl = Math.hypot(f[0], f[1], f[2]) || 1;
  const fwd: CamVec = [f[0] / fl, f[1] / fl, f[2] / fl];
  // right = normalize(cross(fwd, worldUp)); degenerates only for a
  // straight-down/up camera, which this engine's grammar never uses —
  // fall back to world +X rather than emitting NaN.
  let r: CamVec = [-fwd[2], 0, fwd[0]];
  const rl = Math.hypot(r[0], r[1], r[2]);
  if (rl < 1e-9) r = [1, 0, 0]; else r = [r[0] / rl, 0, r[2] / rl];
  const right = r;
  const up: CamVec = [
    right[1] * fwd[2] - right[2] * fwd[1],
    right[2] * fwd[0] - right[0] * fwd[2],
    right[0] * fwd[1] - right[1] * fwd[0],
  ];
  return { right, up, fwd };
}

/** screenPosOf(cam, fov, aspect, p) — project a world point into frame
 *  fractions (see ScreenPos). Points behind the camera return depth <= 0
 *  and fractions computed from the (meaningless) divide — check depth. */
export function screenPosOf(cam: CamPose, fov: number, p: CamVec, aspect = FRAME_ASPECT): ScreenPos {
  const { right, up, fwd } = camBasis(cam);
  const v: CamVec = [p[0] - cam.pos[0], p[1] - cam.pos[1], p[2] - cam.pos[2]];
  const depth = v[0] * fwd[0] + v[1] * fwd[1] + v[2] * fwd[2];
  const xc = v[0] * right[0] + v[1] * right[1] + v[2] * right[2];
  const yc = v[0] * up[0] + v[1] * up[1] + v[2] * up[2];
  const tV = tanHalf(fov), tH = tV * aspect;
  const d = depth || 1e-9;
  return { x: 0.5 + (xc / (d * tH)) / 2, y: 0.5 + (yc / (d * tV)) / 2, depth };
}

/**
 * aimForScreenPos(pos, subject, s, fov, aspect) — the look point that
 * makes `subject` project to frame fraction s from camera position pos.
 * Solved by fixed-point iteration on the view direction (the look point
 * defines the basis that defines the projection): 5 passes converge to
 * well under a pixel for every framing this grammar produces. This is
 * the shared-subject-screen-position constraint of match cutting, as a
 * function: give two shots the same s and the subject never jumps.
 */
export function aimForScreenPos(pos: CamVec, subject: CamVec, s: { x: number; y: number }, fov: number, aspect = FRAME_ASPECT): CamVec {
  const w: CamVec = [subject[0] - pos[0], subject[1] - pos[1], subject[2] - pos[2]];
  const D = Math.hypot(w[0], w[1], w[2]) || 1e-9;
  const wdir: CamVec = [w[0] / D, w[1] / D, w[2] / D];
  const kx = (2 * s.x - 1) * tanHalf(fov) * aspect;
  const ky = (2 * s.y - 1) * tanHalf(fov);
  let f: CamVec = [...wdir];
  for (let i = 0; i < 5; i++) {
    const { right, up } = camBasis({ pos, look: [pos[0] + f[0], pos[1] + f[1], pos[2] + f[2]] });
    const N = Math.sqrt(1 + kx * kx + ky * ky);
    const nf: CamVec = [
      N * wdir[0] - kx * right[0] - ky * up[0],
      N * wdir[1] - kx * right[1] - ky * up[1],
      N * wdir[2] - kx * right[2] - ky * up[2],
    ];
    const nl = Math.hypot(nf[0], nf[1], nf[2]) || 1;
    f = [nf[0] / nl, nf[1] / nl, nf[2] / nl];
  }
  return [pos[0] + f[0] * D, pos[1] + f[1] * D, pos[2] + f[2] * D];
}

// ---------------------------------------------------------------------------
// Framing solver — place a subject in the frame by rule, not by eyeball
// ---------------------------------------------------------------------------

/** A subject's world-space box: centre + FULL extents [w, h, d] in metres. */
export interface SubjectBox { center: CamVec; size: CamVec }

export type FrameRule = 'center' | 'thirds' | 'golden';

/**
 * frameSubject(box, opts) — solve a camera that frames the subject:
 * distance fits BOTH the height (with headroom) and the width (with
 * side margins), then aimForScreenPos places the subject's centre on
 * the rule's frame point:
 *   center → (0.5, 0.5)          thirds → x ∈ {1/3, 2/3}, y = 0.58
 *   golden → x ∈ {0.382, 0.618}, y = 0.56
 * `side` picks the vertical line (-1 = subject on the left line, its
 * gaze/action room to the right; default +1). `headroom` (fraction of
 * frame above the subject's TOP) overrides the rule's y: the centre is
 * placed so the top lands exactly at 1 - headroom. The camera sits along
 * `azimuth` at camHeightFrac of the subject's height. Returns the pose,
 * the distance, and the ACHIEVED centre fraction (re-projected, so a
 * caller can assert the solve instead of trusting it).
 */
export function frameSubject(
  box: SubjectBox, opts: {
    rule?: FrameRule; side?: 1 | -1; fov?: number; aspect?: number;
    azimuth?: number; camHeightFrac?: number; headroom?: number; margin?: number;
  } = {},
): CamPose & { dist: number; screen: ScreenPos } {
  const fov = opts.fov ?? 36, aspect = opts.aspect ?? FRAME_ASPECT;
  const rule = opts.rule ?? 'center', side = opts.side ?? 1;
  const margin = opts.margin ?? 0.04;
  const [w, h] = [box.size[0], box.size[1]];
  const fx = rule === 'center' ? 0.5 : rule === 'thirds' ? (side < 0 ? 1 / 3 : 2 / 3) : (side < 0 ? 0.382 : 0.618);
  // Placement FIRST, fit SECOND — the two must agree or the subject
  // pokes out of the frame (a rule fy of 0.58 leaves only 0.42 above
  // the centre; the fit must respect exactly that room).
  let fy = rule === 'center' ? 0.5 : rule === 'thirds' ? 0.58 : 0.56;
  let visHforH: number;
  if (opts.headroom !== undefined) {
    // top lands at 1 - headroom by construction; fit so the BOTTOM
    // keeps `margin`: visH >= h / (1 - headroom - margin).
    visHforH = h / Math.max(0.1, 1 - opts.headroom - margin);
    fy = (1 - opts.headroom) - (h / visHforH) / 2;
  } else {
    // the centre sits at fy; the subject extends (h/visH)/2 both ways
    // and both ends must keep `margin` inside the frame.
    const room = Math.max(0.05, Math.min(1 - margin - fy, fy - margin));
    visHforH = h / (2 * room);
  }
  const visHforW = (w / Math.max(0.1, 1 - 2 * margin)) / aspect;
  const visH = Math.max(visHforH, visHforW);
  const dist = visH / (2 * tanHalf(fov));
  const az = opts.azimuth ?? 0;
  const pos: CamVec = [
    box.center[0] + Math.sin(az) * dist,
    box.center[1] - h / 2 + h * (opts.camHeightFrac ?? 0.6),
    box.center[2] + Math.cos(az) * dist,
  ];
  const look = aimForScreenPos(pos, box.center, { x: fx, y: fy }, fov, aspect);
  const cam: CamPose = { pos, look, fov };
  return { ...cam, dist, screen: screenPosOf(cam, fov, box.center, aspect) };
}

// ---------------------------------------------------------------------------
// Camera clips — CamState tracks, evaluated exactly like clips.ts evaluates
// ToonState tracks (see header for the contract)
// ---------------------------------------------------------------------------

/** One camera keyframe: a partial CamState arriving at time t. Numeric
 *  channels + pos/look lerp INTO the key over moveSecs (default 0.35,
 *  poseTrack's default) eased by `ease`; atmosphere steps AT the key. */
export interface CamKey {
  t: number;
  state: Partial<CamState>;
  moveSecs?: number;
  ease?: EaseName;
}

export type CamTrack =
  | { kind: 'cam'; keys: CamKey[] }
  | { kind: 'channel'; field: CamChannel; keys: ScalarKey[] };

export interface CamClipDef {
  id: string;
  /** clip-local duration in seconds at speed 1 */
  duration: number;
  loop?: LoopMode;
  tracks: CamTrack[];
  params?: Record<string, ClipParamDef>;
}

/** The camera currency: a camera move as a pure function of local time. */
export type CamClipFn = (t: number, params?: Record<string, number>) => Partial<CamState>;

function evalCamTrack(track: CamTrack, localT: number): Partial<CamState> {
  if (track.kind === 'channel') {
    if (!track.keys || track.keys.length === 0) return {};
    const sorted = [...track.keys].sort((a, b) => a[0] - b[0]);
    const value = poseTrack(sorted.map((k) => [k[0], k[1], k[2], EASINGS[k[3] ?? 'smootherstep']] as const), localT);
    return { [track.field]: value };
  }
  const keys = track.keys;
  if (!keys || keys.length === 0) return {};
  const sorted = [...keys].sort((a, b) => a.t - b.t);
  if (localT < sorted[0].t) return definedOnly(sorted[0].state);
  let j = sorted.findIndex((k) => k.t > localT);
  if (j === -1) j = sorted.length;
  if (j >= sorted.length) {
    let acc: Partial<CamState> = {};
    for (const k of sorted) acc = { ...acc, ...definedOnly(k.state) };
    return acc;
  }
  const inc = sorted[j];
  let acc: Partial<CamState> = {};
  for (const k of sorted.slice(0, j)) acc = { ...acc, ...definedOnly(k.state) };
  const moveSecs = inc.moveSecs ?? 0.35;
  const moveStart = inc.t - moveSecs;
  if (localT < moveStart) return acc;
  const u = moveSecs > 0 ? clamp((localT - moveStart) / moveSecs, 0, 1) : 1;
  const e = EASINGS[inc.ease ?? 'smootherstep'](u);
  // Move-window semantics are evalStateTrack's EXACTLY (clips.ts): fields
  // present on both sides lerp with the UNCLAMPED eased value (anticipate
  // dips, overshoot exceeds — by design); one-sided and discrete fields
  // keep the floor value through the window and step at the key time.
  const out: Record<string, unknown> = { ...definedOnly(acc) };
  const incS = definedOnly(inc.state) as Record<string, unknown>;
  const accRec = acc as Record<string, unknown>;
  for (const f of Object.keys(incS)) {
    const nv: unknown = incS[f];
    const av: unknown = accRec[f];
    if (typeof av === 'number' && typeof nv === 'number') out[f] = lerp(av, nv, e);
    else if (isCamVec(av) && isCamVec(nv)) out[f] = [lerp(av[0], nv[0], e), lerp(av[1], nv[1], e), lerp(av[2], nv[2], e)];
  }
  return out as Partial<CamState>;
}

function isCamVec(v: unknown): v is CamVec {
  return Array.isArray(v) && v.length === 3 && typeof v[0] === 'number' && typeof v[1] === 'number' && typeof v[2] === 'number';
}

function definedOnly(s: Partial<CamState>): Partial<CamState> {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(s)) {
    const v: unknown = (s as Record<string, unknown>)[k];
    if (v !== undefined) out[k] = Array.isArray(v) ? [...v] : v;
  }
  return out as Partial<CamState>;
}

/**
 * evalCamClip(def, t, params) — THE camera-clip evaluator, parallel to
 * clips.ts's evalClip: pure and stateless; `speed` scales t before the
 * loop mapping (clipLocalTime); tracks merge in array order, later
 * tracks win. Returns a PARTIAL — layer it over a base CamState with
 * mergeCamPartial, or over another move with blendCamStates.
 */
export function evalCamClip(def: CamClipDef, t: number, params?: Record<string, number>): Partial<CamState> {
  const shim: ClipDef = { id: def.id, duration: def.duration, loop: def.loop, tracks: [], params: def.params };
  const resolved = resolveClipParams(shim, params);
  const speed = Number.isFinite(resolved.speed) ? resolved.speed : 1;
  const lt = clipLocalTime(shim, t * speed);
  let out: Partial<CamState> = {};
  for (const track of def.tracks) {
    const p = evalCamTrack(track, lt);
    out = { ...out, ...definedOnly(p) };
  }
  return out;
}

/** camClipFn(def) — adapt a data CamClipDef to the CamClipFn currency. */
export function camClipFn(def: CamClipDef): CamClipFn {
  return (t, params) => evalCamClip(def, t, params);
}

// ---------------------------------------------------------------------------
// The move library — named moves as CamClipFns (clip-local t; each holds
// its end state after its duration, like a 'none'-loop clip)
// ---------------------------------------------------------------------------

export interface MoveOpts {
  /** move duration in seconds; <= 0 = the end pose, instantly */
  dur?: number;
  /** easing for the move; default = the house camera curve camK (holds
   *  at both ends — STYLE's camera law), NOT a raw ease */
  ease?: EaseName;
  /** camK hold fraction at each end (default 0.1); ignored with `ease` */
  hold?: number;
}

function moveK(t: number, opts: MoveOpts): number {
  const dur = opts.dur ?? 2;
  if (!(dur > 0)) return 1;
  if (opts.ease) return EASINGS[opts.ease](clamp(t / dur, 0, 1));
  return camK(t, dur, opts.hold ?? 0.1);
}

function lerpPose(a: CamPose, b: CamPose, k: number): Partial<CamState> {
  const out: Partial<CamState> = {
    pos: [lerp(a.pos[0], b.pos[0], k), lerp(a.pos[1], b.pos[1], k), lerp(a.pos[2], b.pos[2], k)],
    look: [lerp(a.look[0], b.look[0], k), lerp(a.look[1], b.look[1], k), lerp(a.look[2], b.look[2], k)],
  };
  if (a.fov !== undefined && b.fov !== undefined) out.fov = lerp(a.fov, b.fov, k);
  else if (b.fov !== undefined && k >= 1) out.fov = b.fov;
  else if (a.fov !== undefined && k < 1) out.fov = a.fov;
  return out;
}

/** pushIn(from, to, opts) — the deliberate push toward the subject
 *  (slowPush's clip-native sibling: same crane geometry, but a function
 *  of local t with the house camK hold built in). End/start distance
 *  ratio 0.70–0.85 over ≥ 2 s is the catalogued feel — the SOLVER
 *  (camForScale at two scales) is the honest way to pick the endpoints. */
export function pushIn(from: CamPose, to: CamPose, opts: MoveOpts = {}): CamClipFn {
  return (t) => lerpPose(from, to, moveK(t, { dur: 2.5, ...opts }));
}

/** pullOut(from, to, opts) — the reverse: retreat that reveals context.
 *  A separate name (not pushIn with swapped args) because the beat is
 *  different — endings, scale reveals, the loop return. */
export function pullOut(from: CamPose, to: CamPose, opts: MoveOpts = {}): CamClipFn {
  return (t) => lerpPose(from, to, moveK(t, { dur: 2.5, ...opts }));
}

/** tiltReveal(camPos, lookLow, lookHigh, opts) — the camera stays (or
 *  rises by `rise` metres) while the aim sweeps UP from a low detail to
 *  the subject: the fallen sign first, then the man reading it. The
 *  vertical sibling of shots.ts's lateral `reveal`. */
export function tiltReveal(
  camPos: CamVec, lookLow: CamVec, lookHigh: CamVec,
  opts: MoveOpts & { rise?: number } = {},
): CamClipFn {
  const { rise = 0, ...move } = opts;
  return (t) => {
    const k = moveK(t, { dur: 1.8, ...move });
    return {
      pos: [camPos[0], camPos[1] + rise * k, camPos[2]],
      look: [lerp(lookLow[0], lookHigh[0], k), lerp(lookLow[1], lookHigh[1], k), lerp(lookLow[2], lookHigh[2], k)],
    };
  };
}

/** arcMove(centre, opts) — orbit geometry as a clip: the camera travels
 *  the circle of `radius` around centre from a0 to a1 (radians) on the
 *  house curve, aimed at lookAt ?? centre. motion.ts's orbit() with a
 *  clock. Keep |a1 - a0| ≤ ~1.0 rad and the ±60° facing margin in mind
 *  (STYLE §4) — the centre subject is always safe. */
export function arcMove(
  centre: CamVec,
  opts: MoveOpts & { radius?: number; height?: number; a0?: number; a1?: number; lookAt?: CamVec } = {},
): CamClipFn {
  const { radius = 5.5, height = 2.2, a0 = -0.35, a1 = 0.35, lookAt, ...move } = opts;
  return (t) => {
    const k = moveK(t, { dur: 3, ...move });
    const a = lerp(a0, a1, k);
    const look = lookAt ?? centre;
    return {
      pos: [centre[0] + Math.sin(a) * radius, height, centre[2] + Math.cos(a) * radius],
      look: [...look],
    };
  };
}

/** subjectPath(from, to, dur, ease?) — a subject position FUNCTION for
 *  panFollow: the subject travels from → to on camK over dur, then holds.
 *  (Any (t) => CamVec works — a locomotion seat's root-motion function
 *  is the intended long-term source; this is the honest stand-in.) */
export function subjectPath(from: CamVec, to: CamVec, dur = 3, ease?: EaseName): (t: number) => CamVec {
  return (t) => {
    const k = !(dur > 0) ? 1 : ease ? EASINGS[ease](clamp(t / dur, 0, 1)) : camK(t, dur, 0.08);
    return [lerp(from[0], to[0], k), lerp(from[1], to[1], k), lerp(from[2], to[2], k)];
  };
}

/**
 * panFollow(subject, opts) — the tracking move: the camera rides at a
 * fixed world `offset` from the subject's position FUNCTION and aims at
 * where the subject will be `lead` SECONDS from now (motion.ts's
 * trackAhead, generalised from a two-point path to any position
 * function — lead in seconds, not progress, so it composes with
 * locomotion's own timing). `lookLift` raises the aim point (aim at the
 * head, not the feet). Not dur-bound: it follows for as long as the
 * shot runs, so it returns a plain (t) => Partial<CamState>.
 */
export function panFollow(
  subject: (t: number) => CamVec,
  opts: { offset: CamVec; lead?: number; lookLift?: number },
): (t: number) => Partial<CamState> {
  const lead = opts.lead ?? 0.12, lift = opts.lookLift ?? 0;
  return (t) => {
    const s = subject(t), ahead = subject(t + lead);
    return {
      pos: [s[0] + opts.offset[0], s[1] + opts.offset[1], s[2] + opts.offset[2]],
      look: [ahead[0], ahead[1] + lift, ahead[2]],
    };
  };
}

/**
 * handheld(base, opts) — seeded handheld life over a base pose: closed-
 * form sums of sines (3 components per axis), phases/frequencies derived
 * from rnd(seed) — deterministic per seed, seek-safe, amplitude BOUNDED
 * by construction (component weights are normalised to sum to 1, so
 * |offset| <= amp on every axis at every t; the y axis gets 0.6 × amp
 * because vertical bob reads stronger). `amp` is in metres at the
 * camera; lookAmp is metres AT THE TARGET (default 6 × amp — the aim
 * wanders more than the body, which is what handheld footage does).
 * amp 0.02–0.06 is documentary; above 0.1 it reads as an earthquake.
 */
export function handheld(
  base: CamPose,
  opts: { amp?: number; lookAmp?: number; seed?: number; rate?: number } = {},
): (t: number) => Partial<CamState> {
  const amp = opts.amp ?? 0.04, lookAmp = opts.lookAmp ?? amp * 6;
  const seed = opts.seed ?? 1, rate = opts.rate ?? 1;
  const noise = (ch: number) => {
    const parts = [0, 1, 2].map((i) => {
      const f = [0.23, 0.9, 1.7][i] * (0.7 + 0.6 * rnd(seed * 131 + ch * 17 + i * 7)) * rate;
      const ph = rnd(seed * 197 + ch * 29 + i * 11) * Math.PI * 2;
      const w = [0.5, 0.32, 0.18][i];
      return { f, ph, w };
    });
    return (t: number) => parts.reduce((acc, p) => acc + p.w * Math.sin(2 * Math.PI * p.f * t + p.ph), 0);
  };
  const nx = noise(0), ny = noise(1), nz = noise(2), lx = noise(3), ly = noise(4), lz = noise(5);
  return (t) => ({
    pos: [base.pos[0] + amp * nx(t), base.pos[1] + amp * 0.6 * ny(t), base.pos[2] + amp * nz(t)],
    look: [base.look[0] + lookAmp * lx(t), base.look[1] + lookAmp * ly(t), base.look[2] + lookAmp * lz(t)],
    ...(base.fov !== undefined ? { fov: base.fov } : {}),
  });
}

/**
 * whipPanMove(from, to, opts) — the whip as a clip (shots.ts's whipPan
 * is the same geometry in shot-args form). The swing runs on `snap`
 * inside dur (default 0.28 s) and then HOLDS the end pose. THE TRICK,
 * honestly: the engine has no motion blur, so speed is faked by (a) the
 * snap curve itself and (b) `punch` — a brief mid-swing FOV narrowing
 * (default 7°) shaped as sin(π·u), which reads as acceleration and is
 * exactly 0 at both ends, so both endpoint framings are untouched.
 * Pair with a `whoosh` cue at t = 0. Swing the POSES, not raw angles:
 * author both ends as real framings (frameSubject/camForScale).
 */
export function whipPanMove(
  from: CamPose, to: CamPose,
  opts: { dur?: number; punch?: number } = {},
): CamClipFn {
  const dur = opts.dur ?? 0.28, punch = opts.punch ?? 7;
  const fovA = from.fov ?? 44, fovB = to.fov ?? 44;
  return (t) => {
    const u = dur > 0 ? clamp(t / dur, 0, 1) : 1;
    const k = EASINGS.snap(u);
    const out = lerpPose({ ...from, fov: fovA }, { ...to, fov: fovB }, k);
    out.fov = lerp(fovA, fovB, k) - punch * Math.sin(Math.PI * u);
    return out;
  };
}

// ---------------------------------------------------------------------------
// Focus + attention — the rack-focus family (see the header's correction)
// ---------------------------------------------------------------------------

/** rackFocus(fromDist, toDist, opts) — the REAL rack focus: a focus-
 *  distance channel (metres) eased from one subject's distance to the
 *  other's. Feed the result's `focus` to shoot()'s focus argument and
 *  set the shot look's aperture > 0 (the engine default 0.0015 is a
 *  whisper; 0.004–0.01 reads clearly at these scales). Arrive ON the
 *  word like every beat: drive it with ease 'snap' or place its window
 *  with a cam keyframe track. */
export function rackFocus(fromDist: number, toDist: number, opts: MoveOpts = {}): CamClipFn {
  return (t) => ({ focus: lerp(fromDist, toDist, moveK(t, { dur: 0.9, ...opts })) });
}

/** focusPullScale(from, to, opts) — the emphasis-scale neighbour: a
 *  focusScale channel (1 = neutral) the SHOT applies as a subtle scale
 *  on the focused subject's plane. A 2D layer trick that pulls the eye
 *  when bokeh is too subtle for a flat style — it is NOT depth of field
 *  and must not be documented or used as if it were. Range 1.0–1.08;
 *  beyond that it reads as a zoom error. */
export function focusPullScale(from = 1, to = 1.05, opts: MoveOpts = {}): CamClipFn {
  return (t) => ({ focusScale: lerp(from, to, moveK(t, { dur: 0.9, ...opts })) });
}

/** attentionCue(opts) — the lighting/atmosphere neighbour: ramps
 *  lightBias 0 → `bias` (the shot's grade interprets it — e.g. warm/
 *  brighten the attended subject's side) and, when `atmosphere` is
 *  given, carries the preset name as a discrete channel from t = 0 (the
 *  caller applies it via env.applyAtmosphere; this module never touches
 *  a light). Use when the eye must move but neither focus nor scale is
 *  honest for the beat. */
export function attentionCue(
  opts: MoveOpts & { bias?: number; atmosphere?: string } = {},
): CamClipFn {
  const { bias = 0.5, atmosphere, ...move } = opts;
  return (t) => ({
    lightBias: lerp(0, clamp(bias, -1, 1), moveK(t, { dur: 1.2, ...move })),
    ...(atmosphere !== undefined ? { atmosphere } : {}),
  });
}

// ---------------------------------------------------------------------------
// Match cuts — the transition planner
// ---------------------------------------------------------------------------

/**
 * planMatchCut(a, subjectA, subjectB, opts) — plan shot B so the shared
 * subject lands at the SAME screen position it held in shot A (the
 * match-cut constraint, as data): subjectA's fraction under A's camera
 * is measured, then B's camera — placed at subjectB + dir·distB — is
 * aimed (aimForScreenPos) so subjectB projects to the identical
 * fraction. The cut then moves the WORLD, not the subject's screen
 * position, and the eye never jumps. opts.dir is the (unnormalised)
 * offset direction from subject B to camera B; distB its distance;
 * keepScale (with both subject heights) instead derives distB so B's
 * subject matches A's NOMINAL height fraction (height at shared-point
 * depth). Tilt foreshortening still applies per camera, so if the two
 * cameras sit at very different relative elevations the projected
 * fractions can differ by ~2% — the screen POSITION invariant (the
 * point of a match cut) is exact regardless.
 * Returns B's pose + fov and the shared screen position achieved.
 */
export function planMatchCut(
  a: { cam: CamPose; fov: number; aspect?: number },
  subjectA: CamVec, subjectB: CamVec,
  opts: {
    dir: CamVec; dist?: number; fov?: number; aspect?: number;
    keepScale?: { heightA: number; heightB: number };
  },
): { cam: CamPose; fov: number; screen: ScreenPos } {
  const aspectA = a.aspect ?? FRAME_ASPECT;
  const sA = screenPosOf(a.cam, a.fov, subjectA, aspectA);
  const fovB = opts.fov ?? a.fov, aspectB = opts.aspect ?? aspectA;
  let dist = opts.dist ?? 5;
  if (opts.keepScale) {
    const fracA = opts.keepScale.heightA / frameHeightAt(sA.depth, a.fov);
    dist = distForHeight(opts.keepScale.heightB, fracA, fovB);
  }
  const dl = Math.hypot(opts.dir[0], opts.dir[1], opts.dir[2]) || 1;
  const pos: CamVec = [
    subjectB[0] + (opts.dir[0] / dl) * dist,
    subjectB[1] + (opts.dir[1] / dl) * dist,
    subjectB[2] + (opts.dir[2] / dl) * dist,
  ];
  const look = aimForScreenPos(pos, subjectB, { x: sA.x, y: sA.y }, fovB, aspectB);
  const cam: CamPose = { pos, look, fov: fovB };
  return { cam, fov: fovB, screen: screenPosOf(cam, fovB, subjectB, aspectB) };
}

/** CINEMA_CATALOG — the named complete moves, for the library registry
 *  (mirrors SHOT_CATALOG's shape: if docs and this array disagree, the
 *  array wins). Solvers/helpers are registered separately as motion. */
export const CINEMA_CATALOG: Array<{ name: string; helper: string; beat: string }> = [
  { name: 'push-in', helper: 'pushIn', beat: 'deliberate push toward the subject on the house curve — intimacy build, explanation stretches' },
  { name: 'pull-out', helper: 'pullOut', beat: 'retreat that reveals context — endings, scale reveals, the loop return' },
  { name: 'tilt-reveal', helper: 'tiltReveal', beat: 'aim sweeps up from a low detail to the subject — the vertical reveal' },
  { name: 'arc-move', helper: 'arcMove', beat: 'orbit as a clip — wonder, a new place, scale around a subject' },
  { name: 'pan-follow', helper: 'panFollow', beat: 'tracking with look-ahead — the camera rides with a travelling subject and leads it' },
  { name: 'handheld', helper: 'handheld', beat: 'seeded handheld life over any base pose — documentary beats, tension; bounded and deterministic' },
  { name: 'whip-pan-move', helper: 'whipPanMove', beat: 'intra-line change of place — snap swing + honest FOV-punch illusion (no motion blur exists)' },
  { name: 'rack-focus', helper: 'rackFocus', beat: 'the real rack focus — bokeh focus distance eased between two subjects (engine BokehPass)' },
  { name: 'focus-pull-scale', helper: 'focusPullScale', beat: 'emphasis-scale neighbour of rack focus — a 2D layer trick, NOT depth of field' },
  { name: 'attention-cue', helper: 'attentionCue', beat: 'lighting/atmosphere emphasis channel — moves the eye when focus and scale are not honest' },
  { name: 'match-cut', helper: 'planMatchCut', beat: 'transition planner — the shared subject holds its screen position across the cut' },
];
