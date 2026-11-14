// EXAMPLE (staged for QA rendering in the integration batch) — Agent 24.
// "THE FOUND BIRD": a two-line dialogue scene whose whole subject is
// dialogue.ts. ASH finds an injured bird and calls WREN over (line 0);
// WREN answers (line 1). Every face on screen is dialogue machinery:
//
//   speaker  visemeTrack (mouth shaped by letter classes — APPROXIMATION,
//            see dialogue.ts's header) + emphasisTrack with the speaker's
//            mood (brow punch + head beat on the stressed word)
//   listener listenerTrack over the SPEAKER's words (gaze held on the
//            speaker, blinks on phrase ends, micro-nods after them),
//            layered OVER a held-mood expressionTrack via combineFace
//   both     breathTrack over pauseBeats events — each character breathes
//            in the gaps before THEIR lines; the pre-line-1 breath also
//            lands as an 'inhale' SFX cue, the plan tool's suggestion made
//            real (dialogue_plan.py emits exactly these as cueSuggestions)
//
// Dialogue clips consume words.json times, which are FILM-GLOBAL — so they
// are evaluated at draw's `t`, not the shot-local `lt` the face clips use.
//
// To render: drop this file into a project's src/ as shots.ts (paths are
// written for that slot), give the project a script whose line 0 is ASH's
// and line 1 is WREN's, containing the words "bird" (line 0) and "help"
// (line 1), plus a dialogue.json mapping line 0 -> ash, line 1 -> wren,
// and run the normal pipeline (voice -> words -> capture). Production
// emphasis indices come from tools/dialogue_plan.py (data/dialogue-plan
// .json, `emphasis[].word`); this staging derives the same picks inline
// from the anchor words so the example stays self-contained. It is NOT
// part of the template (tests6 staging only).
import * as THREE from 'three';
import { lerp } from '../../template/src/core/lib';
import { T, Wd, lineWords } from '../../template/src/core/timing';
import { camera, type Engine } from '../../template/src/core/engine';
import { cut, createShoot, type Shot, type Cue, type ShotLook } from '../../template/src/core/shots';
import * as WD from '../../template/src/core/world';
import { Toon, type ToonLook } from '../../template/src/core/toon';
import * as MO from '../../template/src/core/motion';
import { registerCast, castLook } from '../../template/src/core/cast';
import { applyAtmosphere } from '../../template/src/core/env';
import { blinkTrack, combineFace, expressionTrack } from '../../template/src/core/face';
import { breathTrack, emphasisTrack, listenerTrack, pauseBeats, visemeTrack } from '../../template/src/core/dialogue';

export type { Shot, Cue, ShotLook } from '../../template/src/core/shots';
const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

const LOOK: Record<string, ToonLook> = {
  ash: { body: '#DE7A35', hat: 'cap', hatCol: '#3C6FB6', hairCol: '#3A2A22' },
  wren: { body: '#7FB6D9', hat: 'bow', hatCol: '#E58A6A', hairCol: '#5A3A22', extra: ['freckles'] },
};
Object.entries(LOOK).forEach(([k, v]) => registerCast(k, v));
const person = (k: string, opts?: { height?: number }) => new Toon(castLook(k), { envMatch: true, ...opts });

/** global index (into T.words) of the first word of `line` starting with
 *  `word` — the staging stand-in for dialogue-plan.json's emphasis picks. */
const wi = (word: string, line: number): number =>
  T.words.findIndex((w) => w.line === line && w.w.toLowerCase().replace(/[^a-z]/g, '').startsWith(word));

