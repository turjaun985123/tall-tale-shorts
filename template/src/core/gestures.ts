// gestures.ts — v6 GESTURE LIBRARY (Phase 3, Agent 18): expressive gestures
// as parameterized ClipFns, built ON the frozen clips.ts contract (Phase 1,
// seat P1-C) and composing the Phase 2 libraries — never re-implementing
// them (brief Rule 4):
//   POSES                                  (poses.ts — the pose bundles)
//   scalePartial / CLIP_BASE_STATE         (cliplib.ts — Agent 09's bridges)
//   evalClip / mergePartials /
//   resolveClipParams                      (clips.ts — the contract)
//   anticipation / recoil                  (mechanics.ts — Agent 13's staging)
//   poseTrack / overshoot                  (motion.ts — the primitives)
//
// RELATION TO cliplib (no duplicate APIs): cliplib owns the general clip
// shelf (idles, nod/shake, and the POSES-derived point_clip / wave_clip /
// shrug_clip / think_clip pulses). This file is the GESTURE shelf: every
// entry is choreography a pose pulse cannot express — a `side` parameter
// (one hand, the other hand, or both), rhythm/count parameters (applaud
// beats, counting steps, scratch/stroke/wiggle cycles), gaze follow-through,
// and anticipation/settle staging from mechanics.ts. Where a gesture has a
// cliplib cousin (point_at↔point_clip, wave_hello↔wave_clip,
// chin_stroke↔think_clip, shrug_gesture↔shrug_clip) the registry fragment
// names the pairing and the difference.
//
// SIDE: the `side` param is numeric like every ClipDef param (clips.ts
// ΔC-5): -1 = left hand leads, +1 = right hand leads (the default),
// 0 = both hands. Builders round it to -1/0/+1. Mirroring swaps the arm
// tuples and flips the SIGN of gaze/headTurn (cliplib point_clip's
// precedent) — never the `flip` state field, which mirrors the whole
// figure including held props.
//
// STAGING (the brief's "anticipation in + settle out"): every one-shot
// gesture's fn merges Agent 13's anticipation() UNDER the gesture core,
// anchored at the gesture's peak — its lean/bob/squash show only on
// channels the gesture itself has not yet keyed (builders deliberately
// omit lean/bob/squash from their t=0 keys; see gestureBaseFor). At the
// peak instant anticipation returns {} BY CONSTRUCTION (mechanics.ts:
// u >= 1 → {}), so the spec endpoints below hold exactly for the fn AND
// for evalClip(def). stop_palm and thumbs_down additionally merge recoil()
// OVER the core after their hit time: the palm strikes an invisible wall,
// the thumb slams down — and those clips own none of recoil's channels
// after the hit, so the ring is pure settle-out. Settle-out otherwise
// lives in the exit keys (eased returns home or into the held posture).
//
// FINGERS DO NOT EXIST in this rig — there is no finger channel in
// ToonState. count_on_fingers is therefore an honest approximation: the
// counting hand climbs a 5-step arm ladder (shoulder/elbow steps) while
// the other hand holds its wrist, and the READ comes from the stepwise
// arm beats + gaze tracking, not from digits. thumbs_up/down likewise
// read from the raised/driven fist posture + pop/slam staging. Both
// registry entries say this in plain words.
//
// CHANNEL DISCIPLINE (from clips.ts/cliplib): clips never key `phase`,
// never author sitOn/sitDrop, and `blink` is left to the shot's blink
// track. Arm tuples are clamped to the rig's advisory envelope
// (mechanics.ts EXAGGERATE_LIMITS: shoulder -30..175, elbow -135..120)
// at every intensity, so no AUTHORED keyframe value can tear a joint.
// (Easing overshoot transients between keys may exceed the envelope
// briefly — the clips.ts contract never clamps curve output, by design.)
import { evalClip, mergePartials, resolveClipParams } from './clips';
import type { ClipDef, ClipFn, ClipParamDef, EaseName, ScalarKey, StateKey } from './clips';
import { CLIP_BASE_STATE, scalePartial } from './cliplib';
import { clamp } from './lib';
import { anticipation, recoil } from './mechanics';
import { overshoot, poseTrack } from './motion';
import type { PoseKey } from './motion';
import { POSES } from './poses';
import type { ToonState } from './toon';

// ---------------------------------------------------------------------------
// Shared building blocks
// ---------------------------------------------------------------------------

type Params = Record<string, number>;

const INTENSITY: ClipParamDef = { def: 1, min: 0, max: 2 };
const SPEED: ClipParamDef = { def: 1, min: 0.25, max: 3 };
/** side: -1 = left hand, +1 = right hand (default), 0 = both hands. */
const SIDE: ClipParamDef = { def: 1, min: -1, max: 1 };

const sideOf = (p: Params): -1 | 0 | 1 => {
  const v = Math.round(p.side ?? 1);
  return v < 0 ? -1 : v > 0 ? 1 : 0;
};
/** Horizontal sign for gaze/headTurn: single-hand side, 0 when both. */
const sxOf = (p: Params): number => sideOf(p);

/** drawToon's rest arms (toon.ts state defaults). */
const ARM_REST: [number, number] = [8, 6];

const clampArm = (a: readonly [number, number]): [number, number] => [
  clamp(a[0], -30, 175),
  clamp(a[1], -135, 120),
];

/** An arm tuple at intensity k: deviation from rest scaled, envelope-clamped. */
function scaleArm(tuple: readonly [number, number], k: number): [number, number] {
  return clampArm([
    ARM_REST[0] + (tuple[0] - ARM_REST[0]) * k,
    ARM_REST[1] + (tuple[1] - ARM_REST[1]) * k,
  ]);
}

/** scalePartial + the arm envelope (poses at intensity 2 would otherwise
 *  overshoot the rig's advisory joint ranges). Identity at intensity 1. */
function scalePose(state: Partial<ToonState>, k: number): Partial<ToonState> {
  const out = scalePartial(state, k) as Record<string, unknown>;
  if (Array.isArray(out.armL)) out.armL = clampArm(out.armL as [number, number]);
  if (Array.isArray(out.armR)) out.armR = clampArm(out.armR as [number, number]);
  return out as Partial<ToonState>;
}

/** The base values for exactly the fields `state` sets (cliplib's
 *  baseStateFor logic over the shared CLIP_BASE_STATE). */
function baseFor(state: Partial<ToonState>): Partial<ToonState> {
  const out: Record<string, unknown> = {};
  const base = CLIP_BASE_STATE as Record<string, unknown>;
  for (const f of Object.keys(state)) {
    const d = base[f];
    if (d !== undefined) out[f] = Array.isArray(d) ? [...d] : d;
  }
  return out as Partial<ToonState>;
}

const MECH_FIELDS = ['lean', 'bob', 'squash'];
/** baseFor minus the mechanics channels: a gesture's t=0 key omits
 *  lean/bob/squash so anticipation() (merged under the core) stays visible
 *  on them until the gesture keys them itself. Exit keys use baseFor and
 *  DO reset them — the figure comes fully home. */
