// EX04 — WEATHER MOOD: a golden, still afternoon; then a squall crosses
// the meadow — trees bend, clouds hurry, rain draws itself across the
// frame, and Finn leans into the gusts a half-beat AFTER they arrive.
//
// THE SYSTEMS THIS TEACHES: core/envanim.ts (Agent 22) — the environment
// as pure functions of t: an EnvClipDef (data) swells wind + rain over a
// base EnvParams via envClipState; the visible systems (treeSway,
// cloudDrift, rain) are re-sampled with the CLIP's wind so the picture
// and the reported state can never disagree. Plus core/env.ts's
// atmosphere (the golden grade the squall plays against) and
// core/secondary.ts (Agent 14): Finn's lean is the gust signal run
// through an analytic spring — secondary motion as a LAGGED RESPONSE to
// the environment, not a loop pasted on top. His ear flick at the
// squall's first blast is the same module's impulse response.
import * as THREE from 'three';
import { ctx, W, H } from './core/lib';
import { L } from './core/timing';
import { camera, type Engine } from './core/engine';
import { cut, createShoot, type Shot, type Cue, type ShotLook } from './core/shots';
import * as WD from './core/world';
import { applyAtmosphere } from './core/env';
import { mergePartials } from './core/clips';
import { instantiate } from './core/characters';
import type { ToonState } from './core/toon';
import { idleBreatheClip, laughClip } from './core/cliplib';
import {
  envClipState, treeSway, cloudDrift, rain, windField,
  type EnvClipDef, type EnvParams,
} from './core/envanim';
import { earFlick, springResponse } from './core/secondary';

export type { Shot, Cue, ShotLook } from './core/shots';
const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const blink = (t: number, off = 0) => (((t + off) % 3.3) < 0.12 ? 1 : 0);

// ── the weather, as data ───────────────────────────────────────────────
// Base: a light golden breeze. The CLIP is the drama: wind holds low
// until ~6 s, swells to full squall by 9, holds, and eases by the end;
// rain follows the wind a beat later. The film is ~14 s, so the clip's
// 16 s span covers it with the ease-off still in progress at the cut.
const PARAMS: EnvParams = { seed: 7, wind: 0.3, gustiness: 0.65 };
const SQUALL: EnvClipDef = {
  id: 'squall-arrives',
  duration: 16,
  tracks: [
    { kind: 'scalar', field: 'wind', keys: [[0, 0.3], [6, 0.3], [8.5, 0.95], [12.5, 0.95], [16, 0.6]] },
    { kind: 'scalar', field: 'rainAmt', keys: [[0, 0], [7, 0], [9.5, 0.8], [13, 0.8], [16, 0.35]] },
  ],
};

