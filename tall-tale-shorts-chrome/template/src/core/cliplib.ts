// cliplib.ts — v6 CLIP LIBRARY (Phase 2, Agent 09): reusable animation clips
// built ON the frozen clips.ts contract (Phase 1, seat P1-C). Every entry
// evaluates, at a clip-local time t, into a Partial<ToonState> — the S1
// currency (ADR-1) — and a shot still ends with exactly one toon.set(merged)
// per character per frame. Nothing here is consumed by the v5 render path,
// so the golden is untouched by construction.
//
// REUSE, NOT RE-IMPLEMENTATION (brief Rule 4). This file invents no motion
// mathematics. It composes:
//   poseTrack / settle / reactCue / talkTrack   (motion.ts — the primitives)
//   POSES                                       (poses.ts — the pose bundles)
//   evalClip / clipFn / mergePartials /
//   resolveClipParams / clipLocalTime           (clips.ts — the contract)
//   drawToon's resolved defaults                (toon.ts:192 — the base state)
//
// TWO AUTHORING SHAPES, one registry:
//  1. DATA clips (12 of 13): a builder function assembles a ClipDef whose
//     tracks are keyed at intensity 1; the exported XDef is that def and the
//     exported XClip wraps it — resolveClipParams reads the caller's params,
//     the builder re-keys amplitudes (intensity/dir/wags/…), and evalClip
//     evaluates. At default params XClip(t) === evalClip(XDef, t) exactly
//     (unit-proven), so the catalogued def IS the default performance and a
//     JSON twin of any def evaluates identically (Phase 1 gate §1).
//  2. FN-NATIVE clips (startle_clip; talk_loop via its factory): the
//     behaviour IS an existing motion.ts helper (reactCue / talkTrack) that
//     keyframes cannot express without re-implementing it. Their def is
//     METADATA ONLY (id / duration / loop / params / events) with an empty
//     tracks array — never evalClip a fn-native def expecting the
//     performance; the registered fn is the truth.
//
// PARAMS (brief Rule 5): every clip declares its surface in def.params with
// defaults + ranges; resolveClipParams clamps. Conventions: `intensity`
// scales amplitudes (0 = the clip does nothing, 1 = as authored, 2 = broad),
// `speed` is the contract's generic time scale, `dir` is a sign (-1 mirrors,
// anything >= 0 is +1). Data clips cannot read params at evaluation time
// (clips.ts ΔC-5) — that is exactly why the builders re-key per call.
//
// EVENTS: only on one-shot clips, only cue names that exist in mix.py's FX
// table (mix.py:122), at the beat the sound belongs to. Looping clips carry
// no events (a compiled cue cannot loop with the picture; the recipe seam
// owns placement). Param-moving caveat: startle's `inhale` sits at the
// DEFAULT hit time — a caller who moves `hit` moves the performance, and
// the recipe seam must move the cue with it (documented, not hidden).
//
// CHANNEL DISCIPLINE (from the clips.ts header): clips never key `phase`
// (walkPhase's distance law owns it — Agent 11's locomotion), never author
// sitOn/sitDrop, and touch `blink` only as a held face value (heavy lids)
// or through reactCue's mask — ambient blinking stays blinkDirector's job.
import { evalClip, mergePartials, resolveClipParams } from './clips';
import type { ClipDef, ClipFn, ClipParamDef, EaseName, ScalarKey } from './clips';
import { reactCue, settle, talkTrack } from './motion';
import type { TalkWord } from './motion';
import { POSES } from './poses';
import type { PoseName } from './poses';
import type { ToonState } from './toon';

// ---------------------------------------------------------------------------
// Shared building blocks
// ---------------------------------------------------------------------------

type Params = Record<string, number>;

/** drawToon's resolved defaults (toon.ts:192), the neutral floor every
 *  pose transition starts from. Only fields a pose/clip actually touches
 *  are ever emitted — see baseStateFor. */
export const CLIP_BASE_STATE: Partial<ToonState> = {
  mood: 'neutral', look: [0, 0], blink: 0, talk: 0, sweat: 0,
  armL: [8, 6], armR: [8, 6], legs: 'stand', phase: 0,
  lean: 0, bob: 0, squash: 0, headTilt: 0, headTurn: 0, camPitch: 0,
};