function gestureBaseFor(state: Partial<ToonState>): Partial<ToonState> {
  const out = baseFor(state) as Record<string, unknown>;
  for (const f of MECH_FIELDS) delete out[f];
  return out as Partial<ToonState>;
}

/** Arm fields for a one-active-hand gesture at the resolved side. `active`
 *  is the leading hand's tuple, `other` the companion hand's. side 0 puts
 *  the active tuple on BOTH hands. */
function sideArms(p: Params, active: [number, number], other: [number, number]): Partial<ToonState> {
  const s = sideOf(p);
  if (s < 0) return { armL: active, armR: other };
  if (s > 0) return { armL: other, armR: active };
  return { armL: active, armR: active };
}

/** A gaze target at intensity, side-flipped, clamped to the look envelope. */
function gaze(p: Params, x: number, y: number): [number, number] {
  const I = p.intensity ?? 1;
  return [clamp(x * I * sxOf(p), -1, 1), clamp(y * I, -1, 1)];
}

// ---------------------------------------------------------------------------
// The staging wrapper — anticipation in, (optional) recoil out
// ---------------------------------------------------------------------------

interface Staging {
  /** clip-local time of the gesture's peak (may depend on resolved params) */
  peak: number | ((p: Params) => number);
  /** anticipation strength multiplier on intensity (default 0.9) */
  amount?: number;
  /** post-hit recoil contribution, evaluated at scaled local time */
  recoil?: (lt: number, p: Params) => Partial<ToonState>;
}

/**
 * staged(def, build, staging) — the gesture ClipFn: resolve params, build
 * the parameterised def, evaluate the core, merge Agent 13's anticipation
 * UNDER it (direction = the leading hand's side) and the optional recoil
 * OVER it. At defaults, and at the peak instant, fn === evalClip(def)
 * exactly on every channel the gesture keys (unit-proven).
 */
function staged(def: ClipDef, build: (p: Params) => ClipDef, st: Staging): ClipFn {
  return (t, params) => {
    const p = resolveClipParams(def, params);
    const speed = Number.isFinite(p.speed) ? p.speed : 1;
    const lt = t * speed;
    const peak = typeof st.peak === 'function' ? st.peak(p) : st.peak;
    const anti = anticipation(lt, peak, {
      amount: (p.intensity ?? 1) * (st.amount ?? 0.9),
      direction: sideOf(p) === 0 ? 1 : sideOf(p),
      duration: Math.min(0.34, Math.max(0.12, peak * 0.8)),
    });
    return mergePartials(anti, evalClip(build(p), t, params), st.recoil ? st.recoil(lt, p) : undefined);
  };
}

// ---------------------------------------------------------------------------
// point_at — POSES.point with gaze follow-through (stub channels)
// ---------------------------------------------------------------------------

function buildPointAtDef(p: Params): ClipDef {
  const I = p.intensity ?? 1;
  const pose = scalePose(POSES.point, I);
  const active = pose.armR as [number, number]; // the pose's pointing arm
  const companion = pose.armL as [number, number];
  const headTurnFull = (pose.headTurn ?? 0) * (sideOf(p) === 0 ? 0 : sideOf(p));
  const pointing: Partial<ToonState> = {
    ...sideArms(p, active, companion),
    lean: pose.lean, mood: pose.mood,
  };
  const t0 = gestureBaseFor({ ...POSES.point, look: [0, 0] });
  const home = baseFor({ ...POSES.point, look: [0, 0] });
  return {
    id: 'point_at', duration: 1.8, loop: 'none', rootMotion: { kind: 'none' },
    params: { intensity: INTENSITY, speed: SPEED, side: SIDE },
    tracks: [{
      kind: 'state',
      keys: [
        { t: 0, state: t0 },
        // GAZE FOLLOW-THROUGH (stub channels): the eyes dart to the target
        // FIRST (snap, 0.30) and the head only begins to follow; the arm
        // lands at 0.42; the gaze then settles a touch further (1.05)
        // while headTurn completes its lag. Values are stubs on the
        // look/headTurn channels pending Agent 16/17 face-track work.
        { t: 0.3, state: { look: gaze(p, 0.55, 0.05), headTurn: headTurnFull * 0.33 }, moveSecs: 0.18, ease: 'snap' },
        { t: 0.42, state: { ...pointing, headTurn: headTurnFull }, moveSecs: 0.3, ease: 'eo' },
        { t: 1.05, state: { look: gaze(p, 0.68, 0.08), headTurn: headTurnFull * 1.15 }, moveSecs: 0.4 },
        { t: 1.8, state: home, moveSecs: 0.4 },
      ],
    }],
  };
}
export const pointAtDef: ClipDef = buildPointAtDef({ intensity: 1, side: 1 });
/** point_at — a directed point AT something: gaze snaps to the target
 *  before the arm arrives (follow-through stub on look/headTurn), the arm
 *  lands decisively at 0.42 s, the gaze settles deeper while the head
 *  finishes turning. `side` picks the pointing hand (0 = both). 1.8 s. */
export const pointAtClip: ClipFn = staged(pointAtDef, buildPointAtDef, { peak: 0.42 });

// ---------------------------------------------------------------------------
// wave_hello / wave_goodbye — the greeting pair
// ---------------------------------------------------------------------------

function buildWaveHelloDef(p: Params): ClipDef {
  const I = p.intensity ?? 1, wags = Math.max(1, Math.round(p.wags ?? 2));
  const raised = scaleArm([150, 10], I);
  const companion = scaleArm([10, 6], I);
  const keys: StateKey[] = [
    { t: 0, state: gestureBaseFor({ ...POSES.wave, bob: 0 }) },
    { t: 0.4, state: { ...sideArms(p, raised, companion), mood: 'happy', bob: -2 * I }, moveSecs: 0.34, ease: 'overshoot' },
  ];
  const wagStart = 0.55, wagEnd = 1.55, spacing = (wagEnd - wagStart) / (2 * wags);
  for (let i = 0; i < 2 * wags - 1; i++) {
    const elbow = i % 2 === 0 ? 36 : -16;
    keys.push({
      t: wagStart + (i + 1) * spacing,
      state: sideArms(p, scaleArm([150, elbow], I), companion),
      moveSecs: Math.min(0.16, spacing * 0.6),
    });
  }
  keys.push({ t: wagEnd, state: sideArms(p, raised, companion), moveSecs: 0.18 });
  keys.push({ t: 2.2, state: baseFor({ ...POSES.wave, bob: 0 }), moveSecs: 0.45 });
  return {
    id: 'wave_hello', duration: 2.2, loop: 'none', rootMotion: { kind: 'none' },
    params: { intensity: INTENSITY, speed: SPEED, side: SIDE, wags: { def: 2, min: 1, max: 4 } },
    tracks: [{ kind: 'state', keys }],
  };
}
export const waveHelloDef: ClipDef = buildWaveHelloDef({ intensity: 1, side: 1, wags: 2 });
/** wave_hello — the bright arrival wave: hand pops up with overshoot at
 *  0.40 s, the FOREARM wags (`wags` full swings, elbow 36°/-16°) over a
 *  held shoulder, a small happy bounce (bob -2) rides along, then home.
 *  Brighter and shorter than cliplib's wave_clip (which wags around the
 *  POSES.wave shoulder). 2.2 s. */
