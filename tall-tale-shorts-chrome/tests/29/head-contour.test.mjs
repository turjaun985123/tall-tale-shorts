// tests/29 — v7 P3 Seat 2: HEAD CONTOUR + INK RING as one change
// (ROADMAP §4.8; charter register R1 joint deviation budget + R6 width table).
// Run: cd tests/29 && NODE_PATH="$PWD/../../tests/07/nm" bun head-contour.test.mjs
//
// Proofs:
//  (1) the R1 metric: identity contour deviates 0; the worst corner of the
//      lead envelope (every parameter at a limit, both egg signs, seeds
//      0..49, n = 3,200) and a random interior census (n = 2,000) stay
//      inside HEAD_DEVIATION_BUDGET — measured, not argued from clamps.
//  (2) validation: per-parameter clamps + budget + def-level integration.
//  (3) identity: lookSignature signs the resolved contour/outline.
//  (4) crowd rationing: 7-shape cycle, tighter sub-envelope, D <= 0.08.
//  (5) painter structure: absent = ellipse op + legacy strokes (the op-stream
//      A/B against the pre-change tree lives in finding p3-02; here the
//      structural invariants), present = 72-point contour path + thick-thin
//      ring on head AND body contour entries, limb strokes capped (R6).
//  (6) hats/bun anchor to the contour crown; anchor solver envelopes the
//      real contour at the lying lean.
import {
  drawToon, resolveHeadContour, headContourDeviation, headContourPoints,
  validateHeadContour, validateOutlineWidths, resolveOutlineWidths,
  HEAD_CONTOUR_ENVELOPE, HEAD_DEVIATION_BUDGET, CROWD_CONTOUR_ENVELOPE,
  CROWD_HEAD_CONTOURS, OUTLINE_WIDTHS, LIMB_WIDTH_ABS_CAP, limbWidthCap,
  RING_K, HATS,
} from '../../template/src/core/toon.ts';
import { lookSignature, registerCast, CAST } from '../../template/src/core/cast.ts';
import { validateCharacterDef } from '../../template/src/core/characters.ts';
import { crowdLook, crowdContour } from '../../template/src/core/looks.ts';
import { DEFAULT_RIG_GEOMETRY as GEO, DEFAULT_RIG } from '../../template/src/core/rig.ts';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('  FAIL:', msg); } };
const section = (s) => console.log(`\n== ${s}`);

// ---------- recording context (house pattern, tests/07) ----------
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
  const g = new Proxy(store, {
    get(t, prop) { if (prop === '__calls') return calls; if (prop in t) return t[prop]; return (...a) => { calls.push([String(prop), ...a]); }; },
    set(t, prop, v) { calls.push(['@' + String(prop), v]); t[prop] = v; return true; },
  });
  return g;
}
function draw(look, st = {}) {
  pathInstances.length = 0;
  const g = recordingCtx();
  drawToon(g, look, st);
  return { calls: g.__calls, paths: pathInstances.map((p) => p.ops) };
}

// ---------- (1) deviation metric + corner census ----------
section('R1 deviation metric + corner census');
const identity = resolveHeadContour({ seed: 0 });
ok(Math.abs(headContourDeviation(identity)) < 1e-9, `identity contour D = ${headContourDeviation(identity)} (must be 0)`);
const E = HEAD_CONTOUR_ENVELOPE;
let cornerMax = 0, cornerN = 0, cornerWorst = null;
const axes = ['nTop', 'nBot', 'egg', 'asym', 'rot', 'hw'].map((k) => [k, E[k]]);
(function rec(i, acc) {
  if (i === axes.length) {
    for (let seed = 0; seed < 50; seed++) {
      const c = { ...acc, seed, noise: E.noise[1] };
      const d = headContourDeviation(resolveHeadContour(c));
      cornerN++; if (d > cornerMax) { cornerMax = d; cornerWorst = c; }
    }
    return;
  }
  for (const v of axes[i][1]) { acc[axes[i][0]] = v; rec(i + 1, acc); }
})(0, {});
console.log(`  corner census: n=${cornerN}, max D=${cornerMax.toFixed(4)} at ${JSON.stringify(cornerWorst)} (budget ${HEAD_DEVIATION_BUDGET})`);
ok(cornerMax <= HEAD_DEVIATION_BUDGET, `worst corner D ${cornerMax.toFixed(4)} exceeds budget ${HEAD_DEVIATION_BUDGET}`);
const rndT = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
let intMax = 0;
for (let i = 0; i < 2000; i++) {
  const span = (k, j) => E[k][0] + rndT(i * 7 + j) * (E[k][1] - E[k][0]);
  const c = resolveHeadContour({ seed: i % 211, nTop: span('nTop', 1), nBot: span('nBot', 2), egg: span('egg', 3), asym: span('asym', 4), rot: span('rot', 5), noise: span('noise', 6), hw: span('hw', 7) });
  intMax = Math.max(intMax, headContourDeviation(c));
}
console.log(`  interior census: n=2000, max D=${intMax.toFixed(4)}`);
ok(intMax <= HEAD_DEVIATION_BUDGET, `interior max D ${intMax.toFixed(4)} exceeds budget`);
// the evidence worst corners (both egg signs) are valid + inside budget
const WCp = { seed: 92, nTop: 1.8, nBot: 2.3, egg: 0.10, asym: 0.06, rot: 4, noise: 0.008, hw: 1.00 };
const WCm = { seed: 28, nTop: 2.2, nBot: 1.8, egg: -0.10, asym: 0.06, rot: -4, noise: 0.008, hw: 1.00 };
console.log(`  worst-corner +: D=${headContourDeviation(resolveHeadContour(WCp)).toFixed(4)}; worst-corner -: D=${headContourDeviation(resolveHeadContour(WCm)).toFixed(4)}`);
ok(validateHeadContour(WCp).length === 0 && validateHeadContour(WCm).length === 0, 'worst corners must validate');