/** The base values for exactly the fields `state` sets (tuples copied). */
function baseStateFor(state: Partial<ToonState>): Partial<ToonState> {
  const out: Record<string, unknown> = {};
  const base = CLIP_BASE_STATE as Record<string, unknown>;
  for (const f of Object.keys(state)) {
    const d = base[f];
    if (d !== undefined) out[f] = Array.isArray(d) ? [...d] : d;
  }
  return out as Partial<ToonState>;
}

/**
 * scalePartial(state, k) — a pose/state bundle at intensity k: every numeric
 * and tuple field's DEVIATION from its base value is scaled by k; discrete
 * fields (mood, legs) pass through (a mood cannot be 0.7×). k = 1 returns
 * the authored values untouched (exact, no float drift); k = 0 collapses
 * the bundle onto the base state.
 */
export function scalePartial(state: Partial<ToonState>, k: number): Partial<ToonState> {
  if (k === 1) return mergePartials(state);
  const out: Record<string, unknown> = {};
  const base = CLIP_BASE_STATE as Record<string, unknown>;
  const src = state as Record<string, unknown>;
  for (const f of Object.keys(src)) {
    const v = src[f];
    const d = base[f];
    if (typeof v === 'number' && typeof d === 'number') out[f] = d + (v - d) * k;
    else if (Array.isArray(v) && Array.isArray(d)) out[f] = v.map((c, i) => (d[i] as number) + ((c as number) - (d[i] as number)) * k);
    else out[f] = Array.isArray(v) ? [...v] : v;
  }
  return out as Partial<ToonState>;
}

// Declared-param shorthands (the Rule-5 surface, one spelling everywhere).
const INTENSITY: ClipParamDef = { def: 1, min: 0, max: 2 };
const SPEED: ClipParamDef = { def: 1, min: 0.25, max: 3 };
const DIR: ClipParamDef = { def: 1, min: -1, max: 1 };
const signOf = (p: Params) => ((p.dir ?? 1) < 0 ? -1 : 1);

/** A pose-pulse def: base → pose (arrive, eased) → hold → base at dur. */
function posePulseDef(id: string, poseName: PoseName, duration: number,
  opts: { arrive?: number; moveIn?: number; moveOut?: number; easeIn?: EaseName; intensity?: number }): ClipDef {
  const pose = POSES[poseName];
  const base = baseStateFor(pose);
  const arrive = opts.arrive ?? 0.45;
  return {
    id, duration, loop: 'none', rootMotion: { kind: 'none' },
    params: { intensity: INTENSITY, speed: SPEED },
    tracks: [{
      kind: 'state',
      keys: [
        { t: 0, state: base },
        { t: arrive, state: scalePartial(pose, opts.intensity ?? 1), moveSecs: opts.moveIn ?? 0.35, ease: opts.easeIn ?? 'smootherstep' },
        { t: duration, state: base, moveSecs: opts.moveOut ?? 0.4 },
      ],
    }],
  };
}

// ---------------------------------------------------------------------------
// poseToClip — the POSES bridge: all 17 poses become clips, zero duplication
// ---------------------------------------------------------------------------

/**
 * poseToClip(poseName, holdSecs, opts?) — a ClipDef that moves from the base
 * state INTO POSES[poseName] over moveSecs (default 0.35, poseTrack's house
 * move) and then HOLDS it to holdSecs. The state track is poseTrack's
 * hold-then-move semantics generalised exactly as the clips.ts contract
 * specifies, so for every numeric field f the evaluated value equals
 * poseTrack([[0, base_f], [move, pose_f, move]], t) and every tuple field
 * matches componentwise (unit-proven for all 17 poses). Discrete fields
 * (mood) step at the arrival instant, masked in performance by the shot's
 * blink track if the shot wants moodCue's trick on top.
 */
export function poseToClip(poseName: PoseName, holdSecs: number, opts: { moveSecs?: number; ease?: EaseName } = {}): ClipDef {
  const pose = POSES[poseName];
  const move = Math.min(opts.moveSecs ?? 0.35, Math.max(holdSecs, 0.01));
  return {
    id: `pose_${poseName}`,
    duration: Math.max(holdSecs, move),
    loop: 'none',
    rootMotion: { kind: 'none' },
    params: { speed: SPEED },
    tracks: [{
      kind: 'state',
      keys: [
        { t: 0, state: baseStateFor(pose) },
        { t: move, state: mergePartials(pose), moveSecs: move, ease: opts.ease ?? 'smootherstep' },
      ],
    }],
  };
}

