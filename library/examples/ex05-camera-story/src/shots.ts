// EX05 — CAMERA STORY: Finn hears the supper bell, hurries down to the
// cottage, and the film follows him INSIDE without breaking the frame:
// the cut from the garden door to the kitchen is a MATCH CUT — Finn
// occupies the same screen position, at the same scale, on both sides.
//
// THE SYSTEM THIS TEACHES: core/cinema.ts (Agent 21) — the camera as
// clips. Moves are pure (lt) => Partial<CamState> functions (arcMove,
// pushIn between two camForScale-solved poses, panFollow with look-
// ahead), layered over segment bases with mergeCamPartial, and bridged
// into the v5 shoot() call via toRigFrame + the state's focus channel.
// planMatchCut is the transition planner: given the outgoing camera and
// the subject's position in both sets, it solves the incoming camera so
// screenPosOf(subject) is identical across the cut. The interior push
// is the same move expressed as DATA (a CamClipDef through evalCamClip)
// — proof the declarative and function paths describe the same camera.
import * as THREE from 'three';
import { camera, type Engine } from './core/engine';
import { cut, headY, createShoot, type Shot, type Cue, type ShotLook } from './core/shots';
import * as WD from './core/world';
import * as PR from './core/props';
import { applyAtmosphere } from './core/env';
import { mergePartials } from './core/clips';
import { instantiate } from './core/characters';
import { idleBreatheClip, poseClipFn } from './core/cliplib';
import { walkCycle } from './core/locomotion';
import {
  arcMove, camForScale, pushIn, panFollow, planMatchCut, mergeCamPartial, toRigFrame,
  evalCamClip, type CamClipDef, type CamPose, type CamState, type CamVec,
} from './core/cinema';
import type { Vec3Like } from './core/motion';

export type { Shot, Cue, ShotLook } from './core/shots';
const V3 = (v: Vec3Like) => new THREE.Vector3(v.x, v.y, v.z);
const blink = (t: number, off = 0) => (((t + off) % 3.3) < 0.12 ? 1 : 0);
const FINN_H = 1.75; // finn_fox's def height
const LOOK: ShotLook = { bloom: 0.25, aperture: 0.001, maxblur: 0.007 };

