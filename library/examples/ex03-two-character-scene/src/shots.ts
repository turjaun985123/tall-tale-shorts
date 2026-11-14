// EX03 — TWO-CHARACTER SCENE: Finn delivers a parcel to Pip. While he
// talks, Pip LISTENS — gaze held on him, blinks at his phrase ends, a
// micro-nod after each phrase. Mid-delivery a butterfly crosses: Finn's
// gasp PREEMPTS his carry for a beat, then the carry RESUMES mid-action
// exactly where it left off.
//
// THE SYSTEMS THIS TEACHES: core/control.ts (Agent 10) — a PriorityRig:
// the locomotion controller is the BASE, and priority states in bands
// (idle < locomotion < interact < react) blend over it; a react-band
// state preempts everything below it while engaged, and because every
// clip plays on its own clock from entry, the preempted carry resumes
// mid-action by construction. Plus core/dialogue.ts listenerTrack
// (Agent 24) + core/face.ts (Agent 16) for the listener's half of the
// conversation, and core/cliplib.ts's talk loop for the speaker's.
import * as THREE from 'three';
import { lerp, seg } from './core/lib';
import { L, Wd, T } from './core/timing';
import { camera, type Engine } from './core/engine';
import { cut, createShoot, type Shot, type Cue, type ShotLook } from './core/shots';
import * as WD from './core/world';
import { applyAtmosphere } from './core/env';
import { mergePartials, type ClipDef } from './core/clips';
import { PROPS, type ToonState } from './core/toon';
import { instantiate } from './core/characters';
import { idleBreatheClip, nodClip, startleClip, makeTalkLoop } from './core/cliplib';
import { walkCycle, runCycle } from './core/locomotion';
import {
  evaluatePriorityRig, locomotionController, locomotionAnchors, validatePriorityRig,
  type ClipSet, type PriorityRig,
} from './core/control';
import { listenerTrack } from './core/dialogue';
import { combineFace, expressionTrack } from './core/face';

export type { Shot, Cue, ShotLook } from './core/shots';
const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const blink = (t: number, off = 0) => (((t + off) % 3.3) < 0.12 ? 1 : 0);

// ── Finn's clips ───────────────────────────────────────────────────────
// The base gaits come from the library (cliplib idle + locomotion's gait
// ClipFns). The CARRY is project-authored ClipDef data — both arms up
// under a parcel, with one small re-grip shift mid-hold. Authoring a
// ClipDef is using the frozen clips contract, not new engine code.
const CARRY_DEF: ClipDef = {
  id: 'carry_parcel', duration: 6, loop: 'none',
  tracks: [
    { kind: 'state', keys: [
      { t: 0, state: { armL: [40, -30], armR: [40, -30] } },
      { t: 3, state: { armL: [46, -34], armR: [46, -34] } },
    ] },
    { kind: 'face', keys: [{ t: 0, mood: 'happy' }] },
  ],
};
const FINN_CLIPS: ClipSet = {
  idle: idleBreatheClip,
  walk: walkCycle('normal'),
  run: runCycle('jog'),
  carry: CARRY_DEF,
  gasp: startleClip,
};

// ── Finn's priority rig ────────────────────────────────────────────────
// Base: the locomotion state machine (idle ⇄ walk ⇄ run). Over it:
// 'carry' (interact band) engages on the word "parcel"; 'gasp' (react
// band) engages on "butterfly" and preempts the carry while it lasts.
const FINN_RIG: PriorityRig = {
  base: locomotionController(),
  states: [
    { id: 'carry', clip: 'carry', band: 'interact', at: 'word', anchor: 'parcel', hold: 7, blendIn: 0.25, blendOut: 0.3 },
    { id: 'gasp', clip: 'gasp', band: 'react', at: 'word', anchor: 'butterfly', hold: 1.4, blendIn: 0.08, blendOut: 0.25 },
  ],
};

// The loud half of the contract: a dangling clip id or band typo fails
// HERE, at build time — never silently on screen.
const rigProblems = validatePriorityRig(FINN_RIG, FINN_CLIPS);
if (rigProblems.length) throw new Error(`ex03: invalid priority rig: ${rigProblems.join('; ')}`);

