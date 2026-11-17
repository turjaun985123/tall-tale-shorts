// tests/07 — Agent 07 seam (b) SECONDARY CHANNELS: present-case proofs.
// Run: cd tests/07 && NODE_PATH="$PWD/nm" bun secondary.test.mjs
//
// The absent case (no appendage fields → byte-identical painting) is the
// painter-identity battery. Here: the spike painters landed in toon.ts,
// Agent 14's per-segment channels drive them, and characters.ts derives
// the look fields from rig appendages so the registry path works.
import { drawToon } from '../../template/src/core/toon.ts';
import { tailChain } from '../../template/src/core/secondary.ts';
import { instantiate, appendageLook, FINN_DEF, BIRD_DEF } from '../../template/src/core/characters.ts';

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
function recordingCtx() {
  const calls = [];
  const store = { fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, globalAlpha: 1, lineCap: 'butt', lineJoin: 'miter', font: '10px sans', textAlign: 'start', textBaseline: 'alphabetic' };
  return new Proxy(store, {
    get(t, prop) {
      if (prop === '__calls') return calls;
      if (prop in t) return t[prop];
      return (...a) => { calls.push([String(prop), ...a]); };
    },
    set(t, prop, v) { calls.push(['@' + String(prop), v]); t[prop] = v; return true; },
  });
}
function draw(look, st) {
  pathInstances.length = 0;
  const g = recordingCtx();
  drawToon(g, look, st);
  return g.__calls;
}
/** stroke segments (moveTo→lineTo) with the lineWidth in effect, in order */
function segments(calls) {
  const segs = [];
  let lw = 1, style = '';
  for (let i = 0; i < calls.length; i++) {
    const c = calls[i];
    if (c[0] === '@lineWidth') lw = c[1];
    if (c[0] === '@strokeStyle') style = c[1];
    if (c[0] === 'moveTo' && calls[i + 1]?.[0] === 'lineTo') segs.push({ from: [c[1], c[2]], to: [calls[i + 1][1], calls[i + 1][2]], lw, style });
  }
  return segs;
}
const stream = (look, st) => JSON.stringify(draw(look, st), (k, v) => (typeof v === 'number' ? Math.round(v * 1e9) / 1e9 : v));

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL:', m); } };
const near = (a, b, tol, m) => ok(Math.abs(a - b) <= tol, `${m} (got ${a}, want ${b} ±${tol})`);
const nearPt = (p, q, tol, m) => { near(p[0], q[0], tol, `${m} x`); near(p[1], q[1], tol, `${m} y`); };

const FINN = { body: '#DE7A35', head: '#FBF3E4', ears: 'fox', tail: true };

