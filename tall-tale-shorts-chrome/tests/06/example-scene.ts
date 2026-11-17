// example-scene.ts — Agent 06's staged example scene (NOT rendered by this
// seat — the render lock belongs to the gate/integration seats; QA renders
// it later). A template-idiom shots.ts (same grammar as template/src/shots.ts)
// whose cast comes ENTIRELY from CharacterDef data: where the template keeps
// a hand-typed LOOK table + registerCast calls, this scene calls
// instantiate() on the shipped catalog (Finn, Pip) + one authored variant
// (elder Finn, via variantOf). The def is the identity; each set gets its
// own Toon — exactly like the template's person().
//
// In a real project this file lives at src/shots.ts with './core/...'
// imports; here the paths reach the work copy's template from tests/06/.
// Only SHIPPED v5 channels are used — the appendage channels (tail/ear/wing
// sway) arrive with Agent 07's rig seam + Agent 14's secondary motion; the
// defs already carry the rig data those consumers will read.
import * as THREE from 'three';
import { clamp, lerp, eo, eio } from '../../template/src/core/lib';
import { Wd } from '../../template/src/core/timing';
import { camera, type Engine } from '../../template/src/core/engine';
import { cut, createShoot, type Shot, type Cue, type ShotLook } from '../../template/src/core/shots';
import * as WD from '../../template/src/core/world';
import * as MO from '../../template/src/core/motion';
import { applyAtmosphere } from '../../template/src/core/env';
import type { ToonOptions } from '../../template/src/core/toon';
import { defineCharacter, instantiate, variantOf } from '../../template/src/core/characters';

export type { Shot, Cue, ShotLook } from '../../template/src/core/shots';
const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const blink = (t: number, off = 0) => (((t + off) % 3.3) < 0.12 ? 1 : 0);

// ── the cast, as data ──────────────────────────────────────────────────
// Elder Finn: SAME character, older — a variant transform, not a restyle.
// variantOf proves the identity signature (body/head colours) survives;
// age rides on height + the greyed shade (a surface field) alone.
defineCharacter(variantOf('finn_fox', {
  id: 'finn_elder',
  name: 'Old Finn',
  heightM: 1.68,
  look: { shade: '#9A5A28' },
}));

// person() — the registry's answer to the template's person(): the Toon is
// built from the def, with the def's height; per-set options pass through.
const person = (id: string, opts?: Omit<ToonOptions, 'height'>) =>
  instantiate(id, { toon: { envMatch: true, ...opts } }).toon;

export function buildShots(E: Engine): { shots: Shot[]; cues: Cue[] } {
  const S: Shot[] = [], CUES: Cue[] = [], add = (o: Shot) => (S.push(o), o), cue = (t: number, type: string, o: { gain?: number; dur?: number } = {}) => CUES.push({ t: +t.toFixed(3), type, ...o });
  const cam = camera(36);
  const shoot = createShoot(E, cam);
  const FIELD: ShotLook = { bloom: 0.25, aperture: 0.001, maxblur: 0.007 };

  // ── the set: one meadow, noon (the identity atmosphere) ──────────────
  const MD = WD.meadow(E, { fenceOn: false });
  applyAtmosphere(MD.scene, 'noon', { rig: MD.sun, sky: false });
  const mdFinn = person('finn_fox'), mdElder = person('finn_elder'), mdPip = person('pip_bird');
  [mdFinn, mdElder, mdPip].forEach((p) => MD.scene.add(p.group));
  const mdPeople = [mdFinn, mdElder, mdPip];

  // ── 1 · the cast, introduced (three defs, one frame) ─────────────────
  { const st = cut(0);
    add({ id: 'S01', at: st, note: 'Finn, elder Finn and Pip in the meadow — three defs, three instances', draw(lt, d, t, blit) {
      const k = eio(clamp(lt / d));
      mdElder.at(-2.4, 0, -2.0); mdFinn.at(0, 0, 0.5); mdPip.at(2.2, 0, -0.5);
      mdFinn.set({ mood: 'happy', blink: blink(t) });
      mdElder.set({ mood: 'neutral', armL: [30, 10], armR: [30, 10], blink: blink(t, 1.1) });
      mdPip.set({ mood: 'puzzled', blink: blink(t, 0.6), bob: Math.abs(Math.sin(t * 6)) * 3 });
      shoot(MD.scene, mdPeople, V3(0, 1.9, 8.5), V3(0.2, 1.8, 7.2), V3(0, 1.3, 0), null, k, FIELD);
      blit();
    } });
    cue(st + 0.05, 'whoosh', { gain: 0.5 }); }

  // ── 2 · Finn crosses the meadow (shipped locomotion channels) ────────
  { const st = cut(1);
    add({ id: 'S02', at: st, note: 'Finn walks left to right, camera tracks; elder and Pip off-stage', draw(lt, d, t, blit) {
      const k = clamp(lt / d); const x = lerp(-4, 3.5, k);
      mdElder.group.visible = mdPip.group.visible = false; mdFinn.group.visible = true;
      mdFinn.at(x, 0, 1);
      mdFinn.set({ legs: 'walk', phase: t * 7, mood: 'determined', blink: blink(t), bob: MO.walkBob(t * 7, 5) });
      shoot(MD.scene, [mdFinn], V3(x - 1.5, 1.7, 5.5), V3(x - 1.2, 1.7, 5.2), V3(x, 1.2, 1), null, eio(k), FIELD);
      blit();
    } });
    cue(st, 'whoosh', { gain: 0.5 }); }

  // ── 3 · the butterfly lands (reactCue anchored on the word) ──────────
  { const st = cut(2), w0 = Wd('butterfly', 2);
    add({ id: 'S03', at: st, note: 'on "butterfly" Finn startles (reactCue), Pip stares in awe; punch-in on the word', draw(lt, d, t, blit) {
      mdElder.group.visible = false; mdFinn.group.visible = mdPip.group.visible = true;
      mdFinn.at(-0.8, 0, 0.5); mdPip.at(1.9, 0, -0.2);
      mdFinn.set({ mood: 'happy', blink: blink(t), ...MO.reactCue(t, w0, {}) });
      mdPip.set({ mood: 'awe', blink: blink(t, 0.4) });
      const punch = eo(clamp((t - w0) / 0.25));
      shoot(MD.scene, [mdFinn, mdPip], V3(0.2, 1.8, 7.6), V3(0.4, 1.65, 5.4), V3(0.2, 1.3, 0.2), V3(0, 1.35, 0.4), punch, FIELD);
      blit();
    } });
    cue(st, 'whoosh', { gain: 0.5 }); cue(w0, 'boing', { gain: 0.6 }); }

  return { shots: S, cues: CUES };
}