export function buildShots(E: Engine): { shots: Shot[]; cues: Cue[] } {
  const S: Shot[] = [], CUES: Cue[] = [], add = (o: Shot) => (S.push(o), o), cue = (t: number, type: string, o: { gain?: number; dur?: number } = {}) => CUES.push({ t: +t.toFixed(3), type, ...o });
  const cam = camera(36);
  const shoot = createShoot(E, cam);
  const FIELD: ShotLook = { bloom: 0.25, aperture: 0.001, maxblur: 0.007 };

  const MD = WD.meadow(E, { fenceOn: false });
  applyAtmosphere(MD.scene, 'noon', { rig: MD.sun, sky: false });
  const finn = instantiate('finn_fox', { toon: { envMatch: true } }).toon;
  const pip = instantiate('pip_bird', { toon: { envMatch: true } }).toon;
  [finn, pip].forEach((p) => MD.scene.add(p.group));
  pip.at(0.55, 0, 0.2);

  // The anchor map: locomotion decisions + the narration's word times,
  // compiled once at build (Wd is the caller's job — control.ts never
  // reads the timing files itself).
  const wParcel = Wd('parcel', 1), wButterfly = Wd('butterfly', 1);
  const ANCHORS = {
    ...locomotionAnchors({ walkAt: L(0) + 0.1, idleAt: L(2) }),
    parcel: wParcel,
    butterfly: wButterfly,
  };
  const talk = makeTalkLoop(T.words, { line: 1 }); // Finn's on-camera line
  // Pip's listening is built from the SPEAKER's words (line 1 only):
  // gaze on Finn (he stands to her screen-left → dir −1), phrase-end
  // blinks, micro-nods. Her expression arc layers OVER the listening
  // via combineFace (expression last, per face.ts's ordering rule).
  const pipListen = listenerTrack(T.words.filter((w) => w.line === 1), { dir: -1 });
  const pipFace = combineFace(pipListen, expressionTrack([
    { t: 0, mood: 'neutral' },
    { t: wButterfly, mood: 'awe' },
    { t: L(2), mood: 'happy' },
  ]));
  const carryWindow = (t: number) => t >= wParcel - 0.25 && t <= wParcel + 7.3;

  // Finn's short walk: position is the shot's job (ΔC-6) — the rig owns
  // the POSE (which gait, which band), this lerp owns the placement.
  const finnX = (t: number) => lerp(-2.6, -0.55, seg(t, L(0) + 0.1, L(2)));

  const stageFinn = (t: number) => {
    finn.at(finnX(t), 0, 0.6);
    const rigState = evaluatePriorityRig(FINN_RIG, FINN_CLIPS, ANCHORS, t);
    const speaking = t >= L(1) && t < L(2) ? talk.fn(t) : {};
    finn.set(mergePartials(rigState, speaking, {
      blink: blink(t),
      ...(carryWindow(t) ? { holdR: PROPS.parcels } : {}),
    }));
  };
  const stagePip = (t: number, extra: Partial<ToonState> = {}) => {
    pip.set(mergePartials(idleBreatheClip(t, { intensity: 0.6 }), pipFace(t), extra));
  };
  const stage = (t: number) => { stageFinn(t); stagePip(t); };

  // ── 1 · the approach (walk gait under narration) ─────────────────────
  { const st = cut(0);
    add({ id: 'S01', at: st, note: 'Finn walks in carrying the parcel (base = walk gait); Pip waits, watching', draw(lt, d, t, blit) {
      stage(t);
      shoot(MD.scene, [finn, pip], V3(-0.6, 1.9, 8.8), V3(-0.4, 1.85, 8.2), V3(-0.5, 1.25, 0.4), null, Math.min(1, lt / Math.max(d, 0.01)), FIELD);
      blit();
    } });
    cue(st + 0.05, 'whoosh', { gain: 0.4 }); }

  // ── 2 · the delivery (carry engages, gasp preempts, talk + listen) ──
  { const st = cut(1);
    add({ id: 'S02', at: st, note: 'Finn delivers his line: arms rise into the carry on "parcel", the gasp preempts on "butterfly", the carry resumes; Pip listens throughout', draw(lt, d, t, blit) {
      stage(t);
      shoot(MD.scene, [finn, pip], V3(-0.1, 1.8, 6.6), V3(0, 1.75, 6.1), V3(-0.1, 1.3, 0.4), null, Math.min(1, lt / Math.max(d, 0.01)), FIELD);
      blit();
    } });
    cue(wButterfly, 'pop', { gain: 0.55 }); }

  // ── 3 · the promise (Pip answers with a nod; Finn settles to idle) ──
  { const st = cut(2);
    add({ id: 'S03', at: st, note: 'Pip promises not to peek — a nod on the line; Finn\'s rig has settled back to idle', draw(lt, d, t, blit) {
      stageFinn(t);
      stagePip(t, mergePartials(nodClip(lt - 0.5), { mood: 'happy' }));
      shoot(MD.scene, [finn, pip], V3(0, 1.75, 6.2), V3(0.05, 1.7, 5.8), V3(-0.1, 1.3, 0.4), null, Math.min(1, lt / Math.max(d, 0.01)), FIELD);
      blit();
    } });
    cue(st + 0.5, 'pop', { gain: 0.4 }); }

  return { shots: S, cues: CUES };
}