export function buildShots(E: Engine): { shots: Shot[]; cues: Cue[] } {
  const S: Shot[] = [], CUES: Cue[] = [], add = (o: Shot) => (S.push(o), o), cue = (t: number, type: string, o: { gain?: number; dur?: number } = {}) => CUES.push({ t: +t.toFixed(3), type, ...o });
  const cam = camera(36);
  const shoot = createShoot(E, cam);

  // ── sets: the cottage garden (outside) + the kitchen (inside) ───────
  const MD = WD.meadow(E, { fenceOn: false });
  applyAtmosphere(MD.scene, 'golden', { rig: MD.sun, sky: false });
  const cottage = PR.house({ wall: '#F2E6CF', roof: '#B5553C', door: '#3C6FB6' });
  cottage.position.set(6.8, 0, -6.5); cottage.rotation.y = -0.5;
  MD.scene.add(cottage);
  const DOOR: CamVec = [4.9, 0, -3.6]; // where Finn arrives, outside
  const finnOut = instantiate('finn_fox', { toon: { envMatch: true } }).toon;
  MD.scene.add(finnOut.group);

  const IN = WD.interior(E, { ...WD.INTERIOR_PRESETS.home });
  applyAtmosphere(IN.scene, 'golden');
  const finnIn = instantiate('finn_fox', { toon: { envMatch: true } }).toon;
  const keeper = instantiate('adult', { toon: { envMatch: true } }).toon;
  [finnIn, keeper].forEach((p) => IN.scene.add(p.group));
  const FINN_IN: CamVec = [0.9, 0, -2.4];
  finnIn.at(FINN_IN[0], 0, FINN_IN[2]);
  keeper.at(-1.6, 0, -3.4);

  // ── the exterior camera, as three composed cinema segments ──────────
  const extDur = cut(2) - cut(0);
  const arcEnd = extDur * 0.34, pushEnd = extDur * 0.6;
  const START: CamVec = [-3.2, 0, 2.2];
  const arc = arcMove(START, { radius: 4.6, height: 1.6, a0: -0.55, a1: 0.1, dur: arcEnd });
  const medium = camForScale(START, FINN_H, 'medium', { azimuth: 0.1 });
  const mediumClose = camForScale(START, FINN_H, 'mediumClose', { azimuth: 0.1 });
  const push = pushIn(medium, mediumClose, { dur: pushEnd - arcEnd });
  // Finn's walk (position is the shot's job): still for arc+push, then
  // a straight path to the door across the follow segment.
  const walkPos = (lt: number): CamVec => {
    if (lt < pushEnd) return START;
    const u = Math.min(1, (lt - pushEnd) / Math.max(0.01, extDur - pushEnd));
    const e = u * u * (3 - 2 * u);
    return [START[0] + (DOOR[0] - START[0]) * e, 0, START[2] + (DOOR[2] - START[2]) * e];
  };
  const follow = panFollow((tt) => walkPos(tt), { offset: [-1.1, 1.35, 3.7], lead: 0.25, lookLift: 0.85 });
  const BASES: CamState[] = [
    { pos: medium.pos, look: medium.look, fov: 36 },
    { pos: medium.pos, look: medium.look, fov: 36 },
    { pos: [-4.3, 1.35, 5.9], look: [START[0], 0.85, START[2]], fov: 36 },
  ];
  const extCamAt = (lt: number): CamState => {
    if (lt < arcEnd) return mergeCamPartial(BASES[0], arc(lt));
    if (lt < pushEnd) return mergeCamPartial(BASES[1], push(lt - arcEnd));
    return mergeCamPartial(BASES[2], follow(lt));
  };

  // ── the match cut, planned at build time ─────────────────────────────
  // Outgoing: the exterior camera's final state, subject = Finn's head
  // at the door. Incoming: the same head, inside. keepScale pins Finn's
  // frame fraction; dir is the incoming camera's approach direction.
  const endState = extCamAt(extDur);
  const endPose: CamPose = { pos: endState.pos, look: endState.look, fov: endState.fov ?? 36 };
  const subjectA: CamVec = [DOOR[0], headY(FINN_H), DOOR[2]];
  const subjectB: CamVec = [FINN_IN[0], headY(FINN_H), FINN_IN[2]];
  const plan = planMatchCut({ cam: endPose, fov: 36 }, subjectA, subjectB, {
    dir: [0.3, 0.32, 1],
    keepScale: { heightA: FINN_H, heightB: FINN_H },
  });
  // The interior push, as DATA: from the planned pose, 15% closer, with
  // the focus channel racking from the planned distance to the closer
  // one. The cam key's moveSecs spans the clip (cinema's move-window
  // semantics: a key is moved INTO over [t − moveSecs, t]).
  const distOf = (p: CamVec, s: CamVec) => Math.hypot(p[0] - s[0], p[1] - s[1], p[2] - s[2]);
  const closer: CamVec = [
    plan.cam.pos[0] + (subjectB[0] - plan.cam.pos[0]) * 0.15,
    plan.cam.pos[1] + (subjectB[1] - plan.cam.pos[1]) * 0.15,
    plan.cam.pos[2] + (subjectB[2] - plan.cam.pos[2]) * 0.15,
  ];
  const INSIDE_PUSH: CamClipDef = {
    id: 'inside-push', duration: 3.4,
    tracks: [
      { kind: 'cam', keys: [
        { t: 0, state: { pos: plan.cam.pos, look: plan.cam.look, fov: plan.fov } },
        { t: 3.4, state: { pos: closer, look: plan.cam.look, fov: plan.fov }, moveSecs: 3.4 },
      ] },
      { kind: 'channel', field: 'focus', keys: [[0, distOf(plan.cam.pos, subjectB)], [3.4, distOf(closer, subjectB), 3.4, 'smootherstep']] },
    ],
  };
  const insideBase: CamState = { pos: plan.cam.pos, look: plan.cam.look, fov: plan.fov };

  const applyCam = (scene: THREE.Scene, people: Parameters<typeof shoot>[1], state: CamState) => {
    const f = toRigFrame(state, 36);
    shoot(scene, people, V3(f.pos), V3(f.pos), V3(f.look), null, 1, { ...LOOK, ...(f.fov ? { fov: f.fov } : {}) }, state.focus);
  };

  // ── 1 · outside: arc → push → follow, ending on the door ────────────
  { const st = cut(0);
    add({ id: 'S01', at: st, note: 'arc establish, solver-framed push-in, pan-follow to the door — three cinema moves in one continuous shot', draw(lt, d, t, blit) {
      const p = walkPos(lt);
      finnOut.at(p[0], 0, p[2]);
      const walking = lt >= pushEnd && lt < extDur - 0.05;
      finnOut.set(mergePartials(
        walking ? walkCycle('normal')(lt - pushEnd) : idleBreatheClip(t),
        { mood: walking ? 'determined' : 'happy', blink: blink(t) },
      ));
      applyCam(MD.scene, [finnOut], extCamAt(lt));
      blit();
    } });
    cue(st + 0.1, 'whoosh', { gain: 0.4 }); }

  // ── 2 · inside: the match cut holds Finn's frame; a data-driven push ─
  { const st = cut(2);
    add({ id: 'S02', at: st, note: 'MATCH CUT: Finn holds his screen position + scale across the cut (planMatchCut); the push + rack focus are a CamClipDef evaluated as data', draw(lt, d, t, blit) {
      finnIn.set(mergePartials(idleBreatheClip(t), poseClipFn('listen', 3)(lt), { mood: 'happy', blink: blink(t) }));
      keeper.set(mergePartials(idleBreatheClip(t, { intensity: 0.8 }), { mood: 'happy', blink: blink(t, 1.3) }));
      const state = mergeCamPartial(insideBase, evalCamClip(INSIDE_PUSH, lt));
      applyCam(IN.scene, [finnIn, keeper], state);
      blit();
    } });
    cue(st + 0.05, 'pop', { gain: 0.45 }); }

  return { shots: S, cues: CUES };
}
