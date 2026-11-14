// example-scene.ts — Agent 21's staged example: ONE continuous 12 s shot
// staged the way a project's shots.ts will compose cinema.ts moves inside
// OP.draw (v6 wave, Phase 4). The beat (the Finn-the-Fox DoD, foreshadowed):
//
//   lt 0.0–3.0   ESTABLISH: arcMove around the forest clearing settles
//                into a solver-framed medium of FINN standing at a stump.
//   lt 3.0–6.0   Finn hears something: the camera PUSHES IN from the
//                medium framing to a medium-close (both endpoints solved
//                by camForScale, not eyeballed).
//   lt 6.0–9.0   Finn walks to the injured BIRD: panFollow rides with
//                him, leading the aim; a handheld layer (seeded, subtle)
//                is blended over the follow for documentary life.
//   lt 9.0–12.0  He kneels: RACK FOCUS from Finn's distance to the bird's
//                (the real bokeh channel) while the camera holds a
//                thirds framing of the bird solved by frameSubject.
//
// Composition idiom (the one a real shots.ts uses): every move is a pure
// (lt) => Partial<CamState>; segments are selected by shot-local time,
// layered with mergeCamPartial over the segment's base state, and the
// result bridges to the v5 shoot() call via toRigFrame + the state's
// focus channel:
//   const cam = cameraAt(lt);
//   const f = toRigFrame(cam, 36);
//   shoot(scene, cast, V3(f.pos), V3(f.pos), V3(f.look), null, 1,
//         { ...LOOK, fov: f.fov }, cam.focus);
// This file stays engine-free (no three import) so the unit test can
// smoke-run it and a later QA seat can render it as-is.
import {
  arcMove, camForScale, evalCamClip, frameSubject,
  handheld, mergeCamPartial, panFollow, pushIn, rackFocus, subjectPath,
  type CamClipDef, type CamClipFn, type CamPose, type CamState,
} from '../../template/src/core/cinema.ts';

export const EXAMPLE_DURATION = 12;

/** Finn stands at the stump (origin); the bird lies 6 m east of him. */
const FINN_BASE: [number, number, number] = [0, 0, 0];
const FINN_H = 1.1; // a small fox-stickman, metres
const BIRD_BASE: [number, number, number] = [6, 0.25, 0.5];
const BIRD_BOX = { center: [6, 0.45, 0.5] as [number, number, number], size: [0.55, 0.4, 0.4] as [number, number, number] };

/** Finn's walk as a position function (subjectPath stands in for the
 *  locomotion seat's root-motion function — same (t) => pos shape). */
const finnWalk = subjectPath([0, 0, 0], [5.2, 0, 0.4], 3);

/** The four staged segments, each a pure function of shot-local lt. */
const establish = arcMove(FINN_BASE, { radius: 4.4, height: 1.5, a0: -0.5, a1: 0.12, dur: 3 });
const medium = camForScale(FINN_BASE, FINN_H, 'medium', { azimuth: 0.12 });
const mediumClose = camForScale(FINN_BASE, FINN_H, 'mediumClose', { azimuth: 0.12 });
const push = pushIn(medium, mediumClose, { dur: 3 });
const follow = panFollow((t) => finnWalk(t - 6), { offset: [-1.2, 1.3, 3.4], lead: 0.25, lookLift: 0.8 });
const followBase: CamPose = { pos: [0, 1.3, 3.4], look: [0, 0.8, 0], fov: 36 };
const handLayer = handheld(followBase, { amp: 0.03, seed: 21 });
const birdFrame = frameSubject(BIRD_BOX, { rule: 'thirds', side: -1, headroom: 0.3 });
const kneel: CamClipFn = (t) => {
  const rf = rackFocus(3.9, 2.6, { dur: 1.1 })(t - 9);
  return { pos: birdFrame.pos, look: birdFrame.look, fov: birdFrame.fov, ...rf };
};

/** Segment bases so mergeCamPartial always has a full state to layer on. */
const BASES: CamState[] = [
  { pos: medium.pos, look: medium.look, fov: 36 },
  { pos: medium.pos, look: medium.look, fov: 36 },
  { pos: followBase.pos, look: followBase.look, fov: 36 },
  { pos: birdFrame.pos, look: birdFrame.look, fov: birdFrame.fov },
];

/** The shot's full camera state at shot-local time lt. */
export function cameraAt(lt: number): CamState {
  if (lt < 3) return mergeCamPartial(BASES[0], establish(lt));
  if (lt < 6) return mergeCamPartial(BASES[1], push(lt - 3));
  if (lt < 9) {
    // handheld layered ADDITIVELY at 35% of its offsets over the follow:
    // the layer's delta from its own base pose is what transfers, so the
    // camera keeps riding with Finn while the life rides on top.
    const f = follow(lt), h = handLayer(lt);
    const fp = f.pos ?? followBase.pos, fl = f.look ?? followBase.look;
    const hp = h.pos ?? followBase.pos, hl = h.look ?? followBase.look;
    const layered: Partial<CamState> = {
      pos: [0, 1, 2].map((i) => fp[i] + 0.35 * (hp[i] - followBase.pos[i])) as CamState['pos'],
      look: [0, 1, 2].map((i) => fl[i] + 0.35 * (hl[i] - followBase.look[i])) as CamState['look'],
    };
    return mergeCamPartial(BASES[2], layered);
  }
  return mergeCamPartial(BASES[3], kneel(lt));
}

/** The same closing beat expressed as DATA (a CamClipDef) — proof the
 *  declarative path and the function path describe the same camera:
 *  a cam track holding the bird framing + a focus channel track. */
export const KNEEL_CLIP: CamClipDef = {
  id: 'kneel-rack-focus',
  duration: 3,
  tracks: [
    { kind: 'cam', keys: [{ t: 0, state: { pos: birdFrame.pos, look: birdFrame.look, fov: birdFrame.fov } }] },
    { kind: 'channel', field: 'focus', keys: [[0, 3.9], [1.1, 2.6, 1.1, 'smootherstep']] },
  ],
};

/** evalCamClip's reading of the closing beat at lt (9..12 s window). */
export function kneelDataAt(lt: number): Partial<CamState> {
  return evalCamClip(KNEEL_CLIP, lt - 9);
}
