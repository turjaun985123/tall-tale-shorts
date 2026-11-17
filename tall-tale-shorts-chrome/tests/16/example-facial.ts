// EXAMPLE (staged for QA rendering in the integration batch) — Agent 16.
// "THE BUTTERFLY NOTICE": one meadow shot whose whole subject is face.ts.
// A kid watches something drift across the sky (gazePursuit: stepped eyes,
// cruising head), grandma talks (talkTrack + a gazeAt aim at the kid), the
// kid's face swaps neutral → awe inside a blink mask on the word "butterfly"
// (expressionTrack), then a browEmphasis punch lands on "look!" — while an
// ambient blinkTrack keeps both faces alive underneath (combineFace).
//
// The butterfly itself is a gaze TARGET only — no butterfly prop exists in
// the library yet (the v6 discovery gap is exactly this); the face work is
// the subject here. To render: drop this file into a project's src/ as
// shots.ts (paths are written for that slot), give the project a script
// whose line 0 contains the words "butterfly" and "look", and run the
// normal pipeline. It is NOT part of the template (tests6 staging only).
import * as THREE from 'three';
import { clamp, lerp, seg } from '../../template/src/core/lib';
import { Wd, lineWords } from '../../template/src/core/timing';
import { camera, type Engine } from '../../template/src/core/engine';
import { cut, createShoot, type Shot, type Cue, type ShotLook } from '../../template/src/core/shots';
import * as WD from '../../template/src/core/world';
import { Toon, type ToonLook } from '../../template/src/core/toon';
import * as MO from '../../template/src/core/motion';
import { registerCast, castLook } from '../../template/src/core/cast';
import { applyAtmosphere } from '../../template/src/core/env';
import {
  gazePursuit, gazeAt, blinkTrack, expressionTrack, browEmphasis, combineFace,
} from '../../template/src/core/face';

export type { Shot, Cue, ShotLook } from '../../template/src/core/shots';
const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

const LOOK: Record<string, ToonLook> = {
  kid: { body: '#F2C230', hat: 'bow', hatCol: '#3C6FB6', hairCol: '#3A2A22', kid: true, extra: ['freckles'] },
  gran: { body: '#E58A6A', hat: 'bun', hatCol: '#D9D9E2', pattern: 'apron', patCol: '#FFF4E0', extra: ['glasses', 'blush'] },
};
Object.entries(LOOK).forEach(([k, v]) => registerCast(k, v));
const person = (k: string, opts?: { height?: number }) => new Toon(castLook(k), { envMatch: true, ...opts });

export function buildShots(E: Engine): { shots: Shot[]; cues: Cue[] } {
  const S: Shot[] = [], CUES: Cue[] = [], add = (o: Shot) => (S.push(o), o), cue = (t: number, type: string, o: { gain?: number; dur?: number } = {}) => CUES.push({ t: +t.toFixed(3), type, ...o });
  const cam = camera(36);
  const shoot = createShoot(E, cam);
  const LOOKS: Record<string, ShotLook> = { field: { bloom: 0.25, aperture: 0.001, maxblur: 0.007 } };

  const MD = WD.meadow(E, { sunset: false });
  applyAtmosphere(MD.scene, 'noon', { rig: MD.sun, sky: false });
  const kid = person('kid', { height: 1.4 }), gran = person('gran');
  kid.at(-0.7, 0, -1.2); gran.at(0.9, 0, -1.9);
  MD.scene.add(kid.group); MD.scene.add(gran.group);
  const people = [kid, gran];

  { const st = cut(0);
    add({ id: 'S01', at: st, note: 'the butterfly notice — gazePursuit + expressionTrack + browEmphasis (face.ts)', draw(lt, d, t, blit) {
      const k = MO.camK(lt, d);
      const tNotice = Wd('butterfly', 0) - st;   // the swap anchor, clip-local
      const tLook = Wd('look', 0) - st;          // the brow-punch anchor
      // the butterfly's path across the kid's sky (a gaze target, face space)
      const drift = seg(lt, 0.4, Math.max(0.5, tNotice + 1.2));
      const kidFace = combineFace(
        blinkTrack({ seed: 5, anchors: [tNotice] }),
        gazePursuit(() => ({ look: [lerp(-0.8, 0.85, drift), 0.25 + Math.sin(lt * 2.7) * 0.12 - drift * 0.2] })),
        expressionTrack([
          { t: 0, mood: 'neutral' },
          { t: Math.max(0.01, tNotice), mood: 'awe', maskSecs: 0.18 },
          { t: Math.max(0.02, tLook), mood: 'determined' },
        ]),
        browEmphasis('determined', Math.max(0.02, tLook), { intensity: 0.9 }),
      );
      kid.set({ legs: 'stand', armL: [15, 10], armR: [15, 10], ...kidFace(lt) });
      // grandma talks to the kid and aims her face with gazeAt, per frame,
      // against the real (moving) camera — gazeAt is cheap pure math.
      const camPos = V3(lerp(0.4, 0.1, k), lerp(2.2, 1.8, k), lerp(4.6, 3.6, k));
      const camLook = V3(0, 1.25, -1.5);
      const g = gazeAt({ pos: { x: 0.9, y: 0, z: -1.9 }, height: 1.75 }, { x: -0.7, y: 1.12, z: -1.2 }, { pos: camPos, look: camLook });
      const granFace = combineFace(
        blinkTrack({ seed: 11 }),
        expressionTrack([{ t: 0, mood: 'happy' }, { t: Math.max(0.01, tNotice), mood: 'shock', maskSecs: 0.16 }]),
      );
      gran.set({ legs: 'stand', mood: 'happy', look: g.look, headTurn: g.headTurn, talk: MO.talkTrack(lineWords(0), t, { line: 0 }), ...granFace(lt) });
      shoot(MD.scene, people, camPos, camPos, camLook, null, k, { ...LOOKS.field, fov: 40 });
      blit();
    } });
    cue(Wd('butterfly', 0), 'ding', { gain: 0.5 }); }

  return { shots: S, cues: CUES };
}