/** poseClipFn — poseToClip as the S1 ClipFn currency. */
export function poseClipFn(poseName: PoseName, holdSecs: number, opts: { moveSecs?: number; ease?: EaseName } = {}): ClipFn {
  const def = poseToClip(poseName, holdSecs, opts);
  return (t, params) => evalClip(def, t, params);
}

// ---------------------------------------------------------------------------
// Idles (category: locomotion — the brief §5 locomotion shelf opens with
// "Idle. Breathing.")
// ---------------------------------------------------------------------------

function buildIdleBreatheDef(p: Params): ClipDef {
  const I = p.intensity ?? 1;
  return {
    id: 'idle_breathe', duration: 3.2, loop: 'wrap', rootMotion: { kind: 'none' },
    params: { intensity: INTENSITY, speed: SPEED },
    tracks: [
      { kind: 'scalar', field: 'bob', keys: [[0, 0], [0.8, -0.7 * I], [1.6, -1.5 * I], [2.4, -0.7 * I], [3.2, 0]] },
      { kind: 'scalar', field: 'squash', keys: [[0, 0], [1.6, 0.012 * I], [3.2, 0]] },
      { kind: 'scalar', field: 'headTilt', keys: [[0, 0], [1.6, 0.5 * I], [3.2, 0]] },
    ],
  };
}
export const idleBreatheDef: ClipDef = buildIdleBreatheDef({ intensity: 1 });
/** idle_breathe — a resting character, alive: a ~3.2 s breath cycle (chest
 *  rises as bob goes negative). Wrap-continuous: value(0) == value(3.2) on
 *  every channel. Layer it UNDER action/acting clips (S1 base/locomotion). */
export const idleBreatheClip: ClipFn = (t, params) => evalClip(buildIdleBreatheDef(resolveClipParams(idleBreatheDef, params)), t, params);

function buildIdleLookAroundDef(p: Params): ClipDef {
  const I = p.intensity ?? 1, s = signOf(p);
  const look = (x: number, y: number): [number, number] => [x * I * s, y * I];
  return {
    id: 'idle_look_around', duration: 6, loop: 'wrap', rootMotion: { kind: 'none' },
    params: { intensity: INTENSITY, speed: SPEED, dir: DIR },
    tracks: [
      {
        kind: 'state',
        keys: [
          { t: 0, state: { look: look(0, 0) } },
          { t: 1.7, state: { look: look(0.55, 0.04) }, moveSecs: 0.55 },
          { t: 3.2, state: { look: look(-0.5, -0.03) }, moveSecs: 0.65 },
          { t: 4.7, state: { look: look(0.12, 0.3) }, moveSecs: 0.55 },
          { t: 6, state: { look: look(0, 0) }, moveSecs: 0.5 },
        ],
      },
      { kind: 'scalar', field: 'headTurn', keys: [[0, 0], [1.7, 0.16 * I * s], [3.2, -0.15 * I * s], [4.7, 0.04 * I * s], [6, 0]] },
    ],
  };
}
export const idleLookAroundDef: ClipDef = buildIdleLookAroundDef({ intensity: 1, dir: 1 });
/** idle_look_around — an idle gaze that wanders: right, left, down at the
 *  hands, back to centre over 6 s. Wrap-continuous. `dir` picks the side of
 *  the FIRST glance. Pair with idle_breathe (disjoint channels). */
export const idleLookAroundClip: ClipFn = (t, params) => evalClip(buildIdleLookAroundDef(resolveClipParams(idleLookAroundDef, params)), t, params);

// ---------------------------------------------------------------------------
// Gestures + reactions (category: acting)
// ---------------------------------------------------------------------------