// ---- tail: scalar fallback is the spike's arithmetic, exactly ----
{
  const segs = segments(draw(FINN, { tailA: 0 }));
  const tail = segs.slice(0, 3); // ink pass of the chain (drawn first)
  const root = [256 + 24, 574 - 4];
  const angs = [0.85, 1.09, 1.33], lens = [54, 50, 44];
  let p = root;
  nearPt(tail[0].from, root, 1e-9, 'tail root at (bx+24, hipY−4)');
  for (let k = 0; k < 3; k++) {
    const q = [p[0] + Math.sin(angs[k]) * lens[k], p[1] + Math.cos(angs[k]) * lens[k]];
    nearPt(tail[k].to, q, 1e-9, `tail seg ${k} tip (spike family)`);
    eq(tail[k].lw, [43, 37, 29][k], `tail seg ${k} ink width`);
    p = q;
  }
  function eq(a, b, m) { ok(a === b, `${m} (got ${a}, want ${b})`); }
  const segs2 = segments(draw(FINN, { tailA: 0.3 }));
  ok(JSON.stringify(segs2.slice(0, 3)) !== JSON.stringify(tail), 'tailA moves the tail');
}
// ---- tail: tailSegs with spike-equivalent angles == the fallback stream ----
{
  ok(stream(FINN, { tailSegs: [0.85, 1.09, 1.33] }) === stream(FINN, { tailA: 0 }),
    'tailSegs [0.85, 1.09, 1.33] renders byte-identically to the tailA=0 fallback');
  ok(stream(FINN, { tailSegs: [0.85, 1.09, 1.33], tailA: 0.4 }) === stream(FINN, { tailSegs: [0.85, 1.09, 1.33] }),
    'tailSegs wins over tailA when both are set');
}
// ---- tail: a real 4-segment tailChain drives 4 segments, tip accumulates ----
{
  const angles = tailChain({}, 4, { def: { id: 'tail', kind: 'tail', attach: 'hip', segments: 4, segLen: 50, stiffness: 166.9, damping: 6 } }, 1.25);
  const segs = segments(draw(FINN, { tailSegs: angles })).slice(0, 4);
  const lens = [54, 50, 44, 38];
  let p = [280, 570];
  for (let k = 0; k < 4; k++) {
    p = [p[0] + Math.sin(angles[k]) * lens[k], p[1] + Math.cos(angles[k]) * lens[k]];
    nearPt(segs[k].to, p, 1e-9, `tailChain seg ${k} tip`);
  }
  const segsL = segments(draw({ ...FINN, tailLens: [30, 30, 30] }, { tailSegs: [0.5, 0.5, 0.5] })).slice(0, 3);
  nearPt(segsL[2].to, [280 + Math.sin(0.5) * 90, 570 + Math.cos(0.5) * 90], 1e-9, 'tailLens override drives segment lengths');
}
// ---- ears: scalar + per-ear channels ----
{
  const rotPairs = (st) => {
    const calls = draw(FINN, st);
    const out = [];
    for (let i = 0; i < calls.length; i++) if (calls[i][0] === 'translate' && calls[i + 1]?.[0] === 'rotate') out.push(calls[i + 1][1]);
    return out;
  };
  const base = rotPairs({}); // [lean 0? no — flip/lean use translate+rotate too] — take the LAST TWO (ears draw last in head part, before bun/head)
  const earRots = (st) => rotPairs(st).slice(-2);
  const [l0, r0] = earRots({});
  near(l0, -0.16, 1e-9, 'left ear rest rotate = −0.16');
  near(r0, 0.16, 1e-9, 'right ear rest rotate = +0.16');
  const [l1, r1] = earRots({ earA: 0.3 });
  near(l1, -0.16 + 0.3, 1e-9, 'earA tilts left ear'); near(r1, 0.16 + 0.3, 1e-9, 'earA tilts right ear');
  const [l2, r2] = earRots({ earA: 0.3, earAL: -0.2 });
  near(l2, -0.16 - 0.2, 1e-9, 'earAL wins for the left ear'); near(r2, 0.16 + 0.3, 1e-9, 'earAR absent → right ear keeps earA');
  ok(stream({ body: '#DE7A35', head: '#FBF3E4' }, {}) !== stream(FINN, {}), 'ears change the painting when the look declares them');
}
// ---- wing (v7 P3 wing channel: the single-ellipse painter is replaced by
// the segment chain — full proofs in tests/14/wing.test.mjs; here the
// seam-level checks that the channel reaches this painter) ----
{
  const panels = (look, st) => draw(look, st).filter((c) => c[0] === 'ellipse').map((c) => [c[3], c[4]]);
  const PIP = { body: '#7FB6D9', head: '#FDF6E3', kid: true, wing: true };
  const p = panels(PIP, {});
  ok(p.some(([rx, ry]) => rx === 36 && ry === 23) && p.some(([rx, ry]) => rx === 30 && ry === 17),
    'wing paints BIRD_RIG\u2019s declared 2 segments as panels [36,23] + [30,17]');
  ok(p.some(([rx]) => Math.abs(rx - (58 * 0.88 / 2 + 7)) < 1e-9), 'far wing panel present (shade, behind the body)');
  ok(JSON.stringify(draw(PIP, { wingA: 0 })) !== JSON.stringify(draw(PIP, { wingA: 0.8 })), 'wingA rotates the fallback wing');
  ok(!panels({ body: '#7FB6D9', head: '#FDF6E3', kid: true }, {}).some(([rx, ry]) => rx === 36 && ry === 23),
    'no wing panels without the look field');
}
// ---- hair: strands follow hairSegs directions ----
{
  const WREN = { body: '#5B7FB4', head: '#F3E9E2', hair: true };
  const strandTips = (st) => {
    const calls = draw(WREN, st);
    const tips = [];
    let lw = 1;
    for (let i = 0; i < calls.length; i++) {
      const c = calls[i];
      if (c[0] === '@lineWidth') lw = c[1];
      if (c[0] === 'moveTo' && calls[i + 1]?.[0] === 'quadraticCurveTo' && lw === 11) {
        const q = calls[i + 1];
        tips.push({ root: [c[1], c[2]], tip: [q[3], q[4]] });
      }
    }
    return tips;
  };
  const rest = strandTips({});
  ok(rest.length === 6, `hair draws 6 strands at rest (got ${rest.length})`);
  const angs = [0.1, -0.2, 0.3, 0, -0.4, 0.2];
  const swayed = strandTips({ hairSegs: angs });
  ok(swayed.length === 6, 'hairSegs drives the same 6 strands');
  for (let k = 0; k < 6; k++) {
    const d = [swayed[k].tip[0] - swayed[k].root[0], swayed[k].tip[1] - swayed[k].root[1]];
    near(Math.atan2(d[0], d[1]), angs[k], 1e-9, `strand ${k} tip direction == hairSegs[${k}]`);
    near(Math.hypot(d[0], d[1]), 74, 1e-9, `strand ${k} length 74`);
  }
}
// ---- scarf streamer ----
{
  const SCARF = { body: '#5B7FB4', head: '#F3E9E2', neck: 'scarf', scarf: true };
  const angs = [0.15, 0.5, 0.9, 1.2];
  const segs = segments(draw(SCARF, { scarfSegs: angs })).slice(0, 4);
  let p = [256 + 26, 330 + 34];
  nearPt(segs[0].from, p, 1e-9, 'scarf root at the neck');
  for (let k = 0; k < 4; k++) {
    p = [p[0] + Math.sin(angs[k]) * 30, p[1] + Math.cos(angs[k]) * 30];
    nearPt(segs[k].to, p, 1e-9, `scarf seg ${k} tip`);
  }
}
// ---- characters.ts: the rig → look bridge ----
{
  const stub = () => ({ make: (look, opts) => ({ look, opts }) });
  const finn = instantiate('finn_fox', { makeToon: stub().make });
  ok(finn.look.ears === 'fox', 'instantiate(finn_fox) derives ears: fox');
  ok(finn.look.tail === true, 'instantiate(finn_fox) derives tail');
  ok(finn.look.tailCol === '#DE7A35', 'tail colour from the appendage palette');
  ok(JSON.stringify(finn.look.tailLens) === '[54,50,44]', 'finn tailLens = the spike pattern at segLen 50');
  const pip = instantiate('pip_bird', { makeToon: stub().make });
  ok(pip.look.wing === true && pip.look.tail === undefined, 'instantiate(pip_bird) derives wing only');
  const adult = instantiate('adult', { makeToon: stub().make });
  ok(adult.look.ears === undefined && adult.look.tail === undefined && adult.look.wing === undefined, 'adult derives no appendages');
  const custom = appendageLook({ ...FINN_DEF, id: 'finn_no_tail', look: { body: '#DE7A35', head: '#FBF3E4', tail: false } });
  ok(custom.tail === true, 'appendageLook alone always derives (precedence is instantiate\u2019s spread order)');
  const merged = { ...appendageLook(FINN_DEF), ...{ tail: false } };
  ok(merged.tail === false, 'an authored tail:false wins over the derivation (instantiate spread order)');
  ok(BIRD_DEF.rig.appendages.length === 1, 'bird rig carries exactly the wing');
}

console.log(`secondary.test.mjs: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
