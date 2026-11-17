// example-actions.ts — Agent 12 staged example (v6 Phase 2): ONE character,
// THREE shots, exercising jump / landFrom(roll) / tripFall→getUp through
// the ActionClip bundle contract. Drop into a project as src/shots.ts —
// imports are project-relative, exactly like the template's own shots.ts,
// and buildShots returns { shots, cues } for main.ts.
// QA renders this at integration; this seat ran NO captures (Batch rule 8).
//
// THE CONTRACT ON SCREEN: inside a shot, an action is a window. The
// shot-local clock lt is offset by the window start; the character's root
// follows the clip's closed-form arcs via toon.at():
//   at(x0 + stageToM(clip.rootX(ct), h), stageToM(clip.rootY(ct), h), z)
// and its pose is clip.fn(ct) via toon.set(). After the window the pose
// holds at fn(duration) (falls: lying; recoveries: standing).
// Clip EVENTS are compiled to film cues at the window offset — the S3
// seam Agent 25's audio consumes ('land' / 'fall-impact' / 'roll' / …).
import * as THREE from 'three';
import { camera, type Engine } from './core/engine';
import { createShoot, type Shot, type Cue, type ShotLook } from './core/shots';
import * as WD from './core/world';
import { Toon } from './core/toon';
import * as MO from './core/motion';
import { applyAtmosphere } from './core/env';
import {
  jump, landFrom, tripFall, getUp, sequenceActions, stageToM, type ActionClip,
} from './core/actions';

const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export function buildShots(E: Engine): { shots: Shot[]; cues: Cue[] } {
  const S: Shot[] = [], CUES: Cue[] = [];
  const add = (o: Shot) => (S.push(o), o);
  const cue = (t: number, type: string, o: { gain?: number; dur?: number } = {}) =>
    CUES.push({ t: +t.toFixed(3), type, ...o });
  const cam = camera(36);
  const shoot = createShoot(E, cam);
  const LOOK: ShotLook = { bloom: 0.25, aperture: 0.001, maxblur: 0.007 };

  // one set, one character (original, no narration — shots are placed
  // back-to-back by duration instead of by voice lines)
  const MD = WD.meadow(E, { fenceOn: false });
  applyAtmosphere(MD.scene, 'noon', { rig: MD.sun, sky: false });
  const HERO_H = 1.6;
  const hero = new Toon({ body: '#E2574C' }, { height: HERO_H, envMatch: true });
  MD.scene.add(hero.group);

  // The three authored actions. landFrom's height is STAGE UNITS:
  // 620 ≈ 1.10 m at this character's scale — a drop off a low wall.
  const leap = jump({ apex: 210, distance: 300, mood: 'determined' });
  const drop = landFrom(620, { outcome: 'roll', distance: 60 });
  const fallAndRise = sequenceActions(tripFall({ travel: 60 }), getUp({}));

  // play(clip, x0, z) → per-frame applier for one action window.
  const play = (clip: ActionClip, x0: number, z: number) => (lt: number) => {
    const ct = Math.min(Math.max(lt, 0), clip.duration);
    hero.set(clip.fn(ct));
    hero.at(x0 + stageToM(clip.rootX(ct), HERO_H), stageToM(clip.rootY(ct), HERO_H), z);
  };
  // emit(clip, windowStart) → the clip's events as film cues (S3 seam).
  const emit = (clip: ActionClip, windowStart: number) =>
    clip.events.forEach((e) => cue(windowStart + e.t, e.cue, e.gain !== undefined ? { gain: e.gain } : {}));

  // ── S01 · the leap: anticipation → ballistic arc → landing, one take ──
  const D1 = leap.duration + 1.2;
  { const st = 0, runClip = play(leap, -1.6, 0);
    add({ id: 'S01', at: st, note: 'Pip leaps across the meadow (jump: anticipation, arc, landing squash)', draw(lt, d, t, blit) {
      const k = MO.camK(lt, d);
      runClip(lt - 0.5);
      shoot(MD.scene, [hero], V3(-0.7, 1.8, 7.6), V3(-0.3, 1.7, 6.7), V3(-0.9, 1.1, 0), null, k, LOOK);
      blit();
    } });
    emit(leap, st + 0.5); }

  // ── S02 · the drop: opens already at the top of the fall (rootY =
  // height), ballistic drop, hard impact, roll-through, stand ──
  const D2 = drop.duration + 1.0;
  { const st = D1, runClip = play(drop, -0.9, 0);
    add({ id: 'S02', at: st, note: 'Pip drops off a low wall, rolls through the landing and stands (landFrom roll)', draw(lt, d, t, blit) {
      const k = MO.camK(lt, d);
      runClip(lt - 0.15);
      shoot(MD.scene, [hero], V3(-0.5, 2.0, 7.4), V3(-0.3, 1.8, 6.8), V3(-0.6, 1.0, 0), null, k, LOOK);
      blit();
    } });
    emit(drop, st + 0.15); }

  // ── S03 · trip, lie a beat, roll over, push up, stand — ONE sequenced
  // clip; the joins are the shared lying states (unit-proven) ──
  const D3 = fallAndRise.duration + 1.2;
  { const st = D1 + D2, runClip = play(fallAndRise, -1.3, 0);
    add({ id: 'S03', at: st, note: 'Pip trips, lies a beat, rolls over and pushes up to standing (tripFall → getUp)', draw(lt, d, t, blit) {
      const k = MO.camK(lt, d);
      runClip(lt - 0.4);
      shoot(MD.scene, [hero], V3(-0.8, 1.8, 7.8), V3(-0.5, 1.7, 6.9), V3(-1.0, 1.0, 0), null, k, LOOK);
      blit();
    } });
    emit(fallAndRise, st + 0.4); }

  return { shots: S, cues: CUES };
}
