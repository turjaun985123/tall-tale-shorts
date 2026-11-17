// fixtures/geometry-golden.ts — THE GEOMETRY GOLDEN FIXTURE (P0-01).
//
// A declared scene for the geometry golden (qa_visual.py geometry-verify),
// composed ENTIRELY from house blocks — the same pure functions a shot's
// draw() composes (clips, the locomotion controller, the priority rig,
// gazeAt, envStateAt) — so it evaluates in bun with NO renderer, NO
// browser and NO native binary. That is what makes the geometry golden
// branch-agnostic: the Chrome-era check and the native film telemetry
// both audit this same staging layer.
//
// Universality (charter law): the fixture is not fitted to any project.
// It exercises the geometry contract at THREE shipped character scales
// (adult 1.75 m, kid-height 1.1 m, small 0.5 m — the scale-matrix spirit
// of b2-18 E2) through the generic surfaces every film uses:
//   - distance-law locomotion with the painter's lock stride (foot-drift
//     is measured whole-path by traceScene and gated by scanTrace),
//   - the locomotion controller + priority rig (walk → stop),
//   - gaze solved against a second character's position,
//   - the wind environment field and a slow camera dolly.
//
// The golden asserts RELATIONS over this fixture, never stored hashes
// (identity law A-4): cold frame N ≡ sequential frame N, and the anomaly
// scan reports zero FAILs. See docs/GOLDEN.md for the law; the executable
// mirror is tools/qa-pack.json (kind: "geometry").

import { mergePartials, evalClip, type ClipDef } from '../../src/core/clips';
import { resolveState } from '../../src/core/controller';
import {
  evaluatePriorityRig, resolvePriority, locomotionController, locomotionAnchors,
  type ClipSet, type PriorityRig,
} from '../../src/core/control';
import { locomotion, nativeLockStride, type LocomotionSpec } from '../../src/core/locomotion';
import { gazeAt } from '../../src/core/face';
import type { TraceSpec } from '../../src/core/qaframes';
import type { Vec3Like } from '../../src/core/motion';

const CLIPS: ClipSet = {
  idle: { id: 'idle', duration: 2, loop: 'wrap', tracks: [
    { kind: 'scalar', field: 'bob', keys: [[0, 0], [1, 3, 1, 'smootherstep'], [2, 0, 1, 'smootherstep']] },
    { kind: 'face', keys: [{ t: 0, mood: 'neutral' }] },
  ] } satisfies ClipDef,
  walk: { id: 'walk', duration: 0.84, loop: 'wrap', tracks: [
    { kind: 'scalar', field: 'phase', keys: [[0, 0], [0.84, Math.PI * 2, 0.84, 'linear']] },
    { kind: 'scalar', field: 'lean', keys: [[0, 6]] },
    { kind: 'face', keys: [{ t: 0, mood: 'neutral' }] },
  ] } satisfies ClipDef,
  run: { id: 'run', duration: 0.6, loop: 'wrap', tracks: [
    { kind: 'scalar', field: 'phase', keys: [[0, 0], [0.6, Math.PI * 2, 0.6, 'linear']] },
    { kind: 'scalar', field: 'lean', keys: [[0, 14]] },
    { kind: 'face', keys: [{ t: 0, mood: 'determined' }] },
  ] } satisfies ClipDef,
};

const RIG: PriorityRig = { base: locomotionController(), states: [] };

function walker(height: number, speed: number, walkDur: number, decelDur: number, start: [number, number]) {
  const loco: LocomotionSpec = {
    start,
    heading: Math.PI / 2, // travel +x
    height,
    stride: nativeLockStride(height),
    segments: [
      { kind: 'steady', style: 'normal', speed, dur: walkDur },
      { kind: 'decel', style: 'normal', fromSpeed: speed, dur: decelDur },
    ],
  };
  const drive = locomotion(loco);
  const stopAt = walkDur + decelDur;
  const anchors = locomotionAnchors({ walkAt: 0.2, idleAt: stopAt });
  const posAt = (t: number): Vec3Like => { const f = drive(t); return { x: f.at[0], y: 0, z: f.at[1] }; };
  return { loco, posAt, stopAt, anchors };
}

// The small (0.5 m) character stands on a 0.55 m crate: the adult's gaze
// down at it stays inside what the face can express (scanTrace gaze WARN
// band is 10°) — the fixture stages an honest, sellable look, not a
// saturated one.
const SMALL_POS: Vec3Like = { x: 2.0, y: 0.85, z: -0.4 };
const CAM_POS: Vec3Like = { x: 0, y: 1.6, z: 7 };
const CAM_LOOK: Vec3Like = { x: 0.2, y: 1.0, z: 0 };

const SMALL_CLIP: ClipDef = { id: 'small-idle', duration: 1.6, loop: 'wrap', tracks: [
  { kind: 'scalar', field: 'bob', keys: [[0, 0], [0.8, 2, 0.8, 'smootherstep'], [1.6, 0, 0.8, 'smootherstep']] },
  { kind: 'face', keys: [{ t: 0, mood: 'happy' }] },
] };

export function buildGeometrySpec(): TraceSpec {
  const adult = walker(1.75, 1.3, 3.0, 0.7, [-3.4, 1.0]);
  const kid = walker(1.1, 1.1, 3.0, 0.8, [-3.4, 2.2]);
  const rigChar = (w: ReturnType<typeof walker>, height: number, gazeFrom?: number) => ({
    height,
    loco: w.loco,
    posAt: w.posAt,
    ...(gazeFrom !== undefined
      ? { gazeTarget: (t: number) => (t >= gazeFrom ? SMALL_POS : undefined) }
      : {}),
    stateAt: (t: number) => {
      const base = evaluatePriorityRig(RIG, CLIPS, w.anchors, t);
      if (gazeFrom === undefined || t < gazeFrom) return base;
      const g = gazeAt({ pos: w.posAt(t), height }, SMALL_POS, { pos: CAM_POS, look: CAM_LOOK });
      return mergePartials(base, { look: g.look, headTurn: g.headTurn });
    },
    clipsAt: (t: number) => [resolveState(RIG.base, w.anchors, t).clip,
      ...resolvePriority(RIG, w.anchors, t).map((x) => x.clip)],
    controllerAt: (t: number) => {
      const r = resolveState(RIG.base, w.anchors, t);
      return r.blendFrom ? `${r.blendFrom}→${r.stateId}` : r.stateId;
    },
  });
  return {
    duration: 6,
    chars: [
      { id: 'adult', ...rigChar(adult, 1.75, adult.stopAt) },
      { id: 'kid', ...rigChar(kid, 1.1) },
      {
        id: 'small',
        height: 0.5,
        posAt: () => SMALL_POS,
        stateAt: (t) => evalClip(SMALL_CLIP, t),
        clipsAt: () => ['small-idle'],
      },
    ],
    envParams: { wind: 0.55, seed: 3 },
    camAt: (t) => ({ pos: [-0.5 + t * 0.06, 1.6, 7], look: [0.2, 1.0, 0], fov: 36 }),
    cam: { pos: CAM_POS, look: CAM_LOOK, fov: 36 },
    shotAt: (t) => (t < 3 ? 'S01' : 'S02'),
  };
}