// ---------- (2) validation ----------
section('validation');
for (const [k, v] of [['nTop', 1.5], ['nTop', 2.5], ['nBot', 1.5], ['nBot', 2.6], ['egg', 0.2], ['egg', -0.2], ['asym', 0.1], ['rot', 6], ['noise', 0.02], ['hw', 0.85], ['hw', 1.05]]) {
  ok(validateHeadContour({ seed: 1, [k]: v }).length > 0, `${k}=${v} must be rejected`);
}
ok(validateHeadContour({ seed: -1 }).length > 0, 'negative seed rejected');
ok(validateHeadContour({ seed: 1.5 }).length > 0, 'non-integer seed rejected');
ok(validateHeadContour({ seed: 1, bogus: 2 }).length > 0, 'unknown contour field rejected');
ok(validateHeadContour({ seed: 3 }).length === 0, 'seed-only contour valid (defaults)');
ok(validateHeadContour(null).length > 0 && validateHeadContour(42).length > 0, 'non-object contour rejected');
const defBase = { id: 'contour_test', name: 'Contour Test', look: {}, capabilities: [], since: '6.0' };
ok(validateCharacterDef({ ...defBase, look: { headContour: { seed: 7, nTop: 1.9 } } }).length === 0, 'def with valid contour validates');
const badDef = validateCharacterDef({ ...defBase, look: { headContour: { seed: 7, egg: 0.5 } } });
ok(badDef.some((s) => s.includes('headContour')), `def with out-of-envelope contour rejected naming headContour (got: ${badDef.join('; ')})`);
const badOutline = validateCharacterDef({ ...defBase, look: { outline: { limb: { leg: 40 } } } });
ok(badOutline.some((s) => s.includes('limb.leg') && s.includes('cap')), `def with over-cap limb rejected naming the cap (got: ${badOutline.join('; ')})`);
ok(validateOutlineWidths({ limb: { arm: 15 } }).length === 0, 'arm width 15 under cap 15.68 validates');
ok(validateOutlineWidths({ head: 0 }).length > 0, 'zero head width rejected');

// ---------- (3) identity ----------
section('lookSignature');
const sigPlain = lookSignature({});
ok(lookSignature({ headContour: { seed: 3 } }) !== sigPlain, 'contoured look signs differently from plain');
ok(lookSignature({ headContour: { seed: 3 } }) === lookSignature({ headContour: { seed: 3, egg: 0, nTop: 2 } }), '{seed:3} == {seed:3, egg:0, nTop:2} (resolved canonical)');
ok(lookSignature({ headContour: { seed: 3 } }) !== lookSignature({ headContour: { seed: 4 } }), 'different seed = different identity');
ok(lookSignature({ headContour: { seed: 3 } }) !== lookSignature({ headContour: { seed: 3, egg: 0.05 } }), 'different params = different identity');
ok(lookSignature({ outline: { head: 10, body: 9, limb: { leg: 15, arm: 14 }, appendage: 7 } }) === sigPlain, 'explicit all-default outline == absent outline');
ok(lookSignature({ outline: { head: 12 } }) !== sigPlain, 'non-default outline is identity');
CAST.delete('sig_test');
registerCast('sig_test', { headContour: { seed: 1 } });
const errs = [];
const origErr = console.error; console.error = (...a) => errs.push(a.join(' '));
registerCast('sig_test', { headContour: { seed: 2 } });
console.error = origErr;
ok(errs.some((e) => e.includes('contour')), `registerCast continuity names the contour field (got: ${errs.join(' | ')})`);