export function buildShots(E: Engine): { shots: Shot[]; cues: Cue[] } {
  const S: Shot[] = [], CUES: Cue[] = [], add = (o: Shot) => (S.push(o), o), cue = (t: number, type: string, o: { gain?: number; dur?: number } = {}) => CUES.push({ t: +t.toFixed(3), type, ...o });
  const cam = camera(36);
  const shoot = createShoot(E, cam);
  const FIELD: ShotLook = { bloom: 0.3, aperture: 0.001, maxblur: 0.007 };

  // ── the set: meadow under a golden grade, planted trees, clouds ─────
  const MD = WD.meadow(E, { fenceOn: false, treesOn: false });
  applyAtmosphere(MD.scene, 'golden', { rig: MD.sun, sky: false });
  const TREE_KINDS = ['round', 'pine', 'round'] as const;
  const TREE_X = [-4.5, 3.8, 6.5];
  const trees = TREE_KINDS.map((kind, i) => {
    const tr = WD.tree(kind === 'pine' ? 1.5 : 1.15, kind === 'pine' ? '#3E7A34' : '#4E9A3C', kind);
    tr.position.set(TREE_X[i], 0, i === 1 ? -4 : -2.6);
    MD.scene.add(tr);
    return tr;
  });
  const cloudSprites = WD.clouds(MD.scene, [[-30, 27, -70, 8], [18, 31, -85, 10], [-4, 23, -55, 6]]);
  const cloudBaseX = cloudSprites.map((s) => s.position.x);

  const finn = instantiate('finn_fox', { toon: { envMatch: true } }).toon;
  const pip = instantiate('pip_bird', { toon: { envMatch: true } }).toon;
  [finn, pip].forEach((p) => MD.scene.add(p.group));
  finn.at(-0.8, 0, 0.6); pip.at(1.5, 0, 0);

  // The squall's first blast (the ear-flick anchor): when the clip's
  // wind crosses into its swell, ~1 s into line 1.
  const blastT = L(1) + 1.0;

  // One staging function for the whole film: the weather is continuous
  // across the cuts, so every shot applies the same environment state.
  // finnOver layers a shot-specific Finn performance over his weather
  // response (S03's laugh) without duplicating the environment code.
  const stageWeather = (t: number, finnOver?: Partial<ToonState>) => {
    const env = envClipState(SQUALL, t, PARAMS);
    // Systems re-sampled with the CLIP's wind (envanim's composition
    // rule): what the state reports is what the trees/clouds/rain do.
    const sys: EnvParams = { ...PARAMS, wind: env.wind };
    trees.forEach((tr, i) => {
      const s = treeSway(t, i, { ...sys, kind: TREE_KINDS[i], x: TREE_X[i] });
      tr.rotation.z = s.bend; tr.rotation.x = s.bendZ;
    });
    const cd = cloudDrift(t, { ...sys, layers: [1, 0.55, 0.3] });
    cloudSprites.forEach((sp, i) => { sp.position.x = cloudBaseX[i] + (cd.offsets[i] ?? 0); });

    // Finn's secondary response: the gust envelope, lagged by an
    // analytic spring (freq 1.4 Hz, decay 1.8) into his lean — he is
    // pushed a half-beat after each gust lands. The driver re-derives
    // the clip's wind at every sample time, so the response is as
    // seek-safe as the weather itself.
    const gustDriver = (tt: number) => windField(tt, { ...PARAMS, wind: envClipState(SQUALL, tt, PARAMS).wind }).gust;
    const lag = springResponse(gustDriver, t, { freq: 1.4, decay: 1.8 });
    const flickDeg = earFlick(t, blastT, { intensity: 0.14 }) * (180 / Math.PI);
    finn.set(mergePartials(idleBreatheClip(t), {
      mood: t < blastT ? 'neutral' : 'determined',
      lean: -2 - 7 * lag,
      headTilt: flickDeg,
      blink: blink(t),
    }, finnOver ?? {}));
    // Pip huddles as the rain amount rises: squash + a lean into Finn.
    pip.set(mergePartials(idleBreatheClip(t, { intensity: 0.5 }), {
      mood: env.rainAmt > 0.1 ? 'worried' : 'neutral',
      squash: 0.02 + 0.035 * env.rainAmt,
      lean: 5 * lag,
      blink: blink(t, 0.7),
    }));
    return env;
  };

  const drawRain = (t: number, wind: number, rainAmt: number) => {
    if (rainAmt <= 0.02) return;
    const rf = rain(t, { seed: 7, wind, intensity: rainAmt, drops: 90 });
    ctx.save();
    ctx.strokeStyle = '#B9D4F2'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (let i = 0; i < rf.active; i++) {
      const dr = rf.drops[i];
      const x = dr.x * W, y = dr.y * H, len = dr.len * H;
      ctx.globalAlpha = dr.alpha * 0.55;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + rf.slant * len, y + len); ctx.stroke();
    }
    ctx.restore();
  };

  // ── 1 · golden and still ─────────────────────────────────────────────
  { const st = cut(0);
    add({ id: 'S01', at: st, note: 'the golden calm: base wind only, trees barely stirring, no rain', draw(lt, d, t, blit) {
      const env = stageWeather(t);
      shoot(MD.scene, [finn, pip], V3(0.2, 1.9, 9.2), V3(0.3, 1.85, 8.6), V3(0.2, 1.25, 0.2), null, Math.min(1, lt / Math.max(d, 0.01)), FIELD);
      blit(); drawRain(t, env.wind, env.rainAmt);
    } }); }

  // ── 2 · the squall arrives ───────────────────────────────────────────
  { const st = cut(1);
    add({ id: 'S02', at: st, note: 'wind swells on the clip curve: trees bend, clouds hurry, rain starts; Finn leans in a half-beat behind the gusts, ear flicks at the first blast', draw(lt, d, t, blit) {
      const env = stageWeather(t);
      shoot(MD.scene, [finn, pip], V3(0.1, 1.6, 7.4), V3(0.2, 1.55, 6.8), V3(0.2, 1.1, 0.3), null, Math.min(1, lt / Math.max(d, 0.01)), FIELD);
      blit(); drawRain(t, env.wind, env.rainAmt);
    } });
    cue(L(1) + 0.4, 'whoosh', { gain: 0.7 }); }

  // ── 3 · Finn laughs in the rain ──────────────────────────────────────
  { const st = cut(2);
    add({ id: 'S03', at: st, note: 'the laugh: full squall outside, Finn delighted — the weather clip keeps playing under the new shot', draw(lt, d, t, blit) {
      const env = stageWeather(t, mergePartials(laughClip(lt - 0.15), { mood: 'laugh' }));
      shoot(MD.scene, [finn, pip], V3(0, 1.75, 6.6), V3(0.1, 1.7, 6.2), V3(0.1, 1.3, 0.3), null, Math.min(1, lt / Math.max(d, 0.01)), FIELD);
      blit(); drawRain(t, env.wind, env.rainAmt);
    } });
    cue(st + 0.2, 'pop', { gain: 0.5 }); }

  return { shots: S, cues: CUES };
}
