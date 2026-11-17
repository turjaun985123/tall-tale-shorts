// example_forest_rescue.ts — Agent 25 staged example (v6 Phase 4):
// Finn (fox-orange stickman) + the injured bird, in three beats whose
// CLIP EVENTS are the audio seam this seat builds on. Drop into a project
// as src/shots.ts — imports are project-relative, exactly like the
// template's own shots.ts — and buildShots returns { shots, cues }.
// Structure follows tests/12/example-actions.ts (the house idiom).
//
// QA renders this at integration; this seat ran NO captures (Batch rule 8).
//
// THE AUDIO CONTRACT ON SCREEN: every action window compiles its
// ClipEvents to film time via emit() into AUDIO_EVENTS (exported),
// which is what tools/audio_recipes.py consumes:
//   jump()                  -> 'takeoff', 'land'        (actions.ts:367)
//   landFrom(outcome down)  -> 'land', 'fall-impact'    (actions.ts:936)
//   getUp()                 -> 'recover'                (actions.ts:636)
//   startleClip's def       -> 'inhale' at def t 0.45   (cliplib.ts:484)
//   celebrateClip's def     -> 'pop' at def t 0.36      (cliplib.ts:432)
// tests/25/example_events.json is the frozen capture of AUDIO_EVENTS
// for the Python tests. Score it:
//   python3 tools/audio_recipes.py build forest_calm \
//       tests/25/example_events.json --words data/words.json
// (triumph_soft is the release beat's recipe — same events, golden pops.)
import * as THREE from 'three';
import { camera, type Engine } from './core/engine';
import { createShoot, type Shot, type Cue, type ShotLook } from './core/shots';
import * as WD from './core/world';
import { Toon } from './core/toon';
import * as MO from './core/motion';
import { applyAtmosphere } from './core/env';
import {
  jump, landFrom, getUp, sequenceActions, stageToM, type ActionClip,
} from './core/actions';
import { startleClip, celebrateClip } from './core/cliplib';
import { mergePartials } from './core/clips';

const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Film-time clip events — the S3 seam's audio input (Agent 25). */
export const AUDIO_EVENTS: Array<{ t: number; cue: string; gain?: number }> = [];

