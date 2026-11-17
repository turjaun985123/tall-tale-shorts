// EX01 — FIRST CHARACTER: define a character as data, instantiate it, and
// give it the two things every character needs on screen: an idle (it is
// alive while doing nothing) and a voice (the talk loop on its own line).
//
// THE SYSTEM THIS TEACHES: core/characters.ts (Agent 06) — CharacterDef +
// defineCharacter + instantiate — with core/cliplib.ts idle clips and the
// talk-loop factory (Agent 09) and one gesture (Agent 18) layered on top
// via clips.ts mergePartials. Where the v5 template keeps a hand-typed
// LOOK table + registerCast calls, this project keeps ONE def: the def is
// the identity, and instantiate() is the only way a Toon is born.
//
// Copy this folder's script.json + src/shots.ts + data/ into a fresh
// template copy and it builds and renders like any Tall Tale project.
import * as THREE from 'three';
import { Wd, T } from './core/timing';
import { camera, type Engine } from './core/engine';
import { cut, createShoot, type Shot, type Cue, type ShotLook } from './core/shots';
import * as WD from './core/world';
import { applyAtmosphere } from './core/env';
import { mergePartials } from './core/clips';
import { defineCharacter, instantiate } from './core/characters';
import { idleBreatheClip, idleLookAroundClip, makeTalkLoop } from './core/cliplib';
import { waveHelloClip } from './core/gestures';
import type { ToonOptions } from './core/toon';

export type { Shot, Cue, ShotLook } from './core/shots';
const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const blink = (t: number, off = 0) => (((t + off) % 3.3) < 0.12 ? 1 : 0);

// ── the character, as data ─────────────────────────────────────────────
// Wren exists ONCE, here. defineCharacter validates her against the
// frozen CharacterDef contract and freezes the stored def: her colours,
// hat and height cannot drift between scenes, because every scene's Toon
// is built from this same def. 'speech' = she is a talkTrack-driven
// talker (she delivers line 1 on camera, below).
export const WREN_DEF = defineCharacter({
  id: 'wren_gardener',
  name: 'Wren the Gardener',
  look: { body: '#5E9E52', head: '#F6E3CE', hat: 'cap', hatCol: '#C9603F', hairCol: '#3A2A22', neck: 'scarf', neckCol: '#E2B33C' },
  preset: 'adult',
  heightM: 1.62,
  capabilities: ['speech'],
  since: '6.0',
});

// person() — the registry's answer to the template's person(): one Toon
// per set, built from the def (height included), per-set options passed
// through. Identity is one def; instances are many.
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
  const wren = person('wren_gardener');
  MD.scene.add(wren.group);
  wren.at(0, 0, 0.5);

  // The talk loop is a FACTORY: the clip's data is this project's word
  // timings, so it is built here, from T.words, restricted to Wren's own
  // line (line 1 — she speaks it on camera; line 0 is voice-over about
  // her, and talkTrack's rule is: never put the loop on a non-speaker).
  const talk = makeTalkLoop(T.words, { line: 1 });

  // ── 1 · introduced, alive at rest (the idle layer) ───────────────────
  { const st = cut(0);
    add({ id: 'S01', at: st, note: 'Wren in her garden — idle breathe + look-around, nothing else', draw(lt, d, t, blit) {
      // Two library idles on DISJOINT channels (breath: bob/squash/
      // headTilt; look-around: look/headTurn) merged at the S1 layer —
      // this is the base layer every later example builds on.
      const idle = mergePartials(idleBreatheClip(t), idleLookAroundClip(t));
      wren.set({ ...idle, mood: 'neutral', blink: blink(t) });
      shoot(MD.scene, [wren], V3(0, 1.9, 8.6), V3(0.15, 1.8, 7.3), V3(0, 1.25, 0.5), null, Math.min(1, lt / Math.max(d, 0.01)), FIELD);
      blit();
    } });
    cue(st + 0.05, 'whoosh', { gain: 0.4 }); }

  // ── 2 · she says hello (talk loop + a gesture, word-anchored) ───────
  { const st = cut(1), wHello = Wd('Hello', 1);
    add({ id: 'S02', at: st, note: 'Wren greets the sun: talk loop on her line, wave lands on "Hello"', draw(lt, d, t, blit) {
      // Layer order (clips.ts LAYER_ORDER): idle base → talk (mouth) →
      // gesture (arm). The wave is a one-shot clip evaluated on its own
      // clock: t − wHello, so its peak sits on the word. talk.fn takes
      // ABSOLUTE t — the word timings it reads are absolute film times.
      const st2 = mergePartials(
        idleBreatheClip(t),
        talk.fn(t),
        waveHelloClip(t - wHello),
        { mood: 'happy', blink: blink(t) },
      );
      wren.set(st2);
      shoot(MD.scene, [wren], V3(0.1, 1.8, 7.2), V3(0.2, 1.75, 6.4), V3(0, 1.3, 0.5), null, Math.min(1, lt / Math.max(d, 0.01)), FIELD);
      blit();
    } });
    cue(wHello, 'pop', { gain: 0.5 }); }

  return { shots: S, cues: CUES };
}
