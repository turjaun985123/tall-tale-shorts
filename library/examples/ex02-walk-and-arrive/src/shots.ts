// EX02 — WALK AND ARRIVE: one locomotion() driver takes Finn from a
// standstill, through a walk, into a skid-tinged stop — and the shot's
// second half is the ARRIVAL: the acting beat that plays once the root
// motion ends (he reads the sign, then grins on the word "Home").
//
// THE SYSTEM THIS TEACHES: core/locomotion.ts (Agent 11) — a path is a
// list of closed-form segments (accel / steady / decel / turn) compiled
// ONCE into a pure driver (t) => LocoFrame. The driver owns the gait
// state AND the position (rootMotion made operational, ΔC-6): the shot
// applies f.at to Toon#at and f.state to Toon#set, and never integrates
// anything itself. Segment durations here are sized FROM the narration
// (the walk must fit inside line 0) — timing-driven authoring, the way
// real projects budget movement against the voice.
import * as THREE from 'three';
import { eio, seg } from './core/lib';
import { L, Wd } from './core/timing';
import { camera, type Engine } from './core/engine';
import { cut, createShoot, type Shot, type Cue, type ShotLook } from './core/shots';
import * as WD from './core/world';
import * as PR from './core/props';
import { applyAtmosphere } from './core/env';
import { mergePartials } from './core/clips';
import { instantiate } from './core/characters';
import { idleBreatheClip, nodClip, poseClipFn } from './core/cliplib';
import { locomotion, locoDuration, type LocomotionSpec, type LocoFrame } from './core/locomotion';
import type { Mood } from './core/toon';

export type { Shot, Cue, ShotLook } from './core/shots';
const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const blink = (t: number, off = 0) => (((t + off) % 3.3) < 0.12 ? 1 : 0);

/** Mood per path segment (the face layer's business — locomotion never
 *  sets mood): purposeful while speeding up, cheerful at cruise, focused
 *  on the stop. */
function beatMood(f: LocoFrame): Mood {
  if (f.segment === 0) return 'determined';
  if (f.segment === 1) return 'happy';
  return 'neutral';
}

export function buildShots(E: Engine): { shots: Shot[]; cues: Cue[] } {
  const S: Shot[] = [], CUES: Cue[] = [], add = (o: Shot) => (S.push(o), o), cue = (t: number, type: string, o: { gain?: number; dur?: number } = {}) => CUES.push({ t: +t.toFixed(3), type, ...o });
  const cam = camera(36);
  const shoot = createShoot(E, cam);
  const FIELD: ShotLook = { bloom: 0.25, aperture: 0.001, maxblur: 0.007 };

  // ── the set: meadow path + the signpost he is walking to ─────────────
  const MD = WD.meadow(E, { fenceOn: false });
  applyAtmosphere(MD.scene, 'noon', { rig: MD.sun, sky: false });
  const finn = instantiate('finn_fox', { toon: { envMatch: true } }).toon;
  MD.scene.add(finn.group);

  // ── the path, budgeted by the narration ──────────────────────────────
  // Line 0 is the walk; line 1 is the arrival. The driver must finish
  // ~0.35 s before line 1 so the stop reads BEFORE the sign is read.
  const walkSecs = Math.max(1.6, L(1) - 0.35 - cut(0));
  const spec: LocomotionSpec = {
    start: [-4.4, 1.2],
    heading: Math.PI / 2, // travel +x across the set
    height: 1.75,         // finn_fox's def height (the stride guidance scale)
    segments: [
      { kind: 'accel', style: 'normal', fromSpeed: 0, toSpeed: 1.25, dur: walkSecs * 0.22 },
      { kind: 'steady', style: 'normal', dur: walkSecs * 0.56 },
      { kind: 'decel', style: 'normal', fromSpeed: 1.25, dur: walkSecs * 0.22, skid: 0.05 },
    ],
  };
  const DRIVE = locomotion(spec);
  const driveDur = locoDuration(spec);
  const endF = DRIVE(driveDur + 0.01); // the resting frame: where he stops

  const post = PR.signpost([['LEWISTON  12 MI', 'r'], ['HOME  2 MI', 'l']]);
  post.position.set(endF.at[0] + 1.0, 0, 0.7);
  MD.scene.add(post);

  // ── 1 · the walk (one driver, start to stop) ─────────────────────────
  { const st = cut(0);
    add({ id: 'S01', at: st, note: 'Finn walks to the signpost — accel, steady, decel-with-skid from one locomotion() driver', draw(lt, d, t, blit) {
      const f = DRIVE(lt);
      finn.at(f.at[0], 0, f.at[1]); // position is the shot's job (ΔC-6) — the driver evaluates it
      finn.set({ mood: beatMood(f), ...f.state, blink: blink(t) });
      // tracking camera: a fixed offset from the subject, re-evaluated
      // every frame from f.at (never from accumulated camera state)
      const cx = f.at[0];
      shoot(MD.scene, [finn], V3(cx - 1.5, 1.7, 5.9), V3(cx - 1.5, 1.7, 5.9), V3(cx, 1.25, f.at[1]), null, 1, FIELD);
      blit();
    } });
    cue(st + 0.05, 'whoosh', { gain: 0.4 }); }

  // ── 2 · the arrival (acting after root motion ends) ──────────────────
  { const st = cut(1), wHome = Wd('Home', 1);
    add({ id: 'S02', at: st, note: 'arrival beat: he reads the sign (pose clip), then grins + nods on "Home"', draw(lt, d, t, blit) {
      finn.at(endF.at[0], 0, endF.at[1]);
      // Base: the idle layer (he is standing now — the driver's job is
      // done). Over it, the READ pose as a clip (poseClipFn bridges any
      // POSES pose into S1 currency), held while line 1's place-names
      // play; the nod lands on "Home" (its own clock: t − wHome).
      const arrived = mergePartials(
        idleBreatheClip(t),
        poseClipFn('read', 2.6)(lt),
        nodClip(t - wHome),
        { mood: t < wHome ? 'puzzled' : 'happy', blink: blink(t) },
      );
      finn.set(arrived);
      const k = eio(seg(lt, 0, Math.min(d, 2.2)));
      shoot(MD.scene, [finn], V3(endF.at[0] - 0.6, 1.8, 7.4), V3(endF.at[0] - 0.2, 1.7, 6.2), V3(endF.at[0] + 0.3, 1.3, 1.0), null, k, FIELD);
      blit();
    } });
    cue(st, 'pop', { gain: 0.45 }); }

  return { shots: S, cues: CUES };
}