function buildNodDef(p: Params): ClipDef {
  const I = p.intensity ?? 1;
  return {
    id: 'nod', duration: 0.9, loop: 'none', rootMotion: { kind: 'none' },
    params: { intensity: INTENSITY, speed: SPEED },
    tracks: [
      { kind: 'scalar', field: 'bob', keys: [[0, 0], [0.3, 5.5 * I, 0.16], [0.52, 0.8 * I, 0.14], [0.7, 3.2 * I, 0.13], [0.9, 0, 0.16]] },
      { kind: 'scalar', field: 'headTilt', keys: [[0, 0], [0.3, 2.2 * I, 0.2], [0.9, 0, 0.3]] },
    ],
  };
}
export const nodDef: ClipDef = buildNodDef({ intensity: 1 });
/** nod — the yes-beat: a full dip, a half recovery, a smaller second dip,
 *  home. 0.9 s. The head-bob channel carries it (this rig's nod is a dip,
 *  not a roll — see the clips.ts channel notes). */
export const nodClip: ClipFn = (t, params) => evalClip(buildNodDef(resolveClipParams(nodDef, params)), t, params);

function buildShakeHeadDef(p: Params): ClipDef {
  const I = p.intensity ?? 1, s = signOf(p);
  const ht = (v: number) => v * I * s;
  return {
    id: 'shake_head', duration: 1.15, loop: 'none', rootMotion: { kind: 'none' },
    params: { intensity: INTENSITY, speed: SPEED, dir: DIR },
    tracks: [
      { kind: 'scalar', field: 'headTurn', keys: [[0, 0], [0.16, ht(0.36), 0.14], [0.38, ht(-0.36), 0.15], [0.58, ht(0.22), 0.14], [0.76, ht(-0.13), 0.13], [1.15, 0, 0.25]] },
      {
        kind: 'state',
        keys: [
          { t: 0, state: { look: [0, 0] } },
          { t: 0.16, state: { look: [ht(0.28), 0] }, moveSecs: 0.14 },
          { t: 0.38, state: { look: [ht(-0.28), 0] }, moveSecs: 0.15 },
          { t: 0.58, state: { look: [ht(0.17), 0] }, moveSecs: 0.14 },
          { t: 0.76, state: { look: [ht(-0.1), 0] }, moveSecs: 0.13 },
          { t: 1.15, state: { look: [0, 0] }, moveSecs: 0.25 },
        ],
      },
    ],
  };
}
export const shakeHeadDef: ClipDef = buildShakeHeadDef({ intensity: 1, dir: 1 });
/** shake_head — the no-beat: decaying headTurn oscillation (0.36 → -0.36 →
 *  0.22 → -0.13 → home) with the gaze counter-travelling at ~0.75×. 1.15 s. */
export const shakeHeadClip: ClipFn = (t, params) => evalClip(buildShakeHeadDef(resolveClipParams(shakeHeadDef, params)), t, params);

function buildShrugDef(p: Params): ClipDef {
  return posePulseDef('shrug_clip', 'shrug', 1.35, { arrive: 0.45, moveIn: 0.36, moveOut: 0.42, easeIn: 'overshoot', intensity: p.intensity ?? 1 });
}
export const shrugClipDef: ClipDef = buildShrugDef({ intensity: 1 });
/** shrug_clip — POSES.shrug as a timed gesture: overshoot arrival at 0.45 s
 *  (motion.ts names the shrug as overshoot's example), hold, release home by
 *  1.35 s. */
export const shrugClip: ClipFn = (t, params) => evalClip(buildShrugDef(resolveClipParams(shrugClipDef, params)), t, params);

function buildWaveDef(p: Params): ClipDef {
  const I = p.intensity ?? 1;
  const wags = Math.max(1, Math.round(p.wags ?? 2));
  const pose = scalePartial(POSES.wave, I);
  const base = baseStateFor(POSES.wave);
  const shoulder = (pose.armR as [number, number])[0];
  const keys: Array<{ t: number; state: Partial<ToonState>; moveSecs?: number; ease?: EaseName }> = [
    { t: 0, state: base },
    { t: 0.4, state: pose, moveSecs: 0.32, ease: 'overshoot' },
  ];
  const wagStart = 0.55, wagEnd = 2.0, spacing = (wagEnd - wagStart) / (2 * wags);
  for (let i = 0; i < 2 * wags - 1; i++) {
    keys.push({ t: wagStart + (i + 1) * spacing, state: { armR: [shoulder, i % 2 === 0 ? 38 : -14] }, moveSecs: Math.min(0.17, spacing * 0.6) });
  }
  keys.push({ t: wagEnd, state: { armR: (pose.armR as [number, number]) }, moveSecs: 0.2 });
  keys.push({ t: 2.4, state: base, moveSecs: 0.4 });
  return {
    id: 'wave_clip', duration: 2.4, loop: 'none', rootMotion: { kind: 'none' },
    params: { intensity: INTENSITY, speed: SPEED, wags: { def: 2, min: 1, max: 4 } },
    tracks: [{ kind: 'state', keys }],
  };
}
export const waveClipDef: ClipDef = buildWaveDef({ intensity: 1, wags: 2 });
/** wave_clip — POSES.wave raised with overshoot, then the forearm wags
 *  (`wags` full side-to-side swings, elbow 38°/-14° around the raised
 *  shoulder) while the rest of the pose holds (state-track accumulation),
 *  then home. 2.4 s. */
