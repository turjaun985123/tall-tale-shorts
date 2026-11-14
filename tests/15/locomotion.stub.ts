// locomotion.stub.ts — TEST STUB for Agent 11's core/locomotion.ts.
//
// Agent 11 lands in the SAME batch as Agent 15; its file did not exist
// when this seat ran. This stub implements ONLY the frozen contract
// surface from findings6/p0-01.md §4.6 (LocomotionParams) and the
// parent brief (walk/run ClipFns + LocomotionDriver), built from the
// real motion.ts laws (phase from DISTANCE via walkPhase, never from t).
// It exists so carryClip's composition tests run today.
//
// INTEGRATOR: when the real locomotion.ts lands, delete this stub and
// point the carry tests at it. moves.ts itself imports NEITHER file —
// the gait is injected into carryClip by the caller.

import { walkBob, walkPhase } from '../../template/src/core/motion';
import type { ClipFn } from '../../template/src/core/clips';
import type { ToonState } from '../../template/src/core/toon';

export interface LocomotionParams {
  speed: number;          // m/s
  stride?: number;        // m per step (walkPhase's stride)
  bounce?: number;        // walkBob amplitude, stage px
  armSwing?: number;      // 0..1 style amount
  lean?: number;          // degrees
  headStabilise?: number; // 0..1
  crouch?: number;        // stage px of constant body drop
  energy?: number;        // 0..1 style blend
}

export function walkClip(params: Partial<LocomotionParams> = {}): ClipFn {
  const speed = params.speed ?? 1.1;
  const stride = params.stride ?? 0.62;
  const bounce = params.bounce ?? 6;
  const swing = (params.armSwing ?? 0.7) * 38;
  return (t) => {
    const phase = walkPhase(speed * Math.max(t, 0), stride);
    const st: Partial<ToonState> = {
      legs: 'walk',
      phase,
      bob: (params.crouch ?? 0) + walkBob(phase, bounce),
      lean: params.lean ?? 3,
      armL: [swing * Math.sin(phase + Math.PI), -12],
      armR: [swing * Math.sin(phase), -12],
    };
    return st;
  };
}

export function runClip(params: Partial<LocomotionParams> = {}): ClipFn {
  const speed = params.speed ?? 3;
  const stride = params.stride ?? 1.15;
  const bounce = params.bounce ?? 10;
  const swing = (params.armSwing ?? 0.85) * 48;
  return (t) => {
    const phase = walkPhase(speed * Math.max(t, 0), stride);
    const st: Partial<ToonState> = {
      legs: 'run',
      phase,
      bob: (params.crouch ?? 0) + walkBob(phase, bounce),
      lean: params.lean ?? 8,
      armL: [swing * Math.sin(phase + Math.PI), -30],
      armR: [swing * Math.sin(phase), -30],
    };
    return st;
  };
}

export class LocomotionDriver {
  params: LocomotionParams;
  constructor(params: LocomotionParams) { this.params = params; }
  clip(): ClipFn { return this.params.speed >= 2.2 ? runClip(this.params) : walkClip(this.params); }
  phaseAt(distance: number): number { return walkPhase(distance, this.params.stride ?? 0.62); }
}
