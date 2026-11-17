// EXAMPLE — world/asset library expansion staging (V6 Phase 4, Agent 23).
// A shots.ts-style scene file, written AS IF it sat in a project's src/
// (imports are './core/...'). It stages every world2 / props2 builder in the
// three Finn-the-Fox settings so the integration QA pass can render it after
// the Phase 1 gate: (1) the FOREST — Finn finds the injured bird; (2) the
// RECOVERY CORNER indoors — bandage, dropper and berries by the fire;
// (3) the POND BANK — the release, over the stepping stones.
//
// STAGING NOTES (the contracts the QA render will check):
//  · Finn sits on the fallen log with sitOn = log.seatY — fallenLog exports
//    its seat height for exactly this (chair 0.45 / table 0.74 convention).
//  · The bird-care props are held props: p.set({ holdR: PROPS2.bandage }) —
//    PROPS2 merges into toon.ts PROPS at integration; until then this file
//    imports the map directly (same PropFn currency, no adapter).
//  · fireplace.update(t) / windowShaft.update(t, glow) run inside draw —
//    pure functions of shot-local time, seek-safe (Hard Law 3). The second
//    argument is the seam for Agent 22's envanim channels when they land;
//    the recovery beat passes an explicit glow to mark it.
//  · The bird is Agent 06's pip_bird character (a 2D stick-figure character,
//    CHARTER law), staged here with the kid look at 0.5 m.
import * as THREE from 'three';
import { clamp, lerp, eo, eio, seg } from './core/lib';
import { L } from './core/timing';
import { camera, type Engine } from './core/engine';
import { createShoot, type Shot, type Cue, type ShotLook } from './core/shots';
import * as W2 from './core/world2';
import * as PR from './core/props';
import { interior } from './core/world';
import { PROPS2 } from './core/props2';
import { Toon, type ToonLook, type ToonOptions } from './core/toon';
import { registerCast, castLook } from './core/cast';
import { applyAtmosphere } from './core/env';

export type { Shot, Cue, ShotLook } from './core/shots';
const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// Looks are Agent 06's shipped defs verbatim (core/characters.ts FINN_DEF /
// BIRD_DEF — fox ears + tail and the bird's wing live in their RIGS, not in
// the look; the spike-era look.ears/look.tail fields are not the contract).
const LOOK: Record<string, ToonLook> = {
  finn: { body: '#DE7A35', head: '#FBF3E4' },
  pip: { body: '#7FB6D9', head: '#FDF6E3', kid: true },
};
Object.entries(LOOK).forEach(([k, v]) => registerCast(k, v));
const person = (k: string, opts?: ToonOptions) => new Toon(castLook(k), { envMatch: true, ...opts });