// ---------- (4) crowd rationing ----------
section('crowd cycle');
ok(CROWD_HEAD_CONTOURS.length === 7, 'cycle length is 7');
let crowdMaxD = 0;
for (const c of CROWD_HEAD_CONTOURS) {
  const d = headContourDeviation(c); crowdMaxD = Math.max(crowdMaxD, d);
  ok(d <= 0.08, `crowd shape seed ${c.seed} D=${d.toFixed(4)} <= 0.08`);
  ok(validateHeadContour(c).length === 0, `crowd shape seed ${c.seed} validates under the lead envelope`);
  for (const k of Object.keys(CROWD_CONTOUR_ENVELOPE)) {
    ok(c[k] >= CROWD_CONTOUR_ENVELOPE[k][0] - 1e-12 && c[k] <= CROWD_CONTOUR_ENVELOPE[k][1] + 1e-12, `crowd seed ${c.seed} ${k}=${c[k]} inside crowd sub-envelope`);
    ok(CROWD_CONTOUR_ENVELOPE[k][0] >= HEAD_CONTOUR_ENVELOPE[k][0] && CROWD_CONTOUR_ENVELOPE[k][1] <= HEAD_CONTOUR_ENVELOPE[k][1], `crowd sub-envelope ${k} inside lead envelope`);
  }
}
console.log(`  crowd deviations: max D=${crowdMaxD.toFixed(4)} over ${CROWD_HEAD_CONTOURS.length} shapes`);
ok(JSON.stringify(crowdContour(3)) === JSON.stringify(crowdContour(10)), 'crowd cycle: i == i+7');
ok(JSON.stringify(crowdContour(3)) !== JSON.stringify(crowdContour(4)), 'crowd cycle: adjacent shapes differ');
ok(JSON.stringify(crowdLook(5, ['#111111'])) === JSON.stringify(crowdLook(5, ['#111111'])), 'crowdLook deterministic with contour');
ok(crowdLook(5, []).headContour.seed === CROWD_HEAD_CONTOURS[5].seed, 'crowdLook carries the cycle shape');

// ---------- (5) painter structure ----------
section('painter structure + R6 caps');
ok(OUTLINE_WIDTHS.head === 10 && OUTLINE_WIDTHS.body === 9 && OUTLINE_WIDTHS.limb.leg === 15 && OUTLINE_WIDTHS.limb.arm === 14 && OUTLINE_WIDTHS.appendage === 7,
  `OUTLINE_WIDTHS defaults are the legacy literals (got ${JSON.stringify(OUTLINE_WIDTHS)})`);
ok(limbWidthCap(DEFAULT_RIG.proportions.thigh) === LIMB_WIDTH_ABS_CAP, 'leg cap = absolute cap 20 (ratio 29.4 not binding)');
ok(Math.abs(limbWidthCap(DEFAULT_RIG.proportions.foreArm) - 15.68) < 1e-9, 'arm cap = ratio cap 0.14 x foreArm 112 = 15.68');
const capped = resolveOutlineWidths({ limb: { leg: 40, arm: 40 } });
ok(capped.limb.leg === 20 && Math.abs(capped.limb.arm - 15.68) < 1e-9, `resolve caps limbs (got leg ${capped.limb.leg}, arm ${capped.limb.arm})`);

const plain = draw({});
const headPathPlain = plain.paths.find((p) => p.some((op) => op[0] === 'ellipse'));
ok(headPathPlain && headPathPlain.length === 1, 'absent contour: head path is the single ellipse() op');
ok(plain.calls.some((c) => c[0] === '@lineWidth' && c[1] === 15), 'absent: leg stroke width 15 in stream');
ok(plain.calls.some((c) => c[0] === '@lineWidth' && c[1] === 14), 'absent: arm stroke width 14 in stream');
ok(plain.calls.some((c) => c[0] === '@lineWidth' && c[1] === 10), 'absent: head stroke width 10 (LW+1) in stream');
ok(plain.calls.some((c) => c[0] === '@lineWidth' && c[1] === 9), 'absent: body stroke width 9 (LW) in stream');