export const waveClip: ClipFn = (t, params) => evalClip(buildWaveDef(resolveClipParams(waveClipDef, params)), t, params);

function buildPointDef(p: Params): ClipDef {
  const I = p.intensity ?? 1, s = signOf(p);
  let pose = scalePartial(POSES.point, I);
  if (s < 0) {
    // mirror: the LEFT arm points, gaze/headTurn flip sign (NOT the `flip`
    // state field — that mirrors the whole figure incl. held props).
    pose = mergePartials(pose, {
      armL: pose.armR, armR: pose.armL,
      headTurn: -(pose.headTurn ?? 0),
      look: pose.look ? [-(pose.look as [number, number])[0], (pose.look as [number, number])[1]] : undefined,
    });
  }
  const base = baseStateFor(POSES.point);
  return {
    id: 'point_clip', duration: 1.6, loop: 'none', rootMotion: { kind: 'none' },
    params: { intensity: INTENSITY, speed: SPEED, dir: DIR },
    tracks: [{
      kind: 'state',
      keys: [
        { t: 0, state: base },
        { t: 0.38, state: pose, moveSecs: 0.28, ease: 'eo' },
        { t: 1.6, state: base, moveSecs: 0.35 },
      ],
    }],
  };
}
export const pointClipDef: ClipDef = buildPointDef({ intensity: 1, dir: 1 });
/** point_clip — POSES.point arriving decisively (eo) ON the beat, held,
 *  released. `dir` -1 mirrors the pointing arm + gaze. 1.6 s. */
export const pointClip: ClipFn = (t, params) => evalClip(buildPointDef(resolveClipParams(pointClipDef, params)), t, params);

function buildLaughDef(p: Params): ClipDef {
  const I = p.intensity ?? 1;
  // The bounce IS motion.ts's settle() (the episode-proven wobble), sampled
  // into keys at authoring time so the clip stays serialisable data — the
  // builder CALLS settle; nothing is re-derived here.
  const bobKeys: ScalarKey[] = [[0, 0]];
  const squashKeys: ScalarKey[] = [[0, 0]];
  for (let t = 0.1; t <= 1.201; t += 0.1) {
    const tt = Math.round(t * 10) / 10;
    bobKeys.push([tt, -7 * settle(tt, 0.08, 3.0, 4.2) * I, 0.09]);
    squashKeys.push([tt, 0.03 * settle(tt, 0.08, 3.0, 4.2) * I, 0.09]);
  }
  return {
    id: 'laugh_clip', duration: 1.35, loop: 'none', rootMotion: { kind: 'none' },
    params: { intensity: INTENSITY, speed: SPEED },
    tracks: [
      {
        kind: 'state',
        keys: [
          { t: 0, state: { mood: 'neutral', armL: [8, 6], armR: [8, 6] } },
          { t: 0.12, state: { mood: 'laugh', armL: [34, -24], armR: [34, -24] }, moveSecs: 0.12 },
          { t: 1.35, state: { mood: 'neutral', armL: [8, 6], armR: [8, 6] }, moveSecs: 0.3 },
        ],
      },
      { kind: 'scalar', field: 'bob', keys: bobKeys },
      { kind: 'scalar', field: 'squash', keys: squashKeys },
    ],
  };
}
export const laughClipDef: ClipDef = buildLaughDef({ intensity: 1 });
/** laugh_clip — the laugh face lands at 0.12 s and the body rings with it:
 *  bob/squash are settle(t, 0.08, 3.0, 4.2) sampled into keys (see builder).
 *  Arms lift half-way (hands up, not full celebrate). 1.35 s. */