export const waveHelloClip: ClipFn = staged(waveHelloDef, buildWaveHelloDef, { peak: 0.4, amount: 0.8 });

function buildWaveGoodbyeDef(p: Params): ClipDef {
  const I = p.intensity ?? 1, wags = Math.max(1, Math.round(p.wags ?? 3));
  const companion = scaleArm([10, 6], I);
  const at = (shoulder: number, elbow: number) => scaleArm([shoulder, elbow], I);
  const keys: StateKey[] = [
    { t: 0, state: gestureBaseFor({ ...POSES.wave, headTilt: 0 }) },
    { t: 0.45, state: { ...sideArms(p, at(148, 8), companion), mood: 'happy' }, moveSecs: 0.36, ease: 'overshoot' },
  ];
  const wagStart = 0.6, wagEnd = 2.1, spacing = (wagEnd - wagStart) / (2 * wags);
  for (let i = 0; i < 2 * wags - 1; i++) {
    // the shoulder SAGS a few degrees per wag — the wave runs out of cheer
    keys.push({
      t: wagStart + (i + 1) * spacing,
      state: sideArms(p, at(148 - 6 * (i + 1), i % 2 === 0 ? 30 : -12), companion),
      moveSecs: Math.min(0.17, spacing * 0.6),
    });
  }
  keys.push({ t: wagEnd, state: sideArms(p, at(148 - 6 * 2 * wags, 8), companion), moveSecs: 0.2 });
  keys.push({ t: 1.9, state: { mood: 'sad', headTilt: -4 * I }, moveSecs: 0.5 });
  keys.push({ t: 2.55, state: sideArms(p, at(70, 0), companion), moveSecs: 0.5 });
  keys.push({ t: 3.0, state: baseFor({ ...POSES.wave, headTilt: 0 }), moveSecs: 0.45 });
  return {
    id: 'wave_goodbye', duration: 3.0, loop: 'none', rootMotion: { kind: 'none' },
    params: { intensity: INTENSITY, speed: SPEED, side: SIDE, wags: { def: 3, min: 1, max: 5 } },
    tracks: [{ kind: 'state', keys }],
  };
}
export const waveGoodbyeDef: ClipDef = buildWaveGoodbyeDef({ intensity: 1, side: 1, wags: 3 });
/** wave_goodbye — the long farewell: same raised hand, slower wags, the
 *  shoulder sagging ~6° per swing, the face falling to sad at 1.9 s with a
 *  bowed head, and a slow two-stage lower. The emotional inverse of
 *  wave_hello. 3.0 s. */
export const waveGoodbyeClip: ClipFn = staged(waveGoodbyeDef, buildWaveGoodbyeDef, { peak: 0.45, amount: 0.7 });

// ---------------------------------------------------------------------------
// beckon — come-here curls
// ---------------------------------------------------------------------------

function buildBeckonDef(p: Params): ClipDef {
  const I = p.intensity ?? 1, curls = Math.max(1, Math.round(p.curls ?? 2));
  const open = scaleArm([76, -52], I), curled = scaleArm([76, -108], I);
  const companion = scaleArm([12, 8], I);
  const rep = { armR: open, armL: open, look: [0, 0] as [number, number], mood: 'sly' as const };
  const keys: StateKey[] = [
    { t: 0, state: gestureBaseFor(rep) },
    { t: 0.4, state: { ...sideArms(p, open, companion), look: gaze(p, 0, 0.12), mood: 'sly' }, moveSecs: 0.3, ease: 'eo' },
  ];
  for (let k = 0; k < curls; k++) {
    keys.push({ t: 0.66 + k * 0.52, state: sideArms(p, curled, companion), moveSecs: 0.2, ease: 'eio' });
    keys.push({ t: 0.92 + k * 0.52, state: sideArms(p, open, companion), moveSecs: 0.22 });
  }
  const duration = 0.92 + (curls - 1) * 0.52 + 0.55;
  keys.push({ t: duration, state: baseFor(rep), moveSecs: 0.4 });
  return {
    id: 'beckon', duration, loop: 'none', rootMotion: { kind: 'none' },
    params: { intensity: INTENSITY, speed: SPEED, side: SIDE, curls: { def: 2, min: 1, max: 4 } },
    tracks: [{ kind: 'state', keys }],
  };
}
export const beckonDef: ClipDef = buildBeckonDef({ intensity: 1, side: 1, curls: 2 });
/** beckon — the come-here: hand raised toward the viewer, then `curls`
 *  elbow curls (open -52° → curled -108°) pull the air in. The fingers
 *  don't exist; the curl rhythm on the forearm is the read. Duration is
 *  curl-derived (1.99 s at the default 2). */
export const beckonClip: ClipFn = staged(beckonDef, buildBeckonDef, { peak: 0.66, amount: 0.8 });

// ---------------------------------------------------------------------------
// thumbs_up / thumbs_down — fist-posture verdicts (no thumb geometry exists)
// ---------------------------------------------------------------------------

function buildThumbsUpDef(p: Params): ClipDef {
  const I = p.intensity ?? 1;
  const fist = scaleArm([64, -96], I), companion = scaleArm([12, 8], I);
  const bobKeys: ScalarKey[] = [
    [0, 0], [0.38, -3 * I, 0.2], [0.62, 0, 0.18], [0.8, -1.6 * I, 0.14], [1.35, 0, 0.3],
  ];
  return {
    id: 'thumbs_up', duration: 1.35, loop: 'none', rootMotion: { kind: 'none' },
    params: { intensity: INTENSITY, speed: SPEED, side: SIDE },
    tracks: [
      {
        kind: 'state',
        keys: [
          { t: 0, state: gestureBaseFor({ armR: fist, armL: fist, mood: 'neutral' }) },
          { t: 0.38, state: { ...sideArms(p, fist, companion), mood: 'proud' }, moveSecs: 0.28, ease: 'overshoot' },
          { t: 1.35, state: baseFor({ armR: fist, armL: fist, mood: 'neutral' }), moveSecs: 0.35 },
        ],
      },
      { kind: 'scalar', field: 'bob', keys: bobKeys },
    ],
  };
}
export const thumbsUpDef: ClipDef = buildThumbsUpDef({ intensity: 1, side: 1 });
/** thumbs_up — approval. HONEST LIMIT: the rig has no thumb (or any
 *  finger) channel; the gesture reads from the raised-fist posture
 *  ([64,-96]) popping in with overshoot, a proud face, and a double
 *  approval bounce on bob. 1.35 s. */