const cont = draw({ headContour: { seed: 5, nTop: 1.9, egg: -0.06 } });
const headPath = cont.paths.find((p) => p.filter((op) => op[0] === 'lineTo').length === 71 && p.some((op) => op[0] === 'moveTo'));
ok(!!headPath, 'contour: head path is a 72-point polygon (moveTo + 71 lineTo + close)');
ok(!cont.paths.some((p) => p.length === 1 && p[0][0] === 'ellipse'), 'contour: no ellipse() head path remains');
const ringPath = cont.paths.find((p) => p.filter((op) => op[0] === 'lineTo').length === 143);
ok(!!ringPath, 'contour: head ink-ring path exists (72 outer + 72 inner points)');
const bodyRing = cont.paths.find((p) => p.filter((op) => op[0] === 'lineTo').length === 191);
ok(!!bodyRing, 'contour: body bean ink-ring path exists (96 outer + 96 inner points)');
ok(!plain.paths.some((p) => p.filter((op) => op[0] === 'lineTo').length >= 100), 'absent: no ring paths at all');
// ring width profile: outer/inner pairing (inner loop is reversed in the path)
if (ringPath) {
  const pts = ringPath.filter((op) => op[0] === 'moveTo' || op[0] === 'lineTo').map((op) => [op[1], op[2]]);
  const outer = pts.slice(0, 72), innerRev = pts.slice(72);
  let wMin = 1e9, wMax = 0;
  for (let k = 0; k < 72; k++) {
    const inn = innerRev[71 - k];
    const w = Math.hypot(outer[k][0] - inn[0], outer[k][1] - inn[1]);
    wMin = Math.min(wMin, w); wMax = Math.max(wMax, w);
  }
  const expect = (1 + RING_K) / (1 - RING_K);
  console.log(`  ring width: min=${wMin.toFixed(2)}, max=${wMax.toFixed(2)}, ratio=${(wMax / wMin).toFixed(3)} (expect ${(expect).toFixed(3)} for w0=10)`);
  ok(Math.abs(wMax / wMin - expect) / expect < 0.06, 'ring thick/thin ratio matches (1+K)/(1-K)');
  ok(Math.abs(wMax - 10 * (1 + RING_K)) < 0.8 && Math.abs(wMin - 10 * (1 - RING_K)) < 0.8, 'ring extremes match w0(1±K)');
}
// limb cap reaches the painter stream
const tubed = draw({ outline: { limb: { leg: 40, arm: 40 } } });
ok(tubed.calls.some((c) => c[0] === '@lineWidth' && c[1] === 20), 'painter clamps leg stroke to cap 20');
ok(tubed.calls.some((c) => c[0] === '@lineWidth' && Math.abs(c[1] - 15.68) < 1e-9), 'painter clamps arm stroke to cap 15.68');
const widened = draw({ outline: { head: 12, body: 12 } });
ok(widened.calls.some((c) => c[0] === '@lineWidth' && c[1] === 12), 'outline table reaches head/body strokes when contour absent');

// ---------- (6) hats/hair on contour + determinism + anchor ----------
section('hats/hair, determinism, anchor');
const rp = GEO.headR, hy = GEO.headCentreY;
for (const hat of HATS) {
  let threw = false;
  try { draw({ headContour: WCp, hat }); draw({ headContour: WCm, hat, hair: true }); } catch { threw = true; }
  ok(!threw, `worst-corner contour renders with hat=${hat} (+hair)`);
}
const bowlerPlain = draw({ hat: 'bowler' });
const bowlerCont = draw({ headContour: { seed: 5, hw: 0.93 }, hat: 'bowler' });
const brimY = (d) => d.calls.find((c) => c[0] === 'ellipse' && Math.abs(c[3] - rp * 1.02) < 0.01)[2];
const shift = brimY(bowlerCont) - brimY(bowlerPlain);
console.log(`  bowler brim shift on hw=0.93 contour: ${shift.toFixed(3)} units (expect crownOff ${(0.97 - 0.93) * rp})`);
ok(Math.abs(shift - (0.97 - 0.93) * rp) < 0.01, 'hat anchors to the contour crown exactly');
const s1 = JSON.stringify(draw({ headContour: WCp, hat: 'cap' }, { mood: 'happy', headTurn: 0.5, squash: -0.2 }));
const s2 = JSON.stringify(draw({ headContour: WCp, hat: 'cap' }, { mood: 'happy', headTurn: 0.5, squash: -0.2 }));
ok(s1 === s2, 'contour rendering is deterministic (same look+state, identical stream)');

console.log(`\nhead-contour.test.mjs: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