export const laughClip: ClipFn = (t, params) => evalClip(buildLaughDef(resolveClipParams(laughClipDef, params)), t, params);

function buildTrembleDef(p: Params): ClipDef {
  const I = p.intensity ?? 1;
  const step = p.step ?? 0.09, STEPS = 18, duration = STEPS * step;
  const leanKeys: ScalarKey[] = [], bobKeys: ScalarKey[] = [];
  for (let k = 0; k <= STEPS; k++) {
    const t = Math.round(k * step * 1000) / 1000;
    leanKeys.push([t, (k % 2 === 0 ? -1.3 : 1.3) * I, step * 0.9]);
    bobKeys.push([t, (k % 2 === 0 ? 0.7 : -0.7) * I, step * 0.9]);
  }
  return {
    id: 'tremble_clip', duration, loop: 'wrap', rootMotion: { kind: 'none' },
    params: { intensity: INTENSITY, speed: SPEED, step: { def: 0.09, min: 0.05, max: 0.16, unit: 's' } },
    tracks: [
      { kind: 'face', keys: [{ t: 0, mood: 'worried' }] },
      { kind: 'scalar', field: 'lean', keys: leanKeys },
      { kind: 'scalar', field: 'bob', keys: bobKeys },
    ],
  };
}
export const trembleClipDef: ClipDef = buildTrembleDef({ intensity: 1, step: 0.09 });
/** tremble_clip — fear/exhaustion shiver: lean and bob alternate ± every
 *  `step` seconds (18 steps, wrap-continuous: step 18 == step 0) under a
 *  held worried face. Duration is step-derived (1.62 s at the default). */
export const trembleClip: ClipFn = (t, params) => evalClip(buildTrembleDef(resolveClipParams(trembleClipDef, params)), t, params);

function buildThinkDef(p: Params): ClipDef {
  const pose = POSES.think;
  const base = baseStateFor(pose);
  return {
    id: 'think_clip', duration: 2.3, loop: 'none', rootMotion: { kind: 'none' },
    params: { intensity: INTENSITY, speed: SPEED },
    tracks: [{
      kind: 'state',
      keys: [
        { t: 0, state: base },
        { t: 0.5, state: scalePartial(pose, p.intensity ?? 1), moveSecs: 0.45 },
        { t: 1.5, state: { look: [-0.25, -0.3] }, moveSecs: 0.5 },
        { t: 2.3, state: base, moveSecs: 0.4 },
      ],
    }],
  };
}
export const thinkClipDef: ClipDef = buildThinkDef({ intensity: 1 });
/** think_clip — POSES.think (hand to chin) held while the gaze drifts from
 *  the pose's [0.4, -0.3] to [-0.25, -0.3] (state accumulation overrides
 *  `look` only), then released. 2.3 s. */
export const thinkClip: ClipFn = (t, params) => evalClip(buildThinkDef(resolveClipParams(thinkClipDef, params)), t, params);

function buildCelebrateDef(p: Params): ClipDef {
  const I = p.intensity ?? 1;
  const pose = scalePartial(POSES.celebrate, I);
  const statePose: Partial<ToonState> = { ...pose };
  delete statePose.bob; // bob is owned by the hop track below (single owner)
  const base = baseStateFor(POSES.celebrate);
  const stateBase: Partial<ToonState> = { ...base };
  delete stateBase.bob;
  return {
    id: 'celebrate_clip', duration: 1.7, loop: 'none', rootMotion: { kind: 'none' },
    params: { intensity: INTENSITY, speed: SPEED },
    events: [{ t: 0.36, cue: 'pop' }],
    tracks: [
      {
        kind: 'state',
        keys: [
          { t: 0, state: stateBase },
          { t: 0.36, state: statePose, moveSecs: 0.3, ease: 'overshoot' },
          { t: 1.7, state: stateBase, moveSecs: 0.38 },
        ],
      },
      { kind: 'scalar', field: 'bob', keys: [[0, 0], [0.36, -8 * I, 0.2], [0.58, -1.5 * I, 0.16], [0.8, -9 * I, 0.16], [1.02, -2 * I, 0.16], [1.24, -7 * I, 0.16], [1.7, 0, 0.3]] },
    ],
  };
}
export const celebrateClipDef: ClipDef = buildCelebrateDef({ intensity: 1 });
/** celebrate_clip — POSES.celebrate with overshoot arrival + three decaying
 *  hops on the bob channel (the scalar track owns bob outright; the pose's
 *  own bob is stripped from the state keys so the channel has one owner).
 *  Event: a `pop` on the arrival (mix.py FX). 1.7 s. */