export const thumbsUpClip: ClipFn = staged(thumbsUpDef, buildThumbsUpDef, { peak: 0.38 });

function buildThumbsDownDef(p: Params): ClipDef {
  const I = p.intensity ?? 1;
  const fist = scaleArm([46, -14], I), companion = scaleArm([12, 8], I);
  return {
    id: 'thumbs_down', duration: 1.35, loop: 'none', rootMotion: { kind: 'none' },
    params: { intensity: INTENSITY, speed: SPEED, side: SIDE },
    tracks: [{
      kind: 'state',
      keys: [
        { t: 0, state: gestureBaseFor({ armR: fist, armL: fist, mood: 'neutral' }) },
        { t: 0.34, state: { ...sideArms(p, fist, companion), mood: 'deadpan' }, moveSecs: 0.22, ease: 'snap' },
        { t: 1.35, state: baseFor({ armR: fist, armL: fist, mood: 'neutral' }), moveSecs: 0.35 },
      ],
    }],
  };
}
export const thumbsDownDef: ClipDef = buildThumbsDownDef({ intensity: 1, side: 1 });
/** thumbs_down — disapproval: the fist drives DOWN and lands with a snap
 *  at 0.34 s, and Agent 13's recoil rings the body briefly (the slam's
 *  settle-out — this clip owns none of recoil's channels). Deadpan face:
 *  the verdict is not anger, it's dismissal. Same no-thumb honesty as
 *  thumbs_up. 1.35 s. */
export const thumbsDownClip: ClipFn = staged(thumbsDownDef, buildThumbsDownDef, {
  peak: 0.34,
  recoil: (lt) => recoil(lt, 0.34, 0.9, 1, { bobPx: 4.5, squashAmt: 0.045, leanDeg: 1.2, headDeg: 1.5 }),
});

// ---------------------------------------------------------------------------
// count_on_fingers — the 5-step arm ladder (finger detail does not exist)
// ---------------------------------------------------------------------------

/** The counting ladder at intensity 1: the hand climbs + uncurls a step
 *  per count. Exported so QA/tests read the spec from the source. */
export const COUNT_STEPS: ReadonlyArray<readonly [number, number]> = [
  [70, -95], [76, -80], [82, -64], [88, -48], [94, -32],
];

function buildCountDef(p: Params): ClipDef {
  const I = p.intensity ?? 1;
  const counts = Math.max(1, Math.min(5, Math.round(p.counts ?? 5)));
  const holder = scaleArm([34, -72], I); // the other hand holds the wrist
  const step0: [number, number] = [...COUNT_STEPS[0]];
  const rep = { armR: step0, armL: step0, look: [0, 0] as [number, number], headTilt: 0, mood: 'determined' as const };
  const keys: StateKey[] = [
    { t: 0, state: gestureBaseFor(rep) },
  ];
  for (let k = 0; k < counts; k++) {
    const last = k === counts - 1;
    keys.push({
      t: 0.45 + k * 0.42,
      state: {
        ...sideArms(p, scaleArm(COUNT_STEPS[k], I), holder),
        look: last ? gaze(p, 0.3, -0.1) : gaze(p, 0.2 + 0.07 * k, 0.18),
        headTilt: 2 * I, mood: last ? 'happy' : 'determined',
      },
      moveSecs: k === 0 ? 0.3 : 0.16, ease: k === 0 ? 'eo' : 'snap',
    });
  }
  const duration = 0.45 + (counts - 1) * 0.42 + 0.95;
  keys.push({ t: duration, state: baseFor(rep), moveSecs: 0.4 });
  return {
    id: 'count_on_fingers', duration, loop: 'none', rootMotion: { kind: 'none' },
    params: {
      intensity: INTENSITY, speed: SPEED, side: SIDE,
      counts: { def: 5, min: 1, max: 5 },
    },
    tracks: [{ kind: 'state', keys }],
  };
}
export const countDef: ClipDef = buildCountDef({ intensity: 1, side: 1, counts: 5 });
/** count_on_fingers — counting 1..`counts`. HONEST APPROXIMATION (also in
 *  the registry): finger detail does not exist in this rig, so each count
 *  is one step of an arm ladder (COUNT_STEPS) snapped on a 0.42 s beat,
 *  the free hand holding the counting wrist, the gaze tracking the hand,
 *  determined face turning happy on the final count. Duration is
 *  count-derived (3.08 s for 5). */
export const countClip: ClipFn = staged(countDef, buildCountDef, {
  peak: (p) => 0.45 + (Math.max(1, Math.min(5, Math.round(p.counts ?? 5))) - 1) * 0.42,
});

// ---------------------------------------------------------------------------
// applaud — rhythmic two-hand claps
// ---------------------------------------------------------------------------

function buildApplaudDef(p: Params): ClipDef {
  const I = p.intensity ?? 1;
  const beats = Math.max(1, Math.round(p.beats ?? 4));
  const interval = p.interval ?? 0.34;
  const open = scaleArm([104, -16], I), closed = scaleArm([88, -52], I);
  const keys: StateKey[] = [
    { t: 0, state: {} },
    { t: 0.35, state: { armL: open, armR: open, mood: 'happy', bob: 0 }, moveSecs: 0.3, ease: 'overshoot' },
  ];
  for (let k = 1; k <= beats; k++) {
    const tc = 0.35 + interval * k;
    keys.push({ t: tc, state: { armL: closed, armR: closed, bob: -1.5 * I }, moveSecs: 0.09, ease: 'snap' });
    if (k < beats) keys.push({ t: tc + interval / 2, state: { armL: open, armR: open, bob: 0 }, moveSecs: 0.12 });
  }
  const lastContact = 0.35 + interval * beats;
  const duration = lastContact + 0.75;
  keys.push({ t: duration, state: { armL: [...ARM_REST], armR: [...ARM_REST], bob: 0, mood: 'happy' }, moveSecs: 0.4 });
  return {
    id: 'applaud', duration, loop: 'none', rootMotion: { kind: 'none' },
    params: {
      intensity: INTENSITY, speed: SPEED,
      beats: { def: 4, min: 1, max: 8 },
      interval: { def: 0.34, min: 0.22, max: 0.6, unit: 's' },
    },
    tracks: [{ kind: 'state', keys }],
  };
}
export const applaudDef: ClipDef = buildApplaudDef({ intensity: 1, beats: 4, interval: 0.34 });
/** applaud — `beats` claps at `interval` spacing: both hands meet centre-
 *  front (closed [88,-52]) with a snap and a small bob bounce, opening to
 *  [104,-16] between beats. Contacts land at 0.35 + k·interval exactly.
 *  No event cue: mix.py's FX table has no clap sample (honest gap, noted
 *  in findings). Duration is beat-derived (2.46 s at 4 beats). */
export const applaudClip: ClipFn = staged(applaudDef, buildApplaudDef, {
  peak: (p) => 0.35 + (p.interval ?? 0.34), amount: 0.6,
});

