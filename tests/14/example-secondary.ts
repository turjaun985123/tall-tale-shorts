// EXAMPLE — secondary motion staging (V6 Phase 2, Agent 14).
// A shots.ts-style scene file, written AS IF it sat in a project's src/
// (imports are './core/...'). It stages every evaluator in
// core/secondary.ts against the Finn-the-Fox cast so the integration QA
// pass can render it after the Phase 1 gate: four beats — idle, walk +
// turn, a jump landing, and a wind ridge for hair + scarf.
//
// HOW THE CHANNELS REACH THE PAINTER — two seams, stated honestly:
//  · LIVE (works against the spike painter today): tailPose() summarises
//    the chain into the spike's scalar surface — tailA = pose.base − 0.85
//    (the painter adds its 0.85 rest back); earFlick()/earFlicks() feed
//    earA directly; accessorySettle().bounce scales into squash.
//  · PROPOSED (declared below by module augmentation; the values are
//    computed and set every frame, and the spike painter simply ignores
//    the unknown channels): tailSegs / hairSegs / scarfSegs carry the full
//    per-segment angles. Agent 07's painter integration makes the painters
//    read them and the scalar tailA seam retires — see
//    findings6/p2-14.md, INTEGRATION NOTE 1.
// Every driver below is a pure function of shot-local time lt — no state
// is accumulated between frames, so capture's random-access seeking stays
// exact (Hard Law 3). Speed drivers are symmetric differences of the same
// closed-form position functions that place the characters: the anchor's
// motion IS a function of t, so its derivative is too.
import * as THREE from 'three';
import { clamp, lerp, eo, eio, seg } from './core/lib';
import { L } from './core/timing';
import { camera, type Engine } from './core/engine';
import { createShoot, type Shot, type Cue, type ShotLook } from './core/shots';
import * as WD from './core/world';
import { Toon, type ToonLook, type ToonOptions } from './core/toon';
import * as MO from './core/motion';
import { registerCast, castLook } from './core/cast';
import { applyAtmosphere } from './core/env';
import {
  tailChain, tailPose, earFlick, earFlicks, hairSway, scarfWave, accessorySettle,
  type AnchorMotion, type TailParams,
} from './core/secondary';

// The proposed painter seam (see header): per-segment channels the
// integration pass teaches drawToon to read.
declare module './core/toon' {
  interface ToonState {
    tailSegs?: number[];
    hairSegs?: number[];
    scarfSegs?: number[];
  }
}

export type { Shot, Cue, ShotLook } from './core/shots';
const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// Finn + Pip are fox-appendaged stickmen (spike looks). Wren's hair and
// scarf exist as secondary channels staged through the proposed seam —
// her LOOK stays plain until the painter integration lands them.
const LOOK: Record<string, ToonLook> = {
  finn: { body: '#DE7A35', head: '#FBF3E4', ears: 'fox', tail: true },
  pip: { body: '#E8A05C', head: '#FBF3E4', ears: 'fox', tail: true, kid: true },
  wren: { body: '#5B7FB4', head: '#F3E9E2' },
};
Object.entries(LOOK).forEach(([k, v]) => registerCast(k, v));
const person = (k: string, opts?: ToonOptions) => new Toon(castLook(k), { envMatch: true, ...opts });

// The appendage declarations (rig vocabulary): Finn's tail as an
// AppendageDef — its (stiffness, damping) reach the spring through
// secondary.ts's owned mapping (stiffness 166.9 / damping 6 ⇔ the house
// spring freq 2.0 / decay 3.0, pinned in tests/14).
const FINN_TAIL: TailParams = {
  def: { id: 'tail', kind: 'tail', attach: 'hip', segments: 4, segLen: 50, stiffness: 166.9, damping: 6 },
};
const EAR_HITS = [{ t: 0.8, intensity: 0.3 }, { t: 3.1, intensity: 0.22, dir: -1 }];