export const celebrateClip: ClipFn = (t, params) => evalClip(buildCelebrateDef(resolveClipParams(celebrateClipDef, params)), t, params);

function buildSleepySwayDef(p: Params): ClipDef {
  const I = p.intensity ?? 1;
  return {
    id: 'sleepy_sway', duration: 4.8, loop: 'pingpong', rootMotion: { kind: 'none' },
    params: { intensity: INTENSITY, speed: SPEED },
    tracks: [
      { kind: 'face', keys: [{ t: 0, mood: 'tired', blink: 0.3 }] },
      { kind: 'scalar', field: 'lean', keys: [[0, -1.6 * I], [2.4, 2.1 * I], [4.8, -1.6 * I]] },
      { kind: 'scalar', field: 'headTilt', keys: [[0, -1 * I], [1.6, -5.5 * I], [2.5, -7.5 * I], [3.4, -3 * I], [4.8, -1 * I]] },
      { kind: 'scalar', field: 'bob', keys: [[0, 0.5 * I], [2.4, 2.8 * I], [4.8, 0.5 * I]] },
    ],
  };
}
export const sleepySwayDef: ClipDef = buildSleepySwayDef({ intensity: 1 });
/** sleepy_sway — a standing doze: slow lean sway with a head-droop that
 *  deepens mid-cycle and catches itself, heavy lids (held blink 0.3, the
 *  face track's held value — ΔC-9), tired face. Pingpong loop: the return
 *  half is the same sway mirrored, so the seam at duration is invisible. */
export const sleepySwayClip: ClipFn = (t, params) => evalClip(buildSleepySwayDef(resolveClipParams(sleepySwayDef, params)), t, params);

// ---------------------------------------------------------------------------
// FN-NATIVE clips — behaviour owned by motion.ts helpers (see header rule 2)
// ---------------------------------------------------------------------------

export const startleClipDef: ClipDef = {
  id: 'startle_clip', duration: 1.35, loop: 'none', rootMotion: { kind: 'none' },
  params: {
    intensity: INTENSITY, speed: SPEED, dir: DIR,
    takes: { def: 2, min: 1, max: 2 },
    hit: { def: 0.45, min: 0.15, max: 1.0, unit: 's' },
  },
  events: [{ t: 0.45, cue: 'inhale' }],
  tracks: [], // fn-native: reactCue is the behaviour (see header)
};
/** startle_clip — motion.ts's reactCue double-take AS a clip: gaze drifts
 *  away, the masked blink flip lands ON `hit` (default 0.45 s in), the shock
 *  hold rings with settle, and at `takes: 2` the gaze flicks away and snaps
 *  back a second time. intensity scales the visible amplitudes (squash,
 *  headTurn, gaze) — never the blink mask, which must stay a full 1 to hide
 *  the mood swap. Event: an `inhale` gasp at the default hit. */
export const startleClip: ClipFn = (t, params) => {
  const p = resolveClipParams(startleClipDef, params);
  const lt = t * (p.speed || 1);
  const out = reactCue(lt, p.hit, {
    dir: (p.dir ?? 1) < 0 ? -1 : 1,
    takes: (p.takes ?? 2) >= 2 ? 2 : 1,
    hold: Math.max(0, startleClipDef.duration - (p.hit ?? 0.45)),
  });
  const I = p.intensity ?? 1;
  if (I !== 1) {
    if (typeof out.squash === 'number') out.squash *= I;
    if (typeof out.headTurn === 'number') out.headTurn *= I;
    if (out.look) out.look = [out.look[0] * I, out.look[1] * I];
  }
  return out;
};

export interface TalkLoopClip { def: ClipDef; fn: ClipFn }