// ---------------------------------------------------------------------------
// facepalm_gesture — POSES.facepalm as a clip, with a sigh
// ---------------------------------------------------------------------------

function buildFacepalmDef(p: Params): ClipDef {
  const I = p.intensity ?? 1;
  const pose = scalePose(POSES.facepalm, I);
  const { bob: _poseBob, ...poseNoBob } = pose;
  // side: which hand meets the face (pose default R); both = both hands up.
  const slapping = pose.armR as [number, number];
  const resting = pose.armL as [number, number];
  const arms = sideArms(p, slapping, resting);
  const bobKeys: ScalarKey[] = [
    [0, 0], [0.5, 2 * I, 0.3], [0.95, 5 * I, 0.4], [1.7, 5 * I], [2.3, 0, 0.45],
  ];
  return {
    id: 'facepalm_gesture', duration: 2.3, loop: 'none', rootMotion: { kind: 'none' },
    params: { intensity: INTENSITY, speed: SPEED, side: SIDE },
    tracks: [
      {
        kind: 'state',
        keys: [
          { t: 0, state: gestureBaseFor(pose) },
          { t: 0.5, state: { ...poseNoBob, ...arms }, moveSecs: 0.38, ease: 'snap' },
          // the SIGH: after contact the head drops a further 3° and stays
          { t: 1.05, state: { headTilt: (pose.headTilt ?? 0) - 3 * I }, moveSecs: 0.45 },
          { t: 2.3, state: baseFor(pose), moveSecs: 0.5 },
        ],
      },
      // bob is owned by this scalar track outright (the pose's own bob is
      // stripped from the state keys — one owner per channel, the
      // celebrate_clip precedent): contact dip 2, sigh deepens it to 5.
      { kind: 'scalar', field: 'bob', keys: bobKeys },
    ],
  };
}
export const facepalmGestureDef: ClipDef = buildFacepalmDef({ intensity: 1, side: 1 });
/** facepalm_gesture — POSES.facepalm composed as a timed clip: the hand
 *  snaps to the face at 0.5 s (the pose's exact values: armR [120,78],
 *  head bowed -6°, embarrassed), then the SIGH — bob sinks 2 → 5 and the
 *  head drops 3° further — holds, and releases home by 2.3 s. `side`
 *  picks the slapping hand. */
export const facepalmGestureClip: ClipFn = staged(facepalmGestureDef, buildFacepalmDef, { peak: 0.5 });

// ---------------------------------------------------------------------------
// head_scratch / chin_stroke — the thinking pair
// ---------------------------------------------------------------------------

function buildHeadScratchDef(p: Params): ClipDef {
  const I = p.intensity ?? 1, scratches = Math.max(1, Math.round(p.scratches ?? 3));
  const hand = scaleArm([128, -64], I), companion = scaleArm([10, 6], I);
  const tilt = (sideOf(p) === 0 ? 0 : sideOf(p)) * 5 * I; // head tips toward the hand
  const rep = { armR: hand, armL: hand, headTilt: 0, look: [0, 0] as [number, number], mood: 'puzzled' as const };
  const keys: StateKey[] = [
    { t: 0, state: gestureBaseFor(rep) },
    {
      t: 0.45,
      state: { ...sideArms(p, hand, companion), headTilt: tilt, look: gaze(p, 0.3, -0.35), mood: 'puzzled' },
      moveSecs: 0.35, ease: 'eo',
    },
  ];
  for (let j = 1; j <= 2 * scratches - 1; j++) {
    const elbow = j % 2 === 1 ? -42 : -64; // lift, dig, lift, dig…
    keys.push({
      t: 0.45 + 0.26 * j,
      state: sideArms(p, scaleArm([128, elbow], I), companion),
      moveSecs: 0.14,
    });
  }
  const duration = 0.45 + 0.26 * (2 * scratches - 1) + 0.6;
  keys.push({ t: duration, state: baseFor(rep), moveSecs: 0.4 });
  return {
    id: 'head_scratch', duration, loop: 'none', rootMotion: { kind: 'none' },
    params: {
      intensity: INTENSITY, speed: SPEED, side: SIDE,
      scratches: { def: 3, min: 1, max: 5 },
    },
    tracks: [{ kind: 'state', keys }],
  };
}
export const headScratchDef: ClipDef = buildHeadScratchDef({ intensity: 1, side: 1, scratches: 3 });
/** head_scratch — the puzzled scratch: hand up to the side of the head
 *  ([128,-64]), head tipped toward it, gaze up-and-away, then `scratches`
 *  dig cycles (elbow -64 ↔ -42 at 0.26 s). Duration is scratch-derived
 *  (2.35 s at 3). */
export const headScratchClip: ClipFn = staged(headScratchDef, buildHeadScratchDef, { peak: 0.45, amount: 0.7 });

function buildChinStrokeDef(p: Params): ClipDef {
  const I = p.intensity ?? 1, strokes = Math.max(1, Math.round(p.strokes ?? 2));
  const chin = scaleArm([48, -118], I); // POSES.think's hand-to-chin arm
  const out = scaleArm([48, -102], I);
  const companion = scaleArm([20, -30], I); // POSES.think's other arm
  const rep = { armR: chin, armL: chin, headTilt: 0, look: [0, 0] as [number, number], mood: 'puzzled' as const };
  const keys: StateKey[] = [
    { t: 0, state: gestureBaseFor(rep) },
    {
      t: 0.5,
      state: { ...sideArms(p, chin, companion), headTilt: 6 * I, look: gaze(p, 0.4, -0.3), mood: 'puzzled' },
      moveSecs: 0.4,
    },
  ];
  for (let k = 1; k <= strokes; k++) {
    keys.push({ t: 0.5 + 0.6 * k - 0.3, state: sideArms(p, out, companion), moveSecs: 0.28 });
    if (k < strokes) keys.push({ t: 0.5 + 0.6 * k, state: sideArms(p, chin, companion), moveSecs: 0.28 });
  }
  keys.push({
    t: 0.5 + 0.6 * strokes * 0.5,
    state: { look: gaze(p, -0.15, -0.35) }, moveSecs: 0.6,
  });
  const duration = 0.5 + 0.6 * strokes + 0.5;
  keys.push({ t: duration, state: baseFor(rep), moveSecs: 0.45 });
  return {
    id: 'chin_stroke', duration, loop: 'none', rootMotion: { kind: 'none' },
    params: {
      intensity: INTENSITY, speed: SPEED, side: SIDE,
      strokes: { def: 2, min: 1, max: 4 },
    },
    tracks: [{ kind: 'state', keys }],
  };
}
export const chinStrokeDef: ClipDef = buildChinStrokeDef({ intensity: 1, side: 1, strokes: 2 });
/** chin_stroke — thinking, stroked: POSES.think's hand-to-chin arm, but
 *  the hand STROKES the chin (`strokes` slow elbow cycles -118 ↔ -102 at
 *  0.6 s) while the gaze drifts from up-right to down-left. The motion is
 *  the difference from cliplib's think_clip (a held pose + gaze drift).
 *  Duration is stroke-derived (2.2 s at 2). */