export function buildShots(E: Engine): { shots: Shot[]; cues: Cue[] } {
  const S: Shot[] = [], CUES: Cue[] = [], add = (o: Shot) => (S.push(o), o);
  const cam = camera(36);
  const shoot = createShoot(E, cam);
  const DAY: ShotLook = { bloom: 0.25, aperture: 0.001, maxblur: 0.007 };

  // ---------------------------------------------------------- 1 · THE FOREST
  const FO = W2.forest(E, { seed: 4 });
  applyAtmosphere(FO.scene, 'noon', { rig: FO.sun, sky: false });
  const finn = person('finn'), pip = person('pip', { height: 0.5 });
  FO.scene.add(finn.group, pip.group);
  const log = FO.log!;                                    // seatY drives the sit staging
  const path = W2.pathStones({ seed: 4 }); path.position.set(-5.5, 0, 3.5); path.rotation.y = 0.9; FO.scene.add(path);
  const marker = W2.trailMarker({}); marker.position.set(-4.4, 0, 2.2); FO.scene.add(marker);
  const fence = W2.fenceRun({ len: 12 }); fence.position.set(-6, 0, 6.5); fence.rotation.y = 0.12; FO.scene.add(fence);
  const gateG = W2.gate({}); gateG.position.set(1.5, 0, 6.5); gateG.rotation.y = 0.12; FO.scene.add(gateG);
  const rails = W2.railFence({}); rails.position.set(-7.5, 0, -3); rails.rotation.y = Math.PI / 2.6; FO.scene.add(rails);

  add({
    id: 'W23-FOREST', at: 0, note: 'forest: Finn walks in past the gate, finds Pip hurt by the log, sits (sitOn = log.seatY), lifts the nest',
    draw(lt, d, t, blit) {
      const walk = clamp(lt / 3, 0, 1);
      finn.at(lerp(-3.6, 1.35, eio(walk)), FO.stage.y, lerp(1.8, -1.55, eio(walk)));
      const seated = seg(lt, 3.4, 4.2);
      finn.set({
        mood: lt < 3 ? 'happy' : lt < 4.4 ? 'shock' : 'determined',
        legs: seated > 0.5 ? 'sit' : 'walk', phase: lt * 4.4, sitOn: log.seatY * seated,
        holdR: lt > 4.4 ? PROPS2.nest(2) : null, armR: lt > 4.4 ? [-30, -42] : [16, 10],
      });
      pip.at(2.35, log.seatY, -2.1);                      // the injured bird, on the log
      pip.set({ mood: 'sad', legs: 'sit', sitOn: log.seatY, armL: [52, 20], squash: 0.94 });
      gateG.gate.rotation.y = 0.25 * seg(lt, 0.4, 1.4);   // the gate Finn came through, settling
      shoot(FO.scene, [finn, pip], V3(0, 1.6, 6.8), V3(0.4, 1.5, 6.2), V3(0.6, 0.9, -1.6), V3(0.6, 0.9, -1.6), eo(clamp(lt / d)), DAY);
      blit();
    },
  });

  // ------------------------------------------------- 2 · THE RECOVERY CORNER
  const IN = interior(E, { preset: 'home', w: 9, depth: 8 });
  const fire = W2.fireplace({ seed: 6 }); fire.position.set(-2.8, 0, -3.4); IN.scene.add(fire);
  const shaftWin = W2.windowShaft({ seed: 6 }); shaftWin.position.set(1.8, 2.2, -3.85); IN.scene.add(shaftWin);
  const rugG = W2.rug({ seed: 6 }); rugG.position.set(0, 0.01, -1.2); IN.scene.add(rugG);
  const shelfWall = W2.bookshelfWall({ seed: 6 }); shelfWall.position.set(3.9, 0, -1.6); shelfWall.rotation.y = -Math.PI / 2; IN.scene.add(shelfWall);
  const shelfSmall = PR.shelf({}); shelfSmall.position.set(-4.2, 0, -1.4); shelfSmall.rotation.y = Math.PI / 2; IN.scene.add(shelfSmall); // props.ts bookcase, reused
  const chairG = PR.chair(); chairG.position.set(0.6, 0, -1.1); IN.scene.add(chairG);
  const finn2 = person('finn'), pip2 = person('pip', { height: 0.5 });
  IN.scene.add(finn2.group, pip2.group);

  add({
    id: 'W23-RECOVERY', at: L(1), note: 'recovery corner: bandage the wing, water by dropper, berries to finish — fireplace + shaft driven per-frame',
    draw(lt, d, t, blit) {
      fire.update(lt);                                   // param-driven flicker (envanim seam)
      shaftWin.update(lt, 0.9);                          // explicit glow value = the channel seam
      finn2.at(-0.7, 0, -1.0);
      const beat = lt < 3 ? 0 : lt < 6 ? 1 : 2;          // bandage → dropper → berries
      finn2.set({
        mood: beat === 2 ? 'happy' : 'determined', legs: 'stand',
        holdR: [PROPS2.bandage, PROPS2.dropper, PROPS2.berrySprig][beat],
        armR: [-38, -30], holdL: beat === 0 ? PROPS2.splint : null, armL: [-24, -36],
      });
      pip2.at(0.62, 0, -1.05);                           // on the chair (seat 0.45)
      pip2.set({ mood: beat === 2 ? 'happy' : 'tired', legs: 'sit', sitOn: 0.45 });
      shoot(IN.scene, [finn2, pip2], V3(0, 1.4, 3.4), V3(0, 1.4, 3.4), V3(0.1, 0.9, -1.4), V3(0.1, 0.9, -1.4), eo(clamp(lt / d)), { bloom: 0.3, aperture: 0.0012, maxblur: 0.008, warm: 0.06 });
      blit();
    },
  });

  // ---------------------------------------------------------- 3 · THE RELEASE
  const PB = W2.pondBank(E, { seed: 4, sunset: true });
  applyAtmosphere(PB.scene, 'golden', { rig: PB.sun, sky: false });
  const finn3 = person('finn'), pip3 = person('pip', { height: 0.5 });
  PB.scene.add(finn3.group, pip3.group);

  add({
    id: 'W23-RELEASE', at: L(2), note: 'pond bank at golden hour: Finn opens his hands (empty nest), Pip hops the stepping stones and goes',
    draw(lt, d, t, blit) {
      finn3.at(0.6, PB.stage.y, -0.6);
      finn3.set({ mood: lt < 2 ? 'happy' : 'awe', legs: 'stand', armL: lt < 2 ? [-30, -42] : [-64, -8], armR: lt < 2 ? [-30, -42] : [-64, -8], holdR: lt < 1 ? PROPS2.nest(0) : null });
      const hop = clamp((lt - 1.2) / 3.4, 0, 1);         // across the stones (tops stand proud of pond.waterY)
      pip3.at(lerp(1.6, 6.6, hop), PB.pond.waterY + Math.abs(Math.sin(hop * 9.4)) * 0.12, lerp(-2.2, -6.2, hop));
      pip3.set({ mood: 'happy', legs: hop >= 1 ? 'stand' : 'jump', phase: hop * 8 });
      shoot(PB.scene, [finn3, pip3], V3(0.5, 1.5, 6.4), V3(0.5, 1.5, 6.4), V3(2.2, 0.8, -3.4), V3(2.2, 0.8, -3.4), eo(clamp(lt / d)), { bloom: 0.3, aperture: 0.001, maxblur: 0.007, warm: 0.08 });
      blit();
    },
  });

  return { shots: S, cues: CUES };
}