export function buildShots(E: Engine): { shots: Shot[]; cues: Cue[] } {
  const S: Shot[] = [], CUES: Cue[] = [], add = (o: Shot) => (S.push(o), o);
  const cam = camera(36);
  const shoot = createShoot(E, cam);
  const FIELD: ShotLook = { bloom: 0.25, aperture: 0.001, maxblur: 0.007 };
  const MD = WD.meadow(E, { fenceOn: false });
  applyAtmosphere(MD.scene, 'noon', { rig: MD.sun, sky: false });
  const finn = person('finn'), pip = person('pip', { height: 0.55 }), wren = person('wren');
  [finn, pip, wren].forEach((p) => MD.scene.add(p.group));
  const blinkF = MO.blinkDirector(7), blinkP = MO.blinkDirector(31), blinkW = MO.blinkDirector(47);

  // ── S01 · IDLE: still air = still tail (plus the authored idle sway);
  //    two distant sounds flick Finn's ears — no locomotion anywhere ──
  add({ id: 'S01', at: 0, note: 'idle: tailChain at rest (idle sway only); earFlicks on two sound hits', draw(lt, d, t, blit) {
    finn.at(-0.5, 0, -1);
    const still: AnchorMotion = {};
    const pose = tailPose(still, 4, FINN_TAIL, lt);
    finn.set({
      mood: 'happy', blink: blinkF(t), armL: [14, 8], armR: [14, 8],
      tailSegs: tailChain(still, 4, FINN_TAIL, lt),
      tailA: pose.base - 0.85,
      earA: earFlicks(lt, EAR_HITS),
    });
    shoot(MD.scene, [finn], V3(0, 1.7, 4.6), V3(0, 1.7, 4.6), V3(0, 1.25, -1), V3(0, 1.25, -1), eo(clamp(lt / d)), FIELD);
    blit();
  } });

  // ── S02 · WALK + TURN: Finn crosses the field, arcs toward camera-right,
  //    and stops. The speed driver is the symmetric difference of the very
  //    position function that places him; the tail streams, lags per
  //    segment, and swings out of the turn ──
  add({ id: 'S02', at: L(1), note: 'walk: tailChain streams + turn swing; speed = d(position)/dt of the staged path', draw(lt, d, t, blit) {
    const xOf = (tt: number) => lerp(-1.8, 1.8, eio(clamp(tt / d)));
    const zOf = (tt: number) => -1 + 0.55 * Math.sin(Math.PI * clamp(tt / d));
    const EPS = 1 / 120;
    const speedOf = (tt: number) => (xOf(tt + EPS) - xOf(tt - EPS)) / (2 * EPS);
    const turnOf = (tt: number) => 0.8 * seg(tt, d * 0.35, d * 0.5) * (1 - seg(tt, d * 0.6, d * 0.75));
    const dist = xOf(lt) + 1.8, phase = MO.walkPhase(dist, 0.62);
    const motion: AnchorMotion = { speed: speedOf, turn: turnOf, phase: () => phase };
    const moving = Math.abs(speedOf(lt)) > 0.05;
    finn.at(xOf(lt), 0, zOf(lt));
    const pose = tailPose(motion, 4, FINN_TAIL, lt);
    finn.set({
      legs: moving ? 'walk' : 'stand', phase, bob: MO.walkBob(phase, 5),
      mood: 'happy', blink: blinkF(t),
      tailSegs: tailChain(motion, 4, FINN_TAIL, lt),
      tailA: pose.base - 0.85,
      earA: earFlick(lt, d - 0.4, { intensity: 0.18 }),
    });
    const cf = V3(xOf(lt) * 0.55, 1.7, 4.3), cl = V3(xOf(lt) * 0.8, 1.2, -1);
    shoot(MD.scene, [finn], cf, cf, cl, cl, eio(clamp(lt / d)), FIELD);
    blit();
  } });

  // ── S03 · LANDING: Pip leaps off a stump (analytic arc, touchdown at
  //    lt 1.9). accessorySettle rings the landing through squash + tail,
  //    and the touchdown itself flicks the ears ──
  const T_OFF = 0.6, T_LAND = 1.9;
  add({ id: 'S03', at: L(2), note: 'landing: accessorySettle bounce -> squash, swing -> tail; earFlick on touchdown', draw(lt, d, t, blit) {
    const air = clamp((lt - T_OFF) / (T_LAND - T_OFF));
    const y = lt < T_OFF ? 0.42 : Math.sin(air * Math.PI) * 0.85 * (lt < T_LAND ? 1 : 0);
    const drift = (tt: number) => (tt < T_OFF ? 0 : tt < T_LAND ? 0.55 : 0);
    pip.at(lerp(-0.9, 0.35, clamp((lt - T_OFF) / (T_LAND - T_OFF))), lt < T_OFF ? 0.42 : y, -0.8);
    const acc = accessorySettle(lt, T_LAND, { swing: 0.55, bounce: 0.5 });
    const motion: AnchorMotion = { speed: drift };
    const pose = tailPose(motion, 3, FINN_TAIL, lt);
    pip.set({
      legs: lt > T_OFF && lt < T_LAND ? 'jump' : 'stand',
      mood: lt > T_LAND && lt < T_LAND + 0.7 ? 'shock' : 'happy',
      blink: blinkP(t),
      squash: -0.35 * acc.bounce,
      tailSegs: tailChain(motion, 3, FINN_TAIL, lt),
      tailA: pose.base - 0.85 + acc.swing * 0.6,
      earA: earFlick(lt, T_LAND, { intensity: 0.3 }),
    });
    shoot(MD.scene, [pip], V3(0, 1.6, 4.4), V3(0, 1.6, 4.4), V3(-0.2, 1.1, -0.8), V3(-0.2, 1.1, -0.8), eio(clamp(lt / d)), FIELD);
    blit();
  } });

  // ── S04 · WIND RIDGE: Wren stands into gusts. Hair and scarf answer
  //    RELATIVE airflow, so the gust function itself is the speed driver —
  //    amplitude ∝ gust strength, calm between gusts = calm cloth ──
  add({ id: 'S04', at: L(3), note: 'wind: hairSway + scarfWave driven by a gust function (proposed painter seam)', draw(lt, d, t, blit) {
    const gust = (tt: number) => 2.3 * Math.max(0, Math.sin(tt * 0.85)) ** 1.5 + 0.35 * Math.max(0, Math.sin(tt * 2.3 + 1.7));
    const air: AnchorMotion = { speed: gust };
    wren.at(0.2, 0, -1);
    wren.set({
      mood: 'neutral', blink: blinkW(t), armL: [10, 6], armR: [10, 6],
      hairSegs: hairSway(air, 6, {}, lt),
      scarfSegs: scarfWave(air, 5, {}, lt),
    });
    shoot(MD.scene, [wren], V3(0.1, 1.7, 4.2), V3(0.1, 1.7, 4.2), V3(0.1, 1.3, -1), V3(0.1, 1.3, -1), eo(clamp(lt / d)), FIELD);
    blit();
  } });

  return { shots: S, cues: CUES };
}
