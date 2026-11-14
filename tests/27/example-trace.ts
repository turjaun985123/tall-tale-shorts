// example-trace.ts — Agent 27's staged example: ONE trace spec for a
// two-character beat, composed ENTIRELY from house blocks (the same pure
// functions a shot's draw() would compose), so the state trace + anomaly
// scan run in node with no browser:
//
//   Finn (kid-height fox kit) walks in along Agent 11's locomotion path,
//   stops, GASPS at an injured bird (Agent 10 priority rig preempting the
//   Agent 10 locomotion controller), then watches it — gaze solved by
//   Agent 16's gazeAt against the bird's position function — until the
//   bird recovers and flies off. Wind from Agent 22's envStateAt; camera
//   a slow dolly declared as CamState.
//
// In a real film this spec is written alongside shots.ts and mirrors its
// staging decisions (same anchors, same path spec, same camera) — the
// trace is only as honest as that mirroring, which is why it lives next
// to the scene it describes. Run it: bun trace-scene.mjs

import { mergePartials, evalClip, type ClipDef } from '../../template/src/core/clips';
import { resolveState } from '../../template/src/core/controller';
import {
  evaluatePriorityRig, resolvePriority, locomotionController, locomotionAnchors,
  type ClipSet, type PriorityRig,
} from '../../template/src/core/control';
import { locomotion, nativeLockStride, type LocomotionSpec } from '../../template/src/core/locomotion';
import { gazeAt } from '../../template/src/core/face';
import type { TraceSpec } from '../../template/src/core/qaframes';
import type { Vec3Like } from '../../template/src/core/motion';

// ── Finn's clips (house channel shapes; valid moods + easings) ─────────────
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
  gasp: { id: 'gasp', duration: 2, tracks: [
    // squash keys are 0-based DELTAS (toon.ts:192/282) — the shape
    // reactCue/moodCue emit: dip −0.14, overshoot +0.05, settle to 0.
    { kind: 'scalar', field: 'squash', keys: [[0, 0], [0.18, -0.14, 0.18, 'smootherstep'], [0.5, 0.05, 0.32, 'smootherstep'], [1.2, 0, 0.7, 'smootherstep']] },
    { kind: 'face', keys: [{ t: 0, mood: 'shock', look: [0.3, -0.2] }] },
  ] } satisfies ClipDef,
};

const RIG: PriorityRig = {
  base: locomotionController(),
  states: [
    { id: 'gasp', clip: 'gasp', band: 'react', at: 'word', anchor: 'bird', hold: 1.6, blendIn: 0.08, blendOut: 0.3 },
  ],
};

const ANCHORS = { ...locomotionAnchors({ walkAt: 0.2, idleAt: 4.8 }), bird: 5.0 };

// ── Finn's path (Agent 11): walk 4 s at 1.1 m/s, decel to a stop at 4.8.
//    stride is the painter's LOCK stride for his height (nativeLockStride)
//    — the documented composition for planted feet: net slide ≈ 0, only
//    the ≈4-unit sinusoidal wobble remains for the drift metric to see.
export const FINN_LOCO: LocomotionSpec = {
  start: [-3.4, 1.0],
  heading: Math.PI / 2, // travel +x
  height: 1.1,
  stride: nativeLockStride(1.1),
  segments: [
    { kind: 'steady', style: 'normal', speed: 1.1, dur: 4.0 },
    { kind: 'decel', style: 'normal', fromSpeed: 1.1, dur: 0.8 },
  ],
};
const drive = locomotion(FINN_LOCO);
const finnPos = (t: number): Vec3Like => { const f = drive(t); return { x: f.at[0], y: 0, z: f.at[1] }; };

// ── the bird: grounded + injured deeper in the set (z=-1.5, so Finn's
//    stopped gaze at it is a forward look the face can actually sell),
//    until 9.5 s, then a rising arc away ────────────────────────────────
const birdPos = (t: number): Vec3Like =>
  t < 9.5 ? { x: 1.9, y: 0.12, z: -1.5 } : { x: 1.9 + (t - 9.5) * 0.9, y: 0.12 + (t - 9.5) * 0.55, z: -1.5 - (t - 9.5) * 0.3 };

const BIRD_CLIP: ClipDef = { id: 'bird-flutter', duration: 1.2, loop: 'wrap', tracks: [
  { kind: 'scalar', field: 'bob', keys: [[0, 0], [0.6, 2, 0.6, 'smootherstep'], [1.2, 0, 0.6, 'smootherstep']] },
  { kind: 'face', keys: [{ t: 0, mood: 'sad' }, { t: 9.5, mood: 'happy' }] },
] };

const CAM_POS: Vec3Like = { x: 0, y: 1.6, z: 7 };
const CAM_LOOK: Vec3Like = { x: 0.2, y: 1.0, z: 0 };

export function buildTraceSpec(): TraceSpec {
  return {
    duration: 12,
    chars: [
      {
        id: 'finn',
        height: 1.1,
        loco: FINN_LOCO,
        posAt: finnPos,
        // gaze is audited only once Finn has stopped and is LOOKING
        // (t ≥ 4.8) — before that he is walking in, eyes ahead.
        gazeTarget: (t) => (t >= 4.8 ? birdPos(t) : undefined),
        stateAt: (t) => {
          const base = evaluatePriorityRig(RIG, CLIPS, ANCHORS, t);
          // from the stop (4.8 s) Finn watches the bird: gazeAt's face
          // values layer over the rig (face layer is last in LAYER_ORDER).
          if (t < 4.8) return base;
          const g = gazeAt({ pos: finnPos(t), height: 1.1 }, birdPos(t), { pos: CAM_POS, look: CAM_LOOK });
          return mergePartials(base, { look: g.look, headTurn: g.headTurn });
        },
        clipsAt: (t) => {
          const names = [resolveState(RIG.base, ANCHORS, t).clip];
          for (const w of resolvePriority(RIG, ANCHORS, t)) if (!names.includes(w.clip)) names.push(w.clip);
          return names;
        },
        controllerAt: (t) => {
          const r = resolveState(RIG.base, ANCHORS, t);
          return r.blendFrom ? `${r.blendFrom}→${r.stateId}` : r.stateId;
        },
      },
      {
        id: 'bird',
        height: 0.35,
        posAt: birdPos,
        stateAt: (t) => evalClip(BIRD_CLIP, t),
        clipsAt: () => ['bird-flutter'],
      },
    ],
    envParams: { wind: 0.55, seed: 3 },
    camAt: (t) => ({ pos: [-0.5 + t * 0.06, 1.6, 7], look: [0.2, 1.0, 0], fov: 36 }),
    cam: { pos: CAM_POS, look: CAM_LOOK, fov: 36 },
    shotAt: (t) => (t < 4 ? 'S01' : t < 8.5 ? 'S02' : 'S03'),
  };
}
