// tests/face-table/face-fixtures.mjs — SCOPED FACE-FIXTURE TOOL (v7 P3 Seat 1).
//
// Generates the FACE_TABLE proof-matrix fixtures FROM the painter field audit
// (finding p3-01): every state/look field drawHeadPart / drawFace / eye /
// drawHat reads in template/src/core/toon.ts, crossed over the value axes
// below — including THRESHOLD-STRADDLING samples (blink 0.6 lid line, talk
// 0.05 mouth gate, squash clamp bounds, sweat alpha saturation), not just
// 0/.5/1. The hand-written 19×3×2×3 matrix (b2-13 G2) is superseded by this
// generator: add a field to FIELD_SPECS / an axis here and the matrix grows.
//
// A fixture is DATA: { id, look, state, streamHash } where streamHash is the
// sha256 of the painter's full recorded 2D op stream (the house pixel proxy:
// tests/07/painter-identity — identical op stream ⇒ identical figure). The
// pinned set lives in fixtures.json next to this file. That file is the
// branch-ready artifact: a post-flip Rust painter proves itself by rendering
// the same {look, state} cells and matching the recorded relations
// (per-cell identity at defaults + the distinguishing pairs in the test
// suite); the TS op-stream hashes are the TS half of that proof.
//
// Usage:
//   bun tests/face-table/face-fixtures.mjs --dump    regenerate fixtures.json
//   bun tests/face-table/face-fixtures.mjs --check   compare painter vs fixtures.json (exit 1 on drift)
//   bun tests/face-table/face-fixtures.mjs --table   print the human matrix axes
// Library use (from face-table.test.mjs):
//   import { buildFixtures, streamOf, hashOf, keyProbe } from './face-fixtures.mjs'
//
// Run with: NODE_PATH="$PWD/tests/07/nm" bun tests/face-table/face-fixtures.mjs --dump
// (three resolves from the vendored tests/07/nm, the house pattern.)

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// ── headless canvas plumbing (house recording-ctx pattern, tests/07) ──────
const pathInstances = [];
globalThis.Path2D = class {
  constructor() { this.ops = []; pathInstances.push(this); }
  moveTo(...a) { this.ops.push(['moveTo', ...a]); }
  lineTo(...a) { this.ops.push(['lineTo', ...a]); }
  quadraticCurveTo(...a) { this.ops.push(['quadraticCurveTo', ...a]); }
  bezierCurveTo(...a) { this.ops.push(['bezierCurveTo', ...a]); }
  ellipse(...a) { this.ops.push(['ellipse', ...a]); }
  arc(...a) { this.ops.push(['arc', ...a]); }
  rect(...a) { this.ops.push(['rect', ...a]); }
  roundRect(...a) { this.ops.push(['roundRect', ...a]); }
  closePath() { this.ops.push(['closePath']); }
};
export function recordingCtx(calls = []) {
  const store = { fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, globalAlpha: 1, lineCap: 'butt', lineJoin: 'miter', font: '10px sans', textAlign: 'start', textBaseline: 'alphabetic' };
  return new Proxy(store, {
    get(t, prop) {
      if (prop === '__calls') return calls;
      if (prop in t) return t[prop];
      if (prop === 'createRadialGradient') return (...a) => { calls.push(['createRadialGradient', ...a]); return { addColorStop: (...b) => calls.push(['addColorStop', ...b]) }; };
      if (prop === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
      return (...a) => { calls.push([String(prop), ...a]); };
    },
    set(t, prop, v) { calls.push(['@' + String(prop), v]); t[prop] = v; return true; },
  });
}
// document stub so the Toon class (repaint-key probes) can construct headlessly.
globalThis.document = {
  createElement: () => {
    const calls = [];
    const canvas = { width: 0, height: 0, __calls: calls, getContext: () => recordingCtx(calls) };
    return canvas;
  },
};

const { drawToon, Toon, MOODS, HATS } = await import('../../template/src/core/toon.ts');

// ── op-stream capture + hash ───────────────────────────────────────────────
const normNum = (v) => (typeof v === 'number' ? Math.round(v * 1e9) / 1e9 : v);
export function streamOf(look, state) {
  pathInstances.length = 0;
  const calls = [];
  const g = recordingCtx(calls);
  drawToon(g, look, state);
  const paths = pathInstances.map((p) => p.ops);
  return JSON.stringify({ calls, paths }, (k, v) => normNum(v));
}
export const hashOf = (look, state) => createHash('sha256').update(streamOf(look, state)).digest('hex');

/**
 * Repaint-key probe against the REAL Toon#set (headless stub document):
 * paints stateA, clears the op log, paints stateB, and reports whether the
 * second set() repainted (ops > 0) plus both computed keys. This is the
 * state-key half of the audit — it exercises toon.ts:1144's actual key
 * function, not a copy of it.
 */
export function keyProbe(look, stateA, stateB) {
  const toon = new Toon(look, { height: 1.75, res: 1 });
  const calls = toon.g.__calls;
  toon.set(stateA); const keyA = toon.key;
  calls.length = 0;
  toon.set(stateB); const keyB = toon.key;
  return { repainted: calls.length > 0, ops: calls.length, keyA, keyB, keyDiffers: keyA !== keyB };
}

// ── the audit-derived axes ─────────────────────────────────────────────────
// Every axis below names the painter site it covers (toon.ts line numbers at
// audit time, v6.0+P0+P1a+P2 tree). Threshold-straddling values are marked †.
export const AXES = {
  // eye():885 `bl > 0.6` closed-lid line; below it the pupil squeezes (1 − bl·0.6)
  blink: [0, 0.3, 0.599, 0.6, 0.601, 1],                                    // † 0.599/0.6/0.601 straddle 0.6
  // drawFace:936 `t > 0.05` open-mouth gate; openMouth tongue at h > 12 ⇔ t > 1/3
  talk: [0, 0.049, 0.05, 0.051, 0.5, 1],                                    // † 0.049/0.05/0.051 straddle 0.05
  headTurn: [-1, -0.5, 0, 0.5, 1],                                          // drawHeadPart fx = hx + turn·30; spacing 1 − 0.18·|turn|
  gaze: [[0, 0], [0.99, 0.5], [1, 1], [-1, -1], [0, -0.99]],                // † 0.99 vs 1: pupil gain is linear, saturation lives in producers' clamps
  browLift: [0, -8, 0.5, 14],                                               // drawFace:917, stage units, continuous († 0.5 = sub-unit step)
  browTilt: [0, -10, 0.5, 10],                                              // drawFace:917, mirrored per side
  camPitch: [-1, -0.5, 0, 0.5, 1],                                          // rp ·(1 + 0.04·cp) :754; ey + cp·8 :902
  squash: [0, -0.449, -0.451, 0.649, 0.651],                                // † mechanics squashScale clamps scaleY to [0.55, 1.65] ⇔ squash ∈ [−0.45, +0.65]
  headTilt: [-9, 0, 9],                                                     // drawHeadPart:756 rotate about neck pivot
  sweat: [undefined, 0, 0.5, 0.99, 1, 1.5],                                 // † drawFace:956 alpha = min(1, k): 1 vs 1.5 saturate identical
  tears: [undefined, false, true, 1, 0],                                    // drawFace:957 truthiness only
};

const id = (parts) => parts.join('|');
const cell = (group, look, state) => ({ id: id([group, JSON.stringify(look), JSON.stringify(state)]), group, look, state });

export function buildFixtures() {
  const out = [];
  const M = MOODS;
  // S1 · mood × blink × talk (the G2 core, audit-extended with straddles)
  for (const mood of M) for (const blink of AXES.blink) for (const talk of AXES.talk)
    out.push(cell('S1-mood-blink-talk', {}, { mood, blink, talk }));
  // S2 · mood × headTurn × gaze
  for (const mood of M) for (const headTurn of AXES.headTurn) for (const look of AXES.gaze)
    out.push(cell('S2-mood-turn-gaze', {}, { mood, headTurn, look }));
  // S3 · mood × brow offsets (post-table layers Seat 11 must preserve)
  for (const mood of M) for (const browLift of AXES.browLift) for (const browTilt of AXES.browTilt)
    out.push(cell('S3-mood-brow', {}, { mood, browLift, browTilt }));
  // S4 · mood × camPitch × squash (clamp straddles)
  for (const mood of M) for (const camPitch of AXES.camPitch) for (const squash of AXES.squash)
    out.push(cell('S4-mood-pitch-squash', {}, { mood, camPitch, squash }));
  // S5 · mood × headTilt
  for (const mood of M) for (const headTilt of AXES.headTilt)
    out.push(cell('S5-mood-tilt', {}, { mood, headTilt }));
  // S6 · look-side extras × interaction moods (blush is mood-OR-extra; mustacheCol is extra-gated)
  const EXTRA_SETS = [[], ['glasses'], ['monocle'], ['blush'], ['freckles'], ['mustache'], ['pencil'],
    ['mustache', 'glasses', 'freckles', 'blush', 'pencil', 'monocle']];
  for (const extra of EXTRA_SETS) for (const mood of ['neutral', 'sad', 'worried', 'laugh', 'embarrassed', 'proud', 'shock'])
    out.push(cell('S6-extras', { extra }, { mood }));
  out.push(cell('S6-extras', { extra: ['mustache'], mustacheCol: '#123456' }, { mood: 'neutral' }));
  out.push(cell('S6-extras', { extra: ['mustache'] }, { mood: 'neutral' })); // mustacheCol default pair
  // S7 · hats × mood + hat colour channels (hatCol / band / hairCol-on-bow)
  for (const hat of HATS) for (const mood of ['neutral', 'happy'])
    out.push(cell('S7-hats', { hat }, { mood }));
  for (const hat of ['cap', 'bowler', 'flower']) out.push(cell('S7-hats', { hat, hatCol: '#2244AA' }, { mood: 'neutral' }));
  for (const hat of ['bowler', 'boater', 'tophat', 'beanie']) out.push(cell('S7-hats', { hat, band: '#00AA55' }, { mood: 'neutral' }));
  out.push(cell('S7-hats', { hat: 'bow', hairCol: '#101010' }, { mood: 'neutral' }));
  // S8 · head colour (disc fill + shade + lid fill in eye():891)
  for (const head of ['#F7F7FA', '#8A5A3B']) for (const mood of ['neutral', 'tired'])
    out.push(cell('S8-headcol', { head }, { mood }));
  // S9 · fox ears × ear channels (earAL/earAR win per side over earA, :773)
  for (const st of [{}, { earA: 0.3 }, { earA: -0.3 }, { earA: 0.3, earAL: -0.2 }, { earA: 0.3, earAR: 0.25 }, { earAL: -0.2, earAR: 0.25 }])
    out.push(cell('S9-ears', { ears: 'fox', body: '#DE7A35' }, { mood: 'neutral', ...st }));
  // S10 · hair × hairSegs (absent = 6 rest strands; array length sets strand count)
  for (const st of [{}, { hairSegs: [0, 0, 0, 0, 0, 0] }, { hairSegs: [0.3, -0.3, 0.15, 0, 0, -0.15] }, { hairSegs: [0.2, 0, -0.2] }])
    out.push(cell('S10-hair', { hair: true }, { mood: 'neutral', ...st }));
  out.push(cell('S10-hair', { hair: true, hairCol: '#101010' }, { mood: 'neutral' }));
  // S11 · sweat / tears × forcing moods (worried forces sweat, sad forces tears)
  for (const mood of ['neutral', 'worried', 'sad', 'happy']) for (const sweat of AXES.sweat)
    out.push(cell('S11-sweat', {}, sweat === undefined ? { mood } : { mood, sweat }));
  for (const mood of ['neutral', 'sad']) for (const tears of AXES.tears)
    out.push(cell('S11-tears', {}, tears === undefined ? { mood } : { mood, tears }));
  // S12 · head placement: flip × bob × lean (whole-head transform inputs)
  for (const mood of ['neutral', 'happy']) for (const flip of [false, true]) for (const bob of [0, 14]) for (const lean of [0, 9])
    out.push(cell('S12-placement', {}, { mood, flip, bob, lean }));
  // S13 · kid (head position via kidDrop in the by chain)
  for (const mood of ['neutral', 'sad']) for (const legs of ['stand', 'sit'])
    out.push(cell('S13-kid', { kid: true }, { mood, legs }));
  return out;
}

// ── CLI ────────────────────────────────────────────────────────────────────
const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURES_PATH = `${HERE}/fixtures.json`;
function dump() {
  const cells = buildFixtures().map((c) => ({ ...c, streamHash: hashOf(c.look, c.state) }));
  const groups = {};
  for (const c of cells) groups[c.group] = (groups[c.group] || 0) + 1;
  writeFileSync(FIXTURES_PATH, JSON.stringify({ version: 1, generator: 'face-fixtures.mjs (v7 P3 Seat 1)', groups, cells }, null, 1));
  console.log(`fixtures.json: ${cells.length} cells`, groups);
}
function check() {
  const pinned = JSON.parse(readFileSync(FIXTURES_PATH, 'utf8'));
  let bad = 0;
  const now = buildFixtures();
  if (now.length !== pinned.cells.length) { console.log(`CELL COUNT DRIFT: pinned ${pinned.cells.length}, generator ${now.length}`); bad++; }
  const byId = new Map(pinned.cells.map((c) => [c.id, c.streamHash]));
  for (const c of now) {
    const h = hashOf(c.look, c.state);
    if (byId.get(c.id) !== h) { bad++; if (bad <= 5) console.log('DRIFT', c.id); }
  }
  console.log(`face-fixtures --check: ${now.length} cells, ${bad} drift`);
  process.exit(bad ? 1 : 0);
}
if (process.argv[1] && process.argv[1].endsWith('face-fixtures.mjs')) {
  if (process.argv.includes('--dump')) dump();
  else if (process.argv.includes('--check')) check();
  else if (process.argv.includes('--table')) {
    for (const [k, v] of Object.entries(AXES)) console.log(k, '=', JSON.stringify(v));
    const cells = buildFixtures(); const groups = {};
    for (const c of cells) groups[c.group] = (groups[c.group] || 0) + 1;
    console.log('total cells', cells.length, groups);
  } else console.log('usage: --dump | --check | --table');
}