export const chinStrokeClip: ClipFn = staged(chinStrokeDef, buildChinStrokeDef, { peak: 0.5, amount: 0.6 });

// ---------------------------------------------------------------------------
// arms_crossed / arms_unfold — the posture pair (crossed ENDS held)
// ---------------------------------------------------------------------------

/** The held crossed state at the given params — arms_crossed's final
 *  values and arms_unfold's first key, shared so the pair chains exactly. */
export function armsCrossedFinal(p: Params = {}): Partial<ToonState> {
  const I = p.intensity ?? 1;
  return {
    armL: scaleArm([56, -96], I), armR: scaleArm([62, -88], I),
    lean: -2 * I, headTilt: 2 * I, mood: 'suspicious',
  };
}

function buildArmsCrossedDef(p: Params): ClipDef {
  const I = p.intensity ?? 1;
  const crossed: Partial<ToonState> = {
    armL: scaleArm([52, -96], I), armR: scaleArm([58, -88], I),
    lean: -2 * I, headTilt: 2 * I, mood: 'suspicious',
  };
  return {
    id: 'arms_crossed', duration: 1.6, loop: 'none', rootMotion: { kind: 'none' },
    params: { intensity: INTENSITY, speed: SPEED },
    tracks: [{
      kind: 'state',
      keys: [
        { t: 0, state: gestureBaseFor(crossed) },
        { t: 0.5, state: crossed, moveSecs: 0.42, ease: 'eio' },
        // settle-in: the fold deepens a few degrees once it lands
        { t: 0.78, state: armsCrossedFinal(p), moveSecs: 0.2 },
      ],
    }],
  };
}
export const armsCrossedDef: ClipDef = buildArmsCrossedDef({ intensity: 1 });
/** arms_crossed — the fold: both arms cross the chest (L [52,-96],
 *  R [58,-88] — R layered higher), body settles back, suspicious face;
 *  the fold deepens at 0.78 s and then HOLDS — this is a posture-ENTRY
 *  clip: it ends crossed (the state holds past duration by the contract's
 *  outro semantics). Exit with arms_unfold. 1.6 s. */
export const armsCrossedClip: ClipFn = staged(armsCrossedDef, buildArmsCrossedDef, { peak: 0.78, amount: 0.7 });

function buildArmsUnfoldDef(p: Params): ClipDef {
  const flourish: Partial<ToonState> = {
    armL: scaleArm([74, -18], p.intensity ?? 1), armR: scaleArm([74, -18], p.intensity ?? 1),
    lean: 1 * (p.intensity ?? 1), headTilt: 0, mood: 'relieved',
  };
  return {
    id: 'arms_unfold', duration: 1.2, loop: 'none', rootMotion: { kind: 'none' },
    params: { intensity: INTENSITY, speed: SPEED },
    tracks: [{
      kind: 'state',
      keys: [
        { t: 0, state: armsCrossedFinal(p) },
        { t: 0.55, state: flourish, moveSecs: 0.35, ease: 'overshoot' },
        { t: 1.2, state: baseFor(flourish), moveSecs: 0.4 },
      ],
    }],
  };
}
export const armsUnfoldDef: ClipDef = buildArmsUnfoldDef({ intensity: 1 });
/** arms_unfold — the release: starts EXACTLY at arms_crossed's held final
 *  state (armsCrossedFinal — the pair chains with no pop), swings wide
 *  through an overshoot flourish at 0.55 s with a relieved face, and
 *  comes home by 1.2 s. */
export const armsUnfoldClip: ClipFn = staged(armsUnfoldDef, buildArmsUnfoldDef, { peak: 0.55, amount: 0.5 });

// ---------------------------------------------------------------------------
// hands_on_hips / surrender_hands — held postures
// ---------------------------------------------------------------------------

function buildHandsOnHipsDef(p: Params): ClipDef {
  const I = p.intensity ?? 1;
  const hips: Partial<ToonState> = {
    armL: scaleArm([36, -108], I), armR: scaleArm([36, -108], I),
    lean: -3 * I, bob: -2 * I, headTilt: -2 * I, mood: 'proud',
  };
  return {
    id: 'hands_on_hips', duration: 1.5, loop: 'none', rootMotion: { kind: 'none' },
    params: { intensity: INTENSITY, speed: SPEED },
    tracks: [{
      kind: 'state',
      keys: [
        { t: 0, state: gestureBaseFor(hips) },
        { t: 0.45, state: hips, moveSecs: 0.32, ease: 'overshoot' },
      ],
    }],
  };
}
export const handsOnHipsDef: ClipDef = buildHandsOnHipsDef({ intensity: 1 });
/** hands_on_hips — the power stance: both elbows flare to the hips
 *  ([36,-108]), chest out (lean -3), chin up, proud face, arriving with
 *  overshoot at 0.45 s and HOLDING (posture-entry, like arms_crossed).
 *  Generalises POSES.boast's one-hand-on-hip to both hands. 1.5 s. */
export const handsOnHipsClip: ClipFn = staged(handsOnHipsDef, buildHandsOnHipsDef, { peak: 0.45, amount: 0.8 });

function buildSurrenderDef(p: Params): ClipDef {
  const I = p.intensity ?? 1;
  const up: Partial<ToonState> = {
    armL: scaleArm([168, 6], I), armR: scaleArm([168, 6], I),
    headTilt: -2 * I, mood: 'worried',
  };
  const leanKeys: ScalarKey[] = [
    [0, 0], [0.5, 2 * I, 0.3], [0.66, 1.1 * I, 0.12], [0.8, 2.7 * I, 0.12],
    [0.94, 1.7 * I, 0.12], [1.08, 2.3 * I, 0.12], [2.0, 2 * I, 0.5],
  ];
  return {
    id: 'surrender_hands', duration: 2.0, loop: 'none', rootMotion: { kind: 'none' },
    params: { intensity: INTENSITY, speed: SPEED },
    tracks: [
      {
        kind: 'state',
        keys: [
          { t: 0, state: gestureBaseFor(up) },
          { t: 0.5, state: up, moveSecs: 0.36, ease: 'eo' },
        ],
      },
      // fear wobble on lean — lean lives ONLY on this track (one owner)
      { kind: 'scalar', field: 'lean', keys: leanKeys },
    ],
  };
}
export const surrenderDef: ClipDef = buildSurrenderDef({ intensity: 1 });
/** surrender_hands — both hands UP and open: arms straight overhead
 *  ([168,6] — higher and straighter than celebrate's bent 150°, the
 *  palms-out read), worried face, and a fast small lean wobble (the fear
 *  shake) riding the held posture. Ends holding. 2.0 s. */
export const surrenderClip: ClipFn = staged(surrenderDef, buildSurrenderDef, { peak: 0.5, amount: 0.5 });

