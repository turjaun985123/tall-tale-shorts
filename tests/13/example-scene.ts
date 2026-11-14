// example-scene.ts — Agent 13 staged example: ONE hop, directed entirely with
// mechanics.ts, in shots.ts idiom (a pure function of local time lt that
// returns the Partial the shot would pass to its single toon.set(...) call).
// NOT a project file and NOT rendered in this seat — it is staged here for
// the Phase-2 gate / Agent 27 QA to render later. Timeline (seconds):
//   0.00–0.38  anticipation: the character winds LEFT for a hop to the RIGHT
//   0.38       the hop fires (root motion belongs to the shot's Toon#at —
//              clips/mechanics never move the root, ADR-1)
//   0.38–1.00  airborne: drag trails the head/arms behind the fast turn
//   1.00       landing: squash follow-through + a light-mass recoil ring
//   1.25–1.75  weight transfers onto the right hip (weightShiftTo)
//   walk demo  bodyMechanicsWalk(phase): sway locked to the step phase
import { mergePartials } from '../../template/src/core/clips';
import { poseTrack } from '../../template/src/core/motion';
import {
  anticipation, drag, exaggerate, followThrough, overlap, recoil,
  squashStretch, weightShiftPhase, weightShiftTo,
} from '../../template/src/core/mechanics';
import type { PartialDriver } from '../../template/src/core/mechanics';
import type { ToonState } from '../../template/src/core/toon';

/** The hop's fast head turn + arm swing as a pure driver (any t, any order). */
export const hopDriver: PartialDriver = (x) => ({
  headTurn: poseTrack([[0, -0.65], [0.34, -0.65], [0.55, 0.8], [1.4, 0.8]], x),
  headTilt: poseTrack([[0, 0], [0.55, 6], [1.4, 2]], x),
  armL: [poseTrack([[0, 20], [0.55, 96], [1.4, 40]], x), -12],
  armR: [poseTrack([[0, 20], [0.55, 96], [1.4, 40]], x), -12],
  squash: 0,
});

/** The staged hop at local time lt — merge order is the S1 layer order. */
export function bodyMechanicsReel(lt: number): Partial<ToonState> {
  const land = squashStretch(0.8); // the landing frame's deformation, factors exposed
  return mergePartials(
    { mood: 'determined', legs: 'stand', armL: [24, 8], armR: [24, 8], lean: 0, bob: 0 },
    anticipation(lt, 0.38, { direction: 1, amount: 1.2 }),
    drag(hopDriver, lt, { velocityField: 'headTurn' }),
    // landing compression (squash 0.16) springs back to 0 from t = 1.00 …
    followThrough('squash', lt, { from: 0.16, to: 0, at: 1.0 }, { delay: 0.02 }),
    // … while a light body (mass 0.8) rings from the same impact.
    recoil(lt, 1.0, 0.7, 0.8),
    weightShiftTo(-2, 3, lt, { at: 1.25, duration: 0.5 }),
    // head offset from the landing squash factors, applied as a bob delta:
    lt >= 0.98 && lt <= 1.06 ? { bob: land.headOffsetY } : {},
  );
}

/** The same driver read through per-channel overlap lags (hips → head). */
export function bodyMechanicsOverlap(lt: number): Partial<ToonState> {
  return overlap(hopDriver, lt);
}

/** Walk weight demo: sway + settle locked to the distance-law step phase. */
export function bodyMechanicsWalk(phase: number): Partial<ToonState> {
  return mergePartials({ legs: 'walk' }, weightShiftPhase(phase, { swayDeg: 4, bobPx: 2 }));
}

/** Exaggeration demo: a stock celebrate read pushed ×1.5, clamps on guard. */
export const bodyMechanicsBigRead: Partial<ToonState> = exaggerate(
  { mood: 'shock', armL: [70, -60], armR: [70, -60], headTilt: 6, lean: 4, squash: 0.03 },
  1.5,
);
