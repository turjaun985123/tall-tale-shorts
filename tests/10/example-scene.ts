// example-scene.ts — Agent 10's staged example: ONE staged scene showing the
// controller runtime in real shot code (for later QA rendering at
// integration; this seat runs no captures).
//
// The beat (Tall Tale idiom, word-anchored): a fox-kit walks in, settles
// into carrying a parcel, then a BUTTERFLY crosses and the kit reacts —
// the reaction preempts the carry, and when it ends the carry RESUMES
// mid-stride. Everything below that a shot's draw() needs is pure data +
// evaluatePriorityRig; the draw() sketch at the bottom is the exact code a
// film's shots.ts would carry (minus the set/camera dressing, which is the
// film's own business).

import type { ClipDef } from '../../template/src/core/clips';
import { mergePartials } from '../../template/src/core/clips';
import {
  evaluatePriorityRig, locomotionController, locomotionAnchors,
  type ClipSet, type PriorityRig,
} from '../../template/src/core/control';
import type { ToonState } from '../../template/src/core/toon';

// ── the kit's clips (stand-ins with the real channel shapes; Agents 09/11
// ship the production walk/carry/react clips under these ids) ────────────
export const KIT_CLIPS: ClipSet = {
  idle: { id: 'idle', duration: 2, loop: 'wrap', tracks: [
    { kind: 'scalar', field: 'bob', keys: [[0, 0], [1, 3, 1, 'smooth'], [2, 0, 1, 'smooth']] },
    { kind: 'face', keys: [{ t: 0, mood: 'calm' }] },
  ] } satisfies ClipDef,
  walk: { id: 'walk', duration: 0.84, loop: 'wrap', tracks: [
    { kind: 'scalar', field: 'phase', keys: [[0, 0], [0.84, Math.PI * 2, 0.84, 'linear']] },
    { kind: 'scalar', field: 'lean', keys: [[0, 6]] },
    { kind: 'face', keys: [{ t: 0, mood: 'calm' }] },
  ] } satisfies ClipDef,
  run: { id: 'run', duration: 0.6, loop: 'wrap', tracks: [
    { kind: 'scalar', field: 'phase', keys: [[0, 0], [0.6, Math.PI * 2, 0.6, 'linear']] },
    { kind: 'scalar', field: 'lean', keys: [[0, 14]] },
    { kind: 'face', keys: [{ t: 0, mood: 'determined' }] },
  ] } satisfies ClipDef,
  carry: { id: 'carry', duration: 6, tracks: [
    { kind: 'state', keys: [
      { t: 0, state: { armL: [40, -30], armR: [40, -30] } },          // both arms up under the parcel
      { t: 3, state: { armL: [46, -34], armR: [46, -34] } },          // a small re-grip shift
    ] },
    { kind: 'face', keys: [{ t: 0, mood: 'content' }] },
  ] } satisfies ClipDef,
  gasp: { id: 'gasp', duration: 2, tracks: [
    { kind: 'scalar', field: 'squash', keys: [[0, 0], [0.18, -0.14, 0.18, 'smooth'], [0.5, 0.05, 0.32, 'smooth'], [1.2, 0, 0.7, 'smooth']] },
    { kind: 'face', keys: [{ t: 0, mood: 'shock', look: [0.4, -0.3] }] },
  ] } satisfies ClipDef,
};

// ── the rig: locomotion base + interact carry + react gasp ───────────────
export const KIT_RIG: PriorityRig = {
  base: locomotionController(),
  states: [
    { id: 'carry', clip: 'carry', band: 'interact', at: 'word', anchor: 'parcel', hold: 6, blendIn: 0.25, blendOut: 0.3 },
    { id: 'gasp', clip: 'gasp', band: 'react', at: 'word', anchor: 'butterfly', hold: 1.4, blendIn: 0.08, blendOut: 0.25 },
  ],
};

// ── the anchor map a shot builds at compile time: locomotion decisions
// (walk from t=1 to t=9, never runs) + the narration's word times ─────────
export const KIT_ANCHORS = {
  ...locomotionAnchors({ walkAt: 1.0, idleAt: 9.0 }),
  parcel: 2.5,        // Wd('parcel', line) in a real film
  butterfly: 5.0,     // Wd('butterfly', line)
};

/** The pose the shot applies at absolute time t — one call, whole rig.
 *  (mergePartials is variadic — layers as arguments, not an array.) */
export function poseKit(t: number, base: Partial<ToonState> = {}): Partial<ToonState> {
  return mergePartials(base, evaluatePriorityRig(KIT_RIG, KIT_CLIPS, KIT_ANCHORS, t));
}

// ── how it sits inside a real shot (the film's shots.ts would own this;
// shown verbatim as the usage contract, not executed here) ────────────────
//
//   add({
//     id: 'S04', at: cut(3), note: 'the kit carries the parcel; a butterfly crosses',
//     draw(lt, d, t, blit) {
//       const kit = poseKit(t, { talk: talk(t, false) });
//       fox.set(kit);                                   // S1 layer merge done inside poseKit
//       fox.at(2.4, 0, 1.2, -0.35);                     // root placement stays the shot's
//       shoot(ST.scene, [fox], V3(-1.5, 1.7, 7.5), V3(3.2, 1.5, 9.5), at, null, camK(lt, d), LOOKS.field);
//       blit();
//     },
//   });
//
// Timeline the QA render should show: walk-in (t 1–2.5) → arms rise into
// the carry as 'parcel' lands (2.5) → at 'butterfly' (5.0) the gasp
// preempts for ~1.65 s (shock face, squash dip) → the carry is back,
// mid-action, until its window closes (~8.8) → walk-out settles to idle
// at 9.0.