// ---------------------------------------------------------------------------
// stop_palm — the wall
// ---------------------------------------------------------------------------

function buildStopPalmDef(p: Params): ClipDef {
  const I = p.intensity ?? 1;
  const palm = scaleArm([96, -2], I), brace = scaleArm([20, -14], I);
  return {
    id: 'stop_palm', duration: 1.4, loop: 'none', rootMotion: { kind: 'none' },
    params: { intensity: INTENSITY, speed: SPEED, side: SIDE },
    tracks: [{
      kind: 'state',
      keys: [
        { t: 0, state: gestureBaseFor({ armR: palm, armL: palm, headTurn: 0, mood: 'neutral' }) },
        {
          t: 0.3,
          state: { ...sideArms(p, palm, brace), mood: 'determined', headTurn: 0.1 * I * sxOf(p) },
          moveSecs: 0.2, ease: 'snap',
        },
        { t: 1.4, state: baseFor({ armR: palm, armL: palm, headTurn: 0, mood: 'neutral' }), moveSecs: 0.35 },
      ],
    }],
  };
}
export const stopPalmDef: ClipDef = buildStopPalmDef({ intensity: 1, side: 1 });
/** stop_palm — HALT: one arm thrusts straight out, elbow locked ([96,-2]),
 *  arriving with a snap at 0.30 s; recoil() rings the body briefly (the
 *  palm meeting its invisible wall — the settle-out; this clip owns none
 *  of recoil's channels). Determined face, the other arm braced. `side`
 *  0 = the double-handed stop. 1.4 s. */
export const stopPalmClip: ClipFn = staged(stopPalmDef, buildStopPalmDef, {
  peak: 0.3,
  recoil: (lt) => recoil(lt, 0.3, 0.55, 1, { bobPx: 2.5, squashAmt: 0.03, leanDeg: 2, headDeg: 1.2 }),
});

// ---------------------------------------------------------------------------
// shrug_gesture — POSES.shrug via poseTrack, the DOUBLE shrug (fn-native)
// ---------------------------------------------------------------------------

const SHRUG_LIFT_KEYS: PoseKey[] = [
  [0, 0], [0.42, 1, 0.34, overshoot], [0.74, 0.55, 0.22], [1.02, 1, 0.24, overshoot], [1.55, 0, 0.4],
];
const SHRUG_LOOK_KEYS: PoseKey[] = [
  [0, 0], [0.42, -0.35, 0.3], [1.55, 0, 0.35],
];

export const shrugGestureDef: ClipDef = {
  id: 'shrug_gesture', duration: 1.55, loop: 'none', rootMotion: { kind: 'none' },
  params: { intensity: INTENSITY, speed: SPEED },
  tracks: [], // fn-native: poseTrack over POSES.shrug is the behaviour
};
/** shrug_gesture — the DOUBLE shrug, fn-native on motion.ts poseTrack:
 *  a lift scalar (poseTrack over SHRUG_LIFT_KEYS, overshoot arrivals)
 *  scales POSES.shrug's deviation from base — rise, half-release, rise
 *  AGAIN (the second lift is the joke: really, truly, no idea), home.
 *  The gaze rolls up (look y -0.35) on its own poseTrack. Distinct from
 *  cliplib's shrug_clip (single pulse via the state-track bridge). */
export const shrugGestureClip: ClipFn = (t, params) => {
  const p = resolveClipParams(shrugGestureDef, params);
  const lt = t * (Number.isFinite(p.speed) ? p.speed : 1);
  const I = p.intensity ?? 1;
  const lift = poseTrack(SHRUG_LIFT_KEYS, lt);
  const core = mergePartials(
    scalePose(POSES.shrug, lift * I),
    { look: [0, clamp(poseTrack(SHRUG_LOOK_KEYS, lt) * I, -1, 1)] as [number, number] },
  );
  const anti = anticipation(lt, 0.42, {
    amount: I * 0.7, direction: 1, duration: 0.34,
  });
  return mergePartials(anti, core);
};

// ---------------------------------------------------------------------------
// airmark_quotes — the comedy quotes
// ---------------------------------------------------------------------------

function buildAirQuotesDef(p: Params): ClipDef {
  const I = p.intensity ?? 1, wiggles = Math.max(1, Math.round(p.wiggles ?? 2));
  const up = scaleArm([128, -38], I), bottom = scaleArm([128, -60], I);
  const keys: StateKey[] = [
    { t: 0, state: gestureBaseFor({ armL: up, headTilt: 0 }) },
    {
      t: 0.4,
      state: { armL: up, armR: up, mood: 'sly', lean: 1 * I, headTilt: 3 * I },
      moveSecs: 0.3, ease: 'overshoot',
    },
  ];
  for (let k = 0; k < wiggles; k++) {
    keys.push({
      t: 0.58 + 0.36 * k,
      state: { armL: bottom, armR: bottom, headTilt: 5 * I },
      moveSecs: 0.13, ease: 'snap',
    });
    keys.push({
      t: 0.76 + 0.36 * k,
      state: { armL: up, armR: up, headTilt: 3 * I },
      moveSecs: 0.13,
    });
  }
  const duration = 0.76 + 0.36 * (wiggles - 1) + 0.5;
  keys.push({
    t: duration,
    state: baseFor({ armL: up, armR: up, headTilt: 0, lean: 0, mood: 'sly' }),
    moveSecs: 0.4,
  });
  return {
    id: 'airmark_quotes', duration, loop: 'none', rootMotion: { kind: 'none' },
    params: {
      intensity: INTENSITY, speed: SPEED,
      wiggles: { def: 2, min: 1, max: 4 },
    },
    tracks: [{ kind: 'state', keys }],
  };
}
export const airQuotesDef: ClipDef = buildAirQuotesDef({ intensity: 1, wiggles: 2 });
/** airmark_quotes — the so-called "quotes": both hands up beside the head
 *  ([128,-38]), then `wiggles` double-bend finger-wiggles (elbow dips to
 *  -60 and back at 0.36 s), head bobbing slyly with each wiggle. The
 *  fingers are elbow theatre — there are no finger channels; the paired
 *  rhythm is the read. Duration is wiggle-derived (1.62 s at 2). */
export const airQuotesClip: ClipFn = staged(airQuotesDef, buildAirQuotesDef, { peak: 0.58, amount: 0.6 });

// ---------------------------------------------------------------------------
// The spec table — every gesture's peak, for QA seats and the unit tests
// ---------------------------------------------------------------------------

export interface GestureSpec {
  /** clip-local time of the peak at DEFAULT params */
  peakT: number;
  /** the exact channel values at the peak (default params) — asserted by
   *  tests6/18 for both the fn and evalClip(def) */
  peak: Partial<ToonState>;
  note: string;
}