export function buildShots(E: Engine): { shots: Shot[]; cues: Cue[] } {
  const S: Shot[] = [], CUES: Cue[] = [], add = (o: Shot) => (S.push(o), o), cue = (t: number, type: string, o: { gain?: number; dur?: number } = {}) => CUES.push({ t: +t.toFixed(3), type, ...o });
  const cam = camera(36);
  const shoot = createShoot(E, cam);
  const LOOKS: Record<string, ShotLook> = { field: { bloom: 0.25, aperture: 0.001, maxblur: 0.007 } };

  const MD = WD.meadow(E, { sunset: false });
  applyAtmosphere(MD.scene, 'noon', { rig: MD.sun, sky: false });
  const ash = person('ash', { height: 1.7 }), wren = person('wren', { height: 1.45 });
  ash.at(-0.85, 0, -1.4); wren.at(0.85, 0, -1.6);
  MD.scene.add(ash.group); MD.scene.add(wren.group);
  const people = [ash, wren];

  // ── the dialogue machinery, built once from the film's real words ──────
  const visAsh = visemeTrack(T.words, { line: 0 });
  const visWren = visemeTrack(T.words, { line: 1 });
  const emphAsh = emphasisTrack(T.words, [wi('bird', 0)], { mood: 'shock', intensity: 0.85 });
  const emphWren = emphasisTrack(T.words, [wi('help', 1)], { mood: 'determined', intensity: 0.8 });
  const listenWren = listenerTrack(lineWords(0), { dir: -1, seed: 3 });  // ASH is on WREN's left
  const listenAsh = listenerTrack(lineWords(1), { dir: 1, seed: 9 });    // WREN is on ASH's right
  const breaths = pauseBeats(T.words);
  const breathsFor = (line: number) => breathTrack(breaths.filter((ev) => {
    const next = T.words[ev.after + 1];
    return next !== undefined && next.line === line;
  }));
  const breathAsh = breathsFor(0), breathWren = breathsFor(1);
  const preLine1 = breaths.find((ev) => { const n = T.words[ev.after + 1]; return n !== undefined && n.line === 1; });

  { const st = cut(0);
    add({ id: 'S01', at: st, note: 'ASH speaks (viseme + emphasis), WREN listens (listenerTrack) — dialogue.ts', draw(lt, d, t, blit) {
      const k = MO.camK(lt, d);
      const ashFace = combineFace(blinkTrack({ seed: 5 }), emphAsh);
      ash.set({ legs: 'stand', armL: [20, 12], armR: [-30, 40], mood: 'shock', ...ashFace(t), ...breathAsh(t), talk: visAsh(t).talk ?? 0 });
      const wrenFace = combineFace(expressionTrack([{ t: 0, mood: 'worried' }]), listenWren);
      wren.set({ legs: 'stand', armL: [12, 8], armR: [12, 8], ...wrenFace(t), ...breathWren(t) });
      const camPos = V3(lerp(0.3, 0.1, k), lerp(1.9, 1.75, k), lerp(4.4, 3.9, k));
      shoot(MD.scene, people, camPos, camPos, V3(0, 1.2, -1.5), null, k, { ...LOOKS.field, fov: 38 });
      blit();
    } });
    cue(Wd('bird', 0), 'chirp', { gain: 0.4 }); }

  { const st = cut(1);
    add({ id: 'S02', at: st, note: 'WREN answers (viseme + emphasis), ASH listens — dialogue.ts', draw(lt, d, t, blit) {
      const k = MO.camK(lt, d);
      const wrenFace = combineFace(blinkTrack({ seed: 8 }), emphWren);
      wren.set({ legs: 'stand', armL: [18, 10], armR: [18, 10], mood: 'determined', ...wrenFace(t), ...breathWren(t), talk: visWren(t).talk ?? 0 });
      const ashFace = combineFace(expressionTrack([{ t: 0, mood: 'relieved' }]), listenAsh);
      ash.set({ legs: 'stand', armL: [14, 9], armR: [14, 9], ...ashFace(t), ...breathAsh(t) });
      const camPos = V3(lerp(0.1, 0.25, k), lerp(1.75, 1.65, k), lerp(3.9, 3.5, k));
      shoot(MD.scene, people, camPos, camPos, V3(0.05, 1.18, -1.5), null, k, { ...LOOKS.field, fov: 40 });
      blit();
    } });
    if (preLine1) cue(preLine1.t, 'inhale', { gain: 0.5 }); }

  return { shots: S, cues: CUES };
}