/**
 * makeTalkLoop(words, opts?) — talk_loop, the lip-sync-lite clip: a FACTORY,
 * not a static entry, because the clip's data (word timings) and therefore
 * its duration belong to the project. The fn drives the `talk` channel with
 * motion.ts's talkTrack itself — word-span pulses, mouth closed in the gaps
 * and outside every word. `speed` is deliberately NOT a param: narration is
 * the master clock and rescaling the mouth against it would desync the one
 * channel whose whole job is sync. Params: `intensity` scales talkTrack's
 * gain (0.85 × intensity, capped at 1), `rate` is talkTrack's syllable rate,
 * `line` >= 0 restricts to one line's words (-1 = all / opts.line).
 * Apply ONLY to the character delivering an on-camera line (talkTrack's own
 * rule; under voice-over narration this is a rubric fault).
 */
export function makeTalkLoop(words: ReadonlyArray<TalkWord>, opts: { line?: number } = {}): TalkLoopClip {
  const dur = words.reduce((m, w) => Math.max(m, w.e), 0);
  const def: ClipDef = {
    id: 'talk_loop', duration: Math.max(dur, 0.01), loop: 'none', rootMotion: { kind: 'none' },
    params: {
      intensity: { def: 1, min: 0, max: 1.5 },
      rate: { def: 0.14, min: 0.08, max: 0.25, unit: 's' },
      line: { def: -1, min: -1, max: 999 },
    },
    tracks: [], // fn-native: talkTrack is the behaviour (see header)
  };
  const fn: ClipFn = (t, params) => {
    const p = resolveClipParams(def, params);
    const gain = Math.min(1, 0.85 * (p.intensity ?? 1));
    const line = (p.line ?? -1) >= 0 ? (p.line as number) : opts.line;
    return { talk: talkTrack(words, t, { line, gain, rate: p.rate }) };
  };
  return { def, fn };
}

// ---------------------------------------------------------------------------
// The registry — controllers / recipes / discovery resolve ids through here
// ---------------------------------------------------------------------------

export interface LibraryClip { id: string; def: ClipDef; fn: ClipFn }

/** Every static library clip by id. talk_loop is absent BY DESIGN — it is a
 *  factory (makeTalkLoop) because its duration derives from word timings. */
export const CLIP_LIBRARY: Record<string, LibraryClip> = {
  idle_breathe: { id: 'idle_breathe', def: idleBreatheDef, fn: idleBreatheClip },
  idle_look_around: { id: 'idle_look_around', def: idleLookAroundDef, fn: idleLookAroundClip },
  nod: { id: 'nod', def: nodDef, fn: nodClip },
  shake_head: { id: 'shake_head', def: shakeHeadDef, fn: shakeHeadClip },
  shrug_clip: { id: 'shrug_clip', def: shrugClipDef, fn: shrugClip },
  wave_clip: { id: 'wave_clip', def: waveClipDef, fn: waveClip },
  point_clip: { id: 'point_clip', def: pointClipDef, fn: pointClip },
  laugh_clip: { id: 'laugh_clip', def: laughClipDef, fn: laughClip },
  tremble_clip: { id: 'tremble_clip', def: trembleClipDef, fn: trembleClip },
  startle_clip: { id: 'startle_clip', def: startleClipDef, fn: startleClip },
  think_clip: { id: 'think_clip', def: thinkClipDef, fn: thinkClip },
  celebrate_clip: { id: 'celebrate_clip', def: celebrateClipDef, fn: celebrateClip },
  sleepy_sway: { id: 'sleepy_sway', def: sleepySwayDef, fn: sleepySwayClip },
};

/** All static ClipDefs (catalog + controller resolution), id order. */
export const CLIP_DEFS: ClipDef[] = Object.values(CLIP_LIBRARY).map((c) => c.def);

/** getClipDef(id) — the registered def; throws loud on an unknown id (Rule 8). */
export function getClipDef(id: string): ClipDef {
  const c = CLIP_LIBRARY[id];
  if (!c) throw new Error(`cliplib: unknown clip id '${id}' (see CLIP_LIBRARY)`);
  return c.def;
}

/** getClipFn(id) — the registered ClipFn; throws loud on an unknown id. */
export function getClipFn(id: string): ClipFn {
  const c = CLIP_LIBRARY[id];
  if (!c) throw new Error(`cliplib: unknown clip id '${id}' (see CLIP_LIBRARY)`);
  return c.fn;
}