export const GESTURE_SPEC: Record<string, GestureSpec> = {
  point_at: {
    peakT: 0.42,
    peak: { armR: [92, -6], armL: [12, 8], lean: 2, headTurn: 0.15, look: [0.55, 0.05], mood: 'neutral' },
    note: 'gaze arrived at 0.30 (stub lead); arm + lean land here',
  },
  wave_hello: {
    peakT: 0.4,
    peak: { armR: [150, 10], mood: 'happy', bob: -2 },
    note: 'raised with overshoot; wags follow',
  },
  wave_goodbye: {
    peakT: 0.45,
    peak: { armR: [148, 8], mood: 'happy' },
    note: 'the cheerful top of the wave, before the sag',
  },
  beckon: {
    peakT: 0.66,
    peak: { armR: [76, -108], mood: 'sly', look: [0, 0.12] },
    note: 'first full curl',
  },
  thumbs_up: {
    peakT: 0.38,
    peak: { armR: [64, -96], mood: 'proud', bob: -3 },
    note: 'fist popped, first approval bounce',
  },
  thumbs_down: {
    peakT: 0.34,
    peak: { armR: [46, -14], mood: 'deadpan' },
    note: 'the slam instant — recoil is exactly {} here and rings after',
  },
  count_on_fingers: {
    peakT: 2.13,
    peak: { armR: [94, -32], mood: 'happy', look: [0.3, -0.1], headTilt: 2 },
    note: 'the final (5th) count lands; peakT is counts-dependent',
  },
  applaud: {
    peakT: 0.69,
    peak: { armL: [88, -52], armR: [88, -52], bob: -1.5, mood: 'happy' },
    note: 'first contact; contacts at 0.35 + k·interval',
  },
  facepalm_gesture: {
    peakT: 0.5,
    peak: { armR: [120, 78], armL: [10, 6], headTilt: -6, lean: 4, mood: 'embarrassed', bob: 2 },
    note: 'POSES.facepalm exact at contact; the sigh deepens after',
  },
  head_scratch: {
    peakT: 0.45,
    peak: { armR: [128, -64], headTilt: 5, look: [0.3, -0.35], mood: 'puzzled' },
    note: 'hand planted; dig cycles follow',
  },
  chin_stroke: {
    peakT: 0.5,
    peak: { armR: [48, -118], headTilt: 6, look: [0.4, -0.3], mood: 'puzzled' },
    note: 'hand to chin (POSES.think arm); strokes follow',
  },
  arms_crossed: {
    peakT: 0.78,
    peak: { armL: [56, -96], armR: [62, -88], lean: -2, headTilt: 2, mood: 'suspicious' },
    note: 'the settle-deepened fold (armsCrossedFinal); holds past duration',
  },
  arms_unfold: {
    peakT: 0.55,
    peak: { armL: [74, -18], armR: [74, -18], lean: 1, mood: 'relieved' },
    note: 'the wide flourish mid-release',
  },
  hands_on_hips: {
    peakT: 0.45,
    peak: { armL: [36, -108], armR: [36, -108], lean: -3, bob: -2, headTilt: -2, mood: 'proud' },
    note: 'the stance lands; holds past duration',
  },
  surrender_hands: {
    peakT: 0.5,
    peak: { armL: [168, 6], armR: [168, 6], lean: 2, headTilt: -2, mood: 'worried' },
    note: 'hands fully up; the lean wobble rides after',
  },
  stop_palm: {
    peakT: 0.3,
    peak: { armR: [96, -2], mood: 'determined', headTurn: 0.1 },
    note: 'the palm hits the wall — recoil is exactly {} here and rings after',
  },
  shrug_gesture: {
    peakT: 0.42,
    peak: { armL: [75, -60], armR: [75, -60], bob: -6, mood: 'neutral', look: [0, -0.35] },
    note: 'POSES.shrug exact at lift 1 (fn-native — no def equality)',
  },
  airmark_quotes: {
    peakT: 0.58,
    peak: { armL: [128, -60], armR: [128, -60], headTilt: 5, mood: 'sly' },
    note: 'first wiggle bottom',
  },
};

// ---------------------------------------------------------------------------
// The registry — discovery / recipes / controllers resolve ids through here
// ---------------------------------------------------------------------------

export interface LibraryGesture { id: string; def: ClipDef; fn: ClipFn }

/** Every gesture by id. */
export const GESTURE_LIBRARY: Record<string, LibraryGesture> = {
  point_at: { id: 'point_at', def: pointAtDef, fn: pointAtClip },
  wave_hello: { id: 'wave_hello', def: waveHelloDef, fn: waveHelloClip },
  wave_goodbye: { id: 'wave_goodbye', def: waveGoodbyeDef, fn: waveGoodbyeClip },
  beckon: { id: 'beckon', def: beckonDef, fn: beckonClip },
  thumbs_up: { id: 'thumbs_up', def: thumbsUpDef, fn: thumbsUpClip },
  thumbs_down: { id: 'thumbs_down', def: thumbsDownDef, fn: thumbsDownClip },
  count_on_fingers: { id: 'count_on_fingers', def: countDef, fn: countClip },
  applaud: { id: 'applaud', def: applaudDef, fn: applaudClip },
  facepalm_gesture: { id: 'facepalm_gesture', def: facepalmGestureDef, fn: facepalmGestureClip },
  head_scratch: { id: 'head_scratch', def: headScratchDef, fn: headScratchClip },
  chin_stroke: { id: 'chin_stroke', def: chinStrokeDef, fn: chinStrokeClip },
  arms_crossed: { id: 'arms_crossed', def: armsCrossedDef, fn: armsCrossedClip },
  arms_unfold: { id: 'arms_unfold', def: armsUnfoldDef, fn: armsUnfoldClip },
  hands_on_hips: { id: 'hands_on_hips', def: handsOnHipsDef, fn: handsOnHipsClip },
  surrender_hands: { id: 'surrender_hands', def: surrenderDef, fn: surrenderClip },
  stop_palm: { id: 'stop_palm', def: stopPalmDef, fn: stopPalmClip },
  shrug_gesture: { id: 'shrug_gesture', def: shrugGestureDef, fn: shrugGestureClip },
  airmark_quotes: { id: 'airmark_quotes', def: airQuotesDef, fn: airQuotesClip },
};

/** All gesture ClipDefs (catalog + controller resolution), id order. */
export const GESTURE_DEFS: ClipDef[] = Object.values(GESTURE_LIBRARY).map((g) => g.def);

/** getGestureDef(id) — throws loud on an unknown id (Rule 8). */
export function getGestureDef(id: string): ClipDef {
  const g = GESTURE_LIBRARY[id];
  if (!g) throw new Error(`gestures: unknown gesture id '${id}' (see GESTURE_LIBRARY)`);
  return g.def;
}

/** getGestureFn(id) — throws loud on an unknown id (Rule 8). */
export function getGestureFn(id: string): ClipFn {
  const g = GESTURE_LIBRARY[id];
  if (!g) throw new Error(`gestures: unknown gesture id '${id}' (see GESTURE_LIBRARY)`);
  return g.fn;
}
