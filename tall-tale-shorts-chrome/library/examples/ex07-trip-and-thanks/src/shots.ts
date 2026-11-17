// EX07 — THE TRIP: Finn races in with Pip's breakfast berry, trips on
// a root, and ends flat on the meadow — then Pip brings the berry
// back and Finn kneels to say thank you.
//
// THE SYSTEMS THIS TEACHES: core/actions.ts tripFall (the fall whose
// HELD LIE overflowed the cut-out canvas before the v7 P2 canvas
// re-anchor — this example is its post-fix proving case: the lie is
// held for the rest of the shot and the strict check's overflow audit
// now passes on it), core/moves.ts kneelClip (the descent onto one
// knee, contact solved by the painter), and core/secondary.ts's
// appendage channels composed into EVERY Finn performance: tailChain
// (absolute per-segment angles -> state tailSegs) and earFlicks
// (superposed impulse flicks -> state earA, in radians — the routing
// ex04 could not show, because ex04 routes its single earFlick into
// headTilt instead).
import * as THREE from 'three';
import { lerp, seg } from './core/lib';
import { Wd } from './core/timing';
import { camera, type Engine } from './core/engine';
import { cut, createShoot, type Shot, type Cue, type ShotLook } from './core/shots';
import * as WD from './core/world';
import { applyAtmosphere } from './core/env';
import { mergePartials } from './core/clips';
import { instantiate } from './core/characters';
import { idleBreatheClip, nodClip } from './core/cliplib';
import { runCycle } from './core/locomotion';
import { tripFall, rootOffsetM } from './core/actions';
import { kneelClip } from './core/moves';
import { tailChain, earFlicks } from './core/secondary';

export type { Shot, Cue, ShotLook } from './core/shots';
const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const blink = (t: number, off = 0) => (((t + off) % 3.3) < 0.12 ? 1 : 0);

// The berry Finn carries (and drops, and is handed back): a held
// plate, declared exactly as ex06's apple is.
const BERRY = { plate: 'berry', x0: -90, y0: -90 };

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
  pip.at(1.05, 0, 0.2);

  const wBerry = Wd('berry', 0), wThank = Wd('thank', 2);
  const gait = runCycle('jog');
  // Finn's appendage layer, composed the same way in every shot: the
  // tail streams/wags with the gait while he moves and settles to its
  // idle sway when he is still; the ears flick on anchored words.
  const tailAt = (t: number, moving: boolean) => tailChain(
    moving ? { speed: () => 1.6, phase: (tt: number) => gait(tt).phase ?? 0 } : {},
    3, {}, t);

  // ── 1 · the race in (gait + tail stream + the berry in hand) ──────
  { const st = cut(0);
    add({ id: 'S01', at: st, note: 'Finn races in carrying the berry: jog gait, tail streaming on tailSegs, an ear flick as "berry" lands', draw(lt, d, t, blit) {
      finn.at(lerp(-3.4, -1.6, seg(lt, 0, Math.max(d, 0.01))), 0, 0.8);
      finn.set(mergePartials(
        idleBreatheClip(t),
        gait(lt),
        { tailSegs: tailAt(t, true), earA: earFlicks(t, [{ t: wBerry, intensity: 0.3 }]),
          mood: 'happy', blink: blink(t), holdR: BERRY },
      ));
      pip.set(mergePartials(idleBreatheClip(t, { intensity: 0.6 }), { mood: 'happy', blink: blink(t, 0.7) }));
      shoot(MD.scene, [finn, pip], V3(0, 1.9, 8.8), V3(0.2, 1.85, 8.2), V3(0, 1.25, 0.5), null, Math.min(1, lt / Math.max(d, 0.01)), FIELD);
      blit();
    } });
    cue(st + 0.05, 'whoosh', { gain: 0.4 }); }

  // ── 2 · the trip (tripFall: stumble, tip, impact, HELD LIE) ───────
  const TRIP = tripFall({ dir: 1 });
  const TRIP_AT = 0.9;            // the root, 0.9 s into the shot
  const TRIP_X = -1.05;           // where the stumble starts — LEFT of centre: a dir:+1 fall needs ~1.8 m of frame to land in (the held lie spans the body length; tripping at centre throws the head out of frame right, as the native telemetry's overflow audit will tell you)
  { const st = cut(1);
    add({ id: 'S02', at: st, note: 'the trip: gait until the root, then tripFall owns the pose and rootOffsetM owns the travel; the held lie (post-fix) fills the rest of the shot', draw(lt, d, t, blit) {
      const lt2 = lt - TRIP_AT;
      if (lt2 < 0) {
        finn.at(lerp(-1.6, TRIP_X, seg(lt, 0, Math.max(TRIP_AT, 0.01))), 0, 0.8);
        finn.set(mergePartials(idleBreatheClip(t), gait(lt),
          { tailSegs: tailAt(t, true), mood: 'happy', blink: blink(t), holdR: BERRY }));
      } else {
        const off = rootOffsetM(TRIP, lt2, 1.75);
        finn.at(TRIP_X + off.dx, off.dy, 0.8);
        finn.set(mergePartials(TRIP.fn(lt2),
          { tailSegs: tailAt(t, false), blink: blink(t),
            ...(lt2 < 0.84 ? { holdR: BERRY } : {}) }));
      }
      pip.set(mergePartials(idleBreatheClip(t, { intensity: 0.6 }),
        { mood: lt < TRIP_AT + 0.84 ? 'happy' : 'worried', lean: 4, blink: blink(t, 0.7) }));
      shoot(MD.scene, [finn, pip], V3(-0.1, 1.55, 6.8), V3(0, 1.5, 6.2), V3(-0.1, 1.05, 0.6), null, Math.min(1, lt / Math.max(d, 0.01)), FIELD);
      blit();
    } });
    cue(st + TRIP_AT + 0.84, 'thud', { gain: 0.85 }); }

  // ── 3 · the thank-you (Pip returns the berry; Finn kneels) ────────
  const KNEEL = kneelClip({ dur: 1.4 });
  { const st = cut(2);
    add({ id: 'S03', at: st, note: 'Pip hops back with the berry; Finn kneels (kneelClip) to receive it and say thank you — ears flick twice on "thank you"', draw(lt, d, t, blit) {
      finn.at(TRIP_X + rootOffsetM(TRIP, TRIP.duration, 1.75).dx, 0, 0.8);
      finn.set(mergePartials(
        idleBreatheClip(t),
        KNEEL(lt),
        { tailSegs: tailAt(t, false),
          earA: earFlicks(t, [{ t: wThank, intensity: 0.35 }, { t: wThank + 0.4, intensity: 0.3 }]),
          mood: 'happy', blink: blink(t),
          ...(lt > 1.5 ? { holdR: BERRY } : {}) },
      ));
      const hopU = seg(lt, 0.2, 1.4);
      pip.at(lerp(1.05, 0.55, hopU), 0, 0.2);
      pip.set(mergePartials(idleBreatheClip(t, { intensity: 0.6 }),
        nodClip(t - wThank),
        { mood: 'happy', bob: Math.abs(Math.sin(hopU * Math.PI * 3)) * 6 * (1 - hopU), blink: blink(t, 0.7) }));
      shoot(MD.scene, [finn, pip], V3(0, 1.5, 6.2), V3(0.05, 1.45, 5.8), V3(-0.05, 0.95, 0.6), null, Math.min(1, lt / Math.max(d, 0.01)), FIELD);
      blit();
    } });
    cue(wThank, 'pop', { gain: 0.45 }); }

  return { shots: S, cues: CUES };
}