export function buildShots(E: Engine): { shots: Shot[]; cues: Cue[] } {
  const S: Shot[] = [], CUES: Cue[] = [];
  const add = (o: Shot) => (S.push(o), o);
  const cam = camera(36);
  const shoot = createShoot(E, cam);
  const LOOK: ShotLook = { bloom: 0.25, aperture: 0.001, maxblur: 0.007 };

  const MD = WD.meadow(E, { fenceOn: false });
  applyAtmosphere(MD.scene, 'noon', { rig: MD.sun, sky: false });
  const FINN_H = 1.1, BIRD_H = 0.5;
  const finn = new Toon({ body: '#DE7A35', head: '#FBF3E4' }, { height: FINN_H, envMatch: true });
  const bird = new Toon({ body: '#7FB6D9', head: '#EAF4FB' }, { height: BIRD_H, envMatch: true });
  MD.scene.add(finn.group); MD.scene.add(bird.group);

  // The three authored actions (stage units, per actions.ts).
  const hop = jump({ apex: 120, distance: 260, mood: 'determined' });
  const fallAndRise = sequenceActions(landFrom(620, { outcome: 'down' }), getUp({}));
  const flight = jump({ apex: 420, distance: 1200, mood: 'joy' });

  // play(clip, who, h, x0, z) → per-frame applier for one action window.
  const play = (clip: ActionClip, who: Toon, h: number, x0: number, z: number) => (lt: number) => {
    const ct = Math.min(Math.max(lt, 0), clip.duration);
    who.set(clip.fn(ct));
    who.at(x0 + stageToM(clip.rootX(ct), h), stageToM(clip.rootY(ct), h), z);
  };
  // emit(clip, windowStart) → the clip's events at film time (S3 seam).
  // NOTE: semantic events are NOT mix.py cues — mix.py would skip
  // 'takeoff' as an unknown type. They go to AUDIO_EVENTS, and
  // audio_recipes.py compiles them into the real FX cues that land in
  // data/cues.json. (tests/12's example writes events into CUES
  // directly; see the integration note in findings6/p4-25.md.)
  const emit = (clip: ActionClip, windowStart: number) =>
    clip.events.forEach((e) => {
      AUDIO_EVENTS.push({ t: +(windowStart + e.t).toFixed(3), cue: e.cue, gain: e.gain });
    });

  // ── S01 · the bird tries to fly: a hop, a flutter, a hurt landing.
  // AUDIO (forest_calm): whoosh out, soft plop down.
  const D1 = hop.duration + 1.4;
  { const st = 0, runClip = play(hop, bird, BIRD_H, 0.4, 0.4);
    add({ id: 'S01', at: st, note: 'the bird tries, and fails, to fly (jump)', draw(lt, d, t, blit) {
      const k = MO.camK(lt, d);
      finn.at(-1.6, 0, 0); finn.set({ mood: 'curious' });
      runClip(lt - 0.5);
      shoot(MD.scene, [finn, bird], V3(0, 1.8, 7.6), V3(0, 1.7, 6.7), V3(-0.2, 1.0, 0), null, k, LOOK);
      blit();
    } });
    emit(hop, st + 0.5); }

  // ── S02 · the fall and the get-up: landFrom 'down' → getUp, one
  // sequenced clip. Finn startles — the startleClip DEF carries the
  // 'inhale' event at its local 0.45; written here at the window offset,
  // exactly what an S3 compiler reading def.events would emit.
  // AUDIO (forest_calm): thud kept soft, inhale close, sparkle recover.
  const D2 = fallAndRise.duration + 1.6;
  { const st = D1, runClip = play(fallAndRise, bird, BIRD_H, 1.6, 0.4);
    add({ id: 'S02', at: st, note: 'the fall, the gasp, the get-up (landFrom down → getUp)', draw(lt, d, t, blit) {
      const k = MO.camK(lt, d);
      finn.at(-1.2, 0, 0);
      finn.set(mergePartials({ mood: 'surprise' }, startleClip(Math.max(0, lt - 1.0))));
      runClip(lt - 0.15);
      shoot(MD.scene, [finn, bird], V3(0.2, 1.9, 7.4), V3(0.2, 1.7, 6.8), V3(0, 1.0, 0), null, k, LOOK);
      blit();
    } });
    emit(fallAndRise, st + 0.15);
    AUDIO_EVENTS.push({ t: +(st + 1.0 + 0.45).toFixed(3), cue: 'inhale' }); }

  // ── S03 · healed — the release. The bird flies for real; Finn
  // celebrates (celebrateClip's def 'pop' at its local 0.36).
  // AUDIO (triumph_soft): the pop turns to sparkle.
  const D3 = flight.duration + 2.0;
  { const st = D1 + D2, runClip = play(flight, bird, BIRD_H, 0.2, 0.4);
    add({ id: 'S03', at: st, note: 'the release (jump, distance) + celebrate', draw(lt, d, t, blit) {
      const k = MO.camK(lt, d);
      finn.at(-1.4, 0, 0);
      finn.set(mergePartials({ mood: 'joy' }, celebrateClip(Math.max(0, lt - 1.2))));
      runClip(lt - 0.4);
      shoot(MD.scene, [finn, bird], V3(0.4, 2.0, 8.2), V3(0.4, 1.8, 7.2), V3(0.2, 1.1, 0), null, k, LOOK);
      blit();
    } });
    emit(flight, st + 0.4);
    AUDIO_EVENTS.push({ t: +(st + 1.2 + 0.36).toFixed(3), cue: 'pop' }); }

  return { shots: S, cues: CUES };
}
